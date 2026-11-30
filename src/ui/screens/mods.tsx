import { useEffect, useRef, useState } from 'preact/hooks';
import type { ModsView } from '../../kernel/engine';
import type { ModEntry } from '../../kernel/mods/manager';
import { Confirm, TopBar } from '../components';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';

const STATUS_TONE: Record<ModEntry['status'], string> = { active: 'warn', disabled: '', failed: 'bad' };

/**
 * Installed mods: install from a file on the device, switch on and off, change
 * load order, uninstall, and read each mod's report (problems, what it replaces,
 * who depends on it). Content is fixed while the game runs, so changes apply on
 * restart — offered, never forced. Reached from the title screen (no world open).
 */
export function ModsScreen(props: { onBack: () => void; onInspect: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [view, setView] = useState<ModsView | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const picker = useRef<HTMLInputElement>(null);

  useEffect(() => { kernel.api.mods().then(setView).catch(fail); }, []);
  const run = async (fn: () => Promise<ModsView>) => {
    if (busy) return;
    setBusy(true);
    try { setView(await fn()); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const install = async (file: File) => run(async () => {
    const r = await kernel.api.installMod(new Uint8Array(await file.arrayBuffer()));
    notify('info', r.installed.replaced ? t('ui.mods.updated', { id: r.installed.id, from: r.installed.replaced }) : t('ui.mods.installed', { id: r.installed.id }));
    setOpen(r.installed.id);
    return r;
  });

  if (!view) return <main class="screen"><TopBar title={t('ui.mods.title')} onBack={props.onBack} /><p class="faint">{t('ui.common.loading')}</p></main>;
  // Show what will load next time; flag where it differs from what is running.
  const entries = view.next.mods;
  const installed = entries.filter((m) => !m.builtIn);
  const builtIn = entries.filter((m) => m.builtIn);
  const position = (id: string) => view.next.loadOrder.indexOf(id);
  return (
    <main class="screen mods">
      <TopBar title={t('ui.mods.title')} onBack={props.onBack} />
      <p class="prose muted">{t('ui.mods.intro')}</p>
      <div class="row wrap">
        <button class="btn compact primary" disabled={busy} onClick={() => picker.current?.click()}>{t('ui.mods.install')}</button>
        <input ref={picker} type="file" accept=".arcmod,.json,application/json,application/octet-stream" hidden onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; (e.currentTarget as HTMLInputElement).value = ''; if (f) void install(f); }} />
        <button class="btn compact" onClick={props.onInspect}>{t('ui.mods.inspect')}</button>
      </div>
      {view.pendingRestart && (
        <section class="panel notice" role="status">
          <p>{t('ui.mods.pending')}</p>
          <button class="btn compact primary" onClick={() => location.reload()}>{t('ui.mods.restart')}</button>
        </section>
      )}
      {view.unreadable.length > 0 && (
        <section class="panel"><p class="eyebrow bad-text">{t('ui.mods.unreadable')}</p>
          <ul class="list">{view.unreadable.map((u) => <li key={u.file} class="mono faint">{u.file}: {u.error}</li>)}</ul></section>
      )}

      <section class="panel">
        <p class="eyebrow">{t('ui.mods.installed_list', { n: installed.length })}</p>
        {installed.length === 0 && <p class="faint">{t('ui.mods.none')}</p>}
        <ul class="list">
          {installed.map((m) => (
            <li key={m.id}>
              <button class="btn ghost mod-row" aria-expanded={open === m.id} onClick={() => setOpen(open === m.id ? null : m.id)}>
                <span>{m.manifest?.name ?? m.id} <span class="faint mono">{m.manifest?.version ?? ''}</span></span>
                <span class={`tag ${STATUS_TONE[m.status]}`}>{t(`ui.mods.status.${m.status}`)}{m.status === 'active' && position(m.id) >= 0 ? ` · #${position(m.id) + 1}` : ''}</span>
              </button>
              {open === m.id && <ModDetails t={t} m={m} busy={busy}
                onToggle={() => run(() => kernel.api.setModEnabled(m.id, !m.enabled))}
                onOrder={(d) => run(() => kernel.api.setModOrder(m.id, m.loadOrder + d))}
                onResetOrder={() => run(() => kernel.api.setModOrder(m.id, null))}
                onRemove={() => setRemoving(m.id)} />}
            </li>
          ))}
        </ul>
      </section>

      <section class="panel">
        <p class="eyebrow">{t('ui.mods.built_in')}</p>
        <ul class="list">{builtIn.map((m) => (
          <li key={m.id} class="slot-head"><span>{m.manifest?.name ?? m.id} <span class="faint mono">{m.manifest?.version}</span></span>
            <span class="faint">{t('ui.mods.definitions', { n: m.definitions })}</span></li>))}</ul>
        {view.next.coreIssues.some((i) => i.severity === 'error') && <p class="bad-text">{t('ui.mods.core_broken')}</p>}
      </section>

      {removing && <Confirm danger text={t('ui.mods.uninstall_confirm', { id: removing })} onNo={() => setRemoving(null)}
        onYes={() => { const id = removing; setRemoving(null); setOpen(null); void run(() => kernel.api.uninstallMod(id)); }} />}
    </main>
  );
}

function ModDetails(props: { t: Translate; m: ModEntry; busy: boolean; onToggle: () => void; onOrder: (delta: number) => void; onResetOrder: () => void; onRemove: () => void }) {
  const { t, m } = props;
  const errors = m.issues.filter((i) => i.severity === 'error');
  const warnings = m.issues.filter((i) => i.severity === 'warning');
  return (
    <div class="panel inset mod-details">
      {m.manifest?.description && <p class="prose muted">{m.manifest.description}</p>}
      <dl class="kv">
        <dt>{t('ui.mods.author')}</dt><dd>{m.manifest?.author ?? '—'}</dd>
        <dt>{t('ui.mods.id')}</dt><dd class="mono">{m.id}</dd>
        <dt>{t('ui.mods.game_version')}</dt><dd class="mono">{m.manifest?.game_version ?? '—'}</dd>
        {m.manifest && m.manifest.dependencies.length > 0 && <><dt>{t('ui.mods.needs')}</dt><dd class="mono">{m.manifest.dependencies.map((d) => `${d.mod_id} ${d.version}${d.optional ? ' ?' : ''}`).join(', ')}</dd></>}
        {m.dependants.length > 0 && <><dt>{t('ui.mods.needed_by')}</dt><dd class="mono">{m.dependants.join(', ')}</dd></>}
        <dt>{t('ui.mods.load_order')}</dt><dd class="mono">{m.loadOrder}{m.orderOverridden ? ` (${t('ui.mods.yours')})` : ''}</dd>
        {m.status === 'active' && <><dt>{t('ui.mods.adds')}</dt><dd>{t('ui.mods.definitions', { n: m.definitions })}</dd></>}
      </dl>
      {m.overrides.length > 0 && <details><summary>{t('ui.mods.replaces', { n: m.overrides.length })}</summary>
        <ul class="list mono faint">{m.overrides.map((o) => <li key={o.type + o.id}>{o.type} {o.id} ← {o.from}</li>)}</ul></details>}
      {m.overriddenBy.length > 0 && <details><summary>{t('ui.mods.replaced_by', { n: m.overriddenBy.length })}</summary>
        <ul class="list mono faint">{m.overriddenBy.map((o) => <li key={o.type + o.id}>{o.type} {o.id} → {o.by}</li>)}</ul></details>}
      {m.stringOverrides.length > 0 && <p class="faint">{m.stringOverrides.map((s) => t('ui.mods.text_overrides', { n: s.count, locale: s.locale, from: s.from })).join(' · ')}</p>}
      {errors.length > 0 && <div role="alert"><p class="eyebrow bad-text">{t('ui.mods.problems', { n: errors.length })}</p>
        <ul class="list mono issue-list">{errors.slice(0, 20).map((i, n) => <li key={n}><span class="faint">{i.path}</span> {i.message}</li>)}</ul></div>}
      {warnings.length > 0 && <details><summary>{t('ui.mods.warnings', { n: warnings.length })}</summary>
        <ul class="list mono issue-list">{warnings.slice(0, 20).map((i, n) => <li key={n}><span class="faint">{i.path}</span> {i.message}</li>)}</ul></details>}
      <div class="row wrap">
        <button class={`btn compact ${m.enabled ? '' : 'primary'}`} disabled={props.busy} onClick={props.onToggle}>{t(m.enabled ? 'ui.mods.turn_off' : 'ui.mods.turn_on')}</button>
        <button class="btn compact" disabled={props.busy} onClick={() => props.onOrder(-10)} aria-label={t('ui.mods.earlier')}>↑ {t('ui.mods.earlier')}</button>
        <button class="btn compact" disabled={props.busy} onClick={() => props.onOrder(10)} aria-label={t('ui.mods.later')}>↓ {t('ui.mods.later')}</button>
        {m.orderOverridden && <button class="btn compact" disabled={props.busy} onClick={props.onResetOrder}>{t('ui.mods.reset_order')}</button>}
        <button class="btn compact danger" disabled={props.busy} onClick={props.onRemove}>{t('ui.mods.uninstall')}</button>
      </div>
      <p class="faint" style={{ fontSize: 'var(--fs-xs)', margin: 0 }}>{t('ui.mods.saves_note')}</p>
    </div>
  );
}
