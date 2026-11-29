import { useEffect, useRef, useState } from 'preact/hooks';
import type { CalendarDef } from '../../kernel/content/schema';
import { exportFile } from '../../platform/files';
import type { SlotSummary } from '../../kernel/save/save-service';
import { Confirm, TopBar } from '../components';
import { formatDuration, formatRealTime, formatWorldMinute } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

export function SavesScreen(props: { onBack: () => void; onLoad: (slot: string) => void; busy: boolean }) {
  const t = useT();
  const { kernel, locale, notify, fail } = useServices();
  const [slots, setSlots] = useState<SlotSummary[] | null>(null);
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [cal, setCal] = useState<CalendarDef | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const refresh = () => kernel.api.listSaves().then(setSlots, fail);
  useEffect(() => {
    void refresh();
    kernel.api.newGameOptions().then((o) => setCal(o.calendars[0] ?? null), () => undefined);
  }, []);
  const label = (s: SlotSummary) => (s.header ? (cal ? formatWorldMinute(t, cal, s.header.worldMinute) : s.header.worldDateLabel) : s.slot);

  const doExport = async (slot: string) => {
    try {
      const bytes = await kernel.api.exportSave(slot);
      const where = await exportFile(`arcana-${slot}-${new Date().toISOString().slice(0, 10)}.arc`, bytes);
      notify('info', t('ui.saves.exported', { where }));
    } catch (e) { fail(e); }
  };
  const doImport = async (file: File) => {
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const used = new Set((slots ?? []).map((s) => s.slot));
      let n = 1;
      while (used.has(`import_${n}`)) n++;
      await kernel.api.importSave(`import_${n}`, bytes);
      notify('info', t('ui.saves.imported', { slot: `import_${n}` }));
      void refresh();
    } catch (e) { fail(e); }
  };

  return (
    <main class="screen">
      <TopBar title={t('ui.title.load')} onBack={props.onBack} />
      <div class="row">
        <button class="btn compact" disabled={props.busy} onClick={() => picker.current?.click()}>{t('ui.saves.import')}</button>
        <input ref={picker} type="file" accept=".arc,application/octet-stream" hidden onChange={(e) => { const f = (e.currentTarget as HTMLInputElement).files?.[0]; (e.currentTarget as HTMLInputElement).value = ''; if (f) void doImport(f); }} />
      </div>
      {slots === null ? <p class="faint">{t('ui.common.loading')}</p> : slots.length === 0 ? <p class="muted">{t('ui.saves.empty')}</p> : (
        <ul class="list">
          {slots.map((s) => (
            <li key={s.slot}>
              <div class="slot-head">
                <span class="slot-title">{label(s)}</span>
                <span class={`tag ${s.status === 'recoverable' ? 'warn' : s.status === 'corrupt' ? 'bad' : ''}`}>
                  {s.status === 'ok' && s.header ? t(`ui.saves.kind.${s.header.kind}`) : s.status === 'recoverable' ? t('ui.saves.recoverable') : t('ui.saves.corrupt')}
                </span>
              </div>
              <span class="mono faint">
                {s.slot}{s.header ? ` · ${formatRealTime(s.header.savedAt, locale)} · ${formatDuration(s.header.playtimeSeconds)} · v${s.header.gameVersion}` : ''}
              </span>
              <div class="row">
                <button class="btn compact primary" disabled={props.busy || s.status === 'corrupt'} onClick={() => props.onLoad(s.slot)}>{t('ui.saves.load')}</button>
                <button class="btn compact" disabled={props.busy || s.status === 'corrupt'} onClick={() => void doExport(s.slot)}>{t('ui.saves.export')}</button>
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
