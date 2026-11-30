/**
 * GameEngine — host-agnostic facade over sessions and saves. The worker wraps
 * it in a message protocol; tests drive it directly.
 *
 * All public methods are serialised through one queue: an autosave triggered
 * by the app going to the background can never interleave with a command.
 */
import type { SqlJsStatic } from 'sql.js';
import type { ContentRegistry } from './content/registry';
import { GameError, serializeError } from './core/errors';
import { canonicalJson, fastHash } from './core/hash';
import { analyse } from './content/analysis';
import type { DomainEvent } from './core/events';
import type { LogHub } from './core/logger';
import { LATEST_SCHEMA_VERSION } from './data/migrations';
import type { ClockNow } from './modules/clock/clock.module';
import type { CommandOutcome, DispatchOptions, NewGameSetup } from './runtime';
import { readHeader, type SaveHeader, type SaveKind } from './save/envelope';
import { SaveService, type SlotSummary } from './save/save-service';
import type { ByteStorage } from './save/storage';
import { GameSession, type LoadReport } from './session';
import type { RawPack } from './content/registry';
import type { ModManager, ModReport } from './mods/manager';

export const AUTOSAVE_SLOTS = ['auto_1', 'auto_2', 'auto_3'] as const;

export interface EngineDeps {
  SQL: SqlJsStatic;
  content: ContentRegistry;
  logs: LogHub;
  storage: ByteStorage;
  gameVersion: string;
  now?: () => Date;
  /** Installed mods (absent: built-in packs only, e.g. tests and tools). */
  mods?: { manager: ModManager; bundled: readonly RawPack[]; loaded: ModReport };
}

/**
 * The world was rebuilt in 0.18.0 (docs/WORLD_BIBLE.md): saves made before that hold
 * a different world and are refused with a clear reason instead of loading broken.
 */
export const WORLD_ERA = '0.18.0';
export function isLegacyWorld(version: string): boolean {
  const a = version.split(/[.-]/).map((x) => parseInt(x, 10) || 0), b = WORLD_ERA.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) < b[i]!;
  return false;
}

/** What a save needs that the current content may not provide. */
export interface SaveCompat {
  /** Packs the save was made with that are not loaded now (installed: present but off or failing). */
  missing: { id: string; version: string; installed: boolean }[];
  /** Packs loaded at a different version or with different content. */
  changed: { id: string; from: string; to: string }[];
  /** Packs loaded now that the save has never seen. */
  added: { id: string; version: string }[];
  /** Made in the old world (before WORLD_ERA): cannot be loaded. */
  legacy: boolean;
}

export interface InspectView {
  packs: { id: string; name: string; version: string; types: Record<string, number> }[];
  issues: import('./content/registry').ContentIssue[];
  findings: import('./content/analysis').Finding[];
  dialogues: { id: string; pack: string; npc: string | null; nodes: number }[];
}

export interface DialogueFlow {
  id: string; start: string; offer: { label_key: string; conditions: string | null } | null;
  nodes: { id: string; text_key: string; end: boolean; next: string | null; effects: string[];
    choices: { id: string; text_key: string; next: string | null; conditions: string | null; effects: string[]; check: { label: string; success: string; failure: string } | null; branches: { if: string; next: string }[] }[] }[];
}

export interface ModsView {
  /** What is loaded in this kernel. */
  loaded: ModReport;
  /** What would load after a restart with the current settings. */
  next: ModReport;
  pendingRestart: boolean;
  unreadable: { file: string; error: string }[];
}

export interface SessionSnapshot {
  clock: ClockNow;
  seed: string;
  playtimeSeconds: number;
  slot: string | null;
}

export interface LoadResult { snapshot: SessionSnapshot; report: LoadReport; recoveredFrom?: 'bak' | 'tmp' }

export interface NewGameOptions {
  /** For labelling saves in the world's own calendar before a world is open. */
  calendars: import('./content/schema').CalendarDef[];
  presets: import('./content/schema').RulePresetDef[];
  worldPresets: import('./content/schema').WorldPresetDef[];
  species: import('./content/schema').SpeciesDef[];
  backgrounds: import('./content/schema').BackgroundDef[];
  attributePresets: import('./content/schema').AttributePresetDef[];
  skills: import('./content/schema').SkillDef[];
  currencies: import('./content/schema').CurrencyDef[];
  newGameRules: import('./content/schema').RuleDef[];
  /** Interface themes from the loaded content (core and mods). */
  themes: import('./content/mod-schema').ThemeDef[];
}

