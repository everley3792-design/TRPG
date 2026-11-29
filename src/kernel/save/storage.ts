/**
 * Byte storage abstraction used by the save service. Implementations:
 *  - MemoryStorage (tests; supports fault injection)
 *  - CapacitorStorage (Android + web via @capacitor/filesystem), in src/platform
 *  - RemoteStorage (inside the worker: forwards to the UI thread's storage)
 * Paths are relative, '/'-separated, e.g. "saves/quick.arc".
 */
export interface ByteStorage {
  read(path: string): Promise<Uint8Array | null>;
  write(path: string, bytes: Uint8Array): Promise<void>;
  /** Replace `to` with `from`. Must not leave both missing. */
  rename(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  /** File names (not paths) directly inside `dir`; empty if dir is missing. */
  list(dir: string): Promise<string[]>;
}

export type Fault = { op: keyof ByteStorage; path?: RegExp; mode: 'throw' | 'truncate'; times?: number };

export class MemoryStorage implements ByteStorage {
  readonly files = new Map<string, Uint8Array>();
  private faults: Fault[] = [];

  inject(fault: Fault): void { this.faults.push({ times: 1, ...fault }); }

  private fault(op: keyof ByteStorage, path: string): Fault | undefined {
    const f = this.faults.find((x) => x.op === op && (!x.path || x.path.test(path)) && (x.times ?? 1) > 0);
    if (f) f.times = (f.times ?? 1) - 1;
    return f;
  }

  async read(path: string): Promise<Uint8Array | null> {
    if (this.fault('read', path)) throw new Error(`injected read failure: ${path}`);
    const b = this.files.get(path);
    return b ? b.slice() : null;
  }

  async write(path: string, bytes: Uint8Array): Promise<void> {
    const f = this.fault('write', path);
    if (f?.mode === 'throw') throw new Error(`injected write failure: ${path}`);
    // 'truncate' simulates power loss mid-write: half the bytes land, then the call fails.
    if (f?.mode === 'truncate') { this.files.set(path, bytes.slice(0, Math.floor(bytes.byteLength / 2))); throw new Error(`injected truncation: ${path}`); }
    this.files.set(path, bytes.slice());
  }

  async rename(from: string, to: string): Promise<void> {
    if (this.fault('rename', from)) throw new Error(`injected rename failure: ${from}`);
    const b = this.files.get(from);
    if (!b) throw new Error(`rename: ${from} does not exist`);
    this.files.set(to, b);
    this.files.delete(from);
  }

  async remove(path: string): Promise<void> {
    if (this.fault('remove', path)) throw new Error(`injected remove failure: ${path}`);
    this.files.delete(path);
  }

  async list(dir: string): Promise<string[]> {
    const prefix = dir.endsWith('/') ? dir : `${dir}/`;
    return [...this.files.keys()].filter((k) => k.startsWith(prefix) && !k.slice(prefix.length).includes('/')).map((k) => k.slice(prefix.length));
  }
}
