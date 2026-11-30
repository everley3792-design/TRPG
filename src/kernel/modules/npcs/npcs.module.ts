/**
 * NPCs module — sole owner of NPC simulation state (`npc_state`).
 *
 * Everything an NPC *is* lives elsewhere and is changed through its owner's
 * commands: position (world.place / world.move), current activity
 * (activities.set), needs (needs.track / needs.integrate).
 *
 * Simulation levels (GDD Part 3.4), recomputed whenever the player moves and
 * at the end of every tick:
 *   1 nearby     — at the player's location
 *   2 important  — `importance: important`, wherever they are
 *   3 ordinary   — in the player's region
 *   4 distant    — everyone else
 *
 *   Level 1–2: follow the schedule precisely. At each block start the NPC plans
 *              a route (weather-adjusted) and walks it stop by stop, arriving
 *              at the computed minutes; needs are integrated every tick over
 *              exactly what was lived (walking included) and where (weather).
 *   Level 3:   at each tick, appears at the current block's place (no transit);
 *              needs integrated over the schedule's routine at least daily.
 *   Level 4:   as level 3, but positions refresh only once per day — and
 *              immediately when the player enters their region.
 *
 * Free will (utility.ts): at each block start the NPC decides what to do with
 * it — keep an obligation, eat when hungry, seek out friends when lonely,
 * follow an interest. The plan (where, doing what, why) is stored with the
 * NPC and replaces the schedule's suggestion for that block.
 *
 * Pipeline: `time.advanced` order 30 (after needs 10 and weather 20).
 *
 * Queries  npcs.at { location }   npcs.state { npc }   npcs.levels
 * Events   npcs.level_changed { npc, from, to }
 */
import type { CalendarDef, NpcDef, ScheduleDef } from '../../content/schema';
import { metrics } from '../../core/calendar';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { blockAt, routineSegments, type ResolvedBlock } from './schedule';
import { choosePlan, type Intents, type NeedSnapshot, type Place, type Plan } from './utility';

const PLAYER = 'player';
type Level = 1 | 2 | 3 | 4;
interface Leg { to: string; at: number }
type StateRow = { npc_id: string; level: Level; block_key: string; itinerary: string | null; updated_at: number; plan_location: string | null; plan_activity: string | null; plan_started_at: number | null; plan_reason: string | null };

/** The activities free will chooses between (core intents; a pack may restyle them, not rename them). */
const INTENTS: Intents = { meal: 'activity.npc.meal', sleep: 'activity.sleep', rest: 'activity.rest', socialize: 'activity.npc.socialize', leisure: 'activity.npc.leisure' };
const GATHERING_TAGS = ['gathering', 'tavern', 'social'];
const FRIENDLY = new Set(['friend', 'close_friend']);

export interface NpcPresence {
  id: string;
  epithet_key: string;
  description_key: string;
  activity: { id: string; doing_key: string } | null;
  level: Level;
  /** Set once the player has been introduced (knowledge module). */
  name_key: string | null;
  /** How they seem to regard the player (social module), once met. */
  attitude: string | null;
}

const cal = (ctx: QueryContext) => ctx.query<CalendarDef>('clock.calendar');
const where = (ctx: QueryContext, entity: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity })?.locationId ?? null;
const regionOf = (ctx: QueryContext, loc: string | null) => (loc ? ctx.content.get('location', loc)?.region ?? null : null);
const stateOf = (ctx: QueryContext, id: string) => ctx.db.get<StateRow>('SELECT * FROM npc_state WHERE npc_id = ?', [id]);

/** Where an NPC lives now: their own home, or the player's if they moved in together (housing). */
function withHome(ctx: QueryContext, npc: NpcDef): NpcDef {
  const home = ctx.hasQuery('housing.home_of') ? ctx.query<string | null>('housing.home_of', { npc: npc.id }) : null;
  return home ? { ...npc, home } : npc;
}

