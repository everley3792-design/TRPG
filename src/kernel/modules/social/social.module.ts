/**
 * Social module — conversations, gifts and gossip (GDD Parts 7, 8.5–8.6).
 * Owns no tables: everything it does is recorded by its owners — relationships
 * (how people regard each other), memory (what they remember), knowledge (what
 * the player has learned about them), needs (company restores `need.social`).
 *
 * Player actions (each takes time and needs the person present and awake):
 *   social.introduce { npc }          first impression: a CHA (Persuasion) check, warmth, and what they have heard
 *   social.chat { npc, topic }        talk about something; their interests and dislikes matter, and are learned
 *   social.compliment { npc }         a CHA (Persuasion) check; flattery that misses costs trust
 *   social.gift { npc, item }         preferences matter; one good gift outweighs many words
 *   social.rude { npc }               remembered, and repeated to others
 * Kindness repeated on the same day is worth less each time (diminishing returns);
 * unkindness is not discounted.
 *
 * Autonomous life (time.advanced, order 35, at hour boundaries): NPCs who
 * share a place and are awake may talk. Compatibility (shared interests and
 * values, warmth, existing feeling, chance) moves how they regard each other;
 * strong clashes become quarrels, crossings into friendship or enmity become
 * lasting memories. While talking they may pass on what they remember about
 * the player — gossip keeps its source, is weaker with each telling, and is
 * never heard twice by the same person.
 *
 * Queries  social.person { npc }   social.people   social.topics
 * Events   social.interacted { npc, action }   social.npcs_talked { a, b, location }  (at the player's location)
 *          social.quarrel { a, b }   social.gossip { teller, listener, memory }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef, ItemDef, NpcDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const SLEEP = 'activity.sleep';
const SOCIAL_NEED = 'need.social';
const KIND_ACTIONS = ['introduce', 'chat', 'compliment', 'gift'];
const MINUTES = { introduce: 5, chat: 15, compliment: 5, gift: 5, rude: 2 } as const;
type Action = keyof typeof MINUTES;

type Vars = Partial<Record<'affection' | 'trust' | 'respect' | 'familiarity' | 'attraction', number>>;
interface Rel { values: Record<'affection' | 'trust' | 'respect' | 'familiarity' | 'attraction', number>; stage: string; met: boolean }
interface Mem { memory_id: string; type: string; importance: number; valence: number; text_key: string; params: Record<string, string | number>; source_memory: string | null; created_at: number }
interface Check { outcome: 'critical_failure' | 'failure' | 'partial' | 'success' | 'critical_success'; total: number; dc: number }

export type Attitude = 'unknown' | 'hostile' | 'cold' | 'wary' | 'neutral' | 'pleasant' | 'friendly' | 'fond';
export function attitudeOf(r: Rel): Attitude {
  if (!r.met) return 'unknown';
  const a = r.values.affection;
  return a <= -60 ? 'hostile' : a <= -30 ? 'cold' : a <= -10 ? 'wary' : a < 10 ? 'neutral' : a < 30 ? 'pleasant' : a < 60 ? 'friendly' : 'fond';
}

const nameKey = (npc: string) => `npc.name:${npc}`;
const likeKey = (npc: string, topic: string) => `npc.likes:${npc}:${topic}`;
const dislikeKey = (npc: string, topic: string) => `npc.dislikes:${npc}:${topic}`;
const giftKey = (npc: string, item: string, liked: boolean) => `npc.gift_${liked ? 'likes' : 'dislikes'}:${npc}:${item}`;

const where = (ctx: QueryContext, e: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const activityOf = (ctx: QueryContext, e: string) => ctx.query<{ activityId: string } | null>('activities.current', { entity: e })?.activityId ?? null;
const rel = (ctx: QueryContext, from: string, to: string) => ctx.query<Rel>('relationships.get', { from, to });
const knows = (ctx: QueryContext, key: string, entity = PLAYER) => ctx.query<boolean>('knowledge.has', { entity, key });
const dayStart = (ctx: QueryContext) => { const d = metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay; return Math.floor(ctx.worldMinute() / d) * d; };

function adjust(ctx: CommandContext, from: string, to: string, deltas: Vars, reason: string, quiet = false): void {
  ctx.dispatch('relationships.adjust', { from, to, deltas, reason, ...(quiet ? { quiet } : {}) });
}
function remember(ctx: CommandContext, owner: string, m: { type: string; subject?: string; importance: number; valence: number; text_key: string; params?: Record<string, string | number>; lasting?: boolean; source_memory?: string; source_entity?: string }): string {
  const location = where(ctx, owner);
  return ctx.dispatch<{ memory: string }>('memory.record', {
    owner, type: m.type, ...(m.subject ? { subject: m.subject } : {}), ...(location ? { location } : {}),
    importance: m.importance, valence: m.valence, text_key: m.text_key, params: m.params ?? {}, persistence: m.lasting ? 'lasting' : 'fading',
    ...(m.source_memory ? { source_memory: m.source_memory } : {}), ...(m.source_entity ? { source_entity: m.source_entity } : {}),
  }).memory;
}
function restoreSocial(ctx: CommandContext, entity: string, amount: number): void {
  const n = ctx.query<{ id: string; enabled: boolean }[]>('needs.values', { entity }).find((x) => x.id === SOCIAL_NEED);
  if (n?.enabled) ctx.dispatch('needs.adjust', { entity, need: SOCIAL_NEED, delta: amount, reason: 'company' });
}
function check(ctx: CommandContext, dc: number, label_key: string): Check {
  return ctx.dispatch<Check>('dice.check', { entity: PLAYER, attribute: 'cha', skill: 'skill.persuasion', dc: Math.max(1, Math.min(40, Math.round(dc))), label_key });
}
const band = (c: Check, crit: number, ok: number, fail: number, critFail: number) =>
  c.outcome === 'critical_success' ? crit : c.outcome === 'success' ? ok : c.outcome === 'partial' ? (ok + fail) / 2 : c.outcome === 'failure' ? fail : critFail;

/** Kindness repeated on the same day is worth less: 1, ⅔, ½, ⅖, … */
function goodwill(ctx: QueryContext, npc: string): number {
  const n = ctx.query<number>('memory.count_since', { owner: npc, subject: PLAYER, types: KIND_ACTIONS.map((a) => `player.${a}`), since: dayStart(ctx) });
  return 1 / (1 + n * 0.5);
}
/** Warm people take kindness to heart; cold ones shrug it off. */
const warmed = (npc: NpcDef, v: number) => (v > 0 ? v * (1 + 0.1 * npc.personality.warmth) : v);

