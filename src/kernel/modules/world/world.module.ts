/**
 * World module — sole owner of *where things are* and *what each entity knows
 * about places*.
 *
 * Commands
 *   world.travel   { to, entity? }        move along the cheapest known route; time passes hop by hop,
 *                                         under activity `activity.travel.<mode>` when defined
 *   world.place    { entity, location, at? }  put an entity somewhere instantly (modules/system only)
 *   world.move     { entity, to, at? }    step to an adjacent location without advancing the clock
 *                                         (modules only — how NPCs walk; `at` back-dates the arrival)
 *   world.discover { entity, location }   reveal a hidden location (modules/system only)
 * Queries
 *   world.location_of { entity }  world.here  world.map { region? }  world.route { to, entity? }
 *   world.occupants { location }  world.regions
 * Events
 *   world.entity_moved { entity, from, to, minutes, mode }      once per hop
 *   world.travel_completed { entity, from, to, minutes, hops }
 *   world.location_discovered { entity, location }              dedupe per entity+location
 *   world.location_first_visit { entity, location }             dedupe per entity+location
 *
 * Travel advances the authoritative clock through `clock.advance` (never by
 * writing world time itself), one hop at a time, so everything subscribed to
 * time — needs, schedules, weather — runs while the traveller is on the road,
 * and the traveller's position is correct at every intermediate minute.
 */
import { z } from 'zod';
import type { LocationDef, RegionDef, TravelMode } from '../../content/schema';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { graphFor, type Edge, type Route } from './graph';

export const PLAYER = 'player';
/** Longest single clock step travel will request; long journeys are split. */
const TRAVEL_CHUNK_MINUTES = 24 * 60;
const ENTITY_ID = /^[a-z][a-z0-9_.:-]{0,95}$/;

export interface Exit { to: string; minutes: number; baseMinutes: number; mode: TravelMode; fare: number; open: boolean; name_key: string; kind: LocationDef['kind'] }
export interface HereView {
  location: LocationDef;
  region: RegionDef;
  parent: LocationDef | null;
  sinceMinute: number;
  visitCount: number;
  exits: Exit[];
  /** Other entities present (ids only; owning modules describe them). */
  occupants: string[];
}
export interface MapNode { id: string; name_key: string; kind: LocationDef['kind']; map: { x: number; y: number }; visited: boolean; current: boolean }
export interface MapView { region: RegionDef; nodes: MapNode[]; edges: { a: string; b: string; minutes: number }[]; links: { to: string; region: string; from: string }[] }

function positionOf(db: SqlDb, entity: string): { location_id: string; since_minute: number } | undefined {
  return db.get<{ location_id: string; since_minute: number }>('SELECT location_id, since_minute FROM entity_locations WHERE entity_id = ?', [entity]);
}

function knows(ctx: QueryContext, entity: string, locationId: string): boolean {
  const def = ctx.content.get('location', locationId);
  if (!def) return false;
  if (def.known_by_default) return true;
  return !!ctx.db.get('SELECT 1 AS x FROM location_knowledge WHERE entity_id = ? AND location_id = ?', [entity, locationId]);
}

function setPosition(ctx: CommandContext, entity: string, location: string, at = ctx.worldMinute()): void {
  ctx.db.run(
    'INSERT INTO entity_locations (entity_id, location_id, since_minute) VALUES (?, ?, ?) ON CONFLICT(entity_id) DO UPDATE SET location_id = excluded.location_id, since_minute = excluded.since_minute',
    [entity, location, at],
  );
}

function recordVisit(ctx: CommandContext, entity: string, location: string, at = ctx.worldMinute()): void {
  const now = at;
  ctx.db.run(
    `INSERT INTO location_knowledge (entity_id, location_id, discovered_at, first_visit, last_visit, visit_count) VALUES (?, ?, ?, ?, ?, 1)
     ON CONFLICT(entity_id, location_id) DO UPDATE SET first_visit = coalesce(first_visit, excluded.first_visit), last_visit = excluded.last_visit, visit_count = visit_count + 1`,
    [entity, location, now, now, now],
  );
  ctx.emit({ type: 'world.location_first_visit', payload: { entity, location }, entityIds: [entity, location], dedupeKey: `first_visit:${entity}:${location}` });
}

