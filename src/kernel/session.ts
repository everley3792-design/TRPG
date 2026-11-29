/**
 * GameSession — one open world: database + runtime + modules.
 * Created by GameEngine (new game or load); never shared between worlds.
 */
import type { SqlJsStatic } from 'sql.js';
import type { ContentRegistry } from './content/registry';
import { GameError } from './core/errors';
import type { LogHub } from './core/logger';
import { LATEST_SCHEMA_VERSION, MIGRATIONS } from './data/migrations';
import { migrate, type MigrationReport } from './data/migrator';
import { SqlJsDb, type SqlDb } from './data/sql';
import type { ClockNow } from './modules/clock/clock.module';
import { coreModules } from './modules';
import { readMeta, sessionMaintenance } from './modules/session/session.module';
import { GameRuntime, type CommandOutcome, type DispatchOptions, type GameModule, type NewGameSetup } from './runtime';
import { encodeSave, type SaveHeader, type SaveKind } from './save/envelope';

export interface SessionDeps {
  SQL: SqlJsStatic;
  content: ContentRegistry;
  logs: LogHub;
  gameVersion: string;
  now?: () => Date;
  /** Override module set (tests); defaults to coreModules(). */
  modules?: GameModule[];
}

export interface ContentDiff {
  missing: { pack_id: string; version: string }[];
  changed: { pack_id: string; from: string; to: string }[];
  added: { pack_id: string; version: string }[];
}

export interface LoadReport {
  migration: MigrationReport;
  content: ContentDiff;
  problems: { module: string; problem: string }[];
}

export class GameSession {
  private playtimeBase = 0;
  private playtimeStartedAt: number;
  private closed = false;

  private constructor(readonly db: SqlDb, readonly runtime: GameRuntime, private readonly deps: SessionDeps) {
    this.playtimeStartedAt = this.now().getTime();
  }

  private now(): Date { return (this.deps.now ?? (() => new Date()))(); }

  private static build(db: SqlDb, deps: SessionDeps): GameSession {
    const now = deps.now ?? (() => new Date());
    const modules = deps.modules ?? coreModules({ gameVersion: deps.gameVersion, now });
    const runtime = new GameRuntime(db, deps.content, deps.logs.logger('runtime'), modules);
    return new GameSession(db, runtime, deps);
  }

  static create(deps: SessionDeps, setup: NewGameSetup): GameSession {
    if (deps.content.hasErrors) throw new GameError('CONTENT', 'Content has errors; refusing to create a world', { issues: deps.content.issues.filter((i) => i.severity === 'error').length });
    const db = SqlJsDb.open(deps.SQL);
    try {
      migrate(db, MIGRATIONS, deps.logs.logger('migrate'));
      const s = GameSession.build(db, deps);
      // World creation is itself a logged action, so new-game setup is atomic and traceable.
      // The seed must exist before the first action so RNG streams can be derived from it.
      db.transaction(() => sessionMaintenance.setMeta(db, 'world_seed', setup.seed));
      const out = s.runtime.dispatch('kernel.new_game', setup, { actor: 'system', source: 'system' });
      if (!out.ok) throw new GameError(out.error.code, `New game failed: ${out.error.message}`, out.error.details);
      db.transaction(() => sessionMaintenance.recordContentLock(db, deps.content.lock(), s.runtime.worldMinute()));
      return s;
    } catch (err) {
      db.close();
      throw err;
    }
  }

  static open(deps: SessionDeps, payload: Uint8Array): { session: GameSession; report: LoadReport } {
    const db = SqlJsDb.open(deps.SQL, payload);
    try {
      const migration = migrate(db, MIGRATIONS, deps.logs.logger('migrate'));
      const s = GameSession.build(db, deps);
      const content = diffContent(db, deps.content.lock());
      const upgrade = s.runtime.dispatch('kernel.after_load', {}, { actor: 'system', source: 'system' });
      if (!upgrade.ok) throw new GameError(upgrade.error.code, `Post-load upgrade failed: ${upgrade.error.message}`, upgrade.error.details);
      db.transaction(() => sessionMaintenance.recordContentLock(db, deps.content.lock(), s.runtime.worldMinute()));
      const problems = s.runtime.verify();
      const meta = readMeta(db);
      s.playtimeBase = typeof meta.playtime_seconds === 'number' ? meta.playtime_seconds : 0;
      return { session: s, report: { migration, content, problems } };
    } catch (err) {
      db.close();
      throw err;
    }
  }

  dispatch<R = unknown>(type: string, payload: unknown, opts?: DispatchOptions): CommandOutcome<R> {
    this.assertOpen();
    return this.runtime.dispatch<R>(type, payload, opts);
  }

  query<R = unknown>(name: string, args?: unknown): R {
    this.assertOpen();
    return this.runtime.query<R>(name, args);
  }

  playtimeSeconds(): number {
    return this.playtimeBase + Math.floor((this.now().getTime() - this.playtimeStartedAt) / 1000);
  }

  /** Serialise the world into a save envelope. Synchronous DB export, async hashing. */
  async snapshot(slot: string, kind: SaveKind, label: string): Promise<{ bytes: Uint8Array; header: SaveHeader }> {
    this.assertOpen();
    const playtime = this.playtimeSeconds();
    this.runtime.prune();
    this.db.transaction(() => {
      sessionMaintenance.setMeta(this.db, 'playtime_seconds', playtime);
      sessionMaintenance.setMeta(this.db, 'last_saved_with_version', this.deps.gameVersion);
    });
    const payload = this.db.export();
    const now = this.query<ClockNow>('clock.now');
    return encodeSave(
      {
        gameVersion: this.deps.gameVersion,
        schemaVersion: LATEST_SCHEMA_VERSION,
        slot,
        kind,
        label,
        savedAt: this.now().toISOString(),
        worldMinute: now.minuteOfEpoch,
        worldDateLabel: `Y${now.year} S${now.seasonIndex + 1} D${now.dayOfSeason} ${String(now.hour).padStart(2, '0')}:${String(now.minute).padStart(2, '0')}`,
        playtimeSeconds: playtime,
        content: this.deps.content.lock(),
      },
      payload,
    );
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.db.close();
  }

  private assertOpen(): void {
    if (this.closed) throw new GameError('NO_SESSION', 'Session is closed');
  }
}

function diffContent(db: SqlDb, current: { pack_id: string; version: string; hash: string }[]): ContentDiff {
  const stored = db.all<{ pack_id: string; version: string; hash: string }>('SELECT pack_id, version, hash FROM content_lock');
  const cur = new Map(current.map((c) => [c.pack_id, c]));
  const old = new Map(stored.map((s) => [s.pack_id, s]));
  return {
    missing: stored.filter((s) => !cur.has(s.pack_id)).map((s) => ({ pack_id: s.pack_id, version: s.version })),
    changed: stored.filter((s) => cur.has(s.pack_id) && cur.get(s.pack_id)!.hash !== s.hash).map((s) => ({ pack_id: s.pack_id, from: s.version, to: cur.get(s.pack_id)!.version })),
    added: current.filter((c) => !old.has(c.pack_id)).map((c) => ({ pack_id: c.pack_id, version: c.version })),
  };
}
