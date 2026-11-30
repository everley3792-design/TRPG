/**
 * Story module — the narrative layer (GDD Parts 9, 13, 14): dialogue,
 * story events, quests and the chronicle. Sole owner of `story_meta`,
 * `story_conversation`, `story_seen`, `quests`, `quest_objectives`, `chronicle`.
 *
 * One module, because the three are one machine: a dialogue choice advances a
 * quest whose new stage makes an event eligible whose scene is a dialogue —
 * all inside one action, sharing one condition evaluator (conditions.ts) and
 * one effect executor. Everything else a story touches (flags it owns, regard,
 * items, money, memories, time, fights) goes through the owning modules.
 *
 * Conversations. At most one at a time; while it lasts only `story.*` player
 * actions are allowed (a gate), and activities and journeys stop at the
 * moment a scene begins. Nodes are spoken lines with effects; choices may need
 * conditions, may be shown locked, may be offered once, may roll a D20 check
 * (shown in full) whose outcome picks the next node, and may be recorded in
 * the chronicle. Leaving: at an end node always; elsewhere only from a
 * conversation the player started.
 *
 * Story events. `start` (a new world), `arrive` (a journey ends), `hour`.
 * The first eligible event by priority whose chance roll succeeds (stream
 * `story`) fires: a scene, or effects and a chronicle line. Events never
 * interrupt a fight or another scene, nor wake a sleeper unless `wakes`.
 *
 * Quests. Stages with objectives that are conditions; when every required
 * objective holds the stage's effects apply and the quest moves on (branching
 * by `next`, or by `quest_stage` effects from choices). Deadlines and
 * `fail_if` fail it. Re-evaluated after anything that could change an
 * objective (moves, items, flags, regard, story steps, time).
 *
 * Chronicle (consequence tracking): quests begun, finished and failed,
 * choices that matter, events, notes from effects — and ambient happenings
 * the player witnesses (NPCs talking or quarrelling where they stand).
 *
 * Commands  story.start { dialogue }  story.choose { choice }  story.continue  story.leave   (player)
 * Queries   story.active  story.offers { npc }  story.quests  story.chronicle { kinds?, limit? }
 *           story.recent { location?, minutes? }  story.seen { key }  story.quest { id }
 * Events    story.dialogue_started / story.dialogue_ended { dialogue }  story.node_entered { dialogue, node }
 *           story.choice_made { dialogue, node, choice }  story.event_fired { event }
 *           quests.started / quests.stage_changed / quests.completed / quests.failed { quest, stage? }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import { GameError } from '../../core/errors';
import type { CalendarDef } from '../../content/schema';
import type { Condition, DialogueChoice, DialogueDef, DialogueNode, Effect, QuestDef } from '../../content/story-schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';
import { evaluate, type Resolver } from './conditions';

const PLAYER = 'player';
const SLEEP = 'activity.sleep';
/** Minutes between two chance happenings, at the least. */
const RANDOM_GAP = 180;
const MAX_TRANSCRIPT = 40;
const MAX_AMBIENT = 300;
const CORE_STATUSES = ['active', 'completed', 'failed'] as const;

type Outcome = 'critical_failure' | 'failure' | 'partial' | 'success' | 'critical_success';
interface CheckResult { outcome: Outcome; [k: string]: unknown }
export type Speaker = { kind: 'npc'; id: string; name_key: string | null; epithet_key: string } | { kind: 'player' } | { kind: 'narrator' };
interface Line { speaker: string; text_key: string; choice?: boolean }
type ConvRow = { dialogue_id: string; node_id: string; npc_id: string | null; source: 'player' | 'event' | 'effect'; started_at: number; transcript: string; last_check: string | null };

export interface ConversationView {
  dialogue: string;
  npc: Speaker | null;
  node: { id: string; speaker: Speaker; text_key: string };
  choices: { id: string; text_key: string; available: boolean; check: { attribute: string; skill: string | null; dc: number; label_key: string; bonus: number } | null }[];
  canContinue: boolean;
  ended: boolean;
  canLeave: boolean;
  transcript: { speaker: Speaker; text_key: string; choice: boolean }[];
  lastCheck: CheckResult | null;
  params: Record<string, string>;
}
export interface QuestView {
  id: string; name_key: string; summary_key: string; category: string; status: 'active' | 'completed' | 'failed';
  stage: { id: string; journal_key: string }; objectives: { id: string; text_key: string; done: boolean; optional: boolean }[];
  started_at: number; ended_at: number | null; outcome_key: string | null;
}
export interface ChronicleEntry { id: string; at: number; kind: string; text_key: string; params: Record<string, string | number>; location: string | null; importance: number }

// ── helpers ────────────────────────────────────────────────────────────────

