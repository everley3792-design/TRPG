import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundledPacks } from '../../src/kernel/content/bundled';
import type { RawPack } from '../../src/kernel/content/registry';
import { GameEngine } from '../../src/kernel/engine';
import { loadContent, ModManager, type ModState } from '../../src/kernel/mods/manager';
import { MAX_MOD_BYTES, readModPackage, writeModPackage } from '../../src/kernel/mods/package';
import { MemoryStorage } from '../../src/kernel/save/storage';
import { GAME_VERSION, getSQL, HERO, newSession, ok, quietLogs, quietStoryPack, testPack } from '../helpers';
import { advance, sys as play_sys } from '../play';

const EXAMPLE = join(__dirname, '../../examples/mods/lakeside_tales');
/** Read a pack directory the way `npm run mod:pack` does. */
function readDir(dir: string): { manifest: unknown; files: { path: string; data: unknown }[] } {
  const files: { path: string; data: unknown }[] = [];
  const walk = (d: string) => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (f.endsWith('.json') && f !== 'mod_manifest.json') files.push({ path: relative(dir, p).replace(/\\/g, '/'), data: JSON.parse(readFileSync(p, 'utf8')) }); } };
  walk(dir);
  return { manifest: JSON.parse(readFileSync(join(dir, 'mod_manifest.json'), 'utf8')), files };
}
const example = () => { const d = readDir(EXAMPLE); return writeModPackage(d.manifest, d.files); };
const manifest = (id: string, extra: Record<string, unknown> = {}) => ({ mod_id: id, name: id, version: '1.0.0', author: 'tests', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }], ...extra });
const pack = (id: string, files: { path: string; data: unknown }[], extra: Record<string, unknown> = {}): RawPack => ({ origin: `test:${id}`, manifest: manifest(id, extra), files });
const item = (id: string, name_key = 'item.lake_perch.name') => ({ path: `items/${id}.json`, data: { type: 'item', definitions: [{ id, name_key, description_key: 'item.lake_perch.desc', category: 'misc', weight: 0.1, value: 1 }] } });
const none: ModState = { enabled: {}, order: {} };
const bundled = () => [...bundledPacks(), quietStoryPack()];
const status = (r: ReturnType<typeof loadContent>, id: string) => r.report.mods.find((m) => m.id === id)!;

describe('mod packages', () => {
  it('round-trip; refuse what is not a safe package', () => {
    const p = readModPackage(example());
    expect(p.modId).toBe('lakeside_tales');
    expect(p.raw.files.map((f) => f.path)).toContain('npcs/wynn.json');
    const bad = (o: unknown) => () => readModPackage(new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o)));
    expect(bad('not json')).toThrow(/not UTF-8 JSON/);
    expect(bad({ format: 'zip', manifest: manifest('x'), files: [] })).toThrow(/Not a valid mod package/);
    for (const path of ['../escape.json', '/abs.json', 'a/../../b.json', 'x.js', 'a\\b.json']) expect(bad({ format: 'arcana-mod/1', manifest: manifest('x'), files: [{ path, data: {} }] })).toThrow(/Not a valid/);
    expect(bad({ format: 'arcana-mod/1', manifest: manifest('xx'), files: [{ path: 'a.json', data: {} }, { path: 'a.json', data: {} }] })).toThrow(/twice/);
    expect(() => readModPackage(new Uint8Array(MAX_MOD_BYTES + 1))).toThrow(/limit/);
  });
});

