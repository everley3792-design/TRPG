/**
 * Hooks module — declarative system extensions for mods (Phase 9, ADR-0015).
 * Sole owner of `hook_state`.
 *
 * A `hook` definition listens to one whitelisted domain event (HOOK_EVENTS),
 * optionally matches payload fields, checks story conditions, and applies
 * story effects through `story.apply`. That is the whole API: no mod code
 * runs, and a hook can do nothing an effect cannot.
 *
 * Guarantees:
 *  - hooks never trigger hooks: effects applied by a hook do not fire others
 *    (no loops, no cascades a mod author did not see);
 *  - `once` and `cooldown_days` are kept in the save; `chance` uses the
 *    seeded `hooks` stream, so a world replays the same;
 *  - a failing hook's effects roll back with it and are logged; the event
 *    that triggered it still happens.
 *
 * Queries  hooks.state { hook }   Events  hooks.fired { hook, on }
 */
import { metrics } from '../../core/calendar';
import { HOOK_EVENTS, type HookEvent } from '../../content/mod-schema';
import type { CalendarDef } from '../../content/schema';
import type { CommandContext, GameModule } from '../../runtime';

type State = { hook_id: string; fired: number; last_fired: number | null };

export const hooksModule: GameModule = {
  id: 'hooks',
  dependsOn: ['story'],
  ownsTables: ['hook_state'],

  install(api) {
    let applying = false;
    const state = (ctx: CommandContext, id: string) => ctx.db.get<State>('SELECT * FROM hook_state WHERE hook_id = ?', [id]);
    api.query('hooks.state', (ctx, a: { hook: string }) => ctx.db.get<State>('SELECT * FROM hook_state WHERE hook_id = ?', [a.hook]) ?? null);

    for (const type of Object.keys(HOOK_EVENTS) as HookEvent[]) {
      api.on(type, (ctx, ev) => {
        if (applying) return;
        const hooks = api.content.list('hook').filter((h) => h.on === type);
        if (!hooks.length) return;
        const payload = (ev.payload ?? {}) as Record<string, unknown>;
        const day = metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
        for (const h of [...hooks].sort((a, b) => a.id.localeCompare(b.id))) {
          if (!Object.entries(h.match).every(([k, v]) => payload[k] === v)) continue;
          const st = state(ctx, h.id);
          if (h.once && st && st.fired > 0) continue;
          if (h.cooldown_days && st?.last_fired !== null && st?.last_fired !== undefined && ctx.worldMinute() - st.last_fired < h.cooldown_days * day) continue;
          if (h.conditions && !ctx.query<boolean>('story.holds', { condition: h.conditions })) continue;
          if (h.chance < 1 && !ctx.rng('hooks').chance(h.chance)) continue;
          applying = true;
          try {
            ctx.dispatch('story.apply', { effects: h.effects });
          } catch (err) {
            // A nested command that fails rolls back its own changes (ADR-0007); the triggering event stands.
            ctx.log.warn('hook effects failed', { hook: h.id, error: err instanceof Error ? err.message : String(err) });
            continue;
          } finally { applying = false; }
          ctx.db.run('INSERT INTO hook_state (hook_id, fired, last_fired) VALUES (?, 1, ?) ON CONFLICT(hook_id) DO UPDATE SET fired = fired + 1, last_fired = excluded.last_fired', [h.id, ctx.worldMinute()]);
          ctx.emit({ type: 'hooks.fired', payload: { hook: h.id, on: type }, entityIds: [h.id] });
        }
      }, { order: 97 });
    }
  },
};
