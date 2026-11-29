import type { Migration } from '../migrator';
import { migration0001 } from './0001_foundation';

/**
 * Ordered list of all save-schema migrations. Append only — never edit or
 * reorder a migration that has shipped, or existing saves will diverge.
 */
export const MIGRATIONS: readonly Migration[] = [migration0001];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;
