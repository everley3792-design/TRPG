/**
 * Narrative content (Phase 4): conditions, effects, dialogues, story events and
 * quests. Conditions and effects are plain JSON so packs can author branching
 * stories without code; every id they mention is checked after loading
 * (`storyRefs`), and dialogue graphs are checked for dangling and unreachable
 * nodes when the definition is parsed.
 */
import { z } from 'zod';
import { ATTRIBUTES } from '../core/d20';

const ID = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)*$/;
const KEY = /^[a-z][a-z0-9_]*(\.[a-z0-9_]+)+$/;
const NODE = /^[a-z][a-z0-9_]*$/;
const id = () => z.string().regex(ID);
const key = () => z.string().regex(KEY);
const flagId = () => z.string().regex(/^[A-Z][A-Z0-9_]{2,95}$/);

export const QUEST_STATUSES = ['inactive', 'active', 'completed', 'failed'] as const;
export const RELATIONSHIP_STAGES = ['stranger', 'first_meeting', 'acquaintance', 'friend', 'close_friend', 'dislike', 'enmity'] as const;
const relVar = z.enum(['affection', 'trust', 'respect', 'familiarity', 'attraction']);
export const CONTENT_LEVELS = ['none', 'affectionate', 'romantic', 'mature'] as const;
export const ROMANCE_STATES = ['none', 'noticed', 'courting', 'dating', 'partners', 'declined', 'ended'] as const;
export const ROMANCE_STEPS = ['courting', 'dating', 'partners'] as const;
const deltas = z.partialRecord(relVar, z.number().min(-100).max(100));

// ── Conditions ──────────────────────────────────────────────────────────────
export type Condition =
  | { all: Condition[] } | { any: Condition[] } | { not: Condition }
  | { flag: string; eq?: boolean | number | string; gte?: number; lte?: number }
  | { quest: string; status?: (typeof QUEST_STATUSES)[number][]; stage?: string }
  | { regard: { npc: string; variable?: z.infer<typeof relVar>; gte?: number; lte?: number; stage?: (typeof RELATIONSHIP_STAGES)[number][] } }
  | { knows: string } | { item: string; count?: number } | { money: number }
  | { hours: [number, number] } | { weekday: string[] } | { day: { gte?: number; lte?: number } }
  | { at: string } | { in_region: string } | { present: string } | { visited: string }
  | { skill: string; level: number } | { attribute: (typeof ATTRIBUTES)[number]; score: number }
  | { need: string; lte?: number; gte?: number } | { seen: string; count?: number; within_days?: number }
  | { reputation: { faction: string; gte?: number; lte?: number } } | { course: { id: string; status: ('enrolled' | 'passed' | 'failed')[] } }
  | { job: string } | { club: string } | { research: string } | { population: { id: string; gte?: number; lte?: number } }
  | { party: { npc?: string; gte?: number } } | { romance: { npc: string; state: (typeof ROMANCE_STATES)[number][] } }
  | { romance_ready: { npc: string; step: (typeof ROMANCE_STEPS)[number] } } | { content: (typeof CONTENT_LEVELS)[number] } | { private: true }
  | { stress: { gte?: number; lte?: number } } | { money_lte: number };