function defs(ctx: QueryContext): { npc: NpcDef; schedule: ScheduleDef }[] {
  // One look at the household for the whole cast (not one query per NPC: this runs several times an hour).
  const homes = new Map(ctx.hasQuery('housing.household') ? ctx.query<{ npc_id: string }[]>('housing.household').map((h) => [h.npc_id, true]) : []);
  return ctx.content.list('npc')
    .map((npc) => ({ npc: homes.has(npc.id) ? withHome(ctx, npc) : npc, schedule: ctx.content.get('schedule', npc.schedule)! }))
    .filter((x) => x.schedule)
    .sort((a, b) => a.npc.id.localeCompare(b.npc.id));
}

function classify(ctx: QueryContext, npc: NpcDef, playerLoc: string | null, playerRegion: string | null, loc = where(ctx, npc.id)): Level {
  if (loc && loc === playerLoc) return 1;
  if (npc.importance === 'important') return 2;
  if (regionOf(ctx, loc) === playerRegion) return 3;
  return 4;
}

function setActivity(ctx: CommandContext, id: string, activity: string): void {
  const cur = ctx.query<{ activityId: string } | null>('activities.current', { entity: id });
  if (cur?.activityId !== activity) ctx.dispatch('activities.set', { entity: id, activity });
}

function writeState(ctx: CommandContext, id: string, level: Level, blockKey: string, itinerary: Leg[] | null, plan: Plan): void {
  ctx.db.run(
    `INSERT INTO npc_state (npc_id, level, block_key, itinerary, updated_at, plan_location, plan_activity, plan_started_at, plan_reason) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(npc_id) DO UPDATE SET level = excluded.level, block_key = excluded.block_key, itinerary = excluded.itinerary, updated_at = excluded.updated_at,
       plan_location = excluded.plan_location, plan_activity = excluded.plan_activity, plan_started_at = excluded.plan_started_at, plan_reason = excluded.plan_reason`,
    [id, level, blockKey, itinerary && itinerary.length ? JSON.stringify(itinerary) : null, ctx.worldMinute(), plan.location, plan.activity, ctx.worldMinute(), plan.reason],
  );
}

/** Walking time from where the NPC stands (Infinity if unreachable). Base times: a decision, not a journey. */
function minutesTo(ctx: QueryContext, id: string, to: string): number {
  const from = where(ctx, id);
  if (!from) return Infinity;
  return ctx.query<number>('world.base_minutes', { from, to });
}

/** How unpleasant it is to spend time at `location` now: rain, wind and cold, in utility points. */
function discomfort(ctx: QueryContext, id: string, location: string): number {
  if (!ctx.hasQuery('weather.exposure_at')) return 0;
  const rates = ctx.query<Record<string, number>>('weather.exposure_at', { location, entity: id });
  const harm = Object.values(rates).reduce((n, r) => n + Math.max(0, -r), 0);
  return Math.round(Math.min(2, harm / 6) * 100) / 100;
}

function places(ctx: QueryContext, id: string, region: string | null, pred: (tags: string[]) => boolean): Place[] {
  return ctx.content.list('location')
    .filter((l) => l.region === region && pred(l.tags))
    .map((l) => ({ location: l.id, minutes: minutesTo(ctx, id, l.id), penalty: discomfort(ctx, id, l.id) }))
    .filter((p) => Number.isFinite(p.minutes));
}

