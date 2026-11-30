import type { Migration } from '../migrator';
import { migration0001 } from './0001_foundation';
import { migration0002 } from './0002_world_locations';
import { migration0003 } from './0003_rules_needs_activities';
import { migration0004 } from './0004_weather';
import { migration0005 } from './0005_npcs';
import { migration0006 } from './0006_characters';
import { migration0007 } from './0007_items_conditions_combat';
import { migration0008 } from './0008_social';
import { migration0009 } from './0009_story';
import { migration0010 } from './0010_life_and_world';
import { migration0011 } from './0011_companions_homes_romance';
import { migration0012 } from './0012_hooks';
import { migration0013 } from './0013_magic';
import { migration0014 } from './0014_first_year';

/**
 * Ordered list of all save-schema migrations. Append only — never edit or
 * reorder a migration that has shipped, or existing saves will diverge.
 */
export const MIGRATIONS: readonly Migration[] = [migration0001, migration0002, migration0003, migration0004, migration0005, migration0006, migration0007, migration0008, migration0009, migration0010, migration0011, migration0012, migration0013, migration0014];

export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;
