/**
 * GameEngine — host-agnostic facade over sessions and saves. The worker wraps
 * it in a message protocol; tests drive it directly.
 *
 * All public methods are serialised through one queue: an autosave triggered
 * by the app going to the background can never interleave with a command.
 */
import type { SqlJsStatic } from 'sql.js';
import type { ContentRegistry } from './content/registry';
import { GameError, serializeError } from './core/errors';
import type { DomainEvent } from './core/events';
import type { LogHub } from './core/logger';
import { LATEST_SCHEMA_VERSION } from './data/migrations';
import type { ClockNow } from './modules/clock/clock.module';
import type { CommandOutcome, DispatchOptions, NewGameSetup } from './runtime';
import { readHeader, type SaveHeader, type SaveKind } from './save/envelope';
import { SaveService, type SlotSummary } from './save/save-service';
import type { ByteStorage } from './save/storage';
import { GameSession, type LoadReport } from './session';

export const AUTOSAVE_SLOTS = ['auto_1', 'auto_2', 'auto_3'] as const;

export interface EngineDeps {
  SQL: SqlJsStatic;
  content: ContentRegistry;
  logs: LogHub;
  storage: ByteStorage;
  gameVersion: string;
  now?: () => Date;
}

export interface SessionSnapshot {
  clock: ClockNow;
  seed: string;
  playtimeSeconds: number;
  slot: string | null;
}

export interface LoadResult { snapshot: SessionSnapshot; report: LoadReport; recoveredFrom?: 'bak' | 'tmp' }

export interface NewGameOptions {
  /** For labelling saves in the world's own calendar before a world is open. */
  calendars: import('./content/schema').CalendarDef[];
  presets: import('./content/schema').RulePresetDef[];
  worldPresets: import('./content/schema').WorldPresetDef[];
  species: import('./content/schema').SpeciesDef[];
  backgrounds: import('./content/schema').BackgroundDef[];
  attributePresets: import('./content/schema').AttributePresetDef[];
  skills: import('./content/schema').SkillDef[];
  currencies: import('./content/schema').CurrencyDef[];
  newGameRules: import('./content/schema').RuleDef[];
}

export interface Diagnostics {
  gameVersion: string;
  schemaVersion: number;
  packs: { id: string; version: string; hash: string; definitions: number }[];
  contentIssues: { severity: string; pack: string; path: string; message: string }[];
  commands: string[];
  session: null | {
    modules: string[];
    actionCount: number;
    eventCount: number;
    recentActions: { action_id: string; command: string; source: string; started_minute: number; ended_minute: number; status: string }[];
    recentEvents: { event_id: string; type: string; action_id: string; world_minute: number; status: string }[];
    problems: { module: string; problem: string }[];
    npcLevels: Record<string, number> | null;
  };
}

export class GameEngine {
  private session: GameSession | null = null;
  private currentSlot: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private autosaveIndex = 0;
  private readonly saves: SaveService;
  private readonly eventListeners = new Set<(e: DomainEvent[]) => void>();

  constructor(private readonly deps: EngineDeps) {
    this.saves = new SaveService(deps.storage, deps.logs.logger('save'));
  }

  /** Subscribe to committed domain events of whichever session is open. */
  onEvents(fn: (e: DomainEvent[]) => void): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  private serial<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private attach(s: GameSession): void {
    this.session?.close();
    this.session = s;
    s.runtime.onCommitted((events) => { for (const l of this.eventListeners) l(events); });
  }

  private require(): GameSession {
    if (!this.session) throw new GameError('NO_SESSION', 'No world is open');
    return this.session;
  }

  private snapshotOf(s: GameSession): SessionSnapshot {
    return { clock: s.query<ClockNow>('clock.now'), seed: s.query<{ worldSeed: string }>('session.info').worldSeed, playtimeSeconds: s.playtimeSeconds(), slot: this.currentSlot };
  }

  newGame(setup: NewGameSetup): Promise<SessionSnapshot> {
    return this.serial(() => {
      const s = GameSession.create(this.sessionDeps(), setup);
      this.attach(s);
      this.currentSlot = null;
      return this.snapshotOf(s);
    });
  }

  load(slot: string): Promise<LoadResult> {
    return this.serial(async () => {
      const loaded = await this.saves.load(slot);
      const { session, report } = GameSession.open(this.sessionDeps(), loaded.payload);
      this.attach(session);
      this.currentSlot = slot.startsWith('auto_') || slot === 'quick' ? null : slot;
      return { snapshot: this.snapshotOf(session), report, ...(loaded.recoveredFrom ? { recoveredFrom: loaded.recoveredFrom } : {}) };
    });
  }