/**
 * Actual minutes for a leg: the base walking time, slowed by weather when the
 * weather module is installed. Route *choice* uses base times so it stays
 * stable; the cost the traveller pays uses these.
 */
function legMinutes(ctx: QueryContext, from: string, to: string, base: number, entity?: string, mode: TravelMode = 'walk'): number {
  if (mode !== 'walk') return base; // trains, buses and boats keep their timetable whatever the weather or the pack
  let m = ctx.hasQuery('weather.leg_multiplier') ? ctx.query<number>('weather.leg_multiplier', { from, to }) : 1;
  if (entity) {
    // A heavy pack or a debilitating condition slows the traveller on every leg.
    if (ctx.hasQuery('inventory.travel_multiplier')) m *= ctx.query<number>('inventory.travel_multiplier', { entity });
    if (ctx.hasQuery('conditions.effects')) m *= ctx.query<{ travel_multiplier: number }>('conditions.effects', { entity }).travel_multiplier;
  }
  return Math.ceil(base * m);
}

type PlannedRoute = { hops: (Route['hops'][number] & { base: number })[]; minutes: number; baseMinutes: number };

function withWeather(ctx: QueryContext, from: string, route: Route, entity?: string): PlannedRoute {
  let at = from;
  const hops = route.hops.map((h) => { const m = legMinutes(ctx, at, h.to, h.minutes, entity, h.mode); at = h.to; return { ...h, minutes: m, base: h.minutes }; });
  return { hops, minutes: hops.reduce((n, h) => n + h.minutes, 0), baseMinutes: route.minutes };
}

const fareOf = (r: Route) => r.hops.reduce((n, h) => n + h.fare, 0);

/** Whether a transit leg runs at the current hour (legs without a timetable always do). */
function serviceOpen(ctx: QueryContext, e: Edge): boolean {
  if (!e.service) return true;
  const now = ctx.query<{ hour: number; minute: number }>('clock.now');
  const h = now.hour + now.minute / 60;
  const [a, b] = e.service;
  return a <= b ? h >= a && h < b : h >= a || h < b;
}

function planRoute(ctx: QueryContext, entity: string, to: string): { from: string; route: PlannedRoute } | string {
  const pos = positionOf(ctx.db, entity);
  if (!pos) return `"${entity}" is not anywhere`;
  if (!ctx.content.get('location', to)) return `Unknown location "${to}"`;
  if (pos.location_id === to) return 'Already there';
  if (!knows(ctx, entity, to)) return 'That place is not known';
  const graph = graphFor(ctx.content);
  const passable = (id: string) => knows(ctx, entity, id);
  let route = graph.route(pos.location_id, to, passable, (e) => serviceOpen(ctx, e));
  // The player pays fares: if the fastest way costs more than they have, walk instead.
  if (route && entity === PLAYER && fareOf(route) > 0 && ctx.hasQuery('inventory.money') && ctx.query<number>('inventory.money', { entity }) < fareOf(route)) {
    route = graph.route(pos.location_id, to, passable, (e) => serviceOpen(ctx, e) && e.fare === 0);
  }
  return route ? { from: pos.location_id, route: withWeather(ctx, pos.location_id, route, entity) } : 'No known route leads there';
}

