/**
 * Gathering module — fishing, foraging, mining and trapping (GDD Part 12.4).
 * Owns no tables: what can be found is content (`harvest_table`), what is
 * found is inventory, and what is taken from the wild comes out of the
 * ecosystem's populations — fish a pool hard and it yields less until it
 * recovers.
 *
 * One check (shown) for the outing decides how many finds: 3 / 2 / 1 / 0 / 0
 * by outcome. Each find is drawn by weight from what is in season, within the
 * gatherer's skill, and — for living things — scaled by how much of the
 * population is left.
 *
 * Commands  gathering.go { table }   (player)
 * Queries   gathering.here
 * Events    gathering.found { table, items }
 */
import { z } from 'zod';
import type { HarvestTableDef } from '../../content/schema';
import type { GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const FINDS: Record<string, number> = { critical_success: 3, success: 2, partial: 1, failure: 0, critical_failure: 0 };
const tagsHere = (ctx: QueryContext) => { const l = ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId; return l ? ctx.content.get('location', l)?.tags ?? [] : []; };
const level = (ctx: QueryContext, skill: string) => ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === skill)?.level ?? 0;
function blocked(ctx: QueryContext, t: HarvestTableDef): string | null {
  if (!t.location_tags.some((x) => tagsHere(ctx).includes(x))) return 'academy.wrong_place';
  if (t.hours) { const h = ctx.query<{ hour: number }>('clock.now').hour; const [a, b] = t.hours; if (a <= b ? h < a || h >= b : h < a && h >= b) return 'gathering.wrong_hour'; }
  if (t.tool && ctx.query<number>('inventory.count', { entity: PLAYER, item: t.tool }) < 1) return 'gathering.needs_tool';
  return ctx.query('character.sheet') ? null : 'ui.activity.needs_character';
}

export const gatheringModule: GameModule = {
  id: 'gathering',
  dependsOn: ['inventory', 'character', 'dice', 'activities', 'ecosystem'],
  ownsTables: [],
  install(api) {
    api.query('gathering.here', (ctx) => api.content.list('harvest_table').filter((t) => t.location_tags.some((x) => tagsHere(ctx).includes(x)))
      .map((t) => ({ id: t.id, name_key: t.name_key, kind: t.kind, minutes: t.minutes, skill: t.skill, dc: t.dc, tool: t.tool ?? null, blocked: blocked(ctx, t), hours: t.hours ?? null })));
    api.command({
      type: 'gathering.go', owner: 'gathering', schema: z.strictObject({ table: z.string() }),
      validate(ctx, p) { const t = api.content.get('harvest_table', p.table); return t ? blocked(ctx, t) : 'gathering.no_such_table'; },
      execute(ctx, p) {
        const t = api.content.get('harvest_table', p.table)!;
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: t.attribute, skill: t.skill, dc: t.dc, label_key: `gathering.check.${t.kind}` });
        const spent = ctx.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.spend', { activity: `activity.gather.${t.kind}`, minutes: t.minutes });
        const season = ctx.query<{ seasonId: string }>('clock.now').seasonId;
        const lvl = level(ctx, t.skill);
        const rng = ctx.rng('gathering');
        const found: Record<string, number> = {};
        const finds = spent.stoppedEarly ? Math.min(1, FINDS[chk.outcome]!) : FINDS[chk.outcome]!;
        for (let i = 0; i < finds; i++) {
          const pool = t.entries.filter((e) => (!e.seasons.length || e.seasons.includes(season)) && lvl >= e.min_level)
            .map((e) => ({ e, w: e.weight * (e.population && ctx.hasQuery('ecosystem.share') ? Math.min(1, ctx.query<number>('ecosystem.share', { id: e.population })) : 1) }))
            .filter((x) => x.w > 0);
          const total = pool.reduce((n, x) => n + x.w, 0);
          if (total <= 0) break;
          let roll = rng.float() * total;
          const pick = pool.find((x) => (roll -= x.w) < 0) ?? pool[pool.length - 1]!;
          found[pick.e.item] = (found[pick.e.item] ?? 0) + 1;
          if (pick.e.population) ctx.dispatch('ecosystem.take', { population: pick.e.population, amount: 1, reason: `gathering:${t.id}` });
        }
        for (const [item, quantity] of Object.entries(found)) ctx.dispatch('inventory.give', { entity: PLAYER, item, quantity });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: t.skill, xp: Math.round(10 * (spent.minutes / 60) * 100) / 100, source: 'self' });
        ctx.emit({ type: 'gathering.found', payload: { table: t.id, items: found }, entityIds: [PLAYER, t.id] });
        return { check: chk, minutes: spent.minutes, items: Object.entries(found).map(([item, quantity]) => ({ item, quantity })) };
      },
    });
  },
};
