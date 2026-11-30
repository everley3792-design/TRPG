import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { NpcPresence } from '../../src/kernel/modules/npcs/npcs.module';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';

type Rel = { values: { affection: number; trust: number; respect: number; familiarity: number }; stage: string; met: boolean };
type Mem = { memory_id: string; type: string; importance: number; valence: number; persistence: string; source_memory: string | null; source_entity: string | null; owner_id: string };
const L = (id: string) => `location.${id}`;
const rel = (s: GameSession, from: string, to: string) => s.query<Rel>('relationships.get', { from, to });
const advance = (s: GameSession, minutes: number) => { for (let left = minutes; left > 0; left -= 60) ok(s.dispatch('clock.advance', { minutes: Math.min(60, left), reason: 't' })); };
const travel = (s: GameSession, to: string) => { if (s.query<{ locationId: string }>('world.location_of', { entity: 'player' }).locationId !== L(to)) ok(s.dispatch('world.travel', { to: L(to) })); };
const where = (s: GameSession, id: string) => s.query<{ locationId: string } | null>('world.location_of', { entity: id })?.locationId;
/** Go to wherever `npc` is now (and wait for them to be awake). */
function meet(s: GameSession, npc: string): void {
  for (let i = 0; i < 48; i++) {
    const act = s.query<{ activityId: string } | null>('activities.current', { entity: npc })?.activityId;
    if (act && act !== 'activity.sleep' && act !== 'activity.travel.walk') {
      if (where(s, npc) !== where(s, 'player')) s.dispatch('world.travel', { to: where(s, npc)! });
      if (where(s, npc) === where(s, 'player')) return;
    }
    advance(s, 60);
  }
  throw new Error(`could not find ${npc} awake`);
}
const session = async (seed = 'social') => (await newSession({ seed, character: HERO })).session;

