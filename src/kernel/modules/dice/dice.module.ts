/**
 * Dice module — resolves D20 checks for other modules, transparently.
 *
 * Every check draws from the `dice` RNG stream, is returned with its full
 * breakdown (dice, attribute modifier, skill bonus, situational modifiers,
 * DC, total, outcome) and is published as `dice.rolled` so the UI can show it
 * — unless the caller marks it hidden.
 *
 * Commands  dice.check { entity, attribute, skill?, dc, label_key, advantage?, disadvantage?, modifiers?, hidden? }  (modules)
 * Events    dice.rolled { entity, label_key, attribute, skill, result, hidden }
 */
import { z } from 'zod';
import { ATTRIBUTES, resolveCheck, type CheckResult } from '../../core/d20';
import type { GameModule } from '../../runtime';

export interface CheckOutcome extends CheckResult { label_key: string; attribute: string; skill: string | null; skillLevel: number }

export const diceModule: GameModule = {
  id: 'dice',
  dependsOn: ['character'],
  ownsTables: [],

  install(api) {
    api.command({
      type: 'dice.check',
      owner: 'dice',
      schema: z.strictObject({
        entity: z.string(),
        attribute: z.enum(ATTRIBUTES),
        skill: z.string().optional(),
        dc: z.number().int().min(1).max(40),
        label_key: z.string(),
        advantage: z.boolean().optional(),
        disadvantage: z.boolean().optional(),
        modifiers: z.array(z.strictObject({ source: z.string(), value: z.number().int().min(-20).max(20) })).optional(),
        hidden: z.boolean().optional(),
      }),
      validate(ctx, p) {
        if (ctx.source === 'player') return 'Checks are rolled by the systems that need them';
        return p.skill && !api.content.get('skill', p.skill) ? `Unknown skill "${p.skill}"` : null;
      },
      execute(ctx, p): CheckOutcome {
        const bonus = ctx.query<{ attributeModifier: number; skillBonus: number; level: number }>('character.check_bonus', { entity: p.entity, attribute: p.attribute, skill: p.skill });
        const result = resolveCheck(ctx.rng('dice'), {
          attributeModifier: bonus.attributeModifier,
          skillBonus: bonus.skillBonus,
          dc: p.dc,
          ...(p.modifiers ? { modifiers: p.modifiers } : {}),
          ...(p.advantage ? { advantage: true } : {}),
          ...(p.disadvantage ? { disadvantage: true } : {}),
        });
        const out: CheckOutcome = { ...result, label_key: p.label_key, attribute: p.attribute, skill: p.skill ?? null, skillLevel: bonus.level };
        ctx.emit({ type: 'dice.rolled', payload: { entity: p.entity, label_key: p.label_key, attribute: p.attribute, skill: p.skill ?? null, result: out, hidden: !!p.hidden }, entityIds: [p.entity] });
        return out;
      },
    });
  },
};
