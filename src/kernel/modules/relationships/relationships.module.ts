/**
 * Relationships module — sole owner of how entities regard each other
 * (GDD Part 7.4–7.5, 8.5).
 *
 * Directed and multi-variable: `from` regards `to` with affection, trust,
 * respect and familiarity, each −100…+100 and independent (liking someone is
 * not trusting them). Romance variables join in Phase 8 as new variable names —
 * the storage is per variable, so no schema change is needed.
 *
 * Stage (derived): stranger → first meeting → acquaintance → friend → close
 * friend; dislike and enmity below. Content `social_tie`s seed the social graph
 * (family, colleagues, rivals…) at world creation and on load.
 *
 * Commands  relationships.adjust { from, to, deltas, reason, quiet? }  (modules)
 *           relationships.tie { a, b, type, remove? }  (modules) — stories can make or end ties
 * Queries   relationships.get { from, to }  relationships.of { entity }  relationships.ties { entity }
 * Events    relationships.changed { from, to, deltas }  relationships.stage_changed { from, to, stage, previous }
 */
import { z } from 'zod';
import { RELATIONSHIP_VARIABLES } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

export type RelVar = (typeof RELATIONSHIP_VARIABLES)[number];
export type Stage = 'stranger' | 'first_meeting' | 'acquaintance' | 'friend' | 'close_friend' | 'dislike' | 'enmity';
export interface Relationship { values: Record<RelVar, number>; stage: Stage; met: boolean }

export function stageOf(v: Record<RelVar, number>, met: boolean): Stage {
  if (v.affection <= -60) return 'enmity';
  if (v.affection <= -30) return 'dislike';
  if (!met) return 'stranger';
  if (v.familiarity >= 60 && v.affection >= 60 && v.trust >= 40) return 'close_friend';
  if (v.familiarity >= 30 && v.affection >= 30) return 'friend';
  if (v.familiarity >= 10) return 'acquaintance';
  return 'first_meeting';
}

function read(ctx: QueryContext, from: string, to: string): Relationship {
  const values = Object.fromEntries(RELATIONSHIP_VARIABLES.map((k) => [k, 0])) as Record<RelVar, number>;
  const rows = ctx.db.all<{ variable: RelVar; value: number }>('SELECT variable, value FROM relationships WHERE from_id = ? AND to_id = ?', [from, to]);
  for (const r of rows) values[r.variable] = r.value;
  const met = rows.length > 0;
  return { values, stage: stageOf(values, met), met };
}

function adjust(ctx: CommandContext, from: string, to: string, deltas: Partial<Record<RelVar, number>>, reason: string, quiet = false): Relationship {
  const before = read(ctx, from, to);
  const now = ctx.worldMinute();
  // Touching a relationship at all means they have met: every variable gets a row.
  for (const k of RELATIONSHIP_VARIABLES) {
    const v = Math.max(-100, Math.min(100, Math.round((before.values[k] + (deltas[k] ?? 0)) * 100) / 100));
    ctx.db.run('INSERT INTO relationships (from_id, to_id, variable, value, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT(from_id, to_id, variable) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at',
      [from, to, k, v, now]);
  }
  const after = read(ctx, from, to);
  // Background drift between NPCs (`quiet`) is not worth an event each time; stage changes always are.
  if (!quiet) ctx.emit({ type: 'relationships.changed', payload: { from, to, deltas, reason }, entityIds: [from, to] });
  if (after.stage !== before.stage) ctx.emit({ type: 'relationships.stage_changed', payload: { from, to, stage: after.stage, previous: before.stage }, entityIds: [from, to] });
  return after;
}

function seedTies(ctx: CommandContext): void {
  for (const tie of ctx.content.list('social_tie')) {
    ctx.db.run('INSERT INTO social_ties (a_id, b_id, type, since) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [tie.a, tie.b, tie.type, ctx.worldMinute()]);
    if (!ctx.db.changes()) continue; // already seeded
    adjust(ctx, tie.a, tie.b, tie.values, `tie:${tie.id}`);
    adjust(ctx, tie.b, tie.a, tie.b_to_a ?? tie.values, `tie:${tie.id}`);
  }
}

const deltaSchema = z.strictObject(Object.fromEntries(RELATIONSHIP_VARIABLES.map((k) => [k, z.number().min(-200).max(200)])) as Record<RelVar, z.ZodNumber>).partial();

export const relationshipsModule: GameModule = {
  id: 'relationships',
  dependsOn: ['clock'],
  ownsTables: ['relationships', 'social_ties'],
  install(api) {
    api.query('relationships.get', (ctx, a: { from: string; to: string }) => read(ctx, a.from, a.to));
    api.query('relationships.of', (ctx, a: { entity: string }) =>
      [...new Set(ctx.db.all<{ to_id: string }>('SELECT DISTINCT to_id FROM relationships WHERE from_id = ? ORDER BY to_id', [a.entity]).map((r) => r.to_id))]
        .map((to) => ({ to, ...read(ctx, a.entity, to) })));
    api.query('relationships.ties', (ctx, a: { entity: string }) =>
      ctx.db.all<{ a_id: string; b_id: string; type: string }>('SELECT a_id, b_id, type FROM social_ties WHERE a_id = ? OR b_id = ? ORDER BY a_id, b_id', [a.entity, a.entity])
        .map((r) => ({ other: r.a_id === a.entity ? r.b_id : r.a_id, type: r.type })));
    api.command({
      type: 'relationships.adjust', owner: 'relationships', unlogged: true,
      schema: z.strictObject({ from: z.string(), to: z.string(), deltas: deltaSchema, reason: z.string().min(1).max(80), quiet: z.boolean().optional() }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : p.from === p.to ? 'Nobody has a relationship with themself here' : null),
      execute: (ctx, p) => adjust(ctx, p.from, p.to, p.deltas, p.reason, p.quiet),
    });
    api.command({
      type: 'relationships.tie', owner: 'relationships', unlogged: true,
      schema: z.strictObject({ a: z.string(), b: z.string(), type: z.enum(['family', 'friend', 'colleague', 'mentor', 'rival', 'neighbour']), remove: z.boolean().default(false) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : p.a === p.b ? 'A tie needs two people' : null),
      execute(ctx, p) {
        if (p.remove) ctx.db.run('DELETE FROM social_ties WHERE type = ? AND ((a_id = ? AND b_id = ?) OR (a_id = ? AND b_id = ?))', [p.type, p.a, p.b, p.b, p.a]);
        else ctx.db.run('INSERT INTO social_ties (a_id, b_id, type, since) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [p.a, p.b, p.type, ctx.worldMinute()]);
        const changed = ctx.db.changes() > 0;
        if (changed) ctx.emit({ type: 'relationships.tie_changed', payload: { a: p.a, b: p.b, type: p.type, removed: p.remove }, entityIds: [p.a, p.b] });
        return { changed };
      },
    });
  },
  initialize: (ctx) => seedTies(ctx),
  onLoad: (ctx) => seedTies(ctx),
};
