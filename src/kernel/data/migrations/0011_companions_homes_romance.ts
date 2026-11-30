import type { Migration } from '../migrator';

/** Schema 11 — companions, owned homes and households, qualifications, missed shifts, romance. */
export const migration0011: Migration = {
  version: 11,
  name: 'companions_homes_romance',
  up: `
    -- owner: party — NPCs travelling (and fighting) with the player
    CREATE TABLE party_members (npc_id TEXT PRIMARY KEY, joined_at INTEGER NOT NULL);

    -- owner: housing — who lives with the player, and where
    CREATE TABLE households (npc_id TEXT PRIMARY KEY, residence_id TEXT NOT NULL, since INTEGER NOT NULL);
    -- owner: housing
    ALTER TABLE tenancies ADD COLUMN owned INTEGER NOT NULL DEFAULT 0;

    -- owner: academy
    CREATE TABLE qualifications (qualification_id TEXT PRIMARY KEY, awarded_at INTEGER NOT NULL);

    -- owner: work — shifts missed since the last one worked
    ALTER TABLE employment ADD COLUMN missed INTEGER NOT NULL DEFAULT 0;

    -- owner: romance — where things stand between the player and each NPC (Phase 8)
    CREATE TABLE romances (
      npc_id         TEXT PRIMARY KEY,
      state          TEXT NOT NULL CHECK (state IN ('none', 'noticed', 'courting', 'dating', 'partners', 'declined', 'ended')),
      since          INTEGER NOT NULL,
      dates          INTEGER NOT NULL DEFAULT 0,
      last_date_day  INTEGER,
      cooldown_until INTEGER,
      invited_at     INTEGER,
      flirt_day      INTEGER,
      flirts         INTEGER NOT NULL DEFAULT 0
    );
  `,
};
