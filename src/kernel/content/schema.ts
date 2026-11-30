/**
 * Content definition schemas.
 *
 * Base-game content and mods share one format: a pack manifest plus typed
 * definition files. The base game is simply the pack `core`, loaded through the
 * same pipeline mods use — so the mod path is exercised on every launch.
 */
import { z } from 'zod';
import { ATTRIBUTES, OUTCOMES } from '../core/d20';
import { isValidRange, parseSemver } from '../core/semver';
import { disciplineSchema, spellSchema, MAGIC_REFERENCES, type DisciplineDef, type SpellDef } from './magic-schema';
import { hookSchema, themeSchema, MOD_REFERENCES, type HookDef, type ThemeDef } from './mod-schema';
import { LIFE_REFERENCES, qualificationSchema, type QualificationDef, departmentSchema, courseSchema, clubSchema, researchSchema, jobSchema, residenceSchema, recipeSchema, cropSchema, harvestTableSchema, factionSchema, populationSchema, type DepartmentDef, type CourseDef, type ClubDef, type ResearchDef, type JobDef, type ResidenceDef, type RecipeDef, type CropDef, type HarvestTableDef, type FactionDef, type PopulationDef } from './life-schema';
export type { QualificationDef, DepartmentDef, CourseDef, ClubDef, ResearchDef, JobDef, ResidenceDef, RecipeDef, CropDef, HarvestTableDef, FactionDef, PopulationDef } from './life-schema';
export type { DialogueDef, StoryEventDef, QuestDef } from './story-schema';
import { dialogueRefs, dialogueSchema, questRefs, questSchema, storyEventRefs, storyEventSchema, type DialogueDef, type QuestDef, type StoryEventDef } from './story-schema';

export const PACK_ID = /^[a-z][a-z0-9_-]{1,63}$/;
/** Definition IDs: lowercase, dot/underscore separated, e.g. `calendar.elyndra_standard`. */
export const DEF_ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
/** World flags are SCREAMING_SNAKE, e.g. WORLD_FOREST_INSTABILITY. */
export const FLAG_ID = /^[A-Z][A-Z0-9_]{2,95}$/;
/** Localisation keys: dotted lowercase. */
export const STRING_KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;

const semver = z.string().refine((v) => parseSemver(v) !== null, 'must be a semantic version (x.y.z)');
const range = z.string().refine(isValidRange, 'must be a version range such as ">=0.1.0 <1.0.0" or "^0.1.0"');

export const packManifestSchema = z.strictObject({
  mod_id: z.string().regex(PACK_ID),
  name: z.string().min(1).max(120),
  version: semver,
  author: z.string().min(1).max(120),
  description: z.string().max(2000).default(''),
  game_version: range,
  /** Lower loads earlier. Dependencies always load before dependants regardless. */
  load_order: z.number().int().min(-1000).max(1000).default(0),
  dependencies: z.array(z.strictObject({ mod_id: z.string().regex(PACK_ID), version: range, optional: z.boolean().default(false) })).default([]),
  content_types: z.array(z.string()).default([]),
  permissions: z.strictObject({
    /** Definition IDs (or `type:*`) this pack is allowed to replace. Anything else is a conflict. */
    override: z.array(z.string()).default([]),
  }).default({ override: [] }),
  /** Not supported: executable scripts are never run (a warning is reported). Extend systems with `hook` content. */
  entry_points: z.array(z.string()).default([]),
});
export type PackManifest = z.infer<typeof packManifestSchema>;

export const calendarSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  minutes_per_hour: z.number().int().min(1).max(600),
  hours_per_day: z.number().int().min(1).max(100),
  weekdays: z.array(z.strictObject({ id: z.string().regex(DEF_ID), name_key: z.string().regex(STRING_KEY) })).min(1).max(30),
  seasons: z.array(z.strictObject({ id: z.string().regex(DEF_ID), name_key: z.string().regex(STRING_KEY), days: z.number().int().min(1).max(1000) })).min(1).max(24),
  /** Year number shown at world minute 0. */
  epoch_year: z.number().int(),
  /** Era label key, e.g. "Year 1247 of the Mended Sky". */
  era_key: z.string().regex(STRING_KEY),
});
export type CalendarDef = z.infer<typeof calendarSchema>;

const flagBase = { id: z.string().regex(FLAG_ID), owner: z.string().regex(DEF_ID), description: z.string().max(500).default('') };
export const flagSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...flagBase, type: z.literal('boolean'), default: z.boolean() }),
  z.strictObject({ ...flagBase, type: z.literal('integer'), default: z.number().int(), min: z.number().int().optional(), max: z.number().int().optional() }),
  z.strictObject({ ...flagBase, type: z.literal('enum'), default: z.string(), values: z.array(z.string()).min(1),
    /** Optional allowed transitions: from → [to...]. Absent means any value may follow any other. */
    transitions: z.record(z.string(), z.array(z.string())).optional() }),
  z.strictObject({ ...flagBase, type: z.literal('string'), default: z.string(), max_length: z.number().int().min(1).max(2000).default(200) }),
]);
export type FlagDef = z.infer<typeof flagSchema>;

export const stringsSchema = z.strictObject({
  /** Unique table id, conventionally strings.<pack>.<locale>. Tables for one locale merge in load order. */
  id: z.string().regex(DEF_ID),
  /** BCP-47 locale tag, e.g. "en", "zh-Hant". */
  locale: z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/),
  strings: z.record(z.string().regex(STRING_KEY), z.string()),
});
export type StringsDef = z.infer<typeof stringsSchema>;

