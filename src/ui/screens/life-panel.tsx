import type { JSX } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { formatMinutes } from '../format';

/** What a timed action reported, for the location screen's result area. */
export interface LifeResult { check: CheckOutcome | null; lines: string[] }
interface Slot { left: number; index?: number }
interface AcademyHere {
  classes: { id: string; name_key: string; slot: Slot | null; attendedToday: boolean; exam: boolean }[];
  clubs: { id: string; name_key: string; slot: Slot | null }[];
  research: { id: string; name_key: string; progress: number; hours: number }[];
}
interface JobHere { id: string; name_key: string; employed: boolean; wage: number; shift: Slot | null; workedToday: boolean; blocked: string | null }
interface Gather { id: string; name_key: string; kind: string; minutes: number; blocked: string | null }
interface Plot { plot_id: string; status: 'empty' | 'growing' | 'ready' | 'withered'; crop_name_key: string | null; growth: number; days: number | null; thirsty: boolean }
interface Residence { id: string; name_key: string; rent_per_week: number; comfort: number; status: string | null; here: boolean; starting: boolean; storage_kg: number; stored_kg: number; price: number | null; owned: boolean; household: string[] }
interface Recipe { id: string; here: boolean }
interface Inv { items: { item: { id: string; name_key: string; bound: boolean; value: number }; quantity: number }[] }
interface Crop { id: string; name_key: string; seed: string }

/**
 * Everything the academy, work, homes, gardens and the wild offer where the
 * player stands — one panel, so the location screen stays one screen.
 */
