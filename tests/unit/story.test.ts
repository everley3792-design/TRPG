import { describe, expect, it } from 'vitest';
import { dialogueSchema, questSchema } from '../../src/kernel/content/story-schema';
import { ContentRegistry, type RawPack } from '../../src/kernel/content/registry';
import { bundledPacks } from '../../src/kernel/content/bundled';
import { evaluate, type Resolver } from '../../src/kernel/modules/story/conditions';

const world = (over: Partial<Resolver> = {}): Resolver => ({
  flag: (id) => ({ COUNT: 3, MOOD: 'calm', ON: true, OFF: false } as Record<string, boolean | number | string>)[id] ?? false,
  quest: (id) => (id === 'quest.a' ? { status: 'active', stage: 'two' } : { status: 'inactive', stage: null }),
  regard: () => ({ values: { affection: 25, trust: 0, respect: 10, familiarity: 40, attraction: 0 }, stage: 'acquaintance' }),
  knows: (k) => k === 'npc.name:npc.x', itemCount: (i) => (i === 'item.key' ? 1 : 0), money: () => 30,
  hour: () => 23, weekday: () => 'weekday.lumen', day: () => 2, location: () => 'location.here', region: () => 'region.r',
  present: (n) => n === 'npc.x', visits: (l) => (l === 'location.here' ? 2 : 0), skill: () => 2, attribute: () => 14,
  need: (n) => (n === 'need.hunger' ? 40 : null), seen: (k) => (k === 'dialogue.d:n' ? 1 : 0), sinceSeen: (k) => (k === 'dialogue.d:n' ? 600 : null), minutesPerDay: () => 1440,
  reputation: (f) => (f === 'faction.town' ? 40 : 0), courseStatus: (c) => (c === 'course.a' ? 'passed' : null), holdsJob: (j) => j === 'job.a', inClub: () => false, researched: () => false, population: () => 0.5, party: () => [], romanceState: () => 'none', romanceReady: () => false, contentLevel: () => 'romantic', isPrivate: () => true, stress: () => 25,
  ...over,
});

describe('story conditions', () => {
  it('evaluate every kind of leaf and combinator', () => {
    const r = world();
    const yes = [
      { flag: 'ON' }, { flag: 'COUNT', gte: 3 }, { flag: 'MOOD', eq: 'calm' }, { quest: 'quest.a', status: ['active'] }, { quest: 'quest.a', stage: 'two' },
      { quest: 'quest.b', status: ['inactive'] }, { regard: { npc: 'npc.x', gte: 20 } }, { regard: { npc: 'npc.x', variable: 'familiarity', gte: 30, stage: ['acquaintance'] } },
      { knows: 'npc.name:npc.x' }, { item: 'item.key' }, { money: 30 }, { hours: [22, 5] }, { weekday: ['weekday.lumen'] }, { day: { gte: 1, lte: 2 } },
      { at: 'location.here' }, { in_region: 'region.r' }, { present: 'npc.x' }, { visited: 'location.here' }, { skill: 'skill.s', level: 2 },
      { attribute: 'cha', score: 14 }, { need: 'need.hunger', lte: 50 }, { reputation: { faction: 'faction.town', gte: 40 } }, { course: { id: 'course.a', status: ['passed'] } }, { job: 'job.a' }, { population: { id: 'population.x', gte: 0.4, lte: 0.6 } }, { seen: 'dialogue.d:n' }, { seen: 'dialogue.d:n', within_days: 1 },
      { all: [{ flag: 'ON' }, { not: { flag: 'OFF' } }] }, { any: [{ flag: 'OFF' }, { money: 1 }] },
    ] as const;
    for (const c of yes) expect(evaluate(c as never, r), JSON.stringify(c)).toBe(true);
    const no = [
      { flag: 'OFF' }, { flag: 'COUNT', lte: 2 }, { quest: 'quest.a', stage: 'one' }, { regard: { npc: 'npc.x', stage: ['friend'] } }, { item: 'item.key', count: 2 },
      { money: 31 }, { hours: [6, 22] }, { day: { gte: 3 } }, { present: 'npc.y' }, { visited: 'location.there' }, { need: 'need.thirst', gte: 0 },
      { seen: 'dialogue.d:n', count: 2 }, { club: 'club.x' }, { research: 'research.x' }, { reputation: { faction: 'faction.other', gte: 1 } }, { seen: 'dialogue.d:n', within_days: 0.25 }, { seen: 'story_event.e' }, { not: { flag: 'ON' } },
    ] as const;
    for (const c of no) expect(evaluate(c as never, r), JSON.stringify(c)).toBe(false);
  });
});

describe('story content validation', () => {
  it('rejects dialogue graphs with dangling or unreachable nodes, and malformed nodes and choices', () => {
    const bad = (nodes: Record<string, unknown>, start = 'a') => dialogueSchema.safeParse({ id: 'dialogue.t', start, nodes }).success;
    expect(bad({ a: { text_key: 'x.y', end: true } })).toBe(true);
    expect(bad({ a: { text_key: 'x.y', next: 'b' } })).toBe(false); // dangling
    expect(bad({ a: { text_key: 'x.y', end: true }, b: { text_key: 'x.y', end: true } })).toBe(false); // unreachable
    expect(bad({ a: { text_key: 'x.y', next: 'a', end: true } })).toBe(false); // two exits
    expect(bad({ a: { text_key: 'x.y', choices: [{ id: 'c', text_key: 'x.y' }] } })).toBe(false); // choice goes nowhere
    expect(bad({ a: { text_key: 'x.y', choices: [{ id: 'c', text_key: 'x.y', next: 'end' }] } })).toBe(true);
    expect(bad({ a: { text_key: 'x.y', end: true } }, 'z')).toBe(false); // missing start
    expect(questSchema.safeParse({ id: 'quest.t', name_key: 'a.b', summary_key: 'a.b', completion_key: 'a.b', stages: [{ id: 's', journal_key: 'a.b', next: 'nope' }] }).success).toBe(false);
  });

  it('checks the whole story: unknown history, quest stages and flags stories may not set', () => {
    const pack: RawPack = {
      origin: 'test:story', manifest: { mod_id: 'bad_story', name: 'B', version: '1.0.0', author: 't', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
      files: [
        { path: 'f.json', data: { type: 'flag', definitions: [{ id: 'NOT_STORY_FLAG', owner: 'probe', type: 'boolean', default: false }] } },
        { path: 'd.json', data: { type: 'dialogue', definitions: [{ id: 'dialogue.bad', start: 'a', nodes: { a: { text_key: 'x.y', effects: [{ set_flag: { flag: 'NOT_STORY_FLAG', value: true } }, { quest_stage: { quest: 'quest.orientation', stage: 'nowhere' } }],
          choices: [{ id: 'c', text_key: 'x.y', next: 'end', conditions: { seen: 'dialogue.missing:node' } }] } } }] } },
      ],
    };
    const r = ContentRegistry.load([...bundledPacks(), pack], '0.9.0');
    const msgs = r.issues.filter((i) => i.severity === 'error').map((i) => i.message).join('\n');
    expect(msgs).toMatch(/unknown story history "dialogue.missing:node"/);
    expect(msgs).toMatch(/has no stage "nowhere"/);
    expect(msgs).toMatch(/owned by "probe"; stories may only set flags owned by "story"/);
  });
});
