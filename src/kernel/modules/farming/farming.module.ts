/**
 * Farming module — garden plots (GDD Part 12.4). Sole owner of `plots`.
 *
 * Every location tagged `allotment` offers PLOTS_PER_SITE plots to the player.
 * Plant a crop in its season (the seed is used), water it at least every
 * `water_every` days — rain over an outdoor plot counts — and it grows one
 * day per day; neglect withers it, and a crop still growing when its seasons
 * end withers too. Ripe crops are harvested for `min`–`max` (Farming skill
 * adds to the yield).
 *
 * Commands  farming.plant { plot, crop }  farming.water { plot }  farming.harvest { plot }  farming.clear { plot }   (player)
 * Queries   farming.plots { location? }
 * Events    farming.planted / farming.ripe / farming.withered / farming.harvested { plot, crop }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
export const PLOTS_PER_SITE = 3;
type Plot = { plot_id: string; location_id: string; crop_id: string | null; planted_at: number | null; last_watered: number | null; growth: number; status: 'empty' | 'growing' | 'ready' | 'withered' };
const mpd = (ctx: QueryContext) => metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
const here = (ctx: QueryContext) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId ?? null;
const sites = (ctx: QueryContext) => ctx.content.list('location').filter((l) => l.tags.includes('allotment'));
const plotIds = (loc: string) => Array.from({ length: PLOTS_PER_SITE }, (_, i) => `${loc}#${i + 1}`);
const plotRow = (ctx: QueryContext, id: string): Plot => ctx.db.get<Plot>('SELECT * FROM plots WHERE plot_id = ?', [id]) ?? { plot_id: id, location_id: id.split('#')[0]!, crop_id: null, planted_at: null, last_watered: null, growth: 0, status: 'empty' };
const validPlot = (ctx: QueryContext, id: string) => sites(ctx).some((s) => plotIds(s.id).includes(id));

function save(ctx: CommandContext, p: Plot): void {
  ctx.db.run(`INSERT INTO plots (plot_id, location_id, crop_id, planted_at, last_watered, growth, status) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(plot_id) DO UPDATE SET crop_id = excluded.crop_id, planted_at = excluded.planted_at, last_watered = excluded.last_watered, growth = excluded.growth, status = excluded.status`,
  [p.plot_id, p.location_id, p.crop_id, p.planted_at, p.last_watered, p.growth, p.status]);
}

export const farmingModule: GameModule = {
  id: 'farming',
  dependsOn: ['clock', 'world', 'inventory', 'character', 'activities'],
  ownsTables: ['plots'],
  install(api) {
    api.query('farming.plots', (ctx, a?: { location?: string }) => {
      const locs = a?.location ? [a.location] : sites(ctx).map((s) => s.id);
      return locs.flatMap((l) => (ctx.content.get('location', l)?.tags.includes('allotment') ? plotIds(l) : [])).map((id) => {
        const p = plotRow(ctx, id);
        const crop = p.crop_id ? api.content.get('crop', p.crop_id) : undefined;
        return { ...p, crop_name_key: crop?.name_key ?? null, days: crop?.days ?? null, thirsty: !!crop && p.status === 'growing' && p.last_watered !== null && ctx.worldMinute() - p.last_watered >= mpd(ctx) };
      });
    });
    api.query('farming.crops', () => api.content.list('crop').map((c) => ({ id: c.id, name_key: c.name_key, seed: c.seed, days: c.days, seasons: c.seasons })));
    const plotArg = z.strictObject({ plot: z.string() });
    const atPlot = (ctx: QueryContext, plot: string) => (!validPlot(ctx, plot) ? 'farming.no_such_plot' : here(ctx) !== plot.split('#')[0] ? 'academy.wrong_place' : null);
    const season = (ctx: QueryContext) => ctx.query<{ seasonId: string }>('clock.now').seasonId;

    api.command({
      type: 'farming.plant', owner: 'farming', schema: z.strictObject({ plot: z.string(), crop: z.string() }),
      validate(ctx, p) {
        const bad = atPlot(ctx, p.plot); if (bad) return bad;
        const c = api.content.get('crop', p.crop);
        if (!c) return 'farming.no_such_crop';
        if (!['empty'].includes(plotRow(ctx, p.plot).status)) return 'farming.plot_busy';
        if (!c.seasons.includes(season(ctx))) return 'farming.out_of_season';
        return ctx.query<number>('inventory.count', { entity: PLAYER, item: c.seed }) > 0 ? null : 'farming.no_seed';
      },
      execute(ctx, p) {
        const c = api.content.get('crop', p.crop)!;
        ctx.dispatch('inventory.take', { entity: PLAYER, item: c.seed, quantity: 1 });
        ctx.dispatch('activities.spend', { activity: 'activity.garden.tend', minutes: 15 });
        save(ctx, { plot_id: p.plot, location_id: p.plot.split('#')[0]!, crop_id: c.id, planted_at: ctx.worldMinute(), last_watered: ctx.worldMinute(), growth: 0, status: 'growing' });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: 'skill.farming', xp: 3, source: 'self' });
        ctx.emit({ type: 'farming.planted', payload: { plot: p.plot, crop: c.id }, entityIds: [PLAYER, c.id] });
        return null;
      },
    });
    api.command({
      type: 'farming.water', owner: 'farming', schema: plotArg,
      validate: (ctx, p) => atPlot(ctx, p.plot) ?? (plotRow(ctx, p.plot).status === 'growing' ? null : 'farming.nothing_to_water'),
      execute(ctx, p) {
        ctx.dispatch('activities.spend', { activity: 'activity.garden.tend', minutes: 10 });
        save(ctx, { ...plotRow(ctx, p.plot), last_watered: ctx.worldMinute() });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: 'skill.farming', xp: 1, source: 'self' });
        return null;
      },
    });
    api.command({
      type: 'farming.harvest', owner: 'farming', schema: plotArg,
      validate: (ctx, p) => atPlot(ctx, p.plot) ?? (plotRow(ctx, p.plot).status === 'ready' ? null : 'farming.not_ripe'),
      execute(ctx, p) {
        const pl = plotRow(ctx, p.plot);
        const c = api.content.get('crop', pl.crop_id!)!;
        const skill = ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === 'skill.farming')?.level ?? 0;
        const n = ctx.rng('farming').int(c.harvest.min, c.harvest.max) + Math.floor(skill / 2);
        ctx.dispatch('activities.spend', { activity: 'activity.garden.tend', minutes: 20 });
        ctx.dispatch('inventory.give', { entity: PLAYER, item: c.harvest.item, quantity: n });
        save(ctx, { ...pl, crop_id: null, planted_at: null, last_watered: null, growth: 0, status: 'empty' });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: 'skill.farming', xp: 8, source: 'self' });
        ctx.emit({ type: 'farming.harvested', payload: { plot: p.plot, crop: c.id, quantity: n }, entityIds: [PLAYER, c.id] });
        return { item: c.harvest.item, quantity: n };
      },
    });
    api.command({
      type: 'farming.clear', owner: 'farming', schema: plotArg,
      validate: (ctx, p) => atPlot(ctx, p.plot) ?? (plotRow(ctx, p.plot).status === 'withered' ? null : 'farming.nothing_to_clear'),
      execute(ctx, p) { save(ctx, { ...plotRow(ctx, p.plot), crop_id: null, planted_at: null, last_watered: null, growth: 0, status: 'empty' }); return null; },
    });

    // Each day: rain waters outdoor plots; growth; neglect and season's end wither.
    api.on('time.day_started', (ctx) => {
      const s = season(ctx);
      for (const p of ctx.db.all<Plot>("SELECT * FROM plots WHERE status = 'growing'")) {
        const c = api.content.get('crop', p.crop_id!);
        if (!c) continue;
        const loc = ctx.content.get('location', p.location_id);
        const region = loc ? ctx.query<{ weather: { precipitation: string } } | null>('weather.region', { region: loc.region }) : null;
        let watered = p.last_watered ?? 0;
        if (loc?.environment === 'outdoor' && region && region.weather.precipitation !== 'none') watered = ctx.worldMinute();
        let next: Plot = { ...p, last_watered: watered };
        if (!c.seasons.includes(s) || ctx.worldMinute() - watered > c.water_every * mpd(ctx)) next = { ...next, status: 'withered' };
        else { next.growth = p.growth + 1; if (next.growth >= c.days) next.status = 'ready'; }
        save(ctx, next);
        if (next.status !== 'growing') ctx.emit({ type: next.status === 'ready' ? 'farming.ripe' : 'farming.withered', payload: { plot: p.plot_id, crop: c.id }, entityIds: [PLAYER, c.id] });
      }
    }, { order: 35 });
  },
};
