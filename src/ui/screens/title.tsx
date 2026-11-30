import type { SlotSummary } from '../../kernel/save/save-service';
import { Sigil } from '../components';
import { useT } from '../i18n';

export function TitleScreen(props: { latest: SlotSummary | null; busy: boolean; onNew: () => void; onContinue: () => void; onSaves: () => void; onSettings: () => void; onMods: () => void; onDiagnostics: () => void; continueLabel?: string }) {
  const t = useT();
  return (
    <main class="screen title">
      <div class="title-mark">
        <Sigil />
        <h1>{t('game.title')}</h1>
        <div class="subtitle">{t('game.subtitle')}</div>
        <p class="muted" style={{ margin: 0 }}>{t('academy.name')} · {t('world.name')}</p>
      </div>
      <nav class="menu" aria-label="Main menu">
        {props.latest?.header && (
          <button class="btn primary" disabled={props.busy} onClick={props.onContinue}>
            <span>{t('ui.title.continue')}</span>
            <span class="hint">{props.continueLabel ?? props.latest.header.worldDateLabel}</span>
          </button>
        )}
        <button class={`btn ${props.latest ? '' : 'primary'}`} disabled={props.busy} onClick={props.onNew}>{t('ui.title.new_world')}</button>
        <button class="btn" disabled={props.busy} onClick={props.onSaves}>{t('ui.title.load')}</button>
        <button class="btn" onClick={props.onSettings}>{t('ui.settings.title')}</button>
        <button class="btn" disabled={props.busy} onClick={props.onMods}>{t('ui.mods.title')}</button>
        <button class="btn" onClick={props.onDiagnostics}>{t('ui.title.diagnostics')}</button>
        <p class="title-meta">{t('ui.title.build_note', { version: __GAME_VERSION__ })}</p>
      </nav>
    </main>
  );
}
