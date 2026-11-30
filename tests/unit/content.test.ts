import { describe, expect, it } from 'vitest';
import { bundledPacks } from '../../src/kernel/content/bundled';
import { ContentRegistry, type RawPack } from '../../src/kernel/content/registry';
import { Strings } from '../../src/kernel/i18n';
import { GAME_VERSION } from '../helpers';

const core = () => bundledPacks();
const pack = (id: string, extra: Partial<Record<string, unknown>> = {}, files: RawPack['files'] = []): RawPack => ({
  origin: `test:${id}`,
  manifest: { mod_id: id, name: id, version: '1.0.0', author: 't', game_version: '*', ...extra },
  files,
});
const flagFile = (ids: string[], owner = 'probe') => ({ path: 'flags.json', data: { type: 'flag', definitions: ids.map((id) => ({ id, owner, type: 'boolean', default: false })) } });
const errors = (r: ContentRegistry) => r.issues.filter((i) => i.severity === 'error').map((i) => `${i.pack}: ${i.path}: ${i.message}`);

describe('content registry', () => {
  it('loads the bundled core pack with no issues', () => {
    const r = ContentRegistry.load(core(), GAME_VERSION);
    expect(r.issues).toEqual([]);
    expect(r.packs.map((p) => p.manifest.mod_id)).toEqual(['core']);
    expect(r.get('calendar', 'calendar.confluence')).toBeDefined();
    expect(r.lock()[0]).toMatchObject({ pack_id: 'core', version: GAME_VERSION });
  });

  it('has a complete zh-Hant translation of every en key', () => {
    const r = ContentRegistry.load(core(), GAME_VERSION);
    expect(Strings.missingKeys(r, 'zh-Hant')).toEqual([]);
    expect(new Strings(r, 'zh-Hant').t('academy.name')).toBe('國立聖羅蘭魔導與應用科學大學');
    expect(new Strings(r, 'en').t('ui.title.build_note', { version: '9' })).toContain('9');
  });

  it('every *_key referenced by any core definition has English text', () => {
    const r = ContentRegistry.load(core(), GAME_VERSION);
    expect(Strings.unresolvedReferences(r)).toEqual([]);
  });

  it('every name_key used by core definitions exists in en', () => {
    const r = ContentRegistry.load(core(), GAME_VERSION);
    const s = new Strings(r, 'en');
    const keys: string[] = [];
    for (const c of r.list('calendar')) keys.push(c.name_key, c.era_key, ...c.weekdays.map((w) => w.name_key), ...c.seasons.map((x) => x.name_key));
    for (const p of r.list('world_preset')) keys.push(p.name_key);
    expect(keys.filter((k) => !s.has(k))).toEqual([]);
  });

  it('rejects duplicate IDs across packs without override permission', () => {
    const r = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['DUP_FLAG'])]), pack('pb', { load_order: 5 }, [flagFile(['DUP_FLAG'])])], GAME_VERSION);
    expect(errors(r).join('\n')).toMatch(/pb: .*flag "DUP_FLAG" already defined by pack "pa"/);
    expect(r.packs.map((p) => p.manifest.mod_id)).toEqual(['core', 'pa']);
  });

  it('allows explicit overrides and records them', () => {
    const r = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['OVR_FLAG'])]), pack('pb', { load_order: 5, permissions: { override: ['OVR_FLAG'] } }, [flagFile(['OVR_FLAG'], 'other')])], GAME_VERSION);
    expect(errors(r)).toEqual([]);
    expect(r.entry('flag', 'OVR_FLAG')).toMatchObject({ pack: 'pb', overrides: 'pa' });
  });

  it('rejects duplicate IDs within one pack', () => {
    const r = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['SAME_FLAG', 'SAME_FLAG'])])], GAME_VERSION);
    expect(errors(r).join()).toMatch(/Duplicate flag id "SAME_FLAG" within pack/);
  });

  it('rejects missing and version-mismatched dependencies, cascading to dependants', () => {
    const r = ContentRegistry.load([
      ...core(),
      pack('needs_ghost', { dependencies: [{ mod_id: 'ghost', version: '*' }] }),
      pack('needs_new_core', { dependencies: [{ mod_id: 'core', version: '^2.0.0' }] }),
      pack('needs_needs', { dependencies: [{ mod_id: 'needs_ghost', version: '*' }] }),
      pack('optional_ok', { dependencies: [{ mod_id: 'ghost', version: '*', optional: true }] }),
    ], GAME_VERSION);
    const e = errors(r).join('\n');
    expect(e).toMatch(/needs_ghost: .*Missing dependency "ghost"/);
    expect(e).toMatch(/needs_new_core: .*Dependency "core" is \d+\.\d+\.\d+, requires \^2.0.0/);
    expect(e).toMatch(/needs_needs: .*Missing dependency "needs_ghost"/);
    expect(r.packs.map((p) => p.manifest.mod_id).sort()).toEqual(['core', 'optional_ok']);
  });

  it('orders dependencies before dependants regardless of load_order', () => {
    const r = ContentRegistry.load([...core(), pack('lib', { load_order: 50 }), pack('app', { load_order: -50, dependencies: [{ mod_id: 'lib', version: '*' }] })], GAME_VERSION);
    expect(r.packs.map((p) => p.manifest.mod_id)).toEqual(['core', 'lib', 'app']);
  });

  it('detects dependency cycles', () => {
    const r = ContentRegistry.load([...core(), pack('px', { dependencies: [{ mod_id: 'py', version: '*' }] }), pack('py', { dependencies: [{ mod_id: 'px', version: '*' }] })], GAME_VERSION);
    expect(errors(r).join()).toMatch(/cycle/);
  });

  it('rejects packs for other game versions and malformed manifests', () => {
    const r = ContentRegistry.load([...core(), pack('future', { game_version: '>=5.0.0' }), { origin: 'bad', manifest: { mod_id: 'Bad Id!' }, files: [] }], GAME_VERSION);
    const e = errors(r).join('\n');
    expect(e).toMatch(/future: .*Requires game version >=5.0.0/);
    expect(e).toMatch(/bad: .*mod_id/);
  });

  it('rejects invalid definitions and unknown types, rejecting the whole pack', () => {
    const r = ContentRegistry.load([...core(), pack('broken', {}, [
      { path: 'a.json', data: { type: 'flag', definitions: [{ id: 'lowercase_bad', owner: 'x', type: 'boolean', default: false }] } },
      { path: 'b.json', data: { type: 'dragon', definitions: [{}] } },
      flagFile(['GOOD_FLAG']),
    ])], GAME_VERSION);
    const e = errors(r).join('\n');
    expect(e).toMatch(/a\.json#0/);
    expect(e).toMatch(/Unknown content type "dragon"/);
    expect(r.get('flag', 'GOOD_FLAG')).toBeUndefined();
  });

  it('checks cross-references', () => {
    const r = ContentRegistry.load([...core(), pack('pp', {}, [{ path: 'w.json', data: { type: 'world_preset', definitions: [{ id: 'world_preset.lost', name_key: 'a.b', calendar: 'calendar.nowhere', start_location: 'location.nowhere', start_minute: 0 }] } }])], GAME_VERSION);
    expect(errors(r).join()).toMatch(/references missing calendar "calendar.nowhere"/);
    expect(errors(r).join()).toMatch(/references missing location "location.nowhere"/);
  });

  it('can disable packs', () => {
    const r = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['A_FLAG'])])], GAME_VERSION, { disabled: new Set(['pa']) });
    expect(r.packs.map((p) => p.manifest.mod_id)).toEqual(['core']);
  });

  it('merges string tables across packs in load order', () => {
    const r = ContentRegistry.load([...core(), pack('tr', {}, [{ path: 's.json', data: { type: 'strings', definitions: [{ id: 'strings.tr.en', locale: 'en', strings: { 'academy.name': 'Aetherion College' } }] } }])], GAME_VERSION);
    expect(new Strings(r, 'en').t('academy.name')).toBe('Aetherion College');
    expect(new Strings(r, 'en').t('world.name')).toBe('Seamist City');
  });

  it('fingerprints change when content changes', () => {
    const a = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['H_FLAG'])])], GAME_VERSION).lock();
    const b = ContentRegistry.load([...core(), pack('pa', {}, [flagFile(['H_FLAG', 'H_FLAG_TWO'])])], GAME_VERSION).lock();
    expect(a.find((p) => p.pack_id === 'pa')!.hash).not.toBe(b.find((p) => p.pack_id === 'pa')!.hash);
  });
});

