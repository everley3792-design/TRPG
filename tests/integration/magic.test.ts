import { describe, expect, it } from 'vitest';
import type { CombatView } from '../../src/kernel/modules/combat/combat.module';
import type { SpellView } from '../../src/kernel/modules/magic/magic.module';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { advance, play, sys, travel, until } from '../play';

type State = { mp: number; maxMp: number; corruption: number; concentration: string | null; known: SpellView[] };
const session = async (seed: string) => (await newSession({ seed, character: HERO })).session;
const state = (s: GameSession) => s.query<State>('magic.state');
const learn = (s: GameSession, ...spells: string[]) => sys(s, 'story.apply', { effects: spells.map((x) => ({ learn: `spell:spell.${x}` })) });
const conditions = (s: GameSession) => s.query<{ def: { id: string } }[]>('conditions.of', { entity: 'player' }).map((c) => c.def.id);
const err = (r: { ok: boolean; error?: { message: string } }) => (!r.ok && r.error!.message) || null;
const view = (s: GameSession) => s.query<CombatView | null>('combat.view')!;

describe('magic: the wellspring', () => {
  it('full to begin with; scales with level and the best of INT/WIS/CHA; spent by casting; empties into exhaustion; refills faster asleep', async () => {
    const s = await session('mana');
    const st = state(s);
    expect(st.maxMp).toBe(4 + 2 * 1 + 2 * 2); // level 1, INT 15 (+2)
    expect(st.mp).toBe(st.maxMp);
    learn(s, 'mage_light');
    let casts = 0;
    for (let i = 0; i < 40; i++) {
      const r = s.dispatch<{ strength: number }>('magic.cast', { spell: 'spell.mage_light' });
      if (!r.ok) { expect(r.error.message).toBe('magic.no_mana'); break; }
      casts++;
    }
    expect(casts).toBeGreaterThanOrEqual(st.maxMp - 3); // 1 mana each; a critical failure also burns some (backlash)
    expect(state(s).mp).toBe(0);
    expect(conditions(s)).toContain('condition.mana_exhausted');
    advance(s, 60); // awake: 1 an hour
    expect(state(s).mp).toBe(1);
    travel(s, 'campus.north_dorm');
    sys(s, 'needs.adjust', { entity: 'player', need: 'need.sleep', delta: -50, reason: 'a long day' }); // it is morning in a new world: be tired
    ok(s.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 }));
    expect(state(s).mp).toBeGreaterThanOrEqual(7); // asleep: 3 an hour
    expect(conditions(s)).not.toContain('condition.mana_exhausted'); // a quarter full again
    expect(s.runtime.verify()).toEqual([]);
  });

  it('refuses what cannot be cast: unknown, combat-only outside a fight, missing components', async () => {
    const s = await session('refuse');
    expect(err(s.dispatch('magic.cast', { spell: 'spell.mage_light' }))).toBe('magic.not_known');
    learn(s, 'arcane_bolt', 'call_familiar', 'mend_wounds');
    expect(err(s.dispatch('magic.cast', { spell: 'spell.arcane_bolt' }))).toBe('magic.only_in_combat');
    sys(s, 'combat.start', { encounter: 'encounter.yard_construct' });
    if (s.query('combat.active') && view(s).playerTurn) expect(err(s.dispatch('combat.act', { action: 'cast', spell: 'spell.call_familiar' }))).toBe('magic.no_components');
  });
});

