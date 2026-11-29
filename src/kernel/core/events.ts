/**
 * Domain events.
 *
 * Events are facts that happened inside a committed action ("time.advanced",
 * "world.flag_changed"). They are persisted to `event_log` in the same
 * transaction as the state change, delivered to subscribers inside that
 * transaction (each subscriber in its own savepoint), and pushed to the UI only
 * after commit. An event with a `dedupeKey` that has been seen before is
 * dropped — this is the duplicate-execution guard for one-shot facts.
 */
export interface DomainEvent<P = unknown> {
  readonly id: string;
  readonly type: string;
  readonly source: string;
  readonly actionId: string;
  readonly worldMinute: number;
  readonly entityIds: readonly string[];
  readonly payload: P;
  readonly dedupeKey?: string;
  /** 0 for events emitted by a command, n+1 for events emitted while handling a depth-n event. */
  readonly depth: number;
}

export interface EmitSpec<P = unknown> {
  type: string;
  payload: P;
  entityIds?: string[];
  dedupeKey?: string;
}

/**
 * Hard limits that turn runaway cascades into a rejected action instead of a
 * frozen game. Depth catches recursion; the counts catch loops at one depth.
 * The counts are sized for legitimate world simulation (a day of a populated
 * world is thousands of nested commands), about one second of work.
 */
export const EVENT_LIMITS = {
  maxDepth: 24,
  maxEventsPerAction: 50000,
  maxNestedCommands: 20000,
} as const;

export const EVENT_TYPE = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