describe('content registry: world graph checks', () => {
  const loc = (id: string, extra: Record<string, unknown> = {}) => ({ id: `location.t.${id}`, region: 'region.campus', name_key: 'a.b', description_key: 'a.b', kind: 'room', environment: 'indoor', map: { x: 1, y: 1 }, ...extra });
  const withLocs = (defs: unknown[]) => ContentRegistry.load([...core(), pack('pw', {}, [{ path: 'l.json', data: { type: 'location', definitions: defs } }])], GAME_VERSION);

  it('rejects parent cycles', () => {
    const r = withLocs([loc('a', { parent: 'location.t.b', connections: [{ to: 'location.campus.bell_square', minutes: 1 }] }), loc('b', { parent: 'location.t.a' })]);
    expect(errors(r).join()).toMatch(/parent cycle/);
  });

  it('rejects self-loops, edges declared twice, and children outside their parent region', () => {
    const r = withLocs([
      loc('a', { connections: [{ to: 'location.t.a', minutes: 1 }, { to: 'location.campus.bell_square', minutes: 2 }] }),
      loc('b', { parent: 'location.uni.mistlamp_street', connections: [{ to: 'location.campus.bell_square', minutes: 3 }] }),
    ]);
    const issues = errors(r).join('\n');
    expect(issues).toMatch(/connects to itself/);
    expect(issues).toMatch(/its parent "location.uni.mistlamp_street" is in "region.uni_district"/);
    const dup = withLocs([loc('c', { connections: [{ to: 'location.campus.bell_square', minutes: 1 }] }), loc('d', { connections: [{ to: 'location.t.c', minutes: 2 }, { to: 'location.t.c', minutes: 3, bidirectional: false }] })]);
    expect(errors(dup).join()).toMatch(/declared by both/);
  });

  it('warns about known locations that cannot be reached from any start', () => {
    const r = withLocs([loc('island')]);
    expect(errors(r)).toEqual([]);
    expect(r.issues.find((i) => i.severity === 'warning')?.message).toMatch(/location.t.island" cannot be reached/);
  });
});
