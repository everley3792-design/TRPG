/**
 * Crafting module — cooking, crafting and alchemy from recipes (GDD Part 12.5).
 * Owns no tables: recipes are content, learned recipes are knowledge
 * (`recipe:<id>`), materials and products are inventory.
 *
 * Making something needs the station (a location tag), the skill level, the
 * recipe (level-0 recipes are common knowledge) and every input. Inputs are
 * used up; one check (shown) for the batch decides the yield: a critical
 * success makes one extra, a partial success all but one, a failure half,
 * a critical failure nothing. Time passes for every batch; it is practice.
 *
 * Commands  crafting.make { recipe, batches }   (player)
 * Queries   crafting.recipes { kind? }   (with known / here / missing inputs)
 * Events    crafting.made { recipe, made }
 */
import { z } from 'zod';
import type { RecipeDef } from '../../content/schema';
import type { GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const tagsHere = (ctx: QueryContext) => { const l = ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId; return l ? ctx.content.get('location', l)?.tags ?? [] : []; };
const level = (ctx: QueryContext, skill: string) => ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === skill)?.level ?? 0;
const known = (ctx: QueryContext, r: RecipeDef) => r.level === 0 || ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `recipe:${r.id}` });
const missing = (ctx: QueryContext, r: RecipeDef, batches: number) => r.inputs.filter((i) => ctx.query<number>('inventory.count', { entity: PLAYER, item: i.item }) < i.quantity * batches).map((i) => i.item);
const YIELD: Record<string, (n: number) => number> = { critical_success: (n) => n + 1, success: (n) => n, partial: (n) => Math.max(1, n - 1), failure: (n) => Math.floor(n / 2), critical_failure: () => 0 };

export const craftingModule: GameModule = {
  id: 'crafting',
  dependsOn: ['inventory', 'character', 'dice', 'activities', 'knowledge'],
  ownsTables: [],
  install(api) {
    api.query('crafting.recipes', (ctx, a?: { kind?: string }) => {
      const tags = tagsHere(ctx);
      return api.content.list('recipe').filter((r) => !a?.kind || r.kind === a.kind).map((r) => ({
        id: r.id, name_key: r.name_key, kind: r.kind, inputs: r.inputs, outputs: r.outputs, skill: r.skill, level: r.level, dc: r.dc, minutes: r.minutes,
        station_tags: r.station_tags, known: known(ctx, r), here: r.station_tags.some((t) => tags.includes(t)), skilled: level(ctx, r.skill) >= r.level, missing: missing(ctx, r, 1),
      })).filter((r) => r.known);
    });
    api.command({
      type: 'crafting.make', owner: 'crafting',
      schema: z.strictObject({ recipe: z.string(), batches: z.number().int().min(1).max(6).default(1) }),
      validate(ctx, p) {
        const r = api.content.get('recipe', p.recipe);
        if (!r || !known(ctx, r)) return 'crafting.unknown_recipe';
        if (!ctx.query('character.sheet')) return 'ui.activity.needs_character';
        if (!r.station_tags.some((t) => tagsHere(ctx).includes(t))) return 'crafting.no_station';
        if (level(ctx, r.skill) < r.level) return 'crafting.needs_skill';
        return missing(ctx, r, p.batches).length ? 'crafting.missing_inputs' : null;
      },
      execute(ctx, p) {
        const r = api.content.get('recipe', p.recipe)!;
        for (const i of r.inputs) ctx.dispatch('inventory.take', { entity: PLAYER, item: i.item, quantity: i.quantity * p.batches });
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: r.attribute, skill: r.skill, dc: r.dc, label_key: `crafting.check.${r.kind}` });
        const spent = ctx.dispatch<{ minutes: number }>('activities.spend', { activity: `activity.craft.${r.kind}`, minutes: r.minutes * p.batches });
        const made = YIELD[chk.outcome]!(p.batches);
        for (const o of r.outputs) if (made) ctx.dispatch('inventory.give', { entity: PLAYER, item: o.item, quantity: o.quantity * made });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: r.skill, xp: Math.round(Math.max(3, spent.minutes / 6) * 100) / 100, source: 'self' });
        ctx.emit({ type: 'crafting.made', payload: { recipe: r.id, made, batches: p.batches }, entityIds: [PLAYER, r.id] });
        return { check: chk, made, batches: p.batches, minutes: spent.minutes, outputs: r.outputs.map((o) => ({ item: o.item, quantity: o.quantity * made })) };
      },
    });
  },
};
