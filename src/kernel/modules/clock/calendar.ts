/**
 * Pure calendar arithmetic. World time is a single integer: minutes elapsed
 * since the world epoch. Everything else (hour, weekday, season, year) is
 * derived from it through a CalendarDef, so the calendar can be changed by
 * content or mods without touching any module that stores time.
 */
import type { CalendarDef } from '../../content/schema';

export interface WorldDate {
  minuteOfEpoch: number;
  year: number; // display year (epoch_year + yearIndex)
  yearIndex: number; // 0-based years since epoch
  seasonIndex: number;
  seasonId: string;
  dayOfSeason: number; // 1-based
  dayOfYear: number; // 1-based
  dayIndex: number; // 0-based days since epoch
  weekdayIndex: number;
  weekdayId: string;
  hour: number;
  minute: number;
}

export interface CalendarMetrics {
  minutesPerDay: number;
  daysPerYear: number;
  minutesPerYear: number;
}

export function metrics(cal: CalendarDef): CalendarMetrics {
  const minutesPerDay = cal.minutes_per_hour * cal.hours_per_day;
  const daysPerYear = cal.seasons.reduce((n, s) => n + s.days, 0);
  return { minutesPerDay, daysPerYear, minutesPerYear: minutesPerDay * daysPerYear };
}

export function toWorldDate(cal: CalendarDef, minuteOfEpoch: number): WorldDate {
  if (!Number.isSafeInteger(minuteOfEpoch) || minuteOfEpoch < 0) throw new RangeError(`Invalid world minute ${minuteOfEpoch}`);
  const m = metrics(cal);
  const dayIndex = Math.floor(minuteOfEpoch / m.minutesPerDay);
  const minuteOfDay = minuteOfEpoch - dayIndex * m.minutesPerDay;
  const yearIndex = Math.floor(dayIndex / m.daysPerYear);
  let dayInYear = dayIndex - yearIndex * m.daysPerYear; // 0-based
  let seasonIndex = 0;
  for (; seasonIndex < cal.seasons.length; seasonIndex++) {
    const len = cal.seasons[seasonIndex]!.days;
    if (dayInYear < len) break;
    dayInYear -= len;
  }
  const weekdayIndex = dayIndex % cal.weekdays.length;
  return {
    minuteOfEpoch,
    year: cal.epoch_year + yearIndex,
    yearIndex,
    seasonIndex,
    seasonId: cal.seasons[seasonIndex]!.id,
    dayOfSeason: dayInYear + 1,
    dayOfYear: dayIndex - yearIndex * m.daysPerYear + 1,
    dayIndex,
    weekdayIndex,
    weekdayId: cal.weekdays[weekdayIndex]!.id,
    hour: Math.floor(minuteOfDay / cal.minutes_per_hour),
    minute: minuteOfDay % cal.minutes_per_hour,
  };
}

/** Inverse of toWorldDate for (yearIndex, seasonIndex, dayOfSeason, hour, minute). */
export function fromParts(cal: CalendarDef, p: { yearIndex: number; seasonIndex: number; dayOfSeason: number; hour: number; minute: number }): number {
  const m = metrics(cal);
  if (p.seasonIndex < 0 || p.seasonIndex >= cal.seasons.length) throw new RangeError('season out of range');
  const season = cal.seasons[p.seasonIndex]!;
  if (p.dayOfSeason < 1 || p.dayOfSeason > season.days) throw new RangeError('day out of range');
  if (p.hour < 0 || p.hour >= cal.hours_per_day || p.minute < 0 || p.minute >= cal.minutes_per_hour) throw new RangeError('time out of range');
  const daysBefore = cal.seasons.slice(0, p.seasonIndex).reduce((n, s) => n + s.days, 0);
  const day = p.yearIndex * m.daysPerYear + daysBefore + (p.dayOfSeason - 1);
  return day * m.minutesPerDay + p.hour * cal.minutes_per_hour + p.minute;
}

/** Minutes from `minuteOfEpoch` until the next occurrence of hour:minute (strictly in the future). */
export function minutesUntil(cal: CalendarDef, minuteOfEpoch: number, hour: number, minute = 0): number {
  const m = metrics(cal);
  const target = hour * cal.minutes_per_hour + minute;
  const current = minuteOfEpoch % m.minutesPerDay;
  const delta = (target - current + m.minutesPerDay) % m.minutesPerDay;
  return delta === 0 ? m.minutesPerDay : delta;
}
