/**
 * GameRuntime — module registry, command bus, query bus and event bus bound to
 * one open world database.
 *
 * Execution model (see docs/ARCHITECTURE.md §4):
 *   dispatch(command)
 *     └─ BEGIN (savepoint)
 *          validate → execute            (owner module mutates its own tables)
 *          drain event queue             (each subscriber in its own savepoint;
 *                                          a failing subscriber is rolled back
 *                                          alone and reported, not swallowed)
 *          flush RNG stream states
 *          append action_log row
 *        COMMIT — or ROLLBACK everything on any unhandled error
 *     └─ publish committed events to UI listeners
 *
 * Nothing outside the transaction can observe a half-applied action.
 */
import { z } from 'zod';
import type { ContentRegistry } from './content/registry';
import { GameError, serializeError, type SerializedError } from './core/errors';
import { EVENT_LIMITS, EVENT_TYPE, type DomainEvent, type EmitSpec } from './core/events';
import type { Logger } from './core/logger';
import { Rng, seedState, streamSeed, type RngState } from './core/rng';
import { readOnlyDb, type SqlDb } from './data/sql';

// ───────────────────────────── public types ─────────────────────────────

export interface QueryContext {
  readonly db: SqlDb;
  readonly content: ContentRegistry;
  query<R = unknown>(name: string, args?: unknown): R;
  /** Whether an (optional) module providing this query is installed. */
  hasQuery(name: string): boolean;
  worldMinute(): number;
}

export interface CommandContext extends QueryContext {
  readonly actionId: string;
  readonly actor: string;
  /** Module (or 'player' / 'system') on whose behalf this code runs. */
  readonly source: string;
  readonly log: Logger;
  rng(stream: string): Rng;
  nextId(prefix: string): string;
  /** Emit a domain event. Returns null if its dedupeKey was already used. */
  emit<P>(spec: EmitSpec<P>): DomainEvent<P> | null;
  /** Run another command inside this action's transaction. */
  dispatch<R = unknown>(type: string, payload: unknown): R;
  /** Whether an (optional) module providing this command is installed. */
  hasCommand(type: string): boolean;
  /**
   * Deliver every event emitted so far (and the reactions to them) right now.
   * Composite commands call this at consistent points — e.g. on arriving at
   * each stop of a journey — so subscribers act before the next step begins.
   */
  settle(): void;
}

export interface CommandDef<P = unknown, R = unknown> {
  type: string;
  owner: string;
  schema: z.ZodType<P>;
  /** Business-rule check; return a human-readable reason to refuse, or null. */
  validate?(ctx: CommandContext, payload: P): string | null;
  execute(ctx: CommandContext, payload: P): R;
  /** Exclude from action_log (high-frequency internal bookkeeping). Default false. */
  unlogged?: boolean;
}

export type QueryFn<A = unknown, R = unknown> = (ctx: QueryContext, args: A) => R;
export type EventHandler = (ctx: CommandContext, event: DomainEvent) => void;

export interface ModuleApi {
  readonly log: Logger;
  readonly content: ContentRegistry;
  command<P, R>(def: CommandDef<P, R>): void;
  query<A, R>(name: string, fn: QueryFn<A, R>): void;
  /** Subscribe to an event type. Lower `order` runs first (defines pipeline order). */
  on(type: string, handler: EventHandler, opts?: { order?: number }): void;
  /** The clock module registers the authoritative world-time reader. */
  provideTimeSource(fn: (db: SqlDb) => number): void;
  /**
   * Register a gate on player actions: called before every command dispatched
   * with source `player`; returning a reason refuses it (e.g. "you are in a
   * fight", "you have died"). Gates see the command type so they can allow
   * the commands that belong to the state they guard.
   */
  gate(fn: (ctx: QueryContext, commandType: string) => string | null): void;
}

export interface GameModule {
  readonly id: string;
  readonly dependsOn?: readonly string[];
  /** Tables this module is the sole writer of. */
  readonly ownsTables: readonly string[];
  install(api: ModuleApi): void;
  /** Seed initial state inside the new-game action. */
  initialize?(ctx: CommandContext, setup: NewGameSetup): void;
  /**
   * Runs inside the post-load action, after schema migrations. Use it for
   * upgrades that need content (e.g. place an entity added by a new module).
   */
  onLoad?(ctx: CommandContext): void;
  /** Check invariants after a load. Return problem descriptions (empty = healthy). */
  verify?(ctx: QueryContext): string[];
}

