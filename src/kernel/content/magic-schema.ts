/**
 * Magic (GDD Part 6, ADR-0016): disciplines and spells as content.
 *
 * Theory, in one paragraph: aether seeps into Elyndra through the seam of the
 * Mended Sky. A caster draws it through their own *wellspring* (mana), shapes
 * it with a discipline's method (a skill and an attribute) and releases it as
 * a spell. Shaping is a check; a poor shape weakens the spell, a broken one
 * lashes back (backlash). Some disciplines leave a mark on the caster
 * (corruption). Aether is thicker in some places and under an aether glimmer.
 */
import { z } from 'zod';
import { ATTRIBUTES } from '../core/d20';
import { effectSchema, effectRefs } from './story-schema';

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
const DICE = /^\d{1,2}d\d{1,3}([+-]\d{1,3})?$/;
const id = () => z.string().regex(ID);
const key = () => z.string().regex(KEY);

export const disciplineSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  /** The skill that shapes it, and the attribute behind it. */
  skill: id(), attribute: z.enum(ATTRIBUTES),
  /** Casting leaves a mark: corruption accumulates (and fades slowly). */
  corrupting: z.boolean().default(false),
  /** Shown with its spells. */
  sigil: z.string().max(4).default('✦'),
});
export type DisciplineDef = z.infer<typeof disciplineSchema>;

export const SPELL_TARGETS = ['self', 'ally', 'enemy', 'all_enemies', 'place'] as const;

export const spellSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  discipline: id(),
  /** 1–5. Learning needs the discipline's skill at level − 1. */
  level: z.number().int().min(1).max(5),
  /** Other spells that must be known first (upgrade paths). */
  requires: z.array(id()).default([]),
  /** The stronger form this spell leads to. */
  upgrade: id().optional(),
  mana: z.number().int().min(0).max(50),
  stamina: z.number().int().min(0).max(10).default(0),
  /** `combat`: a round's action in a fight · `world`: outside fights (takes `minutes`) · `both`. */
  use: z.enum(['combat', 'world', 'both']),
  minutes: z.number().int().min(1).max(240).default(1),
  range: z.enum(['self', 'touch', 'near', 'far']),
  target: z.enum(SPELL_TARGETS),
  /** Rounds in a fight, or minutes outside (for conditions it grants). */
  duration: z.number().int().min(1).max(10080).optional(),
  /** Held by focus: one at a time; taking damage may break it (CON check). */
  concentration: z.boolean().default(false),
  cooldown_minutes: z.number().int().min(0).max(10080).default(0),
  components: z.array(z.strictObject({ item: id(), quantity: z.number().int().min(1).max(9).default(1), consumed: z.boolean().default(true) })).default([]),
  /** The shaping check's difficulty. */
  dc: z.number().int().min(5).max(30),
  /** A target may resist: on a successful save (d20 + level vs the caster's save DC) damage halves and conditions fail. */
  resist: z.enum(ATTRIBUTES).optional(),
  effects: z.strictObject({
    damage: z.strictObject({ dice: z.string().regex(DICE), type: z.enum(['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'poison', 'arcane', 'necrotic']) }).optional(),
    heal: z.string().regex(DICE).optional(),
    /** A condition on the target (combat or persistent, by the condition's scope). */
    condition: id().optional(),
    /** Calls an ally for the fight, using an enemy definition as its stat block. */
    summon: id().optional(),
    /** Ends these conditions on the target. */
    cleanse: z.array(id()).default([]),
    /** Outside fights: story effects (discover, need, learn, give…). */
    world: z.array(effectSchema).default([]),
    /** Part of the damage dealt returns as healing (0–1). */
    drain: z.number().min(0).max(1).default(0),
  }).default({ cleanse: [], world: [], drain: 0 }),
  /** Place and weather: −2 to shape in this weather, +2 at places with these tags. */
  environment: z.strictObject({ hindered_by: z.array(id()).default([]), helped_by_tags: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).default([]) }).default({ hindered_by: [], helped_by_tags: [] }),
  /** On a critical failure. */
  backlash: z.strictObject({ damage: z.string().regex(DICE).optional(), condition: id().optional(), mana_burn: z.number().int().min(0).max(50).default(0) }).default({ mana_burn: 0 }),
}).refine((s) => s.use !== 'combat' || s.target !== 'place', { message: 'a combat spell cannot target a place' })
  .refine((s) => !!(s.effects.damage || s.effects.heal || s.effects.condition || s.effects.summon || s.effects.cleanse.length || s.effects.world.length), { message: 'a spell must do something' })
  .refine((s) => s.use === 'combat' || !s.effects.summon, { message: 'summons only work in a fight' });
export type SpellDef = z.infer<typeof spellSchema>;

type Ref = { type: string; id: string; field: string };
const r = (type: string, v: string | undefined, field: string): Ref[] => (v ? [{ type, id: v, field }] : []);
export const MAGIC_REFERENCES = {
  discipline: (d: DisciplineDef): Ref[] => r('skill', d.skill, 'skill'),
  spell: (s: SpellDef): Ref[] => [
    ...r('discipline', s.discipline, 'discipline'), ...s.requires.flatMap((x, i) => r('spell', x, `requires.${i}`)), ...r('spell', s.upgrade, 'upgrade'),
    ...s.components.flatMap((c, i) => r('item', c.item, `components.${i}`)),
    ...r('condition', s.effects.condition, 'effects.condition'), ...r('enemy', s.effects.summon, 'effects.summon'),
    ...s.effects.cleanse.flatMap((c, i) => r('condition', c, `effects.cleanse.${i}`)), ...effectRefs(s.effects.world, 'effects.world'),
    ...s.environment.hindered_by.flatMap((w, i) => r('weather', w, `environment.hindered_by.${i}`)),
    ...r('condition', s.backlash.condition, 'backlash.condition'),
  ],
};
