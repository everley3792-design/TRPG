import type { Migration } from '../migrator';

/** Schema 2 — positions and location knowledge (owner: world). */
export const migration0002: Migration = {
  version: 2,
  name: 'world_locations',
  up: `
    -- owner: world — authoritative position of every entity that has one (player, NPCs, companions)
    CREATE TABLE entity_locations (
      entity_id    TEXT PRIMARY KEY,
      location_id  TEXT NOT NULL,
      since_minute INTEGER NOT NULL
    );
    CREATE INDEX idx_entity_locations_location ON entity_locations(location_id);

    -- owner: world — what each entity knows about places. Known-by-default locations
    -- only get a row once visited; hidden ones get a row when discovered.
    CREATE TABLE location_knowledge (
      entity_id     TEXT NOT NULL,
      location_id   TEXT NOT NULL,
      discovered_at INTEGER NOT NULL,
      first_visit   INTEGER,
      last_visit    INTEGER,
      visit_count   INTEGER NOT NULL DEFAULT 0 CHECK (visit_count >= 0),
      PRIMARY KEY (entity_id, location_id)
    );
  `,
};
