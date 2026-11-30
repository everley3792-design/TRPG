import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { GameModule } from '../../src/kernel/runtime';
import { newSession, ok } from '../helpers';

/**
 * `probe` is a test-only module exercising every runtime path: owned table,
 * commands that succeed / throw midway / cascade, and subscribers that fail.
 */
function probeModule(opts: { failingSubscriber?: boolean; loop?: boolean } = {}): GameModule {
  return {
    id: 'probe',
    dependsOn: ['flags'],
    ownsTables: ['probe_counter'],
    install(api) {
      api.command({
        type: 'probe.bump', owner: 'probe', schema: z.strictObject({ by: z.number().int(), failAfterWrite: z.boolean().default(false) }),
        validate: (_ctx, p) => (p.by === 0 ? 'bump by zero is pointless' : null),
        execute(ctx, p) {
          ctx.db.run('CREATE TABLE IF NOT EXISTS probe_counter (id INTEGER PRIMARY KEY, n INTEGER NOT NULL)');
          ctx.db.run('INSERT INTO probe_counter (id, n) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET n = n + excluded.n', [p.by]);
          ctx.emit({ type: 'probe.bumped', payload: { by: p.by } });
          ctx.dispatch('flags.set', { flag: 'PROBE_BOOL', value: true });
          if (p.failAfterWrite) throw new Error('boom after write');
          return { roll: ctx.rng('dice').die(20) };
        },
      });
      api.command({
        type: 'probe.nested_fail', owner: 'probe', schema: z.strictObject({}),
        execute(ctx) {
          try { ctx.dispatch('probe.bump', { by: 5, failAfterWrite: true }); } catch { /* parent tolerates child failure */ }
          return { survived: true };
        },
      });
      api.command({
        type: 'probe.once', owner: 'probe', schema: z.strictObject({ key: z.string() }),
        execute(ctx, p) { return { emitted: ctx.emit({ type: 'probe.once', payload: {}, dedupeKey: `once:${p.key}` }) !== null }; },
      });
      api.command({
        type: 'probe.ping', owner: 'probe', schema: z.strictObject({}),
        execute(ctx) { ctx.emit({ type: 'probe.ping', payload: {} }); return null; },
      });
      api.command({
        type: 'probe.write_in_query', owner: 'probe', schema: z.strictObject({}),
        execute(ctx) { return ctx.query('probe.sneaky_write'); },
      });
      api.query('probe.count', (ctx) => ctx.db.get<{ n: number }>("SELECT n FROM probe_counter WHERE id = 1")?.n ?? 0);
      api.query('probe.sneaky_write', (ctx) => { ctx.db.run('DELETE FROM probe_counter'); return 'wrote'; });
      api.query('probe.has_table', (ctx) => !!ctx.db.get("SELECT 1 AS x FROM sqlite_master WHERE name = 'probe_counter'"));

      // Subscribers in explicit order. The failing one sits between two healthy ones.
      api.on('probe.bumped', (ctx) => { ctx.db.run('UPDATE probe_counter SET n = n + 100 WHERE id = 1'); }, { order: 10 });
      if (opts.failingSubscriber) {
        api.on('probe.bumped', (ctx) => {
          ctx.db.run('UPDATE probe_counter SET n = n + 1000000 WHERE id = 1');
          ctx.emit({ type: 'probe.from_failed_subscriber', payload: {} });
          throw new Error('subscriber exploded');
        }, { order: 20 });
      }
      api.on('probe.bumped', (ctx) => { ctx.db.run('UPDATE probe_counter SET n = n + 10 WHERE id = 1'); }, { order: 30 });
      if (opts.loop) api.on('probe.ping', (ctx) => { ctx.emit({ type: 'probe.ping', payload: {} }); });
    },
  };
}

