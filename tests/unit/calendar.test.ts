import { describe, expect, it } from 'vitest';
import { fromParts, metrics, minutesUntil, toWorldDate } from '../../src/kernel/modules/clock/calendar';
import { loadContent } from '../helpers';

const cal = loadContent().require('calendar', 'calendar.elyndra_mended_sky');

describe('calendar', () => {
  it('matches the design calendar: 24h, 7-day week, 4×30-day seasons, 120-day year', () => {
    expect(metrics(cal)).toEqual({ minutesPerDay: 1440, daysPerYear: 120, minutesPerYear: 172800 });
  });

  it('derives the epoch date', () => {
    const d = toWorldDate(cal, 0);
    expect(d).toMatchObject({ year: 1247, seasonId: 'season.kindling', dayOfSeason: 1, dayOfYear: 1, weekdayId: 'weekday.lumen', hour: 0, minute: 0 });
  });

  it('crosses season and year boundaries correctly', () => {
    expect(toWorldDate(cal, 30 * 1440 - 1)).toMatchObject({ seasonIndex: 0, dayOfSeason: 30, hour: 23, minute: 59 });
    expect(toWorldDate(cal, 30 * 1440)).toMatchObject({ seasonIndex: 1, dayOfSeason: 1, dayOfYear: 31 });
    expect(toWorldDate(cal, 120 * 1440)).toMatchObject({ year: 1248, yearIndex: 1, seasonIndex: 0, dayOfSeason: 1 });
    expect(toWorldDate(cal, 7 * 1440).weekdayIndex).toBe(0);
  });

  it('a four-year programme spans 480 days', () => {
    expect(toWorldDate(cal, 480 * 1440)).toMatchObject({ yearIndex: 4, dayOfYear: 1 });
  });

  it('round-trips through fromParts for many minutes', () => {
    for (let m = 0; m < 3 * 172800; m += 997) {
      const d = toWorldDate(cal, m);
      expect(fromParts(cal, { yearIndex: d.yearIndex, seasonIndex: d.seasonIndex, dayOfSeason: d.dayOfSeason, hour: d.hour, minute: d.minute })).toBe(m);
    }
  });

  it('computes minutes until a time of day, always strictly in the future', () => {
    expect(minutesUntil(cal, 5 * 60, 6)).toBe(60);
    expect(minutesUntil(cal, 6 * 60, 6)).toBe(1440);
    expect(minutesUntil(cal, 23 * 60, 6)).toBe(7 * 60);
  });

  it('rejects invalid input', () => {
    expect(() => toWorldDate(cal, -1)).toThrow();
    expect(() => fromParts(cal, { yearIndex: 0, seasonIndex: 4, dayOfSeason: 1, hour: 0, minute: 0 })).toThrow();
    expect(() => fromParts(cal, { yearIndex: 0, seasonIndex: 0, dayOfSeason: 31, hour: 0, minute: 0 })).toThrow();
  });
});
