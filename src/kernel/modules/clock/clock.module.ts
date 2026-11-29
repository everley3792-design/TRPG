/**
 * Clock module — sole owner of world time.
 *
 * Commands:  clock.advance { minutes, reason }
 * Queries:   clock.now → WorldDate & { calendarId }
 *            clock.calendar → CalendarDef
 * Events:    time.advanced { from, to, minutes, reason }
 *            time.day_started { dayIndex }          (dedupe: one per day, ever)
 *            time.season_started { yearIndex, seasonIndex }
 *            time.year_started { yearIndex }
 *
 * Boundary events are what the simulation pipeline (Phase 1) hangs daily and
 * seasonal processing on; dedupe keys guarantee a day can never be processed twice.
 */
import { z } from 'zod';
import type { CalendarDef } from '../../content/schema';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { GameModule } from '../../runtime';
import { metrics, toWorldDate, type WorldDate } from '../../core/calendar';

/**
 * Upper bound for a single advance. Simulation fidelity is the tick length
 * (systems evaluate state at the start of each tick), so longer skips must be
 * broken into steps. Gameplay ticks are far shorter: activities step hourly,
 * travel by leg.
 */
export const MAX_ADVANCE_MINUTES = 60 * 24;

export type ClockNow = WorldDate & { calendarId: string };

const advanceSchema = z.strictObject({
  minutes: z.number().int().min(1).max(MAX_ADVANCE_MINUTES),
  reason: z.string().min(1).max(80),
});

function readClock(db: SqlDb) {
  const row = db.get<{ minute: number; calendar_id: string }>('SELECT minute, calendar_id FROM world_clock WHERE id = 1');
  if (!row) throw new GameError('INVARIANT', 'world_clock row missing');
  return row;
}

export const clockModule: GameModule = {
  id: 'clock',
  dependsOn: ['session'],
  ownsTables: ['world_clock'],

  install(api) {
    api.provideTimeSource((db) => {
      const row = db.get<{ minute: number }>('SELECT minute FROM world_clock WHERE id = 1');
      return row?.minute ?? 0;
    });

    const calendarOf = (id: string): CalendarDef => {
      const cal = api.content.get('calendar', id);
      if (!cal) throw new GameError('CONTENT', `Calendar "${id}" is not loaded`);
      return cal;
    };

    api.query('clock.now', (ctx): ClockNow => {
      const row = readClock(ctx.db);
      return { ...toWorldDate(calendarOf(row.calendar_id), row.minute), calendarId: row.calendar_id };
    });

    api.query('clock.calendar', (ctx): CalendarDef => calendarOf(readClock(ctx.db).calendar_id));

    api.command({
      type: 'clock.advance',
      owner: 'clock',
      schema: advanceSchema,
      execute(ctx, { minutes, reason }) {
        const row = readClock(ctx.db);
        const cal = calendarOf(row.calendar_id);
        const from = row.minute;
        const to = from + minutes;
        if (!Number.isSafeInteger(to)) throw new GameError('LIMIT', 'World time overflow');
        ctx.db.run('UPDATE world_clock SET minute = ? WHERE id = 1', [to]);

        ctx.emit({ type: 'time.advanced', payload: { from, to, minutes, reason } });

        const { minutesPerDay } = metrics(cal);
        const firstNewDay = Math.floor(from / minutesPerDay) + 1;
        const lastDay = Math.floor(to / minutesPerDay);
        for (let day = firstNewDay; day <= lastDay; day++) {
          const d = toWorldDate(cal, day * minutesPerDay);
          ctx.emit({ type: 'time.day_started', payload: { dayIndex: day, date: d }, dedupeKey: `day:${day}` });
          if (d.dayOfSeason === 1) {
            ctx.emit({ type: 'time.season_started', payload: { yearIndex: d.yearIndex, seasonIndex: d.seasonIndex, seasonId: d.seasonId }, dedupeKey: `season:${d.yearIndex}:${d.seasonIndex}` });
            if (d.seasonIndex === 0) {
              ctx.emit({ type: 'time.year_started', payload: { yearIndex: d.yearIndex, year: d.year }, dedupeKey: `year:${d.yearIndex}` });
            }
          }
        }
        return { from, to };
      },
    });
  },

  initialize(ctx, setup) {
    const preset = ctx.content.get('world_preset', setup.presetId);
    if (!preset) throw new GameError('CONTENT', `World preset "${setup.presetId}" is not loaded`);
    ctx.db.run('INSERT INTO world_clock (id, minute, calendar_id) VALUES (1, ?, ?)', [preset.start_minute, preset.calendar]);
  },

  verify(ctx) {
    const problems: string[] = [];
    const rows = ctx.db.all<{ minute: number; calendar_id: string }>('SELECT minute, calendar_id FROM world_clock');
    if (rows.length !== 1) problems.push(`expected exactly one world_clock row, found ${rows.length}`);
    for (const r of rows) {
      if (!ctx.content.get('calendar', r.calendar_id)) problems.push(`calendar "${r.calendar_id}" used by this save is not loaded`);
      if (!Number.isSafeInteger(r.minute) || r.minute < 0) problems.push(`invalid world minute ${r.minute}`);
    }
    return problems;
  },
};
