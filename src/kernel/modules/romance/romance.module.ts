/**
 * Romance module — courtship, consent and boundaries (GDD Part 15, Phase 8).
 * Sole owner of `romances`.
 *
 * Who: only NPCs whose content says they are open to romance (`npc.romance.open`),
 * every one of them explicitly adult (checked when content loads), and only
 * while the world's rules allow it (`rule.romance.enabled`, and a content level
 * above `none`). Someone already partnered with another NPC is not available.
 *
 * Steps: noticed (derived: she is drawn to the player) → courting → dating →
 * partners. Every step is asked, and *she* decides: her affection, attraction,
 * trust and familiarity must reach the step's thresholds, scaled by her pace
 * (slow ×1.3, steady ×1, quick ×0.8; a `slow` boundary adds 0.15), and dating
 * needs time spent together (dates). "Not yet" puts the question aside for
 * days; a clear "no" closes it for a fortnight. Neither costs the player
 * anything but the asking — and the game never offers a way around her answer.
 *
 * Boundaries she states are enforced: `not_at_work` (no flirting or dates
 * while she is on duty), `private` (closeness only when no one else is there),
 * `slow`. Exclusive partners expect to be the only one: seeing someone else
 * erodes their trust daily until they end it.
 *
 * Content level (`rule.romance.content`): `affectionate` allows courting;
 * `romantic` dating, partnership and quiet evenings together; `mature` adds
 * intimacy scenes — which the game presents as a fade to black, never
 * explicitly — between partners, in private, at night, when she is willing.
 *
 * NPC initiative (`rule.romance.npc_initiative`): someone ready to court may
 * ask first; the player can accept or decline freely.
 *
 * Commands  romance.flirt / romance.date { npc, kind } / romance.ask { npc, step } / romance.end
 *           romance.respond { npc, accept } / romance.together { npc }        (player)
 *           romance.step { npc, step }   (modules: stories, after she has said yes in a scene)
 * Queries   romance.state  romance.ready  romance.view  romance.all  romance.content_level
 * Events    romance.changed { npc, from, to, by }  romance.invited { npc }  romance.declined { npc, reason }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef, NpcDef } from '../../content/schema';
import { CONTENT_LEVELS, ROMANCE_STEPS } from '../../content/story-schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
type State = 'none' | 'noticed' | 'courting' | 'dating' | 'partners' | 'declined' | 'ended';
type Step = (typeof ROMANCE_STEPS)[number];
type Level = (typeof CONTENT_LEVELS)[number];
type Row = { npc_id: string; state: State; since: number; dates: number; last_date_day: number | null; cooldown_until: number | null; invited_at: number | null; flirt_day: number | null; flirts: number };
interface Rel { values: Record<'affection' | 'trust' | 'respect' | 'familiarity' | 'attraction', number>; stage: string; met: boolean }

export const THRESHOLDS: Record<Step, { affection: number; attraction: number; trust: number; familiarity: number; dates: number; days: number; level: Level }> = {
  courting: { affection: 30, attraction: 25, trust: 15, familiarity: 25, dates: 0, days: 0, level: 'affectionate' },
  dating: { affection: 50, attraction: 45, trust: 30, familiarity: 40, dates: 2, days: 0, level: 'romantic' },
  partners: { affection: 70, attraction: 60, trust: 50, familiarity: 60, dates: 5, days: 7, level: 'romantic' },
};
const PREVIOUS: Record<Step, State[]> = { courting: ['none', 'noticed'], dating: ['courting'], partners: ['dating'] };
const PACE = { slow: 1.3, steady: 1, quick: 0.8 } as const;
export const DATE_KINDS = {
  walk: { env: ['outdoor'], tags: [] as string[], hours: null as [number, number] | null },
  meal: { env: [], tags: ['food'], hours: null },
  music: { env: [], tags: ['tavern'], hours: null },
  garden: { env: [], tags: ['garden'], hours: null },
  stargaze: { env: ['outdoor'], tags: [], hours: [20, 2] as [number, number] },
  study: { env: [], tags: ['study'], hours: null },
} as const;
type DateKind = keyof typeof DATE_KINDS;

const day = (ctx: QueryContext) => metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
const today = (ctx: QueryContext) => Math.floor(ctx.worldMinute() / day(ctx));
const rowOf = (ctx: QueryContext, npc: string) => ctx.db.get<Row>('SELECT * FROM romances WHERE npc_id = ?', [npc]);
const rel = (ctx: QueryContext, npc: string) => ctx.query<Rel>('relationships.get', { from: npc, to: PLAYER });
const where = (ctx: QueryContext, e: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const activityOf = (ctx: QueryContext, e: string) => ctx.query<{ activityId: string } | null>('activities.current', { entity: e })?.activityId ?? null;
const rule = <T>(ctx: QueryContext, id: string, fallback: T): T => (ctx.content.get('rule', id) ? ctx.query<T>('rules.get', { rule: id }) : fallback);

export function contentLevel(ctx: QueryContext): Level {
  if (!rule(ctx, 'rule.romance.enabled', true)) return 'none';
  return rule<Level>(ctx, 'rule.romance.content', 'romantic');
}
const atLeast = (ctx: QueryContext, l: Level) => CONTENT_LEVELS.indexOf(contentLevel(ctx)) >= CONTENT_LEVELS.indexOf(l);

/** The NPC another NPC is partnered with, if any. */
function npcPartner(ctx: QueryContext, npc: string): string | null {
  return ctx.query<{ other: string; type: string }[]>('relationships.ties', { entity: npc }).find((t) => t.type === 'partner' && !!ctx.content.get('npc', t.other))?.other ?? null;
}
/** Why `npc` is not someone the player can romance (null: she is). */
export function unavailable(ctx: QueryContext, npc: NpcDef | undefined): string | null {
  if (!npc || !npc.romance?.open || !npc.adult || npc.age < 18) return 'romance.not_open';
  if (contentLevel(ctx) === 'none') return 'romance.disabled';
  if (npcPartner(ctx, npc.id)) return 'romance.taken';
  return null;
}

