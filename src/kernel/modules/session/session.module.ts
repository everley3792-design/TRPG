/**
 * Session module — owner of save metadata and the content lock.
 *
 * save_metadata keys (values JSON-encoded):
 *   world_seed, world_preset, world_rules, created_at, created_with_version,
 *   last_saved_with_version, playtime_seconds
 */
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { GameModule } from '../../runtime';

export interface SessionInfo {
  worldSeed: string;
  presetId: string;
  rules: Record<string, unknown>;
  createdAt: string;
  createdWithVersion: string;
  playtimeSeconds: number;
}

export function readMeta(db: SqlDb): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const r of db.all<{ key: string; value: string }>('SELECT key, value FROM save_metadata')) out[r.key] = JSON.parse(r.value);
  return out;
}

export function createSessionModule(opts: { gameVersion: string; now: () => Date }): GameModule {
  return {
    id: 'session',
    ownsTables: ['save_metadata', 'content_lock'],

    install(api) {
      api.query('session.info', (ctx): SessionInfo => {
        const m = readMeta(ctx.db);
        return {
          worldSeed: m.world_seed as string,
          presetId: m.world_preset as string,
          rules: (m.world_rules as Record<string, unknown>) ?? {},
          createdAt: m.created_at as string,
          createdWithVersion: m.created_with_version as string,
          playtimeSeconds: (m.playtime_seconds as number) ?? 0,
        };
      });
      api.query('session.content_lock', (ctx) => ctx.db.all('SELECT pack_id, version, hash, first_seen, last_seen FROM content_lock ORDER BY pack_id'));
    },

    initialize(ctx, setup) {
      // world_seed is written before the new-game action starts (RNG needs it).
      const meta: Record<string, unknown> = {
        world_preset: setup.presetId,
        world_rules: setup.rules,
        created_at: opts.now().toISOString(),
        created_with_version: opts.gameVersion,
        playtime_seconds: 0,
      };
      for (const [k, v] of Object.entries(meta)) sessionMaintenance.setMeta(ctx.db, k, v);
    },

    verify(ctx) {
      const m = readMeta(ctx.db);
      return ['world_seed', 'world_preset', 'created_at'].filter((k) => m[k] === undefined).map((k) => `save_metadata missing "${k}"`);
    },
  };
}

/** Session-owned bookkeeping performed outside player actions (load / save). */
export const sessionMaintenance = {
  recordContentLock(db: SqlDb, lock: { pack_id: string; version: string; hash: string }[], worldMinute: number): void {
    for (const p of lock) {
      db.run(
        `INSERT INTO content_lock (pack_id, version, hash, first_seen, last_seen) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(pack_id) DO UPDATE SET version = excluded.version, hash = excluded.hash, last_seen = excluded.last_seen`,
        [p.pack_id, p.version, p.hash, worldMinute, worldMinute],
      );
    }
  },
  setMeta(db: SqlDb, key: string, value: unknown): void {
    if (!/^[a-z_]+$/.test(key)) throw new GameError('INVARIANT', `bad metadata key ${key}`);
    db.run('INSERT INTO save_metadata (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [key, JSON.stringify(value)]);
  },
};