export interface NewGameSetup {
  seed: string;
  presetId: string;
  /** Rule preset chosen at new game (content type `rule_preset`); its values apply before `rules`. */
  rulePreset?: string;
  /** Explicit rule values chosen at new game, by rule id (validated by the rules module). */
  rules: Record<string, unknown>;
  /** The player character (validated by the character module). Absent = created later in play. */
  character?: unknown;
}

export interface SubscriberFailure {
  eventId: string;
  eventType: string;
  module: string;
  error: SerializedError;
}

export type CommandOutcome<R = unknown> =
  | { ok: true; actionId: string; result: R; events: DomainEvent[]; warnings: SubscriberFailure[] }
  | { ok: false; error: SerializedError };

export interface DispatchOptions {
  actor?: string;
  source?: string;
}

// ───────────────────────────── implementation ─────────────────────────────

interface Subscriber { module: string; order: number; seq: number; handler: EventHandler }
interface ScopeMark { q: number; e: number; f: number; c: number }

const KERNEL = 'kernel';

class ActionScope {
  readonly queue: DomainEvent[] = [];
  readonly emitted: DomainEvent[] = [];
  readonly failures: SubscriberFailure[] = [];
  readonly rngCache = new Map<string, Rng>();
  /** Index of the next queued event to deliver. */
  cursor = 0;
  nestedCommands = 0;
  constructor(readonly rootActionId: string, readonly actor: string) {}

  mark(): ScopeMark { return { q: this.queue.length, e: this.emitted.length, f: this.failures.length, c: this.cursor }; }
  /** Forget everything recorded after `m` — used when the work since `m` was rolled back. */
  truncate(m: ScopeMark): void {
    this.queue.length = m.q;
    this.emitted.length = m.e;
    this.failures.length = m.f;
    this.cursor = Math.min(this.cursor, m.c);
  }
  partialEventIds(): Set<string> { return new Set(this.failures.map((f) => f.eventId)); }
  snapshotRng(): Map<string, RngState> { return new Map([...this.rngCache].map(([k, r]) => [k, r.state()])); }
  restoreRng(s: Map<string, RngState>): void {
    for (const k of [...this.rngCache.keys()]) if (!s.has(k)) this.rngCache.delete(k);
    for (const [k, st] of s) this.rngCache.set(k, new Rng(st));
  }
}

export class GameRuntime {
  private readonly modules = new Map<string, GameModule>();
  private readonly commands = new Map<string, CommandDef<unknown, unknown>>();
  private readonly queries = new Map<string, { owner: string; fn: QueryFn }>();
  private readonly subscribers = new Map<string, Subscriber[]>();
  private readonly listeners = new Set<(events: DomainEvent[]) => void>();
  private timeSource: (db: SqlDb) => number = () => 0;
  private readonly gates: { module: string; fn: (ctx: QueryContext, commandType: string) => string | null }[] = [];
  private subSeq = 0;
  private scope: ActionScope | null = null;

  constructor(
    readonly db: SqlDb,
    readonly content: ContentRegistry,
    private readonly log: Logger,
    modules: readonly GameModule[],
  ) {
    this.roDb = readOnlyDb(db);
    for (const m of orderModules(modules)) this.install(m);
    this.registerBuiltins();
  }

