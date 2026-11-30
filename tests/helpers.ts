import initSqlJs, { type SqlJsStatic } from 'sql.js';
import { bundledPacks } from '../src/kernel/content/bundled';
import { ContentRegistry, type RawPack } from '../src/kernel/content/registry';
import { LogHub } from '../src/kernel/core/logger';
import { GameEngine } from '../src/kernel/engine';
import { coreModules } from '../src/kernel/modules';
import type { GameModule, NewGameSetup } from '../src/kernel/runtime';
import { MemoryStorage } from '../src/kernel/save/storage';
import { GameSession } from '../src/kernel/session';

export const GAME_VERSION = '0.18.0';
let sqlPromise: Promise<SqlJsStatic> | null = null;
export const getSQL = () => (sqlPromise ??= initSqlJs());

export const SETUP: NewGameSetup = { seed: 'test-seed', presetId: 'world_preset.seamist_first_term', rules: {} };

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
    dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['climate.seamist_coast', 'climate.mist_belt'] } },
  files: [{ path: 'climate.json', data: { type: 'climate', definitions: ['climate.seamist_coast', 'climate.mist_belt'].map((id) => ({ id, name_key: `${id}.name`, persistence: 0,
    seasons: { 'season.autumn': calmSeason, 'season.winter': calmSeason, 'season.spring': calmSeason, 'season.summer': calmSeason } })) } }],
};

/**
 * Silences every core story event (a mod override with a condition that never
 * holds), so tests of other systems are not interrupted by scenes. Story tests
 * opt in with `story: true`.
 */
export function quietStoryPack(): RawPack {
  const events = bundledPacks().flatMap((p) => p.files).filter((f) => (f.data as { type: string }).type === 'story_event')
    .flatMap((f) => (f.data as { definitions: { id: string; trigger: string; dialogue?: string; text_key?: string; encounter?: string }[] }).definitions);
  return {
    origin: 'test:quiet-story',
    manifest: { mod_id: 'quiet_story', name: 'Quiet story', version: '1.0.0', author: 'tests', game_version: '*', load_order: 100,
      dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: events.map((e) => e.id) } },
    files: [{ path: 'events.json', data: { type: 'story_event', definitions: events.map((e) => ({
      id: e.id, trigger: e.trigger, conditions: { not: { day: { gte: 0 } } }, ...(e.dialogue ? { dialogue: e.dialogue } : {}), ...(e.text_key ? { text_key: e.text_key } : {}), ...(e.encounter ? { encounter: e.encounter } : {}),
    })) } }],
  };
}

export function loadContent(extra: RawPack[] = []): ContentRegistry {
  const c = ContentRegistry.load([...bundledPacks(), ...extra], GAME_VERSION);
  const errors = c.issues.filter((i) => i.severity === 'error');
  if (errors.length) throw new Error(`content errors: ${JSON.stringify(errors, null, 2)}`);
  return c;
}

export function quietLogs(): LogHub { return new LogHub(2000, 'debug'); }

/** A legal default player character for tests that need one. */
export const HERO = {
  name: 'Claire Carter', species: 'species.human', background: 'background.heretic_scholar', age: 19, adult: true as const,
  attributes: { str: 8, dex: 8, con: 13, int: 15, wis: 14, cha: 8 },
};

/** `random`: chance happenings on (off by default, so scripted playthroughs are not interrupted; they have their own tests). */
export async function newSession(opts: { extraModules?: GameModule[]; extraPacks?: RawPack[]; seed?: string; calm?: boolean; character?: unknown; story?: boolean; random?: boolean } = {}) {
  const SQL = await getSQL();
  const content = loadContent([...(opts.extraPacks ?? [testPack]), ...(opts.calm === false ? [] : [calmPack]), ...(opts.story ? [] : [quietStoryPack()])]);
  const logs = quietLogs();
  const now = () => new Date('2026-01-01T00:00:00Z');
  const modules = [...coreModules({ gameVersion: GAME_VERSION, now }), ...(opts.extraModules ?? [])];
  const deps = { SQL, content, logs, gameVersion: GAME_VERSION, now, modules };
  const session = GameSession.create(deps, { ...SETUP, rules: { ...SETUP.rules, ...(opts.random ? {} : { 'rule.story.event_rate': 'off' }) }, seed: opts.seed ?? SETUP.seed, ...(opts.character ? { character: opts.character } : {}) });
  return { session, deps, content, logs };
}

export async function newEngine(storage = new MemoryStorage(), extraPacks: RawPack[] = [], opts: { story?: boolean } = {}) {
  const SQL = await getSQL();
  const logs = quietLogs();
  const engine = new GameEngine({ SQL, content: loadContent([...extraPacks, ...(opts.story ? [] : [quietStoryPack()])]), logs, storage, gameVersion: GAME_VERSION, now: () => new Date('2026-01-01T00:00:00Z') });
  return { engine, storage, logs };
}

/** Assert-style unwrap of a command outcome. */
export function ok<R>(o: { ok: true; result: R } | { ok: false; error: { code: string; message: string } }): R {
  if (!o.ok) throw new Error(`expected ok, got ${o.error.code}: ${o.error.message}`);
  return o.result;
}