/** Free will: decide what to do with block `b` (utility.ts). */
function decide(ctx: CommandContext, npc: NpcDef, b: ResolvedBlock): Plan {
  const role = ctx.content.get('activity', b.activity)?.npc_role ?? 'routine';
  const needs: NeedSnapshot = {};
  for (const n of ctx.query<{ id: string; value: number; state: 'ok' | 'low' | 'critical'; enabled: boolean }[]>('needs.values', { entity: npc.id })) if (n.enabled) needs[n.id] = { value: n.value, state: n.state };
  const critical = Object.values(needs).some((n) => n.state === 'critical');
  const hungry = needs['need.hunger']?.state !== 'ok' && !!needs['need.hunger'];
  // Most blocks need no deliberation: cheap exit before any route-finding.
  if (role !== 'free' && !critical) return { location: b.location, activity: b.activity, reason: 'schedule' };
  const region = regionOf(ctx, b.location);
  const home = { location: npc.home, minutes: minutesTo(ctx, npc.id, npc.home) };
  const friends: Place[] = [];
  if (ctx.hasQuery('relationships.of')) {
    for (const r of ctx.query<{ to: string; stage: string }[]>('relationships.of', { entity: npc.id })) {
      if (!FRIENDLY.has(r.stage) || !ctx.content.get('npc', r.to)) continue;
      const loc = where(ctx, r.to);
      const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: r.to })?.activityId;
      if (!loc || act === INTENTS.sleep || regionOf(ctx, loc) !== region || ctx.content.get('location', loc)?.tags.includes('housing')) continue;
      const m = minutesTo(ctx, npc.id, loc);
      if (Number.isFinite(m)) friends.push({ location: loc, minutes: m, penalty: discomfort(ctx, npc.id, loc) });
    }
  }
  const interestTags = new Set(npc.interests.flatMap((t) => ctx.content.get('topic', t)?.place_tags ?? []));
  const rng = ctx.rng('npc');
  const plan = choosePlan({
    suggested: { location: b.location, activity: b.activity, penalty: role === 'free' ? discomfort(ctx, npc.id, b.location) : 0 },
    role, personality: npc.personality, needs, home,
    food: hungry || critical ? places(ctx, npc.id, region, (t) => t.includes('food')) : [],
    friends,
    gatherings: role === 'free' ? places(ctx, npc.id, region, (t) => t.some((x) => GATHERING_TAGS.includes(x))) : [],
    interests: role === 'free' && interestTags.size ? places(ctx, npc.id, region, (t) => t.some((x) => interestTags.has(x))) : [],
    intents: INTENTS,
    noise: () => rng.float(),
  });
  // A pack without one of the intents keeps the schedule.
  return ctx.content.get('activity', plan.activity) ? plan : { location: b.location, activity: b.activity, reason: 'schedule' };
}

/** The plan for block `b`: the stored one if it was made for this block, else a fresh decision. */
function planFor(ctx: CommandContext, npc: NpcDef, b: ResolvedBlock): Plan {
  const row = stateOf(ctx, npc.id);
  if (row && row.block_key === b.key && row.plan_location && row.plan_activity) return { location: row.plan_location, activity: row.plan_activity, reason: (row.plan_reason ?? 'schedule') as Plan['reason'] };
  return decide(ctx, npc, b);
}

/** Put the NPC where its current plan says, doing it — no transit (levels 3–4, promotions). */
function snap(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, level: Level, at: number): void {
  const b = blockAt(cal(ctx), schedule, npc, at);
  const plan = planFor(ctx, npc, b);
  if (where(ctx, npc.id) !== plan.location) ctx.dispatch('world.place', { entity: npc.id, location: plan.location });
  setActivity(ctx, npc.id, plan.activity);
  writeState(ctx, npc.id, level, b.key, null, plan);
}

/** Begin block `b` at minute `at`: decide what to do with it, and plan the walk (if any) from where the NPC stands. */
function startBlock(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, level: Level, at: number): Leg[] {
  const b = blockAt(cal(ctx), schedule, npc, at);
  const plan = planFor(ctx, npc, b);
  const here = where(ctx, npc.id);
  if (here === plan.location) {
    setActivity(ctx, npc.id, plan.activity);
    writeState(ctx, npc.id, level, b.key, null, plan);
    return [];
  }
  const route = ctx.query<{ ok: true; hops: { to: string; minutes: number }[] } | { ok: false; reason: string }>('world.route', { entity: npc.id, to: plan.location });
  if (!route.ok) {
    ctx.log.warn('NPC cannot reach planned place; placing directly', { npc: npc.id, to: plan.location, reason: route.reason });
    ctx.dispatch('world.place', { entity: npc.id, location: plan.location, at });
    setActivity(ctx, npc.id, plan.activity);
    writeState(ctx, npc.id, level, b.key, null, plan);
    return [];
  }
  let t = at;
  const legs = route.hops.map((h) => ({ to: h.to, at: (t += h.minutes) }));
  if (ctx.content.get('activity', 'activity.travel.walk')) setActivity(ctx, npc.id, 'activity.travel.walk');
  writeState(ctx, npc.id, level, b.key, legs, plan);
  return legs;
}