export const worldPresetSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  calendar: z.string().regex(DEF_ID),
  /** Where the player stands when a world begins. */
  start_location: z.string().regex(DEF_ID),
  /** World minute at which a new game starts. */
  start_minute: z.number().int().min(0),
});
export type WorldPresetDef = z.infer<typeof worldPresetSchema>;

const mapPoint = z.strictObject({ x: z.number().min(0).max(100), y: z.number().min(0).max(100) });

export const regionSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Climate profile; regions without one (underground, interiors) have no weather. */
  climate: z.string().regex(DEF_ID).optional(),
  /** Position on the world map (0–100 on each axis). */
  map: mapPoint,
});
export type RegionDef = z.infer<typeof regionSchema>;

export const TRAVEL_MODES = ['walk', 'metro', 'bus', 'boat'] as const;
export type TravelMode = (typeof TRAVEL_MODES)[number];
export const LOCATION_KINDS = ['district', 'building', 'room', 'outdoor', 'landmark', 'wilderness'] as const;

export const locationSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  region: z.string().regex(DEF_ID),
  /** Enclosing location (a room's building, a building's district). */
  parent: z.string().regex(DEF_ID).optional(),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  kind: z.enum(LOCATION_KINDS),
  /** Whether weather reaches this place (used by Weather and NPC behaviour). */
  environment: z.enum(['indoor', 'outdoor', 'covered']),
  /** Position on the region map (0–100 on each axis). */
  map: mapPoint,
  /** Hidden locations must be discovered before anyone can travel there. */
  known_by_default: z.boolean().default(true),
  /**
   * Travel edges. Declare each edge once; `bidirectional` (default) adds the
   * reverse direction with the same cost. Declaring both directions is an error.
   */
  connections: z.array(z.strictObject({
    to: z.string().regex(DEF_ID),
    minutes: z.number().int().min(1).max(60 * 24 * 7),
    mode: z.enum(TRAVEL_MODES).default('walk'),
    bidirectional: z.boolean().default(true),
    /** Ticket price for this leg (transit), charged to the player when travelling it. */
    fare: z.number().int().min(0).max(100000).default(0),
    /** Hours of service [from, to) in decimal hours (e.g. [5.5, 23.17]); outside them the leg is closed. */
    service: z.tuple([z.number().min(0).max(24), z.number().min(0).max(24)]).optional(),
  })).default([]),
  tags: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).default([]),
});
export type LocationDef = z.infer<typeof locationSchema>;

const ruleBase = {
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Grouping for the rules screen. */
  category: z.string().regex(/^[a-z][a-z0-9_]*$/),
  /** Cannot change after the world is created (changing it would invalidate world state). */
  new_game_only: z.boolean().default(false),
};
export const ruleSchema = z.discriminatedUnion('type', [
  z.strictObject({ ...ruleBase, type: z.literal('boolean'), default: z.boolean() }),
  z.strictObject({ ...ruleBase, type: z.literal('number'), default: z.number(), min: z.number(), max: z.number(), step: z.number().positive() }),
  z.strictObject({ ...ruleBase, type: z.literal('enum'), default: z.string(), values: z.array(z.strictObject({ id: z.string(), name_key: z.string().regex(STRING_KEY) })).min(2) }),
]);
export type RuleDef = z.infer<typeof ruleSchema>;
export type RuleValue = boolean | number | string;

export const rulePresetSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Shown first and pre-selected. At most one preset should set this. */
  recommended: z.boolean().default(false),
  order: z.number().int().default(0),
  values: z.record(z.string().regex(DEF_ID), z.union([z.boolean(), z.number(), z.string()])),
});
export type RulePresetDef = z.infer<typeof rulePresetSchema>;

export const needSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Boolean rule that switches this need on; absent means always on (subject to the master rule). */
  enabled_by_rule: z.string().regex(DEF_ID).optional(),
  initial: z.number().min(0).max(100),
  /** Points lost per hour while idle, before the world's decay-rate rule. 100 = fully satisfied. */
  decay_per_hour: z.number().min(0).max(100),
  /** At or below `low` the need is low; at or below `critical` it is critical. */
  low: z.number().min(0).max(100),
  critical: z.number().min(0).max(100),
  order: z.number().int().default(0),
}).refine((n) => n.critical < n.low, { message: 'critical must be lower than low' });
export type NeedDef = z.infer<typeof needSchema>;

