/**
 * Academy module — Aetherion's teaching (GDD Part 11). Sole owner of
 * `enrollments`, `academy_attendance`, `club_members`, `research_projects`.
 *
 * Terms are the calendar's seasons (30 days). Enrol in up to MAX_CREDITS of
 * the term's courses before the exam days (the last three of the term). Each
 * course meets in weekly sessions at its place: attending takes the rest of
 * the session, rolls a participation check (shown) and teaches by
 * *instruction* — the way past the self-study cap. The exam (once, in the exam
 * days, at the course's place, two hours) adds an attendance bonus of up to
 * +6 to a D20 check; the result is a grade A–F. A course not examined by the
 * term's end is failed. Passing raises standing with the academy faction.
 *
 * Clubs meet weekly: practice, company (the need), and members who come to
 * like you. Research projects are long: hours of work at the right kind of
 * place, each session's check deciding how far it gets; finishing applies the
 * project's rewards (story effects).
 *
 * Commands  academy.enroll / academy.drop { course }  academy.attend { course }  academy.take_exam { course }
 *           academy.join_club / academy.leave_club / academy.attend_club { club }
 *           academy.start_research { research }  academy.research { research, hours }        (player)
 * Queries   academy.term  academy.courses  academy.transcript  academy.clubs  academy.projects  academy.here
 *           academy.course_status { course }  academy.in_club { club }  academy.researched { id }
 * Events    academy.enrolled / dropped { course }  academy.attended { course }  academy.exam_taken { course, grade, passed }
 *           academy.term_ended { term, failed[] }  academy.club_joined / club_attended { club }  academy.research_completed { research }
 */
import { z } from 'zod';
import { PRACTICE_MULTIPLIER } from '../../core/character-rules';
import type { CourseDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
export const MAX_CREDITS = 12;
export const EXAM_DAYS = 3;
const ACADEMY_FACTION = 'faction.academy';
const GRADE_POINTS: Record<string, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };
type Outcome = 'critical_failure' | 'failure' | 'partial' | 'success' | 'critical_success';
interface Now { hour: number; minute: number; weekdayId: string; dayIndex: number; dayOfSeason: number; seasonIndex: number; seasonId: string; yearIndex: number }
interface Check { outcome: Outcome; total: number; dc: number }

const now = (ctx: QueryContext) => ctx.query<Now>('clock.now');
const daysPerTerm = (ctx: QueryContext) => ctx.query<{ seasons: { days: number }[] }>('clock.calendar').seasons[now(ctx).seasonIndex]?.days ?? 30;
export const termOf = (n: Pick<Now, 'yearIndex' | 'seasonIndex'>) => n.yearIndex * 4 + n.seasonIndex;
/** Fees per term (copper), and the days of grace before unpaid fees bar classes and exams. */
export const TUITION = 70000; // £700 a term, in pence
export const FEE_GRACE_DAYS = 10;
const termNow = (ctx: QueryContext) => termOf(ctx.query<Now>('clock.now'));
/** Owing fees past the grace days of this term. */
function feesBlock(ctx: QueryContext): boolean {
  const owed = ctx.db.get<{ n: number }>('SELECT COALESCE(SUM(due - paid), 0) AS n FROM tuition')?.n ?? 0;
  return owed > 0 && ctx.query<Now>('clock.now').dayOfSeason > FEE_GRACE_DAYS;
}
/** First-year, second-year…: years since the first term (four terms a year). */
function yearOf(ctx: QueryContext): number {
  const first = ctx.db.get<{ t: number | null }>('SELECT MIN(term) AS t FROM tuition')?.t ?? termNow(ctx);
  return Math.floor((termNow(ctx) - first) / 4) + 1;
}
/** The term's fees fall due on its first day; good grades last term earn a scholarship. */
function ensureTuition(ctx: CommandContext): void {
  const t = termNow(ctx);
  if (ctx.db.get('SELECT 1 AS x FROM tuition WHERE term = ?', [t])) return;
  const first = !ctx.db.get('SELECT 1 AS x FROM tuition');
  let due = TUITION, scholarship: string | null = null;
  if (first) { due = 0; scholarship = 'bursary'; }
  else {
    const graded = ctx.db.all<{ grade: string; course_id: string }>("SELECT grade, course_id FROM enrollments WHERE term = ? AND grade IS NOT NULL", [t - 1]);
    const points: Record<string, number> = { A: 4, B: 3, C: 2, D: 1, F: 0 };
    const gpa = graded.length ? graded.reduce((n, r) => n + (points[r.grade] ?? 0), 0) / graded.length : 0;
    if (gpa >= 3.5) { due = 0; scholarship = 'honours'; } else if (gpa >= 3) { due = Math.round(TUITION / 2); scholarship = 'merit'; }
  }
  ctx.db.run('INSERT INTO tuition (term, due, paid, scholarship, created_at) VALUES (?, ?, 0, ?, ?)', [t, due, scholarship, ctx.worldMinute()]);
  ctx.emit({ type: 'academy.tuition_due', payload: { term: t, due, scholarship }, entityIds: [PLAYER], dedupeKey: `tuition:${t}` });
}
const here = (ctx: QueryContext) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: PLAYER })?.locationId ?? null;
const hereTags = (ctx: QueryContext) => { const l = here(ctx); return l ? ctx.content.get('location', l)?.tags ?? [] : []; };
const enrolment = (ctx: QueryContext, course: string, term: number) =>
  ctx.db.get<{ status: string; attended: number; score: number | null; grade: string | null }>('SELECT status, attended, score, grade FROM enrollments WHERE course_id = ? AND term = ?', [course, term]);
