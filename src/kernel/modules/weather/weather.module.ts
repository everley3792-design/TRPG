/**
 * Weather module — sole owner of each region's weather.
 *
 * Model
 * - A region with a `climate` has one weather at a time. The day is split into
 *   four periods; at each period boundary the weather persists with the
 *   climate's `persistence` probability, otherwise it is drawn from the
 *   season's weights among weathers possible at the period's temperature.
 * - Air temperature is computed, not stored:
 *     season mean + the region's day offset (rolled daily, triangular in
 *     ±temp_range) + diurnal × cos(2π(hour − 15)/24) + weather modifier.
 * - Exposure (rule `rule.weather.exposure`): someone outdoors gets the
 *   weather's exposure rates plus their temperature band's; under cover only
 *   the band applies; indoors nothing.
 * - Travel: a leg touching an outdoor location is slowed by the outdoor
 *   end's weather `travel_multiplier`.
 *
 * Pipeline: subscribes to `time.advanced` at order 20 — after needs (10), so
 * needs for an interval use the weather that held at its start.
 *
 * Commands  weather.set { region, weather }   (modules/system: events, magic)
 * Queries   weather.region { region }  weather.here { entity? }
 *           weather.exposure { entity }  weather.leg_multiplier { from, to }
 * Events    weather.changed { region, from, to, at }
 */
import { z } from 'zod';
import type { CalendarDef, ClimateDef, LocationDef, TemperatureBandDef, WeatherDef } from '../../content/schema';
import { metrics, toWorldDate } from '../../core/calendar';
import { GameError } from '../../core/errors';
import type { Rng } from '../../core/rng';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

export const EXPOSURE_RULE = 'rule.weather.exposure';
const PERIODS_PER_DAY = 4;

type Row = { region_id: string; weather_id: string; since_minute: number; day_index: number; day_offset: number };
type Season = ClimateDef['seasons'][string];

export interface WeatherView {
  region: string;
  weather: WeatherDef;
  temperature: number;
  band: TemperatureBandDef | null;
  sinceMinute: number;
}
export interface WeatherHere extends WeatherView { environment: LocationDef['environment'] }

const round1 = (n: number) => Math.round(n * 10) / 10;

function calendar(ctx: QueryContext): CalendarDef {
  return ctx.query<CalendarDef>('clock.calendar');
}

function seasonAt(ctx: QueryContext, climate: ClimateDef, minute: number): Season {
  const d = toWorldDate(calendar(ctx), minute);
  const s = climate.seasons[d.seasonId];
  if (!s) throw new GameError('CONTENT', `Climate "${climate.id}" has no entry for season "${d.seasonId}"`);
  return s;
}

/** Temperature before the weather's own modifier. */
export function baseTemperature(cal: CalendarDef, season: Season, dayOffset: number, minute: number): number {
  const d = toWorldDate(cal, minute);
  const hour = d.hour + d.minute / cal.minutes_per_hour;
  return season.temp_mean + dayOffset + season.diurnal * Math.cos((2 * Math.PI * (hour - 15 * (cal.hours_per_day / 24))) / cal.hours_per_day);
}

function possible(w: WeatherDef, base: number): boolean {
  return (w.min_temp === undefined || base >= w.min_temp) && (w.max_temp === undefined || base <= w.max_temp);
}

function draw(ctx: QueryContext, rng: Rng, season: Season, base: number, previous: string | null, persistence: number): string {
  const prevDef = previous ? ctx.content.get('weather', previous) : undefined;
  // Always consume the persistence draw so the stream advances identically either way.
  const keep = rng.chance(persistence);
  if (prevDef && keep && (season.weather[prevDef.id] ?? 0) > 0 && possible(prevDef, base)) return prevDef.id;
  const options = Object.entries(season.weather)
    .map(([id, w]) => ({ id, w, def: ctx.content.get('weather', id) }))
    .filter((o) => o.w > 0 && o.def && possible(o.def, base))
    .sort((a, b) => a.id.localeCompare(b.id));
  const total = options.reduce((n, o) => n + o.w, 0);
  if (!total) return previous ?? Object.keys(season.weather)[0]!;
  let x = rng.float() * total;
  for (const o of options) { if ((x -= o.w) < 0) return o.id; }
  return options[options.length - 1]!.id;
}

