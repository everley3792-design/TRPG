/**
 * Content for academy life (Phase 5), making a living (Phase 6) and the wider
 * world (Phase 7). Every type is plain data; the modules that read them are
 * academy, work, housing, crafting, farming, gathering, factions, ecosystem.
 */
import { z } from 'zod';
import { ATTRIBUTES } from '../core/d20';
import { effectSchema, conditionSchema } from './story-schema';

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
const TAG = /^[a-z][a-z0-9_]*$/;
const id = () => z.string().regex(ID);
const key = () => z.string().regex(KEY);
const hour = () => z.number().int().min(0).max(24);
const slot = z.strictObject({ weekday: id(), from: hour(), to: hour() }).refine((s) => s.from < s.to, { message: 'a time slot must end after it starts' });
const check = z.strictObject({ attribute: z.enum(ATTRIBUTES), dc: z.number().int().min(1).max(30), label_key: key() });
const stack = z.strictObject({ item: id(), quantity: z.number().int().min(1).max(99).default(1) });

// ── Phase 5: the academy ───────────────────────────────────────────────────
export const departmentSchema = z.strictObject({ id: id(), name_key: key(), description_key: key(), location: id() });
export type DepartmentDef = z.infer<typeof departmentSchema>;

export const courseSchema = z.strictObject({
  id: id(), department: id(), name_key: key(), description_key: key(),
  /** The lecturer (an off-stage professor, by name). */
  instructor_key: key(),
  skill: id(), location: id(),
  sessions: z.array(slot).min(1),
  credits: z.number().int().min(1).max(4),
  /** Prerequisite skill level to enrol. */
  requires: z.strictObject({ skill: id(), level: z.number().int().min(0).max(5) }).optional(),
  /** Experience per class attended (instruction: may go beyond the self-study cap). */
  xp_per_session: z.number().min(1).max(200).default(14),
  exam: check,
  /** Seasons it runs in (default: every term). */
  terms: z.array(id()).default([]),
});
export type CourseDef = z.infer<typeof courseSchema>;

export const clubSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(), location: id(),
  meets: z.array(slot).min(1),
  skill: id().optional(), xp_per_meeting: z.number().min(0).max(100).default(8),
  /** NPCs who belong — they come to meetings, and like members who come too. */
  members: z.array(id()).default([]),
  dues: z.number().int().min(0).default(0),
  join_conditions: conditionSchema.optional(),
});
export type ClubDef = z.infer<typeof clubSchema>;

export const researchSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  skill: id(), level: z.number().int().min(0).max(5),
  /** Hours of work to finish. */
  hours: z.number().int().min(1).max(500),
  location_tags: z.array(z.string().regex(TAG)).min(1),
  check: check,
  rewards: z.array(effectSchema).default([]),
  completion_key: key(),
  conditions: conditionSchema.optional(),
});
export type ResearchDef = z.infer<typeof researchSchema>;

/** Awarded automatically when its courses are passed and enough credits earned. */
export const qualificationSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  credits: z.number().int().min(1).max(200),
  required: z.array(id()).default([]),
  rewards: z.array(effectSchema).default([]),
});
export type QualificationDef = z.infer<typeof qualificationSchema>;

// ── Phase 6: making a living ───────────────────────────────────────────────
export const jobSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  employer: id().optional(), location: id(),
  shifts: z.array(z.strictObject({ weekdays: z.array(id()).default([]), from: hour(), to: hour() })).min(1),
  /** Copper per hour; good work earns up to half again in tips or bonus. */
  wage: z.number().int().min(1).max(1000),
  skill: id(), attribute: z.enum(ATTRIBUTES), dc: z.number().int().min(1).max(30),
  requires: z.strictObject({ skill: id().optional(), level: z.number().int().min(0).max(5).default(0), regard: z.number().min(-100).max(100).optional(), reputation: z.strictObject({ faction: id(), min: z.number() }).optional() }).optional(),
  /** Whose reputation good work improves. */
  faction: id().optional(),
});
export type JobDef = z.infer<typeof jobSchema>;

export const residenceSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  /** Where its bed is. */
  location: id(),
  rent_per_week: z.number().int().min(0),
  /** How well you sleep there: multiplies the restorative rates of sleep. */
  comfort: z.number().min(0.6).max(1.6).default(1),
  storage_kg: z.number().min(0).max(1000).default(20),
  landlord: id().optional(),
  /** Buy it outright (copper): owned homes pay no rent, and can be shared with a household. */
  price: z.number().int().min(1).optional(),
  /** Every new player starts housed here (rent-free while enrolled). */
  starting: z.boolean().default(false),
});
export type ResidenceDef = z.infer<typeof residenceSchema>;

export const recipeSchema = z.strictObject({
  id: id(), name_key: key(),
  kind: z.enum(['cooking', 'crafting', 'alchemy']),
  inputs: z.array(stack).min(1), outputs: z.array(stack).min(1),
  skill: id(), attribute: z.enum(ATTRIBUTES), dc: z.number().int().min(1).max(30),
  minutes: z.number().int().min(5).max(480),
  /** Where it can be made (location tags), e.g. kitchen, workbench, alchemy. */
  station_tags: z.array(z.string().regex(TAG)).min(1),
  /** Skill level needed; recipes above 0 must also be learned (knowledge `recipe:<id>`). */
  level: z.number().int().min(0).max(5).default(0),
});
export type RecipeDef = z.infer<typeof recipeSchema>;

