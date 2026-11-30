import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { ClockNow } from '../../src/kernel/modules/clock/clock.module';
import type { AvailableActivity } from '../../src/kernel/modules/activities/activities.module';
import type { NeedState } from '../../src/kernel/modules/needs/needs.module';
import type { NpcPresence } from '../../src/kernel/modules/npcs/npcs.module';
import type { RuleState } from '../../src/kernel/modules/rules/rules.module';
import type { HereView } from '../../src/kernel/modules/world/world.module';
import type { GameModule } from '../../src/kernel/runtime';
import { GameSession } from '../../src/kernel/session';
import { SETUP, newSession, ok } from '../helpers';

const loc = (id: string) => `location.${id}`;
type Needs = { hunger: number; hydration: number; sleep: number; energy: number; hygiene: number; social: number };
const needs = (s: GameSession) => Object.fromEntries(s.query<NeedState[]>('needs.of').map((n) => [n.id.slice(5), n.value])) as Needs;
const rules = (s: GameSession) => Object.fromEntries(s.query<RuleState[]>('rules.all').map((r) => [r.def.id, r.value]));
const advance = (s: GameSession, minutes: number) => ok(s.dispatch('clock.advance', { minutes, reason: 't' }));
const goto = (s: GameSession, place: string) => { if (s.query<HereView>('world.here').location.id !== loc(place)) ok(s.dispatch('world.travel', { to: loc(place) })); };
const perform = (s: GameSession, activity: string, opts: { minutes?: number; untilFull?: boolean }) => s.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.perform', { activity: `activity.${activity}`, ...opts });
const available = (s: GameSession) => s.query<AvailableActivity[]>('activities.available');
const hour = (s: GameSession) => s.query<ClockNow>('clock.now').hour;
/** Find someone awake nearby (trying a few common places) and talk with them. */
function socialise(s: GameSession): boolean {
  for (const place of ['uni.calorie_buffet', 'uni.latte', 'uni.moonlight_mart', 'uni.mistlamp_street']) {
    goto(s, place);
    const awake = s.query<NpcPresence[]>('npcs.at', { location: loc(place) }).filter((p) => p.activity?.id !== 'activity.sleep');
    for (const p of awake) {
      if (!s.query<boolean>('knowledge.has', { entity: 'player', key: `npc.name:${p.id}` }) && !s.dispatch('social.introduce', { npc: p.id }).ok) continue;
      if (s.dispatch('social.chat', { npc: p.id, topic: 'topic.food' }).ok) return true;
    }
  }
  return false;
}

/** A test pack with a rule that can only be chosen at world creation. */
const lockedRulePack: RawPack = {
  origin: 'test:locked', manifest: { mod_id: 'locked_rules', name: 'L', version: '1.0.0', author: 't', game_version: '*' },
  files: [{ path: 'r.json', data: { type: 'rule', definitions: [{ id: 'rule.test.permadeath', name_key: 'a.b', description_key: 'a.b', category: 'test', type: 'boolean', default: false, new_game_only: true }] } }],
};
/** Lets tests change rules as a module/system would not be needed: rules.set is a player action. */
const tweak: GameModule = { id: 'tweak', ownsTables: [], install(api) {
  api.command({ type: 'tweak.adjust', owner: 'tweak', schema: z.strictObject({ need: z.string(), delta: z.number() }), execute: (ctx, p) => ctx.dispatch('needs.adjust', { need: p.need, delta: p.delta, reason: 'test' }) });
} };

