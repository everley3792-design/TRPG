import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { ClockNow } from '../../src/kernel/modules/clock/clock.module';
import type { NeedState } from '../../src/kernel/modules/needs/needs.module';
import type { NpcPresence } from '../../src/kernel/modules/npcs/npcs.module';
import { blockAt } from '../../src/kernel/modules/npcs/schedule';
import type { GameModule } from '../../src/kernel/runtime';
import type { GameSession } from '../../src/kernel/session';
import type { RawPack } from '../../src/kernel/content/registry';
import { loadContent, newEngine, newSession, ok, SETUP, testPack } from '../helpers';

const L = (id: string) => `location.${id}`;
const npcAt = (s: GameSession, id: string) => s.query<{ locationId: string; sinceMinute: number } | null>('world.location_of', { entity: id });
const state = (s: GameSession, id: string) => s.query<{ level: number; itinerary: { to: string; at: number }[]; activity: { activityId: string } | null }>('npcs.state', { npc: id });
const advance = (s: GameSession, minutes: number) => { for (let left = minutes; left > 0; left -= 60) ok(s.dispatch('clock.advance', { minutes: Math.min(60, left), reason: 't' })); };
const now = (s: GameSession) => s.query<ClockNow>('clock.now');
const travel = (s: GameSession, to: string) => ok(s.dispatch('world.travel', { to: L(to) }));

/** Charlotte as an important NPC (always simulated in detail), for the walking tests. */
const importantCharlotte = (): RawPack => {
  const def = loadContent().require('npc', 'npc.charlotte_lin');
  return { origin: 'test:important', manifest: { mod_id: 'important', name: 'I', version: '1.0.0', author: 't', game_version: '*', load_order: 200,
    dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['npc.charlotte_lin'] } },
    files: [{ path: 'n.json', data: { type: 'npc', definitions: [{ ...def, importance: 'important' }] } }] };
};

describe('npcs: placement and levels', () => {
  it('places everyone where their schedule says at the start, and sorts them into levels', async () => {
    const { session } = await newSession();
    // 07:40 on a Monday, at University Station
    expect(npcAt(session, 'npc.mart_unit')?.locationId).toBe(L('uni.moonlight_mart')); // the night (and day) clerk
    expect(npcAt(session, 'npc.latte_manager')?.locationId).toBe(L('uni.latte')); // opens at 07:00
    expect(npcAt(session, 'npc.charlotte_lin')?.locationId).toBe(L('campus.south_dorm')); // washing before class
    expect(state(session, 'npc.latte_manager').level).toBe(3); // same region, not with the player
    travel(session, 'uni.latte');
    expect(state(session, 'npc.latte_manager').level).toBe(1);
    expect(state(session, 'npc.mart_unit').level).toBe(3); // same region
    expect(state(session, 'npc.guard_wu').level).toBe(4); // on campus
    // NPC needs are always integrated by the npcs module (over what they actually did).
    expect(session.query('needs.mode', { entity: 'npc.charlotte_lin' })).toBe('abstract');
    expect(session.runtime.verify()).toEqual([]);
  });

  it('shows who is here by what a stranger would see — never their name', async () => {
    const { session } = await newSession();
    travel(session, 'uni.latte');
    const people = session.query<NpcPresence[]>('npcs.at', { location: L('uni.latte') });
    expect(people).toEqual([{ id: 'npc.latte_manager', epithet_key: 'npc.latte_manager.epithet', description_key: 'npc.latte_manager.desc', activity: { id: 'activity.npc.work', doing_key: 'activity.npc.work.doing' }, level: 1, name_key: null, attitude: null }]);
    expect(JSON.stringify(people)).not.toContain('.name');
  });
});

describe('npcs: movement by level', () => {
  it('important NPCs walk their routes and arrive at the computed minute', async () => {
    const { session } = await newSession({ extraPacks: [testPack, importantCharlotte()] });
    advance(session, 20); // 08:00 — Charlotte's breakfast block starts at the cafeteria
    const s = state(session, 'npc.charlotte_lin');
    expect(s.level).toBe(2);
    expect(s.activity?.activityId).toBe('activity.travel.walk');
    expect(s.itinerary).toEqual([{ to: L('campus.cafeteria'), at: 8 * 60 + 5 }]);
    advance(session, 10);
    expect(npcAt(session, 'npc.charlotte_lin')).toEqual({ locationId: L('campus.cafeteria'), sinceMinute: 8 * 60 + 5 });
    expect(state(session, 'npc.charlotte_lin').activity?.activityId).toBe('activity.npc.meal');
  });

  it('ordinary NPCs in the player’s region appear at their block’s place without transit', async () => {
    const { session } = await newSession();
    advance(session, 2 * 60 + 21); // 10:01 — the buffet opens at 10:00
    expect(npcAt(session, 'npc.buffet_boss')?.locationId).toBe(L('uni.calorie_buffet'));
    expect(state(session, 'npc.buffet_boss').itinerary).toEqual([]);
  });

  it('distant NPCs are refreshed only daily — and at once when the player enters their region', async () => {
    const { session } = await newSession();
    const before = npcAt(session, 'npc.charlotte_lin'); // 07:40, in South Hall
    advance(session, 4 * 60 + 50); // 12:30: she should be at the student centre (12–13), but is distant
    expect(npcAt(session, 'npc.charlotte_lin')).toEqual(before);
    travel(session, 'campus.main_gate'); // entering the campus
    expect(npcAt(session, 'npc.charlotte_lin')?.locationId).toBe(L('campus.student_center'));
    expect(state(session, 'npc.charlotte_lin').level).toBe(3);
    expect(session.runtime.verify()).toEqual([]);
  });

  it('promotes an NPC to level 1 when the player walks in, with needs brought up to date first', async () => {
    const { session } = await newSession();
    advance(session, 2 * 60 + 20); // 10:00
    expect(state(session, 'npc.buffet_boss').level).toBe(3);
    travel(session, 'uni.calorie_buffet');
    expect(state(session, 'npc.buffet_boss').level).toBe(1);
    const needs = session.query<NeedState[]>('needs.of', { entity: 'npc.buffet_boss' });
    expect(new Set(needs.map((n) => n.updatedAt))).toEqual(new Set([now(session).minuteOfEpoch]));
  });
});

