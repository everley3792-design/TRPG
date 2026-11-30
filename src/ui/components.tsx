import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { useT } from './i18n';
import { Icon, type IconName } from './icons';
import { haptic } from './settings';

export function TopBar({ onBack, eyebrow, title }: { onBack?: () => void; eyebrow?: string; title?: string }) {
  const t = useT();
  return (
    <header class="topbar">
      <div>
        {eyebrow && <p class="eyebrow">{eyebrow}</p>}
        {title && <h2>{title}</h2>}
      </div>
      {onBack && <button class="back" onClick={onBack}><Icon name="back" size={18} /> {t('ui.common.back')}</button>}
    </header>
  );
}

export function Confirm({ text, onYes, onNo, danger }: { text: ComponentChildren; onYes: () => void; onNo: () => void; danger?: boolean }) {
  const t = useT();
  return (
    <div class="dialog-backdrop" role="dialog" aria-modal="true" onClick={onNo}>
      <div class="dialog" onClick={(e) => e.stopPropagation()}>
        <p class="m0">{text}</p>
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

/* ── Core components (0.17.0 design system) ─────────────────────────────── */

type Tone = 'default' | 'primary' | 'danger' | 'ghost';

/**
 * A button that cannot be pressed twice: while its async handler runs it shows a busy
 * state and ignores further presses (double-submit guard), and it gives a light tap of
 * haptic feedback when the player has that on.
 */
export function Button(props: { onClick: () => unknown; children: ComponentChildren; tone?: Tone; compact?: boolean; icon?: IconName; disabled?: boolean; hint?: ComponentChildren; label?: string; class?: string }) {
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const press = async () => {
    if (busy || props.disabled) return;
    haptic('tap');
    const r = props.onClick();
    if (r && typeof (r as Promise<unknown>).then === 'function') {
      setBusy(true);
      try { await r; } finally { if (alive.current) setBusy(false); }
    }
  };
  const tone = props.tone && props.tone !== 'default' ? props.tone : '';
  return (
    <button class={`btn ${tone} ${props.compact ? 'compact' : ''} ${busy ? 'busy' : ''} ${props.class ?? ''}`} disabled={props.disabled} aria-busy={busy || undefined} aria-label={props.label} onClick={press}>
      {props.icon && <Icon name={props.icon} size={18} />}
      <span class="btn-label">{props.children}</span>
      {props.hint !== undefined && <span class="hint">{props.hint}</span>}
    </button>
  );
}

/** An icon-only control; the label is required (screen readers and long-press tooltips). */
export function IconButton(props: { icon: IconName; label: string; onClick: () => void; active?: boolean; badge?: number | boolean; disabled?: boolean }) {
  return (
    <button class={`icon-btn ${props.active ? 'active' : ''}`} aria-label={props.label} title={props.label} aria-pressed={props.active} disabled={props.disabled} onClick={() => { haptic('tap'); props.onClick(); }}>
      <Icon name={props.icon} size={22} />
      {props.badge ? <span class="badge dot" aria-hidden="true">{typeof props.badge === 'number' ? props.badge : ''}</span> : null}
    </button>
  );
}

/** Tabs / segmented control. Arrow keys move between tabs, as the ARIA pattern expects. */
export function Tabs<T extends string>(props: { tabs: { id: T; label: ComponentChildren; count?: number; icon?: IconName }[]; value: T; onChange: (id: T) => void; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const i = props.tabs.findIndex((x) => x.id === props.value);
    const next = props.tabs[(i + (e.key === 'ArrowRight' ? 1 : props.tabs.length - 1)) % props.tabs.length]!;
    props.onChange(next.id);
    requestAnimationFrame(() => ref.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus());
  };
  return (
    <div class="tabs" role="tablist" aria-label={props.label} ref={ref} onKeyDown={key}>
      {props.tabs.map((x) => (
        <button key={x.id} role="tab" aria-selected={x.id === props.value} tabIndex={x.id === props.value ? 0 : -1} class={`tab ${x.id === props.value ? 'on' : ''}`} onClick={() => { if (x.id !== props.value) haptic('tap'); props.onChange(x.id); }}>
          {x.icon && <Icon name={x.icon} size={16} />}
          <span>{x.label}</span>
          {x.count !== undefined && <span class="tab-count">{x.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A filter chip row (single choice). */
export function Chips<T extends string>(props: { options: { id: T; label: ComponentChildren; count?: number }[]; value: T; onChange: (id: T) => void; label: string }) {
  return (
    <div class="chips" role="radiogroup" aria-label={props.label}>
      {props.options.map((o) => (
        <button key={o.id} role="radio" aria-checked={o.id === props.value} class={`chip ${o.id === props.value ? 'on' : ''}`} onClick={() => props.onChange(o.id)}>
          {o.label}{o.count !== undefined && <span class="chip-count">{o.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** A small status chip (not interactive). */
export function Chip({ children, tone, icon }: { children: ComponentChildren; tone?: 'warn' | 'bad' | 'good' | 'info'; icon?: IconName }) {
  return <span class={`chip static ${tone ?? ''}`}>{icon && <Icon name={icon} size={14} />}{children}</span>;
}

export function Badge({ children, tone }: { children: ComponentChildren; tone?: 'warn' | 'bad' | 'good' | 'info' }) {
  return <span class={`badge ${tone ?? ''}`}>{children}</span>;
}

/**
 * A bottom sheet: modal, dismissed by the scrim, the close button or Escape; focus moves
 * into it and returns where it was. The Android back button closes it through
 * `registerBack` (the app shell's back handler asks sheets first).
 */
export function Sheet(props: { title: ComponentChildren; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') props.onClose(); };
    document.addEventListener('keydown', esc);
    const off = registerBack(() => { props.onClose(); return true; });
    return () => { document.removeEventListener('keydown', esc); off(); before?.focus?.(); };
  }, []);
  return (
    <div class="sheet-scrim" onClick={props.onClose}>
      <div class={`sheet ${props.wide ? 'wide' : ''}`} role="dialog" aria-modal="true" tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        <div class="sheet-grip" aria-hidden="true" />
        <header class="sheet-head">
          <h2 class="sheet-title">{props.title}</h2>
          <button class="icon-btn" aria-label={t('ui.common.close')} onClick={props.onClose}><Icon name="close" size={20} /></button>
        </header>
        <div class="sheet-body">{props.children}</div>
      </div>
    </div>
  );
}

/** A labelled bar whose value is always also written out (never colour alone). */
export function Meter(props: { label: ComponentChildren; value: number; max: number; text?: ComponentChildren; tone?: 'hp' | 'mana' | 'stress' | 'xp' | 'warn' | 'bad'; icon?: IconName; compact?: boolean }) {
  const pct = props.max > 0 ? Math.max(0, Math.min(100, (props.value / props.max) * 100)) : 0;
  return (
    <div class={`meter ${props.tone ?? ''} ${props.compact ? 'compact' : ''}`}>
      <div class="meter-head">
        <span class="meter-label">{props.icon && <Icon name={props.icon} size={14} />}{props.label}</span>
        <span class="meter-value">{props.text ?? `${Math.round(props.value)} / ${props.max}`}</span>
      </div>
      <div class="meter-bar" role="meter" aria-valuemin={0} aria-valuemax={props.max} aria-valuenow={Math.round(props.value)}><span style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/** What a list says when there is nothing in it, and what the player can do about it. */
export function EmptyState({ icon, title, hint, children }: { icon?: IconName; title: ComponentChildren; hint?: ComponentChildren; children?: ComponentChildren }) {
  return (
    <div class="empty-state">
      {icon && <Icon name={icon} size={32} />}
      <p class="empty-title">{title}</p>
      {hint && <p class="empty-hint">{hint}</p>}
      {children}
    </div>
  );
}

/** Loading placeholder: quiet shimmer lines, no spinner (and static under reduced motion). */
export function Loading({ lines = 3 }: { lines?: number }) {
  const t = useT();
  return (
    <div class="loading" role="status" aria-label={t('ui.common.loading')}>
      {Array.from({ length: lines }, (_, i) => <span key={i} class="skeleton" style={{ width: `${90 - i * 18}%` }} />)}
    </div>
  );
}

export function SearchField({ value, onInput, label }: { value: string; onInput: (v: string) => void; label: string }) {
  const t = useT();
  return (
    <label class="search">
      <Icon name="search" size={18} />
      <input type="search" class="search-input" value={value} placeholder={label} aria-label={label} onInput={(e) => onInput((e.target as HTMLInputElement).value)} />
      {value && <button class="icon-btn small" aria-label={t('ui.common.clear')} onClick={() => onInput('')}><Icon name="close" size={16} /></button>}
    </label>
  );
}

/* ── Android back: overlays first ── */
const backStack: (() => boolean)[] = [];
/** Register a handler the hardware back button tries before the screen's own back; returns the unregister function. */
export function registerBack(fn: () => boolean): () => void {
  backStack.push(fn);
  return () => { const i = backStack.lastIndexOf(fn); if (i >= 0) backStack.splice(i, 1); };
}
/** Called by the app shell: true when an overlay handled the back press. */
export function backOverlay(): boolean {
  for (let i = backStack.length - 1; i >= 0; i--) if (backStack[i]!()) return true;
  return false;
}