export const conditionSchema: z.ZodType<Condition> = z.lazy(() => z.union([
  z.strictObject({ all: z.array(conditionSchema).min(1) }),
  z.strictObject({ any: z.array(conditionSchema).min(1) }),
  z.strictObject({ not: conditionSchema }),
  z.strictObject({ flag: flagId(), eq: z.union([z.boolean(), z.number(), z.string()]).optional(), gte: z.number().optional(), lte: z.number().optional() }),
  z.strictObject({ quest: id(), status: z.array(z.enum(QUEST_STATUSES)).min(1).optional(), stage: z.string().regex(NODE).optional() }),
  z.strictObject({ regard: z.strictObject({ npc: id(), variable: relVar.optional(), gte: z.number().optional(), lte: z.number().optional(), stage: z.array(z.enum(RELATIONSHIP_STAGES)).min(1).optional() }) }),
  z.strictObject({ knows: z.string().min(1).max(200) }),
  z.strictObject({ item: id(), count: z.number().int().min(1).optional() }),
  z.strictObject({ money: z.number().int().min(0) }),
  /** [from, to) in hours; wraps past midnight when from > to. */
  z.strictObject({ hours: z.tuple([z.number().int().min(0).max(24), z.number().int().min(0).max(24)]) }),
  z.strictObject({ weekday: z.array(id()).min(1) }),
  /** Days since the world began (0 = the first day). */
  z.strictObject({ day: z.strictObject({ gte: z.number().int().min(0).optional(), lte: z.number().int().min(0).optional() }) }),
  z.strictObject({ at: id() }),
  z.strictObject({ in_region: id() }),
  /** The NPC is where the player is, and awake. */
  z.strictObject({ present: id() }),
  /** The player has been to this location at least once. */
  z.strictObject({ visited: id() }),
  z.strictObject({ skill: id(), level: z.number().int().min(0).max(5) }),
  z.strictObject({ attribute: z.enum(ATTRIBUTES), score: z.number().int().min(1).max(30) }),
  z.strictObject({ need: id(), lte: z.number().optional(), gte: z.number().optional() }),
  /** Story history: `dialogue.x` (finished), `dialogue.x:node` (reached), `dialogue.x:node:choice` (chosen), `story_event.y` (happened). */
  /** With `within_days`: it happened (most recently) within that many days. */
  z.strictObject({ seen: z.string().min(3).max(200), count: z.number().int().min(1).optional(), within_days: z.number().min(0).max(3650).optional() }),
  z.strictObject({ reputation: z.strictObject({ faction: id(), gte: z.number().optional(), lte: z.number().optional() }) }),
  z.strictObject({ course: z.strictObject({ id: id(), status: z.array(z.enum(['enrolled', 'passed', 'failed'])).min(1) }) }),
  /** The player holds this job. */
  z.strictObject({ job: id() }),
  z.strictObject({ club: id() }),
  /** The player has completed this research. */
  z.strictObject({ research: id() }),
  /** An ecosystem population's share of its capacity (0–1). */
  z.strictObject({ population: z.strictObject({ id: id(), gte: z.number().min(0).max(1).optional(), lte: z.number().min(0).max(1).optional() }) }),
  /** A companion is with the player (`npc`), or at least `gte` are. */
  z.strictObject({ party: z.strictObject({ npc: id().optional(), gte: z.number().int().min(0).optional() }) }),
  /** Where things stand romantically between the player and `npc`. */
  z.strictObject({ romance: z.strictObject({ npc: id(), state: z.array(z.enum(ROMANCE_STATES)).min(1) }) }),
  /** `npc` would say yes to taking this step now (her regard, her pace, her boundaries). */
  z.strictObject({ romance_ready: z.strictObject({ npc: id(), step: z.enum(ROMANCE_STEPS) }) }),
  /** The world's romance content setting is at least this level. */
  z.strictObject({ content: z.enum(CONTENT_LEVELS) }),
  /** No one but the player and the conversation's NPC is present. */
  z.strictObject({ private: z.literal(true) }),
  /** The player's stress (wellbeing): 0–100. */
  z.strictObject({ stress: z.strictObject({ gte: z.number().optional(), lte: z.number().optional() }) }),
  /** The player has at most this much copper (hard up). */
  z.strictObject({ money_lte: z.number().int().min(0) }),
]));

