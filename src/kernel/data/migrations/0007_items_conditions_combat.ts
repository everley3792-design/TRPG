import type { Migration } from '../migrator';

/** Schema 7 — money, items, equipment, shops, conditions, vitals and progression, combat. */
export const migration0007: Migration = {
  version: 7,
  name: 'items_conditions_combat',
  up: `
    -- owner: inventory
    CREATE TABLE wallets (entity_id TEXT PRIMARY KEY, copper INTEGER NOT NULL CHECK (copper >= 0));
    CREATE TABLE inventory_entries (
      entity_id TEXT NOT NULL, item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK (quantity > 0),
      PRIMARY KEY (entity_id, item_id)
    );
    CREATE TABLE equipment (entity_id TEXT NOT NULL, slot TEXT NOT NULL, item_id TEXT NOT NULL, PRIMARY KEY (entity_id, slot));

    -- owner: shops
    CREATE TABLE shop_stock (shop_id TEXT NOT NULL, item_id TEXT NOT NULL, quantity INTEGER NOT NULL CHECK (quantity >= 0), PRIMARY KEY (shop_id, item_id));
    CREATE TABLE shop_state (shop_id TEXT PRIMARY KEY, funds INTEGER NOT NULL CHECK (funds >= 0), restocked_day INTEGER NOT NULL);

    -- owner: conditions — persistent conditions (combat-only ones live in the combat state)
    CREATE TABLE entity_conditions (
      entity_id TEXT NOT NULL, condition_id TEXT NOT NULL,
      applied_at INTEGER NOT NULL, expires_at INTEGER, source TEXT NOT NULL,
      PRIMARY KEY (entity_id, condition_id)
    );

    -- owner: character — current hit points and stamina, adventure experience
    CREATE TABLE character_vitals (
      entity_id        TEXT PRIMARY KEY,
      hp               INTEGER NOT NULL CHECK (hp >= 0),
      sp               INTEGER NOT NULL CHECK (sp >= 0),
      experience       INTEGER NOT NULL CHECK (experience >= 0),
      level            INTEGER NOT NULL CHECK (level BETWEEN 1 AND 20),
      attribute_points INTEGER NOT NULL CHECK (attribute_points >= 0),
      dead             INTEGER NOT NULL DEFAULT 0 CHECK (dead IN (0, 1))
    );

    -- owner: combat
    CREATE TABLE combats (
      combat_id    TEXT PRIMARY KEY,
      encounter_id TEXT NOT NULL,
      status       TEXT NOT NULL CHECK (status IN ('active', 'won', 'lost', 'fled')),
      state        TEXT NOT NULL,
      started_at   INTEGER NOT NULL,
      ended_at     INTEGER
    );
    CREATE INDEX idx_combats_status ON combats(status);
  `,
};