function stateOf(ctx: QueryContext, npc: NpcDef): State {
  const r = rowOf(ctx, npc.id);
  if (r && r.state !== 'none') {
    if (r.state === 'declined' && (r.cooldown_until ?? 0) <= ctx.worldMinute()) return derived(ctx, npc);
    return r.state;
  }
  return derived(ctx, npc);
}
function derived(ctx: QueryContext, npc: NpcDef): State {
  if (unavailable(ctx, npc)) return 'none';
  const v = rel(ctx, npc.id).values;
  return v.attraction >= 15 && v.familiarity >= 20 ? 'noticed' : 'none';
}

/** Would she say yes to `step` now? */
export function ready(ctx: QueryContext, npc: NpcDef, step: Step): boolean {
  if (unavailable(ctx, npc) || !atLeast(ctx, THRESHOLDS[step].level)) return false;
  const s = stateOf(ctx, npc);
  if (!PREVIOUS[step].includes(s)) return false;
  const r = rowOf(ctx, npc.id);
  if (r?.cooldown_until && r.cooldown_until > ctx.worldMinute()) return false;
  const m = PACE[npc.romance!.pace] + (npc.romance!.boundaries.includes('slow') ? 0.15 : 0);
  const t = THRESHOLDS[step];
  const v = rel(ctx, npc.id).values;
  if (v.affection < t.affection * m || v.attraction < t.attraction * m || v.trust < t.trust * m || v.familiarity < t.familiarity * m) return false;
  if ((r?.dates ?? 0) < Math.ceil(t.dates * m)) return false;
  return !(t.days && r && ctx.worldMinute() - r.since < Math.ceil(t.days * m) * day(ctx));
}
/** How close she is to `step`, 0–1 (the weakest of her thresholds). */
function closeness(ctx: QueryContext, npc: NpcDef, step: Step): number {
  const m = PACE[npc.romance?.pace ?? 'steady'];
  const t = THRESHOLDS[step];
  const v = rel(ctx, npc.id).values;
  return Math.max(0, Math.min(1, Math.min(v.affection / (t.affection * m), v.attraction / (t.attraction * m), v.trust / (t.trust * m || 1))));
}

