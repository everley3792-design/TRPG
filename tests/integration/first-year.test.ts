import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { advance, L, meet, play, sys, travel, until, where } from '../play';

const quest = (s: GameSession, id: string) => s.query<{ id: string; status: string; stage: { id: string } }[]>('story.quests').find((q) => q.id === id);
const stress = (s: GameSession) => s.query<{ stress: number; band: string }>('wellbeing.state');
const money = (s: GameSession) => s.query<number>('inventory.money', { entity: 'player' });
const flag = (s: GameSession, f: string) => s.query('flags.get', { flag: f });

describe('the first day: the train, the ceremony and the thirteenth bell, North Hall, course week', () => {
  it('arrival starts it; the ceremony asks for a lamp and a major, then the bell and the fog; three roommates; enrolling finishes it', async () => {
    const s = (await newSession({ seed: 'first-day', character: HERO, story: true })).session;
    expect(s.query<{ dialogue: string }>('story.active')?.dialogue).toBe('dialogue.fy.arrival');
    play(s); // the red line to University Station
    expect(quest(s, 'quest.fy.welcome')?.stage.id).toBe('ceremony');
    expect(s.query('inventory.count', { entity: 'player', item: 'item.acceptance_message' })).toBe(1);
    until(s, 9);
    ok(s.dispatch('world.travel', { to: L('campus.bell_square') })); // (the travel helper would answer the scene itself)
    expect(s.query<{ dialogue: string }>('story.active')?.dialogue).toBe('dialogue.fy.ceremony');
    const said = play(s, ['answer', 'calm', 'artifice', 'stay']);
    expect(said).toEqual(expect.arrayContaining(['artifice', 'stay']));
    expect(flag(s, 'STORY_MAJOR')).toBe('artifice');
    expect(s.query('knowledge.has', { entity: 'player', key: 'npc.name:npc.charlotte_lin' })).toBe(true);
    expect(s.query('knowledge.has', { entity: 'player', key: 'npc.name:npc.kyra_vance' })).toBe(true); // she held the fog back
    expect(s.query('inventory.count', { entity: 'player', item: 'item.student_card' })).toBe(1);
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((c) => c.text_key)).toContain('chronicle.fy.thirteenth_bell');
    expect(quest(s, 'quest.fy.welcome')!.stage.id).toBe('dorm');
    ok(s.dispatch('world.travel', { to: L('campus.north_dorm') }));
    play(s, ['vivian', 'honest']);
    for (const n of ['npc.duoduo_bramble', 'npc.mira_kovac', 'npc.vivian_hsu']) expect(s.query('knowledge.has', { entity: 'player', key: `npc.name:${n}` }), n).toBe(true);
    expect(quest(s, 'quest.fy.welcome')!.stage.id).toBe('courses');
    ok(s.dispatch('academy.enroll', { course: 'course.artifice_intro' }));
    play(s);
    expect(quest(s, 'quest.fy.welcome')!.status).toBe('completed');
    expect(s.query('academy.year')).toBe(1);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('missing the ceremony is noticed', async () => {
    const s = (await newSession({ seed: 'missed', character: HERO, story: true })).session;
    play(s);
    advance(s, 26 * 60);
    travel(s, 'campus.main_gate');
    play(s);
    expect(s.query('story.seen', { key: 'dialogue.fy.ceremony_missed' })).toBe(1);
    expect(flag(s, 'STORY_MAJOR')).toBe('undeclared');
    expect(quest(s, 'quest.fy.welcome')!.stage.id).toBe('dorm');
  });
});

describe('chance happenings', () => {
  it('fire by weight where they fit, at most one every three hours, never when the rule is off', async () => {
    const s = (await newSession({ seed: 'random', character: HERO, story: true, random: true })).session;
    const fired: { event: string; at: number }[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'story.event_fired' && (e.payload as { random?: boolean }).random) fired.push({ event: (e.payload as { event: string }).event, at: s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch }); });
    play(s);
    for (let d = 0; d < 6; d++) for (const place of ['campus.bell_square', 'campus.cafeteria', 'campus.library', 'uni.mistlamp_street', 'central.plaza']) { travel(s, place); advance(s, 180); }
    expect(fired.length).toBeGreaterThanOrEqual(3);
    for (let i = 1; i < fired.length; i++) expect(fired[i]!.at - fired[i - 1]!.at).toBeGreaterThanOrEqual(180);
    expect(new Set(fired.map((f) => f.event)).size).toBeGreaterThanOrEqual(2);
    expect(s.query('story.active')).toBeNull();
    const off = (await newSession({ seed: 'random', character: HERO, story: true })).session;
    let any = 0;
    off.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'story.event_fired' && (e.payload as { random?: boolean }).random) any++; });
    play(off);
    for (let d = 0; d < 3; d++) { travel(off, 'campus.bell_square'); advance(off, 600); }
    expect(any).toBe(0);
  }, 60_000);
});

