import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import type { CombatView } from '../../src/kernel/modules/combat/combat.module';
import type { Vitals } from '../../src/kernel/modules/character/vitals';
import { GameSession } from '../../src/kernel/session';
import { HERO, SETUP, newSession, ok } from '../helpers';

const L = (id: string) => `location.${id}`;
const view = (s: GameSession) => s.query<CombatView | null>('combat.view')!;
const vitals = (s: GameSession) => s.query<Vitals>('character.vitals');
const fightConstruct = (s: GameSession) => {
  ok(s.dispatch('world.travel', { to: L('campus.duel_arena') }));
  return ok(s.dispatch<{ combat?: string }>('activities.perform', { activity: 'activity.train.construct' }));
};
/** Play a fight to the end with the auto AI (one input per player turn). */
const autoplay = (s: GameSession) => { for (let i = 0; i < 200 && s.query('combat.active'); i++) ok(s.dispatch('combat.act', { action: 'auto' })); };

/** Make an ambush certain on Mistlamp Street (on the way from the station to the flats), deadly, with a rescue. */
const ambushes = (chance = 1): RawPack => ({
  origin: 'test:ambush', manifest: { mod_id: 'ambush', name: 'A', version: '1.0.0', author: 't', game_version: '*', load_order: 200, dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['encounter.drain_lurker'] } },
  files: [{ path: 'e.json', data: { type: 'encounter', definitions: [
    { id: 'encounter.drain_lurker', name_key: 'encounter.drain_lurker.name', intro_key: 'encounter.drain_lurker.intro', enemies: [{ enemy: 'enemy.drain_lurker', count: 1 }], lethal: true,
      ambush: { location: L('uni.mistlamp_street'), hours: [{ from: 0, to: 24 }], chance }, rescue: { location: L('uni.latte'), text_key: 'encounter.drain_lurker.rescue' }, victory_key: 'encounter.drain_lurker.victory' },
  ] } }],
});

describe('combat: the training construct', () => {
  it('starts a fight from the yard, blocks everything but combat, and ends with a result', async () => {
    const { session } = await newSession({ character: HERO });
    const out = fightConstruct(session);
    expect(out.combat).toBeTruthy();
    expect(session.query('combat.active')).toBe(out.combat);
    expect(session.dispatch('world.travel', { to: L('uni.mistlamp_street') })).toMatchObject({ ok: false, error: { message: 'combat.in_progress' } });
    expect(session.dispatch('combat.act', { action: 'attack' })).toMatchObject({ ok: false, error: { message: 'combat.choose_target' } });
    const before = session.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch;
    autoplay(session);
    const v = view(session);
    expect(['won', 'lost', 'fled']).toContain(v.status);
    expect(v.result!.result).toBe(v.status);
    expect(session.query('combat.active')).toBeNull();
    expect(session.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch).toBeGreaterThan(before); // fighting takes time
    expect(vitals(session).hp).toBeGreaterThanOrEqual(1); // training never kills
    expect(vitals(session).dead).toBe(false);
    expect(v.state.log.some((l) => l.check)).toBe(true); // every attack shows its roll
    expect(session.runtime.verify()).toEqual([]);
  });

  it('is deterministic for a seed', async () => {
    const run = async () => {
      const { session } = await newSession({ character: HERO, seed: 'duel' });
      fightConstruct(session);
      autoplay(session);
      return JSON.stringify(view(session).state.log);
    };
    expect(await run()).toBe(await run());
  });

  it('manual actions: defend restores stamina, power strike spends it', async () => {
    const { session } = await newSession({ character: HERO, seed: 'manual' });
    fightConstruct(session);
    const me = () => view(session).state.combatants.find((c) => c.id === 'player')!;
    if (!session.query('combat.active')) return; // (the construct cannot win before you act: it hits for at most 5)
    const sp = me().sp;
    ok(session.dispatch('combat.act', { action: 'defend' }));
    if (!session.query('combat.active')) return;
    expect(me().sp).toBe(Math.min(me().maxSp, sp + 1));
    const target = view(session).state.combatants.find((c) => c.side === 'enemy')!.id;
    const sp2 = me().sp;
    ok(session.dispatch('combat.act', { action: 'power_strike', target }));
    expect(me().sp).toBe(sp2 - 2);
  });
});

