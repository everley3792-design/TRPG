/**
 * ByteStorage backed by @capacitor/filesystem.
 * Android: app-private internal storage (Directory.Data) — survives updates,
 * removed on uninstall, invisible to other apps. Web: the plugin's IndexedDB
 * implementation. Bytes travel as base64 because that is the plugin's binary format.
 */
import { Directory, Filesystem } from '@capacitor/filesystem';
import type { ByteStorage } from '../kernel/save/storage';

const ROOT = 'arcana';
const dir = Directory.Data;
const full = (path: string) => `${ROOT}/${path}`;

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const CHUNK = 0x8000;
  for (let i = 0; i < bytes.length; i += CHUNK) bin += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  return btoa(bin);
}

function fromBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

async function exists(path: string): Promise<boolean> {
  try { await Filesystem.stat({ path: full(path), directory: dir }); return true; } catch { return false; }
}

export const capacitorStorage: ByteStorage = {
  async read(path) {
    if (!(await exists(path))) return null;
    const res = await Filesystem.readFile({ path: full(path), directory: dir });
    if (typeof res.data === 'string') return fromBase64(res.data);
    return new Uint8Array(await res.data.arrayBuffer());
  },
  async write(path, bytes) {
    await Filesystem.writeFile({ path: full(path), directory: dir, data: toBase64(bytes), recursive: true });
  },
  async rename(from, to) {
    await Filesystem.rename({ from: full(from), to: full(to), directory: dir, toDirectory: dir });
  },
  async remove(path) {
    if (await exists(path)) await Filesystem.deleteFile({ path: full(path), directory: dir });
  },
  async list(d) {
    try {
      const res = await Filesystem.readdir({ path: full(d), directory: dir });
      return res.files.filter((f) => f.type === 'file').map((f) => f.name);
    } catch {
      return [];
    }
  },
};
