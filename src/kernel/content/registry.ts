/**
 * ContentRegistry — immutable, validated view of all static definitions.
 *
 * Loading pipeline:
 *  1. Validate every manifest.
 *  2. Resolve dependencies and order packs (deps first, then load_order, then id).
 *  3. Validate every definition against its type schema.
 *  4. Detect duplicate IDs; a later pack may replace an earlier definition only
 *     if its manifest grants `permissions.override` for that ID.
 *  5. Check cross-references (e.g. a world preset's calendar exists).
 *  6. Fingerprint each pack so saves can record exactly what they were built with.
 *  7. Run whole-registry checks (content/checks.ts): graph cycles, duplicate edges, reachability.
 *
 * Errors are collected rather than thrown one at a time so a mod author sees
 * every problem in one report. A pack with errors is rejected as a whole.
 */
import type { z } from 'zod';
import { canonicalJson, fastHash } from '../core/hash';
import { satisfies } from '../core/semver';
import { REGISTRY_CHECKS } from './checks';
import { CONTENT_TYPES, REFERENCES, contentFileSchema, packManifestSchema, type ContentDefMap, type ContentType, type PackManifest } from './schema';

export interface RawPack {
  /** Where the pack came from (for error messages). */
  origin: string;
  manifest: unknown;
  files: { path: string; data: unknown }[];
}

export interface ContentIssue {
  severity: 'error' | 'warning';
  pack: string;
  path: string;
  message: string;
}

export interface LoadedPack {
  manifest: PackManifest;
  hash: string;
  definitionCount: number;
}

export interface DefinitionEntry<K extends ContentType> {
  def: ContentDefMap[K];
  pack: string;
  path: string;
  overrides?: string; // pack whose definition this replaced
}

export class ContentRegistry {
  private constructor(
    private readonly defs: Map<ContentType, Map<string, DefinitionEntry<ContentType>>>,
    readonly packs: readonly LoadedPack[],
    readonly issues: readonly ContentIssue[],
  ) {}

  get<K extends ContentType>(type: K, id: string): ContentDefMap[K] | undefined {
    return this.defs.get(type)?.get(id)?.def as ContentDefMap[K] | undefined;
  }

  require<K extends ContentType>(type: K, id: string): ContentDefMap[K] {
    const d = this.get(type, id);
    if (!d) throw new Error(`Missing ${type} definition "${id}"`);
    return d;
  }

  list<K extends ContentType>(type: K): ContentDefMap[K][] {
    return [...(this.defs.get(type)?.values() ?? [])].map((e) => e.def as ContentDefMap[K]);
  }

  /** Content types that have at least one loaded definition. */
  types(): ContentType[] {
    return [...this.defs.keys()];
  }

  entry<K extends ContentType>(type: K, id: string): DefinitionEntry<K> | undefined {
    return this.defs.get(type)?.get(id) as DefinitionEntry<K> | undefined;
  }

  /** Every definition with where it came from (and whose definition it replaced). */
  *entries(): Generator<{ type: ContentType; id: string; entry: DefinitionEntry<ContentType> }> {
    for (const [type, byType] of this.defs) for (const [id, entry] of byType) yield { type, id, entry };
  }

  /** Pack versions and fingerprints, recorded into every save. */
  lock(): { pack_id: string; version: string; hash: string }[] {
    return this.packs.map((p) => ({ pack_id: p.manifest.mod_id, version: p.manifest.version, hash: p.hash }));
  }

  get hasErrors(): boolean {
    return this.issues.some((i) => i.severity === 'error');
  }

