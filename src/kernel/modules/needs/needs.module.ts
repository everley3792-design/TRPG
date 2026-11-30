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
 * Level of detail: an entity's needs are tracked `detailed` (updated every
 * tick, with exposure) or `abstract` (frozen between integrations; the owning
 * module integrates them over the entity's routine with `needs.integrate`, at
 * least daily). The player is always detailed.
 *
 * Commands  needs.adjust { entity, need, delta, reason }    (modules only)
 *           needs.track { entity, mode }                    (modules only; creates needs)
 *           needs.integrate { entity, segments[{activity|null, minutes, location?}] }  (modules only; abstract)
 *
 * Entities whose activity changes *within* a tick (NPCs) must be integrated by
 * the module that knows their timeline: the tick only sees the activity held
 * at its start, which for an NPC is always the start of a schedule block.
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
export interface NeedState { id: string; name_key: string; value: number; state: NeedLevel; enabled: boolean; ratePerHour: number; updatedAt: number }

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
  const out: Record<string, number> = ctx.hasQuery('weather.exposure') ? { ...ctx.query<Record<string, number>>('weather.exposure', { entity }) } : {};
  // Where you sleep matters: a better bed restores more (housing).
  if (ctx.hasQuery('housing.need_rates')) for (const [k, v] of Object.entries(ctx.query<Record<string, number>>('housing.need_rates', { entity }))) out[k] = (out[k] ?? 0) + v;
  // Conditions (e.g. poison) change need rates too; they are environmental from the needs' point of view.
  if (ctx.hasQuery('conditions.effects')) {
    for (const [k, v] of Object.entries(ctx.query<{ need_rates: Record<string, number> }>('conditions.effects', { entity }).need_rates)) out[k] = (out[k] ?? 0) + v;
  }
  return out;
}

/** Species need multipliers for an entity (character module, if installed). */
function speciesOf(ctx: QueryContext, entity: string): Record<string, number> {
  return ctx.hasQuery('character.need_multipliers') ? ctx.query<Record<string, number>>('character.need_multipliers', { entity }) : {};
}

export function ratePerHour(rules: NeedRules, def: NeedDef, activity: ActivityDef | undefined, exposure: Record<string, number> = {}, species: Record<string, number> = {}): number {
  const mult = rules.mult;
  const scale = (r: number) => (r < 0 ? r * mult : r);
  return -def.decay_per_hour * mult * (species[def.id] ?? 1) + scale(activity?.need_rates[def.id] ?? 0) + scale(exposure[def.id] ?? 0);
}

function rowsOf(ctx: QueryContext, entity: string) {
  return ctx.db.all<{ need_id: string; value: number; state: NeedLevel; updated_at: number }>('SELECT need_id, value, state, updated_at FROM entity_needs WHERE entity_id = ? ORDER BY need_id', [entity]);
}

function setValue(ctx: CommandContext, entity: string, def: NeedDef, from: { value: number; state: NeedLevel }, value: number, keepTime = false): void {
  const v = clamp(value);
  const state = levelOf(def, v);
  // An adjustment to an abstract entity is a one-off change, not an integration: its timeline stays where it was.
  if (keepTime) ctx.db.run('UPDATE entity_needs SET value = ?, state = ? WHERE entity_id = ? AND need_id = ?', [v, state, entity, def.id]);
  else ctx.db.run('UPDATE entity_needs SET value = ?, state = ?, updated_at = ? WHERE entity_id = ? AND need_id = ?', [v, state, ctx.worldMinute(), entity, def.id]);
  if (state !== from.state) ctx.emit({ type: 'needs.state_changed', payload: { entity, need: def.id, from: from.state, to: state, value: v }, entityIds: [entity, def.id] });
}

function modeOf(ctx: QueryContext, entity: string): 'detailed' | 'abstract' | undefined {
  return ctx.db.get<{ mode: 'detailed' | 'abstract' }>('SELECT mode FROM need_entities WHERE entity_id = ?', [entity])?.mode;
}

function ensureRows(ctx: CommandContext, entity: string, mode: 'detailed' | 'abstract' = 'detailed'): void {
  ctx.db.run('INSERT INTO need_entities (entity_id, mode) VALUES (?, ?) ON CONFLICT DO NOTHING', [entity, mode]);
  for (const def of ctx.content.list('need')) {
    ctx.db.run('INSERT INTO entity_needs (entity_id, need_id, value, state, updated_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT DO NOTHING',
      [entity, def.id, def.initial, levelOf(def, def.initial), ctx.worldMinute()]);
  }
}