function save(ctx: CommandContext, npc: string, patch: Partial<Row>): void {
  const cur = rowOf(ctx, npc) ?? { npc_id: npc, state: 'none' as State, since: ctx.worldMinute(), dates: 0, last_date_day: null, cooldown_until: null, invited_at: null, flirt_day: null, flirts: 0 };
  const r = { ...cur, ...patch };
  ctx.db.run(`INSERT INTO romances (npc_id, state, since, dates, last_date_day, cooldown_until, invited_at, flirt_day, flirts) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(npc_id) DO UPDATE SET state = excluded.state, since = excluded.since, dates = excluded.dates, last_date_day = excluded.last_date_day,
      cooldown_until = excluded.cooldown_until, invited_at = excluded.invited_at, flirt_day = excluded.flirt_day, flirts = excluded.flirts`,
  [npc, r.state, r.since, r.dates, r.last_date_day, r.cooldown_until, r.invited_at, r.flirt_day, r.flirts]);
}
function become(ctx: CommandContext, npc: NpcDef, to: State, by: 'player' | 'npc' | 'story'): void {
  const from = stateOf(ctx, npc);
  save(ctx, npc.id, { state: to, since: ctx.worldMinute(), invited_at: null, cooldown_until: null });
  if (to === 'partners') ctx.dispatch('relationships.tie', { a: PLAYER, b: npc.id, type: 'partner' });
  if (to === 'ended' || to === 'none') ctx.dispatch('relationships.tie', { a: PLAYER, b: npc.id, type: 'partner', remove: true });
  const lasting = to === 'courting' || to === 'dating' || to === 'partners' || to === 'ended';
  if (lasting) ctx.dispatch('memory.record', { owner: npc.id, type: `romance.${to}`, subject: PLAYER, importance: to === 'courting' ? 5 : 7, valence: to === 'ended' ? -4 : 4, text_key: `memory.npc.romance_${to}`, params: {}, persistence: 'lasting' });
  ctx.emit({ type: 'romance.changed', payload: { npc: npc.id, from, to, by }, entityIds: [PLAYER, npc.id] });
}

/** Common checks for acting on her now: she is here, awake, and not someone the player cannot romance. */
function approach(ctx: QueryContext, npcId: string, opts: { atWork?: boolean } = {}): string | null {
  const npc = ctx.content.get('npc', npcId);
  const bad = unavailable(ctx, npc);
  if (bad) return bad;
  if (where(ctx, npcId) !== where(ctx, PLAYER)) return 'social.not_here';
  const act = activityOf(ctx, npcId);
  if (act === 'activity.sleep') return 'social.asleep';
  if (!ctx.query<boolean>('knowledge.has', { entity: PLAYER, key: `npc.name:${npcId}` })) return 'social.not_introduced';
  if (!opts.atWork && npc!.romance!.boundaries.includes('not_at_work') && act && ctx.content.get('activity', act)?.npc_role === 'obligation') return 'romance.not_at_work';
  return null;
}
/** Anyone else here? Where people live (`housing`), neighbours who are asleep are behind their own doors. */
const othersPresent = (ctx: QueryContext, npc: string) => {
  const loc = where(ctx, PLAYER) ?? '';
  const homes = !!ctx.content.get('location', loc)?.tags.includes('housing');
  return ctx.query<string[]>('world.occupants', { location: loc }).some((e) => e !== PLAYER && e !== npc && !!ctx.content.get('npc', e) && !(homes && activityOf(ctx, e) === 'activity.sleep'));
};