  static load(raw: readonly RawPack[], gameVersion: string, opts: { disabled?: ReadonlySet<string> } = {}): ContentRegistry {
    const issues: ContentIssue[] = [];
    const err = (pack: string, path: string, message: string) => issues.push({ severity: 'error', pack, path, message });
    const warn = (pack: string, path: string, message: string) => issues.push({ severity: 'warning', pack, path, message });

    // 1. Manifests
    const candidates = new Map<string, { manifest: PackManifest; raw: RawPack }>();
    for (const r of raw) {
      const parsed = packManifestSchema.safeParse(r.manifest);
      if (!parsed.success) {
        err(r.origin, 'mod_manifest.json', formatZod(parsed.error));
        continue;
      }
      const m = parsed.data;
      if (opts.disabled?.has(m.mod_id)) continue;
      if (candidates.has(m.mod_id)) {
        err(m.mod_id, 'mod_manifest.json', `Duplicate pack id "${m.mod_id}" (also from ${candidates.get(m.mod_id)!.raw.origin})`);
        continue;
      }
      if (!satisfies(gameVersion, m.game_version)) {
        err(m.mod_id, 'mod_manifest.json', `Requires game version ${m.game_version}; this build is ${gameVersion}`);
        continue;
      }
      if (m.entry_points.length) warn(m.mod_id, 'mod_manifest.json', 'entry_points are ignored: executable mod scripts are not supported (use hooks; ADR-0015)');
      candidates.set(m.mod_id, { manifest: m, raw: r });
    }

    // 2. Dependency resolution (iterate until stable: a rejected pack can reject dependants)
    let changed = true;
    while (changed) {
      changed = false;
      for (const [id, c] of candidates) {
        for (const dep of c.manifest.dependencies) {
          const target = candidates.get(dep.mod_id);
          const problem = !target
            ? `Missing dependency "${dep.mod_id}"`
            : !satisfies(target.manifest.version, dep.version)
              ? `Dependency "${dep.mod_id}" is ${target.manifest.version}, requires ${dep.version}`
              : null;
          if (problem && !dep.optional) {
            err(id, 'mod_manifest.json', problem);
            candidates.delete(id);
            changed = true;
            break;
          } else if (problem) {
            warn(id, 'mod_manifest.json', `${problem} (optional)`);
          }
        }
      }
    }
    const ordered = topoOrder(candidates, (id, msg) => err(id, 'mod_manifest.json', msg));

    // 3–4. Definitions
    const defs = new Map<ContentType, Map<string, DefinitionEntry<ContentType>>>();
    const packs: LoadedPack[] = [];
    for (const { manifest, raw: r } of ordered) {
      const before = issues.filter((i) => i.severity === 'error').length;
      const staged: { type: ContentType; id: string; def: unknown; path: string }[] = [];
      for (const f of r.files) {
        const file = contentFileSchema.safeParse(f.data);
        if (!file.success) { err(manifest.mod_id, f.path, formatZod(file.error)); continue; }
        const type = file.data.type as ContentType;
        const schema = CONTENT_TYPES[type] as z.ZodType | undefined;
        if (!schema) { err(manifest.mod_id, f.path, `Unknown content type "${file.data.type}"`); continue; }
        if (manifest.content_types.length && !manifest.content_types.includes(type)) {
          warn(manifest.mod_id, f.path, `Content type "${type}" is not declared in manifest content_types`);
        }
        file.data.definitions.forEach((d, i) => {
          const parsed = schema.safeParse(d);
          if (!parsed.success) { err(manifest.mod_id, `${f.path}#${i}`, formatZod(parsed.error)); return; }
          const id = (parsed.data as { id: string }).id;
          if (staged.some((s) => s.type === type && s.id === id)) {
            err(manifest.mod_id, `${f.path}#${i}`, `Duplicate ${type} id "${id}" within pack`);
            return;
          }
          staged.push({ type, id, def: parsed.data, path: `${f.path}#${i}` });
        });
      }
      for (const s of staged) {
        const existing = defs.get(s.type)?.get(s.id);
        if (existing && !mayOverride(manifest, s.type, s.id)) {
          err(manifest.mod_id, s.path, `${s.type} "${s.id}" already defined by pack "${existing.pack}"; add it to permissions.override to replace it`);
        }
      }
      if (issues.filter((i) => i.severity === 'error').length > before) {
        err(manifest.mod_id, 'mod_manifest.json', 'Pack rejected because of the errors above');
        continue;
      }
      for (const s of staged) {
        let byType = defs.get(s.type);
        if (!byType) defs.set(s.type, (byType = new Map()));
        const existing = byType.get(s.id);
        byType.set(s.id, { def: s.def as ContentDefMap[ContentType], pack: manifest.mod_id, path: s.path, ...(existing ? { overrides: existing.pack } : {}) });
      }
      packs.push({ manifest, hash: fastHash(canonicalJson({ m: manifest, f: r.files.map((f) => [f.path, f.data]) })), definitionCount: staged.length });
    }

    // 5. References
    for (const [type, byType] of defs) {
      const extract = REFERENCES[type] as (d: unknown) => { type: ContentType; id: string; field: string }[];
      for (const [id, entry] of byType) {
        for (const ref of extract(entry.def)) {
          if (!defs.get(ref.type)?.has(ref.id)) {
            err(entry.pack, entry.path, `${type} "${id}" field "${ref.field}" references missing ${ref.type} "${ref.id}"`);
          }
        }
      }
    }
    // 6. Whole-registry checks (graph shape, cycles…) — only meaningful once references resolve.
    const registry = new ContentRegistry(defs, packs, issues);
    if (!issues.some((i) => i.severity === 'error')) for (const check of REGISTRY_CHECKS) issues.push(...check(registry));
    return registry;
  }
}

function mayOverride(m: PackManifest, type: string, id: string): boolean {
  return m.permissions.override.includes(id) || m.permissions.override.includes(`${type}:*`);
}

function topoOrder(
  candidates: Map<string, { manifest: PackManifest; raw: RawPack }>,
  onCycle: (id: string, msg: string) => void,
): { manifest: PackManifest; raw: RawPack }[] {
  const out: { manifest: PackManifest; raw: RawPack }[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const sorted = [...candidates.values()].sort((a, b) => a.manifest.load_order - b.manifest.load_order || a.manifest.mod_id.localeCompare(b.manifest.mod_id));
  const visit = (id: string, chain: string[]): boolean => {
    const s = state.get(id);
    if (s === 'done') return true;
    if (s === 'visiting') { onCycle(id, `Dependency cycle: ${[...chain, id].join(' → ')}`); return false; }
    const c = candidates.get(id);
    if (!c) return false;
    state.set(id, 'visiting');
    for (const dep of c.manifest.dependencies) {
      if (candidates.has(dep.mod_id) && !visit(dep.mod_id, [...chain, id])) { state.set(id, 'done'); return false; }
    }
    state.set(id, 'done');
    out.push(c);
    return true;
  };
  for (const c of sorted) visit(c.manifest.mod_id, []);
  return out;
}

function formatZod(e: z.ZodError): string {
  return e.issues.map((i) => `${i.path.length ? i.path.join('.') + ': ' : ''}${i.message}`).join('; ');
}
