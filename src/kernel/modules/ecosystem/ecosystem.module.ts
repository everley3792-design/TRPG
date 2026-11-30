/**
 * Ecosystem module — sole owner of wild populations (GDD Part 16): fish in the
 * lake, herbs in the woods, the creatures that hunt the unwary.
 *
 * Each day every population grows logistically toward its capacity
 * (P += r·P·(1 − P/K)) and loses what its predators eat (predation × predators
 * × prey share). Harvests (fishing, foraging) and victories over creatures
 * take from it; a population that is fished out recovers slowly, and an
 * overhunted predator lets its prey boom. Encounters with a `population` grow
 * rarer as it shrinks.
 *
 * Commands  ecosystem.take { population, amount, reason }  ecosystem.adjust { population, share, reason }  (modules)
 * Queries   ecosystem.share { id }  ecosystem.of_region { region }
 * Events    ecosystem.collapsed / ecosystem.recovered { population }  (crossing 15 % / 50 %)
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef, PopulationDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const today = (ctx: QueryContext) => Math.floor(ctx.worldMinute() / metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay);
const valueOf = (ctx: QueryContext, p: PopulationDef) => ctx.db.get<{ value: number }>('SELECT value FROM populations WHERE population_id = ?', [p.id])?.value ?? p.capacity * p.initial;

function set(ctx: CommandContext, p: PopulationDef, v: number): void {
  const before = valueOf(ctx, p) / p.capacity;
  const value = Math.max(0, Math.min(p.capacity * 1.2, Math.round(v * 1000) / 1000));
  ctx.db.run('INSERT INTO populations (population_id, value, updated_day) VALUES (?, ?, ?) ON CONFLICT(population_id) DO UPDATE SET value = excluded.value, updated_day = excluded.updated_day', [p.id, value, today(ctx)]);
  const after = value / p.capacity;
  if (before >= 0.15 && after < 0.15) ctx.emit({ type: 'ecosystem.collapsed', payload: { population: p.id, share: after }, entityIds: [p.id], dedupeKey: `collapse:${p.id}:${today(ctx)}` });
  if (before < 0.5 && after >= 0.5) ctx.emit({ type: 'ecosystem.recovered', payload: { population: p.id, share: after }, entityIds: [p.id], dedupeKey: `recover:${p.id}:${today(ctx)}` });
}

/** One day of growth and predation for every population, predators reading yesterday's prey. */
export function stepDay(pops: PopulationDef[], values: Map<string, number>): Map<string, number> {
  const next = new Map(values);
  for (const p of pops) {
    const v = values.get(p.id)!;
    let n = v + p.growth * v * (1 - v / p.capacity);
    const eaters = pops.filter((x) => x.prey === p.id);
    for (const e of eaters) n -= e.predation * values.get(e.id)! * (v / p.capacity);
    if (p.prey) { const prey = pops.find((x) => x.id === p.prey); if (prey) n -= p.growth * 0.5 * v * (1 - values.get(prey.id)! / prey.capacity) ** 2 * 0.2; } // a predator starves a little when prey is scarce
    next.set(p.id, Math.max(v > 0 ? 0.5 : 0, n)); // a remnant survives unless extinct
  }
  return next;
}

function seed(ctx: CommandContext): void {
  for (const p of ctx.content.list('population')) ctx.db.run('INSERT INTO populations (population_id, value, updated_day) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [p.id, p.capacity * p.initial, today(ctx)]);
}

export const ecosystemModule: GameModule = {
  id: 'ecosystem',
  dependsOn: ['clock'],
  ownsTables: ['populations'],
  install(api) {
    api.query('ecosystem.share', (ctx, a: { id: string }) => { const p = api.content.get('population', a.id); return p ? valueOf(ctx, p) / p.capacity : 0; });
    api.query('ecosystem.of_region', (ctx, a: { region: string }) => api.content.list('population').filter((p) => p.region === a.region)
      .map((p) => ({ id: p.id, name_key: p.name_key, kind: p.kind, share: Math.round((valueOf(ctx, p) / p.capacity) * 1000) / 1000 })));
    const popArg = z.string();
    api.command({
      type: 'ecosystem.take', owner: 'ecosystem', unlogged: true,
      schema: z.strictObject({ population: popArg, amount: z.number().min(0).max(100000), reason: z.string().min(1).max(80) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : api.content.get('population', p.population) ? null : `Unknown population "${p.population}"`),
      execute(ctx, p) { const d = api.content.get('population', p.population)!; set(ctx, d, valueOf(ctx, d) - p.amount); return { share: valueOf(ctx, d) / d.capacity }; },
    });
    api.command({
      type: 'ecosystem.adjust', owner: 'ecosystem', unlogged: true,
      schema: z.strictObject({ population: popArg, share: z.number().min(-1).max(1), reason: z.string().min(1).max(80) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : api.content.get('population', p.population) ? null : `Unknown population "${p.population}"`),
      execute(ctx, p) { const d = api.content.get('population', p.population)!; set(ctx, d, valueOf(ctx, d) + p.share * d.capacity); return { share: valueOf(ctx, d) / d.capacity }; },
    });
    api.on('time.day_started', (ctx) => {
      const pops = ctx.content.list('population');
      const next = stepDay(pops, new Map(pops.map((p) => [p.id, valueOf(ctx, p)])));
      for (const p of pops) set(ctx, p, next.get(p.id)!);
    }, { order: 25 });
    // Victories over creatures that belong to a population thin it.
    api.on('combat.ended', (ctx, ev) => {
      const { encounter, result } = ev.payload as { encounter: string; result: string };
      const enc = ctx.content.get('encounter', encounter);
      if (!enc?.population || result !== 'won') return;
      const d = ctx.content.get('population', enc.population);
      if (d) set(ctx, d, valueOf(ctx, d) - enc.enemies.reduce((n, e) => n + e.count, 0));
    }, { order: 60 });
  },
  initialize: (ctx) => seed(ctx),
  onLoad: (ctx) => seed(ctx),
  verify(ctx) {
    return ctx.db.all<{ population_id: string; value: number }>('SELECT population_id, value FROM populations').filter((r) => !Number.isFinite(r.value) || r.value < 0).map((r) => `population ${r.population_id} is ${r.value}`);
  },
};
