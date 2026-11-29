import type { Migration } from '../migrator';

/** Schema 9 — the narrative layer: conversations, story history, quests, the chronicle. */
export const migration0009: Migration = {
  version: 9,
  name: 'story',
  up: `
    -- owner: story — small facts about the story itself (e.g. the day the world began)
    CREATE TABLE story_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

    -- owner: story — the conversation in progress (at most one)
    CREATE TABLE story_conversation (
      slot        INTEGER PRIMARY KEY CHECK (slot = 1),
      dialogue_id TEXT NOT NULL,
      node_id     TEXT NOT NULL,
      npc_id      TEXT,
      source      TEXT NOT NULL CHECK (source IN ('player', 'event', 'effect')),
      started_at  INTEGER NOT NULL,
      transcript  TEXT NOT NULL,
      last_check  TEXT
    );

    -- owner: story — what has happened: dialogues finished, nodes reached, choices made, events fired
    CREATE TABLE story_seen (key TEXT PRIMARY KEY, count INTEGER NOT NULL CHECK (count > 0), first_at INTEGER NOT NULL, last_at INTEGER NOT NULL);

    -- owner: story
    CREATE TABLE quests (
      quest_id   TEXT PRIMARY KEY,
      status     TEXT NOT NULL CHECK (status IN ('active', 'completed', 'failed')),
      stage_id   TEXT NOT NULL,
      started_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL,
      ended_at   INTEGER
    );
    -- owner: story
    CREATE TABLE quest_objectives (
      quest_id TEXT NOT NULL, stage_id TEXT NOT NULL, objective_id TEXT NOT NULL, done_at INTEGER NOT NULL,
      PRIMARY KEY (quest_id, stage_id, objective_id)
    );

    -- owner: story — the player's record of what they did and what came of it (consequence tracking)
    CREATE TABLE chronicle (
      entry_id    TEXT PRIMARY KEY,
      at          INTEGER NOT NULL,
      kind        TEXT NOT NULL CHECK (kind IN ('quest', 'choice', 'event', 'ambient', 'note')),
      text_key    TEXT NOT NULL,
      params      TEXT NOT NULL,
      location_id TEXT,
      importance  INTEGER NOT NULL CHECK (importance BETWEEN 1 AND 5)
    );
    CREATE INDEX idx_chronicle_at ON chronicle(at);
    CREATE INDEX idx_chronicle_place ON chronicle(location_id, at);
  `,
};
