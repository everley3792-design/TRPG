/**
 * Build an installable mod package: `npm run mod:pack -- <pack-dir> [out.arcmod]`.
 * The pack is checked against the game first (as `mod:check`); a pack with errors is not written.
 */
import { writeFileSync } from 'node:fs';
import { basename } from 'node:path';
import { writeModPackage, readModPackage } from '../src/kernel/mods/package';
import { readPackDir, report } from './mod-files';

const [dir, outArg] = process.argv.slice(2).filter((a) => a !== '--');
if (!dir) { console.error('usage: npm run mod:pack -- <pack-dir> [out.arcmod]'); process.exit(2); }
const { manifest, files } = readPackDir(dir);
const bytes = writeModPackage(manifest, files);
const pkg = readModPackage(bytes, dir); // the same envelope checks the game applies on install
if (report(pkg.raw) > 0) { console.error('\nNot packed: fix the errors above.'); process.exit(1); }
const out = outArg ?? `${pkg.modId}.arcmod`;
writeFileSync(out, bytes);
console.log(`\nwrote ${out} (${(bytes.byteLength / 1024).toFixed(1)} KB, ${files.length} files) from ${basename(dir)}`);
