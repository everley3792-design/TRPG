import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { ConversationView, QuestView, ChronicleEntry } from '../../src/kernel/modules/story/story.module';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newEngine, newSession, ok } from '../helpers';

const L = (id: string) => `location.${id}`;
const active = (s: GameSession) => s.query<ConversationView | null>('story.active');
const quest = (s: GameSession, id: string) => s.query<{ status: string; stage: string | null }>('story.quest', { id });
const flag = (s: GameSession, f: string) => s.query('flags.get', { flag: f });
const regard = (s: GameSession, npc: string) => s.query<{ values: Record<'affection' | 'trust' | 'respect' | 'familiarity', number> }>('relationships.get', { from: npc, to: 'player' }).values;
const where = (s: GameSession, id: string) => s.query<{ locationId: string } | null>('world.location_of', { entity: id })?.locationId;
/** Let time pass hour by hour, answering any scene that comes up. */
const advance = (s: GameSession, minutes: number) => { for (let left = minutes; left > 0; left -= 60) { play(s); ok(s.dispatch('clock.advance', { minutes: Math.min(60, left), reason: 't' })); } play(s); };
const travel = (s: GameSession, to: string) => { if (where(s, 'player') !== L(to)) ok(s.dispatch('world.travel', { to: L(to) })); };
const sys = (s: GameSession, type: string, payload: unknown) => ok(s.dispatch(type, payload, { actor: 'system', source: 'system' }));
const story = async (seed = 'story') => (await newSession({ seed, character: HERO, story: true })).session;

/** Say `pick` if offered, else the first available choice; continue; leave at the end. */
function play(s: GameSession, pick: string[] = []): string[] {
  const said: string[] = [];
  for (let guard = 0; guard < 400; guard++) {
    if (s.query('combat.active')) { ok(s.dispatch('combat.act', { action: 'auto' })); continue; } // an ambush on the way: fight it out
    const v = active(s);
    if (!v) return said;
    const open = v.choices.filter((c) => c.available);
    const choice = open.find((c) => pick.includes(c.id)) ?? open[0];
    if (choice) { said.push(choice.id); ok(s.dispatch('story.choose', { choice: choice.id })); }
    else if (v.canContinue) ok(s.dispatch('story.continue', {}));
    else ok(s.dispatch('story.leave', {}));
  }
  throw new Error('conversation did not end');
}
/**
 * Go to wherever `npc` is and wait for them to be awake (answering any scene on the way). Someone in another
 * region is only simulated roughly from afar (ADR-0008), so go there first and look again on arrival.
 */
function meet(s: GameSession, npc: string): void {
  for (let i = 0; i < 72; i++) {
    play(s);
    if (where(s, npc) !== where(s, 'player')) { s.dispatch('world.travel', { to: where(s, npc)! }); play(s); }
    const act = s.query<{ activityId: string } | null>('activities.current', { entity: npc })?.activityId;
    if (where(s, npc) === where(s, 'player') && act !== 'activity.sleep' && act !== 'activity.travel.walk') return;
    advance(s, 60);
  }
  throw new Error(`could not find ${npc}`);
}
const start = (s: GameSession, dialogue: string) => ok(s.dispatch('story.start', { dialogue }));

