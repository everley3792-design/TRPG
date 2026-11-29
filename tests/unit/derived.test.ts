import { describe, expect, it } from 'vitest';
import { armorClass, attributePointsAt, averageDice, carryCapacity, encumbrance, levelForExperience, levelThreshold, maxHp, maxSp, parseDice, rollDice } from '../../src/kernel/core/derived';
import { Rng } from '../../src/kernel/core/rng';

describe('derived statistics', () => {
  it('levels follow 50·n·(n−1)', () => {
    expect([1, 2, 3, 4, 5].map(levelThreshold)).toEqual([0, 100, 300, 600, 1000]);
    expect([0, 99, 100, 299, 300, 1e9].map(levelForExperience)).toEqual([1, 1, 2, 2, 3, 20]);
    expect([1, 3, 4, 8, 20].map(attributePointsAt)).toEqual([0, 0, 1, 2, 5]);
  });

  it('hit points and stamina grow with constitution and level, never below a floor', () => {
    expect(maxHp(10, 1)).toBe(10);
    expect(maxHp(14, 1)).toBe(14);
    expect(maxHp(14, 3)).toBe(14 + 2 * 6);
    expect(maxHp(1, 1)).toBe(4);
    expect(maxSp(10, 10, 1)).toBe(4);
    expect(maxSp(14, 14, 2)).toBe(9);
  });

  it('armour class caps dexterity for heavy armour', () => {
    expect(armorClass(16, [])).toBe(13);
    expect(armorClass(16, [{ ac: 2 }])).toBe(15);
    expect(armorClass(16, [{ ac: 4, max_dex: 1 }])).toBe(15);
    expect(armorClass(8, [{ ac: 1 }])).toBe(10);
  });

  it('encumbrance', () => {
    expect(carryCapacity(10)).toBe(35);
    expect(encumbrance(30, 35)).toEqual({ level: 'none', travelMultiplier: 1 });
    expect(encumbrance(40, 35).level).toBe('encumbered');
    expect(encumbrance(80, 35).level).toBe('overloaded');
  });

  it('parses and rolls dice', () => {
    expect(parseDice('2d6+1')).toEqual({ count: 2, sides: 6, bonus: 1 });
    expect(() => parseDice('d6')).toThrow();
    expect(averageDice('1d6')).toBe(3.5);
    const rng = Rng.fromSeed('dice');
    for (let i = 0; i < 500; i++) {
      const r = rollDice(rng, '2d4-1', 1);
      expect(r.rolls).toHaveLength(3);
      expect(r.total).toBeGreaterThanOrEqual(2);
      expect(r.total).toBeLessThanOrEqual(11);
    }
  });
});
