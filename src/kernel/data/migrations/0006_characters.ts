import type { Migration } from '../migrator';

/** Schema 6 — characters: identity, attributes, skills (owner: character). */
export const migration0006: Migration = {
  version: 6,
  name: 'characters',
  up: `
    CREATE TABLE characters (
      entity_id     TEXT PRIMARY KEY,
      name          TEXT NOT NULL,
      species_id    TEXT NOT NULL,
      background_id TEXT NOT NULL,
      age           INTEGER NOT NULL CHECK (age >= 0),
      -- legal adulthood is stated, never inferred from age or species (GDD 4.5)
      legal_adult   INTEGER NOT NULL CHECK (legal_adult IN (0, 1)),
      gender        TEXT NOT NULL,
      created_at    INTEGER NOT NULL
    );
    CREATE TABLE character_attributes (
      entity_id TEXT NOT NULL,
      attribute TEXT NOT NULL CHECK (attribute IN ('str', 'dex', 'con', 'int', 'wis', 'cha')),
      score     INTEGER NOT NULL CHECK (score BETWEEN 1 AND 20),
      PRIMARY KEY (entity_id, attribute)
    );
    CREATE TABLE character_skills (
      entity_id TEXT NOT NULL,
      skill_id  TEXT NOT NULL,
      level     INTEGER NOT NULL CHECK (level BETWEEN 0 AND 5),
      xp        REAL NOT NULL CHECK (xp >= 0),
      PRIMARY KEY (entity_id, skill_id)
    );
  `,
};
