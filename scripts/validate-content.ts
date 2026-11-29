/**
 * Content validator — run with `npm run validate:content`.
 * Loads every bundled pack through the same pipeline the game uses and reports
 * schema errors, duplicate IDs, dependency problems, broken references and
 * missing translations. Exits non-zero on any error (CI gate).
 */
import pkg from '../package.json' with { type: 'json' };
import { bundledPacks } from '../src/kernel/content/bundled';
import { ContentRegistry } from '../src/kernel/content/registry';
import { Strings } from '../src/kernel/i18n';

const registry = ContentRegistry.load(bundledPacks(), pkg.version);
let errors = 0;
for (const i of registry.issues) {
  if (i.severity === 'error') errors++;
  console.log(`${i.severity.toUpperCase().padEnd(7)} ${i.pack}/${i.path}: ${i.message}`);
}
for (const locale of Strings.locales(registry)) {
  const missing = Strings.missingKeys(registry, locale);
  if (locale !== 'en' && missing.length) {
    errors++;
    console.log(`ERROR   strings/${locale}: ${missing.length} keys missing: ${missing.slice(0, 10).join(', ')}${missing.length > 10 ? ', …' : ''}`);
  }
}
const unresolved = Strings.unresolvedReferences(registry);
if (unresolved.length) {
  errors += unresolved.length;
  for (const u of unresolved) console.log(`ERROR   ${u.type} "${u.id}" references string "${u.key}", which has no English text`);
}
for (const p of registry.packs) console.log(`ok      ${p.manifest.mod_id}@${p.manifest.version} — ${p.definitionCount} definitions (${p.hash})`);
console.log(errors ? `\n${errors} error(s).` : '\nContent valid.');
process.exit(errors ? 1 : 0);
