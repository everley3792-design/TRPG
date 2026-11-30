import { describe, expect, it } from 'vitest';
import { Rng } from '../../src/kernel/core/rng';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { ClockNow } from '../../src/kernel/modules/clock/clock.module';
import { newSession, ok } from '../helpers';

/**
 * Long-horizon simulation tests (TEST_PLAN §Simulation). These are the first of
 * the "advance the world for a year and look for impossible states" suite; each
 * later module adds its own invariants here.
 */
describe('simulation: one year of world time', () => {
  it('emits each day, season and year boundary exactly once, under irregular steps', async () => {
    const { session } = await newSession();
    const step = Rng.fromSeed('irregular-steps');
    const counts: Record<string, number> = {};
    const days = new Set<number>();
    session.runtime.onCommitted((events: DomainEvent[]) => {
      for (const e of events) {
        counts[e.type] = (counts[e.type] ?? 0) + 1;
        if (e.type === 'time.day_started') {
          const d = (e.payload as { dayIndex: number }).dayIndex;
          expect(days.has(d)).toBe(false);
          days.add(d);
        }
      }
    });
    const target = 460 + 120 * 1440; // one full year after the start (07:40)
    let now = 460;
    let actions = 0;
    while (now < target) {
      const minutes = Math.min(target - now, step.pick([1, 7, 30, 90, 240, 600, 1440]));
      ok(session.dispatch('clock.advance', { minutes, reason: 'sim' }));
      now += minutes;
      actions++;
    }
    const clock = session.query<ClockNow>('clock.now');
    expect(clock).toMatchObject({ minuteOfEpoch: target, year: 504, seasonIndex: 0, dayOfSeason: 1, hour: 7 });
    expect(counts['time.day_started']).toBe(120);
    expect(counts['time.season_started']).toBe(4); // three in year one, plus the new year's first
    expect(counts['time.year_started']).toBe(1);
    expect(counts['time.advanced']).toBe(actions);
    expect(session.runtime.verify()).toEqual([]);
  });

  it('refuses single advances longer than the simulation step limit', async () => {
    const { session } = await newSession();
    expect(session.dispatch('clock.advance', { minutes: 60 * 24 + 1, reason: 'skip' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(session.dispatch('clock.advance', { minutes: 0, reason: 'nothing' })).toMatchObject({ ok: false });
  });

  it('stays within a performance budget: 2,000 hourly actions', { timeout: 90_000 }, async () => {
    const { session } = await newSession();
    const t0 = performance.now();
    for (let i = 0; i < 2000; i++) ok(session.dispatch('clock.advance', { minutes: 60, reason: 'perf' }));
    const ms = performance.now() - t0;
    // Generous bound for CI machines; the number itself is logged into PERFORMANCE.md by hand.
    // The cost is linear in the cast (~0.2 ms per NPC per hour): 10 s was set for 11 NPCs, 14 s covers 18 (0.13.0)
    // with the same headroom under a parallel test run. Raise it only with the cast, and record why.
    // 0.18.0: the new world has 53 people (16 heroines and the supporting cast): ~10 ms per hour alone, 30 s bound.
    expect(ms).toBeLessThan(30_000);
    console.info(`[perf] 2000 clock.advance actions: ${ms.toFixed(0)} ms (${(ms / 2000).toFixed(3)} ms/action)`);
  });

  it('pruning bounds log growth but keeps one-shot dedupe guards', async () => {
    const { session } = await newSession();
    for (let i = 0; i < 300; i++) ok(session.dispatch('clock.advance', { minutes: 720, reason: 'prune' }));
    const res = session.runtime.prune(50, 100);
    expect(res.actions).toBeGreaterThan(0);
    expect(session.db.get<{ n: number }>('SELECT count(*) AS n FROM action_log')!.n).toBe(50);
    expect(session.db.get<{ n: number }>("SELECT count(*) AS n FROM event_log WHERE dedupe_key LIKE 'day:%'")!.n).toBe(150);
    // A pruned history must still block re-processing an old day.
    expect(session.db.get<{ n: number }>("SELECT count(*) AS n FROM event_log WHERE dedupe_key = 'day:1'")!.n).toBe(1);
  });
});