/** Common validation for a player action aimed at an NPC. */
function canApproach(ctx: QueryContext, npcId: string, needsIntro: boolean): string | null {
  const npc = ctx.content.get('npc', npcId);
  if (!npc) return 'social.unknown_person';
  if (where(ctx, npcId) !== where(ctx, PLAYER)) return 'social.not_here';
  if (activityOf(ctx, npcId) === SLEEP) return 'social.asleep';
  if (needsIntro && !knows(ctx, nameKey(npcId))) return 'social.not_introduced';
  return null;
}

function finish(ctx: CommandContext, action: Action, npc: string, extra: Record<string, unknown>) {
  ctx.dispatch('clock.advance', { minutes: MINUTES[action], reason: `social.${action}` });
  const r = rel(ctx, npc, PLAYER);
  ctx.emit({ type: 'social.interacted', payload: { npc, action }, entityIds: [PLAYER, npc] });
  return { action, minutes: MINUTES[action], attitude: attitudeOf(r), stage: r.stage, ...extra };
}

// ── NPC ↔ NPC ────────────────────────────────────────────────────────────────

const shared = (a: readonly string[], b: readonly string[]) => a.filter((x) => b.includes(x)).length;
function compatibility(a: NpcDef, b: NpcDef): number {
  return 0.5 * shared(a.interests, b.interests) + 0.35 * shared(a.values, b.values)
    - 0.6 * (shared(a.interests, b.dislikes) + shared(b.interests, a.dislikes))
    - 0.12 * Math.abs(a.personality.discipline - b.personality.discipline);
}
const TALK_CHANCE: Record<string, number> = { 'activity.npc.socialize': 0.6, 'activity.npc.meal': 0.35, 'activity.npc.leisure': 0.3, 'activity.npc.work': 0.12, 'activity.npc.study': 0.1 };

