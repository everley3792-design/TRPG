import type { Migration } from '../migrator';

/** Schema 4 — weather per region (owner: weather). */
export const migration0004: Migration = {
  version: 4,
  name: 'weather',
  up: `
    CREATE TABLE region_weather (
      region_id    TEXT PRIMARY KEY,
      weather_id   TEXT NOT NULL,
      since_minute INTEGER NOT NULL,
      -- the day this region's temperature offset was rolled for, and the offset (°C)
      day_index    INTEGER NOT NULL,
      day_offset   REAL NOT NULL
    );
  `,
};
