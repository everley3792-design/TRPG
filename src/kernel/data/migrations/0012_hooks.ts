import type { Migration } from '../migrator';

/** Schema 12 — mod hooks (Phase 9): how often each declarative hook has fired, and when last. */
export const migration0012: Migration = {
  version: 12,
  name: 'hooks',
  up: `
    -- owner: hooks
    CREATE TABLE hook_state (hook_id TEXT PRIMARY KEY, fired INTEGER NOT NULL DEFAULT 0, last_fired INTEGER);
  `,
};