export interface Diagnostics {
  gameVersion: string;
  schemaVersion: number;
  packs: { id: string; version: string; hash: string; definitions: number }[];
  contentIssues: { severity: string; pack: string; path: string; message: string }[];
  commands: string[];
  session: null | {
    modules: string[];
    actionCount: number;
    eventCount: number;
    recentActions: { action_id: string; command: string; source: string; started_minute: number; ended_minute: number; status: string }[];
    recentEvents: { event_id: string; type: string; action_id: string; world_minute: number; status: string }[];
    problems: { module: string; problem: string }[];
    npcLevels: Record<string, number> | null;
  };
}

export class GameEngine {
  private session: GameSession | null = null;
  private currentSlot: string | null = null;
  private queue: Promise<unknown> = Promise.resolve();
  private autosaveIndex = 0;
  private readonly saves: SaveService;
  private readonly eventListeners = new Set<(e: DomainEvent[]) => void>();

  private readonly installedAtStart: string;

  constructor(private readonly deps: EngineDeps) {
    this.saves = new SaveService(deps.storage, deps.logs.logger('save'));
    this.installedAtStart = deps.mods ? installedSignature(deps.mods.manager.installed()) : '';
  }

  /** Subscribe to committed domain events of whichever session is open. */
  onEvents(fn: (e: DomainEvent[]) => void): () => void {
    this.eventListeners.add(fn);
    return () => this.eventListeners.delete(fn);
  }

  private serial<T>(fn: () => Promise<T> | T): Promise<T> {
    const run = this.queue.then(fn, fn);
    this.queue = run.catch(() => undefined);
    return run;
  }

  private attach(s: GameSession): void {
    this.session?.close();
    this.session = s;
    s.runtime.onCommitted((events) => { for (const l of this.eventListeners) l(events); });
  }

  private require(): GameSession {
    if (!this.session) throw new GameError('NO_SESSION', 'No world is open');
    return this.session;
  }

  private snapshotOf(s: GameSession): SessionSnapshot {
    return { clock: s.query<ClockNow>('clock.now'), seed: s.query<{ worldSeed: string }>('session.info').worldSeed, playtimeSeconds: s.playtimeSeconds(), slot: this.currentSlot };
  }

  newGame(setup: NewGameSetup): Promise<SessionSnapshot> {
    return this.serial(() => {
      const s = GameSession.create(this.sessionDeps(), setup);
      this.attach(s);
      this.currentSlot = null;
      return this.snapshotOf(s);
    });
  }

  load(slot: string): Promise<LoadResult> {
    return this.serial(async () => {
      const loaded = await this.saves.load(slot);
      if (isLegacyWorld(loaded.header.gameVersion)) throw new GameError('INCOMPATIBLE_SAVE', `This save (${loaded.header.gameVersion}) belongs to the old world, retired in ${WORLD_ERA}`, { legacy: true, gameVersion: loaded.header.gameVersion });
      const { session, report } = GameSession.open(this.sessionDeps(), loaded.payload);
      this.attach(session);
      this.currentSlot = slot.startsWith('auto_') || slot === 'quick' ? null : slot;
      return { snapshot: this.snapshotOf(session), report, ...(loaded.recoveredFrom ? { recoveredFrom: loaded.recoveredFrom } : {}) };
    });
  }

  dispatch<R = unknown>(type: string, payload: unknown, opts?: DispatchOptions): Promise<CommandOutcome<R>> {
    return this.serial(() => {
      try {
        return this.require().dispatch<R>(type, payload, opts);
      } catch (err) {
        return { ok: false as const, error: serializeError(err) };
      }
    });
  }

  query<R = unknown>(name: string, args?: unknown): Promise<R> {
    return this.serial(() => this.require().query<R>(name, args));
  }

  snapshot(): Promise<SessionSnapshot | null> {
    return this.serial(() => (this.session ? this.snapshotOf(this.session) : null));
  }

  save(slot: string, kind: SaveKind = 'manual', label = ''): Promise<SaveHeader> {
    return this.serial(async () => {
      const s = this.require();
      const { bytes } = await s.snapshot(slot, kind, label);
      const header = await this.saves.write(slot, bytes);
      if (kind === 'manual') this.currentSlot = slot;
      return header;
    });
  }

  /** Rotate through AUTOSAVE_SLOTS so one bad autosave never replaces the only copy. */
  autosave(reason: string): Promise<SaveHeader | null> {
    return this.serial(async () => {
      if (!this.session) return null;
      const slot = AUTOSAVE_SLOTS[this.autosaveIndex % AUTOSAVE_SLOTS.length]!;
      this.autosaveIndex++;
      const { bytes } = await this.session.snapshot(slot, 'auto', reason);
      return this.saves.write(slot, bytes);
    });
  }