const runsNow = (ctx: QueryContext, c: CourseDef) => !c.terms.length || c.terms.includes(now(ctx).seasonId);
const inExams = (ctx: QueryContext) => now(ctx).dayOfSeason > daysPerTerm(ctx) - EXAM_DAYS;
/** Sessions expected in a term: weekly slots × weeks in the term (exam days excluded). */
const expectedSessions = (ctx: QueryContext, c: CourseDef) => Math.max(1, Math.floor(c.sessions.length * ((daysPerTerm(ctx) - EXAM_DAYS) / 7)));

/** The weekly slot in progress now (index and minutes left), if any. */
function slotNow(ctx: QueryContext, slots: { weekday: string; from: number; to: number }[]): { index: number; left: number; late: number } | null {
  const n = now(ctx);
  const mph = ctx.query<{ minutes_per_hour: number }>('clock.calendar').minutes_per_hour;
  const i = slots.findIndex((s) => s.weekday === n.weekdayId && n.hour >= s.from && n.hour < s.to);
  if (i < 0) return null;
  const s = slots[i]!;
  return { index: i, left: (s.to - n.hour) * mph - n.minute, late: (n.hour - s.from) * mph + n.minute };
}

function gradeFor(c: Check): { grade: string; passed: boolean } {
  const margin = c.total - c.dc;
  if (c.outcome === 'critical_success' || margin >= 6) return { grade: 'A', passed: true };
  if (c.outcome === 'success') return { grade: margin >= 3 ? 'A' : 'B', passed: true };
  if (c.outcome === 'partial') return { grade: 'C', passed: true };
  if (c.outcome === 'failure') return { grade: 'D', passed: false };
  return { grade: 'F', passed: false };
}

function check(ctx: CommandContext, attribute: string, skill: string | undefined, dc: number, label_key: string, modifiers: { source: string; value: number }[] = []): Check {
  return ctx.dispatch<Check>('dice.check', { entity: PLAYER, attribute, ...(skill ? { skill } : {}), dc, label_key, ...(modifiers.length ? { modifiers } : {}) });
}
const faction = (ctx: CommandContext, delta: number, reason: string) => { if (ctx.content.get('faction', ACADEMY_FACTION)) ctx.dispatch('factions.adjust', { faction: ACADEMY_FACTION, delta, reason }); };
const needsCharacter = (ctx: QueryContext) => (ctx.query('character.sheet') ? null : 'ui.activity.needs_character');

