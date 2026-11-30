import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { HereView } from '../../src/kernel/modules/world/world.module';
import { readHeader } from '../../src/kernel/save/envelope';
import { MemoryStorage } from '../../src/kernel/save/storage';
import { HERO, newEngine, ok } from '../helpers';

/**
 * Backward compatibility gate (risk R8): every save fixture produced by a past
 * release must load in the current build, pass every module's invariants, and
 * remain playable. Add a fixture per release with `vite-node scripts/make-save-fixture.ts`.
 */
const DIR = join(__dirname, '../fixtures/saves');
const fixtures = readdirSync(DIR).filter((f) => f.endsWith('.arc')).sort();
/** Saves from the old world (before the 0.18.0 reset, WORLD_ERA): refused with a clear reason, never loaded broken. */
const LEGACY = join(__dirname, '../fixtures/legacy');
const legacy = readdirSync(LEGACY).filter((f) => f.endsWith('.arc')).sort();

describe('save fixtures from the old world', () => {
  it.each(legacy)('%s is refused as a legacy world, and listed as such', async (file) => {
    const bytes = new Uint8Array(readFileSync(join(LEGACY, file)));
    const { engine } = await newEngine(new MemoryStorage());
    await engine.importSave('old', bytes);
    await expect(engine.load('old')).rejects.toMatchObject({ code: 'INCOMPATIBLE_SAVE' });
    const listed = (await engine.listSaves()).find((s) => s.slot === 'old');
    expect(listed?.compat?.legacy).toBe(true);
    expect(await engine.snapshot()).toBeNull(); // nothing was opened
  });
});

describe('save fixtures from past releases', () => {
  it('there is at least one fixture', () => expect(fixtures.length + legacy.length).toBeGreaterThan(0));

  it.skipIf(fixtures.length === 0).each(fixtures)('%s loads, verifies and stays playable', async (file) => {
    const bytes = new Uint8Array(readFileSync(join(DIR, file)));
    const { header } = readHeader(bytes);
    const { engine } = await newEngine(new MemoryStorage());
    await engine.importSave('fixture', bytes);
    const res = await engine.load('fixture');
    expect(res.recoveredFrom).toBeUndefined();
    expect(res.report.problems).toEqual([]);
    expect(res.report.content.missing).toEqual([]);
    expect(res.snapshot.clock.minuteOfEpoch).toBe(header.worldMinute);
    // Upgraded worlds have every system the current build expects.
    const needs = await engine.query<{ id: string }[]>('needs.of');
    expect(needs.length).toBeGreaterThan(0);
    const rules = await engine.query<{ def: { id: string } }[]>('rules.all');
    expect(rules.length).toBeGreaterThan(0);
    expect(await engine.query('weather.region', { region: 'region.campus' })).not.toBeNull();
    const levels = await engine.query<Record<string, number>>('npcs.levels');
    expect(Object.values(levels).reduce((a, b) => a + b, 0)).toBeGreaterThan(0); // the cast exists in upgraded worlds
    // Worlds from before 0.8.0 gain the social graph from content.
    expect((await engine.query<unknown[]>('relationships.ties', { entity: 'npc.charlotte_lin' })).length).toBeGreaterThan(0);
    // Worlds from before character creation get a character before play continues.
    if (!(await engine.query('character.sheet'))) ok(await engine.dispatch('character.create', HERO));
    expect(await engine.query('character.sheet')).not.toBeNull();
    // Characters from before 0.7.0 gain hit points and stamina.
    expect(await engine.query<{ hp: number } | null>('character.vitals')).toMatchObject({ hp: expect.any(Number) });
    const here = await engine.query<HereView>('world.here');
    ok(await engine.dispatch('world.travel', { to: here.exits[0]!.to }));
    ok(await engine.dispatch('clock.advance', { minutes: 60, reason: 'fixture check' }));
    await engine.save('resaved');
    expect((await engine.load('resaved')).report.migration.applied).toEqual([]);
  });
});
