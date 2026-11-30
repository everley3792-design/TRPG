import { describe, expect, it } from 'vitest';
import { migrate, type Migration } from '../../src/kernel/data/migrator';
import { MIGRATIONS } from '../../src/kernel/data/migrations';
import { SqlJsDb } from '../../src/kernel/data/sql';
import { AUTOSAVE_SLOTS } from '../../src/kernel/engine';
import { encodeSave } from '../../src/kernel/save/envelope';
import { MemoryStorage } from '../../src/kernel/save/storage';
import { SETUP, getSQL, newEngine, ok } from '../helpers';

const advance = (minutes: number) => ({ minutes, reason: 'test' });

describe('save and load', () => {
  it('round-trips the full world state, including RNG streams and id counters', async () => {
    const { engine } = await newEngine();
    await engine.newGame(SETUP);
    ok(await engine.dispatch('clock.advance', advance(600)));
    await engine.save('slot_a');
    const before = await engine.query<{ minuteOfEpoch: number }>('clock.now');
    for (const m of [1440, 1440, 1440, 680]) ok(await engine.dispatch('clock.advance', advance(m)));

    const { snapshot, report } = await engine.load('slot_a');
    expect(snapshot.clock.minuteOfEpoch).toBe(before.minuteOfEpoch);
    expect(report.problems).toEqual([]);
    expect(report.migration.applied).toEqual([]);
    expect(report.content).toEqual({ missing: [], changed: [], added: [] });
    // New actions continue the id sequence instead of colliding with old ones.
    const seq = (id: string) => Number(id.split('_')[1]);
    const highest = Math.max(...(await engine.diagnostics()).session!.recentActions.map((a) => seq(a.action_id)));
    const out = await engine.dispatch('clock.advance', advance(1));
    expect(out.ok && seq(out.actionId)).toBeGreaterThan(highest);
  });

  it('keeps the previous generation as a backup and survives a damaged main file', async () => {
    const { engine, storage } = await newEngine();
    await engine.newGame(SETUP);
    await engine.save('s');
    ok(await engine.dispatch('clock.advance', advance(60)));
    await engine.save('s');
    expect(storage.files.has('saves/s.bak')).toBe(true);
    const arc = storage.files.get('saves/s.arc')!;
    arc[arc.length - 1] = arc[arc.length - 1]! ^ 0xff; // bit rot in the newest generation
    const res = await engine.load('s');
    expect(res.recoveredFrom).toBe('bak');
    expect(res.snapshot.clock.minuteOfEpoch).toBe(460);
    const list = await engine.listSaves();
    expect(list.find((x) => x.slot === 's')?.status).toBe('ok'); // listing uses the meta cache…
    storage.files.delete('saves/s.meta.json');
    expect((await engine.listSaves()).find((x) => x.slot === 's')?.status).toBe('recoverable'); // …and is honest without it
  });

  it('a failed write leaves the existing save untouched', async () => {
    const { engine, storage } = await newEngine();
    await engine.newGame(SETUP);
    await engine.save('s');
    const original = storage.files.get('saves/s.arc')!.slice();
    ok(await engine.dispatch('clock.advance', advance(60)));
    storage.inject({ op: 'write', path: /\.tmp$/, mode: 'truncate' });
    await expect(engine.save('s')).rejects.toMatchObject({ code: 'STORAGE' });
    expect(storage.files.get('saves/s.arc')).toEqual(original);
    const res = await engine.load('s');
    expect(res.recoveredFrom).toBeUndefined();
    expect(res.snapshot.clock.minuteOfEpoch).toBe(460);
  });

  it('recovers when interrupted between "main → backup" and "tmp → main"', async () => {
    const { engine, storage } = await newEngine();
    await engine.newGame(SETUP);
    await engine.save('s');
    ok(await engine.dispatch('clock.advance', advance(120)));
    storage.inject({ op: 'rename', path: /\.tmp$/, mode: 'throw' }); // second rename fails
    await expect(engine.save('s')).rejects.toMatchObject({ code: 'STORAGE' });
    expect(storage.files.has('saves/s.arc')).toBe(false);
    const res = await engine.load('s');
    expect(res.recoveredFrom).toBe('bak');
    expect(res.snapshot.clock.minuteOfEpoch).toBe(460);
  });

  it('reports a slot as corrupt when no generation verifies, and NOT_FOUND for empty slots', async () => {
    const { engine, storage } = await newEngine();
    storage.files.set('saves/x.arc', new TextEncoder().encode('garbage'));
    await expect(engine.load('x')).rejects.toMatchObject({ code: 'CORRUPT_SAVE' });
    await expect(engine.load('nothing')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    expect((await engine.listSaves()).find((s) => s.slot === 'x')?.status).toBe('corrupt');
    await expect(engine.save('Bad Slot')).rejects.toBeDefined();
  });

  it('refuses a well-formed envelope whose payload is not a database', async () => {
    const { engine, storage } = await newEngine();
    const { bytes } = await encodeSave({ gameVersion: '0.18.0', schemaVersion: 1, slot: 'y', kind: 'manual', label: '', savedAt: '', worldMinute: 0, worldDateLabel: '', playtimeSeconds: 0, content: [] }, new TextEncoder().encode('definitely not sqlite'));
    storage.files.set('saves/y.arc', bytes);
    await expect(engine.load('y')).rejects.toMatchObject({ code: 'CORRUPT_SAVE' });
  });

  it('rotates autosaves across three slots', async () => {
    const { engine } = await newEngine();
    await engine.newGame(SETUP);
    for (let i = 0; i < 4; i++) {
      ok(await engine.dispatch('clock.advance', advance(10)));
      await engine.autosave('test');
    }
    const slots = (await engine.listSaves()).map((s) => s.slot).sort();
    expect(slots).toEqual([...AUTOSAVE_SLOTS]);
    const auto1 = await engine.load('auto_1');
    expect(auto1.snapshot.clock.minuteOfEpoch).toBe(460 + 40); // overwritten by the 4th autosave
  });

  it('exports and imports a save file between installations', async () => {
    const a = await newEngine();
    await a.engine.newGame(SETUP);
    ok(await a.engine.dispatch('clock.advance', advance(77)));
    await a.engine.save('mine');
    const file = await a.engine.exportSave('mine');

    const b = await newEngine(new MemoryStorage());
    await b.engine.importSave('imported', file);
    const res = await b.engine.load('imported');
    expect(res.snapshot.clock.minuteOfEpoch).toBe(537);
    await expect(b.engine.importSave('bad', new Uint8Array([1, 2, 3]))).rejects.toMatchObject({ code: 'CORRUPT_SAVE' });
  });

  it('warns when a save needs content that is no longer installed', async () => {
    const { testPack } = await import('../helpers');
    const a = await newEngine(new MemoryStorage(), [testPack]);
    await a.engine.newGame(SETUP);
    await a.engine.save('modded');
    const file = await a.engine.exportSave('modded');
    const b = await newEngine(new MemoryStorage(), []);
    await b.engine.importSave('modded', file);
    const res = await b.engine.load('modded');
    expect(res.report.content.missing).toEqual([{ pack_id: 'probe', version: '1.0.0' }]);
  });

  it('serialises concurrent requests so a save never interleaves with an action', async () => {
    const { engine } = await newEngine();
    await engine.newGame(SETUP);
    const ops = [engine.dispatch('clock.advance', advance(1)), engine.save('c'), engine.dispatch('clock.advance', advance(1)), engine.save('d')];
    await Promise.all(ops);
    expect((await engine.load('c')).snapshot.clock.minuteOfEpoch).toBe(461);
    expect((await engine.load('d')).snapshot.clock.minuteOfEpoch).toBe(462);
  });
});

describe('schema migrations', () => {
  it('upgrades an older save and records the applied migrations', async () => {
    const SQL = await getSQL();
    const db = SqlJsDb.open(SQL);
    migrate(db, MIGRATIONS);
    db.run("INSERT INTO save_metadata (key, value) VALUES ('legacy', '1')");
    const v2: Migration = { version: MIGRATIONS.length + 1, name: 'add_notes', up: (d) => { d.execScript('CREATE TABLE notes (id INTEGER PRIMARY KEY, body TEXT)'); d.run("INSERT INTO notes (body) VALUES ('migrated')"); } };
    const report = migrate(db, [...MIGRATIONS, v2]);
    expect(report).toMatchObject({ from: MIGRATIONS.length, to: MIGRATIONS.length + 1, applied: [{ name: 'add_notes' }] });
    expect(db.get<{ body: string }>('SELECT body FROM notes')?.body).toBe('migrated');
    expect(db.get<{ value: string }>("SELECT value FROM save_metadata WHERE key = 'legacy'")?.value).toBe('1');
  });

  it('leaves the database at the last good version when a migration fails', async () => {
    const SQL = await getSQL();
    const db = SqlJsDb.open(SQL);
    migrate(db, MIGRATIONS);
    const broken: Migration = { version: MIGRATIONS.length + 1, name: 'broken', up: 'CREATE TABLE half (x INTEGER); INSERT INTO nope VALUES (1);' };
    expect(() => migrate(db, [...MIGRATIONS, broken])).toThrow(`Migration ${MIGRATIONS.length + 1} (broken) failed`);
    expect(db.get("SELECT 1 AS x FROM sqlite_master WHERE name = 'half'")).toBeUndefined();
    expect(db.get<{ v: number }>('SELECT max(version) AS v FROM schema_migrations')?.v).toBe(MIGRATIONS.length);
  });

  it('refuses saves from a newer schema', async () => {
    const SQL = await getSQL();
    const db = SqlJsDb.open(SQL);
    migrate(db, MIGRATIONS);
    db.run("INSERT INTO schema_migrations (version, name, applied_at) VALUES (99, 'future', 'x')");
    expect(() => migrate(db, MIGRATIONS)).toThrow(expect.objectContaining({ code: 'INCOMPATIBLE_SAVE' }));
  });

  it('rejects non-contiguous migration lists', () => {
    expect(() => migrate({} as never, [{ version: 2, name: 'gap', up: '' }])).toThrow(/contiguous/);
  });

  it('keeps foreign keys enforced after a snapshot export (sql.js resets pragmas)', async () => {
    const SQL = await getSQL();
    const db = SqlJsDb.open(SQL);
    db.export();
    expect(db.get<{ foreign_keys: number }>('PRAGMA foreign_keys')?.foreign_keys).toBe(1);
  });
});