  /** Kernel-owned commands that coordinate all modules. */
  private registerBuiltins(): void {
    const setupSchema = z.strictObject({
      seed: z.string().min(1).max(200),
      presetId: z.string().min(1),
      rulePreset: z.string().min(1).optional(),
      rules: z.record(z.string(), z.unknown()).default({}),
      character: z.unknown().optional(),
    });
    this.commands.set('kernel.new_game', {
      type: 'kernel.new_game',
      owner: KERNEL,
      schema: setupSchema,
      validate: (ctx) => {
        if (ctx.source !== 'system') return 'Only the system may create a world';
        if (ctx.db.get("SELECT 1 AS x FROM save_metadata WHERE key = 'world_preset'")) return 'World already initialised';
        return null;
      },
      execute: (ctx, raw) => {
        const setup = raw as NewGameSetup;
        const scope = this.scope!;
        // Modules initialise in dependency order, each under its own identity.
        for (const m of this.modules.values()) m.initialize?.(this.commandContext(scope, ctx.actionId, m.id, m.id), setup);
        ctx.emit({ type: 'world.created', payload: { seed: setup.seed, presetId: setup.presetId }, dedupeKey: 'world.created' });
        return { presetId: setup.presetId };
      },
    } as CommandDef<unknown, unknown>);

    this.commands.set('kernel.after_load', {
      type: 'kernel.after_load',
      owner: KERNEL,
      schema: z.strictObject({}),
      validate: (ctx) => (ctx.source === 'system' ? null : 'Only the system may run post-load upgrades'),
      execute: (ctx) => {
        const scope = this.scope!;
        const ran: string[] = [];
        for (const m of this.modules.values()) {
          if (!m.onLoad) continue;
          m.onLoad(this.commandContext(scope, ctx.actionId, m.id, m.id));
          ran.push(m.id);
        }
        return { modules: ran };
      },
    } as CommandDef<unknown, unknown>);
  }

  // ── module installation ──

  private install(m: GameModule): void {
    if (this.modules.has(m.id)) throw new GameError('INVARIANT', `Module "${m.id}" installed twice`);
    this.modules.set(m.id, m);
    const log = this.log.child(m.id);
    const api: ModuleApi = {
      log,
      content: this.content,
      command: (def) => {
        if (def.owner !== m.id) throw new GameError('INVARIANT', `Module "${m.id}" registered command "${def.type}" owned by "${def.owner}"`);
        if (!def.type.startsWith(`${m.id}.`)) throw new GameError('INVARIANT', `Command "${def.type}" must be namespaced "${m.id}.*"`);
        if (this.commands.has(def.type)) throw new GameError('INVARIANT', `Duplicate command "${def.type}"`);
        this.commands.set(def.type, def as CommandDef<unknown, unknown>);
      },
      query: (name, fn) => {
        if (!name.startsWith(`${m.id}.`)) throw new GameError('INVARIANT', `Query "${name}" must be namespaced "${m.id}.*"`);
        if (this.queries.has(name)) throw new GameError('INVARIANT', `Duplicate query "${name}"`);
        this.queries.set(name, { owner: m.id, fn: fn as QueryFn });
      },
      on: (type, handler, opts) => {
        if (!EVENT_TYPE.test(type)) throw new GameError('INVARIANT', `Invalid event type "${type}"`);
        const list = this.subscribers.get(type) ?? [];
        list.push({ module: m.id, order: opts?.order ?? 100, seq: ++this.subSeq, handler });
        list.sort((a, b) => a.order - b.order || a.seq - b.seq);
        this.subscribers.set(type, list);
      },
      provideTimeSource: (fn) => { this.timeSource = fn; },
      gate: (fn) => { this.gates.push({ module: m.id, fn }); },
    };
    m.install(api);
  }

  get moduleList(): readonly GameModule[] { return [...this.modules.values()]; }
  hasCommand(type: string): boolean { return this.commands.has(type); }
  hasQuery(name: string): boolean { return this.queries.has(name); }
  commandTypes(): string[] { return [...this.commands.keys()].sort(); }

