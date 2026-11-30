import type { Migration } from '../migrator';

/** Schema 10 — academy life, work and homes, crafts and harvests, factions and ecosystems. */
export const migration0010: Migration = {
  version: 10,
  name: 'life_and_world',
  up: `
    -- owner: academy — a course taken in a term (term = calendar year × season)
    CREATE TABLE enrollments (
      course_id TEXT NOT NULL, term INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('enrolled', 'dropped', 'passed', 'failed')),
      attended INTEGER NOT NULL DEFAULT 0, score INTEGER, grade TEXT, enrolled_at INTEGER NOT NULL, ended_at INTEGER,
      PRIMARY KEY (course_id, term)
    );
    -- owner: academy — one row per class session or club meeting attended (no double counting)
    CREATE TABLE academy_attendance (kind TEXT NOT NULL CHECK (kind IN ('class', 'club')), ref_id TEXT NOT NULL, day INTEGER NOT NULL, slot INTEGER NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (kind, ref_id, day, slot));
    -- owner: academy
    CREATE TABLE club_members (club_id TEXT PRIMARY KEY, joined_at INTEGER NOT NULL, meetings INTEGER NOT NULL DEFAULT 0);
    -- owner: academy
    CREATE TABLE research_projects (research_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('active', 'completed')), hours REAL NOT NULL DEFAULT 0, started_at INTEGER NOT NULL, completed_at INTEGER);

    -- owner: work
    CREATE TABLE employment (
      job_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('employed', 'quit', 'dismissed')),
      hired_at INTEGER NOT NULL, shifts INTEGER NOT NULL DEFAULT 0, earned INTEGER NOT NULL DEFAULT 0,
      performance REAL NOT NULL DEFAULT 0, last_shift_day INTEGER
    );

    -- owner: housing — where the player may sleep, and until when it is paid
    CREATE TABLE tenancies (residence_id TEXT PRIMARY KEY, status TEXT NOT NULL CHECK (status IN ('active', 'ended')), since INTEGER NOT NULL, paid_until INTEGER, ended_at INTEGER);

    -- owner: farming
    CREATE TABLE plots (
      plot_id TEXT PRIMARY KEY, location_id TEXT NOT NULL, crop_id TEXT,
      planted_at INTEGER, last_watered INTEGER, growth REAL NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK (status IN ('empty', 'growing', 'ready', 'withered'))
    );

    -- owner: factions
    CREATE TABLE reputation (faction_id TEXT PRIMARY KEY, value REAL NOT NULL CHECK (value BETWEEN -100 AND 100), updated_at INTEGER NOT NULL);

    -- owner: ecosystem
    CREATE TABLE populations (population_id TEXT PRIMARY KEY, value REAL NOT NULL CHECK (value >= 0), updated_day INTEGER NOT NULL);
  `,
};