describe('stress', () => {
  it('rises with hunger and loss, eases with sleep; at 70 strained, at 90 overwhelmed; it lifts again', async () => {
    const s = (await newSession({ seed: 'stress', character: HERO })).session;
    expect(stress(s)).toEqual({ stress: 25, band: 'calm' });
    sys(s, 'wellbeing.adjust', { delta: 50, reason: 'test' });
    expect(stress(s).band).toBe('strained');
    const conds = () => s.query<{ def: { id: string } }[]>('conditions.of', { entity: 'player' }).map((c) => c.def.id);
    expect(conds()).toContain('condition.strained');
    sys(s, 'wellbeing.adjust', { delta: 20, reason: 'test' });
    expect(conds()).toEqual(expect.arrayContaining(['condition.overwhelmed']));
    expect(conds()).not.toContain('condition.strained');
    travel(s, 'campus.north_dorm');
    sys(s, 'needs.adjust', { entity: 'player', need: 'need.sleep', delta: -60, reason: 'test' });
    const tired = stress(s).stress;
    ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true }));
    expect(stress(s).stress).toBeLessThan(tired);
    sys(s, 'combat.start', { encounter: 'encounter.yard_construct' });
    const before = stress(s).stress;
    play(s);
    expect(stress(s).stress).not.toBe(before);
    sys(s, 'wellbeing.adjust', { delta: -100, reason: 'test' });
    expect(conds()).not.toContain('condition.overwhelmed');
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('tuition', () => {
  it('the first term is on the bursary; the next falls due; unpaid past the grace days bars classes; good grades earn a scholarship', async () => {
    const s = (await newSession({ seed: 'fees', character: HERO })).session;
    type Fees = { term: number; due: number; owed: number; scholarship: string | null; blocked: boolean };
    const fees = () => s.query<Fees>('academy.tuition');
    expect(fees()).toMatchObject({ due: 0, owed: 0, scholarship: 'bursary', blocked: false });
    ok(s.dispatch('academy.enroll', { course: 'course.confluence_history' }));
    while (s.query<{ seasonIndex: number }>('clock.now').seasonIndex === 0) advance(s, 24 * 60);
    expect(fees()).toMatchObject({ due: 70000, owed: 70000, scholarship: null }); // no grades last term (the exam was missed)
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((c) => c.text_key)).toContain('chronicle.tuition_due');
    for (let d = 0; d < 11; d++) advance(s, 24 * 60);
    expect(fees().blocked).toBe(true);
    ok(s.dispatch('academy.enroll', { course: 'course.confluence_history' }));
    travel(s, 'campus.lecture_hall');
    const attend = s.dispatch('academy.attend', { course: 'course.confluence_history' });
    expect(!attend.ok && attend.error.message).toBe('academy.tuition_owed');
    sys(s, 'inventory.adjust_money', { entity: 'player', delta: 80000, reason: 'test' });
    const m = money(s);
    ok(s.dispatch('academy.pay_tuition', {}));
    expect(money(s)).toBe(m - 70000);
    expect(fees()).toMatchObject({ owed: 0, blocked: false });
    expect(s.runtime.verify()).toEqual([]);
  }, 60_000);
});

describe('sharing a rented home', () => {
  it('a friend moves in as a housemate and pays half; asking them to leave ends it', async () => {
    const s = (await newSession({ seed: 'share', character: HERO })).session;
    sys(s, 'inventory.adjust_money', { entity: 'player', delta: 5000, reason: 'test' });
    travel(s, 'uni.flats');
    ok(s.dispatch('housing.rent', { residence: 'residence.mistlamp_flat' }));
    sys(s, 'relationships.adjust', { from: 'npc.kyra_vance', to: 'player', deltas: { affection: 40, trust: 35, familiarity: 45 }, reason: 'test' });
    meet(s, 'npc.kyra_vance');
    sys(s, 'story.apply', { effects: [{ meet: 'npc.kyra_vance' }] });
    ok(s.dispatch('party.invite', { npc: 'npc.kyra_vance' }));
    travel(s, 'uni.flats');
    ok(s.dispatch('housing.share', { npc: 'npc.kyra_vance', residence: 'residence.mistlamp_flat' }));
    sys(s, 'party.leave', { npc: 'npc.kyra_vance', reason: 'test' });
    expect(s.query<{ other: string; type: string }[]>('relationships.ties', { entity: 'player' })).toContainEqual({ other: 'npc.kyra_vance', type: 'roommate' });
    const paid: number[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'housing.rent_paid') paid.push((e.payload as { copper: number }).copper); });
    advance(s, 8 * 24 * 60);
    const rent = s.query<{ id: string; rent_per_week: number }[]>('housing.residences').find((r) => r.id === 'residence.mistlamp_flat')!.rent_per_week;
    expect(paid[0]).toBe(Math.ceil(rent / 2));
    ok(s.dispatch('housing.ask_to_leave', { npc: 'npc.kyra_vance' }));
    expect(s.query<{ other: string; type: string }[]>('relationships.ties', { entity: 'player' })).not.toContainEqual({ other: 'npc.kyra_vance', type: 'roommate' });
    expect(where(s, 'player')).toBe(L('uni.flats'));
  }, 60_000);
});