describe('rules', () => {
  it('locks in every rule at world creation: defaults, then preset, then explicit choices', async () => {
    const { session } = await newSession();
    expect(rules(session)).toMatchObject({ 'rule.needs.enabled': true, 'rule.needs.decay_rate': 1, 'rule.needs.hydration': true });
    expect(session.db.get<{ n: number }>('SELECT count(*) AS n FROM world_rules')!.n).toBe(session.runtime.content.list('rule').length);
  });

  it('applies a preset and lets explicit choices override it', async () => {
    const { deps } = await newSession();
    const s = GameSession.create(deps, { ...SETUP, rulePreset: 'rule_preset.story', rules: { 'rule.needs.hygiene': true } });
    expect(rules(s)).toMatchObject({ 'rule.needs.decay_rate': 0.5, 'rule.needs.hydration': false, 'rule.needs.hygiene': true });
  });

  it('refuses unknown presets, unknown rules and invalid values at world creation', async () => {
    const { deps } = await newSession();
    expect(() => GameSession.create(deps, { ...SETUP, rulePreset: 'rule_preset.nope' })).toThrow(/Unknown rule preset/);
    expect(() => GameSession.create(deps, { ...SETUP, rules: { 'rule.made.up': 1 } })).toThrow(/Unknown rule/);
    expect(() => GameSession.create(deps, { ...SETUP, rules: { 'rule.needs.decay_rate': 0.3 } })).toThrow(/multiple of 0.25/);
    expect(() => GameSession.create(deps, { ...SETUP, rules: { 'rule.needs.decay_rate': 9 } })).toThrow(/between/);
  });

  it('changes mutable rules mid-game, refuses new-game-only ones', async () => {
    const { session } = await newSession({ extraPacks: [lockedRulePack] });
    const out = session.dispatch('rules.set', { rule: 'rule.needs.decay_rate', value: 1.5 });
    expect(out.ok && out.events.map((e) => e.type)).toEqual(['rules.changed']);
    expect(session.dispatch('rules.set', { rule: 'rule.test.permadeath', value: true })).toMatchObject({ ok: false, error: { message: expect.stringContaining('only be chosen when a new world is created') } });
    expect(session.query<RuleState[]>('rules.all').find((r) => r.def.id === 'rule.test.permadeath')?.locked).toBe(true);
    expect(session.dispatch('rules.set', { rule: 'rule.needs.hunger', value: 'yes' })).toMatchObject({ ok: false });
  });
});

describe('needs', () => {
  it('start at their initial values and decay at their idle rates', async () => {
    const { session } = await newSession();
    expect(needs(session)).toEqual({ hunger: 80, hydration: 85, sleep: 90, energy: 90, hygiene: 85, social: 75 });
    advance(session, 60);
    expect(needs(session)).toEqual({ hunger: 75, hydration: 78.5, sleep: 85.75, energy: 88, hygiene: 83, social: 73.5 });
  });

  it('follow the decay-rate rule, and freeze (not reset) when switched off', async () => {
    const { session } = await newSession();
    ok(session.dispatch('rules.set', { rule: 'rule.needs.decay_rate', value: 2 }));
    advance(session, 60);
    expect(needs(session).hunger).toBe(70);
    ok(session.dispatch('rules.set', { rule: 'rule.needs.hydration', value: false }));
    const frozen = needs(session).hydration;
    advance(session, 120);
    expect(needs(session).hydration).toBe(frozen);
    expect(session.query<NeedState[]>('needs.of').find((n) => n.id === 'need.hydration')).toMatchObject({ enabled: false, ratePerHour: 0 });
    ok(session.dispatch('rules.set', { rule: 'rule.needs.hydration', value: true }));
    advance(session, 60);
    expect(needs(session).hydration).toBe(frozen - 13);
    ok(session.dispatch('rules.set', { rule: 'rule.needs.enabled', value: false }));
    const all = needs(session);
    advance(session, 600);
    expect(needs(session)).toEqual(all);
  });

  it('emits a state change exactly when a threshold is crossed, and never leaves 0–100', async () => {
    const { session } = await newSession();
    const changes: unknown[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'needs.state_changed' && (e.payload as { need: string; entity: string }).need === 'need.hunger' && (e.payload as { entity: string }).entity === 'player') changes.push(e.payload); });
    advance(session, 8 * 60); // 80 → 40
    expect(changes).toEqual([]);
    advance(session, 60); // → 35: low
    expect(changes).toMatchObject([{ from: 'ok', to: 'low', value: 35 }]);
    for (let d = 0; d < 30; d++) advance(session, 24 * 60);
    expect(changes).toMatchObject([{ to: 'low' }, { from: 'low', to: 'critical' }]);
    expect(Math.min(...Object.values(needs(session)))).toBe(0);
    expect(session.runtime.verify()).toEqual([]);
  });

  it('can be adjusted by modules but not by the player directly', async () => {
    const { session } = await newSession({ extraModules: [tweak] });
    expect(session.dispatch('needs.adjust', { need: 'need.hunger', delta: 10, reason: 'cheat' })).toMatchObject({ ok: false });
    ok(session.dispatch('tweak.adjust', { need: 'need.hunger', delta: 50 }));
    expect(needs(session).hunger).toBe(100);
  });
});