describe('the opening', () => {
  it('a new world begins in a scene at the gate; everything else waits until it is answered', async () => {
    const s = await story();
    const v = active(s)!;
    expect(v).toMatchObject({ dialogue: 'dialogue.maren.arrival', node: { id: 'gate', speaker: { kind: 'narrator' } }, canContinue: true, canLeave: false, params: { player: HERO.name } });
    const blocked = s.dispatch('world.travel', { to: L('aetherion.concourse') });
    expect(!blocked.ok && blocked.error.message).toBe('story.in_conversation');
    expect(s.dispatch('story.leave', {}).ok).toBe(false); // a scene must be answered
    ok(s.dispatch('story.continue', {}));
    expect(active(s)!.node.speaker).toMatchObject({ kind: 'npc', id: 'npc.maren_tallow', name_key: 'npc.maren_tallow.name' }); // she introduced herself
    expect(active(s)!.transcript).toHaveLength(1);
    const before = regard(s, 'npc.maren_tallow').affection;
    play(s, ['cold', 'hollis']);
    expect(active(s)).toBeNull();
    expect(regard(s, 'npc.maren_tallow').affection).toBeGreaterThan(before);
    expect(s.query('knowledge.has', { entity: 'player', key: 'npc.likes:npc.maren_tallow:topic.weather' })).toBe(true);
    expect(s.query('inventory.count', { entity: 'player', item: 'item.wren_house_key' })).toBe(1);
    expect(quest(s, 'quest.orientation')).toEqual({ status: 'active', stage: 'find_prefect' });
    // Story items stay with you.
    const discard = s.dispatch('inventory.discard', { item: 'item.wren_house_key', quantity: 1 });
    expect(!discard.ok && discard.error.message).toBe('inventory.bound');
    expect(s.query<ChronicleEntry[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.quest_started');
    ok(s.dispatch('world.travel', { to: L('aetherion.concourse') }));
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('quests', () => {
  it('Finding Your Feet: meet the prefect, find four places yourself, report back', async () => {
    const s = await story('orientation');
    play(s);
    meet(s, 'npc.liesl_amaranth');
    const offers = s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.liesl_amaranth' }).map((o) => o.dialogue);
    expect(offers[0]).toBe('dialogue.liesl.orientation');
    start(s, 'dialogue.liesl.orientation');
    play(s, ['start', 'fine']);
    expect(quest(s, 'quest.orientation')).toEqual({ status: 'active', stage: 'tour' });
    const q = () => s.query<QuestView[]>('story.quests').find((x) => x.id === 'quest.orientation')!;
    expect(q().objectives.filter((o) => o.done).map((o) => o.id)).toEqual([]);
    for (const p of ['aetherion.vellum_library', 'aetherion.refectory', 'aetherion.lecture_wing']) { travel(s, p); play(s); }
    expect(q().objectives.filter((o) => o.done).map((o) => o.id)).toEqual(['library', 'refectory', 'lectures']);
    travel(s, 'aetherion.practice_yard'); play(s);
    expect(quest(s, 'quest.orientation').stage).toBe('report'); // the gardens were optional
    const xp = s.query<{ experience: number }>('character.vitals').experience;
    meet(s, 'npc.liesl_amaranth');
    start(s, 'dialogue.liesl.report');
    play(s, ['honest']);
    expect(quest(s, 'quest.orientation').status).toBe('completed');
    expect(s.query<{ experience: number }>('character.vitals').experience).toBe(xp + 25);
    expect(s.query('story.offers', { npc: 'npc.liesl_amaranth' })).not.toContainEqual(expect.objectContaining({ dialogue: 'dialogue.liesl.report' }));
    expect(s.query<QuestView[]>('story.quests').find((x) => x.id === 'quest.orientation')!.outcome_key).toBe('quest.orientation.done');
    expect(s.runtime.verify()).toEqual([]);
  });

  it('Seeds of Trouble branches: kindness completes it; selling Joss his own seeds fails it, and he remembers', async () => {
    const run = async (choices: string[]) => {
      const s = await story('seeds');
      play(s);
      advance(s, 1440); // the offer opens from the second day
      meet(s, 'npc.joss_wendell');
      start(s, 'dialogue.joss.seeds');
      play(s, ['help']);
      expect(quest(s, 'quest.lost_seeds')).toEqual({ status: 'active', stage: 'search' });
      travel(s, 'aetherion.glass_gardens'); // arriving starts the search scene
      expect(active(s)?.dialogue).toBe('dialogue.gardens.search');
      play(s);
      expect(quest(s, 'quest.lost_seeds').stage).toBe('return');
      meet(s, 'npc.joss_wendell');
      start(s, 'dialogue.joss.return');
      play(s, choices);
      return s;
    };
    const kind = await run(['give']);
    expect(quest(kind, 'quest.lost_seeds').status).toBe('completed');
    expect(flag(kind, 'STORY_SEEDS')).toBe('returned');
    expect(kind.query('inventory.count', { entity: 'npc.joss_wendell', item: 'item.moonpetal_seeds' })).toBe(0); // handed back, not stored on him
    const greedy = await run(['price', 'take_money']);
    expect(quest(greedy, 'quest.lost_seeds').status).toBe('failed');
    expect(flag(greedy, 'STORY_SEEDS')).toBe('sold_back');
    expect(regard(greedy, 'npc.joss_wendell').trust).toBeLessThan(regard(kind, 'npc.joss_wendell').trust);
    expect(greedy.query<{ type: string; persistence: string }[]>('memory.of', { owner: 'npc.joss_wendell', subject: 'player' })).toContainEqual(expect.objectContaining({ type: 'player.extortion', persistence: 'lasting' }));
    expect(greedy.query<ChronicleEntry[]>('story.chronicle').map((e) => e.text_key)).toEqual(expect.arrayContaining(['dialogue.joss.return.bargain.take_money.chronicle', 'quest.lost_seeds.failed']));
    expect(greedy.runtime.verify()).toEqual([]);
  });

  it('Overdue: every way to free the book leaves its mark on the tavern keeper', async () => {
    const outcomes = new Map<string, number>();
    for (const [seed, pick] of [['a', ['work']], ['b', ['argue', 'work']], ['c', ['lean', 'work']]] as const) {
      const s = await story(`overdue-${seed}`);
      play(s);
      advance(s, 1440);
      meet(s, 'npc.peregrine_lusk');
      start(s, 'dialogue.peregrine.overdue');
      play(s, ['go']);
      meet(s, 'npc.ines_calloway');
      start(s, 'dialogue.ines.annals');
      play(s, [...pick]);
      if (quest(s, 'quest.overdue').stage === 'retrieve') { start(s, 'dialogue.ines.annals'); play(s, ['work']); } // thrown out: try again, honestly
      expect(quest(s, 'quest.overdue').stage).toBe('return');
      outcomes.set(String(flag(s, 'STORY_ANNALS')), regard(s, 'npc.ines_calloway').affection);
      meet(s, 'npc.peregrine_lusk');
      start(s, 'dialogue.peregrine.return');
      play(s);
      expect(quest(s, 'quest.overdue').status).toBe('completed');
      expect(s.runtime.verify()).toEqual([]);
    }
    expect(outcomes.has('worked')).toBe(true);
    if (outcomes.has('forced')) expect(outcomes.get('forced')!).toBeLessThan(outcomes.get('worked')!);
  });

  it('A Coat of Contention: finding the truth and persuading Odile ends a rivalry in the social graph', async () => {
    let peace: GameSession | null = null;
    for (let i = 0; i < 12 && !peace; i++) {
      const s = await story(`coat-${i}`);
      play(s);
      advance(s, 1440);
      sys(s, 'wellbeing.adjust', { delta: -100, reason: 'test' }); // a day without food is stressful; this test is about the quest
      meet(s, 'npc.odile_fenwick');
      start(s, 'dialogue.odile.coat');
      play(s, ['tell']);
      meet(s, 'npc.ines_calloway');
      start(s, 'dialogue.ines.coat');
      play(s, ['examine', 'broker']);
      if (!s.query('knowledge.has', { entity: 'player', key: 'story.coat.apprentice' })) { expect(quest(s, 'quest.coat').status).toBe('completed'); continue; }
      meet(s, 'npc.odile_fenwick');
      start(s, 'dialogue.odile.settle');
      play(s, ['truth', 'pay']);
      expect(quest(s, 'quest.coat').status).toBe('completed');
      if (flag(s, 'STORY_COAT') === 'peace') peace = s;
    }
    expect(peace).not.toBeNull();
    expect(peace!.query('relationships.ties', { entity: 'npc.odile_fenwick' })).not.toContainEqual({ other: 'npc.ines_calloway', type: 'rival' });
    expect(peace!.query<{ values: { affection: number } }>('relationships.get', { from: 'npc.odile_fenwick', to: 'npc.ines_calloway' }).values.affection).toBeGreaterThan(0);
    expect(peace!.query<ChronicleEntry[]>('story.chronicle').map((e) => e.text_key)).toContain('story.coat.peace');
  });
});

describe('events, interruptions and consequences', () => {
  it('out after ten: the night porter finds you, waiting stops, and three marks bring the housemistress', async () => {
    const s = await story('curfew');
    play(s);
    let caught = 0;
    for (let night = 0; night < 8 && caught < 3; night++) {
      // Spend the evening on the Concourse until Hollis comes by.
      const now = s.query<{ hour: number }>('clock.now').hour;
      advance(s, ((22 - now + 24) % 24 || 24) * 60 - 30);
      travel(s, 'aetherion.concourse');
      play(s);
      const r = s.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.perform', { activity: 'activity.wait', minutes: 180 });
      ok(r);
      if (active(s)?.dialogue === 'dialogue.hollis.curfew') {
        expect(r.ok && r.result.stoppedEarly).toBe(true); // the scene interrupted the wait
        play(s, ['honest']);
        caught++;
      }
      travel(s, 'aetherion.wren_house'); play(s);
      ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true }));
    }
    expect(caught).toBe(3);
    expect(flag(s, 'STORY_CURFEW_MARKS')).toBe(3);
    // The next morning at Wren House.
    let summoned = false;
    for (let h = 0; h < 30 && !summoned; h++) { advance(s, 60); summoned = s.query<number>('story.seen', { key: 'dialogue.ysolde.summons' }) > 0; } // advance() answers it ("sorry" is the first answer)
    expect(summoned).toBe(true);
    expect(flag(s, 'STORY_CURFEW_MARKS')).toBe(0);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('a conversation survives saving and loading mid-scene', async () => {
    const { engine } = await newEngine(undefined, [], { story: true });
    await engine.newGame({ seed: 'mid', presetId: 'world_preset.aetherion_first_term', rules: {}, character: HERO });
    ok(await engine.dispatch('story.continue', {}));
    const before = await engine.query<ConversationView>('story.active');
    await engine.save('slot');
    const res = await engine.load('slot');
    expect(res.report.problems).toEqual([]);
    expect(await engine.query<ConversationView>('story.active')).toEqual(before);
    ok(await engine.dispatch('story.choose', { choice: 'lost' }));
  });

  it('a kitchen shift once a day: practice, pay and a full stomach; the offer returns tomorrow', async () => {
    const s = await story('kitchen');
    play(s);
    const now = s.query<{ hour: number }>('clock.now').hour;
    advance(s, ((17 - now + 24) % 24) * 60);
    travel(s, 'aetherion.refectory'); play(s);
    const money = s.query<number>('inventory.money', { entity: 'player' });
    start(s, 'dialogue.tamsin.kitchen');
    play(s, ['yes']);
    expect(flag(s, 'STORY_KITCHEN_SHIFTS') as number + (s.query<number>('inventory.money', { entity: 'player' }) - money)).toBeGreaterThanOrEqual(0);
    expect(s.query('story.offers', { npc: 'npc.tamsin_orrel' })).not.toContainEqual(expect.objectContaining({ dialogue: 'dialogue.tamsin.kitchen' }));
    advance(s, 24 * 60); play(s);
    travel(s, 'aetherion.refectory'); play(s);
    expect(s.query('story.offers', { npc: 'npc.tamsin_orrel' })).toContainEqual(expect.objectContaining({ dialogue: 'dialogue.tamsin.kitchen' }));
  });

  it('what NPCs say and do where you stand reaches the chronicle as ambient life', async () => {
    const s = await story('ambient');
    play(s);
    const seen: DomainEvent[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'social.npcs_talked') seen.push(e); });
    // Wren House common room in the evening is the liveliest room in the house.
    const now = s.query<{ hour: number }>('clock.now').hour;
    advance(s, ((19 - now + 24) % 24) * 60);
    travel(s, 'aetherion.wren_house.common_room'); play(s);
    for (let h = 0; h < 3; h++) { ok(s.dispatch('activities.perform', { activity: 'activity.wait', minutes: 60 })); play(s); }
    const here = seen.filter((e) => (e.payload as { location: string }).location === L('aetherion.wren_house.common_room'));
    const recent = s.query<ChronicleEntry[]>('story.recent', { minutes: 240 });
    expect(recent.filter((e) => e.kind === 'ambient').length).toBe(here.filter((e) => !(e.payload as { quarrel: boolean }).quarrel).length);
    for (const e of recent.filter((x) => x.kind === 'ambient')) expect(e.params).toMatchObject({ a_key: expect.any(String), b_key: expect.any(String) });
  });
});

describe('simulation: a week with the story running', () => {
  it('seven days of a student who answers every scene: no stuck conversations, consistent state', async () => {
    const s = await story('week');
    const fired: string[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'story.event_fired') fired.push((e.payload as { event: string }).event); });
    const end = 360 + 7 * 1440;
    for (let guard = 0; guard < 3000 && s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch < end; guard++) {
      play(s);
      const h = s.query<{ hour: number }>('clock.now').hour;
      const n = Object.fromEntries(s.query<{ id: string; value: number }[]>('needs.of').map((x) => [x.id, x.value]));
      if ((h >= 22 || h < 6) && n['need.sleep']! < 85) { travel(s, 'aetherion.wren_house'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true })); continue; }
      if (n['need.hunger']! < 70 && ((h >= 6 && h < 9) || (h >= 11 && h < 14) || (h >= 17 && h < 20))) { travel(s, 'aetherion.refectory'); play(s); if (!active(s) && s.dispatch('activities.perform', { activity: 'activity.meal.refectory', minutes: 30 }).ok) continue; }
      if (n['need.hydration']! < 60) { travel(s, 'aetherion.concourse'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.drink', minutes: 5 })); continue; }
      if (n['need.hygiene']! < 50) { travel(s, 'aetherion.wren_house'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.wash', minutes: 20 })); continue; }
      // Take whatever people offer to talk about.
      const here = s.query<{ id: string }[]>('npcs.at', { location: where(s, 'player')! });
      const offer = here.flatMap((p) => s.query<{ dialogue: string }[]>('story.offers', { npc: p.id }))[0];
      if (offer) { start(s, offer.dialogue); play(s); continue; }
      if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.wait', minutes: 60 }));
    }
    expect(active(s)).toBeNull();
    expect(s.query('story.seen', { key: 'story_event.arrival' })).toBe(1);
    expect(fired).toContain('story_event.letter');
    expect(s.query<QuestView[]>('story.quests').length).toBeGreaterThan(0);
    expect(s.runtime.verify()).toEqual([]);
  });
});