function bandFor(ctx: QueryContext, t: number): TemperatureBandDef | null {
  return ctx.content.list('temperature_band').find((b) => (b.from === undefined || t >= b.from) && (b.to === undefined || t < b.to)) ?? null;
}

/** Temperature as it feels to `entity`: species tolerance moves cold and heat toward a mild 15 °C. */
export function feltTemperature(ctx: QueryContext, entity: string, t: number): number {
  if (!ctx.hasQuery('character.temperature_tolerance')) return t;
  const tol = { ...ctx.query<{ cold: number; heat: number }>('character.temperature_tolerance', { entity }) };
  if (ctx.hasQuery('inventory.temperature_tolerance')) {
    const gear = ctx.query<{ cold: number; heat: number }>('inventory.temperature_tolerance', { entity }); // a cloak, say
    tol.cold += gear.cold; tol.heat += gear.heat;
  }
  return t < 15 ? Math.min(15, t + tol.cold) : Math.max(15, t - tol.heat);
}

function climateOf(ctx: QueryContext, regionId: string): ClimateDef | undefined {
  const region = ctx.content.get('region', regionId);
  return region?.climate ? ctx.content.get('climate', region.climate) : undefined;
}

function view(ctx: QueryContext, regionId: string): WeatherView | null {
  const climate = climateOf(ctx, regionId);
  const row = ctx.db.get<Row>('SELECT * FROM region_weather WHERE region_id = ?', [regionId]);
  if (!climate || !row) return null;
  const weather = ctx.content.get('weather', row.weather_id);
  if (!weather) return null;
  const now = ctx.worldMinute();
  const t = round1(baseTemperature(calendar(ctx), seasonAt(ctx, climate, now), row.day_offset, now) + weather.temp_modifier);
  return { region: regionId, weather, temperature: t, band: bandFor(ctx, t), sinceMinute: row.since_minute };
}

function locationOf(ctx: QueryContext, entity: string): LocationDef | undefined {
  const pos = ctx.query<{ locationId: string } | null>('world.location_of', { entity });
  return pos ? ctx.content.get('location', pos.locationId) : undefined;
}

/** Roll the day offset (if the day changed) and the weather for the period starting at `minute`. */
function rollRegion(ctx: CommandContext, regionId: string, climate: ClimateDef, minute: number, row: Row | undefined): void {
  const rng = ctx.rng('weather');
  const cal = calendar(ctx);
  const { minutesPerDay } = metrics(cal);
  const period = minutesPerDay / PERIODS_PER_DAY;
  const day = Math.floor(minute / minutesPerDay);
  const season = seasonAt(ctx, climate, minute);
  const offset = !row || row.day_index !== day ? (rng.float() + rng.float() - 1) * season.temp_range : row.day_offset;
  const base = baseTemperature(cal, season, offset, minute + period / 2);
  const next = draw(ctx, rng, season, base, row?.weather_id ?? null, row ? climate.persistence : 0);
  ctx.db.run(
    `INSERT INTO region_weather (region_id, weather_id, since_minute, day_index, day_offset) VALUES (?, ?, ?, ?, ?)
     ON CONFLICT(region_id) DO UPDATE SET weather_id = excluded.weather_id,
       since_minute = CASE WHEN region_weather.weather_id = excluded.weather_id THEN region_weather.since_minute ELSE excluded.since_minute END,
       day_index = excluded.day_index, day_offset = excluded.day_offset`,
    [regionId, next, minute, day, offset],
  );
  if (row && row.weather_id !== next) {
    ctx.emit({ type: 'weather.changed', payload: { region: regionId, from: row.weather_id, to: next, at: minute }, entityIds: [regionId] });
  }
}

function seedMissing(ctx: CommandContext): void {
  for (const region of ctx.content.list('region')) {
    const climate = region.climate ? ctx.content.get('climate', region.climate) : undefined;
    if (!climate) continue;
    if (!ctx.db.get('SELECT 1 AS x FROM region_weather WHERE region_id = ?', [region.id])) rollRegion(ctx, region.id, climate, ctx.worldMinute(), undefined);
  }
}