// ── Effects ────────────────────────────────────────────────────────────────
export const effectSchema = z.union([
  z.strictObject({ set_flag: z.strictObject({ flag: flagId(), value: z.union([z.boolean(), z.number(), z.string()]) }) }),
  z.strictObject({ add_flag: z.strictObject({ flag: flagId(), delta: z.number().int() }) }),
  /** How `npc` regards the player. */
  z.strictObject({ regard: z.strictObject({ npc: id(), deltas }) }),
  /** How one NPC regards another (`both`: and back). */
  z.strictObject({ npc_regard: z.strictObject({ from: id(), to: id(), deltas, both: z.boolean().default(false) }) }),
  z.strictObject({ tie: z.strictObject({ a: id(), b: id(), type: z.enum(['family', 'friend', 'colleague', 'mentor', 'rival', 'neighbour', 'partner', 'roommate']), remove: z.boolean().default(false) }) }),
  /** The player and the NPC learn each other's names (an introduction inside a scene). */
  z.strictObject({ meet: id() }),
  z.strictObject({ give: z.strictObject({ item: id(), quantity: z.number().int().min(1).default(1) }) }),
  z.strictObject({ take: z.strictObject({ item: id(), quantity: z.number().int().min(1).default(1) }) }),
  /** Copper, positive or negative (never below zero: validated by the choice's conditions). */
  z.strictObject({ money: z.number().int() }),
  z.strictObject({ learn: z.string().min(1).max(200) }),
  z.strictObject({ npc_remembers: z.strictObject({ npc: id(), type: z.string().regex(/^[a-z][a-z0-9_.]*$/), importance: z.number().int().min(0).max(10), valence: z.number().int().min(-5).max(5), text_key: key(), lasting: z.boolean().default(false) }) }),
  z.strictObject({ start_quest: id() }),
  z.strictObject({ quest_stage: z.strictObject({ quest: id(), stage: z.string().regex(NODE) }) }),
  z.strictObject({ complete_quest: id() }),
  z.strictObject({ fail_quest: id() }),
  /** Minutes pass (the scene takes time). */
  z.strictObject({ advance: z.number().int().min(1).max(720) }),
  z.strictObject({ need: z.strictObject({ need: id(), delta: z.number().min(-100).max(100) }) }),
  z.strictObject({ practice: z.strictObject({ skill: id(), xp: z.number().min(0).max(500) }) }),
  z.strictObject({ experience: z.number().int().min(1).max(10000) }),
  /** Ends the conversation and starts a fight. */
  z.strictObject({ combat: id() }),
  /** A line in the player's chronicle — the record of what they did and what came of it. */
  z.strictObject({ chronicle: z.strictObject({ text_key: key(), importance: z.number().int().min(1).max(5).default(3) }) }),
  z.strictObject({ reputation: z.strictObject({ faction: id(), delta: z.number().min(-100).max(100) }) }),
  /** The player learns of a hidden place (it appears on the map and can be travelled to). */
  z.strictObject({ discover: id() }),
  /** Changes an ecosystem population by a share of its capacity (−1…1). */
  z.strictObject({ population: z.strictObject({ id: id(), delta: z.number().min(-1).max(1) }) }),
  /** A companion joins or leaves the player's party. */
  z.strictObject({ party: z.strictObject({ npc: id(), join: z.boolean() }) }),
  /** Takes a romantic step with `npc` (she has agreed in the scene; `romance_ready` should guard the choice). */
  z.strictObject({ romance: z.strictObject({ npc: id(), step: z.enum([...ROMANCE_STEPS, 'end']) }) }),
  /** The player's stress, up or down (wellbeing). */
  z.strictObject({ stress: z.number().min(-100).max(100) }),
]);
export type Effect = z.infer<typeof effectSchema>;
const effects = () => z.array(effectSchema).default([]);

