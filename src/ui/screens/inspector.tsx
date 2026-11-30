import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../icons';
import type { DialogueFlow, InspectView } from '../../kernel/engine';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

/**
 * Content inspector (Part 22): every loaded pack and what it adds, load
 * problems, the author analysis (unreachable or unwinnable content), and any
 * dialogue as a flow — each node with its text, its choices, their conditions,
 * checks and branches, and where each leads.
 */
export function InspectorScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [v, setV] = useState<InspectView | null>(null);
  const [filter, setFilter] = useState('');
  const [flow, setFlow] = useState<DialogueFlow | null>(null);
  useEffect(() => { kernel.api.inspect().then(setV).catch(fail); }, []);
  const show = (id: string) => kernel.api.dialogueFlow(id).then(setFlow).catch(fail);

  if (!v) return <main class="screen"><TopBar title={t('ui.inspector.title')} onBack={props.onBack} /><p class="faint">{t('ui.common.loading')}</p></main>;
  if (flow) return <FlowView flow={flow} onBack={() => setFlow(null)} />;
  const shown = v.dialogues.filter((d) => !filter || d.id.includes(filter) || (d.npc ?? '').includes(filter));
  return (
    <main class="screen inspector">
      <TopBar title={t('ui.inspector.title')} onBack={props.onBack} />
      <section class="panel">
        <p class="eyebrow">{t('ui.inspector.packs')}</p>
        <ul class="list">{v.packs.map((p) => (
          <li key={p.id}><div class="slot-head"><span>{p.name} <span class="faint mono">{p.id} {p.version}</span></span></div>
            <span class="mono faint meta">{Object.entries(p.types).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`).join(' · ')}</span></li>))}</ul>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.inspector.findings', { n: v.findings.length + v.issues.length })}</p>
        {v.findings.length + v.issues.length === 0 && <p class="faint">{t('ui.inspector.clean')}</p>}
        <ul class="list mono issue-list">
          {v.issues.map((i, n) => <li key={`i${n}`} class={i.severity === 'error' ? 'bad-text' : ''}><span class="faint">{i.pack}/{i.path}</span> {i.message}</li>)}
          {v.findings.map((f, n) => <li key={`f${n}`}><span class="tag">{t(`ui.inspector.kind.${f.kind}`)}</span> <span class="faint">{f.pack}/{f.path}</span> {f.message}</li>)}
        </ul>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.inspector.dialogues', { n: v.dialogues.length })}</p>
        <input class="input" type="search" value={filter} placeholder={t('ui.inspector.filter')} aria-label={t('ui.inspector.filter')} onInput={(e) => setFilter((e.currentTarget as HTMLInputElement).value.trim())} />
        <ul class="list">{shown.slice(0, 80).map((d) => (
          <li key={d.id}><button class="btn ghost mod-row" onClick={() => void show(d.id)}><span class="mono">{d.id}</span><span class="faint">{d.pack} · {t('ui.inspector.nodes', { n: d.nodes })}</span></button></li>))}</ul>
        {shown.length > 80 && <p class="faint">{t('ui.inspector.more', { n: shown.length - 80 })}</p>}
      </section>
    </main>
  );
}

function FlowView(props: { flow: DialogueFlow; onBack: () => void }) {
  const t = useT();
  const f = props.flow;
  const go = (id: string | null) => { if (id) document.getElementById(`node-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  return (
    <main class="screen inspector">
      <TopBar eyebrow={t('ui.inspector.flow')} title={f.id} onBack={props.onBack} />
      {f.offer && <p class="mono faint">{t('ui.inspector.offer')}: {t(f.offer.label_key)}{f.offer.conditions ? ` — if ${f.offer.conditions}` : ''}</p>}
      <ol class="flow">
        {f.nodes.map((n) => (
          <li key={n.id} id={`node-${n.id}`} class={`flow-node ${n.id === f.start ? 'start' : ''}`}>
            <p class="mono eyebrow">{n.id}{n.id === f.start ? ` · ${t('ui.inspector.start')}` : ''}{n.end ? ` · ${t('ui.inspector.end')}` : ''}</p>
            <p class="prose">{t(n.text_key)}</p>
            {n.effects.length > 0 && <p class="mono faint flow-fx"><Icon name="settings" size={12} /> {n.effects.join(' ')}</p>}
            {n.next && <button class="btn compact ghost" onClick={() => go(n.next)}>→ {n.next}</button>}
            {n.choices.length > 0 && <ul class="list">{n.choices.map((c) => (
              <li key={c.id} class="flow-choice">
                <span>{t(c.text_key)} <span class="mono faint">{c.id}</span></span>
                {c.conditions && <span class="mono faint flow-fx">if {c.conditions}</span>}
                {c.effects.length > 0 && <span class="mono faint flow-fx"><Icon name="settings" size={12} /> {c.effects.join(' ')}</span>}
                <span class="row wrap">
                  {c.check && <><span class="tag">{c.check.label}</span><button class="btn compact ghost" onClick={() => go(c.check!.success)}>✓ {c.check.success}</button><button class="btn compact ghost" onClick={() => go(c.check!.failure)}>✗ {c.check.failure}</button></>}
                  {c.branches.map((b, i) => <button key={i} class="btn compact ghost" title={b.if} onClick={() => go(b.next)}>⑂ {b.next}</button>)}
                  {c.next && <button class="btn compact ghost" onClick={() => go(c.next)}>→ {c.next}</button>}
                </span>
                {c.branches.map((b, i) => <span key={`b${i}`} class="mono faint flow-fx">⑂ {b.next} if {b.if}</span>)}
              </li>))}</ul>}
          </li>
        ))}
      </ol>
    </main>
  );
}
