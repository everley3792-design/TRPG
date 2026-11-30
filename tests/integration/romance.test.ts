import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, loadContent, newSession, ok } from '../helpers';
import { advance, L, meet, play, sys, travel, until, where } from '../play';

const THEA = 'npc.serena_vesper'; // quick, not exclusive
const TAMSIN = 'npc.agnes_moreau'; // not at work
const NELL = 'npc.chloe_sterling'; // quick, not exclusive
const ISAURA = 'npc.kyra_vance'; // exclusive
const YSOLDE = 'npc.auntie_huang'; // the South Hall warden
type Vars = Record<'affection' | 'trust' | 'familiarity' | 'attraction' | 'respect', number>;
type View = { state: string; warmth: string; ready: boolean; next: string | null; unavailable: string | null; invited: boolean; coolingOff: boolean; boundaries: string[]; dates: number; level: string };
const session = async (seed: string, rules: Record<string, unknown> = {}, story = false) => {
  const s = (await newSession({ seed, character: HERO, story })).session;
  for (const [rule, value] of Object.entries(rules)) sys(s, 'rules.set', { rule, value });
  return s;
};
const warm = (s: GameSession, npc: string, deltas: Partial<Vars>) => sys(s, 'relationships.adjust', { from: npc, to: 'player', deltas, reason: 'test' });
const view = (s: GameSession, npc: string) => s.query<View>('romance.view', { npc });
const state = (s: GameSession, npc: string) => s.query<string>('romance.state', { npc });
const err = (r: { ok: boolean; error?: { message: string } }) => (!r.ok && r.error!.message) || null;
const introduce = (s: GameSession, npc: string) => sys(s, 'story.apply', { effects: [{ meet: npc }] });
/** Be with her somewhere she is free (awake and not on duty). */
function withHer(s: GameSession, npc: string): void {
  for (let i = 0; i < 72; i++) {
    meet(s, npc);
    const act = s.query<{ activityId: string } | null>('activities.current', { entity: npc })?.activityId;
    if (act && !['activity.npc.work', 'activity.npc.study', 'activity.sleep'].includes(act)) return;
    advance(s, 60);
  }
  throw new Error(`${npc} was never free`);
}
const day = 24 * 60;
const content = loadContent();

