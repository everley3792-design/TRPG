/** Character creation and progression rules — pure, shared by the kernel and the UI. */
import { ATTRIBUTES, type Attribute } from './d20';

export const POINT_BUY = { base: 8, budget: 25, min: 8, max: 15 } as const;

/** Cost of raising one point *to* a score: 9–12 cost 1, 13–14 cost 2, 15 costs 3. */
const stepCost = (to: number): number => (to <= 12 ? 1 : to <= 14 ? 2 : 3);

export function scoreCost(score: number): number {
  let c = 0;
  for (let s = POINT_BUY.base + 1; s <= score; s++) c += stepCost(s);
  return c;
}

export function pointBuyCost(scores: Record<Attribute, number>): number {
  return ATTRIBUTES.reduce((n, a) => n + scoreCost(scores[a]), 0);
}

/** Null if legal, otherwise the reason. */
export function checkPointBuy(scores: Record<Attribute, number>): string | null {
  for (const a of ATTRIBUTES) {
    const v = scores[a];
    if (!Number.isInteger(v) || v < POINT_BUY.min || v > POINT_BUY.max) return `${a.toUpperCase()} must be between ${POINT_BUY.min} and ${POINT_BUY.max}`;
  }
  const cost = pointBuyCost(scores);
  return cost > POINT_BUY.budget ? `Uses ${cost} points; the budget is ${POINT_BUY.budget}` : null;
}

/** Experience needed to reach each proficiency level (index = level). */
export const XP_THRESHOLDS = [0, 60, 200, 500, 1100, 2300] as const;
/** Highest level reachable by practice alone; beyond it needs instruction (courses, mentors). */
export const SELF_STUDY_CAP = 3;

export function levelForXp(xp: number, cap = XP_THRESHOLDS.length - 1): number {
  let level = 0;
  for (let l = 1; l <= cap; l++) if (xp >= XP_THRESHOLDS[l]!) level = l;
  return level;
}

/** How much a check outcome scales the experience from practice. Failure still teaches. */
export const PRACTICE_MULTIPLIER = { critical_success: 1.5, success: 1, partial: 0.6, failure: 0.3, critical_failure: 0.1 } as const;

export const NAME_RE = /^[\p{L}\p{M}][\p{L}\p{M} '’\-·・‧]{0,31}$/u; // middle dots: Latin ·, and the 「・」「‧」 Chinese names are written with
