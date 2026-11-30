/**
 * Installed mods: where they live, which are on, in what order, and what the
 * game can make of them.
 *
 * Storage (through the same ByteStorage as saves):
 *   mods/<mod_id>.arcmod   one package per installed mod (package.ts)
 *   mods/state.json        { enabled: { id: bool }, order: { id: number } }
 *
 * Loading is *resilient*: built-in packs are always on; an installed mod with
 * any error is set aside (status `failed`, with its report) together with
 * every mod that needs it, and the rest load. One broken mod never stops the
 * game from starting. Content is fixed for the lifetime of a kernel, so
 * changes made here take effect when the kernel restarts (`pendingRestart`).
 */
import { GameError } from '../core/errors';
import { ContentRegistry, type ContentIssue, type RawPack } from '../content/registry';
import { packManifestSchema, type ContentType, type PackManifest } from '../content/schema';
import type { ByteStorage } from '../save/storage';
import { readModPackage } from './package';

const DIR = 'mods';
const STATE = `${DIR}/state.json`;

export interface ModState { enabled: Record<string, boolean>; order: Record<string, number> }
export type ModStatus = 'active' | 'disabled' | 'failed';

export interface ModEntry {
  id: string;
  builtIn: boolean;
  manifest: PackManifest | null;
  /** User setting (built-in packs are always on). */
  enabled: boolean;
  status: ModStatus;
  /** Load order in effect (manifest value, or the player's override). */
  loadOrder: number;
  orderOverridden: boolean;
  definitions: number;
  issues: ContentIssue[];
  /** Definitions this mod replaces, and whose they were. */
  overrides: { type: ContentType; id: string; from: string }[];
  /** Its definitions that a later mod replaced. */
  overriddenBy: { type: ContentType; id: string; by: string }[];
  /** Text keys (per locale) it redefines over an earlier pack's text. */
  stringOverrides: { locale: string; from: string; count: number }[];
  /** Mods that depend on it (active or not). */
  dependants: string[];
}

export interface ModReport {
  mods: ModEntry[];
  /** Order in which active packs loaded. */
  loadOrder: string[];
  /** Issues of the built-in packs (a broken build; the game refuses to start a world). */
  coreIssues: ContentIssue[];
}

export interface LoadedContent { registry: ContentRegistry; report: ModReport }