describe('romance: she decides', () => {
  it('asked too soon she says no, and the question rests; when she is ready the scene lets her say yes', async () => {
    const s = await session('thea');
    withHer(s, THEA); introduce(s, THEA);
    expect(state(s, THEA)).toBe('none');
    expect(view(s, THEA).warmth).toBe('distant');
    const r = ok(s.dispatch<{ accepted: boolean; answer: string }>('romance.ask', { npc: THEA, step: 'courting' }));
    expect(r).toMatchObject({ accepted: false, answer: 'no' });
    expect(state(s, THEA)).toBe('declined');
    expect(err(s.dispatch('romance.flirt', { npc: THEA }))).toBe('romance.she_said_no'); // no wearing her down
    expect(s.dispatch('romance.ask', { npc: THEA, step: 'courting' }).ok).toBe(false);
    advance(s, 15 * day); // a fortnight on, the question is closed and life goes on
    expect(state(s, THEA)).not.toBe('declined');
    // Time together: she comes to like and be drawn to the player (quick pace: ×0.8 thresholds).
    warm(s, THEA, { affection: 30, attraction: 25, trust: 15, familiarity: 30 });
    expect(state(s, THEA)).toBe('noticed');
    expect(view(s, THEA)).toMatchObject({ next: 'courting', ready: true, warmth: 'ready' });
    withHer(s, THEA);
    const offers = s.query<{ dialogue: string }[]>('story.offers', { npc: THEA }).map((o) => o.dialogue);
    expect(offers).toContain('dialogue.romance.serena.spark');
    ok(s.dispatch('story.start', { dialogue: 'dialogue.romance.serena.spark' }));
    expect(play(s, ['warm'])).toEqual(['warm']);
    expect(s.query('story.seen', { key: 'dialogue.romance.serena.spark:yes' })).toBe(1);
    expect(state(s, THEA)).toBe('courting');
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.romance_courting');
    expect(s.query<{ type: string }[]>('memory.of', { owner: THEA, subject: 'player' }).map((m) => m.type)).toContain('romance.courting');
    expect(s.runtime.verify()).toEqual([]);
  });

  it('the same scene, when she is not ready, is a kind "not yet" — and nothing changes', async () => {
    const s = await session('thea-not-yet');
    withHer(s, THEA); introduce(s, THEA);
    warm(s, THEA, { attraction: 16, familiarity: 22 }); // drawn, but not fond enough yet
    expect(state(s, THEA)).toBe('noticed');
    withHer(s, THEA);
    ok(s.dispatch('story.start', { dialogue: 'dialogue.romance.serena.spark' }));
    play(s, ['warm']);
    expect(s.query('story.seen', { key: 'dialogue.romance.serena.spark:notyet' })).toBe(1);
    expect(state(s, THEA)).toBe('noticed');
  });

  it('dating needs time spent together; partners need more, and days; dates have places, and once a day', async () => {
    const s = await session('dating');
    withHer(s, NELL); introduce(s, NELL);
    warm(s, NELL, { affection: 60, attraction: 55, trust: 45, familiarity: 55 });
    ok(s.dispatch('romance.ask', { npc: NELL, step: 'courting' }));
    expect(state(s, NELL)).toBe('courting');
    // Fond enough, but they have never been out together: not yet (close, so it rests three days, not fourteen).
    const r = ok(s.dispatch<{ accepted: boolean; answer: string }>('romance.ask', { npc: NELL, step: 'dating' }));
    expect(r).toMatchObject({ accepted: false, answer: 'not_yet' });
    expect(state(s, NELL)).toBe('courting');
    advance(s, 3 * day + 60);
    let dates = 0;
    for (let d = 0; d < 6 && dates < 2; d++) {
      withHer(s, NELL);
      const here = content.get('location', where(s, 'player')!);
      const kind = here?.tags.includes('tavern') ? 'music' : here?.tags.includes('food') ? 'meal' : here?.environment === 'outdoor' ? 'walk' : null;
      if (!kind) { advance(s, 60); continue; }
      expect(err(s.dispatch('romance.date', { npc: NELL, kind: 'study' }))).toBe('romance.not_here_for_that');
      const res = s.dispatch<{ minutes: number; first: boolean }>('romance.date', { npc: NELL, kind });
      if (!res.ok) { advance(s, 60); continue; }
      expect(res.result.minutes).toBe(120);
      expect(res.result.first).toBe(dates === 0);
      dates++;
      expect(err(s.dispatch('romance.date', { npc: NELL, kind }))).toBe('romance.dated_today');
      advance(s, day - 180);
    }
    expect(dates).toBe(2);
    expect(view(s, NELL).dates).toBe(2);
    withHer(s, NELL);
    ok(s.dispatch('romance.ask', { npc: NELL, step: 'dating' }));
    expect(state(s, NELL)).toBe('dating');
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toEqual(expect.arrayContaining(['chronicle.first_date', 'chronicle.romance_dating']));
    // Partners: closer still, five dates (quick ×0.8 → four), and a week together.
    warm(s, NELL, { affection: 20, attraction: 15, trust: 15, familiarity: 15 });
    const early = ok(s.dispatch<{ accepted: boolean }>('romance.ask', { npc: NELL, step: 'partners' }));
    expect(early.accepted).toBe(false);
    expect(state(s, NELL)).toBe('dating');
    expect(s.runtime.verify()).toEqual([]);
  });

  it('she can ask first, and the player can say no freely: no penalty, no asking again for a month', async () => {
    const s = await session('initiative');
    withHer(s, NELL); introduce(s, NELL);
    warm(s, NELL, { affection: 35, attraction: 30, trust: 20, familiarity: 35 });
    const aff = () => s.query<{ values: Vars }>('relationships.get', { from: NELL, to: 'player' }).values.affection;
    for (let h = 0; h < 200 && !view(s, NELL).invited; h++) { if (where(s, NELL) !== where(s, 'player')) withHer(s, NELL); advance(s, 60); }
    expect(view(s, NELL).invited).toBe(true);
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.romance_invited');
    const before = aff();
    withHer(s, NELL);
    ok(s.dispatch('romance.respond', { npc: NELL, accept: false }));
    expect(aff()).toBeGreaterThanOrEqual(before - 1); // no punishment for no (only her ordinary drift)
    expect(view(s, NELL).invited).toBe(false);
    expect(view(s, NELL).coolingOff).toBe(true);
    expect(state(s, NELL)).toBe('noticed');
    // With the rule off, no one asks.
    const q = await session('no-initiative', { 'rule.romance.npc_initiative': false });
    withHer(q, NELL); introduce(q, NELL);
    warm(q, NELL, { affection: 35, attraction: 30, trust: 20, familiarity: 35 });
    for (let h = 0; h < 120; h++) { if (where(q, NELL) !== where(q, 'player')) withHer(q, NELL); advance(q, 60); }
    expect(view(q, NELL).invited).toBe(false);
  }, 60_000);
});

