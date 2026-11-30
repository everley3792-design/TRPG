/**
 * Activities module — sole owner of what each entity is currently doing, and
 * of the context-dependent actions available to the player (GDD Part 19.6).
 *
 * An activity is content: where it can happen (location tags), when it can
 * start (hour windows), how long it takes (fixed choices, any duration, or
 * "until a need is full"), and how it changes needs per hour. Performing one
 * sets the entity's activity, lets time pass through `clock.advance` (so the
 * needs module applies the activity's rates), then clears it.
 *
 * Commands  activities.perform { activity, minutes? | untilFull? }   (player)
 *           activities.set { entity, activity } / activities.clear { entity }   (modules)
 *           activities.spend { activity, minutes }   (modules: classes, shifts, crafting… — time passes doing it, interruptible)
 * Queries   activities.current { entity }   activities.available { entity? }
 * Events    activities.completed { entity, activity, minutes, stoppedEarly }
 *
 * Travel convention: a journey in mode M runs activity `activity.travel.M` when
 * that definition exists (the world module sets it).
 */
import { z } from 'zod';
import type { ActivityDef } from '../../content/schema';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import { PRACTICE_MULTIPLIER } from '../../core/character-rules';
import type { Outcome } from '../../core/d20';
import type { GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const STEP_MINUTES = 15; // granularity of "until full" checks
/** Clock step while an activity runs: weather and exposure are re-evaluated every hour. */
const CHUNK_MINUTES = 60;
const MAX_MINUTES = 24 * 60;
export const FULL_ENOUGH = 98;

/** Something demands the player's attention (a scene began, a fight started): stop what they are doing. */
const interrupted = (ctx: QueryContext) =>
  (ctx.hasQuery('story.active') && !!ctx.query('story.active')) || (ctx.hasQuery('combat.active') && !!ctx.query('combat.active'));

export interface AvailableActivity {
  id: string;
  name_key: string;
  durations: number[];
  anyDuration: boolean;
  untilFull: { need: string; maxMinutes: number; label_key: string } | null;
  available: boolean;
  /** Why it cannot start now (string key + params), when unavailable. */
  reason: { key: string; params?: Record<string, string | number> } | null;
  /** The check rolled at the start, if any (shown before choosing). */
  check: { attribute: string; skill: string | null; dc: number; label_key: string } | null;
  /** The skill practised, if any. */
  practice: { skill: string; xp_per_hour: number } | null;
  /** Starting it begins a fight. */
  encounter: boolean;
}

export interface PerformResult {
  minutes: number;
  stoppedEarly: boolean;
  done_key: string;
  check: unknown | null;
  outcome_key: string | null;
  mishap_key: string | null;
  practice: { skill: string; gained: number; level: number; improved: boolean; capped: boolean } | null;
  /** Set when the activity started a fight. */
  combat?: string;
}

function current(db: SqlDb, entity: string) {
  return db.get<{ activity_id: string; started_at: number }>('SELECT activity_id, started_at FROM entity_activity WHERE entity_id = ?', [entity]);
}

function needValue(ctx: QueryContext, entity: string, need: string): { value: number; enabled: boolean } | undefined {
  if (!ctx.hasQuery('needs.of')) return undefined;
  return ctx.query<{ id: string; value: number; enabled: boolean }[]>('needs.of', { entity }).find((n) => n.id === need);
}

/** Check whether `entity` can start `def` now. Returns null or a reason. */
function blocker(ctx: QueryContext, entity: string, def: ActivityDef): AvailableActivity['reason'] | 'not_here' {
  if (def.location_tags.length) {
    const here = ctx.query<{ location: { tags: string[] } }>('world.here', { entity });
    if (!def.location_tags.some((t) => here.location.tags.includes(t))) return 'not_here';
  }
  if (def.hours.length) {
    const hour = ctx.query<{ hour: number }>('clock.now').hour;
    if (!def.hours.some((w) => hour >= w.from && hour < w.to)) {
      return { key: def.hours_key ?? 'ui.activity.not_now', params: { hours: def.hours.map((w) => `${String(w.from).padStart(2, '0')}:00–${String(w.to).padStart(2, '0')}:00`).join(', ') } };
    }
  }
  if (def.refuse_if_above) {
    const n = needValue(ctx, entity, def.refuse_if_above.need);
    if (n && n.enabled && n.value >= def.refuse_if_above.value) return { key: def.refuse_if_above.reason_key };
  }
  if (def.requires_home && entity === PLAYER && ctx.hasQuery('housing.may_rest') && !ctx.query<{ allowed: boolean }>('housing.may_rest', { entity }).allowed) return { key: 'housing.not_your_bed' };
  if ((def.check || def.practice) && ctx.hasQuery('character.sheet') && !ctx.query('character.sheet', { entity })) return { key: 'ui.activity.needs_character' };
  return null;
}

export const activitiesModule: GameModule = {
  id: 'activities',
  dependsOn: ['world', 'needs', 'character', 'dice'],
  ownsTables: ['entity_activity'],

  install(api) {
    const defOf = (id: string) => {
      const d = api.content.get('activity', id);
      if (!d) throw new GameError('NOT_FOUND', `Unknown activity "${id}"`);
      return d;
    };

    api.query('activities.current', (ctx, args: { entity: string }) => {
      const c = current(ctx.db, args.entity);
      return c ? { activityId: c.activity_id, startedAt: c.started_at } : null;
    });

    api.query('activities.available', (ctx, args?: { entity?: string }): AvailableActivity[] => {
      const entity = args?.entity ?? PLAYER;
      const out: AvailableActivity[] = [];
      for (const def of api.content.list('activity')) {
        if (!def.player_selectable) continue;
        const b = blocker(ctx, entity, def);
        if (b === 'not_here') continue; // meaningless here: hidden, not greyed out
        const target = def.until_full ? needValue(ctx, entity, def.until_full.need) : undefined;
        out.push({
          id: def.id,
          name_key: def.name_key,
          durations: def.durations,
          anyDuration: def.any_duration,
          untilFull: def.until_full && target?.enabled ? { need: def.until_full.need, maxMinutes: def.until_full.max_minutes, label_key: def.until_full.label_key } : null,
          available: b === null,
          reason: b,
          check: def.check ? { attribute: def.check.attribute, skill: def.check.skill ?? null, dc: def.check.dc, label_key: def.check.label_key } : null,
          practice: def.practice ? { skill: def.practice.skill, xp_per_hour: def.practice.xp_per_hour } : null,
          encounter: !!def.starts_encounter,
        });
      }
      return out;
    });

    api.command({
      type: 'activities.perform',
      owner: 'activities',
      schema: z.strictObject({ activity: z.string(), minutes: z.number().int().min(1).max(MAX_MINUTES).optional(), untilFull: z.boolean().optional() }),
      validate(ctx, p) {
        const def = api.content.get('activity', p.activity);
        if (!def || !def.player_selectable) return `Unknown activity "${p.activity}"`;
        if (current(ctx.db, PLAYER)) return 'Already busy';
        const b = blocker(ctx, PLAYER, def);
        if (b === 'not_here') return 'Not possible here';
        if (b) return b.key;
        if (p.untilFull) {
          if (!def.until_full) return 'This cannot be done "until full"';
          const n = needValue(ctx, PLAYER, def.until_full.need);
          if (!n?.enabled) return 'That need is switched off in this world';
          return null;
        }
        if (def.starts_encounter) return null;
        if (p.minutes === undefined) return 'Choose a duration';
        if (!def.any_duration && !def.durations.includes(p.minutes)) return `Duration must be one of ${def.durations.join(', ')} minutes`;
        return null;
      },
      execute(ctx, p): PerformResult {
        const def = defOf(p.activity);
        if (def.starts_encounter) {
          // Some activities are a fight (e.g. challenging the training construct).
          const r = ctx.dispatch<{ combat: string }>('combat.start', { encounter: def.starts_encounter });
          return { minutes: 0, stoppedEarly: false, done_key: def.done_key!, check: null, outcome_key: null, mishap_key: null, practice: null, combat: r.combat };
        }
        // 1. The check is rolled as the attempt begins; a critical failure has its mishap at once.
        let check: { outcome: Outcome } | null = null;
        let mishap_key: string | null = null;
        if (def.check) {
          check = ctx.dispatch<{ outcome: Outcome }>('dice.check', { entity: PLAYER, attribute: def.check.attribute, ...(def.check.skill ? { skill: def.check.skill } : {}), dc: def.check.dc, label_key: def.check.label_key });
          if (check.outcome === 'critical_failure' && def.mishap) {
            for (const [need, delta] of Object.entries(def.mishap.need_deltas)) ctx.dispatch('needs.adjust', { entity: PLAYER, need, delta, reason: def.id });
            mishap_key = def.mishap.text_key;
          }
        }
        ctx.db.run('INSERT INTO entity_activity (entity_id, activity_id, started_at) VALUES (?, ?, ?)', [PLAYER, def.id, ctx.worldMinute()]);
        let spent = 0;
        let stoppedEarly = false;
        if (p.untilFull) {
          const { need, max_minutes } = def.until_full!;
          while (spent < max_minutes) {
            if ((needValue(ctx, PLAYER, need)?.value ?? 100) >= FULL_ENOUGH) { stoppedEarly = spent < max_minutes; break; }
            const step = Math.min(STEP_MINUTES, max_minutes - spent);
            ctx.dispatch('clock.advance', { minutes: step, reason: def.id });
            spent += step;
            if (interrupted(ctx)) { stoppedEarly = true; break; }
          }
        } else {
          for (let left = p.minutes!; left > 0; left -= CHUNK_MINUTES) {
            const step = Math.min(left, CHUNK_MINUTES);
            ctx.dispatch('clock.advance', { minutes: step, reason: def.id });
            spent += step;
            if (interrupted(ctx) && left > step) { stoppedEarly = true; break; }
          }
        }
        ctx.db.run('DELETE FROM entity_activity WHERE entity_id = ?', [PLAYER]);
        // 2. Practice: experience for the time spent, scaled by how the attempt went.
        let practice: PerformResult['practice'] = null;
        if (def.practice && spent > 0) {
          const mult = check ? PRACTICE_MULTIPLIER[check.outcome] : 1;
          const r = ctx.dispatch<{ gained: number; level: number; improved: boolean; capped: boolean }>('character.practice', {
            entity: PLAYER, skill: def.practice.skill, xp: Math.round(def.practice.xp_per_hour * (spent / 60) * mult * 100) / 100, source: 'self',
          });
          practice = { skill: def.practice.skill, ...r };
        }
        ctx.emit({ type: 'activities.completed', payload: { entity: PLAYER, activity: def.id, minutes: spent, stoppedEarly, outcome: check?.outcome ?? null }, entityIds: [PLAYER, def.id] });
        return { minutes: spent, stoppedEarly, done_key: def.done_key!, check, outcome_key: check ? def.outcome_keys?.[check.outcome] ?? null : null, mishap_key, practice };
      },
    });

    api.command({
      type: 'activities.set',
      owner: 'activities',
      unlogged: true, // NPC routine changes many times a day; the action log is for meaningful actions
      schema: z.strictObject({ entity: z.string(), activity: z.string() }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : api.content.get('activity', p.activity) ? null : `Unknown activity "${p.activity}"`),
      execute(ctx, p) {
        const prev = current(ctx.db, p.entity)?.activity_id ?? null;
        ctx.db.run('INSERT INTO entity_activity (entity_id, activity_id, started_at) VALUES (?, ?, ?) ON CONFLICT(entity_id) DO UPDATE SET activity_id = excluded.activity_id, started_at = excluded.started_at', [p.entity, p.activity, ctx.worldMinute()]);
        return { previous: prev };
      },
    });

    /**
     * For other modules' timed actions (a class, a work shift, a recipe): the player does `activity`
     * for up to `minutes` — its need rates apply, time passes hour by hour, and a scene or a fight stops it.
     */
    api.command({
      type: 'activities.spend',
      owner: 'activities',
      unlogged: true,
      schema: z.strictObject({ activity: z.string(), minutes: z.number().int().min(1).max(MAX_MINUTES) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : !api.content.get('activity', p.activity) ? `Unknown activity "${p.activity}"` : current(ctx.db, PLAYER) ? 'Already busy' : null),
      execute(ctx, p) {
        ctx.db.run('INSERT INTO entity_activity (entity_id, activity_id, started_at) VALUES (?, ?, ?)', [PLAYER, p.activity, ctx.worldMinute()]);
        let spent = 0;
        let stoppedEarly = false;
        for (let left = p.minutes; left > 0; left -= CHUNK_MINUTES) {
          const step = Math.min(left, CHUNK_MINUTES);
          ctx.dispatch('clock.advance', { minutes: step, reason: p.activity });
          spent += step;
          if (interrupted(ctx) && left > step) { stoppedEarly = true; break; }
        }
        ctx.db.run('DELETE FROM entity_activity WHERE entity_id = ?', [PLAYER]);
        return { minutes: spent, stoppedEarly };
      },
    });

    api.command({
      type: 'activities.clear',
      owner: 'activities',
      unlogged: true,
      schema: z.strictObject({ entity: z.string() }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) {
        ctx.db.run('DELETE FROM entity_activity WHERE entity_id = ?', [p.entity]);
        return null;
      },
    });
  },

  verify(ctx) {
    // The player's activity only exists inside an action; a committed one means an action leaked state.
    // (NPC activities persist: they are what an NPC is doing between player actions.)
    const problems = ctx.db.all<{ activity_id: string }>('SELECT activity_id FROM entity_activity WHERE entity_id = ?', [PLAYER])
      .map((r) => `player is stuck in activity ${r.activity_id}`);
    for (const r of ctx.db.all<{ entity_id: string; activity_id: string }>('SELECT entity_id, activity_id FROM entity_activity')) {
      if (!ctx.content.get('activity', r.activity_id)) problems.push(`${r.entity_id} is doing unknown activity ${r.activity_id}`);
    }
    return problems;
  },
};