describe('runtime: commands and transactions', () => {
  it('applies a command, its nested command and ordered subscribers atomically', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    const out = session.dispatch('probe.bump', { by: 1 });
    expect(out.ok).toBe(true);
    expect(session.query('probe.count')).toBe(111);
    expect(session.query('flags.get', { flag: 'PROBE_BOOL' })).toBe(true);
    if (out.ok) expect(out.events.map((e) => e.type)).toEqual(['probe.bumped', 'world.flag_changed']);
  });

  it('rolls back everything — including nested commands and RNG — when a command throws', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    const before = session.db.get<{ n: number }>('SELECT count(*) AS n FROM action_log')!.n;
    const out = session.dispatch('probe.bump', { by: 1, failAfterWrite: true });
    expect(out).toMatchObject({ ok: false, error: { message: 'boom after write' } });
    expect(session.query('probe.has_table')).toBe(false); // even the CREATE TABLE was rolled back
    expect(session.query('flags.get', { flag: 'PROBE_BOOL' })).toBe(false);
    expect(session.db.get<{ n: number }>('SELECT count(*) AS n FROM action_log')!.n).toBe(before);
    expect(session.db.get<{ n: number }>("SELECT count(*) AS n FROM rng_streams WHERE stream = 'dice'")!.n).toBe(0);
  });

  it('refuses invalid payloads and business-rule violations without side effects', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    expect(session.dispatch('probe.bump', { by: 'lots' })).toMatchObject({ ok: false, error: { code: 'VALIDATION' } });
    expect(session.dispatch('probe.bump', { by: 0 })).toMatchObject({ ok: false, error: { code: 'VALIDATION', message: 'bump by zero is pointless' } });
    expect(session.dispatch('no.such_command', {})).toMatchObject({ ok: false, error: { code: 'NOT_FOUND' } });
    expect(session.query('probe.has_table')).toBe(false);
  });

  it('isolates a failing subscriber: its writes and events roll back, others commit, failure is reported', async () => {
    const { session } = await newSession({ extraModules: [probeModule({ failingSubscriber: true })] });
    const out = session.dispatch('probe.bump', { by: 1 });
    expect(out.ok).toBe(true);
    if (!out.ok) return;
    expect(session.query('probe.count')).toBe(111);
    expect(out.warnings).toHaveLength(1);
    expect(out.warnings[0]).toMatchObject({ module: 'probe', eventType: 'probe.bumped', error: { message: 'subscriber exploded' } });
    expect(out.events.map((e) => e.type)).not.toContain('probe.from_failed_subscriber');
    expect(session.db.get<{ n: number }>("SELECT count(*) AS n FROM event_log WHERE type = 'probe.from_failed_subscriber'")!.n).toBe(0);
    expect(session.db.get<{ status: string }>("SELECT status FROM event_log WHERE type = 'probe.bumped'")!.status).toBe('partial');
    expect(session.db.get<{ status: string }>("SELECT status FROM action_log WHERE command = 'probe.bump'")!.status).toBe('partial');
  });

  it('a parent can survive a failed nested command, and the child leaves no trace', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    const out = session.dispatch('probe.nested_fail', {});
    expect(out).toMatchObject({ ok: true, result: { survived: true } });
    if (out.ok) expect(out.events).toEqual([]);
    expect(session.query('probe.has_table')).toBe(false);
    expect(session.db.all("SELECT command FROM action_log WHERE command LIKE 'probe.%'").map((r) => r.command)).toEqual(['probe.nested_fail']);
  });

  it('drops duplicate one-shot events by dedupe key, across actions', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    expect(ok(session.dispatch('probe.once', { key: 'k' }))).toEqual({ emitted: true });
    expect(ok(session.dispatch('probe.once', { key: 'k' }))).toEqual({ emitted: false });
    expect(ok(session.dispatch('probe.once', { key: 'other' }))).toEqual({ emitted: true });
  });

  it('turns an infinite event cascade into a refused action instead of a hang', async () => {
    const { session } = await newSession({ extraModules: [probeModule({ loop: true })] });
    const out = session.dispatch('probe.ping', {});
    expect(out).toMatchObject({ ok: false, error: { code: 'LIMIT' } });
    expect(session.db.get<{ n: number }>("SELECT count(*) AS n FROM event_log WHERE type = 'probe.ping'")!.n).toBe(0);
  });

  it('enforces read-only queries at the database level', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    ok(session.dispatch('probe.bump', { by: 1 }));
    expect(() => session.query('probe.sneaky_write')).toThrow(/readonly|read-only|query_only/i);
    expect(session.dispatch('probe.write_in_query', {})).toMatchObject({ ok: false });
    expect(session.query('probe.count')).toBe(111);
    ok(session.dispatch('probe.bump', { by: 1 })); // writes still work after a refused query
    expect(session.query('probe.count')).toBe(222);
  });

  it('records every accepted action with world time, source and RNG usage', async () => {
    const { session } = await newSession({ extraModules: [probeModule()] });
    ok(session.dispatch('clock.advance', { minutes: 45, reason: 'test' }));
    ok(session.dispatch('probe.bump', { by: 2 }));
    // (NPC simulation adds its own nested actions; this test follows the probe's.)
    const rows = session.db.all<{ command: string; source: string; parent_action: string | null; started_minute: number; ended_minute: number; rng_draws: number }>(
      "SELECT command, source, parent_action, started_minute, ended_minute, rng_draws FROM action_log WHERE command IN ('kernel.new_game', 'clock.advance', 'flags.set', 'probe.bump') ORDER BY seq");
    expect(rows.map((r) => r.command)).toEqual(['kernel.new_game', 'clock.advance', 'flags.set', 'probe.bump']);
    expect(rows[1]).toMatchObject({ started_minute: 460, ended_minute: 505 });
    expect(rows[2]).toMatchObject({ source: 'probe' });
    expect(rows[2]!.parent_action).not.toBeNull();
    expect(rows[3]!.rng_draws).toBeGreaterThan(0);
  });

  it('is deterministic: same seed and same commands give the same rolls', async () => {
    const run = async (seed: string) => {
      const { session } = await newSession({ extraModules: [probeModule()], seed });
      return Array.from({ length: 10 }, () => ok(session.dispatch<{ roll: number }>('probe.bump', { by: 1 })).roll);
    };
    expect(await run('same')).toEqual(await run('same'));
    expect(await run('same')).not.toEqual(await run('different'));
  });

  it('rejects re-entrant top-level dispatch from inside a command', async () => {
    let inner: unknown;
    const reentrant: GameModule = {
      id: 'reenter', ownsTables: [],
      install(api) {
        api.command({ type: 'reenter.go', owner: 'reenter', schema: z.strictObject({}), execute: () => { inner = session.dispatch('clock.advance', { minutes: 1, reason: 'x' }); return null; } });
      },
    };
    const { session } = await newSession({ extraModules: [reentrant] });
    ok(session.dispatch('reenter.go', {}));
    expect(inner).toMatchObject({ ok: false, error: { code: 'INVARIANT' } });
  });

  it('rejects module misconfiguration at install time', async () => {
    const bad = (m: Partial<GameModule> & { install: GameModule['install'] }): GameModule => ({ id: 'bad', ownsTables: [], ...m });
    await expect(newSession({ extraModules: [bad({ install: (api) => api.command({ type: 'clock.hijack', owner: 'bad', schema: z.strictObject({}), execute: () => null }) })] })).rejects.toThrow(/namespaced/);
    await expect(newSession({ extraModules: [bad({ dependsOn: ['ghost'], install: () => undefined })] })).rejects.toThrow(/missing module/);
  });
});

