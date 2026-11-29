import type { ComponentChildren } from 'preact';
import { useT } from './i18n';

export function TopBar({ onBack, eyebrow, title }: { onBack?: () => void; eyebrow?: string; title?: string }) {
  const t = useT();
  return (
    <header class="topbar">
      <div>
        {eyebrow && <p class="eyebrow">{eyebrow}</p>}
        {title && <h2>{title}</h2>}
      </div>
      {onBack && <button class="back" onClick={onBack}>← {t('ui.common.back')}</button>}
    </header>
  );
}

export function Confirm({ text, onYes, onNo, danger }: { text: ComponentChildren; onYes: () => void; onNo: () => void; danger?: boolean }) {
  const t = useT();
  return (
    <div class="dialog-backdrop" role="dialog" aria-modal="true" onClick={onNo}>
      <div class="dialog" onClick={(e) => e.stopPropagation()}>
        <p style={{ margin: 0 }}>{text}</p>
        <div class="row">
          <button class="btn compact" onClick={onNo}>{t('ui.common.cancel')}</button>
          <button class={`btn compact ${danger ? 'danger' : 'primary'}`} onClick={onYes}>{t('ui.common.confirm')}</button>
        </div>
      </div>
    </div>
  );
}

/** The academy sigil: an original mark — a mended ring crossed by a single ray. */
export function Sigil() {
  return (
    <svg class="sigil" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="1.2" aria-hidden="true">
      <circle cx="32" cy="32" r="22" />
      <path d="M32 6 L32 58" />
      <path d="M14 46 A22 22 0 0 1 14 18" stroke-dasharray="2 3" />
      <circle cx="32" cy="32" r="4" />
      <path d="M26 14 L32 10 L38 14" />
    </svg>
  );
}