export const activitySchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Narration after completion; receives {duration} and {minutes}. Required when player-selectable. */
  done_key: z.string().regex(STRING_KEY).optional(),
  /** Third-person present ("sleeping", "at work") shown when someone else is doing it. */
  doing_key: z.string().regex(STRING_KEY).optional(),
  /** Whether the player can choose it from the action list (travel sets `walking` itself). */
  player_selectable: z.boolean().default(true),
  /** Available where the location has at least one of these tags; empty = anywhere. */
  location_tags: z.array(z.string()).default([]),
  /** Start-time windows in hours [from, to); empty = any time. */
  hours: z.array(z.strictObject({ from: z.number().int().min(0).max(100), to: z.number().int().min(1).max(100) })).default([]),
  /** Fixed duration choices in minutes (the player picks one). */
  durations: z.array(z.number().int().min(1).max(60 * 24)).default([]),
  /** Accept any duration from 1 minute to one day (e.g. waiting until a given hour). */
  any_duration: z.boolean().default(false),
  /** Optional "until this need is satisfied" choice, capped at `max_minutes`. */
  until_full: z.strictObject({ need: z.string().regex(DEF_ID), max_minutes: z.number().int().min(15).max(60 * 24), label_key: z.string().regex(STRING_KEY) }).optional(),
  /** Refuse to start when this need is already at or above `value`. */
  refuse_if_above: z.strictObject({ need: z.string().regex(DEF_ID), value: z.number().min(0).max(100), reason_key: z.string().regex(STRING_KEY) }).optional(),
  /** Change per hour added to each need's idle decay while doing this (positive restores). */
  need_rates: z.record(z.string().regex(DEF_ID), z.number().min(-1000).max(1000)).default({}),
  /** Hint shown when the activity is unavailable because of `hours`. */
  hours_key: z.string().regex(STRING_KEY).optional(),
  /** Skill practised while doing this; experience per hour before the check's multiplier. */
  practice: z.strictObject({ skill: z.string().regex(DEF_ID), xp_per_hour: z.number().min(0).max(100) }).optional(),
  /** A D20 check rolled when the activity starts; its outcome scales practice and may cause a mishap. */
  check: z.strictObject({
    attribute: z.enum(ATTRIBUTES),
    skill: z.string().regex(DEF_ID).optional(),
    dc: z.number().int().min(1).max(40),
    label_key: z.string().regex(STRING_KEY),
  }).optional(),
  /** Immediate need changes on a critical failure (a strained muscle, a spilled inkwell…). */
  mishap: z.strictObject({ need_deltas: z.record(z.string().regex(DEF_ID), z.number().min(-100).max(0)), text_key: z.string().regex(STRING_KEY) }).optional(),
  /** One line of narration per check outcome (optional). */
  outcome_keys: z.partialRecord(z.enum(OUTCOMES), z.string().regex(STRING_KEY)).optional(),
  /**
   * How NPC decision-making treats a schedule block doing this:
   * `obligation` (work, classes, sleep) is kept unless a need is critical;
   * `routine` (meals, washing) is kept unless a need is critical;
   * `free` (leisure, socialising) is time the NPC decides how to spend.
   */
  npc_role: z.enum(['obligation', 'routine', 'free']).default('routine'),
  /** The player may only do this in a home of theirs (housing module): sleeping. */
  requires_home: z.boolean().default(false),
  /** Doing this starts a fight (e.g. challenging the training construct). */
  starts_encounter: z.string().regex(DEF_ID).optional(),
}).refine((a) => !a.player_selectable || a.done_key, { message: 'player-selectable activities need a done_key' });
export type ActivityDef = z.infer<typeof activitySchema>;

export const weatherSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** One sentence shown to someone standing outdoors in it. */
  description_key: z.string().regex(STRING_KEY),
  precipitation: z.enum(['none', 'rain', 'snow']),
  /** Added to the temperature while this weather holds (°C). */
  temp_modifier: z.number().min(-30).max(30).default(0),
  /** Only possible when the base temperature is within these bounds (°C). */
  min_temp: z.number().optional(),
  max_temp: z.number().optional(),
  /** Walking time multiplier on legs that touch an outdoor location. */
  travel_multiplier: z.number().min(1).max(5).default(1),
  /** Per-hour need changes for anyone standing outdoors in it. */
  exposure_rates: z.record(z.string().regex(DEF_ID), z.number().min(-100).max(100)).default({}),
  /** Arcane in origin (residue of the Fracture); reserved for the magic system. */
  magical: z.boolean().default(false),
});
export type WeatherDef = z.infer<typeof weatherSchema>;

export const climateSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Probability that a weather period keeps the previous period's weather. */
  persistence: z.number().min(0).max(0.95),
  /** Keyed by calendar season id. */
  seasons: z.record(z.string().regex(DEF_ID), z.strictObject({
    temp_mean: z.number().min(-60).max(60),
    /** Day-to-day variation: each day's offset falls within ±temp_range. */
    temp_range: z.number().min(0).max(30),
    /** Half the difference between the afternoon peak and the pre-dawn low. */
    diurnal: z.number().min(0).max(25),
    weather: z.record(z.string().regex(DEF_ID), z.number().min(0)),
  })),
});
export type ClimateDef = z.infer<typeof climateSchema>;

/** Temperature bands: physiological effect of air temperature on anyone not indoors. */
export const temperatureBandSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Inclusive lower bound, exclusive upper bound (°C); omit for open-ended. */
  from: z.number().optional(),
  to: z.number().optional(),
  exposure_rates: z.record(z.string().regex(DEF_ID), z.number().min(-100).max(100)).default({}),
});
export type TemperatureBandDef = z.infer<typeof temperatureBandSchema>;

/** A place reference in a schedule: a location id, or "home" (the NPC's home). */
const placeRef = z.union([z.literal('home'), z.string().regex(DEF_ID)]);

export const scheduleSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  /**
   * Hour blocks. A block applies on the listed weekdays (all days if omitted)
   * from hour `from` (inclusive) to `to` (exclusive). Blocks for the same day
   * must not overlap. Hours not covered fall back to `default`.
   */
  blocks: z.array(z.strictObject({
    days: z.array(z.string().regex(DEF_ID)).optional(),
    from: z.number().int().min(0).max(99),
    to: z.number().int().min(1).max(100),
    location: placeRef,
    activity: z.string().regex(DEF_ID),
  })).min(1),
  default: z.strictObject({ location: placeRef, activity: z.string().regex(DEF_ID) }),
});
export type ScheduleDef = z.infer<typeof scheduleSchema>;

