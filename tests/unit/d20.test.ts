import { describe, expect, it } from 'vitest';
import { bandFor, modifier, resolveCheck, resolveExtended, resolveGroup, resolveOpposed } from '../../src/kernel/core/d20';
import { Rng } from '../../src/kernel/core/rng';

/** An Rng whose d20 returns a scripted sequence (for exact band tests). */
const scripted = (...faces: number[]) => ({ die: () => faces.shift()! }) as unknown as Rng;

describe('d20', () => {
  it('attribute modifier is floor((score − 10) / 2)', () => {
    expect([1, 3, 8, 9, 10, 11, 12, 15, 20].map(modifier)).toEqual([-5, -4, -1, -1, 0, 0, 1, 2, 5]);
  });

  it.each([[10, 'critical_success'], [0, 'success'], [-1, 'partial'], [-3, 'partial'], [-4, 'failure'], [-9, 'failure'], [-10, 'critical_failure']] as const)
  ('margin %i → %s', (margin, outcome) => expect(bandFor(margin)).toBe(outcome));

  it('sums roll, attribute, skill and situational modifiers, and shows every part', () => {
    const r = resolveCheck(scripted(11), { attributeModifier: 2, skillBonus: 4, modifiers: [{ source: 'rain', value: -2 }], dc: 15 });
    expect(r).toMatchObject({ rolls: [11], natural: 11, total: 15, margin: 0, outcome: 'success', naturalShift: false });
  });

  it('natural 20 and 1 shift one band — never more', () => {
    expect(resolveCheck(scripted(20), { attributeModifier: 0, skillBonus: 0, dc: 40 })).toMatchObject({ outcome: 'failure', naturalShift: true }); // −20 margin: critical failure → failure
    expect(resolveCheck(scripted(1), { attributeModifier: 10, skillBonus: 8, dc: 5 })).toMatchObject({ outcome: 'success', naturalShift: true }); // +14: critical success → success
    expect(resolveCheck(scripted(20), { attributeModifier: 0, skillBonus: 0, dc: 12 })).toMatchObject({ outcome: 'critical_success' });
  });

  it('advantage keeps the higher die, disadvantage the lower; both cancel', () => {
    expect(resolveCheck(scripted(4, 17), { attributeModifier: 0, skillBonus: 0, dc: 10, advantage: true })).toMatchObject({ rolls: [4, 17], natural: 17 });
    expect(resolveCheck(scripted(4, 17), { attributeModifier: 0, skillBonus: 0, dc: 10, disadvantage: true })).toMatchObject({ natural: 4 });
    expect(resolveCheck(scripted(9), { attributeModifier: 0, skillBonus: 0, dc: 10, advantage: true, disadvantage: true })).toMatchObject({ rolls: [9] });
  });

  it('automatic outcomes do not roll', () => {
    const r = resolveCheck(scripted(), { attributeModifier: 1, skillBonus: 0, dc: 30, automatic: 'failure' });
    expect(r).toMatchObject({ rolls: [], automatic: true, outcome: 'failure' });
  });

  it('advantage measurably raises the success rate', () => {
    const rng = Rng.fromSeed('adv');
    const rate = (adv: boolean) => { let s = 0; for (let i = 0; i < 20000; i++) if (resolveCheck(rng, { attributeModifier: 0, skillBonus: 0, dc: 11, advantage: adv }).margin >= 0) s++; return s / 20000; };
    const plain = rate(false), withAdv = rate(true);
    expect(plain).toBeCloseTo(0.5, 1);
    expect(withAdv).toBeCloseTo(0.75, 1);
  });

  it('opposed, group and extended checks', () => {
    expect(resolveOpposed(scripted(12, 12), { attributeModifier: 1, skillBonus: 0 }, { attributeModifier: 1, skillBonus: 0 }).winner).toBe('defender'); // tie → defender
    expect(resolveOpposed(scripted(13, 12), { attributeModifier: 0, skillBonus: 0 }, { attributeModifier: 0, skillBonus: 0 }).winner).toBe('actor');
    expect(resolveGroup(scripted(15, 3, 12, 2), Array(4).fill({ attributeModifier: 0, skillBonus: 0, dc: 10 })).success).toBe(true); // 2 of 4
    expect(resolveGroup(scripted(15, 3, 2), Array(3).fill({ attributeModifier: 0, skillBonus: 0, dc: 10 })).success).toBe(false); // 1 of 3
    const ext = resolveExtended(scripted(20, 15, 2, 14), { attributeModifier: 0, skillBonus: 0, dc: 10 }, 4, 3, 10);
    expect(ext).toMatchObject({ successes: 4, failures: 1, completed: true });
    expect(ext.results).toHaveLength(4);
  });
});
