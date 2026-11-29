/**
 * Conditions module — sole owner of *persistent* conditions on entities.
 * (Combat-only conditions such as bleeding or fear live in the combat state.)
 *
 * - Need-driven conditions (`from_needs`) exist exactly while one of their
 *   needs is critical: hunger or thirst → weakness, no sleep or energy →
 *   exhaustion. This is what makes critical needs matter.
 * - Timed conditions expire; `damage_per_turn` applies hourly; a `save` is
 *   attempted hourly (hidden check) to shake the condition off.
 *
 * Commands  conditions.apply { entity, condition, minutes?, source }  conditions.remove { entity, condition }   (modules)
 * Queries   conditions.of { entity }  conditions.effects { entity }
 * Events    conditions.applied / conditions.removed { entity, condition, source }
 */
import { z } from 'zod';
import type { ConditionDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

export { combineEffects, type Effects } from '../../core/effects';
import { combineEffects } from '../../core/effects';

const rows = (ctx: QueryContext, entity: string) =>
  ctx.db.all<{ condition_id: string; applied_at: number; expires_at: number | null; source: string }>('SELECT condition_id, applied_at, expires_at, source FROM entity_conditions WHERE entity_id = ? ORDER BY applied_at, condition_id', [entity]);
const defsOf = (ctx: QueryContext, entity: string) => rows(ctx, entity).flatMap((r) => { const d = ctx.content.get('condition', r.condition_id); return d ? [d] : []; });

function apply(ctx: CommandContext, entity: string, def: ConditionDef, minutes: number | undefined, source: string): void {
  const m = minutes ?? def.minutes;
  const expires = m ? ctx.worldMinute() + m : null;
  const existed = !!ctx.db.get('SELECT 1 AS x FROM entity_conditions WHERE entity_id = ? AND condition_id = ?', [entity, def.id]);
  // Reapplying refreshes the duration (the longer one wins) rather than stacking.
  ctx.db.run(`INSERT INTO entity_conditions (entity_id, condition_id, applied_at, expires_at, source) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(entity_id, condition_id) DO UPDATE SET expires_at = CASE WHEN entity_conditions.expires_at IS NULL OR excluded.expires_at IS NULL THEN NULL ELSE MAX(entity_conditions.expires_at, excluded.expires_at) END`,
    [entity, def.id, ctx.worldMinute(), expires, source]);
  if (!existed) ctx.emit({ type: 'conditions.applied', payload: { entity, condition: def.id, source }, entityIds: [entity, def.id] });
}

function remove(ctx: CommandContext, entity: string, condition: string, source: string): boolean {
  ctx.db.run('DELETE FROM entity_conditions WHERE entity_id = ? AND condition_id = ?', [entity, condition]);
  const gone = ctx.db.changes() > 0;
  if (gone) ctx.emit({ type: 'conditions.removed', payload: { entity, condition, source }, entityIds: [entity, condition] });
  return gone;
}

export const conditionsModule: GameModule = {
  id: 'conditions',
  dependsOn: ['needs', 'character'],
  ownsTables: ['entity_conditions'],

  install(api) {
    api.query('conditions.of', (ctx, a: { entity: string }) =>
      rows(ctx, a.entity).flatMap((r) => { const def = api.content.get('condition', r.condition_id); return def ? [{ def, appliedAt: r.applied_at, expiresAt: r.expires_at, source: r.source }] : []; }));
    api.query('conditions.effects', (ctx, a: { entity: string }) => combineEffects(defsOf(ctx, a.entity)));

    api.command({
      type: 'conditions.apply', owner: 'conditions',
      schema: z.strictObject({ entity: z.string(), condition: z.string(), minutes: z.number().int().min(1).optional(), source: z.string().min(1) }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Not a player action';
        const def = api.content.get('condition', p.condition);
        if (!def) return `Unknown condition "${p.condition}"`;
        return def.scope === 'persistent' ? null : 'Combat conditions belong to the combat state';
      },
      execute(ctx, p) { apply(ctx, p.entity, api.content.get('condition', p.condition)!, p.minutes, p.source); return null; },
    });
    api.command({
      type: 'conditions.remove', owner: 'conditions',
      schema: z.strictObject({ entity: z.string(), condition: z.string() }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute: (ctx, p) => ({ removed: remove(ctx, p.entity, p.condition, ctx.source) }),
    });

    // Critical needs → conditions, and back.
    api.on('needs.state_changed', (ctx, ev) => {
      const { entity, need } = ev.payload as { entity: string; need: string };
      const states = new Map(ctx.query<{ id: string; state: string }[]>('needs.of', { entity }).map((n) => [n.id, n.state]));
      for (const def of api.content.list('condition')) {
        if (!def.from_needs.includes(need)) continue;
        const active = def.from_needs.some((n) => states.get(n) === 'critical');
        if (active) apply(ctx, entity, def, undefined, 'needs');
        else if (rows(ctx, entity).some((r) => r.condition_id === def.id && r.source === 'needs')) remove(ctx, entity, def.id, 'needs');
      }
    }, { order: 20 });

    // Expiry, hourly damage and hourly saves.
    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const hours = Math.floor(to / 60) - Math.floor(from / 60);
      const entities = ctx.db.all<{ entity_id: string }>('SELECT DISTINCT entity_id FROM entity_conditions').map((r) => r.entity_id);
      for (const entity of entities) {
        for (const r of rows(ctx, entity)) {
          const def = api.content.get('condition', r.condition_id);
          if (!def) continue;
          if (r.expires_at !== null && r.expires_at <= to) { remove(ctx, entity, def.id, 'expired'); continue; }
          for (let h = 0; h < Math.min(hours, 24); h++) {
            if (def.effects.damage_per_turn && ctx.hasCommand('character.damage') && ctx.query('character.sheet', { entity })) {
              ctx.dispatch('character.damage', { entity, dice: def.effects.damage_per_turn, type: def.effects.damage_type ?? 'poison', source: def.id });
            }
            if (def.save && ctx.query('character.sheet', { entity })) {
              const out = ctx.dispatch<{ outcome: string }>('dice.check', { entity, attribute: def.save.attribute, dc: def.save.dc, label_key: def.name_key, hidden: true });
              if (out.outcome === 'success' || out.outcome === 'critical_success') { remove(ctx, entity, def.id, 'save'); break; }
            }
          }
        }
      }
    }, { order: 15 });
  },

  verify(ctx) {
    return ctx.db.all<{ entity_id: string; condition_id: string }>('SELECT entity_id, condition_id FROM entity_conditions')
      .filter((r) => ctx.content.get('condition', r.condition_id)?.scope === 'combat')
      .map((r) => `${r.entity_id} has combat-only condition ${r.condition_id} outside combat`);
  },
};
