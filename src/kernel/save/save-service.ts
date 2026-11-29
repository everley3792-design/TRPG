/**
 * Save slots on top of ByteStorage.
 *
 * Write protocol for slot S (each step must succeed before the next):
 *   1. write   saves/S.tmp
 *   2. read back saves/S.tmp and verify its checksum
 *   3. rename  saves/S.arc → saves/S.bak      (previous generation kept)
 *   4. rename  saves/S.tmp → saves/S.arc
 *   5. write   saves/S.meta.json              (listing cache; non-authoritative)
 *
 * A crash at any point leaves at least one valid generation on disk:
 *   - before 3: S.arc is untouched;
 *   - between 3 and 4: S.arc is missing but S.bak and a verified S.tmp exist,
 *     and load() promotes whichever verifies.
 * load() verifies S.arc and falls back to S.bak (then S.tmp) if it is damaged,
 * reporting the recovery so the UI can tell the player.
 *
 * list() trusts S.meta.json when present (fast path; it is rewritten on every
 * successful save) and otherwise fully verifies the file it had to read.
 */
import { GameError } from '../core/errors';
import type { Logger } from '../core/logger';
import { decodeSave, type SaveHeader } from './envelope';
import type { ByteStorage } from './storage';

export const SLOT_ID = /^[a-z0-9_]{1,32}$/;
const DIR = 'saves';

export interface SlotSummary {
  slot: string;
  header: SaveHeader | null;
  /** 'ok' | 'recoverable' (main damaged, backup good) | 'corrupt' */
  status: 'ok' | 'recoverable' | 'corrupt';
  error?: string;
}

export interface LoadedSave {
  header: SaveHeader;
  payload: Uint8Array;
  recoveredFrom?: 'bak' | 'tmp';
}

const p = (slot: string, ext: 'arc' | 'bak' | 'tmp' | 'meta.json') => `${DIR}/${slot}.${ext}`;

export class SaveService {
  constructor(private readonly storage: ByteStorage, private readonly log?: Logger) {}

  private assertSlot(slot: string): void {
    if (!SLOT_ID.test(slot)) throw new GameError('VALIDATION', `Invalid save slot "${slot}"`);
  }

  async write(slot: string, bytes: Uint8Array): Promise<SaveHeader> {
    this.assertSlot(slot);
    const { header } = await decodeSave(bytes); // never write something we could not load
    try {
      await this.storage.write(p(slot, 'tmp'), bytes);
      const back = await this.storage.read(p(slot, 'tmp'));
      if (!back) throw new Error('temporary save vanished after write');
      await decodeSave(back);
      if (await this.storage.read(p(slot, 'arc'))) {
        await this.storage.remove(p(slot, 'bak'));
        await this.storage.rename(p(slot, 'arc'), p(slot, 'bak'));
      }
      await this.storage.rename(p(slot, 'tmp'), p(slot, 'arc'));
    } catch (err) {
      this.log?.error('save write failed', { slot, error: String(err) });
      throw new GameError('STORAGE', `Could not write save "${slot}": ${String(err instanceof Error ? err.message : err)}`, { slot });
    }
    try {
      await this.storage.write(p(slot, 'meta.json'), new TextEncoder().encode(JSON.stringify(header)));
    } catch (err) {
      this.log?.warn('save listing cache not written (save itself is fine)', { slot, error: String(err) });
    }
    this.log?.info('saved', { slot, bytes: bytes.byteLength });
    return header;
  }

  async load(slot: string): Promise<LoadedSave> {
    this.assertSlot(slot);
    const attempts: ('arc' | 'bak' | 'tmp')[] = ['arc', 'bak', 'tmp'];
    const errors: string[] = [];
    for (const ext of attempts) {
      let bytes: Uint8Array | null;
      try { bytes = await this.storage.read(p(slot, ext)); } catch (err) { errors.push(`${ext}: ${String(err)}`); continue; }
      if (!bytes) continue;
      try {
        const { header, payload } = await decodeSave(bytes);
        if (ext !== 'arc') {
          this.log?.warn('save recovered from fallback generation', { slot, from: ext, errors });
          return { header, payload, recoveredFrom: ext };
        }
        return { header, payload };
      } catch (err) {
        if (err instanceof GameError && err.code === 'INCOMPATIBLE_SAVE') throw err;
        errors.push(`${ext}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
    if (!errors.length) throw new GameError('NOT_FOUND', `No save in slot "${slot}"`);
    throw new GameError('CORRUPT_SAVE', `Save "${slot}" is damaged and no backup could be verified`, { slot, errors });
  }

  /** Raw bytes of a slot's current generation, for export/sharing. */
  async exportBytes(slot: string): Promise<Uint8Array> {
    this.assertSlot(slot);
    const bytes = await this.storage.read(p(slot, 'arc'));
    if (!bytes) throw new GameError('NOT_FOUND', `No save in slot "${slot}"`);
    await decodeSave(bytes);
    return bytes;
  }

  async remove(slot: string): Promise<void> {
    this.assertSlot(slot);
    for (const ext of ['arc', 'bak', 'tmp', 'meta.json'] as const) await this.storage.remove(p(slot, ext)).catch(() => undefined);
  }

  async list(): Promise<SlotSummary[]> {
    const names = await this.storage.list(DIR);
    const slots = new Set<string>();
    for (const n of names) {
      const m = /^([a-z0-9_]{1,32})\.(arc|bak|tmp)$/.exec(n);
      if (m) slots.add(m[1]!);
    }
    const out: SlotSummary[] = [];
    for (const slot of [...slots].sort()) out.push(await this.summarize(slot, names));
    return out.sort((a, b) => (b.header?.savedAt ?? '').localeCompare(a.header?.savedAt ?? ''));
  }

  private async summarize(slot: string, names: string[]): Promise<SlotSummary> {
    const hasArc = names.includes(`${slot}.arc`);
    if (hasArc) {
      const meta = await this.storage.read(p(slot, 'meta.json')).catch(() => null);
      if (meta) {
        try {
          const header = JSON.parse(new TextDecoder().decode(meta)) as SaveHeader;
          if (header.slot === slot) return { slot, header, status: 'ok' };
        } catch { /* fall through to reading the save itself */ }
      }
      // No usable cache: we hold the whole file anyway, so verify it fully.
      const bytes = await this.storage.read(p(slot, 'arc')).catch(() => null);
      if (bytes) {
        try { return { slot, header: (await decodeSave(bytes)).header, status: 'ok' }; } catch { /* damaged; check backup */ }
      }
    }
    for (const ext of ['bak', 'tmp'] as const) {
      const bytes = names.includes(`${slot}.${ext}`) ? await this.storage.read(p(slot, ext)).catch(() => null) : null;
      if (!bytes) continue;
      try {
        const { header } = await decodeSave(bytes);
        return { slot, header, status: 'recoverable', error: hasArc ? 'main save damaged; backup available' : 'main save missing; backup available' };
      } catch { /* try next */ }
    }
    return { slot, header: null, status: 'corrupt', error: 'no readable generation' };
  }
}
