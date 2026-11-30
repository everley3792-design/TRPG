import { useEffect, useState } from 'preact/hooks';
import { PROFICIENCY } from '../../kernel/core/d20';
import { ATTRIBUTES } from '../../kernel/core/d20';
import type { CharacterSheet } from '../../kernel/modules/character/character.module';
import type { Vitals } from '../../kernel/modules/character/vitals';
import { Badge, Chip, EmptyState, Loading, Meter, Tabs, TopBar } from '../components';
import { Icon } from '../icons';
import { haptic } from '../settings';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const CATEGORIES = ['academic', 'magic', 'combat', 'social', 'exploration', 'lifestyle'] as const;

export function CharacterSheetScreen(_props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [c, setC] = useState<CharacterSheet | null>(null);
  const [v, setV] = useState<Vitals | null>(null);
  const [standing, setStanding] = useState<{ id: string; name_key: string; value: number; rank_key: string }[]>([]);
  const [record, setRecord] = useState<{ gpa: number | null; creditsEarned: number } | null>(null);
  const [jobs, setJobs] = useState<{ id: string; name_key: string; status: string | null; shifts_worked: number; earned: number }[]>([]);
  const [mana, setMana] = useState<{ mp: number; maxMp: number; corruption: number } | null>(null);
  const [mind, setMind] = useState<{ stress: number; band: string } | null>(null);
  const [tab, setTab] = useState<'overview' | 'skills' | 'record'>('overview');
  useEffect(() => { kernel.api.query<typeof mind>('wellbeing.state').then(setMind).catch(() => undefined); }, []);
  const load = () => Promise.all([kernel.api.query<CharacterSheet | null>('character.sheet'), kernel.api.query<Vitals | null>('character.vitals'),
    kernel.api.query<typeof standing>('factions.all'), kernel.api.query<{ gpa: number | null; creditsEarned: number }>('academy.transcript'), kernel.api.query<typeof jobs>('work.jobs'), kernel.api.query<typeof mana>('magic.state')])
    .then(([a, b, f, r, j, m]) => { setC(a); setV(b); setStanding(f); setRecord(r); setJobs(j.filter((x) => x.status === 'employed')); setMana(m); }, fail);
  useEffect(() => { void load(); }, []);
  const raise = async (attribute: string) => { const out = await kernel.api.dispatch('character.raise_attribute', { attribute }); if (out.ok) { haptic('confirm'); await load(); } };
  if (!c) return <main class="screen"><TopBar title={t('ui.sheet.title')} /><Loading /></main>;
  const trained = c.skills.filter((s) => s.level > 0 || s.xp > 0);
  const untrained = c.skills.filter((s) => s.level === 0 && s.xp === 0);
  return (
    <main class="screen character">
      <TopBar eyebrow={t('ui.sheet.title')} title={c.name} />
      <p class="muted small m0">{t(c.species.name_key)} · {t(c.background.name_key)} · {t('ui.sheet.age', { age: c.age })}{v ? ` · ${t('ui.sheet.level', { level: v.level })}` : ''}</p>
      <Tabs label={t('ui.sheet.title')} value={tab} onChange={setTab} tabs={[
        { id: 'overview', label: t('ui.sheet.tab_overview') },
        { id: 'skills', label: t('ui.sheet.tab_skills'), count: trained.length },
        { id: 'record', label: t('ui.sheet.tab_record') },
      ]} />

      {tab === 'overview' && v && (
        <>
          <section class="stat-grid">
            <Meter tone={v.hp <= v.maxHp * 0.35 ? 'bad' : 'hp'} icon="heart" label={t('ui.sheet.hp')} value={v.hp} max={v.maxHp} />
            <Meter tone="xp" icon="stress" label={t('ui.sheet.sp')} value={v.sp} max={v.maxSp} />
            {mana && mana.maxMp > 0 && <Meter tone="mana" icon="mana" label={t('ui.magic.wellspring')} value={mana.mp} max={mana.maxMp} />}
            {mind && <Meter tone={mind.stress >= 90 ? 'bad' : mind.stress >= 70 ? 'warn' : 'stress'} icon="stress" label={t('ui.sheet.stress')} value={mind.stress} max={100} text={`${t(`wellbeing.band.${mind.band}`)} · ${mind.stress}`} />}
            {v.nextLevel && <Meter tone="xp" icon="sparkle" label={t('ui.sheet.experience')} value={v.experience} max={v.nextLevel} />}
          </section>
          {mana && mana.corruption > 0 && <Chip tone="bad">{t('ui.magic.corruption', { n: mana.corruption })}</Chip>}
          <section class="panel">
            <p class="eyebrow">{t('ui.sheet.combat')}</p>
            <div class="fact-grid">
              <Fact label={t('ui.sheet.ac')} value={v.ac} />
              <Fact label={t('ui.sheet.initiative')} value={sign(v.initiative)} />
              <Fact label={t('ui.sheet.capacity')} value={`${v.capacity} kg`} />
            </div>
            <p class="small m0">{t('ui.sheet.weapon')}：{v.weapon.name_key ? t(v.weapon.name_key) : t('ui.sheet.unarmed')} <span class="mono faint">{v.weapon.damage}</span></p>
          </section>
          <section class="panel">
            <div class="between"><p class="eyebrow">{t('ui.sheet.attributes')}</p>{v.attributePoints > 0 && <Badge tone="warn">{t('ui.sheet.points', { n: v.attributePoints })}</Badge>}</div>
            <div class="attr-grid">
              {ATTRIBUTES.map((a) => (
                <div key={a} class="attr-card">
                  <span class="meta">{t(`attr.${a}`)}</span>
                  <span class="attr-score">{c.attributes[a].score}</span>
                  <span class="attr-mod">{sign(c.attributes[a].modifier)}</span>
                  {v.attributePoints > 0 && c.attributes[a].score < 20 && <button class="link-btn" onClick={() => raise(a)}><Icon name="plus" size={14} /> {t('ui.sheet.raise')}</button>}
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {tab === 'skills' && (
        <>
          {trained.length === 0 && <EmptyState icon="sparkle" title={t('ui.sheet.no_skills')} hint={t('ui.sheet.no_skills_hint')} />}
          {CATEGORIES.filter((cat) => trained.some((s) => s.category === cat)).map((cat) => (
            <section class="panel" key={cat}>
              <p class="eyebrow">{t(`skill_category.${cat}`)}</p>
              <ul class="list">{trained.filter((s) => s.category === cat).sort((a, b) => b.xp - a.xp || a.id.localeCompare(b.id)).map((s) => <SkillRow key={s.id} s={s} />)}</ul>
            </section>
          ))}
          {untrained.length > 0 && (
            <details class="panel fold">
              <summary><span>{t('ui.sheet.untrained', { n: untrained.length })}</span><Icon name="chevronDown" size={16} /></summary>
              {CATEGORIES.filter((cat) => untrained.some((s) => s.category === cat)).map((cat) => (
                <div key={cat} class="stack tight">
                  <p class="meta m0">{t(`skill_category.${cat}`)}</p>
                  <p class="small muted m0">{untrained.filter((s) => s.category === cat).map((s) => t(s.name_key)).join(t('ui.common.list_sep'))}</p>
                </div>
              ))}
            </details>
          )}
        </>
      )}

      {tab === 'record' && (
        <section class="panel">
          <p class="eyebrow">{t('ui.sheet.standing')}</p>
          {standing.length === 0 && !record && jobs.length === 0 ? <EmptyState icon="journal" title={t('ui.sheet.no_record')} /> : (
            <dl class="kv">
              {record && <><dt>{t('ui.academy.gpa')}</dt><dd class="mono">{record.gpa ?? '—'} · {t('ui.academy.cr', { n: record.creditsEarned })}</dd></>}
              {standing.map((f) => <><dt>{t(f.name_key)}</dt><dd>{t(f.rank_key)} <span class="mono faint">{f.value > 0 ? '+' : ''}{Math.round(f.value)}</span></dd></>)}
              {jobs.map((j) => <><dt>{t(j.name_key)}</dt><dd class="mono faint">{t('ui.sheet.job_line', { n: j.shifts_worked, copper: j.earned })}</dd></>)}
            </dl>
          )}
        </section>
      )}
    </main>
  );

  function SkillRow({ s }: { s: CharacterSheet['skills'][number] }) {
    const prev = [0, 60, 200, 500, 1100, 2300][s.level]!;
    const pct = s.next ? Math.min(100, ((s.xp - prev) / (s.next - prev)) * 100) : 100;
    return (
      <li class={`skill-row ${s.level > 0 ? 'trained' : ''}`}>
        <span class="skill-name">{t(s.name_key)} <span class="faint mono">{t(`attr.${s.attribute}.short`)}</span></span>
        <span class="tag">{t(`proficiency.${PROFICIENCY[s.level]}`)}</span>
        {s.xp > 0 && <span class="xp" role="meter" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100} aria-label={s.next ? t('ui.sheet.xp', { xp: Math.floor(s.xp), next: s.next }) : t(s.name_key)}><span style={{ width: `${pct}%` }} /></span>}
        {s.next && <span class="meta skill-xp">{t('ui.sheet.xp', { xp: Math.floor(s.xp), next: s.next })}</span>}
        {s.capped && s.next && s.xp >= s.next - 1 && <span class="meta skill-xp">{t('ui.sheet.self_cap')}</span>}
      </li>
    );
  }
}

function Fact({ label, value }: { label: string; value: string | number }) {
  return <div class="fact"><span class="meta">{label}</span><span class="fact-value">{value}</span></div>;
}
