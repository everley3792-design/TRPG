import type { Migration } from '../migrator';

/**
 * Schema 1 — kernel foundation.
 * Each table names its owning module; no other module may write to it
 * (enforced by tests/architecture/ownership.test.ts).
 */
export const migration0001: Migration = {
  version: 1,
  name: 'foundation',
  up: `
    -- owner: session
    CREATE TABLE save_metadata (
      key   TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    -- owner: session — content packs / mods (and their fingerprints) this world was built with
    CREATE TABLE content_lock (
      pack_id    TEXT PRIMARY KEY,
      version    TEXT NOT NULL,
      hash       TEXT NOT NULL,
      first_seen INTEGER NOT NULL,
      last_seen  INTEGER NOT NULL
    );

    -- owner: kernel — deterministic RNG stream states
    CREATE TABLE rng_streams (
      stream TEXT PRIMARY KEY,
      s0 INTEGER NOT NULL, s1 INTEGER NOT NULL, s2 INTEGER NOT NULL, s3 INTEGER NOT NULL
    );

    -- owner: kernel — monotonic, reproducible identifiers
    CREATE TABLE id_counters (
      prefix TEXT PRIMARY KEY,
      next   INTEGER NOT NULL CHECK (next >= 1)
    );

    -- owner: kernel — every accepted command
    CREATE TABLE action_log (
      seq            INTEGER PRIMARY KEY AUTOINCREMENT,
      action_id      TEXT NOT NULL UNIQUE,
      command        TEXT NOT NULL,
      actor          TEXT NOT NULL,
      source         TEXT NOT NULL,
      parent_action  TEXT,
      started_minute INTEGER NOT NULL,
      ended_minute   INTEGER NOT NULL,
      payload        TEXT NOT NULL,
      result         TEXT NOT NULL,
      rng_draws      INTEGER NOT NULL DEFAULT 0,
      event_count    INTEGER NOT NULL DEFAULT 0,
      status         TEXT NOT NULL CHECK (status IN ('ok', 'partial'))
    );
    CREATE INDEX idx_action_log_command ON action_log(command);
    CREATE INDEX idx_action_log_minute ON action_log(started_minute);

    -- owner: kernel — domain events emitted inside committed actions
    CREATE TABLE event_log (
      seq          INTEGER PRIMARY KEY AUTOINCREMENT,
      event_id     TEXT NOT NULL UNIQUE,
      type         TEXT NOT NULL,
      source       TEXT NOT NULL,
      action_id    TEXT NOT NULL,
      world_minute INTEGER NOT NULL,
      entity_ids   TEXT NOT NULL,
      payload      TEXT NOT NULL,
      dedupe_key   TEXT UNIQUE,
      depth        INTEGER NOT NULL,
      status       TEXT NOT NULL CHECK (status IN ('delivered', 'partial'))
    );
    CREATE INDEX idx_event_log_type ON event_log(type);
    CREATE INDEX idx_event_log_action ON event_log(action_id);

    -- owner: clock — single-row authoritative world time
    CREATE TABLE world_clock (
      id          INTEGER PRIMARY KEY CHECK (id = 1),
      minute      INTEGER NOT NULL CHECK (minute >= 0),
      calendar_id TEXT NOT NULL
    );

    -- owner: flags — typed, declared world flags (values stored as JSON)
    CREATE TABLE world_flags (
      flag_id    TEXT PRIMARY KEY,
      value      TEXT NOT NULL,
      updated_at INTEGER NOT NULL,
      updated_by TEXT NOT NULL
    );
  `,
};