// ── Dialogue ───────────────────────────────────────────────────────────────
const checkSchema = z.strictObject({
  attribute: z.enum(ATTRIBUTES), skill: id().optional(), dc: z.number().int().min(1).max(30), label_key: key(),
  success: z.string().regex(NODE), failure: z.string().regex(NODE),
  /** Optional finer outcomes; partial success falls back to `failure`, a critical failure to `failure`. */
  partial: z.string().regex(NODE).optional(), critical_failure: z.string().regex(NODE).optional(),
});
const choiceSchema = z.strictObject({
  id: z.string().regex(NODE), text_key: key(),
  conditions: conditionSchema.optional(),
  /** Show the choice greyed out when its conditions fail (so the player knows it exists). */
  show_locked: z.boolean().default(false),
  /** Offered only until chosen once. */
  once: z.boolean().default(false),
  effects: effects(),
  next: z.string().regex(NODE).optional(),
  check: checkSchema.optional(),
  /** Recorded in the chronicle when chosen (consequence tracking). */
  chronicle_key: key().optional(),
  /** Where it leads depends on the world: the first branch whose condition holds, else `next`. */
  branches: z.array(z.strictObject({ if: conditionSchema, next: z.string().regex(NODE) })).optional(),
}).refine((c) => !!c.next !== !!c.check, { message: 'a choice needs exactly one of `next` (a node or "end") or `check`' });

const nodeSchema = z.strictObject({
  /** `npc` (the dialogue's NPC), `player`, `narrator`, or an NPC id. */
  speaker: z.union([z.enum(['npc', 'player', 'narrator']), id()]).optional(),
  text_key: key(),
  effects: effects(),
  next: z.string().regex(NODE).optional(),
  choices: z.array(choiceSchema).min(1).optional(),
  end: z.literal(true).optional(),
}).refine((n) => [n.next, n.choices, n.end].filter((x) => x !== undefined).length === 1, { message: 'a node needs exactly one of `next`, `choices` or `end`' });

export const dialogueSchema = z.strictObject({
  id: id(),
  /** The person this conversation is with (speaker `npc`; must be present when started from their screen). */
  npc: id().optional(),
  /** How the player can start it from the person's screen; omit for scenes started only by events or effects. */
  offer: z.strictObject({ label_key: key(), conditions: conditionSchema.optional(), priority: z.number().int().default(0), once: z.boolean().default(false) }).optional(),
  start: z.string().regex(NODE),
  nodes: z.record(z.string().regex(NODE), nodeSchema),
}).superRefine((d, ctx) => {
  const targets = (n: z.infer<typeof nodeSchema>): string[] => [
    ...(n.next ? [n.next] : []),
    ...(n.choices ?? []).flatMap((c) => [...(c.next ? [c.next] : []), ...(c.branches ?? []).map((b) => b.next), ...(c.check ? [c.check.success, c.check.failure, ...(c.check.partial ? [c.check.partial] : []), ...(c.check.critical_failure ? [c.check.critical_failure] : [])] : [])]),
  ];
  if (!d.nodes[d.start]) ctx.addIssue({ code: 'custom', message: `start node "${d.start}" does not exist`, path: ['start'] });
  for (const [nid, n] of Object.entries(d.nodes)) {
    for (const t of targets(n)) if (t !== 'end' && !d.nodes[t]) ctx.addIssue({ code: 'custom', message: `node "${nid}" leads to missing node "${t}"`, path: ['nodes', nid] });
    const ids = (n.choices ?? []).map((c) => c.id);
    if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: `node "${nid}" has duplicate choice ids`, path: ['nodes', nid] });
    if (n.next === 'end') ctx.addIssue({ code: 'custom', message: `node "${nid}": use "end": true instead of next "end"`, path: ['nodes', nid] });
  }
  const reach = new Set<string>();
  const stack = [d.start];
  while (stack.length) { const x = stack.pop()!; if (reach.has(x) || !d.nodes[x]) continue; reach.add(x); stack.push(...targets(d.nodes[x]!).filter((t) => t !== 'end')); }
  for (const nid of Object.keys(d.nodes)) if (!reach.has(nid)) ctx.addIssue({ code: 'custom', message: `node "${nid}" can never be reached`, path: ['nodes', nid] });
  if (d.offer && !d.npc) ctx.addIssue({ code: 'custom', message: 'a dialogue offered from a person needs `npc`', path: ['offer'] });
});
export type DialogueDef = z.infer<typeof dialogueSchema>;
export type DialogueNode = DialogueDef['nodes'][string];
export type DialogueChoice = NonNullable<DialogueNode['choices']>[number];