/**
 * Where a relationship between two NPCs settles if nothing dramatic happens:
 * compatible, warm people end up fond of each other; clashing ones cool. Each
 * conversation moves feeling a step towards it (mean-reverting, so a month of
 * small talk does not run anyone to the extremes) with some chance either way.
 */
function setPoint(ctx: QueryContext, a: NpcDef, b: NpcDef): number {
  const ties = ctx.query<{ other: string; type: string }[]>('relationships.ties', { entity: a.id }).filter((t) => t.other === b.id).map((t) => t.type);
  const tie = ties.some((t) => t === 'family' || t === 'friend' || t === 'mentor') ? 15 : ties.includes('rival') ? -15 : 0;
  return Math.max(-50, Math.min(70, 8 + 22 * compatibility(a, b) + 5 * a.personality.warmth + tie));
}
const QUARREL_COOLDOWN_DAYS = 7;

function npcsTalk(ctx: CommandContext, a: NpcDef, b: NpcDef, location: string): void {
  const rng = ctx.rng('social');
  const step = (x: NpcDef, y: NpcDef, noise: number) => {
    const current = rel(ctx, x.id, y.id).values.affection;
    return Math.round(((setPoint(ctx, x, y) - current) * 0.08 + noise * 1.5) * 10) / 10;
  };
  const nA = rng.float() * 2 - 1, nB = rng.float() * 2 - 1;
  const dA = step(a, b, nA), dB = step(b, a, nB);
  const day = metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
  const recent = ctx.query<number>('memory.count_since', { owner: a.id, subject: b.id, types: ['npc.quarrel'], since: ctx.worldMinute() - QUARREL_COOLDOWN_DAYS * day });
  // A quarrel: both in a bad moment, someone bold enough to say so, and not again within the week.
  const quarrel = !recent && Math.min(dA, dB) < -1.2 && nA + nB < -1.3 && Math.max(a.personality.boldness, b.personality.boldness) >= 1;
  if (quarrel) {
    adjust(ctx, a.id, b.id, { affection: -8, trust: -2, familiarity: 1 }, 'quarrel', true);
    adjust(ctx, b.id, a.id, { affection: -8, trust: -2, familiarity: 1 }, 'quarrel', true);
    for (const [x, y] of [[a, b], [b, a]] as const) remember(ctx, x.id, { type: 'npc.quarrel', subject: y.id, importance: 5, valence: -3, text_key: 'memory.npc.quarrel', params: { other: y.id } });
    ctx.emit({ type: 'social.quarrel', payload: { a: a.id, b: b.id, location }, entityIds: [a.id, b.id], dedupeKey: `quarrel:${a.id}:${b.id}:${dayStart(ctx)}` });
  } else {
    adjust(ctx, a.id, b.id, { affection: dA, familiarity: 1, ...(dA > 0.5 ? { trust: 0.4 } : {}) }, 'talk', true);
    adjust(ctx, b.id, a.id, { affection: dB, familiarity: 1, ...(dB > 0.5 ? { trust: 0.4 } : {}) }, 'talk', true);
  }
  for (const x of [a, b]) restoreSocial(ctx, x.id, 6);
  if (!quarrel) npcRomance(ctx, a, b, rng.float() * 2 - 1);
  if (where(ctx, PLAYER) === location) ctx.emit({ type: 'social.npcs_talked', payload: { a: a.id, b: b.id, location, quarrel }, entityIds: [a.id, b.id] });
  if (!quarrel) { gossip(ctx, a, b); gossip(ctx, b, a); }
}

/**
 * NPC–NPC romance (Phase 8): two adults open to it, neither already partnered
 * nor courting the player, drift in attraction toward a set point given by
 * their chemistry (fixed per pair) and compatibility. When both are drawn to
 * and fond of each other, and know each other well, they become partners — a
 * social tie the world (and the player) can see. Partners whose fondness
 * collapses part.
 */
