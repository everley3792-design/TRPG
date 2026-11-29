/**
 * Save-file envelope (format 1):
 *
 *   offset 0   8 bytes  magic "ARCSAVE1"
 *   offset 8   4 bytes  header length N (uint32, little-endian)
 *   offset 12  N bytes  header (UTF-8 JSON, see SaveHeader)
 *   offset 12+N         payload: the SQLite database image
 *
 * The header is readable without opening the database (slot listings, mod
 * compatibility warnings) and carries a SHA-256 of the payload so truncated or
 * altered files are detected before anything is loaded.
 */
import { GameError } from '../core/errors';
import { sha256Hex } from '../core/hash';

export const SAVE_MAGIC = 'ARCSAVE1';
export const SAVE_FORMAT = 1;
const MAX_HEADER = 256 * 1024;

export type SaveKind = 'manual' | 'auto' | 'quick' | 'import';

export interface SaveHeader {
  format: number;
  gameVersion: string;
  schemaVersion: number;
  slot: string;
  kind: SaveKind;
  label: string;
  savedAt: string; // real-world ISO time
  worldMinute: number;
  worldDateLabel: string;
  playtimeSeconds: number;
  content: { pack_id: string; version: string; hash: string }[];
  payloadSize: number;
  payloadSha256: string;
}

export async function encodeSave(header: Omit<SaveHeader, 'format' | 'payloadSize' | 'payloadSha256'>, payload: Uint8Array): Promise<{ bytes: Uint8Array; header: SaveHeader }> {
  const full: SaveHeader = { format: SAVE_FORMAT, ...header, payloadSize: payload.byteLength, payloadSha256: await sha256Hex(payload) };
  const headerBytes = new TextEncoder().encode(JSON.stringify(full));
  const out = new Uint8Array(12 + headerBytes.byteLength + payload.byteLength);
  out.set(new TextEncoder().encode(SAVE_MAGIC), 0);
  new DataView(out.buffer).setUint32(8, headerBytes.byteLength, true);
  out.set(headerBytes, 12);
  out.set(payload, 12 + headerBytes.byteLength);
  return { bytes: out, header: full };
}

/** Parse the header only (cheap). Throws CORRUPT_SAVE on any structural problem. */
export function readHeader(bytes: Uint8Array): { header: SaveHeader; payloadOffset: number } {
  if (bytes.byteLength < 12) throw new GameError('CORRUPT_SAVE', 'File too small to be a save');
  const magic = new TextDecoder().decode(bytes.subarray(0, 8));
  if (magic !== SAVE_MAGIC) throw new GameError('CORRUPT_SAVE', 'Not an ARCANA save file (bad magic)');
  const len = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(8, true);
  if (len === 0 || len > MAX_HEADER || 12 + len > bytes.byteLength) throw new GameError('CORRUPT_SAVE', 'Save header length is invalid');
  let header: SaveHeader;
  try {
    header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + len))) as SaveHeader;
  } catch {
    throw new GameError('CORRUPT_SAVE', 'Save header is not valid JSON');
  }
  if (typeof header !== 'object' || header === null || typeof header.format !== 'number') throw new GameError('CORRUPT_SAVE', 'Save header is malformed');
  if (header.format > SAVE_FORMAT) throw new GameError('INCOMPATIBLE_SAVE', `Save format ${header.format} is newer than this build supports (${SAVE_FORMAT})`);
  return { header, payloadOffset: 12 + len };
}

/** Full decode with integrity verification. */
export async function decodeSave(bytes: Uint8Array): Promise<{ header: SaveHeader; payload: Uint8Array }> {
  const { header, payloadOffset } = readHeader(bytes);
  const payload = bytes.subarray(payloadOffset);
  if (payload.byteLength !== header.payloadSize) throw new GameError('CORRUPT_SAVE', `Save payload is ${payload.byteLength} bytes; header says ${header.payloadSize} (truncated?)`);
  const digest = await sha256Hex(payload);
  if (digest !== header.payloadSha256) throw new GameError('CORRUPT_SAVE', 'Save payload checksum mismatch');
  return { header, payload: payload.slice() };
}