// ── Story events ───────────────────────────────────────────────────────────
export const storyEventSchema = z.strictObject({
  id: id(),
  /** `start`: when a new world begins · `arrive`: the player finishes a journey (at `location` if set) · `hour`: each hour (at `location` if set) · `victory`: the player wins `encounter`. */
  trigger: z.enum(['start', 'arrive', 'hour', 'victory']),
  location: id().optional(),
  encounter: id().optional(),
  conditions: conditionSchema.optional(),
  chance: z.number().min(0).max(1).default(1),
  priority: z.number().int().default(0),
  once: z.boolean().default(true),
  cooldown_days: z.number().int().min(0).optional(),
  /** May interrupt sleep. */
  wakes: z.boolean().default(false),
  /** `random`: one of the world's chance happenings — drawn by weight among those that fit, at most one every few hours (rule.story.event_rate). Only for `hour`. */
  pool: z.enum(['random']).optional(),
  weight: z.number().min(0.01).max(100).default(1),
  dialogue: id().optional(),
  effects: effects(),
  /** For events without a scene: the line shown (and kept in the chronicle). */
  text_key: key().optional(),
}).refine((e) => e.dialogue || e.text_key, { message: 'a story event needs a `dialogue` or a `text_key`' })
  .refine((e) => (e.trigger === 'victory') === !!e.encounter, { message: '`encounter` goes with (and only with) a `victory` trigger' })
  .refine((e) => !e.pool || e.trigger === 'hour', { message: 'random events use the `hour` trigger' });
export type StoryEventDef = z.infer<typeof storyEventSchema>;

// ── Quests ─────────────────────────────────────────────────────────────────
export const questSchema = z.strictObject({
  id: id(),
  name_key: key(),
  summary_key: key(),
  giver: id().optional(),
  category: z.enum(['main', 'side', 'personal']).default('side'),
  stages: z.array(z.strictObject({
    id: z.string().regex(NODE),
    journal_key: key(),
    objectives: z.array(z.strictObject({ id: z.string().regex(NODE), text_key: key(), condition: conditionSchema, optional: z.boolean().default(false) })).default([]),
    /** Applied when every required objective holds; then the quest moves to `next` (default: the following stage; `complete` ends it). */
    on_complete: effects(),
    next: z.string().regex(NODE).optional(),
  })).min(1),
  on_complete: effects(),
  on_fail: effects(),
  /** The quest fails if this ever holds while it is active. */
  fail_if: conditionSchema.optional(),
  /** Days from starting before it fails. */
  deadline_days: z.number().int().min(1).optional(),
  completion_key: key(),
  failure_key: key().optional(),
}).superRefine((q, ctx) => {
  const ids = q.stages.map((s) => s.id);
  if (new Set(ids).size !== ids.length) ctx.addIssue({ code: 'custom', message: 'duplicate stage ids', path: ['stages'] });
  for (const s of q.stages) if (s.next && s.next !== 'complete' && !ids.includes(s.next)) ctx.addIssue({ code: 'custom', message: `stage "${s.id}" leads to missing stage "${s.next}"`, path: ['stages'] });
});
export type QuestDef = z.infer<typeof questSchema>;

// ── Walking ────────────────────────────────────────────────────────────────
/** Every leaf condition in a tree. */
export function leaves(c: Condition | undefined): Condition[] {
  if (!c) return [];
  if ('all' in c) return c.all.flatMap(leaves);
  if ('any' in c) return c.any.flatMap(leaves);
  if ('not' in c) return leaves(c.not);
  return [c];
}

