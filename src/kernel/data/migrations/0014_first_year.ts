import type { Migration } from '../migrator';

/** Schema 14 — the first year: stress, tuition and scholarships, rent shared with a housemate. */
export const migration0014: Migration = {
  version: 14,
  name: 'first_year',
  up: `
    -- owner: wellbeing — the player's stress (0–100)
    CREATE TABLE wellbeing (entity_id TEXT PRIMARY KEY, stress REAL NOT NULL, updated_at INTEGER NOT NULL);
    -- owner: academy — fees per term; the first term is covered by the Founders' Bursary
    CREATE TABLE tuition (term INTEGER PRIMARY KEY, due INTEGER NOT NULL, paid INTEGER NOT NULL DEFAULT 0, scholarship TEXT, created_at INTEGER NOT NULL);
    -- owner: housing — a housemate who pays half the rent
    ALTER TABLE households ADD COLUMN shares_rent INTEGER NOT NULL DEFAULT 0;
  `,
};