export const npcSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  /** Personal name — shown only once the player knows it (Phase 3 introductions). */
  name_key: z.string().regex(STRING_KEY),
  /** How a stranger would describe them: "the gate porter". */
  epithet_key: z.string().regex(STRING_KEY),
  /** One or two sentences of appearance and manner. */
  description_key: z.string().regex(STRING_KEY),
  /** Chronological age in years. */
  age: z.number().int().min(0).max(5000),
  /**
   * Legal adulthood, stated explicitly — never inferred from age or species
   * (GDD Part 4.5). Required for every NPC.
   */
  adult: z.boolean(),
  /** `important` NPCs are always simulated in detail (level 2). */
  importance: z.enum(['important', 'ordinary']),
  /** Five axes from −3 to +3 that drive choices and compatibility. */
  personality: z.strictObject({
    sociability: z.number().int().min(-3).max(3).default(0),
    warmth: z.number().int().min(-3).max(3).default(0),
    curiosity: z.number().int().min(-3).max(3).default(0),
    discipline: z.number().int().min(-3).max(3).default(0),
    boldness: z.number().int().min(-3).max(3).default(0),
  }).default({ sociability: 0, warmth: 0, curiosity: 0, discipline: 0, boldness: 0 }),
  /** What they care about (free tags, compared between people for compatibility). */
  values: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).default([]),
  /** Topics they enjoy and dislike talking about. */
  interests: z.array(z.string().regex(DEF_ID)).default([]),
  dislikes: z.array(z.string().regex(DEF_ID)).default([]),
  /** Gift preferences: item ids or item categories. */
  gift_likes: z.array(z.string()).default([]),
  gift_dislikes: z.array(z.string()).default([]),
  /** Fighting beside the player as a companion (party module). */
  combat: z.strictObject({
    level: z.number().int().min(1).max(20), hp: z.number().int().min(1), ac: z.number().int().min(5).max(30), initiative: z.number().int().min(-5).max(10),
    attacks: z.array(z.strictObject({ id: z.string().regex(DEF_ID), name_key: z.string().regex(STRING_KEY), to_hit: z.number().int(), damage: z.string(), damage_type: z.string() })).min(1),
  }).optional(),
  /**
   * Romance (Phase 8). Only explicitly adult characters may be open to it (checked on load).
   * `pace` scales how much regard each step needs; `exclusive` partners expect to be the only one;
   * `boundaries` are things she has said and the game enforces.
   */
  romance: z.strictObject({
    open: z.boolean().default(false),
    pace: z.enum(['slow', 'steady', 'quick']).default('steady'),
    exclusive: z.boolean().default(true),
    boundaries: z.array(z.enum(['not_at_work', 'private', 'slow'])).default([]),
    /** Open to romance with other NPCs (autonomous life). */
    with_npcs: z.boolean().default(true),
  }).optional(),
  home: z.string().regex(DEF_ID),
  schedule: z.string().regex(DEF_ID),
  tags: z.array(z.string().regex(/^[a-z][a-z0-9_]*$/)).default([]),
});
export type NpcDef = z.infer<typeof npcSchema>;

export const skillSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Attribute whose modifier is added to checks with this skill. */
  attribute: z.enum(ATTRIBUTES),
  category: z.enum(['combat', 'magic', 'academic', 'lifestyle', 'social', 'exploration']),
});
export type SkillDef = z.infer<typeof skillSchema>;

const attributeMap = z.strictObject(Object.fromEntries(ATTRIBUTES.map((a) => [a, z.number().int()])) as Record<(typeof ATTRIBUTES)[number], z.ZodNumber>);

export const speciesSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Biology and culture notes shown at character creation. */
  biology_key: z.string().regex(STRING_KEY),
  playable: z.boolean().default(true),
  /** Typical lifespan in years. */
  lifespan: z.number().int().min(1).max(10000),
  /** Biological maturity (years). Never used to infer legal adulthood. */
  maturity_age: z.number().int().min(1).max(1000),
  /** Youngest age a player character of this species may be: must be ≥ 18 and ≥ maturity. */
  min_player_age: z.number().int().min(18).max(1000),
  max_player_age: z.number().int().min(18).max(10000),
  /** Added to the six attributes at creation. Trade-offs, not rankings: totals should be small. */
  attribute_modifiers: attributeMap.partial().default({}),
  /** Multipliers on need decay (e.g. 0.8 = that need runs down 20% slower). */
  need_multipliers: z.record(z.string().regex(DEF_ID), z.number().min(0.25).max(3)).default({}),
  /** Degrees (°C) by which cold and heat feel milder to this species. */
  temperature_tolerance: z.strictObject({ cold: z.number().min(-20).max(20), heat: z.number().min(-20).max(20) }).default({ cold: 0, heat: 0 }),
}).refine((s) => s.min_player_age >= s.maturity_age && s.max_player_age > s.min_player_age, { message: 'min_player_age must be ≥ maturity_age and below max_player_age' });
export type SpeciesDef = z.infer<typeof speciesSchema>;