describe('needs: abstract integration matches detailed simulation', () => {
  it('integrating a routine gives the same values as living it hour by hour', async () => {
    const twin: GameModule = { id: 'twin', ownsTables: [], install(api) {
      api.command({ type: 'twin.setup', owner: 'twin', schema: z.strictObject({}), execute(ctx) {
        ctx.dispatch('world.place', { entity: 'twin.a', location: L('campus.north_dorm') });
        ctx.dispatch('world.place', { entity: 'twin.b', location: L('campus.north_dorm') });
        ctx.dispatch('needs.track', { entity: 'twin.a', mode: 'detailed' });
        ctx.dispatch('needs.track', { entity: 'twin.b', mode: 'abstract' });
        return null;
      } });
      api.command({ type: 'twin.do', owner: 'twin', schema: z.strictObject({ activity: z.string() }), execute: (ctx, p) => ctx.dispatch('activities.set', { entity: 'twin.a', activity: p.activity }) });
      api.command({ type: 'twin.integrate', owner: 'twin', schema: z.strictObject({ segments: z.array(z.strictObject({ activity: z.string().nullable(), minutes: z.number() })) }), execute: (ctx, p) => ctx.dispatch('needs.integrate', { entity: 'twin.b', segments: p.segments }) });
    } };
    const { session } = await newSession({ extraModules: [twin] });
    ok(session.dispatch('twin.setup', {}));
    const routine = [['activity.sleep', 120], ['activity.npc.meal', 60], ['activity.npc.work', 180]] as const;
    for (const [activity, minutes] of routine) { ok(session.dispatch('twin.do', { activity })); advance(session, minutes); }
    ok(session.dispatch('twin.integrate', { segments: routine.map(([activity, minutes]) => ({ activity, minutes })) }));
    const values = (e: string) => session.query<NeedState[]>('needs.of', { entity: e }).map((n) => [n.id, n.value]);
    expect(values('twin.b')).toEqual(values('twin.a'));
  });
});

describe.each([['calm weather', true], ['the real climate', false]])('simulation: thirty days of the whole cast in %s', (_l, calm) => {
  it('keeps every NPC’s needs out of the critical band, on schedule and consistent', async () => {
    const { session } = await newSession({ calm, seed: 'cast' });
    const critical: unknown[] = [];
    const minima = new Map<string, number>();
    session.runtime.onCommitted((evs: DomainEvent[]) => {
      for (const e of evs) if (e.type === 'needs.state_changed' && (e.payload as { to: string }).to === 'critical' && (e.payload as { entity: string }).entity.startsWith('npc.')) critical.push(e.payload);
    });
    const t0 = performance.now();
    const ids = session.runtime.content.list('npc').map((n) => n.id);
    for (let h = 0; h < 30 * 24; h++) {
      advance(session, 60);
      if (h % 24 === 23) expect(session.runtime.verify()).toEqual([]);
      for (const id of ids) for (const n of session.query<NeedState[]>('needs.of', { entity: id })) {
        const k = `${id}/${n.id}`;
        minima.set(k, Math.min(minima.get(k) ?? 100, n.value));
      }
    }
    // Level-3 NPCs stand where their plan for this block says (the schedule, or what free will chose
    // instead); level-1/2 are there or on their way.
    const c = session.runtime.content;
    const cal = c.require('calendar', 'calendar.confluence');
    for (const npc of c.list('npc')) {
      const b = blockAt(cal, c.require('schedule', npc.schedule), npc, now(session).minuteOfEpoch);
      const s = state(session, npc.id) as ReturnType<typeof state> & { blockKey: string | null; plan: { location: string } | null };
      const planned = s.blockKey === b.key && s.plan ? s.plan.location : b.location;
      if (s.level === 3) expect(npcAt(session, npc.id)?.locationId, npc.id).toBe(planned);
      if (s.level <= 2 && !s.itinerary.length) expect(npcAt(session, npc.id)?.locationId, npc.id).toBe(planned);
    }
    const lowest = [...minima].sort((a, b) => a[1] - b[1]).slice(0, 5);
    console.info(`[perf] 30 days, ${ids.length} NPCs (${calm ? 'calm' : 'real'}): ${(performance.now() - t0).toFixed(0)} ms; lowest needs ${JSON.stringify(lowest.map(([k, v]) => `${k}=${v.toFixed(1)}`))}`);
    expect(critical).toEqual([]);
  });
});

describe('npcs: persistence', () => {
  it('keeps NPC state across save and load', async () => {
    const { engine } = await newEngine();
    await engine.newGame(SETUP);
    for (let i = 0; i < 5; i++) ok(await engine.dispatch('clock.advance', { minutes: 60, reason: 't' }));
    const before = await engine.query('npcs.state', { npc: 'npc.charlotte_lin' });
    await engine.save('n');
    ok(await engine.dispatch('clock.advance', { minutes: 600, reason: 't' }));
    const res = await engine.load('n');
    expect(res.report.problems).toEqual([]);
    expect(await engine.query('npcs.state', { npc: 'npc.charlotte_lin' })).toEqual(before);
  });
});
