import type { Migration } from '../migrator';

/** Schema 5 — NPC simulation state and need-tracking modes. */
export const migration0005: Migration = {
  version: 5,
  name: 'npcs',
  up: `
    -- owner: needs — how each entity's needs are simulated
    --   detailed: updated on every time.advanced (player, nearby and important NPCs)
    --   abstract: integrated over the entity's routine at least daily (needs.integrate)
    CREATE TABLE need_entities (
      entity_id TEXT PRIMARY KEY,
      mode      TEXT NOT NULL CHECK (mode IN ('detailed', 'abstract'))
    );
    INSERT INTO need_entities (entity_id, mode) SELECT DISTINCT entity_id, 'detailed' FROM entity_needs;

    -- owner: npcs — simulation level, current schedule block, and the journey in progress
    CREATE TABLE npc_state (
      npc_id     TEXT PRIMARY KEY,
      level      INTEGER NOT NULL CHECK (level BETWEEN 1 AND 4),
      block_key  TEXT NOT NULL,
      itinerary  TEXT,
      updated_at INTEGER NOT NULL
    );
  `,
};