  /** Listen to committed events (UI, notifications). Never called inside a transaction. */
  onCommitted(fn: (events: DomainEvent[]) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  worldMinute(): number { return this.timeSource(this.db); }

  // ── queries ──

  query<R = unknown>(name: string, args?: unknown): R {
    const q = this.queries.get(name);
    if (!q) throw new GameError('NOT_FOUND', `Unknown query "${name}"`);
    // Queries are read-only by construction: they receive a connection view with no way to write.
    return q.fn(this.queryContext(), args) as R;
  }
  private readonly roDb: SqlDb;

  private queryContext(): QueryContext {
    return { db: this.roDb, content: this.content, query: (n, a) => this.query(n, a), hasQuery: (n) => this.queries.has(n), worldMinute: () => this.worldMinute() };
  }

  // ── commands ──

  dispatch<R = unknown>(type: string, payload: unknown, opts: DispatchOptions = {}): CommandOutcome<R> {
    if (this.scope) {
      return { ok: false, error: { code: 'INVARIANT', message: `Re-entrant dispatch of "${type}" — use ctx.dispatch inside commands` } };
    }
    const def = this.commands.get(type);
    if (!def) return { ok: false, error: { code: 'NOT_FOUND', message: `Unknown command "${type}"` } };
    const parsed = def.schema.safeParse(payload);
    if (!parsed.success) {
      return { ok: false, error: { code: 'VALIDATION', message: `Invalid payload for "${type}"`, details: { issues: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })) } } };
    }
    if ((opts.source ?? 'player') === 'player') {
      for (const g of this.gates) {
        const reason = g.fn(this.queryContext(), type);
        if (reason) return { ok: false, error: { code: 'VALIDATION', message: reason, details: { gate: g.module } } };
      }
    }
    let actionId = '';
    let scope: ActionScope | null = null;
    try {
      const result = this.db.transaction(() => {
        actionId = this.allocId('act');
        scope = this.scope = new ActionScope(actionId, opts.actor ?? 'player');
        const r = this.runCommand(def, parsed.data, actionId, null, opts.source ?? 'player');
        this.drain(scope);
        this.flushRng(scope);
        for (const evId of scope.partialEventIds()) this.db.run("UPDATE event_log SET status = 'partial' WHERE event_id = ?", [evId]);
        if (scope.failures.length && !def.unlogged) this.db.run("UPDATE action_log SET status = 'partial' WHERE action_id = ?", [actionId]);
        return r;
      });
      const s = scope as unknown as ActionScope;
      this.scope = null;
      for (const f of s.failures) this.log.error('subscriber failed', { ...f });
      this.publish(s.emitted);
      return { ok: true, actionId, result: result as R, events: s.emitted, warnings: s.failures };
    } catch (err) {
      this.scope = null;
      const e = serializeError(err);
      if (e.code === 'VALIDATION') this.log.info('command refused', { type, reason: e.message });
      else this.log.error('command failed', { type, error: e });
      return { ok: false, error: e };
    }
  }

  private runCommand(def: CommandDef<unknown, unknown>, payload: unknown, actionId: string, parent: string | null, source: string): unknown {
    const scope = this.scope!;
    const started = this.worldMinute();
    const ctx = this.commandContext(scope, actionId, def.owner, source);
    const reason = def.validate?.(ctx, payload) ?? null;
    if (reason) throw new GameError('VALIDATION', reason, { command: def.type });
    const before = scope.emitted.length;
    const drawsBefore = totalDraws(scope);
    const result = def.execute(ctx, payload);
    if (!def.unlogged) {
      this.db.run(
        `INSERT INTO action_log (action_id, command, actor, source, parent_action, started_minute, ended_minute, payload, result, rng_draws, event_count, status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'ok')`,
        [actionId, def.type, scope.actor, source, parent, started, this.worldMinute(), JSON.stringify(payload ?? null), JSON.stringify(result ?? null), totalDraws(scope) - drawsBefore, scope.emitted.length - before],
      );
    }
    return result;
  }

  private commandContext(scope: ActionScope, actionId: string, module: string, source: string, depth = 0): CommandContext {
    const q = this.queryContext();
    return {
      ...q,
      db: this.db, // commands (unlike queries) may write — only to their own module's tables
      actionId,
      actor: scope.actor,
      source,
      log: this.log.child(module),
      rng: (stream) => this.rngFor(scope, stream),
      nextId: (prefix) => this.allocId(prefix),
      emit: (spec) => this.emit(scope, spec, module, actionId, depth),
      dispatch: (type, payload) => this.nested(scope, type, payload, actionId, module),
      hasCommand: (type) => this.commands.has(type),
      settle: () => this.drain(scope),
    };
  }

  private nested<R>(scope: ActionScope, type: string, payload: unknown, parent: string, source: string): R {
    if (++scope.nestedCommands > EVENT_LIMITS.maxNestedCommands) {
      throw new GameError('LIMIT', `More than ${EVENT_LIMITS.maxNestedCommands} nested commands in one action`);
    }
    const def = this.commands.get(type);
    if (!def) throw new GameError('NOT_FOUND', `Unknown command "${type}"`);
    const parsed = def.schema.safeParse(payload);
    if (!parsed.success) throw new GameError('VALIDATION', `Invalid payload for "${type}"`, { issues: parsed.error.issues.map((i) => i.message) });
    const mark = scope.mark();
    try {
      // Synchronous semantics: when ctx.dispatch() returns, the nested command's
      // events — and every reaction to them — have been processed. A traveller's
      // clock.advance therefore runs all time-driven systems before the next hop.
      return this.db.transaction(() => {
        const r = this.runCommand(def, parsed.data, this.allocId('act'), parent, source);
        this.drain(scope);
        return r;
      }) as R;
    } catch (err) {
      scope.truncate(mark); // events from the rolled-back command no longer exist
      throw err;
    }
  }

  private emit<P>(scope: ActionScope, spec: EmitSpec<P>, source: string, actionId: string, depth: number): DomainEvent<P> | null {
    if (!EVENT_TYPE.test(spec.type)) throw new GameError('INVARIANT', `Invalid event type "${spec.type}"`);
    if (depth > EVENT_LIMITS.maxDepth) throw new GameError('LIMIT', `Event cascade deeper than ${EVENT_LIMITS.maxDepth} at "${spec.type}"`);
    if (scope.emitted.length >= EVENT_LIMITS.maxEventsPerAction) throw new GameError('LIMIT', `More than ${EVENT_LIMITS.maxEventsPerAction} events in one action`);
    if (spec.dedupeKey) {
      const seen = this.db.get('SELECT 1 AS x FROM event_log WHERE dedupe_key = ?', [spec.dedupeKey]);
      if (seen) return null;
    }
    const ev: DomainEvent<P> = {
      id: this.allocId('evt'),
      type: spec.type,
      source,
      actionId,
      worldMinute: this.worldMinute(),
      entityIds: spec.entityIds ?? [],
      payload: spec.payload,
      ...(spec.dedupeKey ? { dedupeKey: spec.dedupeKey } : {}),
      depth,
    };
    this.db.run(
      `INSERT INTO event_log (event_id, type, source, action_id, world_minute, entity_ids, payload, dedupe_key, depth, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'delivered')`,
      [ev.id, ev.type, ev.source, ev.actionId, ev.worldMinute, JSON.stringify(ev.entityIds), JSON.stringify(ev.payload ?? null), ev.dedupeKey ?? null, depth],
    );
    scope.queue.push(ev);
    scope.emitted.push(ev);
    return ev;
  }

  /** Deliver every queued, not-yet-delivered event (including ones emitted while delivering). */
  private drain(scope: ActionScope): void {
    while (scope.cursor < scope.queue.length) {
      const ev = scope.queue[scope.cursor++]!;
      for (const sub of this.subscribers.get(ev.type) ?? []) {
        const mark = scope.mark();
        const rngSnap = scope.snapshotRng();
        const ctx = this.commandContext(scope, ev.actionId, sub.module, sub.module, ev.depth + 1);
        try {
          this.db.transaction(() => sub.handler(ctx, ev));
        } catch (err) {
          if (err instanceof GameError && err.code === 'LIMIT') throw err; // runaway cascade: abort the action
          scope.truncate(mark);
          scope.restoreRng(rngSnap);
          scope.failures.push({ eventId: ev.id, eventType: ev.type, module: sub.module, error: serializeError(err) });
        }
      }
    }
  }

  private publish(events: DomainEvent[]): void {
    if (!events.length) return;
    for (const l of this.listeners) {
      try { l(events); } catch (err) { this.log.error('event listener failed', { error: serializeError(err) }); }
    }
  }

  // ── kernel services ──

  private allocId(prefix: string): string {
    const row = this.db.get<{ id: number }>(
      'INSERT INTO id_counters (prefix, next) VALUES (?, 2) ON CONFLICT(prefix) DO UPDATE SET next = next + 1 RETURNING next - 1 AS id',
      [prefix],
    );
    if (!row) throw new GameError('INVARIANT', 'id allocation failed');
    return `${prefix}_${row.id}`;
  }

  private rngFor(scope: ActionScope, stream: string): Rng {
    let r = scope.rngCache.get(stream);
    if (r) return r;
    const row = this.db.get<{ s0: number; s1: number; s2: number; s3: number }>('SELECT s0, s1, s2, s3 FROM rng_streams WHERE stream = ?', [stream]);
    if (row) {
      r = new Rng([row.s0 >>> 0, row.s1 >>> 0, row.s2 >>> 0, row.s3 >>> 0]);
    } else {
      const seed = this.db.get<{ value: string }>("SELECT value FROM save_metadata WHERE key = 'world_seed'")?.value;
      if (seed === undefined) throw new GameError('INVARIANT', 'World seed missing; cannot create RNG stream');
      r = new Rng(seedState(streamSeed(JSON.parse(seed) as string, stream)));
    }
    scope.rngCache.set(stream, r);
    return r;
  }

  private flushRng(scope: ActionScope): void {
    for (const [stream, r] of scope.rngCache) {
      const [s0, s1, s2, s3] = r.state();
      this.db.run(
        'INSERT INTO rng_streams (stream, s0, s1, s2, s3) VALUES (?, ?, ?, ?, ?) ON CONFLICT(stream) DO UPDATE SET s0 = excluded.s0, s1 = excluded.s1, s2 = excluded.s2, s3 = excluded.s3',
        [stream, s0, s1, s2, s3],
      );
    }
  }

  /** Module invariant checks (run after load and by tests). */
  verify(): { module: string; problem: string }[] {
    const out: { module: string; problem: string }[] = [];
    for (const m of this.modules.values()) {
      try {
        for (const p of m.verify?.(this.queryContext()) ?? []) out.push({ module: m.id, problem: p });
      } catch (err) {
        out.push({ module: m.id, problem: `verify threw: ${serializeError(err).message}` });
      }
    }
    return out;
  }

  /** Delete old log rows. Dedupe-keyed events are kept: they guard one-shot facts forever. */
  prune(keepActions = 5000, keepEvents = 10000): { actions: number; events: number } {
    if (this.db.inTransaction) throw new GameError('INVARIANT', 'prune() must run between actions');
    return this.db.transaction(() => {
      this.db.run('DELETE FROM action_log WHERE seq <= (SELECT max(seq) FROM action_log) - ?', [keepActions]);
      const actions = this.db.changes();
      this.db.run('DELETE FROM event_log WHERE dedupe_key IS NULL AND seq <= (SELECT max(seq) FROM event_log) - ?', [keepEvents]);
      return { actions, events: this.db.changes() };
    });
  }

  static readonly KERNEL_TABLES = ['rng_streams', 'id_counters', 'action_log', 'event_log', 'schema_migrations'] as const;
  static readonly KERNEL = KERNEL;
}

function totalDraws(scope: ActionScope): number {
  let n = 0;
  for (const r of scope.rngCache.values()) n += r.drawCount;
  return n;
}

/** Topologically order modules by dependsOn; reject missing deps and cycles. */
export function orderModules(modules: readonly GameModule[]): GameModule[] {
  const byId = new Map(modules.map((m) => [m.id, m]));
  const out: GameModule[] = [];
  const state = new Map<string, 'visiting' | 'done'>();
  const visit = (m: GameModule, chain: string[]) => {
    const s = state.get(m.id);
    if (s === 'done') return;
    if (s === 'visiting') throw new GameError('INVARIANT', `Module dependency cycle: ${[...chain, m.id].join(' → ')}`);
    state.set(m.id, 'visiting');
    for (const d of m.dependsOn ?? []) {
      const dep = byId.get(d);
      if (!dep) throw new GameError('INVARIANT', `Module "${m.id}" depends on missing module "${d}"`);
      visit(dep, [...chain, m.id]);
    }
    state.set(m.id, 'done');
    out.push(m);
  };
  for (const m of modules) visit(m, []);
  return out;
}