function chemistry(ctx: QueryContext, a: string, b: string): number {
  // Fixed per pair within a world, different between worlds: who falls for whom is part of each world's story.
  const s = `${ctx.query<{ worldSeed: string }>('session.info').worldSeed}|${[a, b].sort().join('|')}`;
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return ((h >>> 0) % 1000) / 1000;
}
function partnerOf(ctx: QueryContext, id: string): string | null {
  return ctx.query<{ other: string; type: string }[]>('relationships.ties', { entity: id }).find((t) => t.type === 'partner')?.other ?? null;
}
function npcRomance(ctx: CommandContext, a: NpcDef, b: NpcDef, noise: number): void {
  const open = (n: NpcDef) => !!n.romance?.with_npcs && n.adult && n.age >= 18;
  if (!open(a) || !open(b)) return;
  const pa = partnerOf(ctx, a.id), pb = partnerOf(ctx, b.id);
  if (pa === b.id && pb === a.id) {
    // Partners: a quarrel-free talk keeps them close; collapse parts them.
    if (rel(ctx, a.id, b.id).values.affection < 5 || rel(ctx, b.id, a.id).values.affection < 5) {
      ctx.dispatch('relationships.tie', { a: a.id, b: b.id, type: 'partner', remove: true });
      for (const [x, y] of [[a, b], [b, a]] as const) remember(ctx, x.id, { type: 'npc.parted', subject: y.id, importance: 6, valence: -3, text_key: 'memory.npc.parted', params: { other: y.id }, lasting: true });
      ctx.emit({ type: 'social.parted', payload: { a: a.id, b: b.id }, entityIds: [a.id, b.id] });
    }
    return;
  }
  if (pa || pb) return;
  // Someone drawn to the player (or seeing them) is not looking elsewhere: the player's chance is not taken from them unseen.
  const drawn = (n: NpcDef) => ctx.hasQuery('romance.state') && ['noticed', 'courting', 'dating', 'partners'].includes(ctx.query<string>('romance.state', { npc: n.id }));
  if (drawn(a) || drawn(b)) return;
  const chem = chemistry(ctx, a.id, b.id);
  const target = Math.max(-10, Math.min(70, 70 * chem - 15 + 10 * compatibility(a, b)));
  for (const [x, y] of [[a, b], [b, a]] as const) {
    const cur = rel(ctx, x.id, y.id).values.attraction ?? 0;
    adjust(ctx, x.id, y.id, { attraction: Math.round(((target - cur) * 0.06 + noise) * 10) / 10 }, 'chemistry', true);
  }
  const ab = rel(ctx, a.id, b.id).values, ba = rel(ctx, b.id, a.id).values;
  if (ab.attraction >= 40 && ba.attraction >= 40 && ab.affection >= 35 && ba.affection >= 35 && ab.familiarity >= 35 && ba.familiarity >= 35) {
    ctx.dispatch('relationships.tie', { a: a.id, b: b.id, type: 'partner' });
    for (const [x, y] of [[a, b], [b, a]] as const) remember(ctx, x.id, { type: 'bond.partner', subject: y.id, importance: 8, valence: 4, text_key: 'memory.npc.became_partners', params: { other: y.id }, lasting: true });
    ctx.emit({ type: 'social.couple', payload: { a: a.id, b: b.id }, entityIds: [a.id, b.id], dedupeKey: `couple:${[a.id, b.id].sort().join(':')}:${ctx.worldMinute()}` });
  }
}

