/**
 * Writes a save produced by the *current* build to tests/fixtures/saves/v<version>.arc.
 * Run once per released version, then commit the file: CI loads every fixture
 * with the newest build (tests/integration/fixtures.test.ts), so a migration
 * mistake that breaks old saves fails the build.
 */
import { writeFileSync } from 'node:fs';
import initSqlJs from 'sql.js';
import pkg from '../package.json' with { type: 'json' };
import { bundledPacks } from '../src/kernel/content/bundled';
import { ContentRegistry } from '../src/kernel/content/registry';
import { LogHub } from '../src/kernel/core/logger';
import { GameEngine } from '../src/kernel/engine';
import { MemoryStorage } from '../src/kernel/save/storage';

const SQL = await initSqlJs();
const content = ContentRegistry.load(bundledPacks(), pkg.version);
const engine = new GameEngine({ SQL, content, logs: new LogHub(), storage: new MemoryStorage(), gameVersion: pkg.version, now: () => new Date('2026-11-29T00:00:00Z') });
await engine.newGame({
  seed: 'fixture', presetId: 'world_preset.aetherion_first_term', rules: {},
  // From 0.6.0 fixtures include a character (older ones are created without, as those builds were).
  character: { name: 'Fixture', species: 'species.veyl', background: 'background.scholars_ward', age: 21, adult: true, attributes: { str: 8, dex: 8, con: 13, int: 15, wis: 14, cha: 8 } },
});
for (const minutes of [45, 600, 1440]) {
  const out = await engine.dispatch('clock.advance', { minutes, reason: 'fixture' });
  if (!out.ok) throw new Error(out.error.message);
}
await engine.save('fixture', 'manual', `fixture ${pkg.version}`);
const path = `tests/fixtures/saves/v${pkg.version}.arc`;
writeFileSync(path, await engine.exportSave('fixture'));
console.log(`wrote ${path}`);