const conv = (ctx: QueryContext) => ctx.db.get<ConvRow>('SELECT * FROM story_conversation WHERE slot = 1');
const seenCount = (ctx: QueryContext, key: string) => ctx.db.get<{ count: number }>('SELECT count FROM story_seen WHERE key = ?', [key])?.count ?? 0;
const lastSeen = (ctx: QueryContext, key: string) => ctx.db.get<{ last_at: number }>('SELECT last_at FROM story_seen WHERE key = ?', [key])?.last_at ?? null;
function markSeen(ctx: CommandContext, key: string): void {
  ctx.db.run('INSERT INTO story_seen (key, count, first_at, last_at) VALUES (?, 1, ?, ?) ON CONFLICT(key) DO UPDATE SET count = count + 1, last_at = excluded.last_at', [key, ctx.worldMinute(), ctx.worldMinute()]);
}
const where = (ctx: QueryContext, e: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const activityOf = (ctx: QueryContext, e: string) => ctx.query<{ activityId: string } | null>('activities.current', { entity: e })?.activityId ?? null;
const minutesPerDay = (ctx: QueryContext) => metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
const startDay = (ctx: QueryContext) => Number(ctx.db.get<{ value: string }>("SELECT value FROM story_meta WHERE key = 'start_day'")?.value ?? 0);
const inCombat = (ctx: QueryContext) => ctx.hasQuery('combat.active') && !!ctx.query('combat.active');
const isDead = (ctx: QueryContext) => !!ctx.query<{ dead: boolean } | null>('character.vitals', { entity: PLAYER })?.dead;

function questRow(ctx: QueryContext, id: string) {
  return ctx.db.get<{ status: 'active' | 'completed' | 'failed'; stage_id: string; started_at: number; ended_at: number | null }>('SELECT status, stage_id, started_at, ended_at FROM quests WHERE quest_id = ?', [id]);
}

/** Conditions read the world through queries, lazily, each value at most once per evaluation. */
function resolver(ctx: QueryContext): Resolver {
  const memo = new Map<string, unknown>();
  const once = <T>(k: string, f: () => T): T => { if (!memo.has(k)) memo.set(k, f()); return memo.get(k) as T; };
  const now = () => once('now', () => ctx.query<{ hour: number; weekdayId: string; dayIndex: number }>('clock.now'));
  const sheet = () => once('sheet', () => ctx.query<{ attributes: Record<string, { score: number }>; skills: { id: string; level: number }[] } | null>('character.sheet'));
  return {
    flag: (id) => once(`f:${id}`, () => ctx.query<boolean | number | string>('flags.get', { flag: id })),
    quest: (id) => { const r = questRow(ctx, id); return r ? { status: r.status, stage: r.stage_id } : { status: 'inactive', stage: null }; },
    regard: (npc) => once(`r:${npc}`, () => ctx.query<{ values: Record<'affection' | 'trust' | 'respect' | 'familiarity' | 'attraction', number>; stage: string }>('relationships.get', { from: npc, to: PLAYER })),
    knows: (key) => ctx.query<boolean>('knowledge.has', { entity: PLAYER, key }),
    itemCount: (item) => ctx.query<number>('inventory.count', { entity: PLAYER, item }),
    money: () => ctx.query<number>('inventory.money', { entity: PLAYER }),
    hour: () => now().hour,
    weekday: () => now().weekdayId,
    day: () => now().dayIndex - startDay(ctx),
    location: () => once('loc', () => where(ctx, PLAYER)),
    region: () => { const l = once('loc', () => where(ctx, PLAYER)); return l ? ctx.content.get('location', l)?.region ?? null : null; },
    present: (npc) => { const l = where(ctx, npc); return l !== null && l === once('loc', () => where(ctx, PLAYER)) && activityOf(ctx, npc) !== SLEEP; },
    visits: (location) => ctx.query<number>('world.visits', { location }),
    skill: (id) => sheet()?.skills.find((s) => s.id === id)?.level ?? 0,
    attribute: (id) => sheet()?.attributes[id]?.score ?? 0,
    need: (id) => ctx.query<{ id: string; value: number }[]>('needs.values', { entity: PLAYER }).find((n) => n.id === id)?.value ?? null,
    seen: (key) => seenCount(ctx, key),
    sinceSeen: (key) => { const t = lastSeen(ctx, key); return t === null ? null : ctx.worldMinute() - t; },
    minutesPerDay: () => minutesPerDay(ctx),
    reputation: (f) => (ctx.hasQuery('factions.reputation') ? ctx.query<number>('factions.reputation', { faction: f }) : 0),
    courseStatus: (c) => (ctx.hasQuery('academy.course_status') ? ctx.query<'enrolled' | 'passed' | 'failed' | null>('academy.course_status', { course: c }) : null),
    holdsJob: (j) => ctx.hasQuery('work.holds') && ctx.query<boolean>('work.holds', { job: j }),
    inClub: (c) => ctx.hasQuery('academy.in_club') && ctx.query<boolean>('academy.in_club', { club: c }),
    researched: (id) => ctx.hasQuery('academy.researched') && ctx.query<boolean>('academy.researched', { id }),
    population: (id) => (ctx.hasQuery('ecosystem.share') ? ctx.query<number>('ecosystem.share', { id }) : 0),
    party: () => (ctx.hasQuery('party.members') ? ctx.query<string[]>('party.members') : []),
    romanceState: (npc) => (ctx.hasQuery('romance.state') ? ctx.query<string>('romance.state', { npc }) : 'none'),
    romanceReady: (npc, step) => ctx.hasQuery('romance.ready') && ctx.query<boolean>('romance.ready', { npc, step }),
    contentLevel: () => (ctx.hasQuery('romance.content_level') ? ctx.query<'none' | 'affectionate' | 'romantic' | 'mature'>('romance.content_level') : 'none'),
    stress: () => (ctx.hasQuery('wellbeing.state') ? ctx.query<{ stress: number }>('wellbeing.state').stress : 25),
    isPrivate: () => {
      const loc = once('loc', () => where(ctx, PLAYER));
      const with_ = conv(ctx)?.npc_id ?? null;
      // Where people live (`housing`), neighbours who are asleep are behind their own doors.
      const homes = !!loc && !!ctx.content.get('location', loc)?.tags.includes('housing');
      const others = loc ? ctx.query<string[]>('world.occupants', { location: loc }).filter((e) => e !== PLAYER && e !== with_ && !!ctx.content.get('npc', e) && !(homes && activityOf(ctx, e) === SLEEP)) : [];
      return others.length === 0;
    },
  };
}
const holds = (ctx: QueryContext, c: Condition | undefined) => !c || evaluate(c, resolver(ctx));

function speakerOf(ctx: QueryContext, raw: string, dialogueNpc: string | null): Speaker {
  if (raw === 'player') return { kind: 'player' };
  if (raw === 'narrator') return { kind: 'narrator' };
  const id = raw === 'npc' ? dialogueNpc : raw;
  const npc = id ? ctx.content.get('npc', id) : undefined;
  if (!npc) return { kind: 'narrator' };
  const known = ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `npc.name:${npc.id}` });
  return { kind: 'npc', id: npc.id, name_key: known ? npc.name_key : null, epithet_key: npc.epithet_key };
}
const defaultSpeaker = (d: DialogueDef, n: DialogueNode) => n.speaker ?? (d.npc ? 'npc' : 'narrator');

function chronicle(ctx: CommandContext, kind: 'quest' | 'choice' | 'event' | 'ambient' | 'note', text_key: string, params: Record<string, string | number>, importance: number): void {
  ctx.db.run('INSERT INTO chronicle (entry_id, at, kind, text_key, params, location_id, importance) VALUES (?, ?, ?, ?, ?, ?, ?)',
    [ctx.nextId('chr'), ctx.worldMinute(), kind, text_key, JSON.stringify(params), where(ctx, PLAYER), importance]);
  if (kind === 'ambient') {
    ctx.db.run(`DELETE FROM chronicle WHERE kind = 'ambient' AND entry_id NOT IN (SELECT entry_id FROM chronicle WHERE kind = 'ambient' ORDER BY at DESC, entry_id DESC LIMIT ${MAX_AMBIENT})`);
  }
}