describe('social graph and relationships', () => {
  it('seeds the social graph from content: directed, multi-variable ties', async () => {
    const s = await session();
    expect(s.query('relationships.ties', { entity: 'npc.sofia_crawford' })).toEqual(expect.arrayContaining([{ other: 'npc.ranger_tobin', type: 'mentor' }, { other: 'npc.prof_emba', type: 'colleague' }]));
    const pupil = rel(s, 'npc.sofia_crawford', 'npc.ranger_tobin');
    const mentor = rel(s, 'npc.ranger_tobin', 'npc.sofia_crawford');
    expect(pupil.values).toMatchObject({ affection: 40, trust: 50, respect: 50, familiarity: 70 });
    expect(mentor.values.respect).toBe(70); // not symmetric: the old ranger thinks more of her than she knows
    expect(rel(s, 'npc.charlotte_lin', 'npc.chloe_sterling').stage).toBe('acquaintance'); // rivals: familiar, not fond
    expect(rel(s, 'npc.latte_manager', 'player')).toMatchObject({ stage: 'stranger', met: false });
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('player interactions', () => {
  it('introductions: only in person, only once; the name becomes known and shown', async () => {
    const s = await session();
    const far = s.dispatch('social.introduce', { npc: 'npc.guard_wu' });
    expect(far.ok).toBe(false);
    if (!far.ok) expect(far.error.message).toBe('social.not_here');
    travel(s, 'uni.latte'); // Anna's morning shift
    expect(s.query<NpcPresence[]>('npcs.at', { location: L('uni.latte') })[0]).toMatchObject({ id: 'npc.latte_manager', name_key: null });
    const chatFirst = s.dispatch('social.chat', { npc: 'npc.latte_manager', topic: 'topic.food' });
    expect(chatFirst.ok).toBe(false);
    const before = s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch;
    const r = s.dispatch<{ check: { outcome: string }; attitude: string; stage: string }>('social.introduce', { npc: 'npc.latte_manager' });
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.result.stage).toBe('first_meeting');
    expect(s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch - before).toBe(5);
    expect(s.query<NpcPresence[]>('npcs.at', { location: L('uni.latte') })[0]).toMatchObject({ name_key: 'npc.latte_manager.name', attitude: expect.any(String) });
    expect(s.dispatch('social.introduce', { npc: 'npc.latte_manager' }).ok).toBe(false);
    expect(s.query<{ id: string }[]>('social.people').map((p) => p.id)).toEqual(['npc.latte_manager']);
    // Both remember it: she (lasting), the player (journal).
    expect(s.query<Mem[]>('memory.of', { owner: 'npc.latte_manager', subject: 'player' })[0]).toMatchObject({ type: 'player.introduce', persistence: 'lasting' });
    expect(s.query<{ journal: unknown[] }>('social.person', { npc: 'npc.latte_manager' }).journal).toHaveLength(1);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('conversation: interests please, dislikes grate, both are learned; kindness repeated the same day counts for less', async () => {
    const s = await session('chat');
    travel(s, 'uni.latte');
    ok(s.dispatch('social.introduce', { npc: 'npc.latte_manager' }));
    const aff = () => rel(s, 'npc.latte_manager', 'player').values.affection;
    const a0 = aff();
    const liked = s.dispatch<{ reaction: string; learned: string | null; diminished: boolean }>('social.chat', { npc: 'npc.latte_manager', topic: 'topic.food' });
    expect(liked.ok && liked.result).toMatchObject({ reaction: 'liked', learned: 'likes', diminished: true }); // the introduction was kindness too
    const a1 = aff();
    expect(a1).toBeGreaterThanOrEqual(a0);
    const disliked = s.dispatch<{ reaction: string; learned: string | null }>('social.chat', { npc: 'npc.latte_manager', topic: 'topic.fighting' });
    expect(disliked.ok && disliked.result).toMatchObject({ reaction: 'disliked', learned: 'dislikes' });
    expect(aff()).toBeLessThan(a1);
    expect(s.query('social.person', { npc: 'npc.latte_manager' })).toMatchObject({ likes: ['topic.food'], dislikes: ['topic.fighting'] });
    // Same check, same topic — but the fifth kindness of the day is worth far less than the first.
    const gains: number[] = [];
    for (let i = 0; i < 4; i++) { const b = aff(); ok(s.dispatch('social.chat', { npc: 'npc.latte_manager', topic: 'topic.food' })); gains.push(aff() - b); }
    expect(Math.max(...gains.slice(2))).toBeLessThan(5);
    expect(rel(s, 'player', 'npc.latte_manager').values.familiarity).toBeGreaterThan(8);
  });

  it('gifts: preferences matter, the item changes hands, two a day at most', async () => {
    const s = await session('gift');
    travel(s, 'uni.latte');
    ok(s.dispatch('social.introduce', { npc: 'npc.latte_manager' }));
    // A test character has no croissants: give some through the inventory owner, as a shop would.
    const give = (item: string) => s.runtime.dispatch('inventory.give', { entity: 'player', item, quantity: 1 }, { source: 'system' });
    expect(give('item.croissant').ok).toBe(true);
    expect(give('item.rice_ball').ok).toBe(true);
    expect(give('item.water_bottle').ok).toBe(true);
    const a0 = rel(s, 'npc.latte_manager', 'player').values.affection;
    const loved = s.dispatch<{ reaction: string }>('social.gift', { npc: 'npc.latte_manager', item: 'item.croissant' });
    expect(loved.ok && loved.result.reaction).toBe('loved');
    const a1 = rel(s, 'npc.latte_manager', 'player').values.affection;
    expect(a1 - a0).toBeGreaterThanOrEqual(4);
    expect(s.query('inventory.count', { entity: 'npc.latte_manager', item: 'item.croissant' })).toBe(1);
    const plain = s.dispatch<{ reaction: string }>('social.gift', { npc: 'npc.latte_manager', item: 'item.rice_ball' });
    expect(plain.ok && plain.result.reaction).toBe('accepted');
    expect(rel(s, 'npc.latte_manager', 'player').values.affection - a1).toBeLessThan(a1 - a0);
    const third = s.dispatch('social.gift', { npc: 'npc.latte_manager', item: 'item.water_bottle' });
    expect(!third.ok && third.error.message).toBe('social.enough_gifts');
    expect(s.query('social.person', { npc: 'npc.latte_manager' })).toMatchObject({ giftLikes: ['item.croissant'] });
  });

  it('rudeness is remembered, lasting, and passed on to others as gossip — once per listener, weaker each telling', async () => {
    const s = await session('gossip');
    const gossip: DomainEvent[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'social.gossip') gossip.push(e); });
    // Duoduo spends her evenings in North Hall with half the first-year floor.
    meet(s, 'npc.duoduo_bramble');
    ok(s.dispatch('social.rude', { npc: 'npc.duoduo_bramble' }));
    const insult = s.query<Mem[]>('memory.of', { owner: 'npc.duoduo_bramble', subject: 'player' })[0]!;
    expect(insult).toMatchObject({ type: 'player.rude', importance: 6, valence: -3, persistence: 'lasting' });
    expect(['wary', 'cold', 'hostile']).toContain(s.query<{ attitude: string }>('social.person', { npc: 'npc.duoduo_bramble' }).attitude);
    travel(s, 'campus.north_dorm'); // stay nearby so the house is simulated in detail
    advance(s, 10 * 1440);
    expect(gossip.length).toBeGreaterThan(0);
    const heard = s.db.all<{ owner_id: string; n: number; importance: number; valence: number }>(
      "SELECT owner_id, count(*) AS n, max(importance) AS importance, max(valence) AS valence FROM memories WHERE source_memory = ? GROUP BY owner_id", [insult.memory_id]);
    expect(heard.length).toBeGreaterThan(0);
    for (const h of heard) {
      expect(h.n).toBe(1); // never the same story twice
      expect(h.importance).toBeLessThan(6);
      expect(h.valence).toBeLessThan(0);
    }
    // Someone who heard it before meeting the player carries it into the meeting.
    const listener = heard[0]!.owner_id;
    expect(s.query<number>('memory.opinion', { owner: listener, subject: 'player' })).toBeLessThan(0);
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('autonomous social life', () => {
  it('over two weeks NPCs talk, grow familiar, form opinions and act on free will — with every value in bounds', async () => {
    const s = await session('life');
    const reasons = new Set<string>();
    const before = rel(s, 'npc.duoduo_bramble', 'npc.jay_huang').values.familiarity;
    travel(s, 'campus.bell_square');
    for (let h = 0; h < 14 * 24; h++) {
      advance(s, 60);
      for (const id of ['npc.duoduo_bramble', 'npc.jay_huang', 'npc.kyra_vance', 'npc.vivian_hsu', 'npc.mira_kovac', 'npc.lian_sylvaine']) {
        const st = s.query<{ plan: { reason: string } | null }>('npcs.state', { npc: id });
        if (st.plan) reasons.add(st.plan.reason);
      }
    }
    expect(rel(s, 'npc.duoduo_bramble', 'npc.jay_huang').values.familiarity).toBeGreaterThan(before);
    expect(reasons.has('schedule')).toBe(true);
    expect([...reasons].some((r) => r !== 'schedule')).toBe(true); // somebody chose otherwise at least once
    const bad = s.db.get<{ n: number }>('SELECT count(*) AS n FROM relationships WHERE value < -100 OR value > 100')!.n;
    expect(bad).toBe(0);
    // No one is starved of company by the end (the social need is part of the routine).
    for (const npc of s.runtime.content.list('npc')) {
      const social = s.query<{ id: string; state: string }[]>('needs.of', { entity: npc.id }).find((n) => n.id === 'need.social');
      expect(social?.state, npc.id).not.toBe('critical');
    }
    expect(s.runtime.verify()).toEqual([]);
  });

  it('memories fade unless lasting, and each owner keeps at most 200', async () => {
    const s = await session('fade');
    const rec = (importance: number, persistence: 'lasting' | 'fading') => s.runtime.dispatch('memory.record', { owner: 'npc.jay_huang', type: 'test.note', importance, valence: 0, text_key: 'x', persistence }, { source: 'system' });
    expect(rec(2, 'fading').ok).toBe(true);
    expect(rec(2, 'lasting').ok).toBe(true);
    advance(s, 7 * 1440);
    const left = s.query<Mem[]>('memory.of', { owner: 'npc.jay_huang', limit: 500 }).filter((m) => m.type === 'test.note');
    expect(left.map((m) => m.persistence)).toEqual(['lasting']);
    for (let i = 0; i < 230; i++) rec(1 + (i % 9), 'fading');
    expect(s.db.get<{ n: number }>("SELECT count(*) AS n FROM memories WHERE owner_id = 'npc.jay_huang'")!.n).toBe(200);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('an adjustment to an NPC (abstract needs) leaves its timeline alone, so integration still adds up', async () => {
    const s = await session('adjust');
    travel(s, 'uni.latte');
    ok(s.dispatch('social.introduce', { npc: 'npc.latte_manager' }));
    advance(s, 180);
    ok(s.dispatch('social.chat', { npc: 'npc.latte_manager', topic: 'topic.food' })); // restores her company need via needs.adjust
    advance(s, 3 * 1440);
    expect(s.runtime.verify()).toEqual([]);
  });
});