export const cropSchema = z.strictObject({
  id: id(), name_key: key(),
  seed: id(),
  days: z.number().int().min(1).max(120),
  seasons: z.array(id()).min(1),
  /** It withers if not watered for this many days. */
  water_every: z.number().int().min(1).max(30).default(2),
  harvest: z.strictObject({ item: id(), min: z.number().int().min(1), max: z.number().int().min(1) }),
});
export type CropDef = z.infer<typeof cropSchema>;

export const harvestTableSchema = z.strictObject({
  id: id(), name_key: key(),
  kind: z.enum(['fishing', 'foraging', 'mining', 'trapping']),
  location_tags: z.array(z.string().regex(TAG)).min(1),
  hours: z.tuple([hour(), hour()]).optional(),
  skill: id(), attribute: z.enum(ATTRIBUTES), dc: z.number().int().min(1).max(30),
  minutes: z.number().int().min(10).max(480),
  /** An item that must be carried (a rod, a knife). */
  tool: id().optional(),
  entries: z.array(z.strictObject({
    item: id(), weight: z.number().min(0.01),
    seasons: z.array(id()).default([]),
    min_level: z.number().int().min(0).max(5).default(0),
    /** Drawn from (and depleting) an ecosystem population. */
    population: id().optional(),
  })).min(1),
});
export type HarvestTableDef = z.infer<typeof harvestTableSchema>;

// ── Phase 7: the wider world ───────────────────────────────────────────────
export const factionSchema = z.strictObject({
  id: id(), name_key: key(), description_key: key(),
  /** Standing names by minimum reputation, highest first is not required. */
  ranks: z.array(z.strictObject({ min: z.number().min(-100).max(100), name_key: key() })).min(1),
  members: z.array(id()).default([]),
  initial: z.number().min(-100).max(100).default(0),
});
export type FactionDef = z.infer<typeof factionSchema>;

export const populationSchema = z.strictObject({
  id: id(), name_key: key(), region: id(),
  kind: z.enum(['animal', 'plant', 'fish', 'monster']),
  /** Carrying capacity (individuals, or patches for plants). */
  capacity: z.number().int().min(1).max(100000),
  /** Starting share of capacity. */
  initial: z.number().min(0).max(1).default(0.7),
  /** Logistic growth rate per day. */
  growth: z.number().min(0).max(1),
  /** Eats this population, at `predation` × predators × prey share per day. */
  prey: id().optional(),
  predation: z.number().min(0).max(1).default(0),
});
export type PopulationDef = z.infer<typeof populationSchema>;

// ── references ─────────────────────────────────────────────────────────────
type Ref = { type: string; id: string; field: string };
const r = (type: string, id: string | undefined, field: string): Ref[] => (id ? [{ type, id, field }] : []);
export const LIFE_REFERENCES = {
  department: (d: DepartmentDef): Ref[] => r('location', d.location, 'location'),
  course: (d: CourseDef): Ref[] => [...r('department', d.department, 'department'), ...r('skill', d.skill, 'skill'), ...r('location', d.location, 'location'), ...r('skill', d.requires?.skill, 'requires.skill')],
  club: (d: ClubDef): Ref[] => [...r('location', d.location, 'location'), ...r('skill', d.skill, 'skill'), ...d.members.flatMap((m, i) => r('npc', m, `members.${i}`))],
  research: (d: ResearchDef): Ref[] => r('skill', d.skill, 'skill'),
  job: (d: JobDef): Ref[] => [...r('npc', d.employer, 'employer'), ...r('location', d.location, 'location'), ...r('skill', d.skill, 'skill'), ...r('faction', d.faction, 'faction'), ...r('skill', d.requires?.skill, 'requires.skill'), ...r('faction', d.requires?.reputation?.faction, 'requires.reputation')],
  residence: (d: ResidenceDef): Ref[] => [...r('location', d.location, 'location'), ...r('npc', d.landlord, 'landlord')],
  recipe: (d: RecipeDef): Ref[] => [...r('skill', d.skill, 'skill'), ...[...d.inputs, ...d.outputs].flatMap((s, i) => r('item', s.item, `items.${i}`))],
  crop: (d: CropDef): Ref[] => [...r('item', d.seed, 'seed'), ...r('item', d.harvest.item, 'harvest.item')],
  harvest_table: (d: HarvestTableDef): Ref[] => [...r('skill', d.skill, 'skill'), ...r('item', d.tool, 'tool'), ...d.entries.flatMap((e, i) => [...r('item', e.item, `entries.${i}.item`), ...r('population', e.population, `entries.${i}.population`)])],
  faction: (d: FactionDef): Ref[] => d.members.flatMap((m, i) => r('npc', m, `members.${i}`)),
  qualification: (d: QualificationDef): Ref[] => d.required.map((c, i) => ({ type: 'course', id: c, field: `required.${i}` })),
  population: (d: PopulationDef): Ref[] => [...r('region', d.region, 'region'), ...r('population', d.prey, 'prey')],
};