/** Every condition and effect list a definition holds, for whole-registry checks. */
export function storyParts(d: DialogueDef | StoryEventDef | QuestDef): { conditions: Condition[]; effects: Effect[] } {
  const conditions: Condition[] = [];
  const effects: Effect[] = [];
  if ('nodes' in d) {
    if (d.offer?.conditions) conditions.push(d.offer.conditions);
    for (const n of Object.values(d.nodes)) { effects.push(...n.effects); for (const c of n.choices ?? []) { if (c.conditions) conditions.push(c.conditions); conditions.push(...(c.branches ?? []).map((b) => b.if)); effects.push(...c.effects); } }
  } else if ('trigger' in d) {
    if (d.conditions) conditions.push(d.conditions);
    effects.push(...d.effects);
  } else {
    for (const s of d.stages) { conditions.push(...s.objectives.map((o) => o.condition)); effects.push(...s.on_complete); }
    if (d.fail_if) conditions.push(d.fail_if);
    effects.push(...d.on_complete, ...d.on_fail);
  }
  return { conditions: conditions.flatMap(leaves), effects };
}

// ── References ─────────────────────────────────────────────────────────────
type Ref = { type: 'encounter' | 'flag' | 'quest' | 'npc' | 'item' | 'location' | 'region' | 'skill' | 'need' | 'encounter' | 'dialogue' | 'faction' | 'course' | 'job' | 'club' | 'research' | 'population'; id: string; field: string };

export function conditionRefs(c: Condition | undefined, field: string): Ref[] {
  if (!c) return [];
  if ('all' in c) return c.all.flatMap((x, i) => conditionRefs(x, `${field}.all.${i}`));
  if ('any' in c) return c.any.flatMap((x, i) => conditionRefs(x, `${field}.any.${i}`));
  if ('not' in c) return conditionRefs(c.not, `${field}.not`);
  if ('flag' in c) return [{ type: 'flag', id: c.flag, field }];
  if ('quest' in c) return [{ type: 'quest', id: c.quest, field }];
  if ('regard' in c) return [{ type: 'npc', id: c.regard.npc, field }];
  if ('item' in c) return [{ type: 'item', id: c.item, field }];
  if ('at' in c) return [{ type: 'location', id: c.at, field }];
  if ('visited' in c) return [{ type: 'location', id: c.visited, field }];
  if ('in_region' in c) return [{ type: 'region', id: c.in_region, field }];
  if ('present' in c) return [{ type: 'npc', id: c.present, field }];
  if ('skill' in c) return [{ type: 'skill', id: c.skill, field }];
  if ('need' in c) return [{ type: 'need', id: c.need, field }];
  if ('reputation' in c) return [{ type: 'faction', id: c.reputation.faction, field }];
  if ('course' in c) return [{ type: 'course', id: c.course.id, field }];
  if ('job' in c) return [{ type: 'job', id: c.job, field }];
  if ('club' in c) return [{ type: 'club', id: c.club, field }];
  if ('research' in c) return [{ type: 'research', id: c.research, field }];
  if ('population' in c) return [{ type: 'population', id: c.population.id, field }];
  if ('party' in c) return c.party.npc ? [{ type: 'npc', id: c.party.npc, field }] : [];
  if ('romance' in c) return [{ type: 'npc', id: c.romance.npc, field }];
  if ('romance_ready' in c) return [{ type: 'npc', id: c.romance_ready.npc, field }];
  return [];
}

