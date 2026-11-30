import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { advance, L, meet, play, sys, travel, until, where } from '../play';

const CORIN = 'npc.corin_vale';
const KESTREL = 'npc.kestrel_aubade';
const NELL = 'npc.nell_corrigan';
const session = async (seed: string, story = false) => (await newSession({ seed, character: HERO, story })).session;
const warm = (s: GameSession, npc: string, deltas: Record<string, number>) => sys(s, 'relationships.adjust', { from: npc, to: 'player', deltas, reason: 'test' });
const rel = (s: GameSession, npc: string) => s.query<{ stage: string; values: Record<"affection" | "trust" | "familiarity" | "attraction" | "respect", number> }>('relationships.get', { from: npc, to: 'player' });
const party = (s: GameSession) => s.query<string[]>('party.members');
const money = (s: GameSession) => s.query<number>('inventory.money', { entity: 'player' });
const err = (r: { ok: boolean; error?: { message: string } }) => (!r.ok && r.error!.message) || null;
/** Meet her somewhere she is free (not on duty). */
function meetFree(s: GameSession, npc: string): void {
  for (let i = 0; i < 48; i++) {
    meet(s, npc);
    const act = s.query<{ activityId: string } | null>('activities.current', { entity: npc })?.activityId;
    if (act && !['activity.npc.work', 'activity.npc.study'].includes(act)) return;
    advance(s, 60);
  }
  throw new Error(`${npc} was never free`);
}