  listSaves(): Promise<(SlotSummary & { compat: SaveCompat | null })[]> {
    return this.serial(async () => (await this.saves.list()).map((s) => ({ ...s, compat: s.header ? { ...this.compat(s.header.content), legacy: isLegacyWorld(s.header.gameVersion) } : null })));
  }

  private compat(saved: { pack_id: string; version: string; hash: string }[]): Omit<SaveCompat, 'legacy'> {
    const now = new Map(this.deps.content.lock().map((p) => [p.pack_id, p]));
    const was = new Set(saved.map((p) => p.pack_id));
    const installed = new Set(this.deps.mods?.manager.installed().map((r) => (r.manifest as { mod_id: string }).mod_id) ?? []);
    return {
      missing: saved.filter((p) => !now.has(p.pack_id)).map((p) => ({ id: p.pack_id, version: p.version, installed: installed.has(p.pack_id) })),
      changed: saved.filter((p) => now.has(p.pack_id) && now.get(p.pack_id)!.hash !== p.hash).map((p) => ({ id: p.pack_id, from: p.version, to: now.get(p.pack_id)!.version })),
      added: [...now.values()].filter((p) => !was.has(p.pack_id)).map((p) => ({ id: p.pack_id, version: p.version })),
    };
  }

  // ── content inspector (Part 22): what is loaded, from where, and what looks wrong ──
  inspect(): Promise<InspectView> {
    return this.serial(() => {
      const c = this.deps.content;
      const byPack = new Map<string, Record<string, number>>();
      for (const { type, entry } of c.entries()) {
        const m = byPack.get(entry.pack) ?? {};
        m[type] = (m[type] ?? 0) + 1;
        byPack.set(entry.pack, m);
      }
      return {
        packs: c.packs.map((p) => ({ id: p.manifest.mod_id, name: p.manifest.name, version: p.manifest.version, types: byPack.get(p.manifest.mod_id) ?? {} })),
        issues: [...c.issues],
        findings: analyse(c),
        dialogues: c.list('dialogue').map((d) => ({ id: d.id, pack: c.entry('dialogue', d.id)!.pack, npc: d.npc ?? null, nodes: Object.keys(d.nodes).length })).sort((a, b) => a.id.localeCompare(b.id)),
      };
    });
  }

  /** One dialogue as a graph: nodes, where each choice leads, and under what conditions (compact JSON). */
  dialogueFlow(id: string): Promise<DialogueFlow | null> {
    return this.serial(() => {
      const d = this.deps.content.get('dialogue', id);
      if (!d) return null;
      const j = (x: unknown) => (x === undefined ? null : JSON.stringify(x));
      return {
        id: d.id, start: d.start, offer: d.offer ? { label_key: d.offer.label_key, conditions: j(d.offer.conditions) } : null,
        nodes: Object.entries(d.nodes).map(([nid, n]) => ({
          id: nid, text_key: n.text_key, end: !!n.end, next: n.next ?? null, effects: n.effects.map((e) => j(e)!),
          choices: (n.choices ?? []).map((ch) => ({
            id: ch.id, text_key: ch.text_key, next: ch.next ?? null, conditions: j(ch.conditions), effects: ch.effects.map((e) => j(e)!),
            check: ch.check ? { label: `${ch.check.attribute}${ch.check.skill ? `+${ch.check.skill}` : ''} DC ${ch.check.dc}`, success: ch.check.success, failure: ch.check.failure } : null,
            branches: (ch.branches ?? []).map((b) => ({ if: j(b.if)!, next: b.next })),
          })),
        })),
      };
    });
  }

  // ── mods (changes apply when the kernel restarts: content is fixed for its lifetime) ──
  mods(): Promise<ModsView> {
    return this.serial(() => this.modsView());
  }

  installMod(bytes: Uint8Array): Promise<ModsView & { installed: { id: string; replaced: string | null } }> {
    return this.serial(async () => {
      const m = this.requireMods();
      const installed = await m.manager.install(bytes, m.bundled);
      return { ...this.modsView(), installed };
    });
  }

  uninstallMod(id: string): Promise<ModsView> {
    return this.serial(async () => { await this.requireMods().manager.uninstall(id); return this.modsView(); });
  }

  setModEnabled(id: string, enabled: boolean): Promise<ModsView> {
    return this.serial(async () => { await this.requireMods().manager.setEnabled(id, enabled); return this.modsView(); });
  }

  setModOrder(id: string, order: number | null): Promise<ModsView> {
    return this.serial(async () => { await this.requireMods().manager.setOrder(id, order); return this.modsView(); });
  }