/**
 * Levels 1–2: replay (from, to] precisely — block starts and arrivals, in time
 * order — and integrate needs over exactly what was lived, where it was lived.
 */
function advanceDetailed(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, level: Level, from: number, to: number): void {
  const c = cal(ctx);
  const row = stateOf(ctx, npc.id)!;
  let legs: Leg[] = row.itinerary ? (JSON.parse(row.itinerary) as Leg[]) : [];
  let block = blockAt(c, schedule, npc, from);
  if (row.block_key !== block.key) legs = startBlock(ctx, npc, schedule, level, from); // promoted mid-block, or stale
  const segments: { activity: string | null; minutes: number; location?: string }[] = [];
  let segStart = from;
  const close = (t: number) => {
    if (t <= segStart) return;
    const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: npc.id })?.activityId ?? null;
    const location = where(ctx, npc.id) ?? undefined;
    segments.push({ activity: act, minutes: t - segStart, ...(location ? { location } : {}) });
    segStart = t;
  };
  for (let guard = 0; guard < 10000; guard++) {
    const nextArrival = legs[0]?.at ?? Infinity;
    const t = Math.min(nextArrival, block.end);
    if (t > to) break;
    close(t);
    if (nextArrival <= block.end) {
      const leg = legs.shift()!;
      ctx.dispatch('world.move', { entity: npc.id, to: leg.to, at: leg.at });
      const st = stateOf(ctx, npc.id)!;
      if (!legs.length) setActivity(ctx, npc.id, st.plan_activity ?? block.activity);
      ctx.db.run('UPDATE npc_state SET itinerary = ?, updated_at = ? WHERE npc_id = ?', [legs.length ? JSON.stringify(legs) : null, ctx.worldMinute(), npc.id]);
    } else {
      block = blockAt(c, schedule, npc, block.end);
      legs = startBlock(ctx, npc, schedule, level, block.start);
    }
  }
  close(to);
  if (segments.length) ctx.dispatch('needs.integrate', { entity: npc.id, segments, multipliers: multipliersOf(npc) });
}

/** Who someone is changes how fast some needs run down: a sociable person gets lonely sooner. */
function multipliersOf(npc: NpcDef): Record<string, number> {
  return { 'need.social': Math.max(0.4, 1 + 0.2 * npc.personality.sociability) };
}

/** A companion lived the time at the player's side, doing what companions do; block state is forgotten so dismissal replans. */
function companionTick(ctx: CommandContext, npc: NpcDef, from: number, to: number): void {
  const last = lastNeedUpdate(ctx, npc.id);
  const start = last ?? from;
  if (to > start) {
    const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: npc.id })?.activityId ?? null;
    const location = where(ctx, npc.id) ?? undefined;
    ctx.dispatch('needs.integrate', { entity: npc.id, segments: [{ activity: act, minutes: to - start, ...(location ? { location } : {}) }], multipliers: multipliersOf(npc) });
  }
  ctx.db.run("UPDATE npc_state SET block_key = 'party', itinerary = NULL, updated_at = ? WHERE npc_id = ?", [ctx.worldMinute(), npc.id]);
}

