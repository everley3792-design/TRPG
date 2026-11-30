/**
 * Message protocol between the UI thread (host) and the kernel worker.
 *
 *  host → worker   { kind: 'call', id, method, args }
 *  worker → host   { kind: 'result', id, ok, value | error }
 *  worker → host   { kind: 'events', events }            committed domain events
 *  worker → host   { kind: 'log', entry }                warn/error log entries
 *  worker → host   { kind: 'storage', id, op, args }     the worker has no file access;
 *  host → worker   { kind: 'storage-result', id, ok, value | error }   the host performs I/O
 */
import type { SerializedError } from '../core/errors';
import type { DomainEvent } from '../core/events';
import type { LogEntry } from '../core/logger';
import type { GameEngine } from '../engine';
import type { ByteStorage } from '../save/storage';

/** Engine methods callable from the host. */
export type EngineMethod = 'newGame' | 'load' | 'dispatch' | 'query' | 'snapshot' | 'save' | 'autosave' | 'listSaves' | 'deleteSave' | 'exportSave' | 'importSave' | 'closeSession' | 'diagnostics' | 'newGameOptions' | 'mods' | 'installMod' | 'uninstallMod' | 'setModEnabled' | 'setModOrder' | 'inspect' | 'dialogueFlow';

export type EngineApi = { [K in EngineMethod]: GameEngine[K] };

export type HostToWorker =
  | { kind: 'init'; locale: string }
  | { kind: 'call'; id: number; method: EngineMethod; args: unknown[] }
  | { kind: 'storage-result'; id: number; ok: true; value: unknown }
  | { kind: 'storage-result'; id: number; ok: false; error: string };

export type WorkerToHost =
  | { kind: 'ready'; ok: true; locale: string; strings: Record<string, string>; locales: string[] }
  | { kind: 'ready'; ok: false; error: SerializedError }
  | { kind: 'result'; id: number; ok: true; value: unknown }
  | { kind: 'result'; id: number; ok: false; error: SerializedError }
  | { kind: 'events'; events: DomainEvent[] }
  | { kind: 'log'; entry: LogEntry }
  | { kind: 'storage'; id: number; op: keyof ByteStorage; args: unknown[] };
