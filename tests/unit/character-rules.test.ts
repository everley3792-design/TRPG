import { describe, expect, it } from 'vitest';
import { checkPointBuy, levelForXp, NAME_RE, pointBuyCost, scoreCost, XP_THRESHOLDS } from '../../src/kernel/core/character-rules';

const all = (v: number) => ({ str: v, dex: v, con: v, int: v, wis: v, cha: v });

describe('character rules', () => {
  it('prices scores: 9–12 at 1, 13–14 at 2, 15 at 3', () => {
    expect([8, 9, 12, 13, 14, 15].map(scoreCost)).toEqual([0, 1, 4, 6, 8, 11]);
  });

  it('accepts legal point buys and explains illegal ones', () => {
    expect(checkPointBuy(all(8))).toBeNull();
    expect(checkPointBuy({ ...all(8), int: 15, wis: 14, con: 13 })).toBeNull(); // 11 + 8 + 6 = 25: the classic specialist spread
    expect(pointBuyCost({ ...all(8), int: 15, wis: 14, con: 13 })).toBe(25);
    expect(checkPointBuy(all(12))).toBeNull(); // the all-rounder: 24
    expect(checkPointBuy({ ...all(8), int: 15, wis: 15, con: 13 })).toMatch(/budget is 25/);
    expect(checkPointBuy({ ...all(8), str: 16 })).toMatch(/between 8 and 15/);
    expect(checkPointBuy({ ...all(8), str: 7 })).toMatch(/between 8 and 15/);
  });

  it('maps experience to proficiency, respecting a cap', () => {
    expect(levelForXp(0)).toBe(0);
    expect(levelForXp(59.9)).toBe(0);
    expect(levelForXp(60)).toBe(1);
    expect(levelForXp(XP_THRESHOLDS[5])).toBe(5);
    expect(levelForXp(XP_THRESHOLDS[5], 3)).toBe(3);
  });

  it('accepts names in any script, refuses empty or symbol names', () => {
    for (const n of ['Aster', 'Mei-Lin', "Ro'an", '林語晴', 'Élodie Vance', '艾絲特・維爾', '莉絲兒‧阿瑪蘭斯']) expect(NAME_RE.test(n), n).toBe(true);
    for (const n of ['', ' lead', '<script>', 'a'.repeat(33), '123']) expect(NAME_RE.test(n), n).toBe(false);
  });
});