describe('activities', () => {
  it('offers only what makes sense here, and explains what cannot be done now', async () => {
    const { session } = await newSession();
    expect(available(session).map((a) => a.id)).toEqual(['activity.wait']);
    goto(session, 'uni.moonlight_mart');
    expect(available(session).map((a) => a.id)).toEqual(['activity.wait', 'activity.drink']);
    goto(session, 'uni.calorie_buffet');
    expect(available(session).find((a) => a.id === 'activity.meal.refectory')).toMatchObject({ available: true });
    ok(perform(session, 'wait', { minutes: 180 })); // 07:45 → 10:45, after breakfast
    expect(available(session).find((a) => a.id === 'activity.meal.refectory')).toMatchObject({ available: false, reason: { key: 'activity.meal.refectory.hours', params: { hours: '06:00–09:00, 11:00–14:00, 17:00–20:00' } } });
    expect(perform(session, 'meal.refectory', { minutes: 30 })).toMatchObject({ ok: false, error: { message: 'activity.meal.refectory.hours' } });
  });

  it('applies activity rates while time passes, then returns to idle', async () => {
    const { session } = await newSession();
    goto(session, 'uni.calorie_buffet'); // 5 min of walking
    const before = needs(session);
    const out = ok(perform(session, 'meal.refectory', { minutes: 30 }));
    expect(out).toMatchObject({ minutes: 30, done_key: 'activity.meal.refectory.done' });
    expect(needs(session).hunger).toBeCloseTo(Math.min(100, before.hunger + 72.5), 4);
    expect(perform(session, 'meal.refectory', { minutes: 30 })).toMatchObject({ ok: false, error: { message: 'activity.meal.not_hungry' } });
    expect(session.query('activities.current', { entity: 'player' })).toBeNull();
    expect(session.runtime.verify()).toEqual([]);
  });

  it('walking costs energy and water while travelling', async () => {
    const { session } = await newSession();
    ok(session.dispatch('world.travel', { to: loc('port.warehouse_row') })); // 70 minutes on foot (no money for the metro)
    expect(needs(session).energy).toBeCloseTo(90 - (12 * 70) / 60, 4);
    expect(needs(session).hydration).toBeCloseTo(85 - (9.5 * 70) / 60, 4);
    expect(session.query('activities.current', { entity: 'player' })).toBeNull();
  });

  it('sleeps until rested in 15-minute steps, with hunger slowed during sleep', async () => {
    const { session } = await newSession();
    goto(session, 'campus.north_dorm');
    expect(perform(session, 'sleep', { untilFull: true })).toMatchObject({ ok: false, error: { message: 'activity.sleep.not_tired' } });
    ok(perform(session, 'wait', { minutes: 10 * 60 }));
    const before = needs(session);
    const out = ok(perform(session, 'sleep', { untilFull: true }));
    expect(out.minutes % 15).toBe(0);
    expect(out.stoppedEarly).toBe(true);
    expect(needs(session).sleep).toBeGreaterThanOrEqual(98);
    // North Hall's bunks (comfort 0.9) slow hunger a tenth less than a standard bed: 2.5 → 2.75 an hour net of sleep's relief.
    expect(needs(session).hunger).toBeCloseTo(before.hunger - (2.75 * out.minutes) / 60, 4);
  });

  it('validates durations: fixed choices, free durations for waiting', async () => {
    const { session } = await newSession();
    goto(session, 'uni.moonlight_mart');
    expect(perform(session, 'drink', { minutes: 7 })).toMatchObject({ ok: false, error: { message: expect.stringContaining('Duration must be one of 5') } });
    expect(perform(session, 'drink', {})).toMatchObject({ ok: false, error: { message: 'Choose a duration' } });
    ok(perform(session, 'wait', { minutes: 37 }));
    expect(perform(session, 'sleep', { minutes: 120 })).toMatchObject({ ok: false, error: { message: 'Not possible here' } });
    expect(session.dispatch('activities.set', { entity: 'player', activity: 'activity.sleep' })).toMatchObject({ ok: false });
  });

  it('hides "until rested" when fatigue is switched off', async () => {
    const { session } = await newSession();
    goto(session, 'campus.north_dorm');
    ok(session.dispatch('rules.set', { rule: 'rule.needs.fatigue', value: false }));
    expect(available(session).find((a) => a.id === 'activity.sleep')).toMatchObject({ untilFull: null, available: true });
    expect(perform(session, 'sleep', { untilFull: true })).toMatchObject({ ok: false });
  });
});

