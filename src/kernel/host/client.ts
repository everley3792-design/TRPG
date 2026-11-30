/**
 * UI-thread client for the kernel worker. Exposes the engine API as async
 * methods and services the worker's storage requests.
 */
import type { SerializedError } from '../core/errors';
import type { DomainEvent } from '../core/events';
import type { LogEntry } from '../core/logger';
import type { ByteStorage } from '../save/storage';
import type { EngineApi, EngineMethod, HostToWorker, WorkerToHost } from './protocol';

export class KernelError extends Error {
  constructor(readonly error: SerializedError) {
    super(error.message);
    this.name = 'KernelError';
  }
  get code() { return this.error.code; }
}

type Pending = { resolve: (v: unknown) => void; reject: (e: unknown) => void };

export class KernelClient {
  private seq = 0;
  private readonly pending = new Map<number, Pending>();
  private readonly eventSubs = new Set<(e: DomainEvent[]) => void>();
  private readonly logSubs = new Set<(e: LogEntry) => void>();
  readonly ready: Promise<{ locale: string; strings: Record<string, string>; locales: string[] }>;
  /** Same signatures as GameEngine (every method already returns a Promise). */
  readonly api: EngineApi;

  constructor(private readonly worker: Worker, private readonly storage: ByteStorage, locale: string) {
    let readyResolve!: (v: { locale: string; strings: Record<string, string>; locales: string[] }) => void;
    let readyReject!: (e: unknown) => void;
    this.ready = new Promise((res, rej) => { readyResolve = res; readyReject = rej; });
    worker.onmessage = (ev: MessageEvent<WorkerToHost>) => {
      const m = ev.data;
      switch (m.kind) {
        case 'ready': return m.ok ? readyResolve({ locale: m.locale, strings: m.strings, locales: m.locales }) : readyReject(new KernelError(m.error));
        case 'result': {
          const p = this.pending.get(m.id);
          this.pending.delete(m.id);
          if (!p) return;
          return m.ok ? p.resolve(m.value) : p.reject(new KernelError(m.error));
        }
        case 'events': for (const s of this.eventSubs) s(m.events); return;
        case 'log': for (const s of this.logSubs) s(m.entry); return;
        case 'storage': void this.serviceStorage(m.id, m.op, m.args);
      }
    };
    worker.onerror = (e) => readyReject(new KernelError({ code: 'INVARIANT', message: `Kernel worker crashed: ${e.message}` }));
    this.post({ kind: 'init', locale });
    const methods: EngineMethod[] = ['newGame', 'load', 'dispatch', 'query', 'snapshot', 'save', 'autosave', 'listSaves', 'deleteSave', 'exportSave', 'importSave', 'closeSession', 'diagnostics', 'newGameOptions', 'mods', 'installMod', 'uninstallMod', 'setModEnabled', 'setModOrder', 'inspect', 'dialogueFlow'];
    this.api = Object.fromEntries(methods.map((m) => [m, (...args: unknown[]) => this.call(m, args)])) as never;
  }

  private post(m: HostToWorker) { this.worker.postMessage(m); }

  private call(method: EngineMethod, args: unknown[]): Promise<unknown> {
    const id = ++this.seq;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.post({ kind: 'call', id, method, args });
    });
  }

  private async serviceStorage(id: number, op: keyof ByteStorage, args: unknown[]) {
    try {
      const fn = this.storage[op] as (...a: unknown[]) => Promise<unknown>;
      const value = await fn.apply(this.storage, args);
      this.post({ kind: 'storage-result', id, ok: true, value });
    } catch (err) {
      this.post({ kind: 'storage-result', id, ok: false, error: err instanceof Error ? err.message : String(err) });
    }
  }

  onEvents(fn: (e: DomainEvent[]) => void): () => void { this.eventSubs.add(fn); return () => this.eventSubs.delete(fn); }
  onLog(fn: (e: LogEntry) => void): () => void { this.logSubs.add(fn); return () => this.logSubs.delete(fn); }
}
