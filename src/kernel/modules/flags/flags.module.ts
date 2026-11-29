/**
 * Flags module — sole owner of world flag values.
 *
 * Flags must be *declared* in content (type `flag`) with an owning module, a
 * type and a default. Undeclared flags cannot be written, which prevents the
 * classic "WORLD_FOREST_UNSTABLE vs WORLD_FOREST_INSTABILITY" drift. Only the
 * declared owner (or 'system') may change a flag. Unchanged flags are not
 * stored; reads fall back to the declared default.
 *
 * Commands:  flags.set { flag, value }
 * Queries:   flags.get { flag } → value      flags.all → Record<flag, value>
 * Events:    world.flag_changed { flag, from, to }
 */
import { z } from 'zod';
import type { FlagDef } from '../../content/schema';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { GameModule } from '../../runtime';

export type FlagValue = boolean | number | string;

const setSchema = z.strictObject({
  flag: z.string(),
  value: z.union([z.boolean(), z.number(), z.string()]),
});

export function checkFlagValue(def: FlagDef, value: FlagValue, previous: FlagValue): string | null {
  switch (def.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : `${def.id} expects a boolean`;
    case 'integer':
      if (typeof value !== 'number' || !Number.isInteger(value)) return `${def.id} expects an integer`;
      if (def.min !== undefined && value < def.min) return `${def.id} must be ≥ ${def.min}`;
      if (def.max !== undefined && value > def.max) return `${def.id} must be ≤ ${def.max}`;
      return null;
    case 'string':
      if (typeof value !== 'string') return `${def.id} expects a string`;
      return value.length <= def.max_length ? null : `${def.id} exceeds ${def.max_length} characters`;
    case 'enum': {
      if (typeof value !== 'string' || !def.values.includes(value)) return `${def.id} must be one of ${def.values.join(', ')}`;
      const allowed = def.transitions?.[String(previous)];
      if (def.transitions && value !== previous && !(allowed ?? []).includes(value)) return `${def.id} cannot change from ${String(previous)} to ${value}`;
      return null;
    }
  }
}

export const flagsModule: GameModule = {
  id: 'flags',
  dependsOn: ['clock'],
  ownsTables: ['world_flags'],

  install(api) {
    const defOf = (id: string): FlagDef => {
      const d = api.content.get('flag', id);
      if (!d) throw new GameError('NOT_FOUND', `Flag "${id}" is not declared in any loaded content pack`);
      return d;
    };
    const read = (db: SqlDb, def: FlagDef): FlagValue => {
      const row = db.get<{ value: string }>('SELECT value FROM world_flags WHERE flag_id = ?', [def.id]);
      return row ? (JSON.parse(row.value) as FlagValue) : def.default;
    };

    api.query('flags.get', (ctx, args: { flag: string }) => read(ctx.db, defOf(args.flag)));
    api.query('flags.all', (ctx) => {
      const out: Record<string, FlagValue> = {};
      for (const def of api.content.list('flag')) out[def.id] = def.default;
      for (const r of ctx.db.all<{ flag_id: string; value: string }>('SELECT flag_id, value FROM world_flags')) out[r.flag_id] = JSON.parse(r.value) as FlagValue;
      return out;
    });

    api.command({
      type: 'flags.set',
      owner: 'flags',
      schema: setSchema,
      validate(ctx, { flag, value }) {
        const def = api.content.get('flag', flag);
        if (!def) return `Flag "${flag}" is not declared`;
        if (ctx.source !== def.owner && ctx.source !== 'system') return `Flag "${flag}" is owned by "${def.owner}"; "${ctx.source}" may not change it`;
        return checkFlagValue(def, value, read(ctx.db, def));
      },
      execute(ctx, { flag, value }) {
        const def = defOf(flag);
        const from = read(ctx.db, def);
        if (from === value) return { changed: false };
        ctx.db.run(
          'INSERT INTO world_flags (flag_id, value, updated_at, updated_by) VALUES (?, ?, ?, ?) ON CONFLICT(flag_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, updated_by = excluded.updated_by',
          [flag, JSON.stringify(value), ctx.worldMinute(), ctx.source],
        );
        ctx.emit({ type: 'world.flag_changed', payload: { flag, from, to: value }, entityIds: [flag] });
        return { changed: true };
      },
    });
  },

  verify(ctx) {
    const problems: string[] = [];
    for (const r of ctx.db.all<{ flag_id: string; value: string }>('SELECT flag_id, value FROM world_flags')) {
      const def = ctx.content.get('flag', r.flag_id);
      if (!def) { problems.push(`stored flag ${r.flag_id} is no longer declared (kept, ignored)`); continue; }
      const v = JSON.parse(r.value) as FlagValue;
      const p = checkFlagValue({ ...def, ...(def.type === 'enum' ? { transitions: undefined } : {}) } as FlagDef, v, v);
      if (p) problems.push(`stored flag ${r.flag_id}: ${p}`);
    }
    return problems;
  },
};
