/**
 * Check a mod against this build of the game: `npm run mod:check -- <pack-dir | file.arcmod>`.
 * Loads it with the built-in packs exactly as the game would and prints: errors (it would not load),
 * warnings, what it replaces (conflicts), its dependency chain, and the author analysis
 * (unreachable or unwinnable content, missing translations). Exits non-zero on errors.
 */
import { readPack, report } from './mod-files';

const target = process.argv.slice(2).find((a) => a !== '--');
if (!target) { console.error('usage: npm run mod:check -- <pack-dir | file.arcmod>'); process.exit(2); }
process.exit(report(readPack(target)) ? 1 : 0);