describe('magic: learning', () => {
  it('attending the first Foundations class teaches mage-light and arcane bolt (a core hook), once', async () => {
    const s = await session('class');
    ok(s.dispatch('academy.enroll', { course: 'course.aether_basics' }));
    const known = () => state(s).known.map((k) => k.id);
    for (let d = 0; d < 8 && !known().includes('spell.arcane_bolt'); d++) {
      until(s, 8);
      const c = s.query<{ id: string; sessions: { weekday: string; from: number }[] }[]>('academy.courses').find((x) => x.id === 'course.aether_basics');
      travel(s, 'campus.lecture_hall');
      for (let h = 0; h < 10 && !known().includes('spell.arcane_bolt'); h++) { s.dispatch('academy.attend', { course: 'course.aether_basics' }); advance(s, 60); }
      expect(c).toBeTruthy();
      travel(s, 'campus.north_dorm'); ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true }));
    }
    expect(known()).toEqual(expect.arrayContaining(['spell.mage_light', 'spell.arcane_bolt']));
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((c) => c.text_key)).toContain('hook.core.learn_aether_basics');
    expect(s.query('hooks.state', { hook: 'hook.core.learn_aether_basics' })).toMatchObject({ fired: 1 });
  });

  it('a book teaches by study (a check, time, retry); too advanced or missing the basics, it waits', async () => {
    const s = await session('books');
    sys(s, 'inventory.give', { entity: 'player', item: 'item.veil_handbook', quantity: 1 });
    sys(s, 'inventory.give', { entity: 'player', item: 'item.familiar_contracts', quantity: 1 });
    sys(s, 'inventory.give', { entity: 'player', item: 'item.advanced_aether', quantity: 1 });
    const books = () => Object.fromEntries(s.query<{ item: string; reason: string | null }[]>('magic.books').map((b) => [b.item, b.reason]));
    expect(books()).toEqual({ 'item.veil_handbook': null, 'item.familiar_contracts': 'magic.too_advanced', 'item.advanced_aether': 'magic.too_advanced' }); // skill first, then the spells it builds on
    const t0 = s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch;
    let tries = 0;
    while (books()['item.veil_handbook'] === null && tries < 12) { ok(s.dispatch('magic.study', { item: 'item.veil_handbook' })); tries++; }
    expect(state(s).known.map((k) => k.id)).toContain('spell.veil');
    expect(books()['item.veil_handbook']).toBe('magic.already_known');
    expect(s.query<{ minuteOfEpoch: number }>('clock.now').minuteOfEpoch - t0).toBeGreaterThanOrEqual(90 * tries); // 90 minutes a sitting
    sys(s, 'character.practice', { entity: 'player', skill: 'skill.arcane_theory', xp: 2000, source: 'instruction' }); // skilled enough now
    expect(books()['item.advanced_aether']).toBe('magic.needs_basics'); // …but Arcane Volley builds on Arcane Bolt
    learn(s, 'arcane_bolt');
    expect(books()['item.advanced_aether']).toBeNull();
  });
});

