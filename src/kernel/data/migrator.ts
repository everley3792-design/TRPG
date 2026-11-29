import { GameError } from '../core/errors';
import type { Logger } from '../core/logger';
import type { SqlDb } from './sql';

export interface Migration {
  version: number;
  name: string;
  /** SQL script, or a function for data migrations that need logic. */
  up: string | ((db: SqlDb) => void);
}

export interface MigrationReport {
  from: number;
  to: number;
  applied: { version: number; name: string }[];
}

function currentVersion(db: SqlDb): number {
  const t = db.get<{ n: number }>("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='schema_migrations'");
  if (!t || t.n === 0) return 0;
  const row = db.get<{ v: number | null }>('SELECT max(version) AS v FROM schema_migrations');
  return row?.v ?? 0;
}

export function validateMigrationList(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) {
      throw new GameError('INVARIANT', `Migration list must be contiguous from 1; found ${m.version} at index ${i}`);
    }
  });
}

/**
 * Bring a database up to the newest schema. Each migration runs in its own
 * transaction; a failure leaves the database at the last good version.
 * A save created by a *newer* build is refused rather than guessed at.
 */
export function migrate(db: SqlDb, migrations: readonly Migration[], log?: Logger, now: () => Date = () => new Date()): MigrationReport {
  validateMigrationList(migrations);
  db.execScript(`CREATE TABLE IF NOT EXISTS schema_migrations (
    version    INTEGER PRIMARY KEY,
    name       TEXT NOT NULL,
    applied_at TEXT NOT NULL
  );`);
  const from = currentVersion(db);
  const latest = migrations.length;
  if (from > latest) {
    throw new GameError('INCOMPATIBLE_SAVE', `Save schema ${from} is newer than this build supports (${latest}). Update the game.`, { saveSchema: from, supported: latest });
  }
  const applied: MigrationReport['applied'] = [];
  for (const m of migrations.slice(from)) {
    try {
      db.transaction(() => {
        if (typeof m.up === 'string') db.execScript(m.up);
        else m.up(db);
        db.run('INSERT INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)', [m.version, m.name, now().toISOString()]);
      });
    } catch (err) {
      throw new GameError('STORAGE', `Migration ${m.version} (${m.name}) failed`, { cause: String(err), version: m.version });
    }
    applied.push({ version: m.version, name: m.name });
    log?.info('migration applied', { version: m.version, name: m.name });
  }
  return { from, to: currentVersion(db), applied };
}