describe('loading mods: one broken mod never stops the game', () => {
  it('the example mod loads beside core', () => {
    const r = loadContent(bundled(), [readModPackage(example()).raw], none, GAME_VERSION);
    expect(r.registry.hasErrors).toBe(false);
    expect(status(r, 'lakeside_tales')).toMatchObject({ status: 'active', builtIn: false });
    expect(r.registry.get('npc', 'npc.lakeside_tales.wynn')).toBeTruthy();
    expect(r.report.loadOrder.indexOf('lakeside_tales')).toBeGreaterThan(r.report.loadOrder.indexOf('core'));
  });

  it('a mod with errors is set aside with its report; mods that need it go too; the rest load', () => {
    const broken = pack('broken', [{ path: 'n.json', data: { type: 'npc', definitions: [{ id: 'npc.broken.x', name_key: 'a.b', epithet_key: 'a.b', description_key: 'a.b', age: 30, adult: true, importance: 'ordinary', home: 'location.nowhere', schedule: 'schedule.nowhere' }] } }]);
    const needsBroken = pack('needs_broken', [item('item.needs_broken.x')], { dependencies: [{ mod_id: 'core', version: '*' }, { mod_id: 'broken', version: '*' }] });
    const fine = pack('fine', [item('item.fine.x')]);
    const r = loadContent(bundled(), [broken, needsBroken, fine], none, GAME_VERSION);
    expect(r.registry.hasErrors).toBe(false); // the game can still start
    expect(status(r, 'broken').status).toBe('failed');
    expect(status(r, 'broken').issues.some((i) => /references missing location/.test(i.message))).toBe(true);
    expect(status(r, 'needs_broken').status).toBe('failed');
    expect(status(r, 'needs_broken').issues.some((i) => /Missing dependency "broken"/.test(i.message))).toBe(true);
    expect(status(r, 'fine').status).toBe('active');
    expect(status(r, 'broken').dependants).toEqual(['needs_broken']);
  });

  it('a bad manifest, a newer game version and a clash with core are reported, not fatal', () => {
    const r = loadContent(bundled(), [
      { origin: 'test:nomanifest', manifest: { name: 'x' }, files: [] },
      pack('future', [], { game_version: '>=99.0.0' }),
      pack('clash', [item('item.lake_perch')]),
    ], none, GAME_VERSION);
    expect(r.registry.issues.filter((i) => i.severity === 'error')).toEqual([]);
    expect(status(r, 'future').issues[0]!.message).toMatch(/Requires game version/);
    expect(status(r, 'clash').issues.some((i) => /already defined by pack "core"/.test(i.message))).toBe(true);
    expect(r.report.mods.find((m) => m.id === 'test:nomanifest')!.status).toBe('failed');
  });

  it('overrides with permission are reported both ways; text overrides are counted; order can be changed', () => {
    const a = pack('a_override', [item('item.lake_perch', 'item.lake_trout.name')], { permissions: { override: ['item.lake_perch'] } });
    const strings = pack('a_strings', [{ path: 's.json', data: { type: 'strings', definitions: [{ id: 'strings.a_strings.en', locale: 'en', strings: { 'item.lake_perch.name': 'Perch (renamed)', 'a_strings.new': 'x' } }] } }]);
    const r = loadContent(bundled(), [a, strings], none, GAME_VERSION);
    expect(status(r, 'a_override').overrides).toEqual([{ type: 'item', id: 'item.lake_perch', from: 'core' }]);
    expect(status(r, 'core').overriddenBy.filter((o) => o.by === 'a_override')).toEqual([{ type: 'item', id: 'item.lake_perch', by: 'a_override' }]);
    expect(status(r, 'a_strings').stringOverrides).toEqual([{ locale: 'en', from: 'core', count: 1 }]);
    const before = r.report.loadOrder;
    expect(before.indexOf('a_override')).toBeLessThan(before.indexOf('a_strings'));
    const r2 = loadContent(bundled(), [a, strings], { enabled: {}, order: { a_override: 50 } }, GAME_VERSION);
    expect(r2.report.loadOrder.indexOf('a_override')).toBeGreaterThan(r2.report.loadOrder.indexOf('a_strings'));
    expect(status(r2, 'a_override').orderOverridden).toBe(true);
  });

  it('switched off by the player: disabled, and its dependants say why', () => {
    const base = pack('base_mod', [item('item.base_mod.x')]);
    const dep = pack('dep_mod', [item('item.dep_mod.x')], { dependencies: [{ mod_id: 'core', version: '*' }, { mod_id: 'base_mod', version: '*' }] });
    const r = loadContent(bundled(), [base, dep], { enabled: { base_mod: false }, order: {} }, GAME_VERSION);
    expect(status(r, 'base_mod').status).toBe('disabled');
    expect(status(r, 'dep_mod').status).toBe('failed');
    expect(r.registry.get('item', 'item.base_mod.x')).toBeUndefined();
  });
});

