/**
 * Deterministic, serialisable pseudo-random number generation.
 *
 * Algorithm: xoshiro128** (32-bit state words, period 2^128 - 1), seeded via
 * cyrb128 + splitmix32 so any string seed yields a well-mixed state.
 *
 * Every gameplay system draws from a *named stream* (dice, npc, weather, ...)
 * whose state lives in the save. Streams are independent: adding a weather roll
 * never shifts the outcome of the next dice roll. This is what makes action logs
 * replayable and bug reports reproducible.
 */
export type RngState = readonly [number, number, number, number];

function cyrb128(str: string): [number, number, number, number] {
  let h1 = 1779033703, h2 = 3144134277, h3 = 1013904242, h4 = 2773480762;
  for (let i = 0; i < str.length; i++) {
    const k = str.charCodeAt(i);
    h1 = h2 ^ Math.imul(h1 ^ k, 597399067);
    h2 = h3 ^ Math.imul(h2 ^ k, 2869860233);
    h3 = h4 ^ Math.imul(h3 ^ k, 951274213);
    h4 = h1 ^ Math.imul(h4 ^ k, 2716044179);
  }
  h1 = Math.imul(h3 ^ (h1 >>> 18), 597399067);
  h2 = Math.imul(h4 ^ (h2 >>> 22), 2869860233);
  h3 = Math.imul(h1 ^ (h3 >>> 17), 951274213);
  h4 = Math.imul(h2 ^ (h4 >>> 19), 2716044179);
  h1 ^= h2 ^ h3 ^ h4; h2 ^= h1; h3 ^= h1; h4 ^= h1;
  return [h1 >>> 0, h2 >>> 0, h3 >>> 0, h4 >>> 0];
}

function splitmix32(a: number): () => number {
  return () => {
    a = (a + 0x9e3779b9) | 0;
    let t = a ^ (a >>> 16);
    t = Math.imul(t, 0x21f0aaad);
    t ^= t >>> 15;
    t = Math.imul(t, 0x735a2d97);
    t ^= t >>> 15;
    return t >>> 0;
  };
}

export function seedState(seed: string): RngState {
  const [a] = cyrb128(seed);
  const mix = splitmix32(a);
  const s: [number, number, number, number] = [mix(), mix(), mix(), mix()];
  if ((s[0] | s[1] | s[2] | s[3]) === 0) s[0] = 1; // all-zero state is a fixed point
  return s;
}

/** Derive a child seed string so each named stream starts from a distinct state. */
export function streamSeed(worldSeed: string, stream: string): string {
  return `${worldSeed}::${stream}`;
}

const rotl = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0;

export class Rng {
  private s0: number; private s1: number; private s2: number; private s3: number;
  private draws = 0;

  constructor(state: RngState) {
    [this.s0, this.s1, this.s2, this.s3] = state;
  }

  static fromSeed(seed: string): Rng { return new Rng(seedState(seed)); }

  /** Uniform unsigned 32-bit integer. */
  nextU32(): number {
    const result = Math.imul(rotl(Math.imul(this.s1, 5) >>> 0, 7), 9) >>> 0;
    const t = (this.s1 << 9) >>> 0;
    this.s2 = (this.s2 ^ this.s0) >>> 0;
    this.s3 = (this.s3 ^ this.s1) >>> 0;
    this.s1 = (this.s1 ^ this.s2) >>> 0;
    this.s0 = (this.s0 ^ this.s3) >>> 0;
    this.s2 = (this.s2 ^ t) >>> 0;
    this.s3 = rotl(this.s3, 11);
    this.draws++;
    return result;
  }

  /** Uniform float in [0, 1). */
  float(): number { return this.nextU32() / 4294967296; }

  /** Uniform integer in [min, max] inclusive, without modulo bias. */
  int(min: number, max: number): number {
    if (!Number.isInteger(min) || !Number.isInteger(max) || max < min) {
      throw new RangeError(`Rng.int: invalid range [${min}, ${max}]`);
    }
    const range = max - min + 1;
    if (range > 4294967296) throw new RangeError('Rng.int: range exceeds 2^32');
    const limit = 4294967296 - (4294967296 % range);
    let x: number;
    do { x = this.nextU32(); } while (x >= limit);
    return min + (x % range);
  }

  /** Roll one die with the given number of sides (d20 → die(20)). */
  die(sides: number): number { return this.int(1, sides); }

  chance(probability: number): boolean { return this.float() < probability; }

  pick<T>(items: readonly T[]): T {
    if (items.length === 0) throw new RangeError('Rng.pick: empty list');
    return items[this.int(0, items.length - 1)] as T;
  }

  get drawCount(): number { return this.draws; }

  state(): RngState { return [this.s0, this.s1, this.s2, this.s3]; }
}