/** Levels 3–4 (and promotions): integrate needs over the routine the schedule implies. */
function integrateRoutine(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, until: number): void {
  const last = lastNeedUpdate(ctx, npc.id);
  if (last === null || last >= until) return;
  // While the block the NPC planned for lasts, it did what it chose, not what the schedule suggested.
  const row = stateOf(ctx, npc.id);
  let override: { from: number; to: number; activity: string } | undefined;
  if (row?.plan_activity && row.plan_started_at !== null) {
    const b = blockAt(cal(ctx), schedule, npc, row.plan_started_at);
    if (b.key === row.block_key && b.activity !== row.plan_activity) override = { from: row.plan_started_at, to: b.end, activity: row.plan_activity };
  }
  ctx.dispatch('needs.integrate', { entity: npc.id, segments: routineSegments(cal(ctx), schedule, npc, last, until, override), multipliers: multipliersOf(npc) });
}

export const npcsModule: GameModule = {
  id: 'npcs',
  dependsOn: ['world', 'activities', 'needs', 'weather'],
  ownsTables: ['npc_state'],

  install(api) {
    api.query('npcs.at', (ctx, args: { location: string }): NpcPresence[] => {
      const ids = ctx.query<string[]>('world.occupants', { location: args.location });
      const out: NpcPresence[] = [];
      for (const id of ids) {
        const npc = api.content.get('npc', id);
        if (!npc) continue;
        const cur = ctx.query<{ activityId: string } | null>('activities.current', { entity: id });
        const act = cur ? api.content.get('activity', cur.activityId) : undefined;
        const known = ctx.hasQuery('knowledge.has') && ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `npc.name:${id}` });
        const person = known && ctx.hasQuery('social.person') ? ctx.query<{ attitude: string } | null>('social.person', { npc: id }) : null;
        out.push({ id, epithet_key: npc.epithet_key, description_key: npc.description_key, activity: act ? { id: act.id, doing_key: act.doing_key ?? act.name_key } : null, level: stateOf(ctx, id)?.level ?? 4, name_key: known ? npc.name_key : null, attitude: person?.attitude ?? null });
      }
      return out;
    });

    api.query('npcs.state', (ctx, args: { npc: string }) => {
      const row = stateOf(ctx, args.npc);
      if (!row) return null;
      return {
        level: row.level, blockKey: row.block_key, itinerary: row.itinerary ? (JSON.parse(row.itinerary) as Leg[]) : [], location: where(ctx, args.npc), activity: ctx.query('activities.current', { entity: args.npc }),
        plan: row.plan_location && row.plan_activity ? { location: row.plan_location, activity: row.plan_activity, reason: row.plan_reason ?? 'schedule', since: row.plan_started_at } : null,
      };
    });

    api.query('npcs.levels', (ctx) => {
      const out: Record<string, number> = { '1': 0, '2': 0, '3': 0, '4': 0 };
      for (const r of ctx.db.all<{ level: number; n: number }>('SELECT level, count(*) AS n FROM npc_state GROUP BY level')) out[String(r.level)] = r.n;
      return out;
    });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const c = cal(ctx);
      const { minutesPerDay } = metrics(c);
      const newDay = Math.floor(from / minutesPerDay) !== Math.floor(to / minutesPerDay);
      const party = ctx.hasQuery('party.members') ? ctx.query<string[]>('party.members') : [];
      for (const { npc, schedule } of defs(ctx)) {
        const row = stateOf(ctx, npc.id);
        if (!row) continue;
        if (party.includes(npc.id)) { companionTick(ctx, npc, from, to); continue; }
        if (row.level <= 2) advanceDetailed(ctx, npc, schedule, row.level, from, to);
        // Abstract levels only change when their schedule block does (level 4: at most daily).
        // Level 3 is brought up to date first, so its decision sees how it actually feels
        else if ((row.level === 3 || newDay) && blockAt(c, schedule, npc, to).key !== row.block_key) {
          // (Only for free time: obligations and routines are kept whatever the needs, short of critical — and those are caught by the daily integration.)
          if (row.level === 3 && ctx.content.get('activity', blockAt(c, schedule, npc, to).activity)?.npc_role === 'free') integrateRoutine(ctx, npc, schedule, to);
          snap(ctx, npc, schedule, row.level, to);
        }
      }
      reclassifyAll(ctx);
    }, { order: 30 });

    // When the player arrives somewhere, the people there (and in that region) must be accurate *now*.
    api.on('world.entity_moved', (ctx, ev) => {
      if ((ev.payload as { entity: string }).entity === PLAYER) reclassifyAll(ctx);
    }, { order: 30 });
  },

  initialize(ctx) { seedMissing(ctx); },
  onLoad(ctx) { seedMissing(ctx); },

  verify(ctx) {
    const problems: string[] = [];
    for (const { npc } of defs(ctx)) {
      const row = stateOf(ctx, npc.id);
      if (!row) { problems.push(`${npc.id} has no simulation state`); continue; }
      if (!where(ctx, npc.id)) problems.push(`${npc.id} is not anywhere`);
      const mode = ctx.query<string | null>('needs.mode', { entity: npc.id });
      if (mode !== 'abstract') problems.push(`${npc.id}: needs must be integrated by this module, but are ${mode ?? 'untracked'}`);
      const last = lastNeedUpdate(ctx, npc.id);
      if (row.level <= 2 && last !== null && last !== ctx.worldMinute()) problems.push(`${npc.id} is level ${row.level} but its needs were last integrated at ${last}`);
    }
    return problems;
  },
};

