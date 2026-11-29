/** Combining condition effects — pure, shared by the conditions and combat modules. */
import type { ConditionDef } from '../content/schema';

export interface Effects {
  check_modifier: number;
  attack_disadvantage: boolean;
  ac_modifier: number;
  damage_modifier: number;
  skip_turn: boolean;
  need_rates: Record<string, number>;
  travel_multiplier: number;
  /** Conditions contributing a check modifier, for transparent dice breakdowns. */
  check_sources: { name_key: string; value: number }[];
}

export function combineEffects(defs: ConditionDef[]): Effects {
  const e: Effects = { check_modifier: 0, attack_disadvantage: false, ac_modifier: 0, damage_modifier: 0, skip_turn: false, need_rates: {}, travel_multiplier: 1, check_sources: [] };
  for (const d of defs) {
    const x = d.effects;
    e.check_modifier += x.check_modifier;
    if (x.check_modifier) e.check_sources.push({ name_key: d.name_key, value: x.check_modifier });
    e.attack_disadvantage ||= x.attack_disadvantage;
    e.ac_modifier += x.ac_modifier;
    e.damage_modifier += x.damage_modifier;
    e.skip_turn ||= x.skip_turn;
    e.travel_multiplier = Math.max(e.travel_multiplier, x.travel_multiplier);
    for (const [k, v] of Object.entries(x.need_rates)) e.need_rates[k] = (e.need_rates[k] ?? 0) + v;
  }
  return e;
}
