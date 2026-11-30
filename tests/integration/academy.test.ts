import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok, testPack } from '../helpers';
import type { RawPack } from '../../src/kernel/content/registry';
import { advance, L, play, sys, travel, until } from '../play';

type Course = { id: string; status: string | null; attended: number; grade: string | null };
const courses = (s: GameSession) => s.query<Course[]>('academy.courses');
const course = (s: GameSession, id: string) => courses(s).find((c) => c.id === id)!;
const rep = (s: GameSession, f: string) => s.query<number>('factions.reputation', { faction: f });
const xp = (s: GameSession, skill: string) => s.query<{ skills: { id: string; xp: number; level: number }[] }>('character.sheet').skills.find((x) => x.id === skill)!;
const session = async (seed = 'academy', story = false) => (await newSession({ seed, character: HERO, story, extraPacks: [testPack, qualPack] })).session;
/** A one-course qualification, so that passing one exam can be seen to award it. */
const qualPack: RawPack = {
  origin: 'test:qual',
  manifest: { mod_id: 'qual', name: 'Qual', version: '1.0.0', author: 'tests', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
  files: [{ path: 'q.json', data: { type: 'qualification', definitions: [{ id: 'qualification.test_history', name_key: 'qualification.letters.name', description_key: 'qualification.letters.desc', credits: 1, required: ['course.history_mended_sky'], rewards: [{ experience: 25 }] }] } }],
};

describe('the academy: courses, classes and exams', () => {
  it('enrolment respects prerequisites and the credit limit', async () => {
    const s = await session();
    expect(courses(s).length).toBeGreaterThanOrEqual(8);
    const pre = s.dispatch('academy.enroll', { course: 'course.elemental_principles' });
    expect(!pre.ok && pre.error.message).toBe('academy.prerequisite');
    for (const c of ['course.arcane_foundations', 'course.history_mended_sky', 'course.linguistics', 'course.magical_biology']) ok(s.dispatch('academy.enroll', { course: c }));
    const over = s.dispatch('academy.enroll', { course: 'course.alchemy_intro' });
    expect(!over.ok && over.error.message).toBe('academy.too_many_credits');
    ok(s.dispatch('academy.drop', { course: 'course.linguistics' }));
    ok(s.dispatch('academy.enroll', { course: 'course.alchemy_intro' }));
    expect(s.query<{ credits: number }>('academy.term').credits).toBe(8);
  });

  it('a class is attended in its session, at its place, once; it teaches past the self-study cap', async () => {
    const s = await session('class');
    ok(s.dispatch('academy.enroll', { course: 'course.arcane_foundations' }));
    const early = s.dispatch('academy.attend', { course: 'course.arcane_foundations' });
    expect(!early.ok && early.error.message).toBe('academy.wrong_place');
    travel(s, 'aetherion.lecture_wing');
    expect(s.dispatch('academy.attend', { course: 'course.arcane_foundations' }).ok).toBe(false); // 06:xx: no class yet
    until(s, 9);
    // Self-study had capped this skill at Proficient: instruction goes past it.
    sys(s, 'character.practice', { entity: 'player', skill: 'skill.arcane_theory', xp: 1099, source: 'instruction' });
    const before = xp(s, 'skill.arcane_theory');
    const r = ok(s.dispatch<{ counted: boolean; minutes: number; check: { outcome: string } }>('academy.attend', { course: 'course.arcane_foundations' }));
    expect(r.counted).toBe(true);
    expect(r.minutes).toBe(120);
    expect(s.query<{ hour: number }>('clock.now').hour).toBe(11);
    expect(xp(s, 'skill.arcane_theory').xp).toBeGreaterThan(before.xp);
    expect(course(s, 'course.arcane_foundations').attended).toBe(1);
    expect(s.dispatch('academy.attend', { course: 'course.arcane_foundations' }).ok).toBe(false);
    expect(s.runtime.verify()).toEqual([]);
  });

  it('exams in the last three days: attendance helps; the grade is recorded; standing follows', async () => {
    const s = await session('exam');
    ok(s.dispatch('academy.enroll', { course: 'course.history_mended_sky' }));
    ok(s.dispatch('academy.enroll', { course: 'course.arcane_foundations' }));
    // Attend history classes (Tideday & Emberday 09–11) for the first two weeks.
    let attended = 0;
    for (let d = 0; d < 14; d++) {
      until(s, 8);
      travel(s, 'aetherion.vellum_library');
      until(s, 9);
      if (s.dispatch('academy.attend', { course: 'course.history_mended_sky' }).ok) attended++;
      travel(s, 'aetherion.wren_house'); ok(s.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 240 }));
    }
    expect(attended).toBeGreaterThanOrEqual(3);
    const tooSoon = s.dispatch('academy.take_exam', { course: 'course.history_mended_sky' });
    expect(!tooSoon.ok && tooSoon.error.message).toBe('academy.not_exam_time');
    while (s.query<{ dayOfSeason: number }>('clock.now').dayOfSeason < 28) advance(s, 24 * 60);
    until(s, 10);
    travel(s, 'aetherion.vellum_library');
    const before = rep(s, 'faction.academy');
    const r = ok(s.dispatch<{ grade: string; passed: boolean; attendanceBonus: number }>('academy.take_exam', { course: 'course.history_mended_sky' }));
    expect(r.attendanceBonus).toBeGreaterThan(0);
    expect(['A', 'B', 'C', 'D', 'F']).toContain(r.grade);
    expect(rep(s, 'faction.academy')).not.toBe(before);
    // Degree requirements: the one-course qualification is awarded exactly when the exam is passed.
    const q = s.query<{ id: string; awarded_at: number | null }[]>('academy.qualifications').find((x) => x.id === 'qualification.test_history')!;
    expect(q.awarded_at !== null).toBe(r.passed);
    expect(s.query<{ awarded_at: number | null }[]>('academy.qualifications').filter((x) => x.awarded_at !== null).length).toBe(r.passed ? 1 : 0); // the core certificate needs 12 credits
    expect(s.dispatch('academy.take_exam', { course: 'course.history_mended_sky' }).ok).toBe(false);
    // The other exam is never sat: at the turn of term it is failed.
    while (s.query<{ dayOfSeason: number }>('clock.now').dayOfSeason !== 1) advance(s, 12 * 60);
    expect(course(s, 'course.arcane_foundations').status).toBeNull(); // a new term: not enrolled
    const t = s.query<{ entries: { course_id: string; grade: string | null; status: string }[]; gpa: number | null }>('academy.transcript');
    expect(t.entries.find((e) => e.course_id === 'course.arcane_foundations')).toMatchObject({ status: 'failed', grade: 'F' });
    expect(t.gpa).not.toBeNull();
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toEqual(expect.arrayContaining(['chronicle.exams_missed']));
    expect(s.runtime.verify()).toEqual([]);
  });

  it('clubs: join at the meeting place, attend meetings for company and members\' regard', async () => {
    const s = await session('club');
    travel(s, 'aetherion.practice_yard');
    ok(s.dispatch('academy.join_club', { club: 'club.duelling' }));
    while (s.query<{ weekdayId: string }>('clock.now').weekdayId !== 'weekday.thorn') advance(s, 24 * 60);
    until(s, 18);
    travel(s, 'aetherion.practice_yard');
    const social = () => s.query<{ id: string; value: number }[]>('needs.values', { entity: 'player' }).find((n) => n.id === 'need.social')!.value;
    const before = social();
    const r = ok(s.dispatch<{ minutes: number }>('academy.attend_club', { club: 'club.duelling' }));
    expect(r.minutes).toBeGreaterThan(60);
    expect(social()).toBeGreaterThan(before - 5);
    expect(s.query<{ id: string; meetings: number }[]>('academy.clubs').find((c) => c.id === 'club.duelling')!.meetings).toBe(1);
  });
});