export const worldModule: GameModule = {
  id: 'world',
  dependsOn: ['clock'],
  ownsTables: ['entity_locations', 'location_knowledge'],

  install(api) {
    const loc = (id: string) => {
      const d = api.content.get('location', id);
      if (!d) throw new GameError('CONTENT', `Location "${id}" is not loaded`);
      return d;
    };
    const region = (id: string) => {
      const d = api.content.get('region', id);
      if (!d) throw new GameError('CONTENT', `Region "${id}" is not loaded`);
      return d;
    };

    api.query('world.location_of', (ctx, args: { entity: string }) => {
      const p = positionOf(ctx.db, args.entity);
      return p ? { locationId: p.location_id, sinceMinute: p.since_minute } : null;
    });

    api.query('world.occupants', (ctx, args: { location: string }) =>
      ctx.db.all<{ entity_id: string }>('SELECT entity_id FROM entity_locations WHERE location_id = ? ORDER BY entity_id', [args.location]).map((r) => r.entity_id));

    api.query('world.here', (ctx, args?: { entity?: string }): HereView => {
      const entity = args?.entity ?? PLAYER;
      const p = positionOf(ctx.db, entity);
      if (!p) throw new GameError('NOT_FOUND', `"${entity}" is not anywhere`);
      const here = loc(p.location_id);
      const visits = ctx.db.get<{ visit_count: number }>('SELECT visit_count FROM location_knowledge WHERE entity_id = ? AND location_id = ?', [entity, here.id]);
      const exits = graphFor(api.content).edges(here.id)
        .filter((e) => knows(ctx, entity, e.to))
        .map((e) => { const d = loc(e.to); return { to: e.to, minutes: legMinutes(ctx, here.id, e.to, e.minutes, entity, e.mode), baseMinutes: e.minutes, mode: e.mode, fare: e.fare, open: serviceOpen(ctx, e), name_key: d.name_key, kind: d.kind }; });
      const occupants = ctx.db.all<{ entity_id: string }>('SELECT entity_id FROM entity_locations WHERE location_id = ? AND entity_id <> ? ORDER BY entity_id', [here.id, entity]).map((r) => r.entity_id);
      return { location: here, region: region(here.region), parent: here.parent ? loc(here.parent) : null, sinceMinute: p.since_minute, visitCount: visits?.visit_count ?? 0, exits, occupants };
    });

    api.query('world.map', (ctx, args?: { region?: string; entity?: string }): MapView => {
      const entity = args?.entity ?? PLAYER;
      const p = positionOf(ctx.db, entity);
      const regionId = args?.region ?? (p ? loc(p.location_id).region : undefined);
      if (!regionId) throw new GameError('NOT_FOUND', 'No region given and the entity is nowhere');
      const visited = new Set(ctx.db.all<{ location_id: string }>('SELECT location_id FROM location_knowledge WHERE entity_id = ? AND visit_count > 0', [entity]).map((r) => r.location_id));
      const inRegion = api.content.list('location').filter((l) => l.region === regionId && knows(ctx, entity, l.id));
      const ids = new Set(inRegion.map((l) => l.id));
      const g = graphFor(api.content);
      const edges: MapView['edges'] = [];
      const links: MapView['links'] = [];
      for (const l of inRegion) {
        for (const e of g.edges(l.id)) {
          if (ids.has(e.to)) { if (l.id < e.to) edges.push({ a: l.id, b: e.to, minutes: e.minutes }); }
          else if (knows(ctx, entity, e.to)) links.push({ from: l.id, to: e.to, region: loc(e.to).region });
        }
      }
      return {
        region: region(regionId),
        nodes: inRegion.map((l) => ({ id: l.id, name_key: l.name_key, kind: l.kind, map: l.map, visited: visited.has(l.id), current: p?.location_id === l.id })),
        edges,
        links,
      };
    });

    api.query('world.route', (ctx, args: { to: string; entity?: string }) => {
      const plan = planRoute(ctx, args.entity ?? PLAYER, args.to);
      return typeof plan === 'string' ? { ok: false as const, reason: plan } : { ok: true as const, from: plan.from, ...plan.route };
    });

    api.query('world.regions', () => api.content.list('region'));
    /**
     * Base walking minutes between two places over the public map (hidden places excluded, no weather).
     * Static for a content set, so memoised: for decisions made often (NPC free will), not for journeys.
     */
    const baseCache = new Map<string, number>();
    api.query('world.base_minutes', (_ctx, args: { from: string; to: string }) => {
      if (args.from === args.to) return 0;
      const key = `${args.from}>${args.to}`;
      let m = baseCache.get(key);
      if (m === undefined) {
        const r = graphFor(api.content).route(args.from, args.to, (id) => !!api.content.get('location', id)?.known_by_default);
        m = r ? r.minutes : Infinity;
        baseCache.set(key, m);
      }
      return m;
    });
    /** How many times `entity` has arrived at `location` (0 if never). */
    api.query('world.visits', (ctx, args: { location: string; entity?: string }) =>
      ctx.db.get<{ visit_count: number }>('SELECT visit_count FROM location_knowledge WHERE entity_id = ? AND location_id = ?', [args.entity ?? PLAYER, args.location])?.visit_count ?? 0);

    api.command({
      type: 'world.travel',
      owner: 'world',
      schema: z.strictObject({ to: z.string(), entity: z.string().regex(ENTITY_ID).default(PLAYER) }),
      validate(ctx, p) {
        if (ctx.source === 'player' && p.entity !== PLAYER) return 'The player can only move themself';
        const plan = planRoute(ctx, p.entity, p.to);
        return typeof plan === 'string' ? plan : null;
      },
      execute(ctx, p) {
        const plan = planRoute(ctx, p.entity, p.to);
        if (typeof plan === 'string') throw new GameError('VALIDATION', plan);
        // Convention: travel in mode M runs activity `activity.travel.M` if content defines it,
        // so needs (and later NPC awareness) see the traveller as walking.
        const modes = new Set(plan.route.hops.map((h) => h.mode));
        const activity = modes.size === 1 ? `activity.travel.${[...modes][0]}` : null;
        const useActivity = !!activity && ctx.hasCommand('activities.set') && !!ctx.content.get('activity', activity);
        const previous = useActivity ? ctx.dispatch<{ previous: string | null }>('activities.set', { entity: p.entity, activity }).previous : null;
        let at = plan.from;
        let total = 0;
        let interrupted = false;
        for (const hop of plan.route.hops) {
          // Weather can change on the way: each leg's cost is fixed when it is walked.
          const minutes = legMinutes(ctx, at, hop.to, hop.base, p.entity, hop.mode);
          total += minutes;
          if (hop.fare > 0 && p.entity === PLAYER && ctx.hasCommand('inventory.adjust_money')) ctx.dispatch('inventory.adjust_money', { entity: p.entity, delta: -hop.fare, reason: 'fare' });
          for (let left = minutes; left > 0; left -= TRAVEL_CHUNK_MINUTES) {
            ctx.dispatch('clock.advance', { minutes: Math.min(left, TRAVEL_CHUNK_MINUTES), reason: 'travel' });
          }
          setPosition(ctx, p.entity, hop.to);
          ctx.emit({ type: 'world.entity_moved', payload: { entity: p.entity, from: at, to: hop.to, minutes, mode: hop.mode }, entityIds: [p.entity, at, hop.to] });
          recordVisit(ctx, p.entity, hop.to);
          // Arrival is a consistent state: let everything react to it before the next leg.
          ctx.settle();
          at = hop.to;
          // Something happened here (an ambush): the journey stops at this stop.
          if ((ctx.hasQuery('combat.active') && ctx.query('combat.active')) || (ctx.hasQuery('story.active') && ctx.query('story.active'))) { interrupted = true; break; }
        }
        if (useActivity) {
          if (previous) ctx.dispatch('activities.set', { entity: p.entity, activity: previous });
          else ctx.dispatch('activities.clear', { entity: p.entity });
        }
        ctx.emit({ type: 'world.travel_completed', payload: { entity: p.entity, from: plan.from, to: at, minutes: total, hops: plan.route.hops.length, interrupted }, entityIds: [p.entity, plan.from, at] });
        const walked = plan.route.hops.slice(0, plan.route.hops.findIndex((h) => h.to === at) + 1);
        return { from: plan.from, to: at, minutes: total, baseMinutes: plan.route.baseMinutes, path: walked.map((h) => h.to), ...(interrupted ? { interrupted: true, intended: p.to } : {}) };
      },
    });

    const atSchema = z.number().int().min(0).optional();
    const validAt = (ctx: QueryContext, at: number | undefined) => (at !== undefined && at > ctx.worldMinute() ? 'Cannot arrive in the future' : null);

    api.command({
      type: 'world.move',
      owner: 'world',
      unlogged: true, // NPC footsteps; each still emits world.entity_moved
      schema: z.strictObject({ entity: z.string().regex(ENTITY_ID), to: z.string(), at: atSchema }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Use world.travel';
        const pos = positionOf(ctx.db, p.entity);
        if (!pos) return `"${p.entity}" is not anywhere`;
        if (!graphFor(ctx.content).edges(pos.location_id).some((e) => e.to === p.to)) return `"${p.to}" is not adjacent to "${pos.location_id}"`;
        return validAt(ctx, p.at);
      },
      execute(ctx, p) {
        const from = positionOf(ctx.db, p.entity)!.location_id;
        const edge = graphFor(ctx.content).edges(from).find((e) => e.to === p.to)!;
        setPosition(ctx, p.entity, p.to, p.at);
        ctx.emit({ type: 'world.entity_moved', payload: { entity: p.entity, from, to: p.to, minutes: edge.minutes, mode: edge.mode }, entityIds: [p.entity, from, p.to] });
        recordVisit(ctx, p.entity, p.to, p.at);
        return { from, to: p.to };
      },
    });

    api.command({
      type: 'world.place',
      owner: 'world',
      schema: z.strictObject({ entity: z.string().regex(ENTITY_ID), location: z.string(), at: atSchema }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Placement is not a player action';
        if (!ctx.content.get('location', p.location)) return `Unknown location "${p.location}"`;
        return validAt(ctx, p.at);
      },
      execute(ctx, p) {
        const from = positionOf(ctx.db, p.entity)?.location_id ?? null;
        setPosition(ctx, p.entity, p.location, p.at);
        ctx.emit({ type: 'world.entity_moved', payload: { entity: p.entity, from, to: p.location, minutes: 0, mode: 'placed' }, entityIds: [p.entity, p.location] });
        return { from, to: p.location };
      },
    });

    api.command({
      type: 'world.discover',
      owner: 'world',
      schema: z.strictObject({ entity: z.string().regex(ENTITY_ID).default(PLAYER), location: z.string() }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Discovery happens through play, not by request';
        return ctx.content.get('location', p.location) ? null : `Unknown location "${p.location}"`;
      },
      execute(ctx, p) {
        ctx.db.run('INSERT INTO location_knowledge (entity_id, location_id, discovered_at) VALUES (?, ?, ?) ON CONFLICT(entity_id, location_id) DO NOTHING', [p.entity, p.location, ctx.worldMinute()]);
        const fresh = ctx.db.changes() > 0;
        if (fresh) ctx.emit({ type: 'world.location_discovered', payload: { entity: p.entity, location: p.location }, entityIds: [p.entity, p.location], dedupeKey: `discovered:${p.entity}:${p.location}` });
        return { discovered: fresh };
      },
    });
  },

  initialize(ctx, setup) {
    const preset = ctx.content.get('world_preset', setup.presetId);
    if (!preset) throw new GameError('CONTENT', `World preset "${setup.presetId}" is not loaded`);
    setPosition(ctx, PLAYER, preset.start_location);
    recordVisit(ctx, PLAYER, preset.start_location);
  },

  /** Saves from before schema 2 have no positions: place the player at the preset's start. */
  onLoad(ctx) {
    const at = positionOf(ctx.db, PLAYER);
    // A place whose pack is no longer loaded (a mod switched off): the player walks back into the world at its
    // start. Everything else of the missing pack stays dormant in the save (ADR-0015).
    if (at && !ctx.content.get('location', at.location_id)) {
      const preset = ctx.content.get('world_preset', ctx.query<{ presetId: string }>('session.info').presetId);
      if (preset) {
        ctx.log.warn('player was at a place that is not loaded; moved to the world start', { from: at.location_id, to: preset.start_location });
        setPosition(ctx, PLAYER, preset.start_location);
        recordVisit(ctx, PLAYER, preset.start_location);
      }
      return;
    }
    if (at) return;
    const presetId = ctx.query<{ presetId: string }>('session.info').presetId;
    const preset = ctx.content.get('world_preset', presetId);
    if (!preset) throw new GameError('CONTENT', `Cannot place the player: preset "${presetId}" is not loaded`);
    ctx.log.warn('player had no position; placed at preset start (save upgrade)', { location: preset.start_location });
    setPosition(ctx, PLAYER, preset.start_location);
    recordVisit(ctx, PLAYER, preset.start_location);
  },

  verify(ctx) {
    const problems: string[] = [];
    if (!positionOf(ctx.db, PLAYER)) problems.push('the player has no location');
    for (const r of ctx.db.all<{ entity_id: string; location_id: string }>('SELECT entity_id, location_id FROM entity_locations')) {
      // Someone whose own definition is not loaded is dormant with their pack; only live entities in missing places are wrong.
      const dormant = r.entity_id.startsWith('npc.') && !ctx.content.get('npc', r.entity_id);
      if (!dormant && !ctx.content.get('location', r.location_id)) problems.push(`${r.entity_id} is at "${r.location_id}", which is not loaded`);
    }
    return problems;
  },
};
