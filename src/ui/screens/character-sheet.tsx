import { useEffect, useState } from 'preact/hooks';
import { PROFICIENCY } from '../../kernel/core/d20';
import { ATTRIBUTES } from '../../kernel/core/d20';
import type { CharacterSheet } from '../../kernel/modules/character/character.module';
import type { Vitals } from '../../kernel/modules/character/vitals';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
const CATEGORIES = ['academic', 'magic', 'combat', 'social', 'exploration', 'lifestyle'] as const;

export function CharacterSheetScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [c, setC] = useState<CharacterSheet | null>(null);
  const [v, setV] = useState<Vitals | null>(null);
  const [standing, setStanding] = useState<{ id: string; name_key: string; value: number; rank_key: string }[]>([]);
  const [record, setRecord] = useState<{ gpa: number | null; creditsEarned: number } | null>(null);
  const [jobs, setJobs] = useState<{ id: string; name_key: string; status: string | null; shifts_worked: number; earned: number }[]>([]);
  const [mana, setMana] = useState<{ mp: number; maxMp: number; corruption: number } | null>(null);
  const [mind, setMind] = useState<{ stress: number; band: string } | null>(null);
  useEffect(() => { kernel.api.query<typeof mind>('wellbeing.state').then(setMind).catch(() => undefined); }, []);
  const load = () => Promise.all([kernel.api.query<CharacterSheet | null>('character.sheet'), kernel.api.query<Vitals | null>('character.vitals'),
    kernel.api.query<typeof standing>('factions.all'), kernel.api.query<{ gpa: number | null; creditsEarned: number }>('academy.transcript'), kernel.api.query<typeof jobs>('work.jobs'), kernel.api.query<typeof mana>('magic.state')])
    .then(([a, b, f, r, j, m]) => { setC(a); setV(b); setStanding(f); setRecord(r); setJobs(j.filter((x) => x.status === 'employed')); setMana(m); }, fail);
  useEffect(() => { void load(); }, []);
  const raise = async (attribute: string) => { const out = await kernel.api.dispatch('character.raise_attribute', { attribute }); if (out.ok) await load(); };
  if (!c) return <main class="screen"><TopBar title={t('ui.sheet.title')} onBack={props.onBack} /><p class="faint">{t('ui.common.loading')}</p></main>;
  return (
    <main class="screen">
      <TopBar eyebrow={t('ui.sheet.title')} title={c.name} onBack={props.onBack} />
      <p class="muted" style={{ margin: 0 }}>{t(c.species.name_key)} · {t(c.background.name_key)} · {t('ui.sheet.age', { age: c.age })}</p>
      {v && (
        <section class="panel">
          <p class="eyebrow">{t('ui.sheet.combat')} · {t('ui.sheet.level', { level: v.level })}</p>
          <dl class="kv">
            <dt>{t('ui.sheet.hp')}</dt><dd class="mono">{v.hp} / {v.maxHp}</dd>
            <dt>{t('ui.sheet.sp')}</dt><dd class="mono">{v.sp} / {v.maxSp}</dd>
            {mind && <><dt>{t('ui.sheet.stress')}</dt><dd class={mind.stress >= 70 ? 'bad-text' : ''}>{t(`wellbeing.band.${mind.band}`)} <span class="mono faint">{mind.stress}</span></dd></>}
            {mana && <><dt>{t('ui.magic.wellspring')}</dt><dd class="mono">{mana.mp} / {mana.maxMp}{mana.corruption > 0 ? ` · ${t('ui.magic.corruption', { n: mana.corruption })}` : ''}</dd></>}
            <dt>{t('ui.sheet.ac')}</dt><dd class="mono">{v.ac}</dd>
            <dt>{t('ui.sheet.initiative')}</dt><dd class="mono">{sign(v.initiative)}</dd>
            <dt>{t('ui.sheet.weapon')}</dt><dd>{v.weapon.name_key ? t(v.weapon.name_key) : t('ui.sheet.unarmed')} <span class="mono faint">{v.weapon.damage}</span></dd>
            <dt>{t('ui.sheet.capacity')}</dt><dd class="mono">{v.capacity} kg</dd>
          </dl>
          {v.nextLevel && <p class="mono faint" style={{ margin: 0 }}>{t('ui.sheet.xp_level', { xp: v.experience, next: v.nextLevel })}</p>}
        </section>
      )}
      <section class="panel">
        <p class="eyebrow">{t('ui.sheet.standing')}</p>
        <dl class="kv">
          {standing.map((f) => <><dt>{t(f.name_key)}</dt><dd>{t(f.rank_key)} <span class="mono faint">{f.value > 0 ? '+' : ''}{Math.round(f.value)}</span></dd></>)}
          {record && <><dt>{t('ui.academy.gpa')}</dt><dd class="mono">{record.gpa ?? '—'} · {t('ui.academy.cr', { n: record.creditsEarned })}</dd></>}
          {jobs.map((j) => <><dt>{t(j.name_key)}</dt><dd class="mono faint">{t('ui.sheet.job_line', { n: j.shifts_worked, copper: j.earned })}</dd></>)}
        </dl>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.sheet.attributes')}</p>
        {v && v.attributePoints > 0 && <p class="tag warn">{t('ui.sheet.points', { n: v.attributePoints })}</p>}
        <dl class="kv">
          {ATTRIBUTES.map((a) => <><dt>{t(`attr.${a}`)}</dt><dd class="mono">{c.attributes[a].score} ({sign(c.attributes[a].modifier)}){v && v.attributePoints > 0 && c.attributes[a].score < 20 && <button class="btn compact inline" onClick={() => raise(a)}>{t('ui.sheet.raise')}</button>}</dd></>)}
        </dl>
      </section>
      {CATEGORIES.map((cat) => (
        <section class="panel" key={cat}>
          <p class="eyebrow">{t(`skill_category.${cat}`)}</p>
          <ul class="list">
            {c.skills.filter((s) => s.category === cat).sort((a, b) => b.xp - a.xp || a.id.localeCompare(b.id)).map((s) => {
              const prev = [0, 60, 200, 500, 1100, 2300][s.level]!;
              const pct = s.next ? Math.min(100, ((s.xp - prev) / (s.next - prev)) * 100) : 100;
              return (
                <li key={s.id} class={`skill-row ${s.level > 0 ? 'trained' : ''}`}>
                  <span class="skill-name">{t(s.name_key)} <span class="faint mono">{t(`attr.${s.attribute}.short`)}</span></span>
                  <span class="tag">{t(`proficiency.${PROFICIENCY[s.level]}`)}</span>
                  {s.xp > 0 && <span class="xp" title={s.next ? t('ui.sheet.xp', { xp: Math.floor(s.xp), next: s.next }) : ''}><span style={{ width: `${pct}%` }} /></span>}
                  {s.capped && s.next && s.xp >= s.next - 1 && <span class="faint" style={{ gridColumn: '1 / -1', fontSize: 'var(--fs-xs)' }}>{t('ui.sheet.self_cap')}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}