export function effectRefs(list: Effect[], field: string): Ref[] {
  return list.flatMap((e, i): Ref[] => {
    const f = `${field}.${i}`;
    if ('set_flag' in e) return [{ type: 'flag', id: e.set_flag.flag, field: f }];
    if ('add_flag' in e) return [{ type: 'flag', id: e.add_flag.flag, field: f }];
    if ('regard' in e) return [{ type: 'npc', id: e.regard.npc, field: f }];
    if ('npc_regard' in e) return [{ type: 'npc', id: e.npc_regard.from, field: f }, { type: 'npc', id: e.npc_regard.to, field: f }];
    if ('tie' in e) return [{ type: 'npc', id: e.tie.a, field: f }, { type: 'npc', id: e.tie.b, field: f }];
    if ('meet' in e) return [{ type: 'npc', id: e.meet, field: f }];
    if ('give' in e) return [{ type: 'item', id: e.give.item, field: f }];
    if ('take' in e) return [{ type: 'item', id: e.take.item, field: f }];
    if ('npc_remembers' in e) return [{ type: 'npc', id: e.npc_remembers.npc, field: f }];
    if ('start_quest' in e) return [{ type: 'quest', id: e.start_quest, field: f }];
    if ('quest_stage' in e) return [{ type: 'quest', id: e.quest_stage.quest, field: f }];
    if ('complete_quest' in e) return [{ type: 'quest', id: e.complete_quest, field: f }];
    if ('fail_quest' in e) return [{ type: 'quest', id: e.fail_quest, field: f }];
    if ('need' in e) return [{ type: 'need', id: e.need.need, field: f }];
    if ('practice' in e) return [{ type: 'skill', id: e.practice.skill, field: f }];
    if ('combat' in e) return [{ type: 'encounter', id: e.combat, field: f }];
    if ('reputation' in e) return [{ type: 'faction', id: e.reputation.faction, field: f }];
    if ('discover' in e) return [{ type: 'location', id: e.discover, field: f }];
    if ('population' in e) return [{ type: 'population', id: e.population.id, field: f }];
    if ('party' in e) return [{ type: 'npc', id: e.party.npc, field: f }];
    if ('romance' in e) return [{ type: 'npc', id: e.romance.npc, field: f }];
    return [];
  });
}

export function dialogueRefs(d: DialogueDef): Ref[] {
  return [
    ...(d.npc ? [{ type: 'npc' as const, id: d.npc, field: 'npc' }] : []),
    ...conditionRefs(d.offer?.conditions, 'offer.conditions'),
    ...Object.entries(d.nodes).flatMap(([nid, n]) => [
      ...(n.speaker && !['npc', 'player', 'narrator'].includes(n.speaker) ? [{ type: 'npc' as const, id: n.speaker, field: `nodes.${nid}.speaker` }] : []),
      ...effectRefs(n.effects, `nodes.${nid}.effects`),
      ...(n.choices ?? []).flatMap((c) => [
        ...conditionRefs(c.conditions, `nodes.${nid}.${c.id}.conditions`),
        ...(c.branches ?? []).flatMap((b, i) => conditionRefs(b.if, `nodes.${nid}.${c.id}.branches.${i}`)),
        ...effectRefs(c.effects, `nodes.${nid}.${c.id}.effects`),
        ...(c.check?.skill ? [{ type: 'skill' as const, id: c.check.skill, field: `nodes.${nid}.${c.id}.check` }] : []),
      ]),
    ]),
  ];
}

export function storyEventRefs(e: StoryEventDef): Ref[] {
  return [
    ...(e.location ? [{ type: 'location' as const, id: e.location, field: 'location' }] : []),
    ...(e.dialogue ? [{ type: 'dialogue' as const, id: e.dialogue, field: 'dialogue' }] : []),
    ...(e.encounter ? [{ type: 'encounter' as const, id: e.encounter, field: 'encounter' }] : []),
    ...conditionRefs(e.conditions, 'conditions'),
    ...effectRefs(e.effects, 'effects'),
  ];
}

export function questRefs(q: QuestDef): Ref[] {
  return [
    ...(q.giver ? [{ type: 'npc' as const, id: q.giver, field: 'giver' }] : []),
    ...q.stages.flatMap((s) => [...s.objectives.flatMap((o) => conditionRefs(o.condition, `stages.${s.id}.${o.id}`)), ...effectRefs(s.on_complete, `stages.${s.id}.on_complete`)]),
    ...effectRefs(q.on_complete, 'on_complete'), ...effectRefs(q.on_fail, 'on_fail'), ...conditionRefs(q.fail_if, 'fail_if'),
  ];
}
