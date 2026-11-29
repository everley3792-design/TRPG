import type { CalendarDef } from '../kernel/content/schema';
import type { ClockNow } from '../kernel/modules/clock/clock.module';
import type { Translate } from './i18n';

export const pad2 = (n: number) => String(n).padStart(2, '0');

export function formatTime(c: ClockNow): string {
  return `${pad2(c.hour)}:${pad2(c.minute)}`;
}

export function formatDate(t: Translate, cal: CalendarDef, c: ClockNow): string {
  const weekday = cal.weekdays[c.weekdayIndex];
  const season = cal.seasons[c.seasonIndex];
  return t('calendar.date_format', {
    weekday: weekday ? t(weekday.name_key) : c.weekdayId,
    season: season ? t(season.name_key) : c.seasonId,
    day: c.dayOfSeason,
    year: c.year,
    era: t(cal.era_key),
  });
}

export function formatDuration(seconds: number): string {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  return h ? `${h}h ${pad2(m)}m` : `${m}m ${pad2(seconds % 60)}s`;
}

export function formatRealTime(iso: string, locale: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

/** Localised duration from minutes: "45 min", "8 h", "7 h 45 min". */
export function formatMinutes(t: Translate, minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  if (!h) return t('ui.duration.minutes', { m });
  return m ? t('ui.duration.hours_minutes', { h, m }) : t('ui.duration.hours', { h });
}
