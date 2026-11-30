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
  seed: 'fixture', presetId: 'world_preset.seamist_first_term', rules: {},
  // From 0.6.0 fixtures include a character (older ones are created without, as those builds were).
  character: { name: 'Fixture', species: 'species.siren', background: 'background.herbalist_family', age: 21, adult: true, attributes: { str: 8, dex: 8, con: 13, int: 15, wis: 14, cha: 8 } },
});
// From 0.9.0 a world opens in a scene: answer it (first available choice) as a player would.
const playThrough = async () => {
  for (let i = 0; i < 100; i++) {
    const v = await engine.query<{ choices: { id: string; available: boolean }[]; canContinue: boolean } | null>('story.active');
    if (!v) return;
    const c = v.choices.find((x) => x.available);
    const out = c ? await engine.dispatch('story.choose', { choice: c.id }) : v.canContinue ? await engine.dispatch('story.continue', {}) : await engine.dispatch('story.leave', {});
    if (!out.ok) throw new Error(out.error.message);
  }
};
await playThrough();
for (const minutes of [45, 600, 1440]) {
  const out = await engine.dispatch('clock.advance', { minutes, reason: 'fixture' });
  if (!out.ok) throw new Error(out.error.message);
  await playThrough();
}
await engine.save('fixture', 'manual', `fixture ${pkg.version}`);
const path = `tests/fixtures/saves/v${pkg.version}.arc`;
writeFileSync(path, await engine.exportSave('fixture'));
console.log(`wrote ${path}`);