describe('magic in a fight', () => {
  it('cast: the shaping check is shown, mana is spent, a bolt hurts; at an aether place the shaping is helped', async () => {
    const s = await session('bolt');
    learn(s, 'arcane_bolt');
    travel(s, 'campus.forbidden_stacks');
    sys(s, 'combat.start', { encounter: 'encounter.yard_construct' });
    const mp0 = state(s).mp;
    for (let guard = 0; guard < 10 && !view(s).playerTurn && s.query('combat.active'); guard++) ok(s.dispatch('combat.act', { action: 'defend' }));
    const target = view(s).state.combatants.find((c) => c.side === 'enemy')!.id;
    ok(s.dispatch('combat.act', { action: 'cast', spell: 'spell.arcane_bolt', target }));
    const cast = view(s).state.log.find((l) => l.text_key === 'combat.log.cast.you' || l.text_key === 'combat.log.fizzle.you')!;
    expect(cast).toBeTruthy();
    expect(cast.check!.modifiers.map((m) => m.source)).toContain('magic.env.place');
    expect(state(s).mp).toBeLessThan(mp0);
    if (cast.text_key === 'combat.log.cast.you') expect(view(s).state.log.some((l) => l.text_key === 'combat.log.spell_hit.you')).toBe(true);
    play(s);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('a familiar answers the call (the mote is spent) and fights beside you, then is gone', async () => {
    const s = await session('familiar');
    learn(s, 'call_familiar');
    sys(s, 'inventory.give', { entity: 'player', item: 'item.aether_shard', quantity: 5 });
    sys(s, 'combat.start', { encounter: 'encounter.drain_lurker' });
    let summoned = false;
    for (let guard = 0; guard < 6 && !summoned && s.query('combat.active'); guard++) {
      if (!view(s).playerTurn) break;
      const r = s.dispatch('combat.act', { action: 'cast', spell: 'spell.call_familiar' });
      if (!r.ok) break;
      summoned = view(s).state.combatants.some((c) => c.summoned);
    }
    expect(summoned).toBe(true);
    expect(s.query<number>('inventory.count', { entity: 'player', item: 'item.aether_shard' })).toBeLessThan(5);
    play(s);
    const st = view(s).state;
    const fam = st.combatants.find((c) => c.summoned)!;
    expect(fam.enemy).toBe('enemy.aether_familiar');
    expect(st.log.some((l) => l.actor === fam.id)).toBe(true); // it took turns
    expect(s.runtime.verify()).toEqual([]);
  });

  it('a held ward is one at a time and breaks on a failed concentration check; state stays consistent over many fights', async () => {
    const s = await session('ward');
    learn(s, 'arcane_ward', 'arcane_bolt');
    for (let fight = 0; fight < 6; fight++) {
      sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
      sys(s, 'magic.restore', { amount: 50 });
      sys(s, 'combat.start', { encounter: 'encounter.drain_lurker' });
      for (let guard = 0; guard < 40 && s.query('combat.active'); guard++) {
        const v = view(s);
        if (!v.playerTurn) break;
        const me = v.state.combatants.find((c) => c.id === 'player')!;
        if (me.concentration) {
          const holder = v.state.combatants.find((c) => c.id === me.concentration!.on)!;
          expect(holder.conditions.map((c) => c.id)).toContain(me.concentration.condition); // held means present
        }
        const warded = me.conditions.some((c) => c.id === 'condition.arcane_ward');
        const foe = v.state.combatants.find((c) => c.side === 'enemy' && c.out === 'no');
        const r = !warded && state(s).mp >= 3 ? s.dispatch('combat.act', { action: 'cast', spell: 'spell.arcane_ward' }) : s.dispatch('combat.act', { action: 'attack', target: foe!.id });
        if (!r.ok) ok(s.dispatch('combat.act', { action: 'defend' }));
      }
      play(s);
    }
    expect(s.runtime.verify()).toEqual([]);
  }, 30_000);

  it('necromancy marks the caster: corruption rises, and at five the pallor sets in', async () => {
    const s = await session('necro');
    learn(s, 'grave_drain');
    for (let fight = 0; fight < 30 && state(s).corruption < 5; fight++) {
      sys(s, 'character.set_vitals', { entity: 'player', hp: 99, sp: 99 });
      sys(s, 'combat.start', { encounter: 'encounter.yard_construct' });
      for (let guard = 0; guard < 30 && s.query('combat.active') && state(s).corruption < 5; guard++) {
        const v = view(s);
        if (!v.playerTurn) break;
        sys(s, 'magic.restore', { amount: 10 });
        const foe = v.state.combatants.find((c) => c.side === 'enemy' && c.out === 'no')!;
        ok(s.dispatch('combat.act', { action: 'cast', spell: 'spell.grave_drain', target: foe.id }));
      }
      play(s);
    }
    expect(state(s).corruption).toBeGreaterThanOrEqual(5);
    expect(conditions(s)).toContain('condition.pallor');
    advance(s, 8 * 24 * 60); // a week: it fades by one, and the mark lifts below five
    expect(state(s).corruption).toBeLessThan(5 + 1);
    if (state(s).corruption < 5) expect(conditions(s)).not.toContain('condition.pallor');
  }, 30_000);
});
