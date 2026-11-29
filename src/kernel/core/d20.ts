/**
 * D20 resolution — pure functions (GDD Part 5).
 *
 *   total = d20 + attribute modifier + skill bonus + situational modifiers
 *
 * Outcome bands by margin (total − DC):
 *   ≥ +10 critical success · ≥ 0 success · ≥ −3 partial success · ≥ −9 failure · else critical failure
 * A natural 20 moves the outcome one band up, a natural 1 one band down — so
 * luck matters, but never turns a hopeless attempt into a triumph or a
 * trivial one into a disaster (fundamental capability still decides).
 */
import type { Rng } from './rng';

export const ATTRIBUTES = ['str', 'dex', 'con', 'int', 'wis', 'cha'] as const;
export type Attribute = (typeof ATTRIBUTES)[number];

export const OUTCOMES = ['critical_failure', 'failure', 'partial', 'success', 'critical_success'] as const;
export type Outcome = (typeof OUTCOMES)[number];

/** Proficiency levels 0 (untrained) … 5 (master) and the bonus each adds to a check. */
export const PROFICIENCY = ['untrained', 'beginner', 'familiar', 'proficient', 'expert', 'master'] as const;
export const PROFICIENCY_BONUS = [0, 1, 2, 4, 6, 8] as const;

export function modifier(score: number): number {
  return Math.floor((score - 10) / 2);
}

export interface Modifier { source: string; value: number }

export interface CheckInput {
  attributeModifier: number;
  skillBonus: number;
  modifiers?: Modifier[];
  dc: number;
  advantage?: boolean;
  disadvantage?: boolean;
  /** Bypass the roll (e.g. a task far below or above one's ability, when a system says so). */
  automatic?: 'success' | 'failure';
}

export interface CheckResult {
  rolls: number[]; // both dice when rolling with (dis)advantage
  natural: number; // the die that counts
  attributeModifier: number;
  skillBonus: number;
  modifiers: Modifier[];
  total: number;
  dc: number;
  margin: number;
  outcome: Outcome;
  /** True if a natural 1 or 20 shifted the band. */
  naturalShift: boolean;
  automatic: boolean;
}

export function bandFor(margin: number): Outcome {
  if (margin >= 10) return 'critical_success';
  if (margin >= 0) return 'success';
  if (margin >= -3) return 'partial';
  if (margin >= -9) return 'failure';
  return 'critical_failure';
}

const shift = (o: Outcome, by: number): Outcome => OUTCOMES[Math.max(0, Math.min(OUTCOMES.length - 1, OUTCOMES.indexOf(o) + by))]!;

export function isSuccess(o: Outcome): boolean {
  return o === 'success' || o === 'critical_success';
}

/** Resolve one check. Advantage and disadvantage cancel out. */
export function resolveCheck(rng: Rng, input: CheckInput): CheckResult {
  const modifiers = input.modifiers ?? [];
  const situational = modifiers.reduce((n, m) => n + m.value, 0);
  const bonus = input.attributeModifier + input.skillBonus + situational;
  if (input.automatic) {
    const outcome: Outcome = input.automatic;
    return { rolls: [], natural: 0, attributeModifier: input.attributeModifier, skillBonus: input.skillBonus, modifiers, total: bonus, dc: input.dc, margin: bonus - input.dc, outcome, naturalShift: false, automatic: true };
  }
  const adv = !!input.advantage && !input.disadvantage;
  const dis = !!input.disadvantage && !input.advantage;
  const rolls = adv || dis ? [rng.die(20), rng.die(20)] : [rng.die(20)];
  const natural = adv ? Math.max(...rolls) : dis ? Math.min(...rolls) : rolls[0]!;
  const total = natural + bonus;
  const margin = total - input.dc;
  const base = bandFor(margin);
  const outcome = natural === 20 ? shift(base, 1) : natural === 1 ? shift(base, -1) : base;
  return { rolls, natural, attributeModifier: input.attributeModifier, skillBonus: input.skillBonus, modifiers, total, dc: input.dc, margin, outcome, naturalShift: outcome !== base, automatic: false };
}

/** Opposed check: both sides roll; the higher total wins, ties go to the defender. */
export function resolveOpposed(rng: Rng, actor: Omit<CheckInput, 'dc'>, defender: Omit<CheckInput, 'dc'>) {
  const a = resolveCheck(rng, { ...actor, dc: 0 });
  const d = resolveCheck(rng, { ...defender, dc: 0 });
  return { actor: a, defender: d, winner: a.total > d.total ? ('actor' as const) : ('defender' as const), margin: a.total - d.total };
}

/** Group check: the group succeeds if at least half its members succeed. */
export function resolveGroup(rng: Rng, members: CheckInput[]) {
  const results = members.map((m) => resolveCheck(rng, m));
  const successes = results.filter((r) => isSuccess(r.outcome)).length;
  return { results, successes, success: successes * 2 >= members.length };
}

/**
 * Extended check: repeat until `needed` successes (done) or `maxFailures`
 * failures (abandoned), within `maxAttempts`. Critical success counts double;
 * critical failure counts as two failures.
 */
export function resolveExtended(rng: Rng, input: CheckInput, needed: number, maxFailures: number, maxAttempts: number) {
  const results: CheckResult[] = [];
  let successes = 0, failures = 0;
  while (results.length < maxAttempts && successes < needed && failures < maxFailures) {
    const r = resolveCheck(rng, input);
    results.push(r);
    if (r.outcome === 'critical_success') successes += 2;
    else if (r.outcome === 'success') successes += 1;
    else if (r.outcome === 'critical_failure') failures += 2;
    else if (r.outcome === 'failure') failures += 1;
  }
  return { results, successes, failures, completed: successes >= needed };
}
