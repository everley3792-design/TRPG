/** Shared by the mod tools: read a pack directory (mod_manifest.json + any *.json beneath) or a .arcmod package. */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import pkg from '../package.json' with { type: 'json' };
import { analyse } from '../src/kernel/content/analysis';
import { bundledPacks } from '../src/kernel/content/bundled';
import { loadContent } from '../src/kernel/mods/manager';
import type { RawPack } from '../src/kernel/content/registry';
import { readModPackage } from '../src/kernel/mods/package';

export function readPackDir(dir: string): { manifest: unknown; files: { path: string; data: unknown }[] } {
  const files: { path: string; data: unknown }[] = [];
  const walk = (d: string): void => {
    for (const f of readdirSync(d).sort()) {
      const p = join(d, f);
      if (statSync(p).isDirectory()) walk(p);
      else if (f.endsWith('.json') && relative(dir, p) !== 'mod_manifest.json') {
        try { files.push({ path: relative(dir, p).replace(/\\/g, '/'), data: JSON.parse(readFileSync(p, 'utf8')) }); }
        catch (e) { throw new Error(`${relative(dir, p)}: not valid JSON (${e instanceof Error ? e.message : e})`); }
      }
    }
  };
  walk(dir);
  return { manifest: JSON.parse(readFileSync(join(dir, 'mod_manifest.json'), 'utf8')), files };
}

export function readPack(path: string): RawPack {
  if (statSync(path).isDirectory()) { const d = readPackDir(path); return { origin: path, manifest: d.manifest, files: d.files }; }
  return readModPackage(new Uint8Array(readFileSync(path)), path).raw;
}

/** Print a mod's load report against this build; returns the number of errors (non-zero: it would not load). */
export function report(raw: RawPack): number {
  const { registry, report: r } = loadContent(bundledPacks(), [raw], { enabled: {}, order: {} }, pkg.version);
  const m = r.mods.find((x) => !x.builtIn)!;
  console.log(`${m.manifest?.name ?? m.id} (${m.id} ${m.manifest?.version ?? '?'}) — ${m.status}${m.status === 'active' ? `, ${m.definitions} definitions` : ''}`);
  let errors = 0;
  for (const i of m.issues) { if (i.severity === 'error') errors++; console.log(`${i.severity.toUpperCase().padEnd(7)} ${i.path}: ${i.message}`); }
  if (m.manifest?.dependencies.length) console.log(`needs   ${m.manifest.dependencies.map((d) => `${d.mod_id} ${d.version}${d.optional ? ' (optional)' : ''}`).join(', ')}`);
  console.log(`order   ${r.loadOrder.join(' → ')}`);
  for (const o of m.overrides) console.log(`REPLACE ${o.type} ${o.id} (from ${o.from})`);
  for (const s of m.stringOverrides) console.log(`TEXT    rewrites ${s.count} ${s.locale} text(s) of ${s.from}`);
  if (m.status === 'active') for (const f of analyse(registry, { packs: new Set([m.id]) })) console.log(`WARNING ${f.path}: [${f.kind}] ${f.message}`);
  return errors || (m.status === 'active' ? 0 : 1);
}
