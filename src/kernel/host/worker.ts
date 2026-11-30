/// <reference lib="webworker" />
/**
 * Kernel worker entry. Runs the whole simulation and the SQLite database off
 * the UI thread; file I/O is proxied to the host (Capacitor plugins live there).
 */
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { bundledPacks } from '../content/bundled';
import type { ContentRegistry } from '../content/registry';
import { loadContent, ModManager } from '../mods/manager';
import { serializeError } from '../core/errors';
import { LogHub } from '../core/logger';
import { GameEngine } from '../engine';
import { Strings } from '../i18n';
import type { ByteStorage } from '../save/storage';
import type { EngineMethod, HostToWorker, WorkerToHost } from './protocol';

declare const self: DedicatedWorkerGlobalScope;

const post = (m: WorkerToHost, transfer: Transferable[] = []) => self.postMessage(m, transfer);

let storageSeq = 0;
const pendingStorage = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>();

function storageCall<T>(op: keyof ByteStorage, args: unknown[]): Promise<T> {
  const id = ++storageSeq;
  return new Promise<T>((resolve, reject) => {
    pendingStorage.set(id, { resolve: resolve as (v: unknown) => void, reject });
    post({ kind: 'storage', id, op, args });
  });
}

const remoteStorage: ByteStorage = {
  read: (path) => storageCall('read', [path]),
  write: (path, bytes) => storageCall('write', [path, bytes]),
  rename: (from, to) => storageCall('rename', [from, to]),
  remove: (path) => storageCall('remove', [path]),
  list: (dir) => storageCall('list', [dir]),
};

let engine: GameEngine | null = null;
let registry: ContentRegistry | null = null;
const logs = new LogHub(1000, 'info');
logs.addSink((entry) => { if (entry.level === 'warn' || entry.level === 'error') post({ kind: 'log', entry }); });

async function init(): Promise<void> {
  const SQL = await initSqlJs({ locateFile: () => wasmUrl });
  // Installed mods load with the built-in packs; a failing mod is set aside, never the game (mods/manager.ts).
  const bundled = bundledPacks();
  const manager = await ModManager.open(remoteStorage);
  const { registry: content, report } = loadContent(bundled, manager.installed(), manager.settings(), __GAME_VERSION__);
  registry = content;
  for (const i of content.issues) logs.write(i.severity === 'error' ? 'error' : 'warn', 'content', `${i.pack}/${i.path}: ${i.message}`);
  for (const m of report.mods.filter((x) => x.status === 'failed')) logs.write('warn', 'mods', `${m.id} not loaded: ${m.issues[0]?.message ?? 'unknown reason'}`);
  for (const u of manager.unreadable) logs.write('warn', 'mods', `${u.file}: ${u.error}`);
  engine = new GameEngine({ SQL, content, logs, storage: remoteStorage, gameVersion: __GAME_VERSION__, mods: { manager, bundled, loaded: report } });
  engine.onEvents((events) => post({ kind: 'events', events }));
}

self.onmessage = async (ev: MessageEvent<HostToWorker>) => {
  const msg = ev.data;
  switch (msg.kind) {
    case 'init':
      try {
        await init();
        const locales = Strings.locales(registry!);
        const locale = locales.includes(msg.locale) ? msg.locale : 'en';
        // The UI receives a flattened string table (locale over English fallback).
        post({ kind: 'ready', ok: true, locale, locales, strings: { ...Strings.table(registry!, 'en'), ...Strings.table(registry!, locale) } });
      } catch (err) {
        post({ kind: 'ready', ok: false, error: serializeError(err) });
      }
      return;
    case 'storage-result': {
      const p = pendingStorage.get(msg.id);
      pendingStorage.delete(msg.id);
      if (!p) return;
      if (msg.ok) p.resolve(msg.value);
      else p.reject(new Error(msg.error));
      return;
    }
    case 'call': {
      if (!engine) {
        post({ kind: 'result', id: msg.id, ok: false, error: { code: 'NO_SESSION', message: 'Kernel not initialised' } });
        return;
      }
      try {
        const fn = engine[msg.method as EngineMethod] as (...a: unknown[]) => Promise<unknown>;
        const value = await fn.apply(engine, msg.args);
        post({ kind: 'result', id: msg.id, ok: true, value });
      } catch (err) {
        post({ kind: 'result', id: msg.id, ok: false, error: serializeError(err) });
      }
    }
  }
};
