import { describe, expect, it } from 'vitest';
import { choosePlan, type PlanInput } from '../../src/kernel/modules/npcs/utility';
import { routineSegments } from '../../src/kernel/modules/npcs/schedule';
import { bundledPacks } from '../../src/kernel/content/bundled';
import { ContentRegistry } from '../../src/kernel/content/registry';

const INTENTS = { meal: 'meal', sleep: 'sleep', rest: 'rest', socialize: 'socialize', leisure: 'leisure' };
const ok = (value: number) => ({ value, state: (value <= 12 ? 'critical' : value <= 35 ? 'low' : 'ok') as 'ok' | 'low' | 'critical' });
const base = (over: Partial<PlanInput> = {}): PlanInput => ({
  suggested: { location: 'work', activity: 'work' }, role: 'obligation',
  personality: { sociability: 0, warmth: 0, curiosity: 0, discipline: 0, boldness: 0 },
  needs: { 'need.hunger': ok(80), 'need.sleep': ok(80), 'need.energy': ok(80), 'need.social': ok(80) },
  home: { location: 'home', minutes: 10 }, food: [{ location: 'tavern', minutes: 5 }], friends: [], gatherings: [], interests: [],
  intents: INTENTS, noise: () => 0.5, ...over,
});

describe('NPC utility AI', () => {
  it('keeps obligations and routines unless a need is critical', () => {
    expect(choosePlan(base())).toEqual({ location: 'work', activity: 'work', reason: 'schedule' });
    expect(choosePlan(base({ role: 'routine', needs: { 'need.hunger': ok(30) } }))).toMatchObject({ reason: 'schedule' });
    expect(choosePlan(base({ needs: { 'need.hunger': ok(5) } }))).toEqual({ location: 'tavern', activity: 'meal', reason: 'hungry' });
    expect(choosePlan(base({ needs: { 'need.sleep': ok(5), 'need.hunger': ok(5) } }))).toEqual({ location: 'home', activity: 'sleep', reason: 'exhausted' });
  });

  it('spends free time on what it needs and who it is', () => {
    const free = { role: 'free' as const, suggested: { location: 'home', activity: 'leisure' } };
    expect(choosePlan(base({ ...free }))).toMatchObject({ reason: 'schedule' });
    // Lonely, with a friend nearby: goes to them.
    expect(choosePlan(base({ ...free, needs: { 'need.social': ok(20) }, friends: [{ location: 'square', minutes: 10 }], gatherings: [{ location: 'tavern', minutes: 10 }] })))
      .toEqual({ location: 'square', activity: 'socialize', reason: 'friend' });
    // Hungry: eats rather than lounging.
    expect(choosePlan(base({ ...free, needs: { 'need.hunger': ok(25) } }))).toMatchObject({ activity: 'meal', reason: 'hungry' });
    // A curious person goes after an interest; a disciplined, incurious one keeps the routine.
    const interests = [{ location: 'library', minutes: 5 }];
    expect(choosePlan(base({ ...free, interests, personality: { sociability: 0, warmth: 0, curiosity: 3, discipline: -2, boldness: 0 } }))).toMatchObject({ location: 'library', reason: 'interest' });
    expect(choosePlan(base({ ...free, interests, personality: { sociability: 0, warmth: 0, curiosity: -3, discipline: 3, boldness: 0 } }))).toMatchObject({ reason: 'schedule' });
  });

  it('weighs travel: a far gathering place is not worth it for a mild want', () => {
    const free = { role: 'free' as const, suggested: { location: 'home', activity: 'leisure' } };
    expect(choosePlan(base({ ...free, needs: { 'need.social': ok(50) }, gatherings: [{ location: 'far', minutes: 120 }] }))).toMatchObject({ reason: 'schedule' });
    expect(choosePlan(base({ ...free, needs: { 'need.social': ok(50) }, gatherings: [{ location: 'near', minutes: 5 }], personality: { sociability: 3, warmth: 0, curiosity: 0, discipline: 0, boldness: 0 } }))).toMatchObject({ location: 'near', reason: 'lonely' });
  });
});

describe('NPC utility AI and the weather', () => {
  it('stays in rather than spend free time somewhere wet and cold', () => {
    const free = { role: 'free' as const };
    expect(choosePlan(base({ ...free, suggested: { location: 'lakeshore', activity: 'leisure', penalty: 1.2 } }))).toEqual({ location: 'home', activity: 'leisure', reason: 'shelter' });
    expect(choosePlan(base({ ...free, suggested: { location: 'lakeshore', activity: 'leisure', penalty: 0 } }))).toMatchObject({ location: 'lakeshore', reason: 'schedule' });
    // Obligations are kept in any weather.
    expect(choosePlan(base({ suggested: { location: 'lakeshore', activity: 'work', penalty: 2 } }))).toMatchObject({ location: 'lakeshore', reason: 'schedule' });
  });
});


describe('abstract routine with a plan override', () => {
  it('counts the planned activity for the planned span, the schedule elsewhere, and the same total time', () => {
    const c = ContentRegistry.load(bundledPacks(), '0.9.0');
    const cal = c.list('calendar')[0]!;
    const npc = c.get('npc', 'npc.bram_kettering')!;
    const schedule = c.get('schedule', npc.schedule)!;
    const plain = routineSegments(cal, schedule, npc, 0, 1440);
    const over = routineSegments(cal, schedule, npc, 0, 1440, { from: 600, to: 720, activity: 'activity.npc.socialize' });
    const total = (s: { minutes: number }[]) => s.reduce((n, x) => n + x.minutes, 0);
    expect(total(plain)).toBe(1440);
    expect(total(over)).toBe(1440);
    expect(over.filter((s) => s.activity === 'activity.npc.socialize').reduce((n, s) => n + s.minutes, 0))
      .toBe(plain.filter((s) => s.activity === 'activity.npc.socialize').reduce((n, s) => n + s.minutes, 0) + 120); // Bram works 10:00–12:00
  });
});
