import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import { SELF_STUDY_CAP, XP_THRESHOLDS } from '../../src/kernel/core/character-rules';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { AvailableActivity, PerformResult } from '../../src/kernel/modules/activities/activities.module';
import type { CharacterSheet } from '../../src/kernel/modules/character/character.module';
import type { NeedState } from '../../src/kernel/modules/needs/needs.module';
import type { GameModule } from '../../src/kernel/runtime';
import { z } from 'zod';
import { GameSession } from '../../src/kernel/session';
import { HERO, SETUP, newSession, ok } from '../helpers';

const sheet = (s: GameSession) => s.query<CharacterSheet | null>('character.sheet');
const skill = (s: GameSession, id: string) => sheet(s)!.skills.find((k) => k.id === `skill.${id}`)!;
/** Walk to the Vellum Library and wait for it to open (07:00; the world starts at 06:00). */
const toLibrary = (s: GameSession) => { ok(s.dispatch('world.travel', { to: 'location.aetherion.vellum_library' })); ok(s.dispatch('clock.advance', { minutes: 60, reason: 'opening' })); };
const study = (s: GameSession, minutes = 60) => s.dispatch<PerformResult>('activities.perform', { activity: 'activity.study.research', minutes });

/** Lets tests grant experience as a teacher (Phase 5) or a module would. */
const tutor: GameModule = { id: 'tutor', ownsTables: [], install(api) {
  api.command({ type: 'tutor.teach', owner: 'tutor', schema: z.strictObject({ skill: z.string(), xp: z.number(), source: z.enum(['self', 'instruction']) }),
    execute: (ctx, p) => ctx.dispatch('character.practice', { entity: 'player', skill: p.skill, xp: p.xp, source: p.source }) });
} };

describe('character creation', () => {
  it('creates the character with species traits, background skills and stated adulthood', async () => {
    const { session } = await newSession({ character: { ...HERO, species: 'species.veyl', age: 24 } });
    const c = sheet(session)!;
    expect(c).toMatchObject({ name: 'Aster Vale', age: 24, species: { id: 'species.veyl' }, background: { id: 'background.scholars_ward' } });
    expect(c.attributes).toEqual({
      str: { score: 7, modifier: -2 }, dex: { score: 8, modifier: -1 }, con: { score: 14, modifier: 2 },
      int: { score: 15, modifier: 2 }, wis: { score: 15, modifier: 2 }, cha: { score: 8, modifier: -1 },
    });
    expect(skill(session, 'research')).toMatchObject({ level: 1, xp: XP_THRESHOLDS[1] });
    expect(skill(session, 'archery')).toMatchObject({ level: 0, xp: 0 });
    expect(c.skills).toHaveLength(session.runtime.content.list('skill').length);
    expect(session.db.get('SELECT legal_adult, gender FROM characters')).toEqual({ legal_adult: 1, gender: 'female' });
    expect(session.runtime.verify()).toEqual([]);
  });

  it.each([
    [{ age: 17 }, /Age must be between 18/],
    [{ species: 'species.aethari', age: 22 }, /between 25/], // biologically mature at 25: an Aethari of 22 cannot be a player character
    [{ adult: false }, /Invalid/],
    [{ attributes: { ...HERO.attributes, cha: 15 } }, /budget is 25/],
    [{ name: '<b>' }, /Choose a name/],
    [{ species: 'species.dragon' }, /Unknown or unplayable species/],
  ])('refuses %o', async (bad, message) => {
    const { deps } = await newSession();
    expect(() => GameSession.create(deps, { ...SETUP, character: { ...HERO, ...bad } })).toThrow(message);
  });

  it('a world begun without a character (an older save) can create one, exactly once', async () => {
    const { session } = await newSession();
    expect(sheet(session)).toBeNull();
    toLibrary(session);
    expect(session.query<AvailableActivity[]>('activities.available').find((a) => a.id === 'activity.study.research')).toMatchObject({ available: false, reason: { key: 'ui.activity.needs_character' } });
    ok(session.dispatch('character.create', HERO));
    expect(session.dispatch('character.create', HERO)).toMatchObject({ ok: false, error: { message: 'Your character already exists' } });
    expect(session.query<AvailableActivity[]>('activities.available').find((a) => a.id === 'activity.study.research')?.available).toBe(true);
  });
});

