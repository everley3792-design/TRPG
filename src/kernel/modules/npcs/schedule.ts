/** Pure schedule resolution: which block applies at a world minute, and when it ends. */
import type { CalendarDef, NpcDef, ScheduleDef } from '../../content/schema';
import { toWorldDate } from '../../core/calendar';

export interface ResolvedBlock {
  /** Unique per occurrence: day index + block (or gap) identity. */
  key: string;
  location: string;
  activity: string;
  start: number;
  end: number;
}

export function blockAt(cal: CalendarDef, schedule: ScheduleDef, npc: NpcDef, minute: number): ResolvedBlock {
  const d = toWorldDate(cal, minute);
  const mph = cal.minutes_per_hour;
  const dayStart = minute - (d.hour * mph + d.minute);
  const today = schedule.blocks
    .map((b, i) => ({ ...b, i }))
    .filter((b) => !b.days || b.days.includes(d.weekdayId))
    .sort((a, b) => a.from - b.from);
  const place = (p: string) => (p === 'home' ? npc.home : p);
  const hit = today.find((b) => d.hour >= b.from && d.hour < b.to);
  if (hit) {
    return { key: `${d.dayIndex}:${hit.i}`, location: place(hit.location), activity: hit.activity, start: dayStart + hit.from * mph, end: dayStart + Math.min(hit.to, cal.hours_per_day) * mph };
  }
  const gapFrom = Math.max(0, ...today.filter((b) => b.to <= d.hour).map((b) => b.to));
  const gapTo = Math.min(cal.hours_per_day, ...today.filter((b) => b.from > d.hour).map((b) => b.from));
  return { key: `${d.dayIndex}:gap${gapFrom}`, location: place(schedule.default.location), activity: schedule.default.activity, start: dayStart + gapFrom * mph, end: dayStart + gapTo * mph };
}

/**
 * The routine between two minutes as (activity, minutes) segments — used to
 * integrate abstract needs. `override` replaces the activity over a span (the
 * NPC's own plan for a block, which differs from the schedule's suggestion).
 */
export function routineSegments(cal: CalendarDef, schedule: ScheduleDef, npc: NpcDef, from: number, to: number, override?: { from: number; to: number; activity: string }): { activity: string; minutes: number }[] {
  const out: { activity: string; minutes: number }[] = [];
  const push = (activity: string, minutes: number) => {
    if (minutes <= 0) return;
    const last = out[out.length - 1];
    if (last && last.activity === activity) last.minutes += minutes;
    else out.push({ activity, minutes });
  };
  for (let t = from; t < to; ) {
    const b = blockAt(cal, schedule, npc, t);
    let end = Math.min(b.end, to);
    if (override && t < override.to && end > override.from) {
      const a = Math.max(t, override.from), z = Math.min(end, override.to);
      push(b.activity, a - t);
      push(override.activity, z - a);
      end = z; // continue from the end of the overridden span
    } else push(b.activity, end - t);
    t = end;
  }
  return out;
}