describe('research and the main story', () => {
  it('the library hums; research finds the Sealed Stacks; the page points to the Thornwood', async () => {
    const s = await session('hum', true);
    play(s);
    advance(s, 4 * 24 * 60);
    until(s, 10);
    travel(s, 'aetherion.vellum_library');
    expect(s.query('story.quest', { id: 'quest.main.lantern' })).toEqual({ status: 'active', stage: 'hum' });
    ok(s.dispatch('academy.start_research', { research: 'research.library_hum' }));
    for (let i = 0; i < 12 && s.query<{ stage: string }>('story.quest', { id: 'quest.main.lantern' }).stage === 'hum'; i++) {
      until(s, 9); travel(s, 'aetherion.vellum_library');
      ok(s.dispatch('academy.research', { research: 'research.library_hum', hours: 4 })); play(s);
      travel(s, 'aetherion.wren_house'); until(s, 22); ok(s.dispatch('activities.perform', { activity: 'activity.sleep', untilFull: true }));
    }
    expect(s.query('story.quest', { id: 'quest.main.lantern' })).toMatchObject({ stage: 'stacks' });
    expect(s.query('academy.researched', { id: 'research.library_hum' })).toBe(true);
    travel(s, 'aetherion.sealed_stacks'); // discovered by the research
    play(s, ['ward', 'force']);
    expect(s.query('story.quest', { id: 'quest.main.lantern' })).toMatchObject({ stage: 'hollis' });
    expect(s.query('inventory.count', { entity: 'player', item: 'item.annals_page' })).toBe(1);
    expect(s.runtime.verify()).toEqual([]);
  });
});