export const academyModule: GameModule = {
  id: 'academy',
  dependsOn: ['clock', 'world', 'character', 'dice', 'activities', 'inventory'],
  ownsTables: ['enrollments', 'academy_attendance', 'club_members', 'research_projects', 'qualifications', 'tuition'],

  install(api) {
    const course = (id: string) => api.content.get('course', id);
    const term = (ctx: QueryContext) => termOf(now(ctx));
    const credits = (ctx: QueryContext) => ctx.db.all<{ course_id: string }>("SELECT course_id FROM enrollments WHERE term = ? AND status = 'enrolled'", [term(ctx)])
      .reduce((n, r) => n + (course(r.course_id)?.credits ?? 0), 0);

    // ── queries ──
    api.query('academy.term', (ctx) => {
      const n = now(ctx);
      return { term: termOf(n), season: n.seasonId, day: n.dayOfSeason, days: daysPerTerm(ctx), examsFrom: daysPerTerm(ctx) - EXAM_DAYS + 1, inExams: inExams(ctx), credits: credits(ctx), maxCredits: MAX_CREDITS };
    });

    api.query('academy.courses', (ctx) => api.content.list('course').filter((c) => runsNow(ctx, c)).map((c) => {
      const e = enrolment(ctx, c.id, term(ctx));
      const dept = api.content.get('department', c.department);
      const level = ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === c.skill)?.level ?? 0;
      return {
        id: c.id, name_key: c.name_key, description_key: c.description_key, instructor_key: c.instructor_key, department_key: dept?.name_key ?? null,
        skill: c.skill, location: c.location, sessions: c.sessions, credits: c.credits, status: e?.status ?? null, attended: e?.attended ?? 0, expected: expectedSessions(ctx, c),
        grade: e?.grade ?? null, eligible: !c.requires || ((ctx.query<{ skills: { id: string; level: number }[] } | null>('character.sheet')?.skills.find((s) => s.id === c.requires!.skill)?.level ?? 0) >= c.requires.level),
        requires: c.requires ?? null, skillLevel: level, exam: c.exam,
      };
    }));

    api.query('academy.transcript', (ctx) => {
      const rows = ctx.db.all<{ course_id: string; term: number; status: string; grade: string | null; attended: number }>("SELECT course_id, term, status, grade, attended FROM enrollments WHERE status IN ('passed', 'failed', 'enrolled') ORDER BY term, course_id");
      const graded = rows.filter((r) => r.grade);
      const creditsEarned = rows.filter((r) => r.status === 'passed').reduce((n, r) => n + (course(r.course_id)?.credits ?? 0), 0);
      const weight = graded.reduce((n, r) => n + (course(r.course_id)?.credits ?? 1), 0);
      const gpa = weight ? graded.reduce((n, r) => n + (GRADE_POINTS[r.grade!] ?? 0) * (course(r.course_id)?.credits ?? 1), 0) / weight : null;
      return { entries: rows.map((r) => ({ ...r, name_key: course(r.course_id)?.name_key ?? r.course_id, credits: course(r.course_id)?.credits ?? 0 })), creditsEarned, gpa: gpa === null ? null : Math.round(gpa * 100) / 100 };
    });

    api.query('academy.qualifications', (ctx) => api.content.list('qualification').map((q) => {
      const a = ctx.db.get<{ awarded_at: number }>('SELECT awarded_at FROM qualifications WHERE qualification_id = ?', [q.id]);
      return { id: q.id, name_key: q.name_key, description_key: q.description_key, credits: q.credits, required: q.required, awarded_at: a?.awarded_at ?? null };
    }));
    api.query('academy.course_status', (ctx, a: { course: string }) =>
      ctx.db.get<{ status: 'enrolled' | 'passed' | 'failed' | 'dropped' }>("SELECT status FROM enrollments WHERE course_id = ? AND status <> 'dropped' ORDER BY (status = 'passed') DESC, term DESC LIMIT 1", [a.course])?.status ?? null);

    api.query('academy.clubs', (ctx) => api.content.list('club').map((c) => {
      const m = ctx.db.get<{ meetings: number }>('SELECT meetings FROM club_members WHERE club_id = ?', [c.id]);
      return { id: c.id, name_key: c.name_key, description_key: c.description_key, location: c.location, meets: c.meets, dues: c.dues, member: !!m, meetings: m?.meetings ?? 0, members: c.members };
    }));
    api.query('academy.in_club', (ctx, a: { club: string }) => !!ctx.db.get('SELECT 1 AS x FROM club_members WHERE club_id = ?', [a.club]));

    api.query('academy.projects', (ctx) => api.content.list('research').map((r) => {
      const p = ctx.db.get<{ status: string; hours: number }>('SELECT status, hours FROM research_projects WHERE research_id = ?', [r.id]);
      return { id: r.id, name_key: r.name_key, description_key: r.description_key, skill: r.skill, level: r.level, hours: r.hours, location_tags: r.location_tags, status: p?.status ?? null, progress: p?.hours ?? 0 };
    }));
    api.query('academy.researched', (ctx, a: { id: string }) => !!ctx.db.get("SELECT 1 AS x FROM research_projects WHERE research_id = ? AND status = 'completed'", [a.id]));

    /** What the academy offers the player right here, right now. */
    api.query('academy.here', (ctx) => {
      const loc = here(ctx);
      const t = term(ctx);
      const classes = api.content.list('course').filter((c) => c.location === loc && enrolment(ctx, c.id, t)?.status === 'enrolled')
        .map((c) => ({ id: c.id, name_key: c.name_key, slot: slotNow(ctx, c.sessions), attendedToday: !!slotNow(ctx, c.sessions) && !!ctx.db.get('SELECT 1 AS x FROM academy_attendance WHERE kind = ? AND ref_id = ? AND day = ? AND slot = ?', ['class', c.id, now(ctx).dayIndex, slotNow(ctx, c.sessions)!.index]), exam: inExams(ctx) && enrolment(ctx, c.id, t)?.score === null }));
      const clubs = api.content.list('club').filter((c) => c.location === loc && !!ctx.db.get('SELECT 1 AS x FROM club_members WHERE club_id = ?', [c.id]))
        .map((c) => ({ id: c.id, name_key: c.name_key, slot: slotNow(ctx, c.meets) }));
      const tags = hereTags(ctx);
      const research = ctx.db.all<{ research_id: string; hours: number }>("SELECT research_id, hours FROM research_projects WHERE status = 'active'")
        .map((r) => ({ r, def: api.content.get('research', r.research_id) })).filter((x) => x.def && x.def.location_tags.some((tg) => tags.includes(tg)))
        .map((x) => ({ id: x.def!.id, name_key: x.def!.name_key, progress: x.r.hours, hours: x.def!.hours }));
      return { classes, clubs, research };
    });

    // ── courses ──
    const courseArg = z.strictObject({ course: z.string() });
    api.command({
      type: 'academy.enroll', owner: 'academy', schema: courseArg,
      validate(ctx, p) {
        const c = course(p.course);
        if (!c || !runsNow(ctx, c)) return 'academy.no_such_course';
        if (needsCharacter(ctx)) return needsCharacter(ctx);
        if (inExams(ctx)) return 'academy.enrolment_closed';
        const e = enrolment(ctx, c.id, term(ctx));
        if (e && e.status !== 'dropped') return 'academy.already_enrolled';
        if (ctx.query<string | null>('academy.course_status', { course: c.id }) === 'passed') return 'academy.already_passed';
        if (c.requires && (ctx.query<{ skills: { id: string; level: number }[] }>('character.sheet').skills.find((s) => s.id === c.requires!.skill)?.level ?? 0) < c.requires.level) return 'academy.prerequisite';
        return credits(ctx) + c.credits > MAX_CREDITS ? 'academy.too_many_credits' : null;
      },
      execute(ctx, p) {
        ctx.db.run("INSERT INTO enrollments (course_id, term, status, enrolled_at) VALUES (?, ?, 'enrolled', ?) ON CONFLICT(course_id, term) DO UPDATE SET status = 'enrolled'", [p.course, term(ctx), ctx.worldMinute()]);
        ctx.emit({ type: 'academy.enrolled', payload: { course: p.course, term: term(ctx) }, entityIds: [PLAYER, p.course] });
        return { credits: credits(ctx) };
      },
    });
    api.command({
      type: 'academy.drop', owner: 'academy', schema: courseArg,
      validate: (ctx, p) => (enrolment(ctx, p.course, term(ctx))?.status === 'enrolled' && enrolment(ctx, p.course, term(ctx))?.score === null ? null : 'academy.not_enrolled'),
      execute(ctx, p) {
        ctx.db.run("UPDATE enrollments SET status = 'dropped', ended_at = ? WHERE course_id = ? AND term = ?", [ctx.worldMinute(), p.course, term(ctx)]);
        ctx.emit({ type: 'academy.dropped', payload: { course: p.course }, entityIds: [PLAYER, p.course] });
        return null;
      },
    });

    api.command({
      type: 'academy.attend', owner: 'academy', schema: courseArg,
      validate(ctx, p) {
        const c = course(p.course);
        if (!c || enrolment(ctx, c.id, term(ctx))?.status !== 'enrolled') return 'academy.not_enrolled';
        if (here(ctx) !== c.location) return 'academy.wrong_place';
        if (feesBlock(ctx)) return 'academy.tuition_owed';
        const s = slotNow(ctx, c.sessions);
        if (!s) return 'academy.no_class_now';
        if (s.left < 10) return 'academy.class_ending';
        return ctx.db.get('SELECT 1 AS x FROM academy_attendance WHERE kind = ? AND ref_id = ? AND day = ? AND slot = ?', ['class', c.id, now(ctx).dayIndex, s.index]) ? 'academy.already_attended' : null;
      },
      execute(ctx, p) {
        const c = course(p.course)!;
        const s = slotNow(ctx, c.sessions)!;
        const day = now(ctx).dayIndex;
        ctx.db.run('INSERT INTO academy_attendance (kind, ref_id, day, slot, at) VALUES (?, ?, ?, ?, ?)', ['class', c.id, day, s.index, ctx.worldMinute()]);
        const chk = check(ctx, c.exam.attribute, c.skill, Math.max(5, c.exam.dc - 3), 'academy.check.class');
        const spent = ctx.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.spend', { activity: 'activity.class.attend', minutes: s.left });
        const length = (c.sessions[s.index]!.to - c.sessions[s.index]!.from) * 60;
        const share = Math.min(1, spent.minutes / length);
        const xp = Math.round(c.xp_per_session * share * PRACTICE_MULTIPLIER[chk.outcome] * 100) / 100;
        const practice = xp > 0 ? ctx.dispatch<{ gained: number; level: number; improved: boolean }>('character.practice', { entity: PLAYER, skill: c.skill, xp, source: 'instruction' }) : null;
        const counted = share >= 0.5; // arriving more than halfway through does not count as attending
        if (counted) ctx.db.run('UPDATE enrollments SET attended = attended + 1 WHERE course_id = ? AND term = ?', [c.id, term(ctx)]);
        ctx.emit({ type: 'academy.attended', payload: { course: c.id, counted, minutes: spent.minutes }, entityIds: [PLAYER, c.id] });
        return { check: chk, minutes: spent.minutes, stoppedEarly: spent.stoppedEarly, counted, practice: practice ? { skill: c.skill, ...practice } : null };
      },
    });

    api.command({
      type: 'academy.take_exam', owner: 'academy', schema: courseArg,
      validate(ctx, p) {
        const c = course(p.course);
        const e = c ? enrolment(ctx, c.id, term(ctx)) : undefined;
        if (!c || e?.status !== 'enrolled') return 'academy.not_enrolled';
        if (e.score !== null) return 'academy.already_examined';
        if (feesBlock(ctx)) return 'academy.tuition_owed';
        if (!inExams(ctx)) return 'academy.not_exam_time';
        if (here(ctx) !== c.location) return 'academy.wrong_place';
        const h = now(ctx).hour;
        return h >= 8 && h < 18 ? null : 'academy.exam_hours';
      },
      execute(ctx, p) {
        const c = course(p.course)!;
        const e = enrolment(ctx, c.id, term(ctx))!;
        const bonus = Math.min(6, Math.round((e.attended / expectedSessions(ctx, c)) * 6));
        const chk = check(ctx, c.exam.attribute, c.skill, c.exam.dc, c.exam.label_key, bonus ? [{ source: 'academy.attendance', value: bonus }] : []);
        ctx.dispatch('activities.spend', { activity: 'activity.exam', minutes: 120 });
        const { grade, passed } = gradeFor(chk);
        ctx.db.run('UPDATE enrollments SET score = ?, grade = ?, status = ?, ended_at = ? WHERE course_id = ? AND term = ?', [chk.total, grade, passed ? 'passed' : 'failed', ctx.worldMinute(), c.id, term(ctx)]);
        if (passed) {
          ctx.dispatch('character.practice', { entity: PLAYER, skill: c.skill, xp: c.xp_per_session * (grade === 'A' ? 2 : 1), source: 'instruction' });
          ctx.dispatch('character.gain_experience', { entity: PLAYER, amount: 10 * c.credits, source: 'exam' });
        }
        faction(ctx, passed ? (grade === 'A' ? 4 : 2) : -2, `exam:${c.id}`);
        if (passed) awardQualifications(ctx);
        ctx.emit({ type: 'academy.exam_taken', payload: { course: c.id, grade, passed, attendanceBonus: bonus }, entityIds: [PLAYER, c.id] });
        return { check: chk, grade, passed, attendanceBonus: bonus };
      },
    });

    /** Qualifications whose credits and courses are now complete are awarded (rewards run as story effects). */
    function awardQualifications(ctx: CommandContext): void {
      const passed = new Set(ctx.db.all<{ course_id: string }>("SELECT course_id FROM enrollments WHERE status = 'passed'").map((r) => r.course_id));
      const credits = [...passed].reduce((n, c) => n + (course(c)?.credits ?? 0), 0);
      for (const q of api.content.list('qualification')) {
        if (ctx.db.get('SELECT 1 AS x FROM qualifications WHERE qualification_id = ?', [q.id])) continue;
        if (credits < q.credits || !q.required.every((c) => passed.has(c))) continue;
        ctx.db.run('INSERT INTO qualifications (qualification_id, awarded_at) VALUES (?, ?)', [q.id, ctx.worldMinute()]);
        if (q.rewards.length) ctx.dispatch('story.apply', { effects: q.rewards });
        ctx.emit({ type: 'academy.qualified', payload: { qualification: q.id }, entityIds: [PLAYER, q.id], dedupeKey: `qual:${q.id}` });
      }
    }

    // ── clubs ──
    const clubArg = z.strictObject({ club: z.string() });
    api.command({
      type: 'academy.join_club', owner: 'academy', schema: clubArg,
      validate(ctx, p) {
        const c = api.content.get('club', p.club);
        if (!c) return 'academy.no_such_club';
        if (ctx.db.get('SELECT 1 AS x FROM club_members WHERE club_id = ?', [c.id])) return 'academy.already_member';
        if (here(ctx) !== c.location) return 'academy.wrong_place';
        if (c.dues > ctx.query<number>('inventory.money', { entity: PLAYER })) return 'shops.cannot_afford';
        if (c.join_conditions && ctx.hasQuery('story.holds') && !ctx.query<boolean>('story.holds', { condition: c.join_conditions })) return 'academy.cannot_join';
        return null;
      },
      execute(ctx, p) {
        const c = api.content.get('club', p.club)!;
        if (c.dues) ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -c.dues, reason: `club:${c.id}` });
        ctx.db.run('INSERT INTO club_members (club_id, joined_at) VALUES (?, ?)', [c.id, ctx.worldMinute()]);
        ctx.emit({ type: 'academy.club_joined', payload: { club: c.id }, entityIds: [PLAYER, c.id] });
        return null;
      },
    });
    api.command({
      type: 'academy.leave_club', owner: 'academy', schema: clubArg,
      validate: (ctx, p) => (ctx.db.get('SELECT 1 AS x FROM club_members WHERE club_id = ?', [p.club]) ? null : 'academy.not_member'),
      execute(ctx, p) { ctx.db.run('DELETE FROM club_members WHERE club_id = ?', [p.club]); return null; },
    });
    api.command({
      type: 'academy.attend_club', owner: 'academy', schema: clubArg,
      validate(ctx, p) {
        const c = api.content.get('club', p.club);
        if (!c || !ctx.db.get('SELECT 1 AS x FROM club_members WHERE club_id = ?', [c.id])) return 'academy.not_member';
        if (here(ctx) !== c.location) return 'academy.wrong_place';
        const s = slotNow(ctx, c.meets);
        if (!s || s.left < 10) return 'academy.no_meeting_now';
        return ctx.db.get('SELECT 1 AS x FROM academy_attendance WHERE kind = ? AND ref_id = ? AND day = ? AND slot = ?', ['club', c.id, now(ctx).dayIndex, s.index]) ? 'academy.already_attended' : null;
      },
      execute(ctx, p) {
        const c = api.content.get('club', p.club)!;
        const s = slotNow(ctx, c.meets)!;
        ctx.db.run('INSERT INTO academy_attendance (kind, ref_id, day, slot, at) VALUES (?, ?, ?, ?, ?)', ['club', c.id, now(ctx).dayIndex, s.index, ctx.worldMinute()]);
        const spent = ctx.dispatch<{ minutes: number }>('activities.spend', { activity: 'activity.club.meet', minutes: s.left });
        const practice = c.skill && c.xp_per_meeting ? ctx.dispatch<{ gained: number; level: number; improved: boolean }>('character.practice', { entity: PLAYER, skill: c.skill, xp: Math.round(c.xp_per_meeting * Math.min(1, spent.minutes / 60) * 100) / 100, source: 'self' }) : null;
        // Members who came are glad you did.
        const met: string[] = [];
        for (const m of c.members) {
          if (ctx.query<{ locationId: string } | null>('world.location_of', { entity: m })?.locationId !== c.location) continue;
          ctx.dispatch('relationships.adjust', { from: m, to: PLAYER, deltas: { affection: 2, familiarity: 3 }, reason: `club:${c.id}` });
          met.push(m);
        }
        const social = ctx.query<{ id: string; enabled: boolean }[]>('needs.values', { entity: PLAYER }).find((n) => n.id === 'need.social');
        if (social?.enabled) ctx.dispatch('needs.adjust', { entity: PLAYER, need: 'need.social', delta: 15 + 5 * met.length, reason: `club:${c.id}` });
        ctx.db.run('UPDATE club_members SET meetings = meetings + 1 WHERE club_id = ?', [c.id]);
        ctx.emit({ type: 'academy.club_attended', payload: { club: c.id, members: met }, entityIds: [PLAYER, c.id] });
        return { minutes: spent.minutes, members: met, practice: practice && c.skill ? { skill: c.skill, ...practice } : null };
      },
    });

    // ── research ──
    const resArg = z.strictObject({ research: z.string() });
    api.command({
      type: 'academy.start_research', owner: 'academy', schema: resArg,
      validate(ctx, p) {
        const r = api.content.get('research', p.research);
        if (!r) return 'academy.no_such_research';
        if (needsCharacter(ctx)) return needsCharacter(ctx);
        if (ctx.db.get('SELECT 1 AS x FROM research_projects WHERE research_id = ?', [r.id])) return 'academy.research_started';
        if ((ctx.query<{ skills: { id: string; level: number }[] }>('character.sheet').skills.find((s) => s.id === r.skill)?.level ?? 0) < r.level) return 'academy.prerequisite';
        if (r.conditions && ctx.hasQuery('story.holds') && !ctx.query<boolean>('story.holds', { condition: r.conditions })) return 'academy.not_yet';
        return null;
      },
      execute(ctx, p) { ctx.db.run("INSERT INTO research_projects (research_id, status, started_at) VALUES (?, 'active', ?)", [p.research, ctx.worldMinute()]); return null; },
    });
    api.command({
      type: 'academy.research', owner: 'academy',
      schema: z.strictObject({ research: z.string(), hours: z.number().int().min(1).max(6) }),
      validate(ctx, p) {
        const r = api.content.get('research', p.research);
        if (!r || ctx.db.get<{ status: string }>('SELECT status FROM research_projects WHERE research_id = ?', [r.id])?.status !== 'active') return 'academy.no_such_research';
        return r.location_tags.some((t) => hereTags(ctx).includes(t)) ? null : 'academy.wrong_place';
      },
      execute(ctx, p) {
        const r = api.content.get('research', p.research)!;
        const chk = check(ctx, r.check.attribute, r.skill, r.check.dc, r.check.label_key);
        const spent = ctx.dispatch<{ minutes: number; stoppedEarly: boolean }>('activities.spend', { activity: 'activity.research.project', minutes: p.hours * 60 });
        const hours = (spent.minutes / 60) * ({ critical_success: 1.5, success: 1, partial: 0.75, failure: 0.5, critical_failure: 0.25 } as const)[chk.outcome];
        ctx.dispatch('character.practice', { entity: PLAYER, skill: r.skill, xp: Math.round(8 * (spent.minutes / 60) * 100) / 100, source: 'self' });
        const row = ctx.db.get<{ hours: number }>('SELECT hours FROM research_projects WHERE research_id = ?', [r.id])!;
        const total = Math.round((row.hours + hours) * 100) / 100;
        const done = total >= r.hours;
        ctx.db.run('UPDATE research_projects SET hours = ?, status = ?, completed_at = ? WHERE research_id = ?', [Math.min(total, r.hours), done ? 'completed' : 'active', done ? ctx.worldMinute() : null, r.id]);
        if (done) {
          if (r.rewards.length) ctx.dispatch('story.apply', { effects: r.rewards });
          faction(ctx, 5, `research:${r.id}`);
          ctx.emit({ type: 'academy.research_completed', payload: { research: r.id }, entityIds: [PLAYER, r.id], dedupeKey: `research:${r.id}` });
        }
        return { check: chk, minutes: spent.minutes, progress: Math.min(total, r.hours), hours: r.hours, completed: done };
      },
    });

    // ── fees: due at the start of each term; the first is covered by the Founders' Bursary ──
    api.query('academy.tuition', (ctx) => {
      const r = ctx.db.get<{ term: number; due: number; paid: number; scholarship: string | null }>('SELECT * FROM tuition WHERE term = ?', [term(ctx)]);
      const owed = Math.max(0, (ctx.db.get<{ n: number }>('SELECT COALESCE(SUM(due - paid), 0) AS n FROM tuition')?.n ?? 0));
      return { term: term(ctx), due: r?.due ?? 0, paid: r?.paid ?? 0, owed, scholarship: r?.scholarship ?? null, graceDays: FEE_GRACE_DAYS, blocked: feesBlock(ctx), fee: TUITION };
    });
    api.query('academy.year', (ctx) => yearOf(ctx));
    api.command({
      type: 'academy.pay_tuition', owner: 'academy', schema: z.strictObject({ amount: z.number().int().min(1).max(100000).optional() }),
      validate(ctx, p) {
        const owed = ctx.db.get<{ n: number }>('SELECT COALESCE(SUM(due - paid), 0) AS n FROM tuition')?.n ?? 0;
        if (owed <= 0) return 'academy.nothing_owed';
        if (!ctx.content.get('location', here(ctx) ?? '')?.tags.includes('campus')) return 'academy.pay_on_campus';
        const money = ctx.query<number>('inventory.money', { entity: PLAYER });
        return money < Math.min(p.amount ?? owed, owed) ? 'shops.cannot_afford' : null;
      },
      execute(ctx, p) {
        let left = Math.min(p.amount ?? Infinity, ctx.db.get<{ n: number }>('SELECT COALESCE(SUM(due - paid), 0) AS n FROM tuition')!.n);
        const total = left;
        for (const r of ctx.db.all<{ term: number; due: number; paid: number }>('SELECT term, due, paid FROM tuition WHERE paid < due ORDER BY term')) {
          const pay = Math.min(left, r.due - r.paid);
          if (pay <= 0) break;
          ctx.db.run('UPDATE tuition SET paid = paid + ? WHERE term = ?', [pay, r.term]);
          left -= pay;
        }
        ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -total, reason: 'tuition' });
        ctx.emit({ type: 'academy.tuition_paid', payload: { copper: total }, entityIds: [PLAYER] });
        return { paid: total };
      },
    });
    api.on('time.day_started', (ctx) => ensureTuition(ctx), { order: 44 });

    // ── term end: courses never examined are failed ──
    api.on('time.day_started', (ctx) => {
      const t = term(ctx);
      const stale = ctx.db.all<{ course_id: string; term: number }>("SELECT course_id, term FROM enrollments WHERE status = 'enrolled' AND term < ?", [t]);
      for (const s of stale) ctx.db.run("UPDATE enrollments SET status = 'failed', grade = 'F', ended_at = ? WHERE course_id = ? AND term = ?", [ctx.worldMinute(), s.course_id, s.term]);
      if (stale.length) {
        faction(ctx, -2 * stale.length, 'missed_exams');
        ctx.emit({ type: 'academy.term_ended', payload: { failed: stale.map((s) => s.course_id) }, entityIds: [PLAYER] });
      }
    }, { order: 45 });
  },

  // A new world starts its first term on the bursary; a world from before fees began treats the current term the same.
  initialize: (ctx) => ensureTuition(ctx as CommandContext),
  onLoad: (ctx) => ensureTuition(ctx as CommandContext),

  verify(ctx) {
    const problems: string[] = [];
    for (const r of ctx.db.all<{ course_id: string; term: number; status: string; grade: string | null }>('SELECT course_id, term, status, grade FROM enrollments')) {
      if ((r.status === 'passed' || r.status === 'failed') && !r.grade) problems.push(`${r.course_id} (term ${r.term}) ended without a grade`);
    }
    return problems;
  },
};
