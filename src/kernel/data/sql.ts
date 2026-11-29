/**
 * SQL access layer.
 *
 * `SqlDb` is the only interface the rest of the kernel sees. The current
 * implementation wraps sql.js (SQLite compiled to WebAssembly) holding the
 * live world in memory; saves are snapshots of the whole database. A native
 * SQLite driver can implement the same interface later without touching
 * gameplay code (see docs/adr/0002-sqlite-wasm-snapshot-saves.md).
 *
 * All access is synchronous on purpose: gameplay commands run to completion
 * inside one transaction, so no other request can observe a half-applied
 * action. The kernel runs inside a Web Worker, so this never blocks the UI.
 */
import type { Database, SqlJsStatic, Statement, BindParams, SqlValue } from 'sql.js';
import { GameError } from '../core/errors';

export type Params = Record<string, SqlValue> | SqlValue[];
export type Row = Record<string, SqlValue>;

export interface SqlDb {
  /** Execute a single parameterised statement. */
  run(sql: string, params?: Params): void;
  /** Return all rows of a query as plain objects. */
  all<T extends Row = Row>(sql: string, params?: Params): T[];
  /** Return the first row of a query, or undefined. */
  get<T extends Row = Row>(sql: string, params?: Params): T | undefined;
  /** Execute several statements without parameters (migrations, DDL). */
  execScript(sql: string): void;
  /** Rows modified by the most recent INSERT/UPDATE/DELETE. */
  changes(): number;
  /**
   * Run `fn` atomically. Nested calls create savepoints, so an inner failure
   * can be rolled back without discarding the outer work.
   */
  transaction<T>(fn: () => T): T;
  readonly inTransaction: boolean;
  /** Serialise the full database. Must not be called inside a transaction. */
  export(): Uint8Array;
  close(): void;
}

/** Pragmas re-applied whenever the connection is (re)opened. */
const CONNECTION_PRAGMAS = 'PRAGMA foreign_keys = ON;';

export class SqlJsDb implements SqlDb {
  private readonly stmtCache = new Map<string, Statement>();
  private depth = 0;
  private spCounter = 0;
  private closed = false;

  constructor(private readonly db: Database) {
    this.db.exec(CONNECTION_PRAGMAS);
  }

  static open(SQL: SqlJsStatic, bytes?: Uint8Array): SqlJsDb {
    try {
      const db = bytes ? new SQL.Database(bytes) : new SQL.Database();
      const wrapped = new SqlJsDb(db);
      // Touch the schema so a garbage payload fails here, not mid-game.
      wrapped.get('SELECT count(*) AS n FROM sqlite_master');
      return wrapped;
    } catch (err) {
      throw new GameError('CORRUPT_SAVE', 'Database payload could not be opened', { cause: String(err) });
    }
  }

  private stmt(sql: string): Statement {
    this.assertOpen();
    let s = this.stmtCache.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.stmtCache.set(sql, s);
    }
    return s;
  }

  run(sql: string, params?: Params): void {
    const s = this.stmt(sql);
    try {
      s.run(params as BindParams);
    } finally {
      s.reset();
    }
  }

  all<T extends Row = Row>(sql: string, params?: Params): T[] {
    const s = this.stmt(sql);
    const out: T[] = [];
    try {
      if (params) s.bind(params as BindParams);
      while (s.step()) out.push(s.getAsObject() as T);
    } finally {
      s.reset();
    }
    return out;
  }

  get<T extends Row = Row>(sql: string, params?: Params): T | undefined {
    const s = this.stmt(sql);
    try {
      if (params) s.bind(params as BindParams);
      return s.step() ? (s.getAsObject() as T) : undefined;
    } finally {
      s.reset();
    }
  }

  execScript(sql: string): void {
    this.assertOpen();
    this.db.exec(sql);
  }

  changes(): number {
    return this.db.getRowsModified();
  }

  get inTransaction(): boolean {
    return this.depth > 0;
  }

  transaction<T>(fn: () => T): T {
    this.assertOpen();
    const name = `sp${++this.spCounter}`;
    this.db.exec(`SAVEPOINT ${name}`);
    this.depth++;
    try {
      const result = fn();
      if (result && typeof (result as { then?: unknown }).then === 'function') {
        throw new GameError('INVARIANT', 'Transactions must be synchronous; an async function was passed');
      }
      this.db.exec(`RELEASE ${name}`);
      return result;
    } catch (err) {
      this.db.exec(`ROLLBACK TO ${name}; RELEASE ${name}`);
      throw err;
    } finally {
      this.depth--;
    }
  }

  export(): Uint8Array {
    this.assertOpen();
    if (this.depth > 0) throw new GameError('INVARIANT', 'Cannot export the database during a transaction');
    // sql.js frees every prepared statement and resets pragmas on export.
    this.stmtCache.clear();
    const bytes = this.db.export();
    this.db.exec(CONNECTION_PRAGMAS);
    return bytes;
  }

  close(): void {
    if (this.closed) return;
    for (const s of this.stmtCache.values()) s.free();
    this.stmtCache.clear();
    this.db.close();
    this.closed = true;
  }

  private assertOpen(): void {
    if (this.closed) throw new GameError('INVARIANT', 'Database connection is closed');
  }
}

const WRITE_KEYWORD = /\b(INSERT|UPDATE|DELETE|REPLACE|UPSERT|CREATE|DROP|ALTER|ATTACH|DETACH|VACUUM|REINDEX|ANALYZE|SAVEPOINT|RELEASE|ROLLBACK|BEGIN|COMMIT)\b/i;
const READ_START = /^\s*(SELECT|WITH|EXPLAIN|PRAGMA\s+\w+\s*(;|$))/i;
const verdicts = new Map<string, boolean>();

/** True if `sql` can only read: starts as a read and contains no write keyword outside string literals. */
export function isReadOnlySql(sql: string): boolean {
  let v = verdicts.get(sql);
  if (v === undefined) {
    const code = sql.replace(/'(?:[^']|'')*'/g, "''").replace(/--.*$/gm, '');
    v = READ_START.test(code) && !WRITE_KEYWORD.test(code);
    verdicts.set(sql, v);
  }
  return v;
}

/**
 * Read-only view of a connection, handed to queries. Writes are impossible by
 * construction: mutating methods throw, and reads must be statements that
 * cannot modify the database. (Replaces toggling `PRAGMA query_only`, which
 * cost ~70% of a simulation tick.)
 */
export function readOnlyDb(db: SqlDb): SqlDb {
  const refuse = (what: string): never => { throw new GameError('INVARIANT', `Queries are read-only: ${what} is not allowed`); };
  const check = (sql: string) => { if (!isReadOnlySql(sql)) refuse(`"${sql.trim().slice(0, 60)}"`); };
  return {
    run: (sql) => refuse(`run("${sql.trim().slice(0, 60)}")`),
    all: (sql, params) => { check(sql); return db.all(sql, params); },
    get: (sql, params) => { check(sql); return db.get(sql, params); },
    execScript: () => refuse('execScript'),
    changes: () => db.changes(),
    transaction: () => refuse('transaction'),
    get inTransaction() { return db.inTransaction; },
    export: () => refuse('export'),
    close: () => refuse('close'),
  };
}
