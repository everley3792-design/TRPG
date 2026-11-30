/**
 * Structured error type used across the kernel. Every failure that can reach
 * a player, a mod author or a log carries a stable machine-readable code.
 */
export type ErrorCode =
  | 'VALIDATION' // payload or business-rule validation failed; nothing changed
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'PERMISSION' // caller is not the owner of the data it tried to change
  | 'INVARIANT' // internal consistency violated — this is a bug
  | 'LIMIT' // runaway cascade / bounded loop exceeded
  | 'STORAGE'
  | 'CORRUPT_SAVE'
  | 'INCOMPATIBLE_SAVE'
  | 'CONTENT'
  | 'INVALID_MOD' // a mod package that cannot be installed (not a package, unsafe paths, too large, clashes with a built-in pack)
  | 'NO_SESSION';

export class GameError extends Error {
  readonly code: ErrorCode;
  readonly details: Record<string, unknown> | undefined;

  constructor(code: ErrorCode, message: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'GameError';
    this.code = code;
    this.details = details;
  }

  toJSON(): SerializedError {
    return { code: this.code, message: this.message, ...(this.details ? { details: this.details } : {}) };
  }
}

export interface SerializedError {
  code: ErrorCode;
  message: string;
  details?: Record<string, unknown>;
}

/** Normalise any thrown value into a SerializedError without losing the original message. */
export function serializeError(err: unknown): SerializedError {
  if (err instanceof GameError) return err.toJSON();
  if (err instanceof Error) return { code: 'INVARIANT', message: err.message, details: { name: err.name } };
  return { code: 'INVARIANT', message: String(err) };
}