describe('the mod manager', () => {
  it('install, settings, reinstall, uninstall — kept across restarts; damaged settings never lock you out', async () => {
    const storage = new MemoryStorage();
    let m = await ModManager.open(storage);
    expect(m.installed()).toEqual([]);
    const r = await m.install(example(), bundled());
    expect(r).toEqual({ id: 'lakeside_tales', replaced: null });
    await expect(m.install(writeModPackage(manifest('core'), []), bundled())).rejects.toThrow(/built-in/);
    await m.setEnabled('lakeside_tales', false);
    await m.setOrder('lakeside_tales', 30);
    await expect(m.setOrder('lakeside_tales', 5000)).rejects.toThrow(/−1000 to 1000/);
    m = await ModManager.open(storage); // a restart
    expect(m.installed().map((p) => (p.manifest as { mod_id: string }).mod_id)).toEqual(['lakeside_tales']);
    expect(m.settings()).toEqual({ enabled: { lakeside_tales: false }, order: { lakeside_tales: 30 } });
    expect((await m.install(example(), bundled())).replaced).toBe('1.0.0');
    storage.files.set('mods/state.json', new TextEncoder().encode('{garbage'));
    storage.files.set('mods/junk.arcmod', new TextEncoder().encode('nope'));
    m = await ModManager.open(storage);
    expect(m.settings()).toEqual({ enabled: {}, order: {} });
    expect(m.unreadable.map((u) => u.file)).toEqual(['junk.arcmod']);
    await m.uninstall('lakeside_tales');
    expect(storage.files.has('mods/lakeside_tales.arcmod')).toBe(false);
    await expect(m.uninstall('lakeside_tales')).rejects.toThrow(/No installed mod/);
  });
});

