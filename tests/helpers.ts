import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { bundledPacks } from '../src/kernel/content/bundled';
import { ContentRegistry, type RawPack } from '../src/kernel/content/registry';
import { LogHub } from '../src/kernel/core/logger';
import { GameEngine } from '../src/kernel/engine';
import { coreModules } from '../src/kernel/modules';
import type { GameModule, NewGameSetup } from '../src/kernel/runtime';
import { MemoryStorage } from '../src/kernel/save/storage';
import { GameSession } from '../src/kernel/session';

export const GAME_VERSION = '0.7.0';
let sqlPromise: Promise<SqlJsStatic> | null = null;
export const getSQL = () => (sqlPromise ??= initSqlJs());

export const SETUP: NewGameSetup = { seed: 'test-seed', presetId: 'world_preset.aetherion_first_term', rules: {} };

/** A pack used only by tests: declares flags owned by the `probe` test module. */
export const testPack: RawPack = {
  origin: 'test:probe',
  manifest: { mod_id: 'probe', name: 'Probe', version: '1.0.0', author: 'tests', game_version: '*', dependencies: [{ mod_id: 'core', version: '>=0.1.0' }] },
  files: [
    {
      path: 'flags/probe.json',
      data: {
        type: 'flag',
        definitions: [
          { id: 'PROBE_BOOL', owner: 'probe', type: 'boolean', default: false },
          { id: 'PROBE_COUNT', owner: 'probe', type: 'integer', default: 0, min: 0, max: 10 },
          { id: 'PROBE_STAGE', owner: 'probe', type: 'enum', default: 'a', values: ['a', 'b', 'c'], transitions: { a: ['b'], b: ['c'] } },
        ],
      },
    },
  ],
};

/**
 * Overrides the core climate (via the mod override permission) with permanent
 * clear, mild weather, so tests of travel and needs arithmetic are not perturbed
 * by weather. Weather tests opt out with `calm: false`.
 */
const calmSeason = { temp_mean: 15, temp_range: 0, diurnal: 0, weather: { 'weather.clear': 1 } };
export const calmPack: RawPack = {
  origin: 'test:calm',
  manifest: { mod_id: 'calm_weather', name: 'Calm', version: '1.0.0', author: 'tests', game_version: '*', load_order: 100,
    dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['climate.veyra_highlands'] } },
  files: [{ path: 'climate.json', data: { type: 'climate', definitions: [{ id: 'climate.veyra_highlands', name_key: 'climate.veyra_highlands.name', persistence: 0,
    seasons: { 'season.kindling': calmSeason, 'season.highsun': calmSeason, 'season.emberfall': calmSeason, 'season.stillfrost': calmSeason } }] } }],
};

export function loadContent(extra: RawPack[] = []): ContentRegistry {
  const c = ContentRegistry.load([...bundledPacks(), ...extra], GAME_VERSION);
  const errors = c.issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(`content errors: ${JSON.stringify(errors, null, 2)}`);
  return c;
}

export function quietLogs(): LogHub { return new LogHub(2000, 'debug'); }

/** A legal default player character for tests that need one. */
export const HERO = {
  name: 'Aster Vale', species: 'species.human', background: 'background.scholars_ward', age: 19, adult: true as const,
  attributes: { str: 8, dex: 8, con: 13, int: 15, wis: 14, cha: 8 },
};

export async function newSession(opts: { extraModules?: GameModule[]; extraPacks?: RawPack[]; seed?: string; calm?: boolean; character?: unknown } = {}) {
  const SQL = await getSQL();
  const content = loadContent([...(opts.extraPacks ?? [testPack]), ...(opts.calm === false ? [] : [calmPack])]);
  const logs = quietLogs();
  const now = () => new Date('2026-01-01T00:00:00Z');
  const modules = [...coreModules({ gameVersion: GAME_VERSION, now }), ...(opts.extraModules ?? [])];
  const deps = { SQL, content, logs, gameVersion: GAME_VERSION, now, modules };
  const session = GameSession.create(deps, { ...SETUP, seed: opts.seed ?? SETUP.seed, ...(opts.character ? { character: opts.character } : {}) });
  return { session, deps, content, logs };
}

export async function newEngine(storage = new MemoryStorage(), extraPacks: RawPack[] = []) {
  const SQL = await getSQL();
  const logs = quietLogs();
  const engine = new GameEngine({ SQL, content: loadContent(extraPacks), logs, storage, gameVersion: GAME_VERSION, now: () => new Date('2026-01-01T00:00:00Z') });
  return { engine, storage, logs };
}

/** Assert-style unwrap of a command outcome. */
export function ok<R>(o: { ok: true; result: R } | { ok: false; error: { code: string; message: string } }): R {
  if (!o.ok) throw new Error(`expected ok, got ${o.error.code}: ${o.error.message}`);
  return o.result;
}
