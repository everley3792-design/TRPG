/**
 * The `.arcmod` package: one UTF-8 JSON document holding a pack's manifest and
 * its content files, so a mod is a single file a player can install from the
 * device (no archive library, no executable code).
 *
 *   { "format": "arcana-mod/1",
 *     "manifest": { ...mod_manifest.json },
 *     "files": [{ "path": "npcs/ferryman.json", "data": { "type": "npc", "definitions": [...] } }] }
 *
 * Only the envelope is checked here (size, shape, safe relative paths, the
 * manifest's id); everything inside is validated by the content registry like
 * any bundled pack.
 */
import { z } from 'zod';
import { GameError } from '../core/errors';
import type { RawPack } from '../content/registry';

export const MOD_FORMAT = 'arcana-mod/1';
/** Packages above this are refused before parsing (text content only: 8 MB is a very large mod). */
export const MAX_MOD_BYTES = 8 * 1024 * 1024;
const PACK_ID = /^[a-z][a-z0-9_-]{1,63}$/;
/** Relative, '/'-separated, no '..', no leading '/', ends in .json. */
const SAFE_PATH = /^(?!.*(^|\/)\.\.?(\/|$))[A-Za-z0-9_\-][A-Za-z0-9_\-./]{0,199}\.json$/;

const envelopeSchema = z.strictObject({
  format: z.literal(MOD_FORMAT),
  manifest: z.looseObject({ mod_id: z.string().regex(PACK_ID) }),
  files: z.array(z.strictObject({ path: z.string().regex(SAFE_PATH), data: z.unknown() })).max(2000),
});

export interface ModPackage { modId: string; raw: RawPack }

/** Parse and check a package's envelope. Throws `INVALID_MOD` with a readable reason. */
export function readModPackage(bytes: Uint8Array, origin = 'package'): ModPackage {
  if (bytes.byteLength > MAX_MOD_BYTES) throw new GameError('INVALID_MOD', `The package is ${(bytes.byteLength / 1048576).toFixed(1)} MB; the limit is ${MAX_MOD_BYTES / 1048576} MB`);
  let json: unknown;
  try { json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { throw new GameError('INVALID_MOD', 'Not a mod package: the file is not UTF-8 JSON'); }
  const parsed = envelopeSchema.safeParse(json);
  if (!parsed.success) {
    throw new GameError('INVALID_MOD', `Not a valid mod package: ${parsed.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).slice(0, 5).join('; ')}`);
  }
  const paths = new Set<string>();
  for (const f of parsed.data.files) {
    if (paths.has(f.path)) throw new GameError('INVALID_MOD', `The package contains "${f.path}" twice`);
    paths.add(f.path);
  }
  const { manifest, files } = parsed.data;
  return { modId: manifest.mod_id, raw: { origin: `${origin}:${manifest.mod_id}`, manifest, files: [...files].sort((a, b) => a.path.localeCompare(b.path)) } };
}

/** Build a package from a pack's manifest and files (used by `npm run mod:pack` and tests). */
export function writeModPackage(manifest: unknown, files: { path: string; data: unknown }[]): Uint8Array {
  return new TextEncoder().encode(JSON.stringify({ format: MOD_FORMAT, manifest, files: [...files].sort((a, b) => a.path.localeCompare(b.path)) }));
}
