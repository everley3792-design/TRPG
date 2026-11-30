import type { Migration } from '../migrator';

/** Schema 13 — magic (Phase 10): the player's wellspring, corruption, the spell held in concentration, and cooldowns. */
export const migration0013: Migration = {
  version: 13,
  name: 'magic',
  up: `
    -- owner: magic — a missing row means a full wellspring (never drawn on)
    CREATE TABLE mana (entity_id TEXT PRIMARY KEY, mp REAL NOT NULL, corruption INTEGER NOT NULL DEFAULT 0, updated_at INTEGER NOT NULL, concentration TEXT);
    -- owner: magic
    CREATE TABLE spell_cooldowns (entity_id TEXT NOT NULL, spell_id TEXT NOT NULL, ready_at INTEGER NOT NULL, PRIMARY KEY (entity_id, spell_id));
  `,
};
