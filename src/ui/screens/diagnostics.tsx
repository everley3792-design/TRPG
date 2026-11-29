import { useEffect, useState } from 'preact/hooks';
import type { LogEntry } from '../../kernel/core/logger';
import type { Diagnostics } from '../../kernel/engine';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

export function DiagnosticsScreen(props: { onBack: () => void; log: LogEntry[] }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [d, setD] = useState<Diagnostics | null>(null);
  useEffect(() => { kernel.api.diagnostics().then(setD, fail); }, []);

  return (
    <main class="screen">
      <TopBar title={t('ui.title.diagnostics')} onBack={props.onBack} />
      {!d ? <p class="faint">{t('ui.common.loading')}</p> : (
        <>
          <section class="panel">
            <p class="eyebrow">{t('ui.diag.kernel')}</p>
            <dl class="kv">
              <dt>game</dt><dd class="mono">{d.gameVersion}</dd>
              <dt>save schema</dt><dd class="mono">{d.schemaVersion}</dd>
              <dt>modules</dt><dd class="mono">{d.session?.modules.join(', ') ?? '—'}</dd>
              <dt>actions</dt><dd class="mono">{d.session?.actionCount ?? '—'}</dd>
              <dt>events</dt><dd class="mono">{d.session?.eventCount ?? '—'}</dd>
              <dt>NPCs by level</dt><dd class="mono">{d.session?.npcLevels ? `L1 ${d.session.npcLevels['1']} · L2 ${d.session.npcLevels['2']} · L3 ${d.session.npcLevels['3']} · L4 ${d.session.npcLevels['4']}` : '—'}</dd>
              <dt>invariants</dt><dd class="mono">{d.session ? (d.session.problems.length ? d.session.problems.map((p) => `${p.module}: ${p.problem}`).join('; ') : 'ok') : '—'}</dd>
            </dl>
          </section>
          <section class="panel">
            <p class="eyebrow">{t('ui.diag.content')}</p>
            <ul class="list">
              {d.packs.map((p) => <li key={p.id}><span>{p.id} <span class="faint">{p.version}</span></span><span class="mono faint">{p.definitions} definitions · {p.hash}</span></li>)}
            </ul>
            <p class="eyebrow">{t('ui.diag.issues')}</p>
            {d.contentIssues.length === 0 ? <p class="faint mono" style={{ margin: 0 }}>none</p> : (
              <ul class="list">{d.contentIssues.map((i) => <li><span class={`tag ${i.severity === 'error' ? 'bad' : 'warn'}`}>{i.severity}</span><span class="mono">{i.pack}/{i.path}: {i.message}</span></li>)}</ul>
            )}
          </section>
          {d.session && (
            <section class="panel">
              <p class="eyebrow">{t('ui.diag.actions')}</p>
              <ul class="list">
                {d.session.recentActions.map((a) => <li key={a.action_id}><span class="event-type">{a.command}</span><span class="mono faint">{a.action_id} · {a.source} · {a.started_minute}→{a.ended_minute} · {a.status}</span></li>)}
              </ul>
            </section>
          )}
          {d.session && (
            <section class="panel">
              <p class="eyebrow">{t('ui.harness.events')}</p>
              {d.session.recentEvents.length === 0 ? <p class="faint" style={{ margin: 0 }}>{t('ui.harness.no_events')}</p> : (
                <ul class="list">
                  {d.session.recentEvents.map((e) => <li key={e.event_id}><span class="event-type">{e.type}</span><span class="mono faint">{e.event_id} · {e.action_id} · minute {e.world_minute}{e.status !== 'delivered' ? ` · ${e.status}` : ''}</span></li>)}
                </ul>
              )}
            </section>
          )}
          <section class="panel">
            <p class="eyebrow">{t('ui.diag.log')}</p>
            {props.log.length === 0 ? <p class="faint mono" style={{ margin: 0 }}>no warnings or errors</p> : (
              <ul class="list">{props.log.slice(-30).reverse().map((e) => <li key={e.seq}><span class={`tag ${e.level === 'error' ? 'bad' : 'warn'}`}>{e.level} · {e.scope}</span><span class="mono">{e.message}{e.data ? ` ${JSON.stringify(e.data)}` : ''}</span></li>)}</ul>
            )}
          </section>
        </>
      )}
    </main>
  );
}