export const backgroundSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Skills the character starts at Beginner (level 1) in. */
  skills: z.array(z.string().regex(DEF_ID)).min(1).max(4),
  /** Starting purse, in the smallest currency unit (copper). */
  starting_money: z.number().int().min(0).default(0),
  /** Starting kit; items with an equipment slot are equipped if the slot is free. */
  starting_items: z.array(z.strictObject({ item: z.string().regex(DEF_ID), quantity: z.number().int().min(1).max(99).default(1) })).default([]),
});
export type BackgroundDef = z.infer<typeof backgroundSchema>;

export const attributePresetSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** Base scores before species modifiers; must be a legal point-buy. */
  scores: attributeMap,
});
export type AttributePresetDef = z.infer<typeof attributePresetSchema>;

export const DAMAGE_TYPES = ['slashing', 'piercing', 'bludgeoning', 'fire', 'cold', 'poison', 'arcane', 'necrotic', 'lightning', 'thunder', 'psychic'] as const;
export const SLOTS = ['main_hand', 'off_hand', 'body', 'cloak'] as const;
const dice = z.string().regex(/^\d{1,2}d(4|6|8|10|12|20)([+-]\d{1,2})?$/, 'dice like 1d6 or 2d4+1');

export const currencySchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Short symbol key, e.g. "c", "s", "g". */
  symbol_key: z.string().regex(STRING_KEY),
  /** Worth in the smallest unit; exactly one currency has value 1. */
  value: z.number().int().min(1),
});
export type CurrencyDef = z.infer<typeof currencySchema>;

export const itemSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  category: z.enum(['food', 'drink', 'medicine', 'weapon', 'armor', 'clothing', 'tool', 'material', 'misc']),
  /** Kilograms per unit. */
  weight: z.number().min(0).max(500),
  /** Base price in copper. */
  value: z.number().int().min(0),
  max_stack: z.number().int().min(1).max(999).default(20),
  /** A story item: it cannot be sold, discarded or given away except where the story takes it. */
  bound: z.boolean().default(false),
  /** A book or scroll: studying it can teach this spell (magic.study). */
  teaches_spell: z.string().regex(DEF_ID).optional(),
  /** Using it: minutes it takes, need changes, conditions removed, healing. Consumed on use. */
  consumable: z.strictObject({
    minutes: z.number().int().min(0).max(120).default(5),
    need_deltas: z.record(z.string().regex(DEF_ID), z.number().min(-100).max(100)).default({}),
    remove_conditions: z.array(z.string().regex(DEF_ID)).default([]),
    heal: dice.optional(),
    usable_in_combat: z.boolean().default(false),
  }).optional(),
  equipment: z.strictObject({
    slot: z.enum(SLOTS),
    two_handed: z.boolean().default(false),
    weapon: z.strictObject({ damage: dice, damage_type: z.enum(DAMAGE_TYPES), attribute: z.enum(['str', 'dex']), skill: z.string().regex(DEF_ID), reach: z.enum(['melee', 'ranged']) }).optional(),
    armor: z.strictObject({ ac: z.number().int().min(0).max(10), max_dex: z.number().int().min(0).max(10).optional() }).optional(),
    temperature_tolerance: z.strictObject({ cold: z.number().min(0).max(15).default(0), heat: z.number().min(0).max(15).default(0) }).optional(),
    /** A wand, staff or ring: + to shaping checks and to the wellspring while equipped. */
    focus: z.strictObject({ casting: z.number().int().min(0).max(5).default(0), mana: z.number().int().min(0).max(20).default(0) }).optional(),
  }).optional(),
});
export type ItemDef = z.infer<typeof itemSchema>;

export const shopSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  location: z.string().regex(DEF_ID),
  /** Open only while this NPC is present at the location (their schedule decides). */
  keeper: z.string().regex(DEF_ID),
  /** Price multiplier over item value when selling to the player. */
  markup: z.number().min(0.5).max(5).default(1),
  /** Fraction of item value paid when buying from the player; 0 = buys nothing. */
  buys_at: z.number().min(0).max(1).default(0),
  buys_categories: z.array(z.string()).default([]),
  /** Coins the shop starts with and refills to each day (limits what it can buy). */
  funds: z.number().int().min(0).default(0),
  stock: z.array(z.strictObject({ item: z.string().regex(DEF_ID), quantity: z.number().int().min(0).max(999), restock_per_day: z.number().int().min(0).max(999) })).min(1),
});
export type ShopDef = z.infer<typeof shopSchema>;

const conditionEffects = z.strictObject({
  /** Added to every check (attack rolls included). */
  check_modifier: z.number().int().min(-10).max(10).default(0),
  attack_disadvantage: z.boolean().default(false),
  ac_modifier: z.number().int().min(-10).max(10).default(0),
  damage_modifier: z.number().int().min(-10).max(10).default(0),
  /** Lose the turn (combat). */
  skip_turn: z.boolean().default(false),
  /** Damage at the start of each combat round, or each hour out of combat for persistent conditions. */
  damage_per_turn: dice.optional(),
  damage_type: z.enum(DAMAGE_TYPES).optional(),
  need_rates: z.record(z.string().regex(DEF_ID), z.number().min(-100).max(100)).default({}),
  travel_multiplier: z.number().min(1).max(3).default(1),
});