export const needsModule: GameModule = {
  id: 'needs',
  dependsOn: ['clock', 'rules'],
  ownsTables: ['entity_needs', 'need_entities'],

  install(api) {
    api.query('needs.of', (ctx, args?: { entity?: string }): NeedState[] => {
      const entity = args?.entity ?? PLAYER;
      const activity = activityOf(ctx, entity);
      const exposure = exposureOf(ctx, entity);
      const species = speciesOf(ctx, entity);
      const rules = readRules(ctx);
      return rowsOf(ctx, entity)
        .map((r) => ({ r, def: api.content.get('need', r.need_id) }))
        .filter((x): x is { r: typeof x.r; def: NeedDef } => !!x.def)
        .sort((a, b) => a.def.order - b.def.order)
        .map(({ r, def }) => {
          const on = enabled(rules, def);
          return { id: def.id, name_key: def.name_key, value: r.value, state: r.state, enabled: on, ratePerHour: on ? ratePerHour(rules, def, activity, exposure, species) : 0, updatedAt: r.updated_at };
        });
    });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const minutes = to - from;
      const entities = ctx.db.all<{ entity_id: string }>("SELECT entity_id FROM need_entities WHERE mode = 'detailed' ORDER BY entity_id").map((r) => r.entity_id);
      const rules = readRules(ctx);
      for (const entity of entities) {
        const activity = activityOf(ctx, entity);
        const exposure = exposureOf(ctx, entity);
        const species = speciesOf(ctx, entity);
        for (const row of rowsOf(ctx, entity)) {
          const def = ctx.content.get('need', row.need_id);
          if (!def) continue; // need from a removed pack: frozen
          const delta = enabled(rules, def) ? (ratePerHour(rules, def, activity, exposure, species) * minutes) / 60 : 0;
          setValue(ctx, entity, def, row, row.value + delta);
        }
      }
    }, { order: 10 });

    /** Cheap: values and states only (no rates, so no weather or activity lookups) — for decisions made often. */
    api.query('needs.values', (ctx, args: { entity: string }) => {
      const rules = readRules(ctx);
      return rowsOf(ctx, args.entity).flatMap((r) => {
        const def = ctx.content.get('need', r.need_id);
        return def ? [{ id: def.id, value: r.value, state: r.state, enabled: enabled(rules, def) }] : [];
      });
    });

    api.query('needs.mode', (ctx, args: { entity: string }) => modeOf(ctx, args.entity) ?? null);

    /** Cheap: when the entity's needs were last brought up to date (null if it has none). */
    api.query('needs.last_update', (ctx, args: { entity: string }) =>
      ctx.db.get<{ t: number | null }>('SELECT min(updated_at) AS t FROM entity_needs WHERE entity_id = ?', [args.entity])?.t ?? null);

    api.command({
      type: 'needs.track',
      owner: 'needs',
      unlogged: true,
      schema: z.strictObject({ entity: z.string().min(1), mode: z.enum(['detailed', 'abstract']) }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Not a player action';
        if (p.entity === PLAYER && p.mode !== 'detailed') return 'The player is always simulated in detail';
        const current = modeOf(ctx, p.entity);
        if (current === 'abstract' && p.mode === 'detailed') {
          const stale = ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM entity_needs WHERE entity_id = ? AND updated_at <> ?', [p.entity, ctx.worldMinute()])!.n;
          if (stale) return `Integrate "${p.entity}" up to now before tracking it in detail`;
        }
        return null;
      },
      execute(ctx, p) {
        ensureRows(ctx, p.entity, p.mode);
        ctx.db.run('UPDATE need_entities SET mode = ? WHERE entity_id = ?', [p.mode, p.entity]);
        return { mode: p.mode };
      },
    });

    api.command({
      type: 'needs.integrate',
      owner: 'needs',
      unlogged: true, // routine bookkeeping for NPCs; threshold crossings are still events
      schema: z.strictObject({
        entity: z.string().min(1),
        /** What the entity did, for how long, and (optionally) where — `location` adds weather exposure. */
        segments: z.array(z.strictObject({ activity: z.string().nullable(), minutes: z.number().int().min(0), location: z.string().optional() })),
        /** Per-need decay multipliers from who the entity is (e.g. a sociable NPC gets lonely faster). */
        multipliers: z.record(z.string(), z.number().min(0).max(5)).optional(),
      }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Not a player action';
        if (modeOf(ctx, p.entity) !== 'abstract') return `"${p.entity}" is not tracked abstractly`;
        const rows = ctx.db.all<{ updated_at: number }>('SELECT DISTINCT updated_at FROM entity_needs WHERE entity_id = ?', [p.entity]);
        if (rows.length !== 1) return 'Needs are out of step with each other';
        const total = p.segments.reduce((n, s) => n + s.minutes, 0);
        return total === ctx.worldMinute() - rows[0]!.updated_at ? null : `Segments cover ${total} minutes; ${ctx.worldMinute() - rows[0]!.updated_at} have passed`;
      },
      execute(ctx, p) {
        const rules = readRules(ctx);
        // Resolve each segment's activity and exposure once, not once per need.
        const segs = p.segments.map((seg) => ({
          minutes: seg.minutes,
          activity: seg.activity ? ctx.content.get('activity', seg.activity) : undefined,
          exposure: seg.location && ctx.hasQuery('weather.exposure_at') ? ctx.query<Record<string, number>>('weather.exposure_at', { location: seg.location, entity: p.entity }) : {},
        }));
        const species = { ...speciesOf(ctx, p.entity) };
        for (const [k, m] of Object.entries(p.multipliers ?? {})) species[k] = (species[k] ?? 1) * m;
        for (const row of rowsOf(ctx, p.entity)) {
          const def = ctx.content.get('need', row.need_id);
          if (!def) continue;
          let v = row.value;
          if (enabled(rules, def)) {
            for (const seg of segs) v = clamp(v + (ratePerHour(rules, def, seg.activity, seg.exposure, species) * seg.minutes) / 60); // clamp per segment, as a lived day would
          }
          setValue(ctx, p.entity, def, row, v);
        }
        return null;
      },
    });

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
        setValue(ctx, p.entity, def, row, row.value + p.delta, modeOf(ctx, p.entity) === 'abstract');
        return { value: clamp(row.value + p.delta) };
      },
    });
  },

  initialize(ctx) {
    ensureRows(ctx, PLAYER);
  },

  /** Older saves (or newly installed needs): give the player — and anyone else with needs — every declared need. */
  onLoad(ctx) {
    ensureRows(ctx, PLAYER);
    for (const r of ctx.db.all<{ entity_id: string; mode: 'detailed' | 'abstract' }>('SELECT entity_id, mode FROM need_entities')) ensureRows(ctx, r.entity_id, r.mode);
  },

  verify(ctx) {
    const problems: string[] = [];
    const now = ctx.worldMinute();
    const cal = ctx.hasQuery('clock.calendar') ? ctx.query<{ minutes_per_hour: number; hours_per_day: number }>('clock.calendar') : undefined;
    const day = cal ? cal.minutes_per_hour * cal.hours_per_day : 1440;
    for (const r of ctx.db.all<{ entity_id: string; need_id: string; value: number; state: string; updated_at: number; mode: string | null }>(
      'SELECT n.*, e.mode FROM entity_needs n LEFT JOIN need_entities e ON e.entity_id = n.entity_id')) {
      const def = ctx.content.get('need', r.need_id);
      if (!def) continue;
      if (r.state !== levelOf(def, r.value)) problems.push(`${r.entity_id}/${r.need_id}: state ${r.state} does not match value ${r.value}`);
      if (!r.mode) problems.push(`${r.entity_id} has needs but no tracking mode`);
      else if (r.mode === 'detailed' && r.updated_at !== now) problems.push(`${r.entity_id}/${r.need_id}: detailed but last updated at ${r.updated_at}, world time is ${now}`);
      else if (r.mode === 'abstract' && now - r.updated_at >= day) problems.push(`${r.entity_id}/${r.need_id}: abstract but not integrated for ${now - r.updated_at} minutes`);
    }
    if (!ctx.db.get('SELECT 1 AS x FROM entity_needs WHERE entity_id = ?', [PLAYER]) && ctx.content.list('need').length) problems.push('the player has no needs');
    return problems;
  },
};