  dispatch<R = unknown>(type: string, payload: unknown, opts?: DispatchOptions): Promise<CommandOutcome<R>> {
    return this.serial(() => {
      try {
        return this.require().dispatch<R>(type, payload, opts);
      } catch (err) {
        return { ok: false as const, error: serializeError(err) };
      }
    });
  }

  query<R = unknown>(name: string, args?: unknown): Promise<R> {
    return this.serial(() => this.require().query<R>(name, args));
  }

  snapshot(): Promise<SessionSnapshot | null> {
    return this.serial(() => (this.session ? this.snapshotOf(this.session) : null));
  }

  save(slot: string, kind: SaveKind = 'manual', label = ''): Promise<SaveHeader> {
    return this.serial(async () => {
      const s = this.require();
      const { bytes } = await s.snapshot(slot, kind, label);
      const header = await this.saves.write(slot, bytes);
      if (kind === 'manual') this.currentSlot = slot;
      return header;
    });
  }

  /** Rotate through AUTOSAVE_SLOTS so one bad autosave never replaces the only copy. */
  autosave(reason: string): Promise<SaveHeader | null> {
    return this.serial(async () => {
      if (!this.session) return null;
      const slot = AUTOSAVE_SLOTS[this.autosaveIndex % AUTOSAVE_SLOTS.length]!;
      this.autosaveIndex++;
      const { bytes } = await this.session.snapshot(slot, 'auto', reason);
      return this.saves.write(slot, bytes);
    });
  }

  listSaves(): Promise<SlotSummary[]> {
    return this.serial(() => this.saves.list());
  }

  deleteSave(slot: string): Promise<void> {
    return this.serial(() => this.saves.remove(slot));
  }

  exportSave(slot: string): Promise<Uint8Array> {
    return this.serial(() => this.saves.exportBytes(slot));
  }

  /** Validate an external save file and store it in `slot`. It is not opened as a world until loaded. */
  importSave(slot: string, bytes: Uint8Array): Promise<SaveHeader> {
    return this.serial(async () => {
      const { header } = readHeader(bytes);
      if (header.schemaVersion > LATEST_SCHEMA_VERSION) throw new GameError('INCOMPATIBLE_SAVE', 'Save was made by a newer version of the game');
      return this.saves.write(slot, bytes);
    });
  }

  closeSession(): Promise<void> {
    return this.serial(() => {
      this.session?.close();
      this.session = null;
      this.currentSlot = null;
    });
  }

  /** Static choices for the new-world screen (no world needs to be open). */
  newGameOptions(): Promise<NewGameOptions> {
    return this.serial(() => {
      const c = this.deps.content;
      return {
        presets: [...c.list('rule_preset')].sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.order - b.order),
        worldPresets: c.list('world_preset'),
        species: c.list('species').filter((s) => s.playable),
        backgrounds: c.list('background'),
        attributePresets: c.list('attribute_preset'),
        skills: c.list('skill'),
        currencies: [...c.list('currency')].sort((a, b) => b.value - a.value),
        newGameRules: c.list('rule').filter((r) => r.new_game_only),
        calendars: c.list('calendar'),
      };
    });
  }

  diagnostics(): Promise<Diagnostics> {
    return this.serial(() => {
      const c = this.deps.content;
      const s = this.session;
      return {
        gameVersion: this.deps.gameVersion,
        schemaVersion: LATEST_SCHEMA_VERSION,
        packs: c.packs.map((p) => ({ id: p.manifest.mod_id, version: p.manifest.version, hash: p.hash, definitions: p.definitionCount })),
        contentIssues: [...c.issues],
        commands: s ? s.runtime.commandTypes() : [],
        session: s
          ? {
              modules: s.runtime.moduleList.map((m) => m.id),
              actionCount: s.db.get<{ n: number }>('SELECT count(*) AS n FROM action_log')!.n,
              eventCount: s.db.get<{ n: number }>('SELECT count(*) AS n FROM event_log')!.n,
              recentActions: s.db.all('SELECT action_id, command, source, started_minute, ended_minute, status FROM action_log ORDER BY seq DESC LIMIT 20') as never,
              recentEvents: s.db.all('SELECT event_id, type, action_id, world_minute, status FROM event_log ORDER BY seq DESC LIMIT 30') as never,
              problems: s.runtime.verify(),
              npcLevels: s.runtime.hasQuery('npcs.levels') ? s.query<Record<string, number>>('npcs.levels') : null,
            }
          : null,
      };
    });
  }

  private sessionDeps() {
    return { SQL: this.deps.SQL, content: this.deps.content, logs: this.deps.logs, gameVersion: this.deps.gameVersion, ...(this.deps.now ? { now: this.deps.now } : {}) };
  }
}
