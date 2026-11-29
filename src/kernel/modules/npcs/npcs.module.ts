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
 * Pipeline: `time.advanced` order 30 (after needs 10 and weather 20).
 *
 * Queries  npcs.at { location }   npcs.state { npc }   npcs.levels
 * Events   npcs.level_changed { npc, from, to }
 */
import type { CalendarDef, NpcDef, ScheduleDef } from '../../content/schema';
import { metrics } from '../../core/calendar';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { blockAt, routineSegments } from './schedule';

const PLAYER = 'player';
type Level = 1 | 2 | 3 | 4;
interface Leg { to: string; at: number }
type StateRow = { npc_id: string; level: Level; block_key: string; itinerary: string | null; updated_at: number };

export interface NpcPresence {
  id: string;
  epithet_key: string;
  description_key: string;
  activity: { id: string; doing_key: string } | null;
  level: Level;
}

const cal = (ctx: QueryContext) => ctx.query<CalendarDef>('clock.calendar');
const where = (ctx: QueryContext, entity: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity })?.locationId ?? null;
const regionOf = (ctx: QueryContext, loc: string | null) => (loc ? ctx.content.get('location', loc)?.region ?? null : null);
const stateOf = (ctx: QueryContext, id: string) => ctx.db.get<StateRow>('SELECT * FROM npc_state WHERE npc_id = ?', [id]);

function defs(ctx: QueryContext): { npc: NpcDef; schedule: ScheduleDef }[] {
  return ctx.content.list('npc')
    .map((npc) => ({ npc, schedule: ctx.content.get('schedule', npc.schedule)! }))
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

function writeState(ctx: CommandContext, id: string, level: Level, blockKey: string, itinerary: Leg[] | null): void {
  ctx.db.run(
    `INSERT INTO npc_state (npc_id, level, block_key, itinerary, updated_at) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(npc_id) DO UPDATE SET level = excluded.level, block_key = excluded.block_key, itinerary = excluded.itinerary, updated_at = excluded.updated_at`,
    [id, level, blockKey, itinerary && itinerary.length ? JSON.stringify(itinerary) : null, ctx.worldMinute()],
  );
}

/** Put the NPC where its current block says, doing what it says — no transit (levels 3–4, promotions). */
function snap(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, level: Level, at: number): void {
  const b = blockAt(cal(ctx), schedule, npc, at);
  if (where(ctx, npc.id) !== b.location) ctx.dispatch('world.place', { entity: npc.id, location: b.location });
  setActivity(ctx, npc.id, b.activity);
  writeState(ctx, npc.id, level, b.key, null);
}

/** Begin block `b` at minute `at`: plan the walk (if any) from where the NPC stands. */
function startBlock(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, level: Level, at: number): Leg[] {
  const b = blockAt(cal(ctx), schedule, npc, at);
  const here = where(ctx, npc.id);
  if (here === b.location) {
    setActivity(ctx, npc.id, b.activity);
    writeState(ctx, npc.id, level, b.key, null);
    return [];
  }
  const route = ctx.query<{ ok: true; hops: { to: string; minutes: number }[] } | { ok: false; reason: string }>('world.route', { entity: npc.id, to: b.location });
  if (!route.ok) {
    ctx.log.warn('NPC cannot reach scheduled place; placing directly', { npc: npc.id, to: b.location, reason: route.reason });
    ctx.dispatch('world.place', { entity: npc.id, location: b.location, at });
    setActivity(ctx, npc.id, b.activity);
    writeState(ctx, npc.id, level, b.key, null);
    return [];
  }
  let t = at;
  const legs = route.hops.map((h) => ({ to: h.to, at: (t += h.minutes) }));
  if (ctx.content.get('activity', 'activity.travel.walk')) setActivity(ctx, npc.id, 'activity.travel.walk');
  writeState(ctx, npc.id, level, b.key, legs);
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
      if (!legs.length) setActivity(ctx, npc.id, block.activity);
      writeState(ctx, npc.id, level, block.key, legs);
    } else {
      block = blockAt(c, schedule, npc, block.end);
      legs = startBlock(ctx, npc, schedule, level, block.start);
    }
  }
  close(to);
  if (segments.length) ctx.dispatch('needs.integrate', { entity: npc.id, segments });
}

/** Levels 3–4 (and promotions): integrate needs over the routine the schedule implies. */
function integrateRoutine(ctx: CommandContext, npc: NpcDef, schedule: ScheduleDef, until: number): void {
  const last = lastNeedUpdate(ctx, npc.id);
  if (last === null || last >= until) return;
  ctx.dispatch('needs.integrate', { entity: npc.id, segments: routineSegments(cal(ctx), schedule, npc, last, until) });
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
        out.push({ id, epithet_key: npc.epithet_key, description_key: npc.description_key, activity: act ? { id: act.id, doing_key: act.doing_key ?? act.name_key } : null, level: stateOf(ctx, id)?.level ?? 4 });
      }
      return out;
    });

    api.query('npcs.state', (ctx, args: { npc: string }) => {
      const row = stateOf(ctx, args.npc);
      if (!row) return null;
      return { level: row.level, blockKey: row.block_key, itinerary: row.itinerary ? (JSON.parse(row.itinerary) as Leg[]) : [], location: where(ctx, args.npc), activity: ctx.query('activities.current', { entity: args.npc }) };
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
      for (const { npc, schedule } of defs(ctx)) {
        const row = stateOf(ctx, npc.id);
        if (!row) continue;
        if (row.level <= 2) advanceDetailed(ctx, npc, schedule, row.level, from, to);
        // Abstract levels only change when their schedule block does (level 4: at most daily).
        else if ((row.level === 3 || newDay) && blockAt(c, schedule, npc, to).key !== row.block_key) snap(ctx, npc, schedule, row.level, to);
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
  for (const { npc, schedule } of defs(ctx)) {
    const row = stateOf(ctx, npc.id);
    if (!row) continue;
    let level = classify(ctx, npc, playerLoc, playerRegion);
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