describe('checks and practice', () => {
  it('studying rolls a transparent check and turns time into experience scaled by the outcome', async () => {
    const { session } = await newSession({ character: HERO });
    toLibrary(session);
    const rolls: DomainEvent[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => rolls.push(...evs.filter((e) => e.type === 'dice.rolled')));
    const before = skill(session, 'research').xp;
    const out = ok(study(session, 120));
    const check = out.check as { natural: number; attributeModifier: number; skillBonus: number; total: number; dc: number; outcome: keyof typeof mult };
    expect(check).toMatchObject({ attributeModifier: 2, skillBonus: 1, dc: 12 }); // INT 15 → +2; Beginner → +1
    expect(check.total).toBe(check.natural + 3);
    const mult = { critical_success: 1.5, success: 1, partial: 0.6, failure: 0.3, critical_failure: 0.1 } as const;
    expect(out.practice).toMatchObject({ skill: 'skill.research', gained: 10 * 2 * mult[check.outcome] });
    expect(skill(session, 'research').xp).toBeCloseTo(before + 20 * mult[check.outcome], 6);
    expect(out.outcome_key).toBe(`activity.study.research.outcome.${check.outcome}`);
    expect(rolls).toHaveLength(1);
    expect(rolls[0]!.payload).toMatchObject({ entity: 'player', hidden: false, result: { dc: 12, label_key: 'activity.study.research.check' } });
  });

  it('checks are not something the player can roll at will', async () => {
    const { session } = await newSession({ character: HERO });
    expect(session.dispatch('dice.check', { entity: 'player', attribute: 'int', dc: 1, label_key: 'x' })).toMatchObject({ ok: false });
    expect(session.dispatch('character.practice', { entity: 'player', skill: 'skill.research', xp: 999, source: 'instruction' })).toMatchObject({ ok: false });
  });

  it('levels skills up through practice; self-study stops at Proficient, teaching goes further', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [tutor] });
    const improved: unknown[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'character.skill_improved') improved.push(e.payload); });
    ok(session.dispatch('tutor.teach', { skill: 'skill.archery', xp: 250, source: 'self' }));
    expect(skill(session, 'archery')).toMatchObject({ level: 2, xp: 250 });
    expect(improved).toEqual([{ entity: 'player', skill: 'skill.archery', from: 0, to: 2 }]);
    const capped = ok(session.dispatch<{ capped: boolean; level: number }>('tutor.teach', { skill: 'skill.archery', xp: 5000, source: 'self' }));
    expect(capped).toMatchObject({ level: SELF_STUDY_CAP, capped: true });
    expect(skill(session, 'archery').xp).toBe(XP_THRESHOLDS[SELF_STUDY_CAP + 1]! - 1); // experience beyond the cap is not banked
    ok(session.dispatch('tutor.teach', { skill: 'skill.archery', xp: 2000, source: 'instruction' }));
    expect(skill(session, 'archery').level).toBe(5);
    expect(session.runtime.verify()).toEqual([]);
  });

  it('a critical failure causes the activity’s mishap', async () => {
    const hopeless: RawPack = {
      origin: 'test:hopeless', manifest: { mod_id: 'hopeless', name: 'H', version: '1.0.0', author: 't', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
      files: [{ path: 'a.json', data: { type: 'activity', definitions: [{ id: 'activity.test.hopeless', name_key: 'activity.wait.name', done_key: 'activity.wait.done', location_tags: ['study'], durations: [10],
        check: { attribute: 'str', dc: 40, label_key: 'activity.wait.name' }, mishap: { need_deltas: { 'need.energy': -8 }, text_key: 'activity.wait.name' } }] } }],
    };
    const { session } = await newSession({ character: HERO, extraPacks: [hopeless] });
    toLibrary(session);
    let mishaps = 0;
    for (let i = 0; i < 8; i++) {
      const energy = session.query<NeedState[]>('needs.of').find((n) => n.id === 'need.energy')!.value;
      const out = ok(session.dispatch<PerformResult>('activities.perform', { activity: 'activity.test.hopeless', minutes: 10 }));
      const outcome = (out.check as { outcome: string }).outcome;
      expect(['critical_failure', 'failure']).toContain(outcome); // margin ≤ −21; only a natural 20 lifts it one band
      if (outcome === 'critical_failure') {
        mishaps++;
        expect(out.mishap_key).toBe('activity.wait.name');
        expect(session.query<NeedState[]>('needs.of').find((n) => n.id === 'need.energy')!.value).toBeLessThan(energy - 7);
      }
    }
    expect(mishaps).toBeGreaterThan(0);
  });
});

describe('species traits in play', () => {
  it('a Veyl grows thirsty faster than a human', async () => {
    const hyd = async (species: string, age: number) => {
      const { session } = await newSession({ character: { ...HERO, species, age } });
      ok(session.dispatch('clock.advance', { minutes: 60, reason: 't' }));
      return session.query<NeedState[]>('needs.of').find((n) => n.id === 'need.hydration')!.value;
    };
    expect(await hyd('species.human', 19)).toBeCloseTo(85 - 6.5, 6);
    expect(await hyd('species.veyl', 24)).toBeCloseTo(85 - 6.5 * 1.3, 6);
  });

  it('cold that tires a human does not trouble a Veyl', async () => {
    const chilly: RawPack = {
      origin: 'test:chilly', manifest: { mod_id: 'chilly', name: 'C', version: '1.0.0', author: 't', game_version: '*', load_order: 200,
        dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['climate.veyra_highlands'] } },
      files: [{ path: 'c.json', data: { type: 'climate', definitions: [{ id: 'climate.veyra_highlands', name_key: 'climate.veyra_highlands.name', persistence: 0,
        seasons: Object.fromEntries(['kindling', 'highsun', 'emberfall', 'stillfrost'].map((s) => [`season.${s}`, { temp_mean: 3, temp_range: 0, diurnal: 0, weather: { 'weather.overcast': 1 } }])) }] } }],
    };
    const exposure = async (species: string, age: number) => {
      const { session } = await newSession({ calm: false, extraPacks: [chilly], character: { ...HERO, species, age } });
      return session.query<Record<string, number>>('weather.exposure', { entity: 'player' }); // at the Lantern Gate, outdoors, 2 °C (3 − 1 overcast)
    };
    expect(await exposure('species.human', 19)).toEqual({ 'need.energy': -2 }); // cold band
    expect(await exposure('species.veyl', 24)).toEqual({}); // feels 8 °C: mild
  });
});