describe('flags module', () => {
  const probeOwner: GameModule = {
    id: 'probe', dependsOn: ['flags'], ownsTables: [],
    install(api) {
      api.command({ type: 'probe.set', owner: 'probe', schema: z.strictObject({ flag: z.string(), value: z.union([z.boolean(), z.number(), z.string()]) }), execute: (ctx, p) => ctx.dispatch('flags.set', p) });
    },
  };

  it('only lets the owning module change a flag', async () => {
    const { session } = await newSession({ extraModules: [probeOwner] });
    expect(session.dispatch('flags.set', { flag: 'PROBE_BOOL', value: true })).toMatchObject({ ok: false, error: { code: 'VALIDATION', message: expect.stringContaining('owned by "probe"') } });
    ok(session.dispatch('probe.set', { flag: 'PROBE_BOOL', value: true }));
    expect(session.query('flags.get', { flag: 'PROBE_BOOL' })).toBe(true);
  });

  it('refuses undeclared flags, wrong types, out-of-range values and illegal transitions', async () => {
    const { session } = await newSession({ extraModules: [probeOwner] });
    const set = (flag: string, value: unknown) => session.dispatch('probe.set', { flag, value });
    expect(set('PROBE_TYPO', true)).toMatchObject({ ok: false, error: { message: expect.stringContaining('not declared') } });
    expect(set('PROBE_BOOL', 1)).toMatchObject({ ok: false });
    expect(set('PROBE_COUNT', 11)).toMatchObject({ ok: false });
    expect(set('PROBE_COUNT', 2.5)).toMatchObject({ ok: false });
    expect(set('PROBE_STAGE', 'c')).toMatchObject({ ok: false, error: { message: expect.stringContaining('cannot change from a to c') } });
    ok(set('PROBE_STAGE', 'b'));
    ok(set('PROBE_STAGE', 'c'));
    expect(session.query('flags.all')).toMatchObject({ PROBE_BOOL: false, PROBE_COUNT: 0, PROBE_STAGE: 'c' });
  });

  it('emits world.flag_changed only on real changes', async () => {
    const { session } = await newSession({ extraModules: [probeOwner] });
    const a = session.dispatch('probe.set', { flag: 'PROBE_COUNT', value: 3 });
    const b = session.dispatch('probe.set', { flag: 'PROBE_COUNT', value: 3 });
    expect(a.ok && a.events.map((e) => e.type)).toEqual(['world.flag_changed']);
    expect(b.ok && b.events).toEqual([]);
  });
});

