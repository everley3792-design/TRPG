import type { RuleDef, RuleValue } from './schema';

/** Validate a value against a rule definition. Returns a reason, or null when valid. */
export function checkRuleValue(def: RuleDef, value: unknown): string | null {
  switch (def.type) {
    case 'boolean':
      return typeof value === 'boolean' ? null : `${def.id} expects true or false`;
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${def.id} expects a number`;
      if (value < def.min || value > def.max) return `${def.id} must be between ${def.min} and ${def.max}`;
      const steps = (value - def.min) / def.step;
      return Math.abs(steps - Math.round(steps)) < 1e-9 ? null : `${def.id} must be a multiple of ${def.step} from ${def.min}`;
    }
    case 'enum':
      return typeof value === 'string' && def.values.some((v) => v.id === value) ? null : `${def.id} must be one of ${def.values.map((v) => v.id).join(', ')}`;
  }
}

export type { RuleValue };