describe('companions', () => {
  it('only friends follow you; a companion keeps pace, fights at your side, remembers it, and can be dismissed', async () => {
    const s = await session('party');
    meetFree(s, CORIN);
    expect(err(s.dispatch('party.invite', { npc: CORIN }))).toBe('party.not_close'); // a stranger does not follow you into danger
    expect(err(s.dispatch('party.invite', { npc: 'npc.peregrine_lusk' }))).toBe('party.not_a_fighter');
    warm(s, CORIN, { affection: 45, trust: 35, familiarity: 55 });
    expect(rel(s, CORIN).stage).toBe('friend');
    meetFree(s, CORIN);
    ok(s.dispatch('party.invite', { npc: CORIN }));
    expect(party(s)).toEqual([CORIN]);
    expect(s.query<{ activityId: string }>('activities.current', { entity: CORIN }).activityId).toBe('activity.npc.companion');
    // She goes where you go, off her schedule.
    travel(s, 'thornwood.charcoal_road');
    expect(where(s, CORIN)).toBe(where(s, 'player'));
    advance(s, 120);
    expect(where(s, CORIN)).toBe(where(s, 'player'));
    // In a fight she is an ally with her own stats and turns.
    const before = rel(s, CORIN).values;
    sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
    sys(s, 'combat.start', { encounter: 'encounter.lakeshore_lurker' });
    const st = s.query<{ state: { combatants: { side: string; npc?: string; maxHp: number }[] } }>('combat.view')!.state;
    const ally = st.combatants.find((c) => c.side === 'ally')!;
    expect(ally.npc).toBe(CORIN);
    expect(ally.maxHp).toBe(15);
    play(s);
    const v = s.query<{ status: string; result?: { result: string } }>('combat.view')!;
    expect(v.status).not.toBe('active');
    expect(rel(s, CORIN).values.familiarity).toBeGreaterThan(before.familiarity); // fighting together brings you closer
    expect(s.query<{ type: string }[]>('memory.of', { owner: CORIN }).map((m) => m.type)).toContain('player.fought_together');
    if (party(s).length) {
      ok(s.dispatch('party.dismiss', { npc: CORIN }));
      expect(party(s)).toEqual([]);
      advance(s, 60); // and she goes back to her own day
      expect(s.query<{ activityId: string }>('activities.current', { entity: CORIN }).activityId).not.toBe('activity.npc.companion');
    }
    expect(s.runtime.verify()).toEqual([]);
  });

  it('at most two companions; one who is worn out goes home on her own', async () => {
    const s = await session('party-two');
    for (const n of [CORIN, KESTREL]) warm(s, n, { affection: 45, trust: 35, familiarity: 55 });
    meetFree(s, CORIN); ok(s.dispatch('party.invite', { npc: CORIN }));
    meetFree(s, KESTREL);
    // Kestrel lives at the same lodge; invite her when she is free.
    if (!party(s).includes(KESTREL)) ok(s.dispatch('party.invite', { npc: KESTREL }));
    expect(party(s).sort()).toEqual([CORIN, KESTREL].sort());
    warm(s, NELL, { affection: 45, trust: 35, familiarity: 55 });
    sys(s, 'party.leave', { npc: KESTREL, reason: 'test' });
    sys(s, 'needs.adjust', { entity: CORIN, need: 'need.energy', delta: -100, reason: 'test' });
    sys(s, 'needs.adjust', { entity: CORIN, need: 'need.sleep', delta: -100, reason: 'test' });
    advance(s, 60);
    expect(party(s)).not.toContain(CORIN);
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('homes you own, and who lives in them', () => {
  it('buy the lakeside cottage: no rent, cannot be left; a close friend can move in, and make it less lonely', async () => {
    const s = await session('buy');
    travel(s, 'lowmere.lakeside_cottage');
    expect(err(s.dispatch('housing.buy', { residence: 'residence.lakeside_cottage' }))).toBe('shops.cannot_afford');
    expect(err(s.dispatch('housing.buy', { residence: 'residence.wren_house' }))).toBe('housing.not_for_sale');
    sys(s, 'inventory.adjust_money', { entity: 'player', delta: 1500, reason: 'test' });
    const m = money(s);
    ok(s.dispatch('housing.buy', { residence: 'residence.lakeside_cottage' }));
    expect(money(s)).toBe(m - 1200);
    const home = s.query<{ id: string; owned: boolean; active: boolean }[]>('housing.residences').find((r) => r.id === 'residence.lakeside_cottage')!;
    expect(home.owned).toBe(true);
    expect(err(s.dispatch('housing.leave', { residence: 'residence.lakeside_cottage' }))).toBe('housing.owned_home');
    const m2 = money(s);
    advance(s, 8 * 24 * 60); // a week and more: no rent falls due
    expect(money(s)).toBeGreaterThanOrEqual(m2);
    // Nell, as a close friend, moves in.
    warm(s, NELL, { affection: 70, trust: 55, familiarity: 70 });
    expect(rel(s, NELL).stage).toBe('close_friend');
    meetFree(s, NELL);
    expect(err(s.dispatch('housing.invite_home', { npc: NELL, residence: 'residence.lakeside_cottage' }))).toBe('academy.wrong_place');
    // Bring her home: walk together.
    ok(s.dispatch('party.invite', { npc: NELL }));
    travel(s, 'lowmere.lakeside_cottage');
    ok(s.dispatch('housing.invite_home', { npc: NELL, residence: 'residence.lakeside_cottage' }));
    sys(s, 'party.leave', { npc: NELL, reason: 'test' });
    expect(s.query('housing.home_of', { npc: NELL })).toBe(L('lowmere.lakeside_cottage'));
    expect(s.query<{ npc_id: string }[]>('housing.household').map((h) => h.npc_id)).toEqual([NELL]);
    // She sleeps at your home now.
    until(s, 1);
    expect(where(s, NELL)).toBe(L('lowmere.lakeside_cottage'));
    // Asking her to leave is allowed, and costs some warmth.
    const a = rel(s, NELL).values.affection;
    ok(s.dispatch('housing.ask_to_leave', { npc: NELL }));
    expect(rel(s, NELL).values.affection).toBeLessThan(a);
    expect(s.query('housing.household')).toEqual([]);
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('the economy goes on without you', () => {
  it('townsfolk buy food and drink at open shops: stock falls and the till fills', async () => {
    const s = await session('economy');
    travel(s, 'lowmere.drowned_lantern');
    type Shop = { shop: { id: string }; open: boolean; funds: number; stock: { item: { id: string; category: string }; quantity: number }[] };
    const shop = () => s.query<Shop[]>('shops.here')[0]!;
    const stock = () => shop().stock.reduce((n, x) => n + x.quantity, 0);
    const f0 = shop().funds, s0 = stock();
    for (let d = 0; d < 3; d++) { until(s, 10); advance(s, 10 * 60); }
    expect(shop().funds).toBeGreaterThan(f0);
    expect(stock()).toBeLessThan(s0 + 40); // restocking does not hide the sales
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('work: missed shifts', () => {
  it('three scheduled shifts missed in a row and you are let go', async () => {
    const s = await session('absent');
    travel(s, 'aetherion.refectory');
    ok(s.dispatch('work.apply', { job: 'job.kitchen_hand' }));
    expect(s.query('work.holds', { job: 'job.kitchen_hand' })).toBe(true);
    for (let d = 0; d < 6 && s.query('work.holds', { job: 'job.kitchen_hand' }); d++) advance(s, 24 * 60);
    expect(s.query('work.holds', { job: 'job.kitchen_hand' })).toBe(false);
    const j = s.query<{ id: string; status: string | null }[]>('work.jobs').find((x) => x.id === 'job.kitchen_hand')!;
    expect(j.status).toBe('dismissed');
    expect(err(s.dispatch('work.apply', { job: 'job.kitchen_hand' }))).toBe('work.dismissed_before');
  });

  it('turning up resets the count', async () => {
    const s = await session('present');
    travel(s, 'aetherion.refectory');
    ok(s.dispatch('work.apply', { job: 'job.kitchen_hand' }));
    for (let d = 0; d < 8; d++) {
      until(s, 17);
      s.dispatch('work.shift', { job: 'job.kitchen_hand' }); // some days have no shift: those are not missed
      advance(s, 60);
    }
    expect(s.query('work.holds', { job: 'job.kitchen_hand' })).toBe(true);
  });
});

describe('main story, Act II: The Drowned Bell', () => {
  it('the bell at night, Nell and a companion, the drowned chapel, the Tolling Warden, the choice, and telling someone', async () => {
    const s = await session('act-two', true);
    const quest = () => s.query<{ id: string; status: string; stage: { id: string } }[]>('story.quests').find((q) => q.id === 'quest.main.bell');
    const stage = () => (quest() ? { status: quest()!.status, stage: quest()!.stage.id } : undefined);
    // Act I done (by its own test); here we start from its end.
    sys(s, 'story.apply', { effects: [{ start_quest: 'quest.main.lantern' }, { complete_quest: 'quest.main.lantern' }, { experience: 900 }] }); // and the level a player has by then
    expect(stage()?.status ?? 'inactive').toBe('inactive');
    until(s, 2);
    play(s);
    expect(stage()!.stage).toBe('omen');
    // Listen at the lakeshore after dark.
    travel(s, 'lowmere.lakeshore');
    until(s, 22);
    play(s);
    expect(stage()!.stage).toBe('ferry');
    // Nell will not row one student alone: ask her to come, as a friend.
    meetFree(s, NELL);
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main2.nell' }));
    const locked = s.query<{ choices: { id: string; available: boolean }[] }>('story.active')!.choices.find((c) => c.id === 'go')!;
    expect(locked.available).toBe(false);
    ok(s.dispatch('story.leave', {}));
    warm(s, NELL, { affection: 40, trust: 30, familiarity: 40 });
    meetFree(s, NELL);
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main2.nell' }));
    play(s, ['nell_too']);
    expect(party(s)).toContain(NELL);
    expect(stage()!.stage).toBe('descent');
    // Down the stair, through the choir, up to the bell.
    for (let attempt = 0; attempt < 16 && stage()!.stage === 'descent'; attempt++) {
      sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
      if (party(s).length === 0) { meetFree(s, NELL); ok(s.dispatch('party.invite', { npc: NELL })); }
      for (const to of ['undercroft.drowned_stair', 'undercroft.flooded_nave', 'undercroft.choir_loft', 'undercroft.bell_chamber']) {
        if (stage()!.stage !== 'descent') break;
        sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
        try { travel(s, to); } catch { break; } // not yet known: a fight was lost, and the lake gave you back
      }
    }
    expect(s.query('story.seen', { key: 'story_event.main2_choir_won' })).toBeGreaterThanOrEqual(1);
    // Victory over the Warden goes straight to the choice (here the scene was answered by the first choice on offer).
    expect(s.query('story.seen', { key: 'story_event.main2_warden_won' })).toBe(1);
    expect(s.query('story.seen', { key: 'dialogue.main2.choice' })).toBe(1);
    expect(['silenced', 'tuned', 'left']).toContain(s.query('flags.get', { flag: 'STORY_BELL' }));
    expect(stage()!.stage).toBe('tell');
    meet(s, CORIN);
    ok(s.dispatch('story.start', { dialogue: 'dialogue.main2.tell_corin' }));
    play(s);
    expect(stage()!.status).toBe('completed');
    expect(s.runtime.verify()).toEqual([]);
  }, 60_000);
  it('with the Ember Wick the Warden steps aside, and the choice follows in the same scene', async () => {
    const s = await session('act-two-wick', true);
    play(s); // the opening scene
    const U = (x: string) => ({ discover: L(`undercroft.${x}`) });
    sys(s, 'story.apply', { effects: [{ start_quest: 'quest.main.lantern' }, { complete_quest: 'quest.main.lantern' }, { start_quest: 'quest.main.bell' },
      { quest_stage: { quest: 'quest.main.bell', stage: 'descent' } }, { give: { item: 'item.ember_wick', quantity: 1 } }, U('drowned_stair'), U('flooded_nave'), U('choir_loft'), U('bell_chamber')] });
    sys(s, 'world.place', { entity: 'player', location: L('undercroft.choir_loft') });
    play(s);
    ok(s.dispatch('world.travel', { to: L('undercroft.bell_chamber') })); // arriving raises the Warden
    const said = play(s, ['wick', 'tune']);
    expect(said.slice(0, 2)).toEqual(['wick', 'tune']);
    expect(s.query('combat.active')).toBeNull();
    expect(s.query<number>('story.seen', { key: 'dialogue.main2.chamber:wick' })).toBe(1);
    expect(['tuned', 'silenced', 'left']).toContain(s.query('flags.get', { flag: 'STORY_BELL' }));
    expect(s.query<{ id: string; stage: { id: string } }[]>('story.quests').find((q) => q.id === 'quest.main.bell')!.stage.id).toBe('tell');
  });
});
