import { useEffect, useState } from 'preact/hooks';
import type { CalendarDef } from '../../kernel/content/schema';
import type { ChronicleEntry, QuestView } from '../../kernel/modules/story/story.module';
import { TopBar } from '../components';
import { formatWorldMinute } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { storyParams } from '../story-text';

/** Tasks in hand and finished, and the chronicle: what you did and what came of it. */
export function JournalScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [quests, setQuests] = useState<QuestView[] | null>(null);
  const [chron, setChron] = useState<ChronicleEntry[]>([]);
  const [cal, setCal] = useState<CalendarDef | null>(null);
  const [name, setName] = useState('');
  const [tab, setTab] = useState<'tasks' | 'chronicle'>('tasks');
  useEffect(() => {
    Promise.all([kernel.api.query<QuestView[]>('story.quests'), kernel.api.query<ChronicleEntry[]>('story.chronicle', { limit: 200 }), kernel.api.query<CalendarDef>('clock.calendar'), kernel.api.query<{ name: string } | null>('character.sheet')])
      .then(([q, c, k, s]) => { setQuests(q); setChron(c); setCal(k); setName(s?.name ?? ''); }).catch(fail);
  }, []);
  const active = quests?.filter((q) => q.status === 'active') ?? [];
  const done = quests?.filter((q) => q.status !== 'active') ?? [];
  return (
    <main class="screen journal">
      <TopBar title={t('ui.journal.title')} onBack={props.onBack} />
      <div class="row" role="tablist">
        {(['tasks', 'chronicle'] as const).map((x) => <button key={x} role="tab" aria-selected={tab === x} class={`btn compact ${tab === x ? 'primary' : ''}`} onClick={() => setTab(x)}>{t(`ui.journal.${x}`)}</button>)}
      </div>
      {tab === 'tasks' && (
        <>
          <section class="panel">
            <p class="eyebrow">{t('ui.journal.active')}</p>
            {quests && active.length === 0 && <p class="faint">{t('ui.journal.none_active')}</p>}
            {active.map((q) => (
              <article key={q.id} class="quest">
                <h3>{t(q.name_key)}{q.category === 'main' && <span class="tag warn"> {t('ui.journal.main')}</span>}</h3>
                <p class="prose muted">{t(q.stage.journal_key, { player: name })}</p>
                <ul class="objectives">
                  {q.objectives.map((o) => <li key={o.id} class={o.done ? 'done' : ''}><span aria-hidden="true">{o.done ? '✓' : '○'}</span> {t(o.text_key)}</li>)}
                </ul>
              </article>
            ))}
          </section>
          {done.length > 0 && (
            <section class="panel">
              <p class="eyebrow">{t('ui.journal.finished')}</p>
              {done.map((q) => (
                <article key={q.id} class="quest finished">
                  <h3>{t(q.name_key)} <span class={`tag ${q.status === 'failed' ? 'bad' : ''}`}>{t(`ui.journal.${q.status}`)}</span></h3>
                  {q.outcome_key && <p class="prose muted">{t(q.outcome_key, { quest: t(q.name_key) })}</p>}
                </article>
              ))}
            </section>
          )}
        </>
      )}
      {tab === 'chronicle' && (
        <section class="panel">
          {chron.length === 0 && <p class="faint">{t('ui.journal.chronicle_empty')}</p>}
          <ul class="list chronicle">
            {chron.map((e) => (
              <li key={e.id}>
                <span class="mono faint">{cal ? formatWorldMinute(t, cal, e.at) : e.at}</span>
                <span>{t(e.text_key, storyParams(t, e.params, { player: name }))}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}