// ── module ─────────────────────────────────────────────────────────────────

export const storyModule: GameModule = {
  id: 'story',
  dependsOn: ['flags', 'world', 'relationships', 'memory', 'knowledge', 'inventory', 'character', 'dice', 'social'],
  ownsTables: ['story_meta', 'story_conversation', 'story_seen', 'quests', 'quest_objectives', 'chronicle'],

  install(api) {
    const dialogue = (id: string) => { const d = api.content.get('dialogue', id); if (!d) throw new GameError('NOT_FOUND', `Unknown dialogue "${id}"`); return d; };
    const quest = (id: string) => { const q = api.content.get('quest', id); if (!q) throw new GameError('NOT_FOUND', `Unknown quest "${id}"`); return q; };

    // ── conversations ──
    let evaluating = false; // quest evaluation is re-entrant through the events its own effects raise

    function appendLine(ctx: CommandContext, line: Line): void {
      const row = conv(ctx)!;
      const t = [...(JSON.parse(row.transcript) as Line[]), line].slice(-MAX_TRANSCRIPT);
      ctx.db.run('UPDATE story_conversation SET transcript = ? WHERE slot = 1', [JSON.stringify(t)]);
    }

    function enterNode(ctx: CommandContext, d: DialogueDef, nodeId: string): void {
      const n = d.nodes[nodeId]!;
      ctx.db.run('UPDATE story_conversation SET node_id = ? WHERE slot = 1', [nodeId]);
      markSeen(ctx, `${d.id}:${nodeId}`);
      appendLine(ctx, { speaker: defaultSpeaker(d, n), text_key: n.text_key });
      ctx.emit({ type: 'story.node_entered', payload: { dialogue: d.id, node: nodeId }, entityIds: [PLAYER, ...(d.npc ? [d.npc] : [])] });
      applyEffects(ctx, n.effects, d.npc ?? null);
    }

    function begin(ctx: CommandContext, d: DialogueDef, source: ConvRow['source']): void {
      if (conv(ctx)) throw new GameError('CONFLICT', 'A conversation is already in progress');
      ctx.db.run('INSERT INTO story_conversation (slot, dialogue_id, node_id, npc_id, source, started_at, transcript) VALUES (1, ?, ?, ?, ?, ?, ?)',
        [d.id, d.start, d.npc ?? null, source, ctx.worldMinute(), '[]']);
      ctx.emit({ type: 'story.dialogue_started', payload: { dialogue: d.id, source }, entityIds: [PLAYER, ...(d.npc ? [d.npc] : [])] });
      enterNode(ctx, d, d.start);
    }

    function end(ctx: CommandContext): void {
      const row = conv(ctx);
      if (!row) return;
      ctx.db.run('DELETE FROM story_conversation WHERE slot = 1');
      markSeen(ctx, row.dialogue_id);
      ctx.emit({ type: 'story.dialogue_ended', payload: { dialogue: row.dialogue_id }, entityIds: [PLAYER] });
    }

    const choiceVisible = (ctx: QueryContext, d: DialogueDef, nodeId: string, c: DialogueChoice) =>
      !(c.once && seenCount(ctx, `${d.id}:${nodeId}:${c.id}`) > 0) && (c.show_locked || holds(ctx, c.conditions));

    // ── effects ──
    function applyEffects(ctx: CommandContext, list: Effect[], npc: string | null): void {
      for (const e of list) {
        if ('set_flag' in e) ctx.dispatch('flags.set', { flag: e.set_flag.flag, value: e.set_flag.value });
        else if ('add_flag' in e) ctx.dispatch('flags.set', { flag: e.add_flag.flag, value: ctx.query<number>('flags.get', { flag: e.add_flag.flag }) + e.add_flag.delta });
        else if ('regard' in e) ctx.dispatch('relationships.adjust', { from: e.regard.npc, to: PLAYER, deltas: e.regard.deltas, reason: 'story' });
        else if ('npc_regard' in e) {
          ctx.dispatch('relationships.adjust', { from: e.npc_regard.from, to: e.npc_regard.to, deltas: e.npc_regard.deltas, reason: 'story' });
          if (e.npc_regard.both) ctx.dispatch('relationships.adjust', { from: e.npc_regard.to, to: e.npc_regard.from, deltas: e.npc_regard.deltas, reason: 'story' });
        } else if ('tie' in e) ctx.dispatch('relationships.tie', e.tie);
        else if ('meet' in e) meet(ctx, e.meet);
        else if ('give' in e) ctx.dispatch('inventory.give', { entity: PLAYER, item: e.give.item, quantity: e.give.quantity });
        else if ('take' in e) ctx.dispatch('inventory.take', { entity: PLAYER, item: e.take.item, quantity: e.take.quantity });
        else if ('money' in e) ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: e.money, reason: 'story' });
        else if ('learn' in e) ctx.dispatch('knowledge.learn', { entity: PLAYER, key: e.learn });
        else if ('npc_remembers' in e) {
          const m = e.npc_remembers;
          ctx.dispatch('memory.record', { owner: m.npc, type: m.type, subject: PLAYER, importance: m.importance, valence: m.valence, text_key: m.text_key, params: {}, persistence: m.lasting ? 'lasting' : 'fading' });
        } else if ('start_quest' in e) startQuest(ctx, e.start_quest);
        else if ('quest_stage' in e) setStage(ctx, quest(e.quest_stage.quest), e.quest_stage.stage);
        else if ('complete_quest' in e) finishQuest(ctx, quest(e.complete_quest), 'completed');
        else if ('fail_quest' in e) finishQuest(ctx, quest(e.fail_quest), 'failed');
        else if ('advance' in e) ctx.dispatch('clock.advance', { minutes: e.advance, reason: 'story' });
        else if ('need' in e) ctx.dispatch('needs.adjust', { entity: PLAYER, need: e.need.need, delta: e.need.delta, reason: 'story' });
        else if ('practice' in e) ctx.dispatch('character.practice', { entity: PLAYER, skill: e.practice.skill, xp: e.practice.xp, source: 'self' });
        else if ('experience' in e) ctx.dispatch('character.gain_experience', { entity: PLAYER, amount: e.experience, source: 'story' });
        else if ('combat' in e) { end(ctx); ctx.dispatch('combat.start', { encounter: e.combat }); }
        else if ('chronicle' in e) chronicle(ctx, 'note', e.chronicle.text_key, npc ? { npc } : {}, e.chronicle.importance);
        else if ('reputation' in e) ctx.dispatch('factions.adjust', { faction: e.reputation.faction, delta: e.reputation.delta, reason: 'story' });
        else if ('discover' in e) ctx.dispatch('world.discover', { entity: PLAYER, location: e.discover });
        else if ('population' in e) ctx.dispatch('ecosystem.adjust', { population: e.population.id, share: e.population.delta, reason: 'story' });
        else if ('party' in e) ctx.dispatch(e.party.join ? 'party.join' : 'party.leave', { npc: e.party.npc, reason: 'story' });
        else if ('romance' in e) ctx.dispatch('romance.step', { npc: e.romance.npc, step: e.romance.step });
        else if ('stress' in e) { if (ctx.hasQuery('wellbeing.state')) ctx.dispatch('wellbeing.adjust', { delta: e.stress, reason: 'story' }); }
      }
    }

    /** An introduction inside a scene: both learn names; they have met. */
    function meet(ctx: CommandContext, npc: string): void {
      if (!ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `npc.name:${npc}` })) {
        ctx.dispatch('knowledge.learn', { entity: PLAYER, key: `npc.name:${npc}` });
        ctx.dispatch('knowledge.learn', { entity: npc, key: 'person.name:player' });
      }
      if (!ctx.query<{ met: boolean }>('relationships.get', { from: npc, to: PLAYER }).met) {
        ctx.dispatch('relationships.adjust', { from: npc, to: PLAYER, deltas: { familiarity: 8 }, reason: 'meet' });
        ctx.dispatch('relationships.adjust', { from: PLAYER, to: npc, deltas: { familiarity: 8 }, reason: 'meet' });
        ctx.dispatch('memory.record', { owner: PLAYER, type: 'met', subject: npc, importance: 4, valence: 1, text_key: 'memory.player.met', params: { npc }, persistence: 'lasting' });
      }
    }

    // ── quests ──
    function startQuest(ctx: CommandContext, id: string): void {
      const q = quest(id);
      if (questRow(ctx, id)) return; // a quest runs once
      ctx.db.run('INSERT INTO quests (quest_id, status, stage_id, started_at, updated_at) VALUES (?, ?, ?, ?, ?)', [id, 'active', q.stages[0]!.id, ctx.worldMinute(), ctx.worldMinute()]);
      chronicle(ctx, 'quest', 'chronicle.quest_started', { quest_key: q.name_key }, 3);
      ctx.emit({ type: 'quests.started', payload: { quest: id }, entityIds: [PLAYER, id], dedupeKey: `quest:${id}:started` });
      evaluateQuests(ctx);
    }
    function setStage(ctx: CommandContext, q: QuestDef, stage: string): void {
      const r = questRow(ctx, q.id);
      if (!r) { startQuest(ctx, q.id); }
      if (questRow(ctx, q.id)?.status !== 'active') return;
      ctx.db.run('UPDATE quests SET stage_id = ?, updated_at = ? WHERE quest_id = ?', [stage, ctx.worldMinute(), q.id]);
      ctx.emit({ type: 'quests.stage_changed', payload: { quest: q.id, stage }, entityIds: [PLAYER, q.id] });
    }
    function finishQuest(ctx: CommandContext, q: QuestDef, status: 'completed' | 'failed'): void {
      const r = questRow(ctx, q.id);
      if (r && r.status !== 'active') return;
      if (!r) ctx.db.run('INSERT INTO quests (quest_id, status, stage_id, started_at, updated_at) VALUES (?, ?, ?, ?, ?)', [q.id, 'active', q.stages[0]!.id, ctx.worldMinute(), ctx.worldMinute()]);
      ctx.db.run('UPDATE quests SET status = ?, updated_at = ?, ended_at = ? WHERE quest_id = ?', [status, ctx.worldMinute(), ctx.worldMinute(), q.id]);
      applyEffects(ctx, status === 'completed' ? q.on_complete : q.on_fail, q.giver ?? null);
      chronicle(ctx, 'quest', status === 'completed' ? q.completion_key : q.failure_key ?? 'chronicle.quest_failed', { quest_key: q.name_key }, 4);
      ctx.emit({ type: status === 'completed' ? 'quests.completed' : 'quests.failed', payload: { quest: q.id }, entityIds: [PLAYER, q.id], dedupeKey: `quest:${q.id}:${status}` });
    }

    function evaluateQuests(ctx: CommandContext): void {
      if (evaluating) return;
      evaluating = true;
      try {
        for (let pass = 0; pass < 12; pass++) {
          let changed = false;
          for (const { quest_id } of ctx.db.all<{ quest_id: string }>("SELECT quest_id FROM quests WHERE status = 'active' ORDER BY started_at, quest_id")) {
            const q = api.content.get('quest', quest_id);
            const r = questRow(ctx, quest_id);
            if (!q || r?.status !== 'active') continue; // removed by a pack, or finished during this pass
            if ((q.fail_if && holds(ctx, q.fail_if)) || (q.deadline_days && ctx.worldMinute() >= r.started_at + q.deadline_days * minutesPerDay(ctx))) {
              finishQuest(ctx, q, 'failed'); changed = true; continue;
            }
            const stage = q.stages.find((s) => s.id === r.stage_id);
            if (!stage) continue;
            let all = true;
            for (const o of stage.objectives) {
              const done = holds(ctx, o.condition);
              if (done) ctx.db.run('INSERT INTO quest_objectives (quest_id, stage_id, objective_id, done_at) VALUES (?, ?, ?, ?) ON CONFLICT DO NOTHING', [q.id, stage.id, o.id, ctx.worldMinute()]);
              if (!o.optional && !done) all = false;
            }
            if (!all || !stage.objectives.some((o) => !o.optional)) continue; // stages without required objectives advance by effects only
            applyEffects(ctx, stage.on_complete, q.giver ?? null);
            if (questRow(ctx, q.id)?.status !== 'active' || questRow(ctx, q.id)?.stage_id !== stage.id) { changed = true; continue; } // the effects moved it on
            const idx = q.stages.indexOf(stage);
            const next = stage.next ?? q.stages[idx + 1]?.id ?? 'complete';
            if (next === 'complete') finishQuest(ctx, q, 'completed');
            else setStage(ctx, q, next);
            changed = true;
          }
          if (!changed) break;
        }
      } finally { evaluating = false; }
    }

    // ── story events ──
    function fireEvents(ctx: CommandContext, trigger: 'start' | 'arrive' | 'hour' | 'victory', location: string | null, encounter: string | null = null): void {
      if (conv(ctx) || inCombat(ctx) || isDead(ctx)) return;
      const asleep = activityOf(ctx, PLAYER) === SLEEP;
      const here = where(ctx, PLAYER);
      const day = minutesPerDay(ctx);
      const candidates = api.content.list('story_event')
        .filter((e) => !e.pool && e.trigger === trigger && (trigger !== 'victory' || e.encounter === encounter))
        .filter((e) => !e.location || e.location === (trigger === 'arrive' ? location : here))
        .filter((e) => !(asleep && !e.wakes))
        .filter((e) => !(e.once && seenCount(ctx, e.id) > 0))
        .filter((e) => { const last = lastSeen(ctx, e.id); return !(e.cooldown_days && last !== null && ctx.worldMinute() - last < e.cooldown_days * day); })
        .filter((e) => !e.dialogue || !!api.content.get('dialogue', e.dialogue))
        .sort((a, b) => b.priority - a.priority || a.id.localeCompare(b.id));
      for (const e of candidates) {
        if (!holds(ctx, e.conditions)) continue;
        if (e.chance < 1 && !ctx.rng('story').chance(e.chance)) continue;
        markSeen(ctx, e.id);
        ctx.emit({ type: 'story.event_fired', payload: { event: e.id }, entityIds: [PLAYER, e.id] });
        if (e.text_key) chronicle(ctx, 'event', e.text_key, {}, 2);
        applyEffects(ctx, e.effects, null);
        if (e.dialogue && !conv(ctx) && !inCombat(ctx)) begin(ctx, dialogue(e.dialogue), 'event');
        evaluateQuests(ctx);
        return; // one event per occasion
      }
      if (trigger === 'hour') randomEvent(ctx, here, asleep, day);
    }

    /** The world's chance happenings: at most one every RANDOM_GAP minutes, drawn by weight among those that fit here and now. */
    function randomEvent(ctx: CommandContext, here: string | null, asleep: boolean, day: number): void {
      const rate = ({ off: 0, low: 0.06, normal: 0.12, high: 0.2 } as Record<string, number>)[ctx.content.get('rule', 'rule.story.event_rate') ? ctx.query<string>('rules.get', { rule: 'rule.story.event_rate' }) : 'normal'] ?? 0.12;
      if (!rate) return;
      const last = Number(ctx.db.get<{ value: string }>("SELECT value FROM story_meta WHERE key = 'last_random'")?.value ?? -1e9);
      if (ctx.worldMinute() - last < RANDOM_GAP) return;
      const pool = api.content.list('story_event').filter((e) => e.pool === 'random'
        && (!e.location || e.location === here) && !(asleep && !e.wakes) && !(e.once && seenCount(ctx, e.id) > 0)
        && (() => { const l = lastSeen(ctx, e.id); return !(e.cooldown_days && l !== null && ctx.worldMinute() - l < e.cooldown_days * day); })()
        && (!e.dialogue || !!api.content.get('dialogue', e.dialogue)) && holds(ctx, e.conditions));
      if (!pool.length) return;
      const rng = ctx.rng('story');
      if (!rng.chance(rate)) return;
      const total = pool.reduce((n, e) => n + e.weight, 0);
      let pick = rng.float() * total;
      const e = [...pool].sort((a, b) => a.id.localeCompare(b.id)).find((x) => (pick -= x.weight) < 0) ?? pool[0]!;
      ctx.db.run("INSERT INTO story_meta (key, value) VALUES ('last_random', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", [String(ctx.worldMinute())]);
      markSeen(ctx, e.id);
      ctx.emit({ type: 'story.event_fired', payload: { event: e.id, random: true }, entityIds: [PLAYER, e.id] });
      if (e.text_key) chronicle(ctx, 'event', e.text_key, {}, 2);
      applyEffects(ctx, e.effects, null);
      if (e.dialogue && !conv(ctx) && !inCombat(ctx)) begin(ctx, dialogue(e.dialogue), 'event');
      evaluateQuests(ctx);
    }

    /** The opening of a new world (`start` events); dispatched by `initialize`. */
    api.command({
      type: 'story.opening', owner: 'story', unlogged: true,
      schema: z.strictObject({}),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx) { fireEvents(ctx, 'start', where(ctx, PLAYER)); return { active: !!conv(ctx) }; },
    });

    /** Other modules run content effects (research rewards, job milestones…) through the same executor. */
    api.command({
      type: 'story.apply', owner: 'story', unlogged: true,
      schema: z.strictObject({ effects: z.array(z.unknown()), npc: z.string().optional() }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) { applyEffects(ctx, p.effects as Effect[], p.npc ?? null); evaluateQuests(ctx); return null; },
    });

    // ── gate ──
    api.gate((ctx, type) => (conv(ctx) && !type.startsWith('story.') ? 'story.in_conversation' : null));

    // ── player commands ──
    api.command({
      type: 'story.start', owner: 'story',
      schema: z.strictObject({ dialogue: z.string() }),
      validate(ctx, p) {
        const d = api.content.get('dialogue', p.dialogue);
        if (!d?.offer) return 'story.unknown_dialogue';
        if (conv(ctx)) return 'story.in_conversation';
        if (d.npc && !resolver(ctx).present(d.npc)) return 'social.not_here';
        if (d.offer.once && seenCount(ctx, d.id) > 0) return 'story.already_done';
        return holds(ctx, d.offer.conditions) ? null : 'story.not_now';
      },
      execute(ctx, p) { begin(ctx, dialogue(p.dialogue), 'player'); evaluateQuests(ctx); return { dialogue: p.dialogue }; },
    });

    /** Modules open a scene that has no offer (a partner's evening, a summons): it begins at once if nothing else is running. */
    api.command({
      type: 'story.scene', owner: 'story', schema: z.strictObject({ dialogue: z.string() }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : !api.content.get('dialogue', p.dialogue) ? 'story.unknown_dialogue' : conv(ctx) ? 'story.in_conversation' : null),
      execute(ctx, p) { begin(ctx, dialogue(p.dialogue), 'event'); evaluateQuests(ctx); return { dialogue: p.dialogue }; },
    });

    api.command({
      type: 'story.choose', owner: 'story',
      schema: z.strictObject({ choice: z.string() }),
      validate(ctx, p) {
        const row = conv(ctx);
        if (!row) return 'story.no_conversation';
        const d = api.content.get('dialogue', row.dialogue_id);
        const c = d?.nodes[row.node_id]?.choices?.find((x) => x.id === p.choice);
        if (!d || !c || !choiceVisible(ctx, d, row.node_id, c)) return 'story.no_such_choice';
        return holds(ctx, c.conditions) ? null : 'story.choice_locked';
      },
      execute(ctx, p) {
        const row = conv(ctx)!;
        const d = dialogue(row.dialogue_id);
        const nodeId = row.node_id;
        const c = d.nodes[nodeId]!.choices!.find((x) => x.id === p.choice)!;
        markSeen(ctx, `${d.id}:${nodeId}:${c.id}`);
        appendLine(ctx, { speaker: 'player', text_key: c.text_key, choice: true });
        ctx.db.run('UPDATE story_conversation SET last_check = NULL WHERE slot = 1');
        ctx.emit({ type: 'story.choice_made', payload: { dialogue: d.id, node: nodeId, choice: c.id }, entityIds: [PLAYER, ...(d.npc ? [d.npc] : [])] });
        if (c.chronicle_key) chronicle(ctx, 'choice', c.chronicle_key, d.npc ? { npc: d.npc } : {}, 3);
        applyEffects(ctx, c.effects, d.npc ?? null);
        if (!conv(ctx)) { evaluateQuests(ctx); return { ended: true }; } // an effect ended it (e.g. a fight)
        let next = c.next;
        // Branches: where the choice leads depends on the world (does she say yes?).
        for (const b of c.branches ?? []) if (holds(ctx, b.if)) { next = b.next; break; }
        let check: CheckResult | null = null;
        if (c.check) {
          check = ctx.dispatch<CheckResult>('dice.check', { entity: PLAYER, attribute: c.check.attribute, ...(c.check.skill ? { skill: c.check.skill } : {}), dc: c.check.dc, label_key: c.check.label_key });
          ctx.db.run('UPDATE story_conversation SET last_check = ? WHERE slot = 1', [JSON.stringify(check)]);
          const o = check.outcome;
          next = o === 'success' || o === 'critical_success' ? c.check.success
            : o === 'partial' ? c.check.partial ?? c.check.failure
            : o === 'critical_failure' ? c.check.critical_failure ?? c.check.failure : c.check.failure;
        }
        if (next === 'end') end(ctx); else enterNode(ctx, d, next!);
        evaluateQuests(ctx);
        return { ended: !conv(ctx), check };
      },
    });

    api.command({
      type: 'story.continue', owner: 'story',
      schema: z.strictObject({}),
      validate(ctx) {
        const row = conv(ctx);
        if (!row) return 'story.no_conversation';
        return api.content.get('dialogue', row.dialogue_id)?.nodes[row.node_id]?.next ? null : 'story.cannot_continue';
      },
      execute(ctx) {
        const row = conv(ctx)!;
        const d = dialogue(row.dialogue_id);
        ctx.db.run('UPDATE story_conversation SET last_check = NULL WHERE slot = 1');
        enterNode(ctx, d, d.nodes[row.node_id]!.next!);
        evaluateQuests(ctx);
        return { ended: false };
      },
    });

    api.command({
      type: 'story.leave', owner: 'story',
      schema: z.strictObject({}),
      validate(ctx) {
        const row = conv(ctx);
        if (!row) return 'story.no_conversation';
        const d = api.content.get('dialogue', row.dialogue_id);
        // A missing dialogue (pack removed) can always be left.
        if (!d || d.nodes[row.node_id]?.end || row.source === 'player') return null;
        return 'story.must_answer';
      },
      execute(ctx) { end(ctx); evaluateQuests(ctx); return { ended: true }; },
    });

    // ── queries ──
    api.query('story.active', (ctx): ConversationView | null => {
      const row = conv(ctx);
      if (!row) return null;
      const d = api.content.get('dialogue', row.dialogue_id);
      const n = d?.nodes[row.node_id];
      if (!d || !n) return null;
      const name = ctx.query<{ name: string } | null>('character.sheet')?.name ?? '';
      const choices = (n.choices ?? []).filter((c) => choiceVisible(ctx, d, row.node_id, c)).map((c) => ({
        id: c.id, text_key: c.text_key, available: holds(ctx, c.conditions),
        check: c.check ? { attribute: c.check.attribute, skill: c.check.skill ?? null, dc: c.check.dc, label_key: c.check.label_key,
          bonus: ((b) => b.attributeModifier + b.skillBonus)(ctx.query<{ attributeModifier: number; skillBonus: number }>('character.check_bonus', { entity: PLAYER, attribute: c.check.attribute, skill: c.check.skill })) } : null,
      }));
      return {
        dialogue: d.id,
        npc: d.npc ? speakerOf(ctx, 'npc', d.npc) : null,
        node: { id: row.node_id, speaker: speakerOf(ctx, defaultSpeaker(d, n), d.npc ?? null), text_key: n.text_key },
        choices,
        canContinue: !!n.next,
        ended: !!n.end,
        canLeave: !!n.end || row.source === 'player',
        transcript: (JSON.parse(row.transcript) as Line[]).slice(0, -1).map((l) => ({ speaker: speakerOf(ctx, l.speaker, d.npc ?? null), text_key: l.text_key, choice: !!l.choice })),
        lastCheck: row.last_check ? (JSON.parse(row.last_check) as CheckResult) : null,
        params: { player: name },
      };
    });

    api.query('story.offers', (ctx, a: { npc: string }) => {
      if (conv(ctx)) return [];
      return api.content.list('dialogue')
        .filter((d) => d.npc === a.npc && d.offer && !(d.offer.once && seenCount(ctx, d.id) > 0) && holds(ctx, d.offer.conditions))
        .sort((x, y) => y.offer!.priority - x.offer!.priority || x.id.localeCompare(y.id))
        .map((d) => ({ dialogue: d.id, label_key: d.offer!.label_key }));
    });

    api.query('story.quests', (ctx): QuestView[] =>
      ctx.db.all<{ quest_id: string; status: QuestView['status']; stage_id: string; started_at: number; ended_at: number | null }>('SELECT quest_id, status, stage_id, started_at, ended_at FROM quests ORDER BY (status = \'active\') DESC, updated_at DESC, quest_id').flatMap((r) => {
        const q = api.content.get('quest', r.quest_id);
        const s = q?.stages.find((x) => x.id === r.stage_id);
        if (!q || !s) return [];
        const done = new Set(ctx.db.all<{ objective_id: string }>('SELECT objective_id FROM quest_objectives WHERE quest_id = ? AND stage_id = ?', [q.id, s.id]).map((x) => x.objective_id));
        return [{
          id: q.id, name_key: q.name_key, summary_key: q.summary_key, category: q.category, status: r.status,
          stage: { id: s.id, journal_key: s.journal_key },
          // Active quests show what holds now (an item handed back un-ticks "have it"); finished ones what was achieved.
          objectives: s.objectives.map((o) => ({ id: o.id, text_key: o.text_key, done: r.status === 'active' ? holds(ctx, o.condition) : done.has(o.id), optional: o.optional })),
          started_at: r.started_at, ended_at: r.ended_at,
          outcome_key: r.status === 'completed' ? q.completion_key : r.status === 'failed' ? q.failure_key ?? 'chronicle.quest_failed' : null,
        }];
      }));

    api.query('story.quest', (ctx, a: { id: string }) => {
      const r = questRow(ctx, a.id);
      return r ? { status: r.status, stage: r.stage_id } : { status: 'inactive', stage: null };
    });

    /** Turns ids in entry params into display keys: `{npc}` → `npc_key` (name if known, else role), items and quests by name. */
    const decorate = (ctx: QueryContext, params: Record<string, string | number>) => {
      const out: Record<string, string | number> = {};
      for (const [k, v] of Object.entries(params)) {
        if (typeof v !== 'string') { out[k] = v; continue; }
        const npc = ctx.content.get('npc', v);
        if (npc) { out[`${k}_key`] = ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `npc.name:${v}` }) ? npc.name_key : npc.epithet_key; continue; }
        // Any other named content (items, courses, jobs, homes, factions, places…) by its name.
        const named = (['item', 'course', 'club', 'research', 'job', 'residence', 'faction', 'location', 'population', 'recipe', 'crop', 'qualification'] as const)
          .map((t) => ctx.content.get(t, v) as { name_key?: string } | undefined).find((d) => d?.name_key);
        if (named) out[`${k}_key`] = named.name_key!;
        else out[k] = v;
      }
      return out;
    };
    const entries = (ctx: QueryContext, sql: string, args: (string | number)[]): ChronicleEntry[] =>
      ctx.db.all<{ entry_id: string; at: number; kind: string; text_key: string; params: string; location_id: string | null; importance: number }>(sql, args)
        .map((r) => ({ id: r.entry_id, at: r.at, kind: r.kind, text_key: r.text_key, params: decorate(ctx, JSON.parse(r.params) as Record<string, string | number>), location: r.location_id, importance: r.importance }));

    api.query('story.chronicle', (ctx, a?: { kinds?: string[]; limit?: number }) => {
      const kinds = a?.kinds ?? ['quest', 'choice', 'event', 'note'];
      return entries(ctx, `SELECT * FROM chronicle WHERE kind IN (${kinds.map(() => '?').join(',')}) ORDER BY at DESC, entry_id DESC LIMIT ?`, [...kinds, a?.limit ?? 100]);
    });

    /** What happened around the player recently, where they are (ambient life and events). */
    api.query('story.recent', (ctx, a?: { location?: string; minutes?: number }) => {
      const loc = a?.location ?? where(ctx, PLAYER);
      return loc ? entries(ctx, "SELECT * FROM chronicle WHERE location_id = ? AND at >= ? AND kind IN ('ambient', 'event', 'note') ORDER BY at DESC, entry_id DESC LIMIT 6", [loc, ctx.worldMinute() - (a?.minutes ?? 120)]) : [];
    });

    api.query('story.seen', (ctx, a: { key: string }) => seenCount(ctx, a.key));
    /** Evaluate a content condition (for other modules' content: club entry, research prerequisites…). */
    api.query('story.holds', (ctx, a: { condition: Condition }) => holds(ctx, a.condition));

    // ── triggers ──
    api.on('world.travel_completed', (ctx, ev) => {
      const p = ev.payload as { entity: string; to: string; interrupted: boolean };
      if (p.entity !== PLAYER || p.interrupted) return;
      evaluateQuests(ctx);
      fireEvents(ctx, 'arrive', p.to);
    }, { order: 90 });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      evaluateQuests(ctx);
      const mph = ctx.query<CalendarDef>('clock.calendar').minutes_per_hour;
      if (Math.floor(to / mph) > Math.floor(from / mph)) fireEvents(ctx, 'hour', null);
    }, { order: 90 });

    // Winning a fight can open the next scene (the guardian falls; what it guarded is yours).
    api.on('combat.ended', (ctx, ev) => {
      const p = ev.payload as { encounter: string; result: string };
      if (p.result === 'won') fireEvents(ctx, 'victory', where(ctx, PLAYER), p.encounter);
    }, { order: 92 });

    for (const type of ['inventory.item_acquired', 'inventory.item_used', 'world.flag_changed', 'relationships.stage_changed', 'knowledge.learned', 'character.skill_improved', 'social.interacted', 'combat.ended', 'world.entity_moved',
      'academy.enrolled', 'academy.exam_taken', 'academy.qualified', 'work.hired', 'housing.moved_in', 'housing.bought', 'housing.household_joined', 'romance.changed', 'party.joined', 'magic.learned', 'factions.reputation_changed']) {
      api.on(type, (ctx, ev) => {
        if (type === 'world.entity_moved' && (ev.payload as { entity: string }).entity !== PLAYER) return;
        if (type === 'knowledge.learned' && (ev.payload as { entity: string }).entity !== PLAYER) return;
        evaluateQuests(ctx);
      }, { order: 90 });
    }
    // Taking an item away can complete an objective too ("hand it over"): inventory has no "removed" event, but the
    // dialogue that took it always raises story events, which re-evaluate.

    // The life the player builds leaves its mark in the chronicle too.
    const lifeLines: [string, (p: Record<string, unknown>) => [string, Record<string, string | number>, number] | null][] = [
      ['academy.exam_taken', (p) => [p['passed'] ? 'chronicle.exam_passed' : 'chronicle.exam_failed', { course: p['course'] as string, grade: p['grade'] as string }, 3]],
      ['academy.term_ended', (p) => ((p['failed'] as string[]).length ? ['chronicle.exams_missed', { count: (p['failed'] as string[]).length }, 3] : null)],
      ['academy.research_completed', (p) => ['chronicle.research_done', { research: p['research'] as string }, 4]],
      ['academy.club_joined', (p) => ['chronicle.club_joined', { club: p['club'] as string }, 2]],
      ['work.hired', (p) => ['chronicle.hired', { job: p['job'] as string }, 3]],
      ['work.dismissed', (p) => ['chronicle.dismissed', { job: p['job'] as string }, 4]],
      ['housing.moved_in', (p) => ['chronicle.moved_in', { home: p['residence'] as string }, 3]],
      ['housing.evicted', (p) => ['chronicle.evicted', { home: p['residence'] as string }, 4]],
      ['factions.reputation_changed', (p) => (p['rankChanged'] ? ['chronicle.rank_changed', { faction: p['faction'] as string, rank_key: p['rank'] as string }, 3] : null)],
      ['ecosystem.collapsed', (p) => ['chronicle.population_collapsed', { population: p['population'] as string }, 3]],
      ['farming.ripe', (p) => ['chronicle.crop_ripe', { crop: p['crop'] as string }, 1]],
      ['farming.withered', (p) => ['chronicle.crop_withered', { crop: p['crop'] as string }, 2]],
      ['housing.bought', (p) => ['chronicle.bought_home', { home: p['residence'] as string }, 4]],
      ['housing.household_joined', (p) => ['chronicle.household_joined', { npc: p['npc'] as string }, 4]],
      ['housing.household_left', (p) => ['chronicle.household_left', { npc: p['npc'] as string }, 3]],
      ['academy.qualified', (p) => ['chronicle.qualified', { qualification: p['qualification'] as string }, 4]],
      ['party.joined', (p) => (p['reason'] === 'invited' ? ['chronicle.party_joined', { npc: p['npc'] as string }, 2] : null)],
      ['academy.tuition_due', (p) => (p['scholarship'] === 'bursary' ? null : p['scholarship'] ? ['chronicle.tuition_scholarship', {}, 3] : ['chronicle.tuition_due', { copper: Number(p['due']) }, 3])],
      ['academy.tuition_paid', (p) => ['chronicle.tuition_paid', { copper: Number(p['copper']) }, 2]],
      ['wellbeing.band_changed', (p) => (['strained', 'overwhelmed'].includes(String(p['to'])) ? ['chronicle.stress_band', { band_key: `wellbeing.band.${String(p['to'])}` }, 3] : null)],
      ['romance.invited', (p) => ['chronicle.romance_invited', { npc: p['npc'] as string }, 3]],
      ['romance.date', (p) => (p['first'] ? ['chronicle.first_date', { npc: p['npc'] as string }, 3] : null)],
      ['romance.changed', (p) => (['courting', 'dating', 'partners', 'ended'].includes(p['to'] as string) ? [`chronicle.romance_${p['to'] as string}`, { npc: p['npc'] as string }, p['to'] === 'courting' ? 3 : 4] : null)],
    ];
    for (const [type, line] of lifeLines) {
      api.on(type, (ctx, ev) => { const l = line(ev.payload as Record<string, unknown>); if (l) chronicle(ctx, type.startsWith('academy.exam') || type.startsWith('work') ? 'note' : 'event', ...l); }, { order: 95 });
    }

    // Ambient life the player witnesses becomes part of their chronicle (briefly).
    api.on('social.npcs_talked', (ctx, ev) => {
      const p = ev.payload as { a: string; b: string; location: string; quarrel: boolean };
      if (p.quarrel || p.location !== where(ctx, PLAYER)) return;
      chronicle(ctx, 'ambient', 'chronicle.ambient.talked', { a: p.a, b: p.b }, 1);
    }, { order: 90 });
    api.on('social.couple', (ctx, ev) => {
      const p = ev.payload as { a: string; b: string };
      chronicle(ctx, 'ambient', 'chronicle.ambient.couple', { a: p.a, b: p.b }, 2);
    }, { order: 90 });
    api.on('social.quarrel', (ctx, ev) => {
      const p = ev.payload as { a: string; b: string; location: string };
      if (p.location !== where(ctx, PLAYER)) return;
      chronicle(ctx, 'ambient', 'chronicle.ambient.quarrel', { a: p.a, b: p.b }, 2);
    }, { order: 90 });
  },

  initialize(ctx) {
    ctx.db.run("INSERT INTO story_meta (key, value) VALUES ('start_day', ?) ON CONFLICT DO NOTHING", [String(Math.floor(ctx.worldMinute() / minutesPerDay(ctx)))]);
    // `start` events: the opening scene of a new world.
    ctx.dispatch('story.opening', {});
  },

  onLoad(ctx) {
    // Worlds from before the story existed began "today" as far as the story knows.
    ctx.db.run("INSERT INTO story_meta (key, value) VALUES ('start_day', ?) ON CONFLICT DO NOTHING", [String(Math.floor(ctx.worldMinute() / minutesPerDay(ctx)))]);
  },

  verify(ctx) {
    const problems: string[] = [];
    const row = conv(ctx);
    if (row) {
      const d = ctx.content.get('dialogue', row.dialogue_id);
      if (d && !d.nodes[row.node_id]) problems.push(`conversation is at missing node ${row.dialogue_id}:${row.node_id}`);
    }
    for (const q of ctx.db.all<{ quest_id: string; status: string; stage_id: string }>('SELECT quest_id, status, stage_id FROM quests')) {
      if (!(CORE_STATUSES as readonly string[]).includes(q.status)) problems.push(`quest ${q.quest_id} has status ${q.status}`);
      const def = ctx.content.get('quest', q.quest_id);
      if (def && !def.stages.some((s) => s.id === q.stage_id)) problems.push(`quest ${q.quest_id} is at missing stage ${q.stage_id}`);
    }
    return problems;
  },
};