/** `teller` may pass on the strongest thing they remember about the player. */
function gossip(ctx: CommandContext, teller: NpcDef, listener: NpcDef): void {
  const m = ctx.query<Mem | null>('memory.strongest', { owner: teller.id, subject: PLAYER });
  if (!m || m.importance < 4 || Math.abs(m.valence) < 2) return;
  const root = m.source_memory ?? m.memory_id;
  if (ctx.query<boolean>('memory.heard', { owner: listener.id, source_memory: root })) return;
  if (!ctx.rng('social').chance(Math.max(0.1, Math.min(0.9, 0.45 + 0.1 * teller.personality.sociability)))) return;
  const valence = Math.sign(m.valence) * Math.max(1, Math.abs(m.valence) - 1);
  const heard = remember(ctx, listener.id, {
    type: 'heard.player', subject: PLAYER, importance: Math.max(1, m.importance - 1), valence, text_key: 'memory.heard_about_player',
    params: { teller: teller.id, story: m.text_key }, source_memory: root, source_entity: teller.id,
  });
  // Someone who already knows the player is swayed a little; strangers carry it into the first meeting.
  if (rel(ctx, listener.id, PLAYER).met) adjust(ctx, listener.id, PLAYER, { affection: valence * 1.5 }, 'gossip', true);
  ctx.emit({ type: 'social.gossip', payload: { teller: teller.id, listener: listener.id, memory: heard, about: PLAYER }, entityIds: [teller.id, listener.id, PLAYER] });
}

function hourlyLife(ctx: CommandContext, from: number, to: number): void {
  const mph = ctx.query<CalendarDef>('clock.calendar').minutes_per_hour;
  const hours = Math.min(2, Math.floor(to / mph) - Math.floor(from / mph));
  if (hours <= 0) return;
  const byPlace = new Map<string, NpcDef[]>();
  for (const npc of ctx.content.list('npc').sort((x, y) => x.id.localeCompare(y.id))) {
    const st = ctx.query<{ level: number } | null>('npcs.state', { npc: npc.id });
    if (!st || st.level > 3) continue; // distant people live abstractly
    const act = activityOf(ctx, npc.id);
    const loc = where(ctx, npc.id);
    if (!loc || !act || act === SLEEP || !(act in TALK_CHANCE)) continue;
    byPlace.set(loc, [...(byPlace.get(loc) ?? []), npc]);
  }
  // Each hour everyone in a place is paired at random (one conversation each at most): linear in the
  // number of people, so a crowded hall costs no more per head than a quiet room.
  const rng = ctx.rng('social');
  for (let h = 0; h < hours; h++) {
    for (const [loc, group] of [...byPlace].sort(([x], [y]) => x.localeCompare(y))) {
      const people = [...group];
      for (let i = people.length - 1; i > 0; i--) { const j = rng.int(0, i); [people[i], people[j]] = [people[j]!, people[i]!]; }
      for (let i = 0; i + 1 < people.length; i += 2) {
        const a = people[i]!, b = people[i + 1]!;
        const p = Math.max(TALK_CHANCE[activityOf(ctx, a.id)!] ?? 0, TALK_CHANCE[activityOf(ctx, b.id)!] ?? 0) * (1 + 0.1 * (a.personality.sociability + b.personality.sociability));
        if (rng.chance(Math.max(0.02, Math.min(0.9, p)))) npcsTalk(ctx, a, b, loc);
      }
    }
  }
}

// ── module ──────────────────────────────────────────────────────────────────