describe('saves and mods (Part 21.7): turning a mod off never deletes what it made', () => {
  async function engine(storage: MemoryStorage) {
    const manager = await ModManager.open(storage);
    const b = bundled();
    const { registry, report } = loadContent(b, manager.installed(), manager.settings(), GAME_VERSION);
    expect(registry.hasErrors).toBe(false);
    return new GameEngine({ SQL: await getSQL(), content: registry, logs: quietLogs(), storage, gameVersion: GAME_VERSION, now: () => new Date('2026-01-01T00:00:00Z'), mods: { manager, bundled: b, loaded: report } });
  }

  it('play with the mod, switch it off, load: warned, nothing lost; switch it on again: all there', async () => {
    const storage = new MemoryStorage();
    let e = await engine(storage);
    await e.installMod(example());
    expect((await e.mods()).pendingRestart).toBe(true);
    e = await engine(storage); // restart
    expect((await e.mods()).pendingRestart).toBe(false);
    await e.newGame({ seed: 'mods', presetId: 'world_preset.aetherion_first_term', rules: {}, character: HERO });
    const ok = async (type: string, payload: unknown) => { const r = await e.dispatch(type, payload, { actor: 'system', source: 'system' }); if (!r.ok) throw new Error(`${type}: ${r.error.message}`); return r; };
    // Make the mod's things part of the world: its quest, its item, its person, its place.
    await ok('story.apply', { effects: [{ start_quest: 'quest.lakeside_tales.supper' }, { give: { item: 'item.lakeside_tales.carved_float', quantity: 2 } }, { meet: 'npc.lakeside_tales.wynn' }, { regard: { npc: 'npc.lakeside_tales.wynn', deltas: { affection: 20 } } }] });
    await ok('world.place', { entity: 'player', location: 'location.lowmere.boatyard' });
    await e.save('s1', 'manual', 'with mod');
    // The player switches it off.
    await e.setModEnabled('lakeside_tales', false);
    e = await engine(storage);
    const saves = await e.listSaves();
    expect(saves.find((x) => x.slot === 's1')!.compat!.missing).toEqual([{ id: 'lakeside_tales', version: '1.0.0', installed: true }]);
    const loaded = await e.load('s1');
    expect(loaded.report.content.missing.map((m) => m.pack_id)).toEqual(['lakeside_tales']);
    expect(loaded.report.problems).toEqual([]);
    // Playable: time passes, other things work, and the mod's things are simply not shown.
    expect((await e.dispatch('clock.advance', { minutes: 600, reason: 't' })).ok).toBe(true);
    const inv = await e.query<{ items: { item: { id: string } }[] }>('inventory.of');
    expect(inv.items.map((i) => i.item.id)).not.toContain('item.lakeside_tales.carved_float');
    expect((await e.query<{ id: string }[]>('story.quests')).map((q) => q.id)).not.toContain('quest.lakeside_tales.supper');
    expect((await e.dispatch('world.travel', { to: 'location.aetherion.concourse' })).ok).toBe(true); // stranded at a missing place: still able to leave
    await e.save('s2', 'manual', 'without mod');
    // Switch it back on: the quest, the floats and Wynn's regard are all still there.
    await e.setModEnabled('lakeside_tales', true);
    e = await engine(storage);
    await e.load('s2');
    expect(await e.query('inventory.count', { entity: 'player', item: 'item.lakeside_tales.carved_float' })).toBe(2);
    expect((await e.query<{ id: string; status: string }[]>('story.quests')).find((q) => q.id === 'quest.lakeside_tales.supper')?.status).toBe('active');
    expect((await e.query<{ values: { affection: number } }>('relationships.get', { from: 'npc.lakeside_tales.wynn', to: 'player' })).values.affection).toBeGreaterThanOrEqual(15);
    expect((await e.diagnostics()).session!.problems).toEqual([]);
  }, 30_000);

  it('the example mod plays: meet Wynn, take his errand, bring a trout, get the float', async () => {
    const storage = new MemoryStorage();
    let e = await engine(storage);
    await e.installMod(example());
    e = await engine(storage);
    await e.newGame({ seed: 'wynn', presetId: 'world_preset.aetherion_first_term', rules: {}, character: HERO });
    const sys = (type: string, payload: unknown) => e.dispatch(type, payload, { actor: 'system', source: 'system' });
    await sys('world.place', { entity: 'player', location: 'location.lowmere.boatyard' });
    await sys('world.place', { entity: 'npc.lakeside_tales.wynn', location: 'location.lowmere.boatyard' });
    await sys('activities.set', { entity: 'npc.lakeside_tales.wynn', activity: 'activity.npc.work' });
    const offers = await e.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.lakeside_tales.wynn' });
    expect(offers.map((o) => o.dialogue)).toEqual(['dialogue.lakeside_tales.wynn']);
    const say = async (choice: string) => { const r = await e.dispatch('story.choose', { choice }); if (!r.ok) throw new Error(r.error.message); };
    expect((await e.dispatch('story.start', { dialogue: 'dialogue.lakeside_tales.wynn' })).ok).toBe(true);
    await say('offer');
    await e.dispatch('story.leave', {});
    await sys('inventory.give', { entity: 'player', item: 'item.lake_trout', quantity: 1 });
    expect((await e.dispatch('story.start', { dialogue: 'dialogue.lakeside_tales.wynn' })).ok).toBe(true);
    const rep0 = await e.query<number>('factions.reputation', { faction: 'faction.lowmere' });
    await say('give');
    await e.dispatch('story.leave', {});
    expect(await e.query('inventory.count', { entity: 'player', item: 'item.lakeside_tales.carved_float' })).toBe(1);
    expect((await e.query<{ id: string; status: string }[]>('story.quests')).find((q) => q.id === 'quest.lakeside_tales.supper')?.status).toBe('completed');
    // Its hook: finishing the errand spreads the word (reputation, chronicle) — once per completion event.
    expect(await e.query<number>('factions.reputation', { faction: 'faction.lowmere' })).toBe(rep0 + 3);
    expect((await e.query<{ text_key: string }[]>('story.chronicle')).map((c) => c.text_key)).toContain('hook.lakeside_tales.supper_done');
    expect(await e.query('hooks.state', { hook: 'hook.lakeside_tales.supper_done' })).toMatchObject({ fired: 1 });
  }, 30_000);
});