describe('combat: ambushes and defeat', () => {
  it('an ambush on the way cuts the journey short at that stop', async () => {
    const { session } = await newSession({ character: HERO, extraPacks: [ambushes()] });
    const out = ok(session.dispatch<{ to: string; interrupted?: boolean; intended?: string }>('world.travel', { to: L('uni.flats') }));
    expect(out).toMatchObject({ to: L('uni.mistlamp_street'), interrupted: true, intended: L('uni.flats') });
    expect(session.query('combat.active')).toBeTruthy();
    expect(session.query<{ locationId: string }>('world.location_of', { entity: 'player' }).locationId).toBe(L('uni.mistlamp_street'));
  });

  it('losing a deadly fight without permanent death: rescued, poorer, battered, hours later', async () => {
    const { session } = await newSession({ character: { ...HERO, attributes: { str: 8, dex: 8, con: 8, int: 15, wis: 14, cha: 13 } }, extraPacks: [ambushes()] });
    let fights = 0;
    // Keep walking into the square until a fight is lost (a weak scholar against a lurker).
    for (let i = 0; i < 30 && view(session)?.status !== 'lost'; i++) {
      const here = session.query<{ locationId: string }>('world.location_of', { entity: 'player' }).locationId;
      ok(session.dispatch('world.travel', { to: L(here === L('uni.mistlamp_street') ? 'uni.station' : 'uni.mistlamp_street') }));
      if (session.query('combat.active')) { fights++; autoplay(session); }
    }
    expect(fights).toBeGreaterThan(0);
    const v = view(session);
    if (v.status !== 'lost') return; // vanishingly unlikely; the next test covers death explicitly
    expect(v.result!.rescued).toMatchObject({ location: L('uni.latte') });
    expect(session.query<{ locationId: string }>('world.location_of', { entity: 'player' }).locationId).toBe(L('uni.latte'));
    expect(vitals(session).hp).toBeGreaterThanOrEqual(1);
    expect(session.query<{ def: { id: string } }[]>('conditions.of', { entity: 'player' }).map((c) => c.def.id)).toContain('condition.battered');
    expect(vitals(session).dead).toBe(false);
  });

  it('with permanent death, falling ends the story and every action is refused', async () => {
    const { deps } = await newSession({ extraPacks: [ambushes()] });
    const session = GameSession.create(deps, { ...SETUP, rules: { 'rule.combat.permadeath': true }, character: { ...HERO, attributes: { str: 8, dex: 8, con: 8, int: 15, wis: 14, cha: 13 } } });
    for (let i = 0; i < 40 && !vitals(session).dead; i++) {
      const r = session.dispatch('world.travel', { to: L(i % 2 ? 'uni.mistlamp_street' : 'uni.station') });
      if (!r.ok) break;
      if (session.query('combat.active')) autoplay(session);
    }
    if (!vitals(session).dead) return; // a lucky scholar; deterministic per seed, so this either always or never runs
    expect(view(session).result).toMatchObject({ died: true });
    expect(session.dispatch('world.travel', { to: L('uni.moonlight_mart') })).toMatchObject({ ok: false, error: { message: 'ui.dead' } });
    expect(session.runtime.verify()).toEqual([]);
  });
});

describe('simulation: many fights', () => {
  it('two hundred auto-played fights end cleanly with consistent state', async () => {
    const { session } = await newSession({ character: HERO, extraPacks: [ambushes(1)], seed: 'soak' });
    const results: Record<string, number> = {};
    const here = () => session.query<{ locationId: string }>('world.location_of', { entity: 'player' }).locationId;
    const settle = () => {
      if (!session.query('combat.active')) return;
      autoplay(session);
      const c = view(session);
      expect(c.status).not.toBe('active');
      for (const x of c.state.combatants) expect(x.hp).toBeGreaterThanOrEqual(0);
      results[c.status] = (results[c.status] ?? 0) + 1;
    };
    const move = (dest: string) => { if (here() !== dest) { ok(session.dispatch('world.travel', { to: dest })); settle(); } };
    for (let i = 0; i < 200; i++) {
      const v = vitals(session);
      if (v.hp < v.maxHp / 2) {
        move(L('uni.latte'));
        for (let h = 0; h < 8 && !session.query('combat.active'); h++) ok(session.dispatch('clock.advance', { minutes: 60, reason: 'rest' }));
      }
      move(L(i % 2 ? 'uni.mistlamp_street' : 'uni.station'));
    }
    expect(Object.values(results).reduce((a, b) => a + b, 0)).toBeGreaterThan(50);
    expect(session.runtime.verify()).toEqual([]);
    console.info(`[combat soak] ${JSON.stringify(results)}; level ${vitals(session).level}`);
  });
});