describe('romance: boundaries and who is never romanceable', () => {
  it('not while she is working, if she has said so', async () => {
    const s = await session('at-work');
    for (let i = 0; i < 72; i++) {
      meet(s, TAMSIN);
      if (s.query<{ activityId: string }>('activities.current', { entity: TAMSIN })?.activityId === 'activity.npc.work') break;
      advance(s, 60);
    }
    introduce(s, TAMSIN);
    expect(view(s, TAMSIN).boundaries).toContain('not_at_work');
    expect(err(s.dispatch('romance.flirt', { npc: TAMSIN }))).toBe('romance.not_at_work');
  });

  it('the hall warden, an authority over students, is never open to romance; nor is anyone when romance is off', async () => {
    const s = await session('ysolde');
    withHer(s, YSOLDE); introduce(s, YSOLDE);
    warm(s, YSOLDE, { affection: 80, attraction: 80, trust: 80, familiarity: 80 });
    expect(view(s, YSOLDE).unavailable).toBe('romance.not_open');
    expect(state(s, YSOLDE)).toBe('none');
    expect(err(s.dispatch('romance.ask', { npc: YSOLDE, step: 'courting' }))).toBe('romance.not_open');
    const off = await session('off', { 'rule.romance.enabled': false });
    withHer(off, THEA); introduce(off, THEA);
    warm(off, THEA, { affection: 80, attraction: 80, trust: 80, familiarity: 80 });
    expect(off.query('romance.content_level')).toBe('none');
    expect(state(off, THEA)).toBe('none');
    expect(err(off.dispatch('romance.flirt', { npc: THEA }))).toBe('romance.disabled');
    expect(off.query<{ dialogue: string }[]>('story.offers', { npc: THEA }).map((o) => o.dialogue).filter((d) => d.startsWith('dialogue.romance'))).toEqual([]);
  });

  it('the content setting caps how far it goes: "affectionate" allows courting, not dating', async () => {
    const s = await session('affectionate', { 'rule.romance.content': 'affectionate' });
    withHer(s, NELL); introduce(s, NELL);
    warm(s, NELL, { affection: 90, attraction: 90, trust: 90, familiarity: 90 });
    ok(s.dispatch('romance.ask', { npc: NELL, step: 'courting' }));
    expect(state(s, NELL)).toBe('courting');
    expect(err(s.dispatch('romance.ask', { npc: NELL, step: 'dating' }))).toBe('romance.content_setting');
    expect(s.query<{ dialogue: string }[]>('story.offers', { npc: NELL }).map((o) => o.dialogue)).not.toContain('dialogue.romance.chloe.confess');
  });

  it('exclusive partners expect to be the only one', async () => {
    const s = await session('two-timing');
    for (const n of [ISAURA, NELL]) {
      withHer(s, n); introduce(s, n);
      warm(s, n, { affection: 90, attraction: 90, trust: 70, familiarity: 90 });
      sys(s, 'romance.step', { npc: n, step: 'courting' });
      sys(s, 'romance.step', { npc: n, step: 'dating' });
    }
    expect(state(s, ISAURA)).toBe('dating');
    const trust = () => s.query<{ values: Vars }>('relationships.get', { from: ISAURA, to: 'player' }).values.trust;
    const t0 = trust();
    advance(s, 3 * day);
    expect(trust()).toBeLessThan(t0); // Kyra is exclusive; Chloe is not
    expect(s.query<{ type: string }[]>('memory.of', { owner: ISAURA, subject: 'player' }).map((m) => m.type)).toContain('romance.not_the_only_one');
    expect(s.query<{ type: string }[]>('memory.of', { owner: NELL, subject: 'player' }).map((m) => m.type)).not.toContain('romance.not_the_only_one');
    for (let d = 0; d < 40 && state(s, ISAURA) === 'dating'; d++) advance(s, day);
    expect(state(s, ISAURA)).toBe('ended');
    expect(state(s, NELL)).toBe('dating');
  }, 60_000);
});