describe('hooks: the declarative extension API', () => {
  const hookPack = (hooks: unknown[]): RawPack => pack('hooky', [{ path: 'h.json', data: { type: 'hook', definitions: hooks } }]);
  const chronicle = (text_key: string) => ({ chronicle: { text_key, importance: 1 } });
  const session = async (hooks: unknown[]) => (await newSession({ seed: 'hooks', character: HERO, extraPacks: [testPack, hookPack(hooks)] })).session;
  const lines = (s: Awaited<ReturnType<typeof session>>, key: string) => s.query<{ text_key: string }[]>('story.chronicle', { kinds: ['quest', 'choice', 'event', 'note'], limit: 500 }).filter((c) => c.text_key === key).length;

  it('match, conditions, once and cooldown; hooks never trigger hooks', async () => {
    const s = await session([
      { id: 'hook.hooky.daily', on: 'time.day_started', cooldown_days: 3, effects: [chronicle('item.lake_perch.name')] },
      { id: 'hook.hooky.once', on: 'time.day_started', once: true, effects: [chronicle('item.lake_trout.name')] },
      { id: 'hook.hooky.rich', on: 'time.day_started', conditions: { money: 100000 }, effects: [chronicle('item.lake_perch.desc')] },
      { id: 'hook.hooky.trout', on: 'inventory.item_acquired', match: { item: 'item.lake_trout', entity: 'player' }, effects: [{ start_quest: 'quest.main.lantern' }] },
      { id: 'hook.hooky.chain', on: 'quests.started', effects: [chronicle('item.lake_trout.desc')] },
    ]);
    advance(s, 10 * 24 * 60);
    expect(lines(s, 'item.lake_perch.name')).toBe(4); // days 1, 4, 7, 10
    expect(lines(s, 'item.lake_trout.name')).toBe(1);
    expect(lines(s, 'item.lake_perch.desc')).toBe(0); // condition never held
    play_sys(s, 'inventory.give', { entity: 'player', item: 'item.lake_perch', quantity: 1 });
    expect(s.query('hooks.state', { hook: 'hook.hooky.trout' })).toBeNull(); // match on the item
    play_sys(s, 'inventory.give', { entity: 'player', item: 'item.lake_trout', quantity: 1 });
    expect(s.query<{ id: string }[]>('story.quests').map((q) => q.id)).toContain('quest.main.lantern');
    expect(lines(s, 'item.lake_trout.desc')).toBe(0); // the quest a hook started does not fire another hook
    play_sys(s, 'story.apply', { effects: [{ start_quest: 'quest.main.bell' }] });
    expect(lines(s, 'item.lake_trout.desc')).toBe(1); // …but a quest started any other way does
    expect(s.runtime.verify()).toEqual([]);
  });

  it('refused at load: unknown events, undocumented fields, fights, bad references', () => {
    const r = loadContent(bundled(), [hookPack([
      { id: 'hook.hooky.a', on: 'npcs.level_changed', effects: [chronicle('item.lake_perch.name')] },
    ]), pack('hooky2', [{ path: 'h.json', data: { type: 'hook', definitions: [{ id: 'hook.hooky2.b', on: 'combat.ended', match: { secret: 1 }, effects: [chronicle('item.lake_perch.name')] }] } }]),
    pack('hooky3', [{ path: 'h.json', data: { type: 'hook', definitions: [{ id: 'hook.hooky3.c', on: 'combat.ended', effects: [{ combat: 'encounter.yard_construct' }] }] } }]),
    pack('hooky4', [{ path: 'h.json', data: { type: 'hook', definitions: [{ id: 'hook.hooky4.d', on: 'combat.ended', effects: [{ give: { item: 'item.nothing', quantity: 1 } }] }] } }])], none, GAME_VERSION);
    expect(r.registry.issues.filter((i) => i.severity === 'error')).toEqual([]);
    for (const id of ['hooky', 'hooky2', 'hooky3', 'hooky4']) expect(status(r, id).status).toBe('failed');
    expect(status(r, 'hooky2').issues.map((i) => i.message).join()).toMatch(/documented payload fields/);
    expect(status(r, 'hooky3').issues.map((i) => i.message).join()).toMatch(/cannot start a fight/);
    expect(status(r, 'hooky4').issues.map((i) => i.message).join()).toMatch(/missing item "item.nothing"/);
  });

  it('entry_points are reported as ignored: no mod code ever runs', () => {
    const r = loadContent(bundled(), [pack('scripted', [], { entry_points: ['main.js'] })], none, GAME_VERSION);
    expect(status(r, 'scripted').status).toBe('active');
    expect(status(r, 'scripted').issues.map((i) => i.message).join()).toMatch(/not supported/);
  });
});