export const conditionSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  /** `combat`: lasts rounds and ends with the fight; `persistent`: lasts world minutes. */
  scope: z.enum(['combat', 'persistent']),
  rounds: z.number().int().min(1).max(20).optional(),
  minutes: z.number().int().min(1).max(60 * 24 * 7).optional(),
  /** A save to shake it off at the end of each turn (combat) or hour (persistent). */
  save: z.strictObject({ attribute: z.enum(ATTRIBUTES), dc: z.number().int().min(1).max(30) }).optional(),
  /** Persistent conditions present exactly while any of these needs is critical (e.g. weakness from hunger). */
  from_needs: z.array(z.string().regex(DEF_ID)).default([]),
  effects: conditionEffects.default({ check_modifier: 0, attack_disadvantage: false, ac_modifier: 0, damage_modifier: 0, skip_turn: false, need_rates: {}, travel_multiplier: 1 }),
}).refine((c) => (c.scope === 'combat' ? c.rounds !== undefined : true), { message: 'combat conditions need rounds' });
export type ConditionDef = z.infer<typeof conditionSchema>;

export const enemySchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  description_key: z.string().regex(STRING_KEY),
  creature_type: z.enum(['beast', 'construct', 'humanoid', 'spirit', 'aberration']),
  level: z.number().int().min(1).max(30),
  hp: z.number().int().min(1).max(999),
  ac: z.number().int().min(1).max(30),
  initiative: z.number().int().min(-5).max(15),
  attacks: z.array(z.strictObject({
    id: z.string().regex(DEF_ID),
    name_key: z.string().regex(STRING_KEY),
    to_hit: z.number().int().min(-5).max(20),
    damage: dice,
    damage_type: z.enum(DAMAGE_TYPES),
    applies: z.strictObject({ condition: z.string().regex(DEF_ID), chance: z.number().min(0).max(1) }).optional(),
  })).min(1),
  resistances: z.partialRecord(z.enum(DAMAGE_TYPES), z.number().min(0).max(2)).default({}),
  /** `cowardly` flees below 30% health; `relentless` never does. */
  temperament: z.enum(['aggressive', 'cowardly', 'relentless']),
  experience: z.number().int().min(0),
  loot: z.array(z.strictObject({ item: z.string().regex(DEF_ID), chance: z.number().min(0).max(1), quantity: z.number().int().min(1).default(1) })).default([]),
});
export type EnemyDef = z.infer<typeof enemySchema>;

export const encounterSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  intro_key: z.string().regex(STRING_KEY),
  enemies: z.array(z.strictObject({ enemy: z.string().regex(DEF_ID), count: z.number().int().min(1).max(6) })).min(1),
  /** Lethal fights follow the death rules; non-lethal ones (training) end at 0 HP with no harm. */
  lethal: z.boolean(),
  /** Ambush on arriving here, within these hours, with this chance per arrival. */
  ambush: z.strictObject({ location: z.string().regex(DEF_ID), hours: z.array(z.strictObject({ from: z.number().int().min(0).max(23), to: z.number().int().min(1).max(24) })), chance: z.number().min(0).max(1) }).optional(),
  /** The creatures fought belong to this ecosystem population: ambushes grow rarer as it shrinks, and victories shrink it. */
  population: z.string().regex(DEF_ID).optional(),
  /** On defeat (non-permanent-death rules): where you wake and the story of how. */
  rescue: z.strictObject({ location: z.string().regex(DEF_ID), text_key: z.string().regex(STRING_KEY) }).optional(),
  victory_key: z.string().regex(STRING_KEY),
});
export type EncounterDef = z.infer<typeof encounterSchema>;

export const topicSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  name_key: z.string().regex(STRING_KEY),
  /** Location tags where someone interested in this topic likes to spend free time. */
  place_tags: z.array(z.string()).default([]),
});
export type TopicDef = z.infer<typeof topicSchema>;

export const RELATIONSHIP_VARIABLES = ['affection', 'trust', 'respect', 'familiarity', 'attraction'] as const;
export const TIE_TYPES = ['family', 'friend', 'colleague', 'mentor', 'rival', 'neighbour', 'partner', 'roommate'] as const;
const relValues = z.strictObject(Object.fromEntries(RELATIONSHIP_VARIABLES.map((v) => [v, z.number().min(-100).max(100)])) as Record<(typeof RELATIONSHIP_VARIABLES)[number], z.ZodNumber>).partial();

export const socialTieSchema = z.strictObject({
  id: z.string().regex(DEF_ID),
  a: z.string().regex(DEF_ID),
  b: z.string().regex(DEF_ID),
  type: z.enum(TIE_TYPES),
  /** Starting values, applied in both directions unless `b_to_a` differs. */
  values: relValues.default({}),
  b_to_a: relValues.optional(),
});
export type SocialTieDef = z.infer<typeof socialTieSchema>;

/**
 * Registry of definition types. Adding a type = adding a schema here plus a
 * reference extractor; the loader, validator and mod pipeline pick it up.
 */
