/**
 * Write JSON Schemas for every content type and the manifest to docs/schema/ —
 * `npm run mod:schema`. Point an editor at them (e.g. VS Code `json.schemas`) for
 * validation and completion while writing NPCs, events, quests and dialogue by hand.
 * They describe shape only; references and story rules are checked by `mod:check`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { z } from 'zod';
import { CONTENT_TYPES, packManifestSchema } from '../src/kernel/content/schema';

mkdirSync('docs/schema', { recursive: true });
const write = (name: string, schema: z.ZodType, title: string) => {
  const json = z.toJSONSchema(schema, { unrepresentable: 'any', io: 'input', cycles: 'ref' }) as Record<string, unknown>;
  writeFileSync(`docs/schema/${name}.schema.json`, JSON.stringify({ title, ...json }, null, 2) + '\n');
};
write('mod_manifest', packManifestSchema, 'ARCANA mod manifest');
const types = Object.keys(CONTENT_TYPES).sort();
for (const type of types) {
  const def = CONTENT_TYPES[type as keyof typeof CONTENT_TYPES] as z.ZodType;
  write(type, z.strictObject({ type: z.literal(type), definitions: z.array(def) }), `ARCANA content file: ${type}`);
}
console.log(`wrote docs/schema/: mod_manifest + ${types.length} content types`);
