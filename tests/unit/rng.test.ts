import { describe, expect, it } from 'vitest';
import { Rng, seedState, streamSeed } from '../../src/kernel/core/rng';

describe('Rng (xoshiro128**)', () => {
  it('is deterministic for a seed', () => {
    const a = Rng.fromSeed('elyndra');
    const b = Rng.fromSeed('elyndra');
    const xs = Array.from({ length: 50 }, () => a.nextU32());
    expect(Array.from({ length: 50 }, () => b.nextU32())).toEqual(xs);
  });

  it('differs between seeds and between derived streams', () => {
    expect(Rng.fromSeed('a').nextU32()).not.toBe(Rng.fromSeed('b').nextU32());
    expect(seedState(streamSeed('w', 'dice'))).not.toEqual(seedState(streamSeed('w', 'npc')));
  });

  it('resumes exactly from a saved state', () => {
    const r = Rng.fromSeed('resume');
    for (let i = 0; i < 17; i++) r.nextU32();
    const copy = new Rng(r.state());
    expect(Array.from({ length: 20 }, () => copy.die(20))).toEqual(Array.from({ length: 20 }, () => r.die(20)));
  });

  it('int() stays in range and covers every face of a d20 roughly uniformly', () => {
    const r = Rng.fromSeed('uniform');
    const counts = new Array(21).fill(0) as number[];
    const N = 200_000;
    for (let i = 0; i < N; i++) {
      const v = r.die(20);
      expect(v >= 1 && v <= 20).toBe(true);
      counts[v]!++;
    }
    const expected = N / 20;
    const chi2 = counts.slice(1).reduce((s, c) => s + (c - expected) ** 2 / expected, 0);
    expect(chi2).toBeLessThan(43.8); // p≈0.001 critical value for 19 dof
  });

  it('rejects invalid ranges', () => {
    const r = Rng.fromSeed('x');
    expect(() => r.int(5, 1)).toThrow(RangeError);
    expect(() => r.int(0.5, 2)).toThrow(RangeError);
    expect(() => r.pick([])).toThrow(RangeError);
  });

  it('float() is in [0,1)', () => {
    const r = Rng.fromSeed('f');
    for (let i = 0; i < 10_000; i++) {
      const f = r.float();
      expect(f >= 0 && f < 1).toBe(true);
    }
  });
});