export const CONTENT_TYPES = {
  calendar: calendarSchema,
  flag: flagSchema,
  strings: stringsSchema,
  world_preset: worldPresetSchema,
  region: regionSchema,
  location: locationSchema,
  rule: ruleSchema,
  rule_preset: rulePresetSchema,
  need: needSchema,
  activity: activitySchema,
  weather: weatherSchema,
  climate: climateSchema,
  temperature_band: temperatureBandSchema,
  schedule: scheduleSchema,
  npc: npcSchema,
  skill: skillSchema,
  species: speciesSchema,
  background: backgroundSchema,
  attribute_preset: attributePresetSchema,
  currency: currencySchema,
  item: itemSchema,
  shop: shopSchema,
  condition: conditionSchema,
  enemy: enemySchema,
  encounter: encounterSchema,
  topic: topicSchema,
  social_tie: socialTieSchema,
  dialogue: dialogueSchema,
  story_event: storyEventSchema,
  quest: questSchema,
  department: departmentSchema,
  course: courseSchema,
  club: clubSchema,
  research: researchSchema,
  job: jobSchema,
  residence: residenceSchema,
  recipe: recipeSchema,
  crop: cropSchema,
  harvest_table: harvestTableSchema,
  faction: factionSchema,
  population: populationSchema,
  qualification: qualificationSchema,
  hook: hookSchema,
  theme: themeSchema,
  discipline: disciplineSchema,
  spell: spellSchema,
} as const;

export type ContentType = keyof typeof CONTENT_TYPES;
export type ContentDefMap = {
  calendar: CalendarDef;
  flag: FlagDef;
  strings: StringsDef;
  world_preset: WorldPresetDef;
  region: RegionDef;
  location: LocationDef;
  rule: RuleDef;
  rule_preset: RulePresetDef;
  need: NeedDef;
  activity: ActivityDef;
  weather: WeatherDef;
  climate: ClimateDef;
  temperature_band: TemperatureBandDef;
  schedule: ScheduleDef;
  npc: NpcDef;
  skill: SkillDef;
  species: SpeciesDef;
  background: BackgroundDef;
  attribute_preset: AttributePresetDef;
  currency: CurrencyDef;
  item: ItemDef;
  shop: ShopDef;
  condition: ConditionDef;
  enemy: EnemyDef;
  encounter: EncounterDef;
  topic: TopicDef;
  social_tie: SocialTieDef;
  dialogue: DialogueDef;
  story_event: StoryEventDef;
  quest: QuestDef;
  department: DepartmentDef;
  course: CourseDef;
  club: ClubDef;
  research: ResearchDef;
  job: JobDef;
  residence: ResidenceDef;
  recipe: RecipeDef;
  crop: CropDef;
  harvest_table: HarvestTableDef;
  faction: FactionDef;
  population: PopulationDef;
  qualification: QualificationDef;
  hook: HookDef;
  theme: ThemeDef;
  discipline: DisciplineDef;
  spell: SpellDef;
};

