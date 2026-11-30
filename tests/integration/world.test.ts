import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import { GameError } from '../../src/kernel/core/errors';
import { LATEST_SCHEMA_VERSION } from '../../src/kernel/data/migrations';
import type { DomainEvent } from '../../src/kernel/core/events';
import { Rng } from '../../src/kernel/core/rng';
import type { ClockNow } from '../../src/kernel/modules/clock/clock.module';
import type { HereView, MapView } from '../../src/kernel/modules/world/world.module';
import type { GameModule } from '../../src/kernel/runtime';
import { MemoryStorage } from '../../src/kernel/save/storage';
import { GameSession } from '../../src/kernel/session';
import { SETUP, getSQL, loadContent, newEngine, newSession, ok, quietLogs, quietStoryPack, GAME_VERSION } from '../helpers';

const L = (id: string) => `location.${id}`;
const GATE = L('aetherion.lantern_gate');
const CONCOURSE = L('aetherion.concourse');
const GARDENS = L('aetherion.glass_gardens');
const LAKESHORE = L('lowmere.lakeshore');
const SECRET = L('probe.secret_passage');
const FAR = L('probe.far_shore');

/** A hidden shortcut and a very distant place, attached to the core map. */
const worldPack: RawPack = {
  origin: 'test:probe_world',
  manifest: { mod_id: 'probe_world', name: 'Probe World', version: '1.0.0', author: 't', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
  files: [{
    path: 'locations.json',
    data: { type: 'location', definitions: [
      { id: SECRET, region: 'region.aetherion', name_key: 'probe.secret.name', description_key: 'probe.secret.desc', kind: 'room', environment: 'indoor', map: { x: 60, y: 60 }, known_by_default: false,
        connections: [{ to: GATE, minutes: 1 }, { to: GARDENS, minutes: 1 }] },
      { id: FAR, region: 'region.lowmere', name_key: 'probe.far.name', description_key: 'probe.far.desc', kind: 'wilderness', environment: 'outdoor', map: { x: 1, y: 1 },
        connections: [{ to: LAKESHORE, minutes: 3000 }] },
    ] },
  }],
};

/** Lets tests discover / place as a module would, and record where the player is at each time event. */
function probe(log: { minute: number; at: string | null }[] = []): GameModule {
  return {
    id: 'probe', dependsOn: ['world'], ownsTables: [],
    install(api) {
      api.command({ type: 'probe.discover', owner: 'probe', schema: z.strictObject({ location: z.string() }), execute: (ctx, p) => ctx.dispatch('world.discover', { entity: 'player', location: p.location }) });
      api.command({ type: 'probe.place', owner: 'probe', schema: z.strictObject({ entity: z.string(), location: z.string() }), execute: (ctx, p) => ctx.dispatch('world.place', p) });
      api.on('time.advanced', (ctx) => {
        log.push({ minute: ctx.worldMinute(), at: ctx.query<{ locationId: string } | null>('world.location_of', { entity: 'player' })?.locationId ?? null });
      });
    },
  };
}

const travel = (s: GameSession, to: string) => s.dispatch<{ minutes: number; path: string[] }>('world.travel', { to });
const minute = (s: GameSession) => s.query<ClockNow>('clock.now').minuteOfEpoch;
const here = (s: GameSession) => s.query<HereView>('world.here');

describe('world: positions and travel', () => {
  it('starts the player at the preset location with one recorded visit', async () => {
    const { session } = await newSession();
    const h = here(session);
    expect(h.location.id).toBe(GATE);
    expect(h.region.id).toBe('region.aetherion');
    expect(h.visitCount).toBe(1);
    // cheapest first; includes the connection to Lowmere
    expect(h.exits.map((e) => e.minutes)).toEqual([...h.exits.map((e) => e.minutes)].sort((a, b) => a - b));
    expect(h.exits.map((e) => [e.to, e.minutes])).toEqual(expect.arrayContaining([[CONCOURSE, 6], [L('lowmere.cliff_stair'), 20]]));
  });

  it('travels to an adjacent location: time passes, position and knowledge update, events fire', async () => {
    const { session } = await newSession();
    const out = travel(session, CONCOURSE);
    expect(ok(out)).toEqual({ from: GATE, to: CONCOURSE, minutes: 6, baseMinutes: 6, path: [CONCOURSE] });
    expect(minute(session)).toBe(366);
    expect(here(session)).toMatchObject({ location: { id: CONCOURSE }, sinceMinute: 366, visitCount: 1 });
    const mine = (evs: DomainEvent[]) => evs.filter((e) => e.type.startsWith('time.') || (e.payload as { entity?: string }).entity === 'player').map((e) => e.type);
    if (out.ok) expect(mine(out.events)).toEqual(['time.advanced', 'world.entity_moved', 'world.location_first_visit', 'world.travel_completed']);
    ok(travel(session, GATE));
    const back = travel(session, CONCOURSE);
    if (back.ok) expect(mine(back.events)).not.toContain('world.location_first_visit'); // one-shot
  });

  it('follows the cheapest known route hop by hop, with the traveller in the right place at every step', async () => {
    const log: { minute: number; at: string | null }[] = [];
    const { session } = await newSession({ extraModules: [probe(log)] });
    expect(ok(travel(session, GARDENS))).toMatchObject({ minutes: 17, path: [CONCOURSE, L('aetherion.lecture_wing'), GARDENS] });
    // Time subscribers see the traveller still at the previous stop while each leg's time passes.
    expect(log).toEqual([{ minute: 366, at: GATE }, { minute: 371, at: CONCOURSE }, { minute: 377, at: L('aetherion.lecture_wing') }]);
    expect(here(session).location.id).toBe(GARDENS);
    expect(session.db.all("SELECT location_id FROM location_knowledge WHERE entity_id = 'player' AND visit_count > 0").length).toBe(4);
  });

  it('crosses regions', async () => {
    const { session } = await newSession();
    expect(ok(travel(session, LAKESHORE)).minutes).toBe(39);
    expect(here(session).region.id).toBe('region.lowmere');
  });

  it('refuses impossible or illegitimate requests without side effects', async () => {
    const { session } = await newSession({ extraModules: [probe()], extraPacks: [worldPack] });
    expect(travel(session, GATE)).toMatchObject({ ok: false, error: { code: 'VALIDATION', message: 'Already there' } });
    expect(travel(session, L('nowhere'))).toMatchObject({ ok: false, error: { message: expect.stringContaining('Unknown location') } });
    expect(travel(session, SECRET)).toMatchObject({ ok: false, error: { message: 'That place is not known' } });
    expect(session.dispatch('world.travel', { to: CONCOURSE, entity: 'npc.someone' })).toMatchObject({ ok: false, error: { message: expect.stringContaining('only move themself') } });
    expect(session.dispatch('world.place', { entity: 'player', location: GARDENS })).toMatchObject({ ok: false });
    expect(session.dispatch('world.discover', { location: SECRET })).toMatchObject({ ok: false });
    expect(minute(session)).toBe(360);
    expect(here(session).location.id).toBe(GATE);
  });

  it('routes around hidden locations until they are discovered', async () => {
    const { session } = await newSession({ extraModules: [probe()], extraPacks: [worldPack] });
    expect(session.query('world.route', { to: GARDENS })).toMatchObject({ ok: true, minutes: 17 });
    expect(ok(session.dispatch('probe.discover', { location: SECRET }))).toEqual({ discovered: true });
    expect(ok(session.dispatch('probe.discover', { location: SECRET }))).toEqual({ discovered: false });
    expect(session.query('world.route', { to: GARDENS })).toMatchObject({ ok: true, minutes: 2, hops: [{ to: SECRET }, { to: GARDENS }] });
    expect(here(session).exits.map((e) => e.to)).toContain(SECRET);
  });

  it('splits long journeys into bounded clock steps and processes every day crossed', async () => {
    const { session } = await newSession({ extraPacks: [worldPack] });
    const days: number[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'time.day_started') days.push((e.payload as { dayIndex: number }).dayIndex); });
    const out = travel(session, FAR);
    expect(ok(out).minutes).toBe(3039);
    expect(minute(session)).toBe(360 + 3039);
    expect(days).toEqual([1, 2]);
    const steps = session.db.all<{ payload: string }>("SELECT payload FROM action_log WHERE command = 'clock.advance'").map((r) => JSON.parse(r.payload).minutes as number);
    expect(Math.max(...steps)).toBeLessThanOrEqual(1440);
    expect(steps.reduce((a, b) => a + b, 0)).toBe(3039);
  });

  it('is atomic: if anything during the journey aborts the action, nothing moves and no time passes', async () => {
    const saboteur: GameModule = {
      id: 'saboteur', ownsTables: [],
      install(api) {
        api.on('world.entity_moved', (_ctx, e) => {
          if ((e.payload as { to: string }).to === L('aetherion.lecture_wing')) throw new GameError('LIMIT', 'simulated runaway cascade mid-journey');
        });
      },
    };
    const { session } = await newSession({ extraModules: [saboteur] });
    expect(travel(session, GARDENS)).toMatchObject({ ok: false, error: { code: 'LIMIT' } });
    expect(minute(session)).toBe(360);
    expect(here(session)).toMatchObject({ location: { id: GATE }, visitCount: 1 });
  });

  it('builds a region map of known places, with links to other regions', async () => {
    const { session } = await newSession({ extraModules: [probe()], extraPacks: [worldPack] });
    const map = session.query<MapView>('world.map');
    expect(map.region.id).toBe('region.aetherion');
    const known = session.runtime.content.list('location').filter((l) => l.region === 'region.aetherion' && l.known_by_default).length;
    expect(map.nodes).toHaveLength(known); // the hidden passage is not drawn
    expect(map.nodes.find((n) => n.current)?.id).toBe(GATE);
    expect(map.links).toEqual([{ from: GATE, to: L('lowmere.cliff_stair'), region: 'region.lowmere' }]);
    expect(map.edges.every((e) => e.a < e.b)).toBe(true);
    ok(session.dispatch('probe.discover', { location: SECRET }));
    expect(session.query<MapView>('world.map').nodes).toHaveLength(known + 1);
  });
});