export const weatherModule: GameModule = {
  id: 'weather',
  dependsOn: ['clock', 'world', 'rules'],
  ownsTables: ['region_weather'],

  install(api) {
    api.query('weather.region', (ctx, args: { region: string }) => view(ctx, args.region));

    api.query('weather.here', (ctx, args?: { entity?: string }): WeatherHere | null => {
      const loc = locationOf(ctx, args?.entity ?? 'player');
      const v = loc ? view(ctx, loc.region) : null;
      return v && loc ? { ...v, environment: loc.environment } : null;
    });

    api.query('weather.exposure', (ctx, args: { entity: string }): Record<string, number> => {
      const loc = locationOf(ctx, args.entity);
      return loc ? ctx.query<Record<string, number>>('weather.exposure_at', { location: loc.id, entity: args.entity }) : {};
    });

    /**
     * Exposure for someone standing at `location` right now. With `entity`, the
     * temperature band uses their *felt* temperature (species tolerance).
     */
    api.query('weather.exposure_at', (ctx, args: { location: string; entity?: string }): Record<string, number> => {
      if (ctx.content.get('rule', EXPOSURE_RULE) && !ctx.query<boolean>('rules.get', { rule: EXPOSURE_RULE })) return {};
      const loc = ctx.content.get('location', args.location);
      if (!loc || loc.environment === 'indoor') return {};
      const v = view(ctx, loc.region);
      if (!v) return {};
      const out: Record<string, number> = {};
      const add = (rates: Record<string, number>) => { for (const [k, r] of Object.entries(rates)) out[k] = (out[k] ?? 0) + r; };
      const band = args.entity ? bandFor(ctx, feltTemperature(ctx, args.entity, v.temperature)) : v.band;
      if (band) add(band.exposure_rates);
      if (loc.environment === 'outdoor') add(v.weather.exposure_rates);
      return out;
    });

    api.query('weather.leg_multiplier', (ctx, args: { from: string; to: string }) => {
      let m = 1;
      for (const id of [args.from, args.to]) {
        const loc = ctx.content.get('location', id);
        if (loc?.environment !== 'outdoor') continue;
        const v = view(ctx, loc.region);
        if (v) m = Math.max(m, v.weather.travel_multiplier);
      }
      return m;
    });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const { minutesPerDay } = metrics(calendar(ctx));
      const period = minutesPerDay / PERIODS_PER_DAY;
      const regions = api.content.list('region').filter((r) => r.climate && api.content.get('climate', r.climate));
      for (let b = (Math.floor(from / period) + 1) * period; b <= to; b += period) {
        for (const r of regions) {
          const row = ctx.db.get<Row>('SELECT * FROM region_weather WHERE region_id = ?', [r.id]);
          rollRegion(ctx, r.id, api.content.get('climate', r.climate!)!, b, row);
        }
      }
    }, { order: 20 });

    api.command({
      type: 'weather.set',
      owner: 'weather',
      schema: z.strictObject({ region: z.string(), weather: z.string() }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Weather is not a player action';
        if (!climateOf(ctx, p.region)) return `Region "${p.region}" has no climate`;
        return ctx.content.get('weather', p.weather) ? null : `Unknown weather "${p.weather}"`;
      },
      execute(ctx, p) {
        const row = ctx.db.get<Row>('SELECT * FROM region_weather WHERE region_id = ?', [p.region])!;
        if (row.weather_id === p.weather) return { changed: false };
        ctx.db.run('UPDATE region_weather SET weather_id = ?, since_minute = ? WHERE region_id = ?', [p.weather, ctx.worldMinute(), p.region]);
        ctx.emit({ type: 'weather.changed', payload: { region: p.region, from: row.weather_id, to: p.weather, at: ctx.worldMinute() }, entityIds: [p.region] });
        return { changed: true };
      },
    });
  },

  initialize(ctx) { seedMissing(ctx); },
  onLoad(ctx) { seedMissing(ctx); },

  verify(ctx) {
    const problems: string[] = [];
    for (const region of ctx.content.list('region')) {
      if (!region.climate) continue;
      const row = ctx.db.get<Row>('SELECT * FROM region_weather WHERE region_id = ?', [region.id]);
      if (!row) problems.push(`region ${region.id} has a climate but no weather`);
      else if (!ctx.content.get('weather', row.weather_id)) problems.push(`region ${region.id} has unknown weather ${row.weather_id}`);
      else if (row.since_minute > ctx.worldMinute()) problems.push(`region ${region.id} weather starts in the future`);
    }
    return problems;
  },
};
