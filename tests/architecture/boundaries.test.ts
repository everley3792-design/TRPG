import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { coreModules } from '../../src/kernel/modules';
import { GameRuntime } from '../../src/kernel/runtime';

const ROOT = join(__dirname, '..', '..');
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
  const p = join(dir, f);
  return statSync(p).isDirectory() ? walk(p) : /\.tsx?$/.test(f) ? [p] : [];
});
/** Remove comments so prose like "an update to the defaults" is not mistaken for SQL. */
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');
const WRITE_RE = /\b(?:INSERT\s+(?:OR\s+\w+\s+)?INTO|(?<!DO\s)UPDATE|DELETE\s+FROM|REPLACE\s+INTO|CREATE\s+TABLE(?:\s+IF\s+NOT\s+EXISTS)?|DROP\s+TABLE)\s+([a-z_][a-z0-9_]*)/gi;

describe('architecture rules', () => {
  const modules = coreModules({ gameVersion: '0.0.0', now: () => new Date() });

  it('no table has two owners', () => {
    const owners = new Map<string, string>();
    for (const t of GameRuntime.KERNEL_TABLES) owners.set(t, 'kernel');
    for (const m of modules) for (const t of m.ownsTables) {
      expect(owners.get(t), `${t} claimed by ${m.id} and ${owners.get(t)}`).toBeUndefined();
      owners.set(t, m.id);
    }
  });

  it('the write scanner ignores comments but still sees SQL in strings', () => {
    const src = stripComments("db.run('UPDATE foo SET x = 1'); // an update to bar\n/* DELETE FROM baz */ db.run(`INSERT INTO qux VALUES (1)`)");
    expect([...src.matchAll(WRITE_RE)].map((m) => m[1])).toEqual(['foo', 'qux']);
  });

  it('each module only writes to tables it owns', () => {
    for (const m of modules) {
      const dir = join(ROOT, 'src/kernel/modules', m.id);
      for (const file of walk(dir)) {
        const src = stripComments(readFileSync(file, 'utf8'));
        for (const match of src.matchAll(WRITE_RE)) {
          const table = match[1]!.toLowerCase();
          expect(m.ownsTables, `${relative(ROOT, file)} writes "${table}" which module "${m.id}" does not own`).toContain(table);
        }
      }
    }
  });

  it('every table in the schema has a declared owner', async () => {
    const { getSQL } = await import('../helpers');
    const { SqlJsDb } = await import('../../src/kernel/data/sql');
    const { migrate } = await import('../../src/kernel/data/migrator');
    const { MIGRATIONS } = await import('../../src/kernel/data/migrations');
    const db = SqlJsDb.open(await getSQL());
    migrate(db, MIGRATIONS);
    const tables = db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").map((r) => r.name);
    const owned = new Set<string>([...GameRuntime.KERNEL_TABLES, ...modules.flatMap((m) => m.ownsTables)]);
    expect(tables.filter((t) => !owned.has(t))).toEqual([]);
  });

  it('modules import each other only as types', () => {
    for (const file of walk(join(ROOT, 'src/kernel/modules'))) {
      const rel = relative(join(ROOT, 'src/kernel/modules'), file);
      const own = rel.split(/[\\/]/)[0];
      const src = readFileSync(file, 'utf8');
      for (const m of src.matchAll(/^import\s+(type\s+)?[^;]*?from\s+'(\.\.\/[^']+)'/gm)) {
        const target = m[2]!;
        const other = /^\.\.\/([a-z_]+)\//.exec(target)?.[1];
        if (other && other !== own && rel !== 'index.ts') {
          expect(m[1], `${rel} has a value import from module "${other}"; communicate through commands/queries/events`).toBeTruthy();
        }
      }
    }
  });

  it('the kernel never depends on UI or platform code', () => {
    for (const file of walk(join(ROOT, 'src/kernel'))) {
      const src = readFileSync(file, 'utf8');
      expect(src, relative(ROOT, file)).not.toMatch(/from\s+'(preact|@capacitor\/[^']+)'/);
      expect(src, relative(ROOT, file)).not.toMatch(/from\s+'\.\.\/(\.\.\/)*(ui|platform)\//);
    }
  });

  it('gameplay code never uses Math.random or wall-clock time (determinism)', () => {
    for (const file of walk(join(ROOT, 'src/kernel/modules'))) {
      const src = readFileSync(file, 'utf8');
      expect(src, relative(ROOT, file)).not.toMatch(/Math\.random|Date\.now\(\)|new Date\(\)/);
    }
  });
});