  private requireMods() {
    if (!this.deps.mods) throw new GameError('NOT_FOUND', 'Mods are not available in this host');
    return this.deps.mods;
  }

  private modsView(): ModsView {
    const m = this.deps.mods;
    if (!m) {
      const loaded: ModReport = { mods: [], loadOrder: this.deps.content.packs.map((p) => p.manifest.mod_id), coreIssues: [...this.deps.content.issues] };
      return { loaded, next: loaded, pendingRestart: false, unreadable: [] };
    }
    const next = m.manager.preview(m.bundled, this.deps.gameVersion);
    const sig = (r: ModReport) => JSON.stringify(r.loadOrder.map((id) => [id, r.mods.find((x) => x.id === id)?.manifest?.version]));
    return { loaded: m.loaded, next, pendingRestart: sig(next) !== sig(m.loaded) || installedSignature(m.manager.installed()) !== this.installedAtStart, unreadable: m.manager.unreadable };
  }

  deleteSave(slot: string): Promise<void> {
    return this.serial(() => this.saves.remove(slot));
  }

  exportSave(slot: string): Promise<Uint8Array> {
    return this.serial(() => this.saves.exportBytes(slot));
  }

  /** Validate an external save file and store it in `slot`. It is not opened as a world until loaded. */
  importSave(slot: string, bytes: Uint8Array): Promise<SaveHeader> {
    return this.serial(async () => {
      const { header } = readHeader(bytes);
      if (header.schemaVersion > LATEST_SCHEMA_VERSION) throw new GameError('INCOMPATIBLE_SAVE', 'Save was made by a newer version of the game');
      return this.saves.write(slot, bytes);
    });
  }

  closeSession(): Promise<void> {
    return this.serial(() => {
      this.session?.close();
      this.session = null;
      this.currentSlot = null;
    });
  }

  /** Static choices for the new-world screen (no world needs to be open). */
  newGameOptions(): Promise<NewGameOptions> {
    return this.serial(() => {
      const c = this.deps.content;
      return {
        presets: [...c.list('rule_preset')].sort((a, b) => Number(b.recommended) - Number(a.recommended) || a.order - b.order),
        worldPresets: c.list('world_preset'),
        species: c.list('species').filter((s) => s.playable),
        backgrounds: c.list('background'),
        attributePresets: c.list('attribute_preset'),
        skills: c.list('skill'),
        currencies: [...c.list('currency')].sort((a, b) => b.value - a.value),
        newGameRules: c.list('rule').filter((r) => r.new_game_only),
        calendars: c.list('calendar'),
        themes: [...c.list('theme')].sort((a, b) => a.order - b.order || a.id.localeCompare(b.id)),
      };
    });
  }

  diagnostics(): Promise<Diagnostics> {
    return this.serial(() => {
      const c = this.deps.content;
      const s = this.session;
      return {
        gameVersion: this.deps.gameVersion,
        schemaVersion: LATEST_SCHEMA_VERSION,
        packs: c.packs.map((p) => ({ id: p.manifest.mod_id, version: p.manifest.version, hash: p.hash, definitions: p.definitionCount })),
        contentIssues: [...c.issues],
        commands: s ? s.runtime.commandTypes() : [],
        session: s
          ? {
              modules: s.runtime.moduleList.map((m) => m.id),
              actionCount: s.db.get<{ n: number }>('SELECT count(*) AS n FROM action_log')!.n,
              eventCount: s.db.get<{ n: number }>('SELECT count(*) AS n FROM event_log')!.n,
              recentActions: s.db.all('SELECT action_id, command, source, started_minute, ended_minute, status FROM action_log ORDER BY seq DESC LIMIT 20') as never,
              recentEvents: s.db.all('SELECT event_id, type, action_id, world_minute, status FROM event_log ORDER BY seq DESC LIMIT 30') as never,
              problems: s.runtime.verify(),
              npcLevels: s.runtime.hasQuery('npcs.levels') ? s.query<Record<string, number>>('npcs.levels') : null,
            }
          : null,
      };
    });
  }

  private sessionDeps() {
    return { SQL: this.deps.SQL, content: this.deps.content, logs: this.deps.logs, gameVersion: this.deps.gameVersion, ...(this.deps.now ? { now: this.deps.now } : {}) };
  }
}

/** Which packages are installed, by content (a reinstall with changed files counts as a change). */
function installedSignature(packs: readonly RawPack[]): string {
  return JSON.stringify(packs.map((p) => [(p.manifest as { mod_id: string }).mod_id, fastHash(canonicalJson(p.files))]).sort());
}
