/**
 * Work module — employment and trade (GDD Part 12). Sole owner of `employment`.
 *
 * Apply where the work is (some jobs want a skill level, the employer's
 * regard or a faction's standing). A shift is worked at the job's place
 * during one of its windows, until the window closes: the check (shown)
 * decides pay — a good shift earns up to half again, a bad one is docked —
 * and every shift is practice. Performance accumulates; consistently bad work
 * gets you dismissed. Employers come to like reliable people; good work
 * raises the job's faction.
 *
 * A market stall (locations tagged `market_stalls`, 08–16) is the first
 * business: three hours selling your own goods to passers-by at better than
 * shop prices, if you can talk.
 *
 * Missing scheduled shifts counts against you: three missed since the last
 * one worked and you are let go.
 *
 * Commands  work.apply / work.quit / work.shift { job }   work.stall { items[{item, quantity}] }   (player)
 * Queries   work.jobs  work.here  work.holds { job }
 * Events    work.hired / work.quit / work.dismissed { job }  work.shift_worked { job, pay, outcome }  work.stall_sold { copper }
 */
import { z } from 'zod';
import type { CalendarDef, JobDef } from '../../content/schema';
import { metrics, toWorldDate } from '../../core/calendar';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const MAX_JOBS = 2;
const PAY: Record<string, number> = { critical_success: 1.5, success: 1.25, partial: 1, failure: 0.75, critical_failure: 0.5 };
const PERF: Record<string, number> = { critical_success: 2, success: 1, partial: 0.25, failure: -1, critical_failure: -2 };
const DISMISS_BELOW = -4;
interface Now { hour: number; minute: number; weekdayId: string; dayIndex: number }
const now = (ctx: QueryContext) => ctx.query<Now>('clock.now');
const here = (ctx: QueryContext) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId ?? null;
const skillLevel = (ctx: QueryContext, skill: string) => ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === skill)?.level ?? 0;
const row = (ctx: QueryContext, job: string) => ctx.db.get<{ status: string; shifts: number; earned: number; performance: number; last_shift_day: number | null }>('SELECT * FROM employment WHERE job_id = ?', [job]);

function shiftNow(ctx: QueryContext, j: JobDef): { left: number; index: number } | null {
  const n = now(ctx);
  const i = j.shifts.findIndex((s) => (!s.weekdays.length || s.weekdays.includes(n.weekdayId)) && n.hour >= s.from && n.hour < s.to);
  return i < 0 ? null : { left: (j.shifts[i]!.to - n.hour) * 60 - n.minute, index: i };
}
function eligibility(ctx: QueryContext, j: JobDef): string | null {
  if (!ctx.query('character.sheet')) return 'ui.activity.needs_character';
  const r = j.requires;
  if (!r) return null;
  if (r.skill && skillLevel(ctx, r.skill) < r.level) return 'work.needs_skill';
  if (r.regard !== undefined && j.employer && ctx.query<{ values: { affection: number } }>('relationships.get', { from: j.employer, to: PLAYER }).values.affection < r.regard) return 'work.needs_regard';
  if (r.reputation && ctx.hasQuery('factions.reputation') && ctx.query<number>('factions.reputation', { faction: r.reputation.faction }) < r.reputation.min) return 'work.needs_reputation';
  return null;
}

