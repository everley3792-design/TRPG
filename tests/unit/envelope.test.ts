import { describe, expect, it } from 'vitest';
import { decodeSave, encodeSave, readHeader } from '../../src/kernel/save/envelope';

const base = { gameVersion: '0.1.0', schemaVersion: 1, slot: 's', kind: 'manual' as const, label: '', savedAt: 'x', worldMinute: 0, worldDateLabel: '', playtimeSeconds: 0, content: [] };

describe('save envelope', () => {
  it('round-trips header and payload', async () => {
    const payload = new Uint8Array([1, 2, 3, 4, 5]);
    const { bytes } = await encodeSave(base, payload);
    const d = await decodeSave(bytes);
    expect(Array.from(d.payload)).toEqual([1, 2, 3, 4, 5]);
    expect(d.header.payloadSize).toBe(5);
    expect(readHeader(bytes).header.slot).toBe('s');
  });

  it('detects truncation', async () => {
    const { bytes } = await encodeSave(base, new Uint8Array(100).fill(7));
    await expect(decodeSave(bytes.slice(0, bytes.length - 10))).rejects.toMatchObject({ code: 'CORRUPT_SAVE' });
  });

  it('detects tampering', async () => {
    const { bytes } = await encodeSave(base, new Uint8Array(100).fill(7));
    bytes[bytes.length - 1] = 8;
    await expect(decodeSave(bytes)).rejects.toMatchObject({ code: 'CORRUPT_SAVE', message: expect.stringContaining('checksum') });
  });

  it('rejects foreign files and newer formats', async () => {
    expect(() => readHeader(new TextEncoder().encode('PK\u0003\u0004 not a save at all'))).toThrow(/magic/);
    const { bytes } = await encodeSave(base, new Uint8Array(1));
    const text = new TextDecoder().decode(bytes);
    const bumped = new TextEncoder().encode(text.replace('"format":1', '"format":9'));
    expect(() => readHeader(bumped)).toThrow(expect.objectContaining({ code: 'INCOMPATIBLE_SAVE' }));
  });
});
