/**
 * Packs shipped inside the application bundle. Vite resolves the glob at build
 * time, so the same code works in the worker, in tests and in scripts.
 * Layout: content/<pack>/mod_manifest.json + content/<pack>/<anything>/*.json
 */
import type { RawPack } from './registry';

const files = import.meta.glob('../../../content/*/**/*.json', { eager: true, import: 'default' }) as Record<string, unknown>;

export function bundledPacks(): RawPack[] {
  const byPack = new Map<string, RawPack>();
  for (const [path, data] of Object.entries(files)) {
    const rel = path.replace(/^.*?content\//, '');
    const [packDir, ...rest] = rel.split('/');
    if (!packDir) continue;
    let pack = byPack.get(packDir);
    if (!pack) byPack.set(packDir, (pack = { origin: `bundle:${packDir}`, manifest: undefined, files: [] }));
    const inner = rest.join('/');
    if (inner === 'mod_manifest.json') pack.manifest = data;
    else pack.files.push({ path: inner, data });
  }
  for (const p of byPack.values()) p.files.sort((a, b) => a.path.localeCompare(b.path));
  return [...byPack.values()];
}