export function LifePanel(props: {
  stamp: number; busy: boolean; location: string; tags: string[];
  run: (type: string, payload: Record<string, unknown>, describe: (r: Record<string, unknown>) => string[]) => void;
  onCrafting: () => void; onHome: (residence: string) => void;
}) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [ac, setAc] = useState<AcademyHere | null>(null);
  const [jobs, setJobs] = useState<JobHere[]>([]);
  const [gather, setGather] = useState<Gather[]>([]);
  const [plots, setPlots] = useState<Plot[]>([]);
  const [homes, setHomes] = useState<Residence[]>([]);
  const [canCraft, setCanCraft] = useState(false);
  const [inv, setInv] = useState<Inv | null>(null);
  const [crops, setCrops] = useState<Crop[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [stall, setStall] = useState<Record<string, number>>({});

  useEffect(() => {
    Promise.all([
      kernel.api.query<AcademyHere>('academy.here'), kernel.api.query<JobHere[]>('work.here'), kernel.api.query<Gather[]>('gathering.here'),
      kernel.api.query<Plot[]>('farming.plots', { location: props.location }), kernel.api.query<Residence[]>('housing.residences'),
      kernel.api.query<Recipe[]>('crafting.recipes'), kernel.api.query<Inv>('inventory.of'),
      kernel.api.query<{ id: string; name_key: string }[]>('inventory.item_names'),
    ]).then(([a, j, g, p, h, r, i, n]) => {
      setAc(a); setJobs(j); setGather(g); setPlots(p); setHomes(h.filter((x) => x.here)); setCanCraft(r.some((x) => x.here)); setInv(i);
      setNames(Object.fromEntries(n.map((x) => [x.id, x.name_key])));
    }).catch(fail);
    kernel.api.query<Crop[]>('farming.crops').then(setCrops).catch(() => undefined);
  }, [props.stamp, props.location]);

  const item = (id: string) => t(names[id] ?? id);
  const gained = (r: Record<string, unknown>) => {
    const p = r['practice'] as { gained: number; improved: boolean } | null | undefined;
    return p && p.gained > 0 ? [t('ui.life.practised', { xp: p.gained })] : [];
  };
  const minutes = (r: Record<string, unknown>) => (typeof r['minutes'] === 'number' ? [t('ui.life.took', { time: formatMinutes(t, r['minutes'] as number) })] : []);
  const found = (r: Record<string, unknown>) => {
    const xs = (r['items'] as { item: string; quantity: number }[] | undefined) ?? [];
    return xs.length ? [t('ui.life.found', { items: xs.map((x) => `${item(x.item)} ×${x.quantity}`).join(t('ui.common.list_sep')) })] : [t('ui.life.found_nothing')];
  };
  const sellable = inv?.items.filter((x) => !x.item.bound && x.item.value > 0) ?? [];
  const seeds = crops.filter((c) => (inv?.items ?? []).some((x) => x.item.id === c.seed));
  const sections: JSX.Element[] = [];

  for (const c of ac?.classes ?? []) {
    if (c.slot && !c.attendedToday && c.slot.left >= 10) sections.push(
      <li key={`class-${c.id}`}><span class="slot-head"><span>{t(c.name_key)}</span><span class="tag warn">{t('ui.life.in_session')}</span></span>
        <div class="row"><button class="btn compact primary" disabled={props.busy} onClick={() => props.run('academy.attend', { course: c.id }, (r) => [t(r['counted'] ? 'ui.life.attended' : 'ui.life.attended_late'), ...minutes(r), ...gained(r)])}>{t('ui.life.attend')}</button></div></li>);
    if (c.exam) sections.push(
      <li key={`exam-${c.id}`}><span class="slot-head"><span>{t(c.name_key)}</span><span class="tag warn">{t('ui.life.exam_day')}</span></span>
        <div class="row"><button class="btn compact primary" disabled={props.busy} onClick={() => props.run('academy.take_exam', { course: c.id }, (r) => [t(r['passed'] ? 'ui.life.exam_passed' : 'ui.life.exam_failed', { grade: String(r['grade']) }), ...(Number(r['attendanceBonus']) ? [t('ui.life.attendance_bonus', { n: Number(r['attendanceBonus']) })] : [])])}>{t('ui.life.sit_exam')}</button></div></li>);
  }
  for (const c of ac?.clubs ?? []) if (c.slot && c.slot.left >= 10) sections.push(
    <li key={`club-${c.id}`}><span class="slot-head"><span>{t(c.name_key)}</span><span class="tag warn">{t('ui.life.meeting')}</span></span>
      <div class="row"><button class="btn compact primary" disabled={props.busy} onClick={() => props.run('academy.attend_club', { club: c.id }, (r) => [t('ui.life.club_done', { n: (r['members'] as string[]).length }), ...minutes(r), ...gained(r)])}>{t('ui.life.join_meeting')}</button></div></li>);
  for (const r of ac?.research ?? []) sections.push(
    <li key={`res-${r.id}`}><span class="slot-head"><span>{t(r.name_key)}</span><span class="mono faint">{Math.floor(r.progress)}/{r.hours} h</span></span>
      <span class="need-bar" role="meter" aria-valuemin={0} aria-valuemax={r.hours} aria-valuenow={r.progress}><span style={{ width: `${(r.progress / r.hours) * 100}%` }} /></span>
      <div class="row">{[1, 2, 4].map((h) => <button key={h} class="btn compact" disabled={props.busy} onClick={() => props.run('academy.research', { research: r.id, hours: h }, (x) => [t(x['completed'] ? 'ui.life.research_done' : 'ui.life.research_progress', { progress: Math.floor(Number(x['progress'])), hours: Number(x['hours']) }), ...minutes(x)])}>{formatMinutes(t, h * 60)}</button>)}</div></li>);
  for (const j of jobs) sections.push(
    <li key={`job-${j.id}`}><span class="slot-head"><span>{t(j.name_key)}</span><span class="mono faint">{t('ui.life.wage', { n: j.wage })}</span></span>
      {j.employed ? (j.shift && !j.workedToday && j.shift.left >= 30
        ? <div class="row"><button class="btn compact primary" disabled={props.busy} onClick={() => props.run('work.shift', { job: j.id }, (r) => [t('ui.life.paid', { n: Number(r['pay']) }), ...minutes(r), ...(r['dismissed'] ? [t('ui.life.dismissed')] : [])])}>{t('ui.life.work_shift')}</button></div>
        : <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t(j.workedToday ? 'work.worked_today' : 'work.no_shift_now')}</span>)
        : j.blocked ? <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t(j.blocked)}</span>
          : <div class="row"><button class="btn compact" disabled={props.busy} onClick={() => props.run('work.apply', { job: j.id }, () => [t('ui.life.hired')])}>{t('ui.life.apply')}</button></div>}</li>);
  for (const g of gather) sections.push(
    <li key={`g-${g.id}`}><span class="slot-head"><span>{t(g.name_key)}</span><span class="mono faint">{formatMinutes(t, g.minutes)}</span></span>
      {g.blocked ? <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t(g.blocked)}</span>
        : <div class="row"><button class="btn compact primary" disabled={props.busy} onClick={() => props.run('gathering.go', { table: g.id }, (r) => [...found(r), ...minutes(r)])}>{t('ui.life.go')}</button></div>}</li>);
  for (const p of plots) sections.push(
    <li key={p.plot_id}><span class="slot-head"><span>{t('ui.life.plot', { n: p.plot_id.split('#')[1] ?? '' })}{p.crop_name_key ? ` · ${t(p.crop_name_key)}` : ''}</span>
      <span class={`tag ${p.status === 'ready' ? 'warn' : p.status === 'withered' ? 'bad' : ''}`}>{t(`ui.life.plot_${p.status}`)}{p.status === 'growing' && p.days ? ` ${p.growth}/${p.days}` : ''}</span></span>
      <div class="row wrap">
        {p.status === 'empty' && seeds.map((c) => <button key={c.id} class="btn compact" disabled={props.busy} onClick={() => props.run('farming.plant', { plot: p.plot_id, crop: c.id }, () => [t('ui.life.planted', { crop: t(c.name_key) })])}>{t('ui.life.plant', { crop: t(c.name_key) })}</button>)}
        {p.status === 'empty' && seeds.length === 0 && <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{t('ui.life.no_seeds')}</span>}
        {p.status === 'growing' && <button class={`btn compact ${p.thirsty ? 'primary' : ''}`} disabled={props.busy} onClick={() => props.run('farming.water', { plot: p.plot_id }, () => [t('ui.life.watered')])}>{t('ui.life.water')}</button>}
        {p.status === 'ready' && <button class="btn compact primary" disabled={props.busy} onClick={() => props.run('farming.harvest', { plot: p.plot_id }, (r) => [t('ui.life.harvested', { items: `${item(String(r['item']))} ×${Number(r['quantity'])}` })])}>{t('ui.life.harvest')}</button>}
        {p.status === 'withered' && <button class="btn compact" disabled={props.busy} onClick={() => props.run('farming.clear', { plot: p.plot_id }, () => [])}>{t('ui.life.clear')}</button>}
      </div></li>);
  for (const h of homes) sections.push(
    <li key={`home-${h.id}`}><span class="slot-head"><span>{t(h.name_key)}</span>
      {h.status === 'active' ? <span class="tag warn">{t(h.owned ? 'ui.life.owned_home' : 'ui.life.your_home')}</span>
        : <span class="mono faint">{[h.rent_per_week > 0 ? t('ui.life.rent', { n: h.rent_per_week }) : null, h.price ? t('ui.life.price', { n: h.price }) : null].filter(Boolean).join(' · ')}</span>}</span>
      {h.household.length > 0 && <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.life.household', { n: h.household.length })}</p>}
      <div class="row wrap">
        {h.status === 'active' && <button class="btn compact" disabled={props.busy} onClick={() => props.onHome(h.id)}>{t('ui.life.storage', { used: h.stored_kg, cap: h.storage_kg })}</button>}
        {h.status !== 'active' && h.rent_per_week > 0 && <button class="btn compact primary" disabled={props.busy} onClick={() => props.run('housing.rent', { residence: h.id }, () => [t('ui.life.moved_in')])}>{t('ui.life.rent_it')}</button>}
        {!h.owned && h.price && <button class="btn compact" disabled={props.busy} onClick={() => props.run('housing.buy', { residence: h.id }, () => [t('ui.life.bought')])}>{t('ui.life.buy_it', { n: h.price })}</button>}
        {h.status === 'active' && !h.starting && !h.owned && <button class="btn compact danger" disabled={props.busy} onClick={() => props.run('housing.leave', { residence: h.id }, () => [t('ui.life.moved_out')])}>{t('ui.life.give_up')}</button>}
      </div></li>);
  if (canCraft) sections.push(<li key="craft"><div class="row"><button class="btn compact primary" onClick={props.onCrafting}>{t('ui.life.open_crafting')}</button></div></li>);
  if (props.tags.includes('market_stalls') && sellable.length) sections.push(
    <li key="stall"><span class="slot-head"><span>{t('ui.life.stall')}</span><span class="faint">{t('ui.life.stall_hint')}</span></span>
      <div class="row wrap">{sellable.map((x) => (
        <button key={x.item.id} class={`btn compact ${stall[x.item.id] ? 'primary' : ''}`} onClick={() => setStall((s) => ({ ...s, [x.item.id]: ((s[x.item.id] ?? 0) + 1) % (x.quantity + 1) }))}>
          {t(x.item.name_key)}{stall[x.item.id] ? ` ×${stall[x.item.id]}` : ''}
        </button>))}</div>
      <div class="row"><button class="btn compact primary" disabled={props.busy || !Object.values(stall).some((n) => n > 0)} onClick={() => {
        const items = Object.entries(stall).filter(([, n]) => n > 0).map(([i, quantity]) => ({ item: i, quantity }));
        setStall({});
        props.run('work.stall', { items }, (r) => [t('ui.life.stall_sold', { n: Number(r['copper']) })]);
      }}>{t('ui.life.open_stall')}</button></div></li>);

  if (!sections.length) return null;
  return (
    <section class="panel">
      <p class="eyebrow">{t('ui.life.heading')}</p>
      <ul class="list activities">{sections}</ul>
    </section>
  );
}