/** References each definition makes to other definitions, checked after all packs load. */
export const REFERENCES: { [K in ContentType]: (def: ContentDefMap[K]) => { type: ContentType; id: string; field: string }[] } = {
  calendar: () => [],
  flag: () => [],
  strings: () => [],
  world_preset: (d) => [
    { type: 'calendar', id: d.calendar, field: 'calendar' },
    { type: 'location', id: d.start_location, field: 'start_location' },
  ],
  region: (d) => (d.climate ? [{ type: 'climate' as const, id: d.climate, field: 'climate' }] : []),
  location: (d) => [
    { type: 'region', id: d.region, field: 'region' },
    ...(d.parent ? [{ type: 'location' as const, id: d.parent, field: 'parent' }] : []),
    ...d.connections.map((c, i) => ({ type: 'location' as const, id: c.to, field: `connections.${i}.to` })),
  ],
  rule: () => [],
  rule_preset: (d) => Object.keys(d.values).map((id) => ({ type: 'rule' as const, id, field: `values.${id}` })),
  need: (d) => (d.enabled_by_rule ? [{ type: 'rule' as const, id: d.enabled_by_rule, field: 'enabled_by_rule' }] : []),
  activity: (d) => [
    ...Object.keys(d.need_rates).map((id) => ({ type: 'need' as const, id, field: `need_rates.${id}` })),
    ...(d.until_full ? [{ type: 'need' as const, id: d.until_full.need, field: 'until_full.need' }] : []),
    ...(d.refuse_if_above ? [{ type: 'need' as const, id: d.refuse_if_above.need, field: 'refuse_if_above.need' }] : []),
    ...(d.practice ? [{ type: 'skill' as const, id: d.practice.skill, field: 'practice.skill' }] : []),
    ...(d.check?.skill ? [{ type: 'skill' as const, id: d.check.skill, field: 'check.skill' }] : []),
    ...Object.keys(d.mishap?.need_deltas ?? {}).map((id) => ({ type: 'need' as const, id, field: `mishap.need_deltas.${id}` })),
    ...(d.starts_encounter ? [{ type: 'encounter' as const, id: d.starts_encounter, field: 'starts_encounter' }] : []),
  ],
  weather: (d) => Object.keys(d.exposure_rates).map((id) => ({ type: 'need' as const, id, field: `exposure_rates.${id}` })),
  climate: (d) => Object.entries(d.seasons).flatMap(([season, s]) => Object.keys(s.weather).map((id) => ({ type: 'weather' as const, id, field: `seasons.${season}.weather.${id}` }))),
  temperature_band: (d) => Object.keys(d.exposure_rates).map((id) => ({ type: 'need' as const, id, field: `exposure_rates.${id}` })),
  schedule: (d) => [
    ...d.blocks.flatMap((b, i) => [
      ...(b.location === 'home' ? [] : [{ type: 'location' as const, id: b.location, field: `blocks.${i}.location` }]),
      { type: 'activity' as const, id: b.activity, field: `blocks.${i}.activity` },
    ]),
    ...(d.default.location === 'home' ? [] : [{ type: 'location' as const, id: d.default.location, field: 'default.location' }]),
    { type: 'activity' as const, id: d.default.activity, field: 'default.activity' },
  ],
  skill: () => [],
  species: (d) => Object.keys(d.need_multipliers).map((id) => ({ type: 'need' as const, id, field: `need_multipliers.${id}` })),
  background: (d) => [
    ...d.skills.map((id, i) => ({ type: 'skill' as const, id, field: `skills.${i}` })),
    ...d.starting_items.map((s, i) => ({ type: 'item' as const, id: s.item, field: `starting_items.${i}` })),
  ],
  currency: () => [],
  item: (d) => [
    ...Object.keys(d.consumable?.need_deltas ?? {}).map((id) => ({ type: 'need' as const, id, field: `consumable.need_deltas.${id}` })),
    ...(d.consumable?.remove_conditions ?? []).map((id, i) => ({ type: 'condition' as const, id, field: `consumable.remove_conditions.${i}` })),
    ...(d.equipment?.weapon ? [{ type: 'skill' as const, id: d.equipment.weapon.skill, field: 'equipment.weapon.skill' }] : []),
    ...(d.teaches_spell ? [{ type: 'spell' as const, id: d.teaches_spell, field: 'teaches_spell' }] : []),
  ],
  shop: (d) => [
    { type: 'location' as const, id: d.location, field: 'location' },
    { type: 'npc' as const, id: d.keeper, field: 'keeper' },
    ...d.stock.map((s, i) => ({ type: 'item' as const, id: s.item, field: `stock.${i}.item` })),
  ],
  condition: (d) => [
    ...Object.keys(d.effects.need_rates).map((id) => ({ type: 'need' as const, id, field: `effects.need_rates.${id}` })),
    ...d.from_needs.map((id, i) => ({ type: 'need' as const, id, field: `from_needs.${i}` })),
  ],
  enemy: (d) => [
    ...d.attacks.flatMap((a, i) => (a.applies ? [{ type: 'condition' as const, id: a.applies.condition, field: `attacks.${i}.applies.condition` }] : [])),
    ...d.loot.map((l, i) => ({ type: 'item' as const, id: l.item, field: `loot.${i}.item` })),
  ],
  encounter: (d) => [
    ...d.enemies.map((e, i) => ({ type: 'enemy' as const, id: e.enemy, field: `enemies.${i}.enemy` })),
    ...(d.ambush ? [{ type: 'location' as const, id: d.ambush.location, field: 'ambush.location' }] : []),
    ...(d.rescue ? [{ type: 'location' as const, id: d.rescue.location, field: 'rescue.location' }] : []),
  ],
  attribute_preset: () => [],
  npc: (d) => [
    { type: 'location' as const, id: d.home, field: 'home' },
    { type: 'schedule' as const, id: d.schedule, field: 'schedule' },
    ...d.interests.map((id, i) => ({ type: 'topic' as const, id, field: `interests.${i}` })),
    ...d.dislikes.map((id, i) => ({ type: 'topic' as const, id, field: `dislikes.${i}` })),
  ],
  topic: () => [],
  social_tie: (d) => [{ type: 'npc' as const, id: d.a, field: 'a' }, { type: 'npc' as const, id: d.b, field: 'b' }],
  dialogue: (d) => dialogueRefs(d) as { type: ContentType; id: string; field: string }[],
  story_event: (d) => storyEventRefs(d) as { type: ContentType; id: string; field: string }[],
  quest: (d) => questRefs(d) as { type: ContentType; id: string; field: string }[],
  department: (d) => LIFE_REFERENCES.department(d) as { type: ContentType; id: string; field: string }[],
  course: (d) => LIFE_REFERENCES.course(d) as { type: ContentType; id: string; field: string }[],
  club: (d) => LIFE_REFERENCES.club(d) as { type: ContentType; id: string; field: string }[],
  research: (d) => LIFE_REFERENCES.research(d) as { type: ContentType; id: string; field: string }[],
  job: (d) => LIFE_REFERENCES.job(d) as { type: ContentType; id: string; field: string }[],
  residence: (d) => LIFE_REFERENCES.residence(d) as { type: ContentType; id: string; field: string }[],
  recipe: (d) => LIFE_REFERENCES.recipe(d) as { type: ContentType; id: string; field: string }[],
  crop: (d) => LIFE_REFERENCES.crop(d) as { type: ContentType; id: string; field: string }[],
  harvest_table: (d) => LIFE_REFERENCES.harvest_table(d) as { type: ContentType; id: string; field: string }[],
  faction: (d) => LIFE_REFERENCES.faction(d) as { type: ContentType; id: string; field: string }[],
  population: (d) => LIFE_REFERENCES.population(d) as { type: ContentType; id: string; field: string }[],
  qualification: (d) => LIFE_REFERENCES.qualification(d) as { type: ContentType; id: string; field: string }[],
  hook: (d) => MOD_REFERENCES.hook(d) as { type: ContentType; id: string; field: string }[],
  theme: () => [],
  discipline: (d) => MAGIC_REFERENCES.discipline(d) as { type: ContentType; id: string; field: string }[],
  spell: (d) => MAGIC_REFERENCES.spell(d) as { type: ContentType; id: string; field: string }[],

};

/** A content file: one type, many definitions. */
export const contentFileSchema = z.strictObject({
  type: z.string(),
  definitions: z.array(z.unknown()).min(1),
});