export const workModule: GameModule = {
  id: 'work',
  dependsOn: ['clock', 'world', 'character', 'dice', 'activities', 'inventory', 'relationships'],
  ownsTables: ['employment'],
  install(api) {
    const job = (id: string) => api.content.get('job', id);
    const employed = (ctx: QueryContext, id: string) => row(ctx, id)?.status === 'employed';

    api.query('work.holds', (ctx, a: { job: string }) => employed(ctx, a.job));
    api.query('work.jobs', (ctx) => api.content.list('job').map((j) => {
      const r = row(ctx, j.id);
      return { id: j.id, name_key: j.name_key, description_key: j.description_key, employer: j.employer ?? null, location: j.location, shifts: j.shifts, wage: j.wage, skill: j.skill,
        status: r?.status ?? null, shifts_worked: r?.shifts ?? 0, earned: r?.earned ?? 0, performance: r?.performance ?? 0, blocked: eligibility(ctx, j) };
    }));
    api.query('work.here', (ctx) => api.content.list('job').filter((j) => j.location === here(ctx)).map((j) => {
      const s = shiftNow(ctx, j);
      return { id: j.id, name_key: j.name_key, employed: employed(ctx, j.id), wage: j.wage, shift: s, workedToday: row(ctx, j.id)?.last_shift_day === now(ctx).dayIndex, blocked: eligibility(ctx, j) };
    }));

    const jobArg = z.strictObject({ job: z.string() });
    api.command({
      type: 'work.apply', owner: 'work', schema: jobArg,
      validate(ctx, p) {
        const j = job(p.job);
        if (!j) return 'work.no_such_job';
        if (employed(ctx, j.id)) return 'work.already_employed';
        if (row(ctx, j.id)?.status === 'dismissed') return 'work.dismissed_before';
        if (here(ctx) !== j.location) return 'academy.wrong_place';
        if (ctx.db.get<{ n: number }>("SELECT count(*) AS n FROM employment WHERE status = 'employed'")!.n >= MAX_JOBS) return 'work.too_many_jobs';
        return eligibility(ctx, j);
      },
      execute(ctx, p) {
        ctx.db.run("INSERT INTO employment (job_id, status, hired_at) VALUES (?, 'employed', ?) ON CONFLICT(job_id) DO UPDATE SET status = 'employed', hired_at = excluded.hired_at, performance = 0", [p.job, ctx.worldMinute()]);
        ctx.emit({ type: 'work.hired', payload: { job: p.job }, entityIds: [PLAYER, p.job] });
        return null;
      },
    });
    api.command({
      type: 'work.quit', owner: 'work', schema: jobArg,
      validate: (ctx, p) => (employed(ctx, p.job) ? null : 'work.not_employed'),
      execute(ctx, p) {
        ctx.db.run("UPDATE employment SET status = 'quit' WHERE job_id = ?", [p.job]);
        ctx.emit({ type: 'work.quit', payload: { job: p.job }, entityIds: [PLAYER, p.job] });
        return null;
      },
    });

    api.command({
      type: 'work.shift', owner: 'work', schema: jobArg,
      validate(ctx, p) {
        const j = job(p.job);
        if (!j || !employed(ctx, j.id)) return 'work.not_employed';
        if (here(ctx) !== j.location) return 'academy.wrong_place';
        const s = shiftNow(ctx, j);
        if (!s) return 'work.no_shift_now';
        if (s.left < 30) return 'work.shift_ending';
        return row(ctx, j.id)!.last_shift_day === now(ctx).dayIndex ? 'work.worked_today' : null;
      },
      execute(ctx, p) {
        const j = job(p.job)!;
        const s = shiftNow(ctx, j)!;
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: j.attribute, skill: j.skill, dc: j.dc, label_key: 'work.check.shift' });
        const spent = ctx.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.spend', { activity: 'activity.work.shift', minutes: s.left });
        const pay = Math.max(1, Math.round(j.wage * (spent.minutes / 60) * PAY[chk.outcome]!));
        ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: pay, reason: `wage:${j.id}` });
        const practice = ctx.dispatch<{ gained: number; level: number; improved: boolean }>('character.practice', { entity: PLAYER, skill: j.skill, xp: Math.round(10 * (spent.minutes / 60) * 100) / 100, source: 'self' });
        const perf = (row(ctx, j.id)!.performance ?? 0) + PERF[chk.outcome]!;
        ctx.db.run('UPDATE employment SET shifts = shifts + 1, earned = earned + ?, performance = ?, last_shift_day = ?, missed = 0 WHERE job_id = ?', [pay, perf, now(ctx).dayIndex, j.id]);
        if (j.employer && PERF[chk.outcome]! > 0) ctx.dispatch('relationships.adjust', { from: j.employer, to: PLAYER, deltas: { affection: 1, trust: 1, respect: PERF[chk.outcome]!, familiarity: 2 }, reason: `shift:${j.id}` });
        if (j.faction && ctx.content.get('faction', j.faction)) ctx.dispatch('factions.adjust', { faction: j.faction, delta: PERF[chk.outcome]! * 0.5, reason: `shift:${j.id}` });
        let dismissed = false;
        if (perf <= DISMISS_BELOW) {
          ctx.db.run("UPDATE employment SET status = 'dismissed' WHERE job_id = ?", [j.id]);
          if (j.employer) ctx.dispatch('relationships.adjust', { from: j.employer, to: PLAYER, deltas: { respect: -5, trust: -5 }, reason: `dismissed:${j.id}` });
          ctx.emit({ type: 'work.dismissed', payload: { job: j.id }, entityIds: [PLAYER, j.id] });
          dismissed = true;
        }
        ctx.emit({ type: 'work.shift_worked', payload: { job: j.id, pay, outcome: chk.outcome }, entityIds: [PLAYER, j.id] });
        return { check: chk, minutes: spent.minutes, stoppedEarly: spent.stoppedEarly, pay, practice: { skill: j.skill, ...practice }, dismissed };
      },
    });

    // ── market stall ──
    const STALL_RATE: Record<string, number> = { critical_success: 1.5, success: 1.3, partial: 1.1, failure: 0.9, critical_failure: 0.7 };
    api.command({
      type: 'work.stall', owner: 'work',
      schema: z.strictObject({ items: z.array(z.strictObject({ item: z.string(), quantity: z.number().int().min(1).max(99) })).min(1).max(12) }),
      validate(ctx, p) {
        const loc = here(ctx);
        if (!loc || !ctx.content.get('location', loc)?.tags.includes('market_stalls')) return 'academy.wrong_place';
        const h = now(ctx).hour;
        if (h < 8 || h >= 13) return 'work.stall_hours';
        if (!ctx.query('character.sheet')) return 'ui.activity.needs_character';
        for (const s of p.items) {
          const it = api.content.get('item', s.item);
          if (!it || it.bound || it.value <= 0) return 'shops.not_interested';
          if (ctx.query<number>('inventory.count', { entity: PLAYER, item: s.item }) < s.quantity) return 'You do not have that many';
        }
        return null;
      },
      execute(ctx, p) {
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: 'cha', skill: 'skill.negotiation', dc: 12, label_key: 'work.check.stall' });
        ctx.dispatch('activities.spend', { activity: 'activity.work.stall', minutes: 180 });
        // More people at the market, more buyers (up to +30 %).
        const loc = here(ctx)!;
        const crowd = ctx.query<string[]>('world.occupants', { location: loc }).filter((e) => !!ctx.content.get('npc', e)).length;
        const demand = 1 + Math.min(0.3, 0.05 * crowd);
        let copper = 0;
        for (const s of p.items) {
          const it = api.content.get('item', s.item)!;
          ctx.dispatch('inventory.take', { entity: PLAYER, item: s.item, quantity: s.quantity });
          copper += Math.round(it.value * STALL_RATE[chk.outcome]! * demand * s.quantity);
        }
        if (copper) ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: copper, reason: 'stall' });
        ctx.dispatch('character.practice', { entity: PLAYER, skill: 'skill.negotiation', xp: 15, source: 'self' });
        if (ctx.content.get('faction', 'faction.seamist')) ctx.dispatch('factions.adjust', { faction: 'faction.seamist', delta: 1, reason: 'stall' });
        ctx.emit({ type: 'work.stall_sold', payload: { copper, outcome: chk.outcome }, entityIds: [PLAYER] });
        return { check: chk, copper };
      },
    });

    // Yesterday's shifts not worked.
    api.on('time.day_started', (ctx) => {
      const cal = ctx.query<CalendarDef>('clock.calendar');
      const day = metrics(cal).minutesPerDay;
      const yesterday = Math.floor(ctx.worldMinute() / day) - 1;
      if (yesterday < 0) return;
      const weekday = toWorldDate(cal, yesterday * day).weekdayId;
      for (const e of ctx.db.all<{ job_id: string; hired_at: number; last_shift_day: number | null; missed: number }>("SELECT job_id, hired_at, last_shift_day, missed FROM employment WHERE status = 'employed'")) {
        const j = job(e.job_id);
        if (!j || e.hired_at >= yesterday * day || e.last_shift_day === yesterday) continue;
        if (!j.shifts.some((s) => !s.weekdays.length || s.weekdays.includes(weekday))) continue;
        const missed = e.missed + 1;
        ctx.db.run('UPDATE employment SET missed = ?, performance = performance - 1 WHERE job_id = ?', [missed, j.id]);
        if (missed >= 3) {
          ctx.db.run("UPDATE employment SET status = 'dismissed' WHERE job_id = ?", [j.id]);
          if (j.employer) ctx.dispatch('relationships.adjust', { from: j.employer, to: PLAYER, deltas: { respect: -4, trust: -4 }, reason: `absent:${j.id}` });
          ctx.emit({ type: 'work.dismissed', payload: { job: j.id, reason: 'absent' }, entityIds: [PLAYER, j.id] });
        }
      }
    }, { order: 46 });
  },
};
