import { useState } from 'preact/hooks';
import { Button, Confirm, EmptyState, Sheet } from './components';
import { useT } from './i18n';
import { Icon, type IconName } from './icons';
import type { Notice } from './kernel-context';
import { haptic } from './settings';

export type NavTab = 'world' | 'sheet' | 'journal' | 'people' | 'inventory' | 'more';
const TABS: { id: NavTab; icon: IconName; label: string }[] = [
  { id: 'world', icon: 'world', label: 'ui.nav.world' },
  { id: 'sheet', icon: 'character', label: 'ui.nav.character' },
  { id: 'journal', icon: 'journal', label: 'ui.nav.journal' },
  { id: 'people', icon: 'people', label: 'ui.nav.people' },
  { id: 'inventory', icon: 'bag', label: 'ui.nav.bag' },
  { id: 'more', icon: 'more', label: 'ui.nav.more' },
];

/** The primary navigation: always at the bottom, in thumb reach; switching replaces the screen, never stacks it. */
export function BottomNav({ current, onGo, badges }: { current: NavTab | null; onGo: (tab: NavTab) => void; badges?: Partial<Record<NavTab, number>> }) {
  const t = useT();
  return (
    <nav class="bottom-nav" aria-label={t('ui.nav.label')}>
      {TABS.map((x) => (
        <button key={x.id} class={`nav-item ${current === x.id ? 'on' : ''}`} aria-current={current === x.id ? 'page' : undefined}
          onClick={() => { haptic('tap'); onGo(x.id); }}>
          <span class="nav-icon"><Icon name={x.icon} size={22} />{badges?.[x.id] ? <span class="badge dot" aria-hidden="true">{badges[x.id]}</span> : null}</span>
          <span class="nav-label">{t(x.label)}</span>
        </button>
      ))}
    </nav>
  );
}

const SLOTS = ['manual_1', 'manual_2', 'manual_3'];
export type MoreTarget = 'academy' | 'spellbook' | 'crafting' | 'rules' | 'settings' | 'diagnostics';

/**
 * Everything that is not a primary destination: saving, the secondary screens, settings,
 * the notice history, developer tools and leaving the world (behind a confirmation).
 */
export function MoreSheet(props: {
  onClose: () => void; onOpen: (target: MoreTarget) => void; onSave: (slot: string, kind: 'quick' | 'manual') => Promise<void>;
  onExit: () => void; onHistory: () => void; playtime: string; seed: string; unread: number;
}) {
  const t = useT();
  const [leaving, setLeaving] = useState(false);
  const [dev, setDev] = useState(false);
  const item = (target: MoreTarget, icon: IconName, label: string) => (
    <button class="more-item" onClick={() => props.onOpen(target)}><Icon name={icon} size={22} /><span>{t(label)}</span></button>
  );
  return (
    <Sheet title={t('ui.nav.more')} onClose={props.onClose}>
      <section class="stack tight">
        <p class="eyebrow">{t('ui.more.places')}</p>
        <div class="more-grid">
          {item('academy', 'academy', 'ui.world.academy')}
          {item('spellbook', 'spellbook', 'ui.magic.title')}
          {item('crafting', 'craft', 'ui.world.crafting')}
          {item('rules', 'rules', 'ui.world.rules')}
          {item('settings', 'settings', 'ui.settings.title')}
          <button class="more-item" onClick={props.onHistory}>
            <span class="nav-icon"><Icon name="bell" size={22} />{props.unread > 0 && <span class="badge dot" aria-hidden="true">{props.unread}</span>}</span>
            <span>{t('ui.notices.title')}</span>
          </button>
        </div>
      </section>
      <section class="stack tight">
        <p class="eyebrow">{t('ui.more.save')}</p>
        <Button icon="save" tone="primary" onClick={() => props.onSave('quick', 'quick')} hint={t('ui.more.quick_hint')}>{t('ui.harness.quick_save')}</Button>
        <div class="row">
          {SLOTS.map((s, i) => <Button key={s} compact onClick={() => props.onSave(s, 'manual')}>{t('ui.more.slot', { n: i + 1 })}</Button>)}
        </div>
        <p class="meta m0">{t('ui.harness.playtime')} {props.playtime}</p>
      </section>
      <section class="stack tight">
        <button class="more-row" aria-expanded={dev} onClick={() => setDev(!dev)}>
          <Icon name="code" size={18} /><span>{t('ui.world.dev_tools')}</span><Icon name={dev ? 'chevronDown' : 'chevron'} size={16} />
        </button>
        {dev && (
          <div class="stack tight reveal">
            <p class="meta m0">{t('ui.harness.seed')} <span class="mono">{props.seed}</span></p>
            <Button compact icon="code" onClick={() => props.onOpen('diagnostics')}>{t('ui.more.diagnostics')}</Button>
          </div>
        )}
      </section>
      <Button tone="danger" icon="exit" onClick={() => setLeaving(true)}>{t('ui.harness.to_title')}</Button>
      {leaving && <Confirm danger text={t('ui.more.exit_confirm')} onNo={() => setLeaving(false)} onYes={() => { setLeaving(false); props.onExit(); }} />}
    </Sheet>
  );
}

export interface LoggedNotice extends Notice { at: number }
const KIND_ICON: Record<Notice['kind'], IconName> = { info: 'info', warn: 'warn', error: 'warn' };

/** Every notice of this session, newest first: nothing the toasts showed (or skipped) is lost. */
export function NoticeHistory({ notices, onClose }: { notices: LoggedNotice[]; onClose: () => void }) {
  const t = useT();
  return (
    <Sheet title={t('ui.notices.title')} onClose={onClose}>
      {notices.length === 0 ? <EmptyState icon="bell" title={t('ui.notices.empty')} /> : (
        <ul class="list notice-list">
          {[...notices].reverse().map((n) => (
            <li key={n.id} class={`notice-row ${n.kind}`}>
              <Icon name={KIND_ICON[n.kind]} size={16} />
              <span>{n.text}</span>
              <span class="meta">{new Date(n.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}
