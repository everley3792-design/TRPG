import { useEffect, useState } from 'preact/hooks';
import { TopBar } from '../components';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';

interface Slot { weekday: string; from: number; to: number }
interface Course { id: string; name_key: string; description_key: string; instructor_key: string; department_key: string | null; skill: string; location: string; sessions: Slot[]; credits: number; status: string | null; attended: number; expected: number; grade: string | null; eligible: boolean; skillLevel: number }
interface Term { term: number; season: string; day: number; days: number; examsFrom: number; inExams: boolean; credits: number; maxCredits: number }
interface Transcript { entries: { course_id: string; term: number; status: string; grade: string | null; name_key: string; credits: number }[]; creditsEarned: number; gpa: number | null }
interface Club { id: string; name_key: string; description_key: string; location: string; meets: Slot[]; dues: number; member: boolean; meetings: number }
interface Project { id: string; name_key: string; description_key: string; skill: string; level: number; hours: number; status: string | null; progress: number }

const pad = (n: number) => String(n).padStart(2, '0');
const slots = (t: Translate, s: Slot[]) => s.map((x) => `${t(`calendar.${x.weekday}`)} ${pad(x.from)}:00–${pad(x.to)}:00`).join(t('ui.common.list_sep'));

/** Courses this term, the transcript, clubs and research. */
export function AcademyScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [tab, setTab] = useState<'courses' | 'record' | 'clubs' | 'research'>('courses');
  const [term, setTerm] = useState<Term | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [rec, setRec] = useState<Transcript | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [fees, setFees] = useState<{ due: number; owed: number; scholarship: string | null; blocked: boolean; graceDays: number } | null>(null);
  const [year, setYear] = useState(1);
  const load = async () => {
    kernel.api.query<typeof fees>('academy.tuition').then(setFees).catch(() => undefined);
    kernel.api.query<number>('academy.year').then(setYear).catch(() => undefined);
    const [a, b, c, d, e, locs, sheet] = await Promise.all([
      kernel.api.query<Term>('academy.term'), kernel.api.query<Course[]>('academy.courses'), kernel.api.query<Transcript>('academy.transcript'),
      kernel.api.query<Club[]>('academy.clubs'), kernel.api.query<Project[]>('academy.projects'),
      Promise.all([kernel.api.query<{ nodes: { id: string; name_key: string }[] }>('world.map', { region: 'region.aetherion' }), kernel.api.query<{ nodes: { id: string; name_key: string }[] }>('world.map', { region: 'region.lowmere' })]),
      kernel.api.query<{ skills: { id: string; name_key: string }[] } | null>('character.sheet'),
    ]);
    setTerm(a); setCourses(b); setRec(c); setClubs(d); setProjects(e);
    setNames(Object.fromEntries([...locs.flatMap((m) => m.nodes.map((n) => [n.id, n.name_key])), ...(sheet?.skills ?? []).map((s) => [s.id, s.name_key])]));
  };
  useEffect(() => { load().catch(fail); }, []);
  const act = async (type: string, payload: Record<string, unknown>, ok: string) => {
    setBusy(true);
    try { const out = await kernel.api.dispatch(type, payload); notify(out.ok ? 'info' : 'warn', out.ok ? t(ok) : t(out.error.message)); await load(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const name = (id: string) => (names[id] ? t(names[id]!) : '');
  return (
    <main class="screen academy">
      <TopBar title={t('ui.academy.title')} onBack={props.onBack} />
      {term && <p class="faint" style={{ margin: 0 }}>{t('ui.academy.term', { day: term.day, days: term.days, from: term.examsFrom })} · {t('ui.academy.credits', { n: term.credits, max: term.maxCredits })}{term.inExams ? ` · ${t('ui.academy.exam_days')}` : ''}</p>}
      <p class="faint" style={{ margin: 0 }}>{t('ui.sheet.year', { n: year })}</p>
      {fees && (
        <section class={`panel ${fees.blocked ? 'notice' : ''}`}>
          <p class="eyebrow">{t('ui.academy.fees')}</p>
          <p style={{ margin: 0 }}>{fees.scholarship ? t(`ui.academy.fees_scholarship.${fees.scholarship}`) : t('ui.academy.fees_due', { due: fees.due, owed: fees.owed })}</p>
          {fees.owed > 0 && <p class={fees.blocked ? 'bad-text' : 'faint'} style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{fees.blocked ? t('academy.tuition_owed') : t('ui.academy.fees_grace', { n: fees.graceDays })}</p>}
          {fees.owed > 0 && <div class="row"><button class="btn compact primary" disabled={busy} onClick={() => act('academy.pay_tuition', {}, 'ui.academy.paid')}>{t('ui.academy.pay')} ({fees.owed})</button></div>}
        </section>
      )}
      <div class="row wrap" role="tablist">
        {(['courses', 'record', 'clubs', 'research'] as const).map((x) => <button key={x} role="tab" aria-selected={tab === x} class={`btn compact ${tab === x ? 'primary' : ''}`} onClick={() => setTab(x)}>{t(`ui.academy.tab.${x}`)}</button>)}
      </div>
      {tab === 'courses' && (
        <ul class="list">
          {courses.map((c) => (
            <li key={c.id} class="card">
              <span class="slot-head"><span class="person">{t(c.name_key)}</span><span class="mono faint">{t('ui.academy.cr', { n: c.credits })}</span></span>
              <span class="faint" style={{ fontSize: 'var(--fs-xs)' }}>{c.department_key ? t(c.department_key) : ''} · {t(c.instructor_key)}</span>
              <span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(c.description_key)}</span>
              <span class="mono faint">{slots(t, c.sessions)} · {name(c.location)} · {name(c.skill)}</span>
              {c.status === 'enrolled' && <span class="tag warn">{t('ui.academy.enrolled', { n: c.attended, of: c.expected })}</span>}
              {(c.status === 'passed' || c.status === 'failed') && <span class={`tag ${c.status === 'failed' ? 'bad' : ''}`}>{t(`ui.academy.${c.status}`, { grade: c.grade ?? '' })}</span>}
              <div class="row">
                {(!c.status || c.status === 'dropped') && <button class="btn compact primary" disabled={busy || !c.eligible || term?.inExams} onClick={() => act('academy.enroll', { course: c.id }, 'ui.academy.done_enrol')}>{c.eligible ? t('ui.academy.enrol') : t('academy.prerequisite')}</button>}
                {c.status === 'enrolled' && <button class="btn compact danger" disabled={busy} onClick={() => act('academy.drop', { course: c.id }, 'ui.academy.done_drop')}>{t('ui.academy.drop')}</button>}
              </div>
            </li>
          ))}
        </ul>
      )}
      {tab === 'record' && rec && (
        <section class="panel">
          <dl class="kv"><dt>{t('ui.academy.gpa')}</dt><dd class="mono">{rec.gpa ?? '—'}</dd><dt>{t('ui.academy.earned')}</dt><dd class="mono">{rec.creditsEarned}</dd></dl>
          {rec.entries.length === 0 ? <p class="faint">{t('ui.academy.no_record')}</p> : (
            <ul class="list">{rec.entries.map((e) => <li key={`${e.course_id}-${e.term}`}><span class="slot-head"><span>{t(e.name_key)}</span><span class="mono">{e.grade ?? t('ui.academy.in_progress')}</span></span></li>)}</ul>
          )}
        </section>
      )}
      {tab === 'clubs' && (
        <ul class="list">
          {clubs.map((c) => (
            <li key={c.id} class="card">
              <span class="slot-head"><span class="person">{t(c.name_key)}</span>{c.member && <span class="tag warn">{t('ui.academy.member', { n: c.meetings })}</span>}</span>
              <span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(c.description_key)}</span>
              <span class="mono faint">{slots(t, c.meets)} · {name(c.location)}{c.dues ? ` · ${t('ui.academy.dues', { n: c.dues })}` : ''}</span>
              <div class="row">{c.member
                ? <button class="btn compact danger" disabled={busy} onClick={() => act('academy.leave_club', { club: c.id }, 'ui.academy.done_leave')}>{t('ui.academy.leave')}</button>
                : <button class="btn compact" disabled={busy} onClick={() => act('academy.join_club', { club: c.id }, 'ui.academy.done_join')}>{t('ui.academy.join')}</button>}</div>
            </li>
          ))}
        </ul>
      )}
      {tab === 'research' && (
        <ul class="list">
          {projects.map((p) => (
            <li key={p.id} class="card">
              <span class="slot-head"><span class="person">{t(p.name_key)}</span><span class="mono faint">{p.status ? `${Math.floor(p.progress)}/${p.hours} h` : t('ui.academy.hours', { n: p.hours })}</span></span>
              <span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(p.description_key)}</span>
              <span class="faint" style={{ fontSize: 'var(--fs-xs)' }}>{name(p.skill)}{p.level ? ` ≥ ${t(`proficiency.${['untrained', 'beginner', 'familiar', 'proficient', 'expert', 'master'][p.level]}`)}` : ''}</span>
              {p.status === 'completed' ? <span class="tag warn">{t('ui.academy.research_done')}</span>
                : p.status === 'active' ? <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t('ui.academy.research_where')}</span>
                  : <div class="row"><button class="btn compact" disabled={busy} onClick={() => act('academy.start_research', { research: p.id }, 'ui.academy.done_start')}>{t('ui.academy.begin')}</button></div>}
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