export const romanceModule: GameModule = {
  id: 'romance',
  dependsOn: ['relationships', 'memory', 'knowledge', 'dice', 'activities', 'rules'],
  ownsTables: ['romances'],

  install(api) {
    const npcDef = (id: string) => api.content.get('npc', id);
    api.query('romance.content_level', (ctx) => contentLevel(ctx));
    api.query('romance.state', (ctx, a: { npc: string }) => { const n = npcDef(a.npc); return n ? stateOf(ctx, n) : 'none'; });
    api.query('romance.ready', (ctx, a: { npc: string; step: Step }) => { const n = npcDef(a.npc); return !!n && ready(ctx, n, a.step); });

    /** What the player can see and do — qualitative, never her numbers. */
    api.query('romance.view', (ctx, a: { npc: string }) => {
      const n = npcDef(a.npc);
      if (!n) return null;
      const why = unavailable(ctx, n);
      const s = stateOf(ctx, n);
      const r = rowOf(ctx, n.id);
      const next: Step | null = s === 'none' || s === 'noticed' ? 'courting' : s === 'courting' ? 'dating' : s === 'dating' ? 'partners' : null;
      const c = next && !why ? closeness(ctx, n, next) : 0;
      return {
        npc: n.id, open: !!n.romance?.open, unavailable: why, partner: npcPartner(ctx, n.id), state: s, dates: r?.dates ?? 0,
        invited: !!r?.invited_at && s !== 'courting', next, ready: next ? ready(ctx, n, next) : false,
        warmth: c >= 1 ? 'ready' : c >= 0.75 ? 'close' : c >= 0.4 ? 'warming' : 'distant',
        coolingOff: !!r?.cooldown_until && r.cooldown_until > ctx.worldMinute(),
        boundaries: n.romance?.boundaries ?? [], exclusive: n.romance?.exclusive ?? true, level: contentLevel(ctx),
        datedToday: r?.last_date_day === today(ctx),
      };
    });
    api.query('romance.all', (ctx) => ctx.content.list('npc').filter((n) => n.romance?.open).map((n) => ({ npc: n.id, state: stateOf(ctx, n) })).filter((x) => !['none'].includes(x.state)));

    const npcArg = z.strictObject({ npc: z.string() });

    api.command({
      type: 'romance.flirt', owner: 'romance', schema: npcArg,
      validate(ctx, p) {
        const bad = approach(ctx, p.npc); if (bad) return bad;
        const r = rowOf(ctx, p.npc);
        if (r?.state === 'declined' && (r.cooldown_until ?? 0) > ctx.worldMinute()) return 'romance.she_said_no';
        if (r?.state === 'ended') return 'romance.ended_before';
        return r?.flirt_day === today(ctx) && r.flirts >= 3 ? 'romance.enough_today' : null;
      },
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        const r = rowOf(ctx, n.id);
        const flirts = r?.flirt_day === today(ctx) ? r.flirts : 0;
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: 'cha', skill: 'skill.persuasion', dc: Math.max(6, 12 - n.personality.warmth - (stateOf(ctx, n) === 'none' ? 0 : 1)), label_key: 'romance.check.flirt' });
        const m = 1 / (1 + flirts * 0.6);
        const d = ({ critical_success: { attraction: 6, affection: 2 }, success: { attraction: 4, affection: 1 }, partial: { attraction: 2, affection: 0 }, failure: { attraction: -1, affection: -1 }, critical_failure: { attraction: -2, affection: -3 } } as const)[chk.outcome as 'success']!;
        ctx.dispatch('relationships.adjust', { from: n.id, to: PLAYER, deltas: { attraction: d.attraction > 0 ? Math.round(d.attraction * m * 10) / 10 : d.attraction, affection: d.affection, familiarity: 1 }, reason: 'flirt' });
        save(ctx, n.id, { flirt_day: today(ctx), flirts: flirts + 1 });
        ctx.dispatch('clock.advance', { minutes: 5, reason: 'romance.flirt' });
        return { check: chk, landed: d.attraction > 0, state: stateOf(ctx, n) };
      },
    });

    api.command({
      type: 'romance.ask', owner: 'romance', schema: z.strictObject({ npc: z.string(), step: z.enum(ROMANCE_STEPS) }),
      validate(ctx, p) {
        const bad = approach(ctx, p.npc); if (bad) return bad;
        const n = npcDef(p.npc)!;
        if (!atLeast(ctx, THRESHOLDS[p.step].level)) return 'romance.content_setting';
        if (!PREVIOUS[p.step].includes(stateOf(ctx, n))) return 'romance.not_that_step';
        const r = rowOf(ctx, p.npc);
        return r?.cooldown_until && r.cooldown_until > ctx.worldMinute() ? 'romance.she_said_no' : null;
      },
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        ctx.dispatch('clock.advance', { minutes: 10, reason: 'romance.ask' });
        if (ready(ctx, n, p.step)) {
          become(ctx, n, p.step, 'player');
          return { accepted: true, step: p.step };
        }
        // Not yet (close) or no (far): either way she is heard, and the question rests.
        const near = closeness(ctx, n, p.step) >= 0.75;
        save(ctx, n.id, { state: near ? stateOf(ctx, n) : p.step === 'courting' ? 'declined' : stateOf(ctx, n), cooldown_until: ctx.worldMinute() + (near ? 3 : 14) * day(ctx) });
        ctx.dispatch('memory.record', { owner: n.id, type: 'romance.asked', subject: PLAYER, importance: 3, valence: near ? 1 : 0, text_key: 'memory.npc.romance_asked', params: {}, persistence: 'fading' });
        ctx.emit({ type: 'romance.declined', payload: { npc: n.id, step: p.step, reason: near ? 'not_yet' : 'no' }, entityIds: [PLAYER, n.id] });
        return { accepted: false, step: p.step, answer: near ? 'not_yet' : 'no' };
      },
    });

    api.command({
      type: 'romance.respond', owner: 'romance', schema: z.strictObject({ npc: z.string(), accept: z.boolean() }),
      validate: (ctx, p) => (rowOf(ctx, p.npc)?.invited_at ? approach(ctx, p.npc, { atWork: true }) : 'romance.no_invitation'),
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        if (p.accept) become(ctx, n, 'courting', 'npc');
        else {
          // Declining is always safe: she will not ask again for a month, and holds nothing against the player.
          save(ctx, n.id, { invited_at: null, cooldown_until: ctx.worldMinute() + 30 * day(ctx) });
          ctx.dispatch('memory.record', { owner: n.id, type: 'romance.invitation_declined', subject: PLAYER, importance: 3, valence: 0, text_key: 'memory.npc.invitation_declined', params: {}, persistence: 'fading' });
        }
        return { accepted: p.accept };
      },
    });

    api.command({
      type: 'romance.date', owner: 'romance', schema: z.strictObject({ npc: z.string(), kind: z.enum(Object.keys(DATE_KINDS) as [DateKind, ...DateKind[]]) }),
      validate(ctx, p) {
        if (npcDef(p.npc) && rowOf(ctx, p.npc)?.last_date_day === today(ctx)) return 'romance.dated_today';
        const bad = approach(ctx, p.npc); if (bad) return bad;
        const s = stateOf(ctx, npcDef(p.npc)!);
        if (!['courting', 'dating', 'partners'].includes(s)) return 'romance.not_courting';
        const act = activityOf(ctx, p.npc);
        if (act && ctx.content.get('activity', act)?.npc_role === 'obligation') return 'romance.she_is_busy';
        const loc = ctx.content.get('location', where(ctx, PLAYER) ?? '');
        const k = DATE_KINDS[p.kind];
        if (!loc || (k.env.length && !(k.env as readonly string[]).includes(loc.environment)) || (k.tags.length && !k.tags.some((t) => loc.tags.includes(t)))) return 'romance.not_here_for_that';
        if (k.hours) { const h = ctx.query<{ hour: number }>('clock.now').hour; if (!(h >= k.hours[0] || h < k.hours[1])) return 'romance.not_now_for_that'; }
        return null;
      },
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        const loc = ctx.content.get('location', where(ctx, PLAYER)!)!;
        // She enjoys it more where her interests live.
        const loves = n.interests.flatMap((t) => ctx.content.get('topic', t)?.place_tags ?? []).some((t) => loc.tags.includes(t));
        const chk = ctx.dispatch<{ outcome: string }>('dice.check', { entity: PLAYER, attribute: 'wis', skill: 'skill.insight', dc: loves ? 9 : 11, label_key: 'romance.check.date' });
        const spent = ctx.dispatch<{ minutes: number }>('activities.spend', { activity: 'activity.date', minutes: 120 });
        const g = ({ critical_success: 1.5, success: 1.2, partial: 1, failure: 0.6, critical_failure: 0.3 } as const)[chk.outcome as 'success']! * (loves ? 1.25 : 1);
        ctx.dispatch('relationships.adjust', { from: n.id, to: PLAYER, deltas: { attraction: Math.round(5 * g * 10) / 10, affection: Math.round(4 * g * 10) / 10, trust: Math.round(2 * g * 10) / 10, familiarity: 5 }, reason: `date:${p.kind}` });
        ctx.dispatch('relationships.adjust', { from: PLAYER, to: n.id, deltas: { familiarity: 5, affection: 3 }, reason: `date:${p.kind}` });
        const r = rowOf(ctx, n.id);
        save(ctx, n.id, { dates: (r?.dates ?? 0) + 1, last_date_day: today(ctx) });
        for (const e of [PLAYER, n.id]) {
          const soc = ctx.query<{ id: string; enabled: boolean }[]>('needs.values', { entity: e }).find((x) => x.id === 'need.social');
          if (soc?.enabled) ctx.dispatch('needs.adjust', { entity: e, need: 'need.social', delta: 30, reason: 'date' });
        }
        ctx.dispatch('memory.record', { owner: n.id, type: 'romance.date', subject: PLAYER, importance: (r?.dates ?? 0) === 0 ? 6 : 3, valence: g >= 1 ? 3 : 1, text_key: 'memory.npc.romance_date', params: { kind: p.kind }, persistence: (r?.dates ?? 0) === 0 ? 'lasting' : 'fading' });
        ctx.emit({ type: 'romance.date', payload: { npc: n.id, kind: p.kind, first: (r?.dates ?? 0) === 0, outcome: chk.outcome }, entityIds: [PLAYER, n.id] });
        return { check: chk, minutes: spent.minutes, loved: loves, first: (r?.dates ?? 0) === 0, ready: ready(ctx, n, stateOf(ctx, n) === 'courting' ? 'dating' : 'partners') };
      },
    });

    /** A quiet evening together — and, at the `mature` setting, intimacy, shown as a fade to black. */
    api.command({
      type: 'romance.together', owner: 'romance', schema: npcArg,
      validate(ctx, p) {
        const bad = approach(ctx, p.npc); if (bad) return bad;
        const n = npcDef(p.npc)!;
        if (!atLeast(ctx, 'romantic')) return 'romance.content_setting';
        if (stateOf(ctx, n) !== 'partners') return 'romance.not_partners';
        if (othersPresent(ctx, n.id)) return 'romance.not_private';
        const loc = ctx.content.get('location', where(ctx, PLAYER) ?? '');
        const homeOfHers = ctx.hasQuery('housing.home_of') ? ctx.query<string | null>('housing.home_of', { npc: n.id }) ?? n.home : n.home;
        const yours = ctx.hasQuery('housing.may_rest') && ctx.query<{ allowed: boolean }>('housing.may_rest').allowed;
        if (!loc || (loc.id !== homeOfHers && !yours)) return 'romance.not_home';
        const h = ctx.query<{ hour: number }>('clock.now').hour;
        if (!(h >= 19 || h < 2)) return 'romance.evenings';
        return rowOf(ctx, n.id)?.cooldown_until && rowOf(ctx, n.id)!.cooldown_until! > ctx.worldMinute() ? 'romance.not_tonight' : null;
      },
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        const energy = ctx.query<{ id: string; value: number }[]>('needs.values', { entity: n.id }).find((x) => x.id === 'need.energy')?.value ?? 100;
        const affection = rel(ctx, n.id).values.affection;
        // She says yes or not tonight; "not tonight" is final for tonight.
        if (energy < 20 || affection < 60) {
          save(ctx, n.id, { cooldown_until: ctx.worldMinute() + Math.round(day(ctx) / 2) });
          return { willing: false, mature: false, text_key: 'romance.together.not_tonight' };
        }
        const mature = atLeast(ctx, 'mature');
        ctx.dispatch('activities.spend', { activity: 'activity.date', minutes: 120 });
        ctx.dispatch('relationships.adjust', { from: n.id, to: PLAYER, deltas: { affection: 3, trust: 3, attraction: 2 }, reason: 'together' });
        const soc = ctx.query<{ id: string; enabled: boolean }[]>('needs.values', { entity: PLAYER }).find((x) => x.id === 'need.social');
        if (soc?.enabled) ctx.dispatch('needs.adjust', { entity: PLAYER, need: 'need.social', delta: 40, reason: 'together' });
        ctx.emit({ type: 'romance.together', payload: { npc: n.id, mature }, entityIds: [PLAYER, n.id] });
        // Her own scene, where one is written (`dialogue.intimacy.<name>` at mature, `dialogue.evening.<name>` otherwise).
        const short = n.id.replace(/^npc\./, '').split('_')[0]!;
        const scene = [mature ? `dialogue.intimacy.${short}` : null, `dialogue.evening.${short}`].find((d) => d && ctx.content.get('dialogue', d)) ?? null;
        if (scene && ctx.hasQuery('story.active')) ctx.dispatch('story.scene', { dialogue: scene });
        return { willing: true, mature, scene, text_key: mature ? 'romance.together.mature' : 'romance.together.evening' };
      },
    });

    api.command({
      type: 'romance.end', owner: 'romance', schema: npcArg,
      validate(ctx, p) {
        const n = npcDef(p.npc);
        if (!n) return 'social.unknown_person';
        return ['courting', 'dating', 'partners'].includes(stateOf(ctx, n)) ? null : 'romance.not_courting';
      },
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        const deep = stateOf(ctx, n) !== 'courting';
        ctx.dispatch('relationships.adjust', { from: n.id, to: PLAYER, deltas: { affection: deep ? -15 : -5, trust: deep ? -10 : -3, attraction: -10 }, reason: 'romance_ended' });
        become(ctx, n, 'ended', 'player');
        return null;
      },
    });

    /** A story scene in which she has said yes takes the step (the scene's choice is guarded by `romance_ready`). */
    api.command({
      type: 'romance.step', owner: 'romance', unlogged: true,
      schema: z.strictObject({ npc: z.string(), step: z.enum([...ROMANCE_STEPS, 'end']) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : npcDef(p.npc) ? null : 'social.unknown_person'),
      execute(ctx, p) {
        const n = npcDef(p.npc)!;
        if (p.step === 'end') { if (['courting', 'dating', 'partners'].includes(stateOf(ctx, n))) become(ctx, n, 'ended', 'story'); return null; }
        if (unavailable(ctx, n) || !atLeast(ctx, THRESHOLDS[p.step].level)) return null;
        if (PREVIOUS[p.step].includes(stateOf(ctx, n))) become(ctx, n, p.step, 'story');
        return null;
      },
    });

    // NPC initiative: someone ready to court may ask first (the player decides freely).
    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      if (Math.floor(to / 60) === Math.floor(from / 60) || !rule(ctx, 'rule.romance.npc_initiative', true) || contentLevel(ctx) === 'none') return;
      const here = where(ctx, PLAYER);
      if (!here || (ctx.hasQuery('story.active') && ctx.query('story.active'))) return;
      for (const id of ctx.query<string[]>('world.occupants', { location: here })) {
        const n = npcDef(id);
        if (!n?.romance?.open || n.personality.boldness < 0) continue;
        const r = rowOf(ctx, id);
        if (r?.invited_at || (r?.cooldown_until && r.cooldown_until > ctx.worldMinute()) || activityOf(ctx, id) === 'activity.sleep') continue;
        if (stateOf(ctx, n) !== 'noticed' || !ready(ctx, n, 'courting')) continue;
        if (!ctx.rng('romance').chance(0.15)) continue;
        save(ctx, id, { invited_at: ctx.worldMinute() });
        ctx.emit({ type: 'romance.invited', payload: { npc: id }, entityIds: [PLAYER, id] });
        break;
      }
    }, { order: 80 });

    // Exclusive partners expect to be the only one.
    api.on('time.day_started', (ctx) => {
      const seeing = ctx.db.all<{ npc_id: string }>("SELECT npc_id FROM romances WHERE state IN ('dating', 'partners')").map((r) => r.npc_id);
      if (seeing.length < 2) return;
      for (const id of seeing) {
        const n = npcDef(id);
        if (!n?.romance?.exclusive) continue;
        ctx.dispatch('relationships.adjust', { from: id, to: PLAYER, deltas: { trust: -3, affection: -1 }, reason: 'not_the_only_one' });
        if (!ctx.query<number>('memory.count_since', { owner: id, subject: PLAYER, types: ['romance.not_the_only_one'], since: 0 }))
          ctx.dispatch('memory.record', { owner: id, type: 'romance.not_the_only_one', subject: PLAYER, importance: 7, valence: -4, text_key: 'memory.npc.not_the_only_one', params: {}, persistence: 'lasting' });
        if (rel(ctx, id).values.trust < 15) become(ctx, n, 'ended', 'npc');
      }
    }, { order: 75 });
  },

  verify(ctx) {
    const problems: string[] = [];
    for (const r of ctx.db.all<{ npc_id: string; state: string }>("SELECT npc_id, state FROM romances WHERE state IN ('courting', 'dating', 'partners')")) {
      const n = ctx.content.get('npc', r.npc_id);
      if (n && (!n.adult || n.age < 18)) problems.push(`romance with ${r.npc_id}, who is not an adult`);
    }
    return problems;
  },
};
