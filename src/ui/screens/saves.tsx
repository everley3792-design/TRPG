import { useEffect, useState } from 'preact/hooks';
import type { SlotSummary } from '../../kernel/save/save-service';
import { Confirm, TopBar } from '../components';
import { formatDuration, formatRealTime } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

export function SavesScreen(props: { onBack: () => void; onLoad: (slot: string) => void; busy: boolean }) {
  const t = useT();
  const { kernel, locale, fail } = useServices();
  const [slots, setSlots] = useState<SlotSummary[] | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);

  const refresh = () => kernel.api.listSaves().then(setSlots, fail);
  useEffect(() => { void refresh(); }, []);

  return (
    <main class="screen">
      <TopBar title={t('ui.title.load')} onBack={props.onBack} />
      {slots === null ? <p class="faint">{t('ui.common.loading')}</p> : slots.length === 0 ? <p class="muted">{t('ui.saves.empty')}</p> : (
        <ul class="list">
          {slots.map((s) => (
            <li key={s.slot}>
              <div class="slot-head">
                <span class="slot-title">{s.header?.worldDateLabel ?? s.slot}</span>
                <span class={`tag ${s.status === 'recoverable' ? 'warn' : s.status === 'corrupt' ? 'bad' : ''}`}>
                  {s.status === 'ok' && s.header ? t(`ui.saves.kind.${s.header.kind}`) : s.status === 'recoverable' ? t('ui.saves.recoverable') : t('ui.saves.corrupt')}
                </span>
              </div>
              <span class="mono faint">
                {s.slot}{s.header ? ` · ${formatRealTime(s.header.savedAt, locale)} · ${formatDuration(s.header.playtimeSeconds)} · v${s.header.gameVersion}` : ''}
              </span>
              <div class="row">
                <button class="btn compact primary" disabled={props.busy || s.status === 'corrupt'} onClick={() => props.onLoad(s.slot)}>{t('ui.saves.load')}</button>
                <button class="btn compact danger" disabled={props.busy} onClick={() => setToDelete(s.slot)}>{t('ui.common.delete')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {toDelete && (
        <Confirm danger text={`${t('ui.common.delete')} “${toDelete}”?`} onNo={() => setToDelete(null)}
          onYes={async () => { const s = toDelete; setToDelete(null); try { await kernel.api.deleteSave(s); } catch (e) { fail(e); } void refresh(); }} />
      )}
    </main>
  );
}
