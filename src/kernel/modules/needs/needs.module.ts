/**
 * Needs module — sole owner of need values for every entity that has needs
 * (the player now; NPCs from Phase 3).
 *
 * Model: 100 = fully satisfied. On every `time.advanced` (pipeline order 10,
 * before anything that might react to a need) each need moves by
 *   rate/hour = −decay_per_hour × decayRate + activityRate + exposureRate
 * where activityRate comes from the entity's current activity and
 * exposureRate from weather and temperature (negative rates are scaled by the
 * decay-rate rule; restoration is not).
 * Needs switched off by world rules are frozen, not reset.
 *
 * Commands  needs.adjust { entity, need, delta, reason }    (modules only)
 * Queries   needs.of { entity? } → NeedState[]
 * Events    needs.state_changed { entity, need, from, to }  (ok / low / critical)
 *
 * Scaling note: every entity with need rows is updated eagerly. When NPCs
 * arrive, distant NPCs move to the Level 3/4 abstract simulation (ARCHITECTURE §4).
 */
import { z } from 'zod';
import type { ActivityDef, NeedDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

export const MASTER_RULE = 'rule.needs.enabled';
export const RATE_RULE = 'rule.needs.decay_rate';
const PLAYER = 'player';

export type NeedLevel = 'ok' | 'low' | 'critical';
export interface NeedState { id: string; name_key: string; value: number; state: NeedLevel; enabled: boolean; ratePerHour: number }

export const levelOf = (def: NeedDef, value: number): NeedLevel => (value <= def.critical ? 'critical' : value <= def.low ? 'low' : 'ok');
const clamp = (v: number) => Math.min(100, Math.max(0, Math.round(v * 10000) / 10000));

function rule<T>(ctx: QueryContext, id: string, fallback: T): T {
  return ctx.hasQuery('rules.get') && ctx.content.get('rule', id) ? ctx.query<T>('rules.get', { rule: id }) : fallback;
}

/** Rule values needs depend on, read once per evaluation rather than once per need. */
interface NeedRules { master: boolean; mult: number; toggles: Map<string, boolean> }

function readRules(ctx: QueryContext): NeedRules {
  const toggles = new Map<string, boolean>();
  for (const def of ctx.content.list('need')) {
    if (def.enabled_by_rule && !toggles.has(def.enabled_by_rule)) toggles.set(def.enabled_by_rule, rule(ctx, def.enabled_by_rule, true));
  }
  return { master: rule(ctx, MASTER_RULE, true), mult: rule(ctx, RATE_RULE, 1), toggles };
}

function enabled(rules: NeedRules, def: NeedDef): boolean {
  return rules.master && (def.enabled_by_rule ? rules.toggles.get(def.enabled_by_rule) ?? true : true);
}

function activityOf(ctx: QueryContext, entity: string): ActivityDef | undefined {
  if (!ctx.hasQuery('activities.current')) return undefined;
  const cur = ctx.query<{ activityId: string } | null>('activities.current', { entity });
  return cur ? ctx.content.get('activity', cur.activityId) : undefined;
}

/** Per-hour need changes from the environment (weather module, if installed). */
function exposureOf(ctx: QueryContext, entity: string): Record<string, number> {
  return ctx.hasQuery('weather.exposure') ? ctx.query<Record<string, number>>('weather.exposure', { entity }) : {};
}

export function ratePerHour(rules: NeedRules, def: NeedDef, activity: ActivityDef | undefined, exposure: Record<string, number> = {}): number {
  const mult = rules.mult;
  const scale = (r: number) => (r < 0 ? r * mult : r);
  return -def.decay_per_hour * mult + scale(activity?.need_rates[def.id] ?? 0) + scale(exposure[def.id] ?? 0);
}

function rowsOf(ctx: QueryContext, entity: string) {
  return ctx.db.all<{ need_id: string; value: number; state: NeedLevel }>('SELECT need_id, value, state FROM entity_needs WHERE entity_id = ? ORDER BY need_id', [entity]);
}

function setValue(ctx: CommandContext, entity: string, def: NeedDef, from: { value: number; state: NeedLevel }, value: number): void {
  const v = clamp(value);
  const state = levelOf(def, v);
  ctx.db.run('UPDATE entity_needs SET value = ?, state = ?, updated_at = ? WHERE entity_id = ? AND need_id = ?', [v, state, ctx.worldMinute(), entity, def.id]);
  if (state !== from.state) ctx.emit({ type: 'needs.state_changed', payload: { entity, need: def.id, from: from.state, to: state, value: v }, entityIds: [entity, def.id] });
}

function ensureRows(ctx: CommandContext, entity: string): void {
  for (const def of ctx.content.list('need')) {
    ctx.db.run('INSERT INTO entity_needs (entity_id, need_id, value, state, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      [entity, def.id, def.initial, levelOf(def, def.initial), ctx.worldMinute()]);
  }
}

export const needsModule: GameModule = {
  id: 'needs',
  dependsOn: ['clock', 'rules'],
  ownsTables: ['entity_needs'],

  install(api) {
    api.query('needs.of', (ctx, args?: { entity?: string }): NeedState[] => {
      const entity = args?.entity ?? PLAYER;
      const activity = activityOf(ctx, entity);
      const exposure = exposureOf(ctx, entity);
      const rules = readRules(ctx);
      return rowsOf(ctx, entity)
        .map((r) => ({ r, def: api.content.get('need', r.need_id) }))
        .filter((x): x is { r: typeof x.r; def: NeedDef } => !!x.def)
        .sort((a, b) => a.def.order - b.def.order)
        .map(({ r, def }) => {
          const on = enabled(rules, def);
          return { id: def.id, name_key: def.name_key, value: r.value, state: r.state, enabled: on, ratePerHour: on ? ratePerHour(rules, def, activity, exposure) : 0 };
        });
    });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const minutes = to - from;
      const entities = ctx.db.all<{ entity_id: string }>('SELECT DISTINCT entity_id FROM entity_needs ORDER BY entity_id').map((r) => r.entity_id);
      const rules = readRules(ctx);
      for (const entity of entities) {
        const activity = activityOf(ctx, entity);
        const exposure = exposureOf(ctx, entity);
        for (const row of rowsOf(ctx, entity)) {
          const def = ctx.content.get('need', row.need_id);
          if (!def) continue; // need from a removed pack: frozen
          const delta = enabled(rules, def) ? (ratePerHour(rules, def, activity, exposure) * minutes) / 60 : 0;
          setValue(ctx, entity, def, row, row.value + delta);
        }
      }
    }, { order: 10 });

    api.command({
      type: 'needs.adjust',
      owner: 'needs',
      schema: z.strictObject({ entity: z.string().default(PLAYER), need: z.string(), delta: z.number().min(-100).max(100), reason: z.string().min(1).max(80) }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Needs change through actions, not by request';
        if (!api.content.get('need', p.need)) return `Unknown need "${p.need}"`;
        return ctx.db.get('SELECT 1 AS x FROM entity_needs WHERE entity_id = ? AND need_id = ?', [p.entity, p.need]) ? null : `"${p.entity}" has no need "${p.need}"`;
      },
      execute(ctx, p) {
        const def = api.content.get('need', p.need)!;
        const row = ctx.db.get<{ value: number; state: NeedLevel }>('SELECT value, state FROM entity_needs WHERE entity_id = ? AND need_id = ?', [p.entity, p.need])!;
        setValue(ctx, p.entity, def, row, row.value + p.delta);
        return { value: clamp(row.value + p.delta) };
      },
    });
  },

  initialize(ctx) {
    ensureRows(ctx, PLAYER);
  },

  /** Older saves (or newly installed needs): give the player — and anyone else with needs — every declared need. */
  onLoad(ctx) {
    const entities = new Set([PLAYER, ...ctx.db.all<{ entity_id: string }>('SELECT DISTINCT entity_id FROM entity_needs').map((r) => r.entity_id)]);
    for (const e of entities) ensureRows(ctx, e);
  },

  verify(ctx) {
    const problems: string[] = [];
    const now = ctx.worldMinute();
    for (const r of ctx.db.all<{ entity_id: string; need_id: string; value: number; state: string; updated_at: number }>('SELECT * FROM entity_needs')) {
      const def = ctx.content.get('need', r.need_id);
      if (!def) continue;
      if (r.state !== levelOf(def, r.value)) problems.push(`${r.entity_id}/${r.need_id}: state ${r.state} does not match value ${r.value}`);
      if (r.updated_at !== now) problems.push(`${r.entity_id}/${r.need_id}: last updated at ${r.updated_at}, world time is ${now}`);
    }
    if (!ctx.db.get('SELECT 1 AS x FROM entity_needs WHERE entity_id = ?', [PLAYER]) && ctx.content.list('need').length) problems.push('the player has no needs');
    return problems;
  },
};