describe.each([
  ['in calm weather', true],
  ['in the real climate (rain, cold nights, exposure)', false],
])('simulation: thirty days of a disciplined student %s', (_label, calm) => {
  it('keeps every need out of the critical band using only the places and activities in core content', async () => {
    const { session } = await newSession({ calm, seed: 'student' });
    const critical: unknown[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'needs.state_changed' && (e.payload as { to: string; entity: string }).to === 'critical' && (e.payload as { entity: string }).entity === 'player') critical.push(e.payload); });
    const end = 360 + 30 * 1440;
    const t0 = performance.now();
    let steps = 0;
    const trace: string[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'activities.completed' || e.type === 'world.travel_completed') trace.push(`${e.worldMinute}:${e.type === 'activities.completed' ? (e.payload as { activity: string }).activity : 'travel→' + (e.payload as { to: string }).to} ${JSON.stringify(needs(session))}`); });
    while (session.query<ClockNow>('clock.now').minuteOfEpoch < end && steps++ < 5000) {
      const n = needs(session);
      const h = hour(session);
      const mealNow = (h >= 6 && h < 9) || (h >= 11 && h < 14) || (h >= 17 && h < 20);
      // A disciplined routine: eat at mealtimes, sleep at night, nap by day only when exhausted.
      if (n.hunger < 70 && mealNow) {
        goto(session, 'uni.calorie_buffet');
        if (perform(session, 'meal.refectory', { minutes: 30 }).ok) continue; // the window may close while walking
      }
      if (n.sleep < 20 || ((h >= 22 || h < 6) && n.sleep < 85)) { goto(session, 'campus.north_dorm'); ok(perform(session, 'sleep', { untilFull: true })); continue; }
      if (n.hydration < 60) { goto(session, 'uni.moonlight_mart'); ok(perform(session, 'drink', { minutes: 5 })); continue; }
      if (n.hygiene < 50) { goto(session, 'campus.north_dorm'); ok(perform(session, 'wash', { minutes: 20 })); continue; }
      if (n.energy < 40) { goto(session, 'uni.latte'); ok(perform(session, 'rest', { minutes: 60 })); continue; }
      if (n.social < 50 && h >= 7 && h < 21 && socialise(session)) continue;
      ok(perform(session, 'wait', { minutes: 60 }));
    }
    expect(session.query<ClockNow>('clock.now').minuteOfEpoch).toBeGreaterThanOrEqual(end);
    const actions = session.db.get<{ n: number }>("SELECT count(*) AS n FROM action_log WHERE parent_action IS NULL")!.n;
    console.info(`[perf] 30 simulated days: ${actions} player actions in ${(performance.now() - t0).toFixed(0)} ms`);
    if (critical.length) console.info("[critical]", JSON.stringify(critical), JSON.stringify(trace.slice(-12)));
    expect(critical).toEqual([]);
    expect(session.runtime.verify()).toEqual([]);
  });
});