describe('world: persistence and upgrades', () => {
  it('keeps position and knowledge across save and load', async () => {
    const { engine } = await newEngine();
    await engine.newGame(SETUP);
    ok(await engine.dispatch('world.travel', { to: LAKESHORE }));
    await engine.save('w');
    ok(await engine.dispatch('world.travel', { to: GATE }));
    const res = await engine.load('w');
    expect(res.report.problems).toEqual([]);
    expect((await engine.query<HereView>('world.here')).location.id).toBe(LAKESHORE);
  });

  it('loads a real 0.1.0 save: migrates to the new schema and places the player', async () => {
    const bytes = new Uint8Array(readFileSync(join(__dirname, '../fixtures/saves/v0.1.0.arc')));
    const { engine, logs } = await newEngine(new MemoryStorage());
    await engine.importSave('old', bytes);
    const res = await engine.load('old');
    expect(res.report.migration.from).toBe(1);
    expect(res.report.migration.to).toBe(LATEST_SCHEMA_VERSION);
    expect(res.report.migration.applied).toContainEqual({ version: 2, name: 'world_locations' });
    expect(res.report.problems).toEqual([]);
    expect(res.report.content.changed.map((c) => c.pack_id)).toEqual(['core']);
    expect(res.snapshot.clock.minuteOfEpoch).toBe(360 + 45 + 600 + 1440);
    expect((await engine.query<HereView>('world.here')).location.id).toBe(GATE);
    expect(logs.recent(50, 'warn').some((e) => e.message.includes('save upgrade'))).toBe(true);
    ok(await engine.dispatch('world.travel', { to: CONCOURSE })); // and the upgraded world is playable
  });

  it('reports entities standing in locations whose content was removed', async () => {
    const SQL = await getSQL();
    const now = () => new Date('2026-01-01T00:00:00Z');
    const { coreModules } = await import('../../src/kernel/modules');
    const withPack = { SQL, content: loadContent([worldPack, quietStoryPack()]), logs: quietLogs(), gameVersion: GAME_VERSION, now, modules: [...coreModules({ gameVersion: GAME_VERSION, now }), probe()] };
    const s = GameSession.create(withPack, SETUP);
    ok(s.dispatch('probe.place', { entity: 'npc.ferryman', location: FAR })); // an NPC of the missing pack: dormant with it
    ok(s.dispatch('probe.place', { entity: 'cart.ferry', location: FAR })); // a live entity left in a missing place: a problem
    const payload = s.db.export();
    const { report, session } = GameSession.open({ ...withPack, content: loadContent([quietStoryPack()]) }, payload);
    expect(report.content.missing.map((m) => m.pack_id)).toEqual(['probe_world']);
    expect(report.problems).toEqual([{ module: 'world', problem: `cart.ferry is at "${FAR}", which is not loaded` }]);
    session.close();
  });
});

describe('simulation: a long random walk', () => {
  it('conserves time and visits across 400 journeys', async () => {
    const { session } = await newSession();
    const rng = Rng.fromSeed('wanderer');
    const all = session.query<MapView>('world.map').nodes.map((n) => n.id).concat(session.query<MapView>('world.map', { region: 'region.lowmere' }).nodes.map((n) => n.id));
    let expectedMinute = 360;
    let hops = 0;
    const t0 = performance.now();
    for (let i = 0; i < 400; i++) {
      const to = rng.pick(all);
      if (to === here(session).location.id) continue;
      const r = ok(travel(session, to));
      expectedMinute += r.minutes;
      hops += r.path.length;
    }
    console.info(`[perf] 400 journeys / ${hops} hops: ${(performance.now() - t0).toFixed(0)} ms (${((performance.now() - t0) / 400).toFixed(2)} ms/journey)`);
    expect(minute(session)).toBe(expectedMinute);
    const visits = session.db.get<{ n: number }>("SELECT sum(visit_count) AS n FROM location_knowledge WHERE entity_id = 'player'")!.n;
    expect(visits).toBe(hops + 1); // +1 for the arrival at the start
    expect(session.runtime.verify()).toEqual([]);
  });
});
