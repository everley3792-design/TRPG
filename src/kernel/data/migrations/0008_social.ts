import type { Migration } from '../migrator';

/** Schema 8 — knowledge, memories, relationships, social ties, NPC plans. */
export const migration0008: Migration = {
  version: 8,
  name: 'social',
  up: `
    -- owner: knowledge — what an entity knows (an NPC's name, their interests, …)
    CREATE TABLE knowledge (
      entity_id TEXT NOT NULL, key TEXT NOT NULL, value TEXT, learned_at INTEGER NOT NULL,
      PRIMARY KEY (entity_id, key)
    );

    -- owner: memory — structured event memories (GDD 8.4)
    CREATE TABLE memories (
      memory_id     TEXT PRIMARY KEY,
      owner_id      TEXT NOT NULL,
      created_at    INTEGER NOT NULL,
      type          TEXT NOT NULL,
      subject_id    TEXT,
      location_id   TEXT,
      importance    INTEGER NOT NULL CHECK (importance BETWEEN 0 AND 10),
      valence       INTEGER NOT NULL CHECK (valence BETWEEN -5 AND 5),
      text_key      TEXT NOT NULL,
      params        TEXT NOT NULL,
      persistence   TEXT NOT NULL CHECK (persistence IN ('lasting', 'fading')),
      source_memory TEXT,
      source_entity TEXT
    );
    CREATE INDEX idx_memories_owner_subject ON memories(owner_id, subject_id);
    CREATE INDEX idx_memories_source ON memories(source_memory);

    -- owner: relationships — directed: how from_id regards to_id
    CREATE TABLE relationships (
      from_id TEXT NOT NULL, to_id TEXT NOT NULL, variable TEXT NOT NULL,
      value REAL NOT NULL CHECK (value BETWEEN -100 AND 100), updated_at INTEGER NOT NULL,
      PRIMARY KEY (from_id, to_id, variable)
    );
    CREATE INDEX idx_relationships_to ON relationships(to_id);
    CREATE TABLE social_ties (a_id TEXT NOT NULL, b_id TEXT NOT NULL, type TEXT NOT NULL, since INTEGER NOT NULL, PRIMARY KEY (a_id, b_id, type));

    -- owner: npcs — the plan an NPC chose for its current schedule block (utility AI)
    ALTER TABLE npc_state ADD COLUMN plan_location TEXT;
    ALTER TABLE npc_state ADD COLUMN plan_activity TEXT;
    ALTER TABLE npc_state ADD COLUMN plan_started_at INTEGER;
    ALTER TABLE npc_state ADD COLUMN plan_reason TEXT;
  `,
};