/** Build the registry from built-in packs and installed mods under `state`. */
export function loadContent(bundled: readonly RawPack[], installed: readonly RawPack[], state: ModState, gameVersion: string): LoadedContent {
  const builtInIds = new Set(bundled.map((p) => manifestOf(p)?.mod_id).filter((x): x is string => !!x));
  const failed = new Map<string, ContentIssue[]>();
  // A package whose manifest is unreadable cannot even be named: set it aside before loading.
  const all = installed.map((r) => withOrder(r, state.order));
  const mods = all.filter((r) => {
    const p = packManifestSchema.safeParse(r.manifest);
    if (!p.success) failed.set(r.origin, [{ severity: 'error', pack: r.origin, path: 'mod_manifest.json', message: p.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`).join('; ') }]);
    return p.success;
  });
  const userOff = new Set(mods.map((r) => manifestOf(r)?.mod_id).filter((id): id is string => !!id && state.enabled[id] === false));
  const attribute = (issue: ContentIssue): string | null => {
    if (builtInIds.has(issue.pack)) return null;
    const byOrigin = mods.find((r) => r.origin === issue.pack);
    return byOrigin ? manifestOf(byOrigin)?.mod_id ?? issue.pack : mods.some((r) => manifestOf(r)?.mod_id === issue.pack) ? issue.pack : null;
  };
  let registry = ContentRegistry.load([...bundled, ...mods], gameVersion, { disabled: userOff });
  for (let round = 0; round < 64; round++) {
    const bad = new Map<string, ContentIssue[]>();
    for (const i of registry.issues) {
      const id = attribute(i);
      if (id && i.severity === 'error') bad.set(id, [...(bad.get(id) ?? []), i]);
    }
    if (!bad.size) break;
    for (const [id, list] of bad) failed.set(id, [...(failed.get(id) ?? []), ...list]);
    registry = ContentRegistry.load([...bundled, ...mods], gameVersion, { disabled: new Set([...userOff, ...failed.keys()]) });
  }
  return { registry, report: report(registry, bundled, all, state, failed, builtInIds) };
}

function report(registry: ContentRegistry, bundled: readonly RawPack[], mods: readonly RawPack[], state: ModState, failed: Map<string, ContentIssue[]>, builtInIds: Set<string>): ModReport {
  const loaded = new Map(registry.packs.map((p) => [p.manifest.mod_id, p]));
  const overrides = new Map<string, ModEntry['overrides']>();
  const overriddenBy = new Map<string, ModEntry['overriddenBy']>();
  for (const { type, id, entry } of registry.entries()) {
    if (!entry.overrides) continue;
    overrides.set(entry.pack, [...(overrides.get(entry.pack) ?? []), { type, id, from: entry.overrides }]);
    overriddenBy.set(entry.overrides, [...(overriddenBy.get(entry.overrides) ?? []), { type, id, by: entry.pack }]);
  }
  // Text: later tables for the same locale win key by key.
  const stringOverrides = new Map<string, ModEntry['stringOverrides']>();
  const owner = new Map<string, string>(); // locale|key → pack
  const order = registry.packs.map((p) => p.manifest.mod_id);
  const tables = registry.list('strings').map((d) => ({ d, pack: registry.entry('strings', d.id)!.pack }))
    .sort((a, b) => order.indexOf(a.pack) - order.indexOf(b.pack));
  for (const { d, pack } of tables) {
    const counts = new Map<string, number>();
    for (const key of Object.keys(d.strings)) {
      const k = `${d.locale}|${key}`;
      const prev = owner.get(k);
      if (prev && prev !== pack) counts.set(prev, (counts.get(prev) ?? 0) + 1);
      owner.set(k, pack);
    }
    for (const [from, count] of counts) stringOverrides.set(pack, [...(stringOverrides.get(pack) ?? []), { locale: d.locale, from, count }]);
  }
  const all = [...bundled.map((r) => ({ r, builtIn: true })), ...mods.map((r) => ({ r, builtIn: false }))];
  const manifests = all.map(({ r }) => manifestOf(r)).filter((m): m is PackManifest => !!m);
  const entries: ModEntry[] = all.map(({ r, builtIn }) => {
    const m = manifestOf(r);
    const id = m?.mod_id ?? r.origin;
    const enabled = builtIn || state.enabled[id] !== false;
    const issues = [...(failed.get(id) ?? []), ...registry.issues.filter((i) => i.pack === id || i.pack === r.origin)];
    const status: ModStatus = loaded.has(id) ? 'active' : !enabled ? 'disabled' : 'failed';
    if (status === 'failed' && !issues.length) issues.push({ severity: 'error', pack: id, path: 'mod_manifest.json', message: m ? 'Not loaded (a dependency is missing or failed)' : 'The manifest is not valid' });
    return {
      id, builtIn, manifest: m, enabled, status,
      loadOrder: m?.load_order ?? 0, orderOverridden: !builtIn && typeof state.order[id] === 'number',
      definitions: loaded.get(id)?.definitionCount ?? 0, issues: dedupe(issues),
      overrides: overrides.get(id) ?? [], overriddenBy: overriddenBy.get(id) ?? [], stringOverrides: stringOverrides.get(id) ?? [],
      dependants: manifests.filter((x) => x.dependencies.some((d) => d.mod_id === id)).map((x) => x.mod_id),
    };
  });
  return { mods: entries, loadOrder: order, coreIssues: registry.issues.filter((i) => builtInIds.has(i.pack)) };
}

const dedupe = (list: ContentIssue[]) => [...new Map(list.map((i) => [`${i.severity}|${i.pack}|${i.path}|${i.message}`, i])).values()];

function manifestOf(r: RawPack): PackManifest | null {
  const p = packManifestSchema.safeParse(r.manifest);
  return p.success ? p.data : null;
}
function withOrder(r: RawPack, order: Record<string, number>): RawPack {
  const m = r.manifest as { mod_id?: unknown } | null;
  const id = m && typeof m === 'object' && typeof m.mod_id === 'string' ? m.mod_id : null;
  return id && typeof order[id] === 'number' ? { ...r, manifest: { ...(r.manifest as object), load_order: order[id] } } : r;
}

/** Reads and writes installed mods and their settings. */
export class ModManager {
  private constructor(private readonly storage: ByteStorage, private state: ModState, private packs: Map<string, RawPack>, readonly unreadable: { file: string; error: string }[]) {}

  static async open(storage: ByteStorage): Promise<ModManager> {
    const state = await readState(storage);
    const packs = new Map<string, RawPack>();
    const unreadable: { file: string; error: string }[] = [];
    for (const file of (await storage.list(DIR)).filter((f) => f.endsWith('.arcmod')).sort()) {
      try {
        const bytes = await storage.read(`${DIR}/${file}`);
        if (!bytes) continue;
        const pkg = readModPackage(bytes, 'installed');
        packs.set(pkg.modId, pkg.raw);
      } catch (err) {
        unreadable.push({ file, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return new ModManager(storage, state, packs, unreadable);
  }

  installed(): RawPack[] { return [...this.packs.values()]; }
  settings(): ModState { return structuredClone(this.state); }

  /** What loading would look like with the current settings (for the UI before a restart). */
  preview(bundled: readonly RawPack[], gameVersion: string): ModReport {
    return loadContent(bundled, this.installed(), this.state, gameVersion).report;
  }

  /** Store a package. A mod cannot take a built-in pack's id; reinstalling replaces the old version (settings kept). */
  async install(bytes: Uint8Array, bundled: readonly RawPack[]): Promise<{ id: string; replaced: string | null }> {
    const pkg = readModPackage(bytes, 'installed');
    if (bundled.some((b) => (b.manifest as { mod_id?: string } | null)?.mod_id === pkg.modId)) throw new GameError('INVALID_MOD', `"${pkg.modId}" is the id of a built-in pack`);
    const before = this.packs.get(pkg.modId);
    await this.storage.write(`${DIR}/${pkg.modId}.arcmod`, bytes);
    this.packs.set(pkg.modId, pkg.raw);
    const prev = before ? manifestOf(before)?.version ?? '?' : null;
    return { id: pkg.modId, replaced: prev };
  }

  /** Remove the package. Saves keep whatever they hold of it (see ADR-0015); settings for it are forgotten. */
  async uninstall(id: string): Promise<void> {
    if (!this.packs.has(id)) throw new GameError('NOT_FOUND', `No installed mod "${id}"`);
    await this.storage.remove(`${DIR}/${id}.arcmod`);
    this.packs.delete(id);
    delete this.state.enabled[id];
    delete this.state.order[id];
    await this.writeState();
  }

  async setEnabled(id: string, enabled: boolean): Promise<void> {
    if (!this.packs.has(id)) throw new GameError('NOT_FOUND', `No installed mod "${id}"`);
    if (enabled) delete this.state.enabled[id]; else this.state.enabled[id] = false;
    await this.writeState();
  }

  /** Override the manifest's load order (null restores it). Dependencies still load first. */
  async setOrder(id: string, order: number | null): Promise<void> {
    if (!this.packs.has(id)) throw new GameError('NOT_FOUND', `No installed mod "${id}"`);
    if (order === null) delete this.state.order[id];
    else if (!Number.isInteger(order) || order < -1000 || order > 1000) throw new GameError('VALIDATION', 'Load order must be a whole number from −1000 to 1000');
    else this.state.order[id] = order;
    await this.writeState();
  }

  private async writeState(): Promise<void> {
    await this.storage.write(STATE, new TextEncoder().encode(JSON.stringify(this.state)));
  }
}

async function readState(storage: ByteStorage): Promise<ModState> {
  try {
    const bytes = await storage.read(STATE);
    if (!bytes) return { enabled: {}, order: {} };
    const s = JSON.parse(new TextDecoder().decode(bytes)) as Partial<ModState>;
    const clean = <T>(o: unknown, ok: (v: unknown) => v is T): Record<string, T> =>
      o && typeof o === 'object' ? Object.fromEntries(Object.entries(o).filter(([, v]) => ok(v))) as Record<string, T> : {};
    return { enabled: clean(s.enabled, (v): v is boolean => typeof v === 'boolean'), order: clean(s.order, (v): v is number => Number.isInteger(v)) };
  } catch {
    // A damaged settings file must not lock the player out: start from "everything installed is on".
    return { enabled: {}, order: {} };
  }
}
