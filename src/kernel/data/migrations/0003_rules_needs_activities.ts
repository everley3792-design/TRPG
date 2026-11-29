import type { Migration } from '../migrator';

/** Schema 3 — world rules, needs, current activity. */
export const migration0003: Migration = {
  version: 3,
  name: 'rules_needs_activities',
  up: `
    -- owner: rules — every rule's value is locked in when the world is created
    CREATE TABLE world_rules (
      rule_id    TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      changed_at INTEGER NOT NULL
    );

    -- owner: needs — 100 = fully satisfied, 0 = empty
    CREATE TABLE entity_needs (
      entity_id  TEXT NOT NULL,
      need_id    TEXT NOT NULL,
      value      REAL NOT NULL CHECK (value >= 0 AND value <= 100),
      state      TEXT NOT NULL CHECK (state IN ('ok', 'low', 'critical')),
      updated_at INTEGER NOT NULL,
      PRIMARY KEY (entity_id, need_id)
    );

    -- owner: activities — what an entity is doing right now (absent = idle)
    CREATE TABLE entity_activity (
      entity_id   TEXT PRIMARY KEY,
      activity_id TEXT NOT NULL,
      started_at  INTEGER NOT NULL
    );
  `,
};