/** Create state for NPCs that do not have it yet (new world, new content, older save). */
function seedMissing(ctx: CommandContext): void {
  const now = ctx.worldMinute();
  for (const { npc, schedule } of defs(ctx)) {
    if (stateOf(ctx, npc.id)) continue;
    ctx.dispatch('needs.track', { entity: npc.id, mode: 'abstract' });
    snap(ctx, npc, schedule, 4, now);
  }
  reclassifyAll(ctx);
}

/**
 * Recompute every NPC's level. Distant NPCs entering the player's region and
 * NPCs promoted to precise simulation are first brought up to date (needs
 * integrated over their routine, position snapped to their current block);
 * abstract NPCs are integrated whenever a day has turned.
 */
function reclassifyAll(ctx: CommandContext): void {
  const playerLoc = where(ctx, PLAYER);
  const playerRegion = regionOf(ctx, playerLoc);
  const c = cal(ctx);
  const { minutesPerDay } = metrics(c);
  const now = ctx.worldMinute();
  const party = new Set(ctx.hasQuery('party.members') ? ctx.query<string[]>('party.members') : []);
  for (const { npc, schedule } of defs(ctx)) {
    const row = stateOf(ctx, npc.id);
    if (!row) continue;
    let level = classify(ctx, npc, playerLoc, playerRegion);
    if (party.has(npc.id)) {
      if (row.level !== level) ctx.db.run('UPDATE npc_state SET level = ?, updated_at = ? WHERE npc_id = ?', [level, now, npc.id]);
      continue;
    }
    const refresh =
      (row.level === 4 && (level < 4 || regionOf(ctx, blockAt(c, schedule, npc, now).location) === playerRegion)) || // the player reached their region
      (row.level >= 3 && level <= 2); // promoted to precise simulation
    if (refresh) {
      integrateRoutine(ctx, npc, schedule, now);
      snap(ctx, npc, schedule, row.level, now);
      level = classify(ctx, npc, playerLoc, playerRegion);
    }
    if (level >= 3) {
      const last = lastNeedUpdate(ctx, npc.id);
      if (last !== null && Math.floor(last / minutesPerDay) !== Math.floor(now / minutesPerDay)) integrateRoutine(ctx, npc, schedule, now);
    }
    if (row.level !== level) {
      ctx.db.run('UPDATE npc_state SET level = ?, updated_at = ? WHERE npc_id = ?', [level, now, npc.id]);
      ctx.emit({ type: 'npcs.level_changed', payload: { npc: npc.id, from: row.level, to: level }, entityIds: [npc.id] });
    }
  }
}

/** When the NPC's needs were last brought up to date (null if it has none). */
function lastNeedUpdate(ctx: QueryContext, id: string): number | null {
  return ctx.query<number | null>('needs.last_update', { entity: id });
}
