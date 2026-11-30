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
  it('a new world begins on the red line; everything else waits until the scene is answered', async () => {
    const s = await story();
    const v = active(s)!;
    expect(v).toMatchObject({ dialogue: 'dialogue.fy.arrival', node: { id: 'train', speaker: { kind: 'narrator' } }, canLeave: false, params: { player: HERO.name } });
    expect(where(s, 'player')).toBe(L('uni.station'));
    const blocked = s.dispatch('world.travel', { to: L('uni.mistlamp_street') });
    expect(!blocked.ok && blocked.error.message).toBe('story.in_conversation');
    expect(s.dispatch('story.leave', {}).ok).toBe(false); // a scene must be answered
    play(s, ['phone']);
    expect(active(s)).toBeNull();
    expect(quest(s, 'quest.fy.welcome')).toEqual({ status: 'active', stage: 'ceremony' });
    // Story items stay with you.
    const discard = s.dispatch('inventory.discard', { item: 'item.acceptance_message', quantity: 1 });
    expect(!discard.ok && discard.error.message).toBe('inventory.bound');
    expect(s.query<ChronicleEntry[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.quest_started');
    ok(s.dispatch('world.travel', { to: L('uni.mistlamp_street') }));
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('chapter one: the thirteenth bell', () => {
  it('the forum post, Jay at the cafeteria, Agnes in the restricted stacks at night, Elena and the drowned bell', async () => {
    const s = await story('chapter-one');
    play(s);
    // The ceremony and North Hall (by their own test), then the day after.
    advance(s, 80); // 09:00
    travel(s, 'campus.bell_square'); play(s);
    travel(s, 'campus.north_dorm'); play(s);
    const fired: string[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'story.event_fired') fired.push((e.payload as { event: string }).event); });
    advance(s, 24 * 60);
    expect(fired).toContain('story_event.main.forum');
    expect(quest(s, 'quest.main.thirteenth_bell')).toEqual({ status: 'active', stage: 'rumor' });
    // Jay is back, and his shadow is wrong.
    const h = s.query<{ hour: number }>('clock.now').hour;
    if (h < 8 || h >= 21) advance(s, ((12 - h + 24) % 24) * 60);
    ok(s.dispatch('world.travel', { to: L('campus.cafeteria') }));
    expect(active(s)?.dialogue).toBe('dialogue.main.jay_returned');
    play(s, ['sit', 'truth']);
    expect(quest(s, 'quest.main.thirteenth_bell')!.stage).toBe('stacks');
    // Agnes only talks after seven, down in the second basement.
    let offered = false;
    for (let i = 0; i < 4 && !offered; i++) {
      meet(s, 'npc.agnes_moreau');
      offered = s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.agnes_moreau' }).some((o) => o.dialogue === 'dialogue.main.agnes_first');
      if (!offered) advance(s, 60);
    }
    expect(offered).toBe(true);
    start(s, 'dialogue.main.agnes_first');
    play(s, ['left', 'why']);
    expect(s.query('inventory.count', { entity: 'player', item: 'item.stacks_pass' })).toBe(1);
    expect(s.query('knowledge.has', { entity: 'player', key: 'lore:thirteenth_bell' })).toBe(true);
    expect(quest(s, 'quest.main.thirteenth_bell')!.stage).toBe('legends');
    // The senior who studies the drowned bell.
    meet(s, 'npc.elena_valentine');
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.elena_valentine' })).toContainEqual(expect.objectContaining({ dialogue: 'dialogue.main.elena_first' }));
    start(s, 'dialogue.main.elena_first');
    play(s, ['thank']);
    expect(quest(s, 'quest.main.thirteenth_bell')!.status).toBe('completed');
    expect(s.query<ChronicleEntry[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.main.chapter_one');
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: 'npc.elena_valentine' })).not.toContainEqual(expect.objectContaining({ dialogue: 'dialogue.main.elena_first' })); // offered once
    expect(s.runtime.verify()).toEqual([]);
  }, 90_000);
});

describe('events, interruptions and consequences', () => {
  it('a conversation survives saving and loading mid-scene', async () => {
    const { engine } = await newEngine(undefined, [], { story: true });
    await engine.newGame({ seed: 'mid', presetId: 'world_preset.seamist_first_term', rules: {}, character: HERO });
    const before = await engine.query<ConversationView>('story.active');
    expect(before.dialogue).toBe('dialogue.fy.arrival');
    await engine.save('slot');
    const res = await engine.load('slot');
    expect(res.report.problems).toEqual([]);
    expect(await engine.query<ConversationView>('story.active')).toEqual(before);
    ok(await engine.dispatch('story.choose', { choice: 'walk' }));
  });

  it('what NPCs say and do where you stand reaches the chronicle as ambient life', async () => {
    const s = await story('ambient');
    play(s);
    const seen: DomainEvent[] = [];
    s.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'social.npcs_talked') seen.push(e); });
    // The cafeteria at lunch is the busiest room on campus.
    const now = s.query<{ hour: number }>('clock.now').hour;
    advance(s, ((12 - now + 24) % 24) * 60);
    travel(s, 'campus.cafeteria'); play(s);
    for (let h = 0; h < 3; h++) { ok(s.dispatch('activities.perform', { activity: 'activity.wait', minutes: 60 })); play(s); }
    const here = seen.filter((e) => (e.payload as { location: string }).location === L('campus.cafeteria'));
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
    const end = 460 + 7 * 1440;
    for (let guard = 0; guard < 3000 && s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch < end; guard++) {
      play(s);
      const h = s.query<{ hour: number }>('clock.now').hour;
      const n = Object.fromEntries(s.query<{ id: string; value: number }[]>('needs.of').map((x) => [x.id, x.value]));
      if ((h >= 22 || h < 6) && n['need.sleep']! < 85) { travel(s, 'campus.north_dorm'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true })); continue; }
      if (n['need.hunger']! < 70 && ((h >= 6 && h < 9) || (h >= 11 && h < 14) || (h >= 17 && h < 20))) { travel(s, 'campus.cafeteria'); play(s); if (!active(s) && s.dispatch('activities.perform', { activity: 'activity.meal.refectory', minutes: 30 }).ok) continue; }
      if (n['need.hydration']! < 60) { travel(s, 'campus.cafeteria'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.drink', minutes: 5 })); continue; }
      if (n['need.hygiene']! < 50) { travel(s, 'campus.north_dorm'); play(s); if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.wash', minutes: 20 })); continue; }
      if (quest(s, 'quest.fy.welcome').stage === 'ceremony' && h >= 8 && h < 15) { travel(s, 'campus.bell_square'); play(s); continue; }
      if (quest(s, 'quest.fy.welcome').stage === 'dorm') { travel(s, 'campus.north_dorm'); play(s); continue; }
      // Take whatever people offer to talk about.
      const here = s.query<{ id: string }[]>('npcs.at', { location: where(s, 'player')! });
      const offer = here.flatMap((p) => s.query<{ dialogue: string }[]>('story.offers', { npc: p.id }))[0];
      if (offer && s.dispatch('story.start', { dialogue: offer.dialogue }).ok) { play(s); continue; } // (not if she is busy)
      if (!active(s)) ok(s.dispatch('activities.perform', { activity: 'activity.wait', minutes: 60 }));
    }
    expect(active(s)).toBeNull();
    expect(s.query('story.seen', { key: 'story_event.fy.arrival' })).toBe(1);
    expect(fired).toEqual(expect.arrayContaining(['story_event.fy.ceremony', 'story_event.fy.dorm', 'story_event.main.forum']));
    expect(s.query<QuestView[]>('story.quests').length).toBeGreaterThan(1);
    expect(s.runtime.verify()).toEqual([]);
  }, 90_000);
});
