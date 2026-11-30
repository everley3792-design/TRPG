/**
 * Content types that extend the game's systems and look (Phase 9).
 *
 * `hook` — the system-extension API. There are no executable mod scripts:
 * a hook names one whitelisted domain event, optional payload fields to match,
 * story conditions, and story effects. It is checked when content loads like
 * any other definition and can only do what effects can do (ADR-0015).
 *
 * `theme` — an interface colour scheme over the nine palette tokens; layout,
 * type and spacing stay the game's, so a theme cannot break a screen.
 */
import { z } from 'zod';
import { conditionSchema, conditionRefs, effectRefs, effectSchema } from './story-schema';

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;

/**
 * Events a hook may listen to, with the payload fields it may match on.
 * Kept small on purpose: each one is a documented, stable contract.
 */
export const HOOK_EVENTS = {
  'combat.ended': ['encounter', 'result'],
  'world.location_first_visit': ['entity', 'location'],
  'world.travel_completed': ['entity', 'to'],
  'world.location_discovered': ['entity', 'location'],
  'inventory.item_acquired': ['entity', 'item'],
  'relationships.stage_changed': ['from', 'to', 'stage'],
  'romance.changed': ['npc', 'to'],
  'quests.started': ['quest'],
  'quests.completed': ['quest'],
  'quests.failed': ['quest'],
  'academy.attended': ['course', 'counted'],
  'academy.exam_taken': ['course', 'passed', 'grade'],
  'magic.cast': ['spell', 'outcome', 'context'],
  'magic.learned': ['spell'],
  'academy.qualified': ['qualification'],
  'work.shift_worked': ['job'],
  'crafting.made': ['recipe'],
  'gathering.found': ['table'],
  'farming.harvested': ['crop'],
  'factions.reputation_changed': ['faction'],
  'party.joined': ['npc'],
  'housing.bought': ['residence'],
  'character.level_up': ['entity', 'level'],
  'time.day_started': [],
  'time.season_started': ['season'],
} as const satisfies Record<string, readonly string[]>;
export type HookEvent = keyof typeof HOOK_EVENTS;

export const hookSchema = z.strictObject({
  id: z.string().regex(ID),
  on: z.enum(Object.keys(HOOK_EVENTS) as [HookEvent, ...HookEvent[]]),
  /** Payload fields that must equal these values (only the event's documented fields). */
  match: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  conditions: conditionSchema.optional(),
  effects: z.array(effectSchema).min(1),
  once: z.boolean().default(false),
  cooldown_days: z.number().int().min(1).max(3650).optional(),
  chance: z.number().min(0).max(1).default(1),
}).refine((h) => Object.keys(h.match).every((k) => (HOOK_EVENTS[h.on] as readonly string[]).includes(k)), {
  message: '`match` may only name the event\'s documented payload fields',
}).refine((h) => !h.effects.some((e) => 'combat' in e), { message: 'a hook cannot start a fight (use a story event)' });
export type HookDef = z.infer<typeof hookSchema>;

const color = () => z.string().regex(/^#[0-9a-fA-F]{6}$/);
export const THEME_TOKENS = ['ink', 'ink_raised', 'plum', 'slate', 'brass', 'parchment', 'forest', 'arcane', 'crimson'] as const;
export const themeSchema = z.strictObject({
  id: z.string().regex(ID),
  name_key: z.string().regex(KEY),
  /** Light or dark, for the system UI (status bar, form controls). */
  scheme: z.enum(['dark', 'light']),
  /** ink = page, ink_raised/plum = surfaces, slate = lines, parchment = text, brass = emphasis, forest/arcane/crimson = good/magic/danger. */
  colors: z.strictObject(Object.fromEntries(THEME_TOKENS.map((t) => [t, color()])) as Record<(typeof THEME_TOKENS)[number], ReturnType<typeof color>>),
  order: z.number().int().default(0),
});
export type ThemeDef = z.infer<typeof themeSchema>;

type Ref = { type: string; id: string; field: string };
export const MOD_REFERENCES = {
  hook: (h: HookDef): Ref[] => [...conditionRefs(h.conditions, 'conditions'), ...effectRefs(h.effects, 'effects')],
  theme: (): Ref[] => [],
};