describe('runtime: synchronous nested dispatch', () => {
  const sync: GameModule = {
    id: 'sync', ownsTables: ['sync_seen'],
    install(api) {
      api.command({ type: 'sync.child', owner: 'sync', schema: z.strictObject({ fail: z.boolean().default(false) }), execute(ctx, p) {
        ctx.emit({ type: 'sync.child_done', payload: {} });
        ctx.emit({ type: 'sync.child_flaky', payload: {} });
        if (p.fail) {
          // fail only after reactions would have run, to prove they are undone too
          ctx.db.run('CREATE TABLE IF NOT EXISTS sync_seen (n INTEGER)');
        }
        return null;
      } });
      api.command({ type: 'sync.parent', owner: 'sync', schema: z.strictObject({}), execute(ctx) {
        ctx.db.run('CREATE TABLE IF NOT EXISTS sync_seen (n INTEGER)');
        ctx.dispatch('sync.child', {});
        const seenAfterChild = ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM sync_seen')!.n;
        return { seenAfterChild };
      } });
      api.command({ type: 'sync.parent_tolerant', owner: 'sync', schema: z.strictObject({}), execute(ctx) {
        try { ctx.dispatch('sync.grandchild_that_fails', {}); } catch { /* tolerated */ }
        return null;
      } });
      api.command({ type: 'sync.grandchild_that_fails', owner: 'sync', schema: z.strictObject({}), execute(ctx) {
        ctx.emit({ type: 'sync.child_flaky', payload: {} });
        ctx.dispatch('sync.child', {}); // drains → flaky subscriber fails → warning recorded…
        throw new Error('…then this command fails, so that warning must disappear');
      } });
      api.on('sync.child_done', (ctx) => { ctx.db.run('CREATE TABLE IF NOT EXISTS sync_seen (n INTEGER)'); ctx.db.run('INSERT INTO sync_seen VALUES (1)'); });
      api.on('sync.child_flaky', () => { throw new Error('flaky subscriber'); });
    },
  };

  it('delivers a nested command’s events before ctx.dispatch returns', async () => {
    const { session } = await newSession({ extraModules: [sync] });
    const out = session.dispatch('sync.parent', {});
    expect(out).toMatchObject({ ok: true, result: { seenAfterChild: 1 } });
    if (out.ok) expect(out.warnings).toHaveLength(1); // the flaky subscriber, isolated
  });

  it('drops warnings that belong to a nested command which was rolled back', async () => {
    const { session } = await newSession({ extraModules: [sync] });
    const out = session.dispatch('sync.parent_tolerant', {});
    expect(out.ok).toBe(true);
    if (out.ok) { expect(out.warnings).toEqual([]); expect(out.events).toEqual([]); }
    expect(session.db.get("SELECT 1 AS x FROM sqlite_master WHERE name = 'sync_seen'")).toBeUndefined();
  });
});

describe('runtime: ctx.settle()', () => {
  it('delivers a command’s own events immediately, so it can observe the reactions', async () => {
    const m: GameModule = {
      id: 'settler', ownsTables: ['settler_log'],
      install(api) {
        api.command({ type: 'settler.go', owner: 'settler', schema: z.strictObject({ settle: z.boolean() }), execute(ctx, p) {
          ctx.db.run('CREATE TABLE IF NOT EXISTS settler_log (n INTEGER)');
          ctx.emit({ type: 'settler.ping', payload: {} });
          if (p.settle) ctx.settle();
          return { seen: ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM settler_log')!.n };
        } });
        api.on('settler.ping', (ctx) => { ctx.db.run('INSERT INTO settler_log VALUES (1)'); });
      },
    };
    const { session } = await newSession({ extraModules: [m] });
    expect(ok(session.dispatch('settler.go', { settle: false }))).toEqual({ seen: 0 });
    expect(ok(session.dispatch('settler.go', { settle: true }))).toEqual({ seen: 2 }); // one from before, one now — and not delivered twice
  });
});
