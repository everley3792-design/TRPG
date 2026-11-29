/**
 * Derived statistics and adventure progression — pure (GDD Part 5.2).
 * Derived values are always computed from their sources, never stored twice.
 */
import { modifier } from './d20';
import type { Rng } from './rng';

export const MAX_LEVEL = 20;
/** Adventure experience needed for each level: 50·n·(n−1) → 0, 100, 300, 600, 1000, … */
export const levelThreshold = (level: number): number => 50 * level * (level - 1);

export function levelForExperience(xp: number): number {
  let level = 1;
  while (level < MAX_LEVEL && xp >= levelThreshold(level + 1)) level++;
  return level;
}

/** Attribute increases earned by `level` (one at 4, 8, 12, 16, 20). */
export const attributePointsAt = (level: number): number => Math.floor(level / 4);

export function maxHp(con: number, level: number): number {
  const m = modifier(con);
  return Math.max(4, 10 + 2 * m + (level - 1) * (4 + Math.max(0, m)));
}

/** Stamina points fuel combat manoeuvres. */
export function maxSp(con: number, dex: number, level: number): number {
  return Math.max(2, 4 + modifier(con) + modifier(dex) + Math.floor(level / 2));
}

export function armorClass(dex: number, armor: { ac: number; max_dex?: number | undefined }[]): number {
  const cap = Math.min(...armor.map((a) => a.max_dex ?? Infinity));
  return 10 + Math.min(modifier(dex), cap) + armor.reduce((n, a) => n + a.ac, 0);
}

/** Kilograms carried comfortably. */
export const carryCapacity = (str: number): number => 10 + str * 2.5;

/** Travel slows when carrying more than capacity, and badly beyond twice it. */
export function encumbrance(weight: number, capacity: number): { level: 'none' | 'encumbered' | 'overloaded'; travelMultiplier: number } {
  if (weight > capacity * 2) return { level: 'overloaded', travelMultiplier: 2.5 };
  if (weight > capacity) return { level: 'encumbered', travelMultiplier: 1.5 };
  return { level: 'none', travelMultiplier: 1 };
}

export const UNARMED = { damage: '1d3', damage_type: 'bludgeoning' as const, attribute: 'str' as const, skill: 'skill.unarmed_combat', reach: 'melee' as const };

export interface DiceExpr { count: number; sides: number; bonus: number }

export function parseDice(expr: string): DiceExpr {
  const m = /^(\d+)d(\d+)([+-]\d+)?$/.exec(expr);
  if (!m) throw new RangeError(`Bad dice expression "${expr}"`);
  return { count: Number(m[1]), sides: Number(m[2]), bonus: Number(m[3] ?? 0) };
}

export function rollDice(rng: Rng, expr: string, extraDice = 0): { rolls: number[]; total: number } {
  const d = parseDice(expr);
  const rolls = Array.from({ length: d.count + extraDice }, () => rng.die(d.sides));
  return { rolls, total: rolls.reduce((a, b) => a + b, 0) + d.bonus };
}

export const averageDice = (expr: string): number => { const d = parseDice(expr); return (d.count * (d.sides + 1)) / 2 + d.bonus; };