export const socialModule: GameModule = {
  id: 'social',
  dependsOn: ['session', 'npcs', 'relationships', 'memory', 'knowledge', 'dice', 'inventory'],
  ownsTables: [],
  install(api) {
    api.query('social.topics', (ctx) => ctx.content.list('topic').map((t) => ({ id: t.id, name_key: t.name_key })));

    /** What the player can see of a person: only what they have learned, and a qualitative attitude. */
    api.query('social.person', (ctx, a: { npc: string }) => {
      const npc = ctx.content.get('npc', a.npc);
      if (!npc) return null;
      const known = knows(ctx, nameKey(npc.id));
      const r = rel(ctx, npc.id, PLAYER);
      const mine = rel(ctx, PLAYER, npc.id);
      const loc = where(ctx, npc.id);
      const act = activityOf(ctx, npc.id);
      const learned = (prefix: string) => ctx.query<{ key: string }[]>('knowledge.list', { entity: PLAYER, prefix: `${prefix}:${npc.id}:` }).map((k) => k.key.slice(prefix.length + npc.id.length + 2));
      return {
        id: npc.id, known, name_key: known ? npc.name_key : null, epithet_key: npc.epithet_key, description_key: npc.description_key,
        here: loc !== null && loc === where(ctx, PLAYER), awake: act !== SLEEP, location: known ? loc : null,
        attitude: attitudeOf(r), stage: r.stage, familiarity: Math.round(mine.values.familiarity),
        likes: learned('npc.likes'), dislikes: learned('npc.dislikes'),
        giftLikes: learned('npc.gift_likes'), giftDislikes: learned('npc.gift_dislikes'),
        ties: known && r.values.familiarity >= 10 ? ctx.query<{ other: string; type: string }[]>('relationships.ties', { entity: npc.id }).filter((t) => knows(ctx, nameKey(t.other))) : [],
        journal: ctx.query<Mem[]>('memory.of', { owner: PLAYER, subject: npc.id, limit: 12 }).map((m) => ({ text_key: m.text_key, params: m.params, at: m.created_at, valence: m.valence })),
        giftsToday: ctx.query<number>('memory.count_since', { owner: npc.id, subject: PLAYER, types: ['player.gift'], since: dayStart(ctx) }),
      };
    });

    /** Everyone the player has been introduced to. */
    api.query('social.people', (ctx) =>
      ctx.query<{ key: string }[]>('knowledge.list', { entity: PLAYER, prefix: 'npc.name:' })
        .map((k) => k.key.slice('npc.name:'.length))
        .filter((id) => ctx.content.get('npc', id))
        .map((id) => { const r = rel(ctx, id, PLAYER); return { id, name_key: ctx.content.get('npc', id)!.name_key, epithet_key: ctx.content.get('npc', id)!.epithet_key, attitude: attitudeOf(r), stage: r.stage, here: where(ctx, id) === where(ctx, PLAYER) }; }));

    const npcArg = z.string();
    api.command({
      type: 'social.introduce', owner: 'social',
      schema: z.strictObject({ npc: npcArg }),
      validate: (ctx, p) => canApproach(ctx, p.npc, false) ?? (knows(ctx, nameKey(p.npc)) ? 'social.already_introduced' : null),
      execute(ctx, p) {
        const npc = api.content.get('npc', p.npc)!;
        const c = check(ctx, 10, 'social.check.first_impression');
        const heard = ctx.query<number>('memory.opinion', { owner: npc.id, subject: PLAYER }); // −5…+5, from gossip
        // Their faction's view of you colours the first impression too.
        const standing = ctx.hasQuery('factions.standing') ? ctx.query<number>('factions.standing', { npc: npc.id }) : 0;
        const affection = Math.round(band(c, 6, 3, 0, -3) + 2 * npc.personality.warmth + 3 * heard + standing / 10);
        adjust(ctx, npc.id, PLAYER, { familiarity: 8, affection, trust: Math.min(0, Math.round(heard * 2)) }, 'introduce');
        adjust(ctx, PLAYER, npc.id, { familiarity: 8 }, 'introduce');
        ctx.dispatch('knowledge.learn', { entity: PLAYER, key: nameKey(npc.id) });
        ctx.dispatch('knowledge.learn', { entity: npc.id, key: 'person.name:player' });
        remember(ctx, npc.id, { type: 'player.introduce', subject: PLAYER, importance: 4, valence: Math.sign(affection) as number, text_key: 'memory.npc.met_player', lasting: true });
        remember(ctx, PLAYER, { type: 'met', subject: npc.id, importance: 4, valence: 1, text_key: 'memory.player.met', params: { npc: npc.id }, lasting: true });
        restoreSocial(ctx, PLAYER, 5);
        return finish(ctx, 'introduce', npc.id, { check: c, heardOf: heard > 0.5 ? 'good' : heard < -0.5 ? 'bad' : null });
      },
    });

    api.command({
      type: 'social.chat', owner: 'social',
      schema: z.strictObject({ npc: npcArg, topic: z.string() }),
      validate: (ctx, p) => canApproach(ctx, p.npc, true) ?? (api.content.get('topic', p.topic) ? null : 'social.unknown_topic'),
      execute(ctx, p) {
        const npc = api.content.get('npc', p.npc)!;
        const liked = npc.interests.includes(p.topic);
        const disliked = npc.dislikes.includes(p.topic);
        const c = check(ctx, 10 + (disliked ? 3 : 0) - (liked ? 2 : 0), 'social.check.conversation');
        const mult = goodwill(ctx, npc.id);
        let affection = liked ? band(c, 7, 4, 2, 0) : disliked ? band(c, 0, -1, -4, -6) : band(c, 4, 2, 0, -2);
        affection = affection > 0 ? warmed(npc, affection) * mult : affection;
        const respect = c.outcome.endsWith('success') && npc.personality.curiosity > 0 ? 1 : 0;
        adjust(ctx, npc.id, PLAYER, { affection: Math.round(affection * 10) / 10, familiarity: 3, respect }, `chat:${p.topic}`);
        adjust(ctx, PLAYER, npc.id, { familiarity: 3 }, 'chat');
        let learned: 'likes' | 'dislikes' | null = null;
        if (liked && !knows(ctx, likeKey(npc.id, p.topic))) { ctx.dispatch('knowledge.learn', { entity: PLAYER, key: likeKey(npc.id, p.topic) }); learned = 'likes'; }
        if (disliked && !knows(ctx, dislikeKey(npc.id, p.topic))) { ctx.dispatch('knowledge.learn', { entity: PLAYER, key: dislikeKey(npc.id, p.topic) }); learned = 'dislikes'; }
        const valence = affection >= 3 ? 2 : affection > 0 ? 1 : affection < -2 ? -2 : affection < 0 ? -1 : 0;
        remember(ctx, npc.id, { type: 'player.chat', subject: PLAYER, importance: Math.abs(valence) >= 2 ? 3 : 2, valence, text_key: 'memory.npc.chat', params: { topic: p.topic } });
        remember(ctx, PLAYER, { type: 'chat', subject: npc.id, importance: 1, valence, text_key: liked ? 'memory.player.chat_liked' : disliked ? 'memory.player.chat_disliked' : 'memory.player.chat', params: { npc: npc.id, topic: p.topic } });
        restoreSocial(ctx, PLAYER, 12);
        restoreSocial(ctx, npc.id, 6);
        return finish(ctx, 'chat', npc.id, { check: c, reaction: liked ? 'liked' : disliked ? 'disliked' : 'neutral', learned, diminished: mult < 1 });
      },
    });

    api.command({
      type: 'social.compliment', owner: 'social',
      schema: z.strictObject({ npc: npcArg }),
      validate: (ctx, p) => canApproach(ctx, p.npc, true),
      execute(ctx, p) {
        const npc = api.content.get('npc', p.npc)!;
        const c = check(ctx, 12 - npc.personality.warmth + Math.max(0, npc.personality.discipline), 'social.check.compliment');
        const mult = goodwill(ctx, npc.id);
        const affection = band(c, 5, 3, -1, -3);
        adjust(ctx, npc.id, PLAYER, { affection: affection > 0 ? Math.round(warmed(npc, affection) * mult * 10) / 10 : affection, ...(affection < 0 ? { trust: -1 } : {}), familiarity: 1 }, 'compliment');
        remember(ctx, npc.id, { type: 'player.compliment', subject: PLAYER, importance: 2, valence: affection > 0 ? 1 : -1, text_key: affection > 0 ? 'memory.npc.complimented' : 'memory.npc.flattered', params: {} });
        restoreSocial(ctx, PLAYER, 4);
        return finish(ctx, 'compliment', npc.id, { check: c, landed: affection > 0, diminished: mult < 1 });
      },
    });

    api.command({
      type: 'social.gift', owner: 'social',
      schema: z.strictObject({ npc: npcArg, item: z.string() }),
      validate: (ctx, p) => canApproach(ctx, p.npc, true)
        ?? (ctx.query<number>('inventory.count', { entity: PLAYER, item: p.item }) > 0 ? null : 'social.no_such_item')
        ?? (ctx.content.get('item', p.item)?.bound ? 'inventory.bound' : null)
        ?? (Object.values(ctx.query<{ equipment: Record<string, { id: string }> }>('inventory.of', { entity: PLAYER }).equipment).some((i) => i.id === p.item) ? 'social.unequip_first' : null)
        ?? (ctx.query<number>('memory.count_since', { owner: p.npc, subject: PLAYER, types: ['player.gift'], since: dayStart(ctx) }) >= 2 ? 'social.enough_gifts' : null),
      execute(ctx, p) {
        const npc = api.content.get('npc', p.npc)!;
        const item = api.content.get('item', p.item) as ItemDef;
        const matches = (list: string[]) => list.includes(item.id) || list.includes(`category:${item.category}`);
        const liked = matches(npc.gift_likes);
        const disliked = !liked && matches(npc.gift_dislikes);
        const mult = goodwill(ctx, npc.id);
        ctx.dispatch('inventory.take', { entity: PLAYER, item: item.id, quantity: 1 });
        ctx.dispatch('inventory.give', { entity: npc.id, item: item.id, quantity: 1 });
        const deltas: Vars = liked ? { affection: Math.round(warmed(npc, 8) * mult * 10) / 10, trust: 2, familiarity: 2 }
          : disliked ? { affection: -4, familiarity: 1 }
          : { affection: Math.round(warmed(npc, 3) * mult * 10) / 10, familiarity: 1 };
        adjust(ctx, npc.id, PLAYER, deltas, `gift:${item.id}`);
        if ((liked || disliked) && !knows(ctx, giftKey(npc.id, item.id, liked))) ctx.dispatch('knowledge.learn', { entity: PLAYER, key: giftKey(npc.id, item.id, liked) });
        remember(ctx, npc.id, { type: 'player.gift', subject: PLAYER, importance: liked ? 5 : 3, valence: liked ? 3 : disliked ? -1 : 1, text_key: liked ? 'memory.npc.gift_loved' : disliked ? 'memory.npc.gift_disliked' : 'memory.npc.gift', params: { item: item.id }, lasting: liked });
        remember(ctx, PLAYER, { type: 'gift', subject: npc.id, importance: 2, valence: liked ? 2 : disliked ? -1 : 1, text_key: 'memory.player.gave', params: { npc: npc.id, item: item.id } });
        restoreSocial(ctx, PLAYER, 4);
        return finish(ctx, 'gift', npc.id, { reaction: liked ? 'loved' : disliked ? 'disliked' : 'accepted', diminished: mult < 1 && !disliked });
      },
    });

    api.command({
      type: 'social.rude', owner: 'social',
      schema: z.strictObject({ npc: npcArg }),
      validate: (ctx, p) => canApproach(ctx, p.npc, false),
      execute(ctx, p) {
        const npc = api.content.get('npc', p.npc)!;
        // Bold people respect someone who speaks their mind a little; everyone likes it less.
        adjust(ctx, npc.id, PLAYER, { affection: -12 - Math.max(0, npc.personality.warmth), trust: -3, respect: npc.personality.boldness >= 2 ? 1 : -2, familiarity: 2 }, 'rude');
        remember(ctx, npc.id, { type: 'player.rude', subject: PLAYER, importance: 6, valence: -3, text_key: 'memory.npc.insulted', lasting: true });
        remember(ctx, PLAYER, { type: 'rude', subject: npc.id, importance: 2, valence: -2, text_key: 'memory.player.was_rude', params: { npc: npc.id } });
        return finish(ctx, 'rude', npc.id, {});
      },
    });

    // Milestones between NPCs become lasting memories.
    api.on('relationships.stage_changed', (ctx, ev) => {
      const { from, to, stage } = ev.payload as { from: string; to: string; stage: string };
      if (from === PLAYER || !ctx.content.get('npc', from)) return;
      const key = stage === 'friend' ? 'memory.npc.became_friends' : stage === 'close_friend' ? 'memory.npc.became_close' : stage === 'enmity' ? 'memory.npc.became_enemies' : stage === 'dislike' ? 'memory.npc.fell_out' : null;
      if (!key) return;
      remember(ctx, from, { type: `bond.${stage}`, subject: to, importance: 6, valence: stage === 'friend' || stage === 'close_friend' ? 3 : -3, text_key: key, params: { other: to }, lasting: true });
    }, { order: 50 });

    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      hourlyLife(ctx, from, to);
    }, { order: 35 });
  },
};
