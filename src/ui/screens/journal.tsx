import { useEffect, useState } from 'preact/hooks';
import type { CalendarDef } from '../../kernel/content/schema';
import type { ChronicleEntry, QuestView } from '../../kernel/modules/story/story.module';
import { Badge, EmptyState, Loading, Tabs, TopBar } from '../components';
import { Icon } from '../icons';
import { formatWorldMinute } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { storyParams } from '../story-text';

/** Tasks in hand and finished, and the chronicle: what you did and what came of it. */
export function JournalScreen(_props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [quests, setQuests] = useState<QuestView[] | null>(null);
  const [chron, setChron] = useState<ChronicleEntry[]>([]);
  const [cal, setCal] = useState<CalendarDef | null>(null);
  const [name, setName] = useState('');
  const [tab, setTab] = useState<'active' | 'completed' | 'failed' | 'chronicle'>('active');
  useEffect(() => {
    Promise.all([kernel.api.query<QuestView[]>('story.quests'), kernel.api.query<ChronicleEntry[]>('story.chronicle', { limit: 200 }), kernel.api.query<CalendarDef>('clock.calendar'), kernel.api.query<{ name: string } | null>('character.sheet')])
      .then(([q, c, k, s]) => { setQuests(q); setChron(c); setCal(k); setName(s?.name ?? ''); }).catch(fail);
  }, []);
  const active = (quests?.filter((q) => q.status === 'active') ?? []).sort((a, b) => Number(b.category === 'main') - Number(a.category === 'main'));
  const done = quests?.filter((q) => q.status === 'completed') ?? [];
  const failed = quests?.filter((q) => q.status !== 'active' && q.status !== 'completed') ?? [];
  if (!quests) return <main class="screen"><TopBar title={t('ui.journal.title')} /><Loading /></main>;
  return (
    <main class="screen journal">
      <TopBar title={t('ui.journal.title')} />
      <Tabs label={t('ui.journal.title')} value={tab} onChange={setTab} tabs={[
        { id: 'active', label: t('ui.journal.active'), count: active.length },
        { id: 'completed', label: t('ui.journal.tab_done'), count: done.length },
        ...(failed.length ? [{ id: 'failed' as const, label: t('ui.journal.tab_failed'), count: failed.length }] : []),
        { id: 'chronicle', label: t('ui.journal.chronicle') },
      ]} />
      {tab === 'active' && (active.length === 0 ? <EmptyState icon="journal" title={t('ui.journal.none_active')} hint={t('ui.journal.none_active_hint')} /> : (
        <div class="stack">
          {active.map((q) => {
            const left = q.objectives.filter((o) => !o.done).length;
            return (
              <article key={q.id} class={`quest-card ${q.category === 'main' ? 'main' : ''}`}>
                <div class="between">
                  <h3>{t(q.name_key)}</h3>
                  {q.category === 'main' ? <Badge tone="warn">{t('ui.journal.main')}</Badge> : <Badge>{t('ui.journal.left', { n: left })}</Badge>}
                </div>
                <p class="prose muted small">{t(q.stage.journal_key, { player: name })}</p>
                <ul class="objectives">
                  {q.objectives.map((o) => <li key={o.id} class={o.done ? 'done' : ''}><Icon name={o.done ? 'check' : 'minus'} size={14} label={t(o.done ? 'ui.journal.obj_done' : 'ui.journal.obj_open')} /> {t(o.text_key)}</li>)}
                </ul>
              </article>
            );
          })}
        </div>
      ))}
      {(tab === 'completed' || tab === 'failed') && ((tab === 'completed' ? done : failed).length === 0 ? <EmptyState icon="check" title={t('ui.journal.none_done')} /> : (
        <div class="stack">
          {(tab === 'completed' ? done : failed).map((q) => (
            <article key={q.id} class="quest-card finished">
              <div class="between"><h3>{t(q.name_key)}</h3><Badge tone={q.status === 'failed' ? 'bad' : 'good'}>{t(`ui.journal.${q.status}`)}</Badge></div>
              {q.outcome_key && <p class="prose muted small">{t(q.outcome_key, { quest: t(q.name_key) })}</p>}
            </article>
          ))}
        </div>
      ))}
      {tab === 'chronicle' && (chron.length === 0 ? <EmptyState icon="history" title={t('ui.journal.chronicle_empty')} /> : (
        <ol class="timeline">
          {chron.map((e) => (
            <li key={e.id}>
              <span class="meta">{cal ? formatWorldMinute(t, cal, e.at) : e.at}</span>
              <span class="small">{t(e.text_key, storyParams(t, e.params, { player: name }))}</span>
            </li>
          ))}
        </ol>
      ))}
    </main>
  );
}