describe('romance: partners and quiet evenings', () => {
  it('together only in private, at home, in the evening; "mature" fades to black, and she can always say not tonight', async () => {
    for (const level of ['romantic', 'mature'] as const) {
      const s = await session(`together-${level}`, { 'rule.romance.content': level });
      withHer(s, NELL); introduce(s, NELL);
      warm(s, NELL, { affection: 90, attraction: 90, trust: 80, familiarity: 90 });
      for (const step of ['courting', 'dating', 'partners'] as const) sys(s, 'romance.step', { npc: NELL, step });
      expect(state(s, NELL)).toBe('partners');
      expect(s.query<{ other: string; type: string }[]>('relationships.ties', { entity: 'player' })).toEqual(expect.arrayContaining([expect.objectContaining({ other: NELL, type: 'partner' })]));
      // Not in public, not at noon.
      withHer(s, NELL);
      const midday = s.dispatch('romance.together', { npc: NELL });
      expect(midday.ok).toBe(false);
      // A home of your own; walk there together in the evening.
      sys(s, 'inventory.adjust_money', { entity: 'player', delta: 7_000_000, reason: 'test' });
      travel(s, 'lake.manor');
      ok(s.dispatch('housing.buy', { residence: 'residence.lake_manor' }));
      until(s, 18);
      withHer(s, NELL);
      for (const n of s.query<{ id: string }[]>('needs.values', { entity: NELL })) sys(s, 'needs.adjust', { entity: NELL, need: n.id, delta: 100, reason: 'test' }); // fresh for the ride
      ok(s.dispatch('party.invite', { npc: NELL }));
      travel(s, 'lake.manor');
      const hour = s.query<{ hour: number }>('clock.now').hour;
      if (hour < 20 && hour >= 6) until(s, 20); // (a long ride may already have brought the evening)
      expect(where(s, NELL)).toBe(L('lake.manor'));
      const r = ok(s.dispatch<{ willing: boolean; mature: boolean; text_key: string; scene: string | null }>('romance.together', { npc: NELL }));
      expect(r).toMatchObject({ willing: true, mature: level === 'mature', text_key: level === 'mature' ? 'romance.together.mature' : 'romance.together.evening' });
      // Her own scene opens: a quiet evening, or at the mature setting the intimacy scene with its consent beat; answer it.
      const scene = level === 'mature' ? 'dialogue.intimacy.chloe' : 'dialogue.evening.chloe';
      expect(r.scene).toBe(scene);
      expect(s.query<{ dialogue: string } | null>('story.active')?.dialogue).toBe(scene);
      play(s, ['yes']);
      expect(s.query('story.active')).toBeNull();
      // Another night, worn out, she says not tonight — and that is the end of it for tonight.
      advance(s, day - 120);
      until(s, 20);
      sys(s, 'world.place', { entity: NELL, location: L('lake.manor') });
      sys(s, 'activities.set', { entity: NELL, activity: 'activity.npc.leisure' }); // up, but done in
      sys(s, 'needs.adjust', { entity: NELL, need: 'need.energy', delta: -100, reason: 'test' });
      const tired = ok(s.dispatch<{ willing: boolean; text_key: string }>('romance.together', { npc: NELL }));
      expect(tired).toMatchObject({ willing: false, text_key: 'romance.together.not_tonight' });
      expect(err(s.dispatch('romance.together', { npc: NELL }))).toBe('romance.not_tonight');
      expect(s.runtime.verify()).toEqual([]);
    }
  }, 60_000);

  it('ending it is always possible, and stays ended', async () => {
    const s = await session('end');
    withHer(s, NELL); introduce(s, NELL);
    warm(s, NELL, { affection: 80, attraction: 80, trust: 60, familiarity: 80 });
    sys(s, 'romance.step', { npc: NELL, step: 'courting' });
    ok(s.dispatch('romance.end', { npc: NELL }));
    expect(state(s, NELL)).toBe('ended');
    expect(err(s.dispatch('romance.flirt', { npc: NELL }))).toBe('romance.ended_before');
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toContain('chronicle.romance_ended');
  });
});

describe('romance among the townsfolk', () => {
  it('over a season some adults pair off; partners leave the player\'s romance to them', async () => {
    const s = await session('couples');
    for (let d = 0; d < 60; d++) advance(s, day);
    const npcs = content.list('npc').map((n) => n.id);
    const couples = new Set<string>();
    for (const id of npcs) for (const t of s.query<{ other: string; type: string }[]>('relationships.ties', { entity: id })) if (t.type === 'partner' && t.other !== 'player') couples.add([id, t.other].sort().join('+'));
    // Couples are mutual, between adults, and someone partnered is "taken" for the player.
    for (const c of couples) {
      const [a, b] = c.split('+') as [string, string];
      expect(s.query<{ other: string; type: string }[]>('relationships.ties', { entity: b }).some((t) => t.other === a && t.type === 'partner')).toBe(true);
      for (const n of [a, b]) {
        const v = view(s, n);
        if (v?.unavailable !== 'romance.not_open') expect(v.unavailable).toBe('romance.taken');
      }
    }
    expect(s.runtime.verify()).toEqual([]);
  }, 120_000);
});
