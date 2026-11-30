import type { SlotSummary } from '../../kernel/save/save-service';
import { Sigil } from '../components';
import { useT } from '../i18n';
import { Icon } from '../icons';

export function TitleScreen(props: { latest: SlotSummary | null; busy: boolean; onNew: () => void; onContinue: () => void; onSaves: () => void; onSettings: () => void; onMods: () => void; onDiagnostics: () => void; continueLabel?: string }) {
  const t = useT();
  return (
    <main class="screen title">
      <div class="title-mark">
        <Sigil />
        <h1>{t('game.title')}</h1>
        <div class="subtitle">{t('game.subtitle')}</div>
        <p class="muted m0">{t('academy.name')} · {t('world.name')}</p>
      </div>
      <nav class="menu" aria-label="Main menu">
        {props.latest?.header && (
          <button class="btn primary" disabled={props.busy} onClick={props.onContinue}>
            <span class="btn-label"><Icon name="load" size={18} /> {t('ui.title.continue')}</span>
            <span class="hint">{props.continueLabel ?? props.latest.header.worldDateLabel}</span>
          </button>
        )}
        <button class={`btn ${props.latest ? '' : 'primary'}`} disabled={props.busy} onClick={props.onNew}><span class="btn-label"><Icon name="plus" size={18} /> {t('ui.title.new_world')}</span></button>
        <button class="btn" disabled={props.busy} onClick={props.onSaves}><span class="btn-label"><Icon name="save" size={18} /> {t('ui.title.load')}</span></button>
        <button class="btn" onClick={props.onSettings}><span class="btn-label"><Icon name="settings" size={18} /> {t('ui.settings.title')}</span></button>
        <button class="btn" disabled={props.busy} onClick={props.onMods}><span class="btn-label"><Icon name="sparkle" size={18} /> {t('ui.mods.title')}</span></button>
        <button class="btn ghost diag" onClick={props.onDiagnostics}><span class="btn-label"><Icon name="code" size={16} /> {t('ui.title.diagnostics')}</span></button>
        <p class="title-meta">{t('ui.title.build_note', { version: __GAME_VERSION__ })}</p>
      </nav>
    </main>
  );
}
