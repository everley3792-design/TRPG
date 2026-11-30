import { App as CapApp } from '@capacitor/app';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import type { LogEntry } from '../kernel/core/logger';
import type { SessionSnapshot } from '../kernel/engine';
import { KernelError, type KernelClient } from '../kernel/host/client';
import type { SlotSummary } from '../kernel/save/save-service';
import { I18n, type Translate } from './i18n';
import { Services, type AppServices, type Notice } from './kernel-context';
import { DiagnosticsScreen } from './screens/diagnostics';
import { LocationScreen } from './screens/location';
import { NewWorldScreen } from './screens/new-world';
import { CharacterSheetScreen } from './screens/character-sheet';
import { CombatScreen } from './screens/combat';
import { InventoryScreen } from './screens/inventory';
import { PeopleScreen, PersonScreen } from './screens/people';
import { DialogueScreen } from './screens/dialogue';
import { JournalScreen } from './screens/journal';
import { AcademyScreen } from './screens/academy';
import { SpellbookScreen } from './screens/spellbook';
import { CraftingScreen } from './screens/crafting';
import { HomeScreen } from './screens/home';
import { CreateCharacterScreen, type CharacterChoice } from './screens/create-character';
import { RulesScreen } from './screens/rules';
import { SavesScreen } from './screens/saves';
import { SettingsScreen } from './screens/settings';
import { LetterScreen } from './screens/letter';
import { Cinematics } from './cinematics';
import { ModsScreen } from './screens/mods';
import { InspectorScreen } from './screens/inspector';
import { formatWorldMinute } from './format';
import type { CalendarDef } from '../kernel/content/schema';
import { TitleScreen } from './screens/title';
import { BottomNav, MoreSheet, NoticeHistory, type LoggedNotice, type MoreTarget, type NavTab } from './shell';
import { backOverlay } from './components';
import { formatDuration } from './format';
import { haptic, loadPrefs } from './settings';

type Screen = { name: 'title' } | { name: 'saves' } | { name: 'settings'; from?: Screen } | { name: 'mods' } | { name: 'inspector' } | { name: 'newworld' } | { name: 'rules'; from: Screen } | { name: 'sheet'; from: Screen }
  | { name: 'create'; rulePreset: string; rules: Record<string, boolean> } | { name: 'letter'; rulePreset: string; rules: Record<string, boolean>; character: CharacterChoice } | { name: 'complete'; snapshot: SessionSnapshot }
  | { name: 'inventory'; from: Screen } | { name: 'people'; from: Screen } | { name: 'journal'; from: Screen } | { name: 'academy'; from: Screen } | { name: 'spellbook'; from: Screen } | { name: 'crafting'; from: Screen } | { name: 'home'; residence: string; from: Screen } | { name: 'dialogue'; from: Screen } | { name: 'person'; npc: string; from: Screen } | { name: 'combat'; from: Screen } | { name: 'dead' } | { name: 'diagnostics'; from: Screen } | { name: 'world'; snapshot: SessionSnapshot };

/** Screens that live inside a world and show the bottom navigation. */
const NAV_OF: Partial<Record<Screen['name'], NavTab>> = {
  world: 'world', sheet: 'sheet', journal: 'journal', people: 'people', person: 'people', inventory: 'inventory',
  academy: 'more', spellbook: 'more', crafting: 'more', home: 'world', rules: 'more', settings: 'more',
};
const inGame = (s: Screen) => s.name in NAV_OF && (s.name !== 'settings' || !!s.from);

function newSeed(): string {
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export function App(props: { kernel: KernelClient; t: Translate; locale: string }) {
  const { kernel, t, locale } = props;
  const [screen, setScreen] = useState<Screen>({ name: 'title' });
  const [notices, setNotices] = useState<Notice[]>([]);
  const [latest, setLatest] = useState<SlotSummary | null>(null);
  const [busy, setBusy] = useState(false);
  const [log, setLog] = useState<LogEntry[]>([]);
  const [calendar, setCalendar] = useState<CalendarDef | null>(null);
  const noticeSeq = useRef(0);
  const [noticeLog, setNoticeLog] = useState<LoggedNotice[]>([]);
  const [seen, setSeen] = useState(0);
  const [more, setMore] = useState<null | 'menu' | 'history'>(null);
  const [playtime, setPlaytime] = useState('');
  const worldRef = useRef<Screen | null>(null);
  if (screen.name === 'world') worldRef.current = screen;
  const screenRef = useRef(screen);
  screenRef.current = screen;

  const notify = useCallback((kind: Notice['kind'], text: string) => {
    const id = ++noticeSeq.current;
    setNoticeLog((l) => [...l.slice(-99), { id, kind, text, at: Date.now() }]);
    if (kind !== 'info') haptic('warn');
    // Quiet mode: routine notices go only to the history; warnings and errors always show.
    if (kind === 'info' && loadPrefs().notices === 'important') return;
    setNotices((n) => [...n.slice(-2), { id, kind, text }]);
    setTimeout(() => setNotices((n) => n.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  const fail = useCallback((err: unknown) => {
    const message = err instanceof KernelError ? `${err.code}: ${err.message}` : err instanceof Error ? err.message : String(err);
    console.error(err);
    notify('error', t('ui.error.generic', { message }));
  }, [notify, t]);
  const services: AppServices = { kernel, locale, notify, fail };

  const refreshLatest = useCallback(() => kernel.api.listSaves().then((l) => setLatest(l.find((s) => s.status !== 'corrupt' && !s.compat?.legacy) ?? null), fail), [kernel, fail]);

  useEffect(() => {
    void refreshLatest();
    kernel.api.newGameOptions().then((o) => setCalendar(o.calendars[0] ?? null), () => undefined);
    const offLog = kernel.onLog((e) => setLog((l) => [...l.slice(-199), e]));

    // Android lifecycle: autosave when backgrounded (the OS may kill us without warning).
    const subs: Promise<{ remove: () => Promise<void> }>[] = [];
    subs.push(CapApp.addListener('appStateChange', ({ isActive }) => {
      if (!isActive && screenRef.current.name === 'world') {
        kernel.api.autosave('background').catch((e) => console.error('autosave failed', e));
      }
    }));
    subs.push(CapApp.addListener('backButton', () => {
      if (backOverlay()) return; // an open sheet or dialog closes first
      const s = screenRef.current;
      if (s.name === 'title') void CapApp.minimizeApp();
      else if (s.name === 'settings' && s.from) setScreen(s.from);
      else if (s.name === 'diagnostics' || s.name === 'rules' || s.name === 'sheet' || s.name === 'inventory' || s.name === 'people' || s.name === 'person' || s.name === 'journal' || s.name === 'academy' || s.name === 'spellbook' || s.name === 'crafting' || s.name === 'home') setScreen(s.from);
      else if (s.name === 'dialogue') return; // answer the scene; the back button does not skip it
      else if (s.name === 'combat' || s.name === 'dead') return; // no escaping a fight with the back button
      else if (s.name === 'create') setScreen({ name: 'newworld' });
      else if (s.name === 'inspector') setScreen({ name: 'mods' });
      else if (s.name === 'letter') setScreen({ name: 'create', rulePreset: s.rulePreset, rules: s.rules });
      else if (s.name === 'world') void exitToTitle();
      else setScreen({ name: 'title' });
    }));
    const onHide = () => { if (document.visibilityState === 'hidden' && screenRef.current.name === 'world') kernel.api.autosave('hidden').catch(() => undefined); };
    document.addEventListener('visibilitychange', onHide);
    return () => {
      offLog();
      document.removeEventListener('visibilitychange', onHide);
      for (const s of subs) void s.then((h) => h.remove()).catch(() => undefined);
    };
  }, []);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const startNew = (rulePreset: string, rules: Record<string, boolean>, character: CharacterChoice) => run(async () => {
    const snapshot = await kernel.api.newGame({ seed: newSeed(), presetId: 'world_preset.seamist_first_term', rulePreset, rules, character });
    setScreen({ name: 'world', snapshot });
  });

  const load = (slot: string) => run(async () => {
    const res = await kernel.api.load(slot);
    if (res.recoveredFrom) notify('warn', t('ui.load.recovered'));
    if (res.report.content.missing.length) notify('warn', t('ui.load.content_missing', { packs: res.report.content.missing.map((p) => p.pack_id).join(', ') }));
    else if (res.report.content.changed.length) notify('info', t('ui.load.content_changed', { packs: res.report.content.changed.map((p) => p.pack_id).join(', ') }));
    for (const p of res.report.problems) console.warn('invariant', p);
    // Worlds begun before characters existed must create one before play continues.
    const sheet = await kernel.api.query('character.sheet');
    const vitals = sheet ? await kernel.api.query<{ dead: boolean } | null>('character.vitals') : null;
    setScreen(vitals?.dead ? { name: 'dead' } : sheet ? { name: 'world', snapshot: res.snapshot } : { name: 'complete', snapshot: res.snapshot });
  });

  const exitToTitle = async () => {
    try {
      await kernel.api.autosave('exit');
      notify('info', t('ui.notice.autosaved'));
    } catch (e) { fail(e); }
    await kernel.api.closeSession().catch(fail);
    await refreshLatest();
    setScreen({ name: 'title' });
  };

  let body;
  switch (screen.name) {
    case 'title':
      body = <TitleScreen latest={latest} busy={busy} onNew={() => setScreen({ name: 'newworld' })} onContinue={() => latest && load(latest.slot)} onSaves={() => setScreen({ name: 'saves' })} onSettings={() => setScreen({ name: 'settings' })} onMods={() => setScreen({ name: 'mods' })} onDiagnostics={() => setScreen({ name: 'diagnostics', from: screen })}
        {...(latest?.header && calendar ? { continueLabel: formatWorldMinute(t, calendar, latest.header.worldMinute) } : {})} />;
      break;
    case 'newworld':
      body = <NewWorldScreen busy={busy} onBack={() => setScreen({ name: 'title' })} onBegin={(rulePreset, rules) => setScreen({ name: 'create', rulePreset, rules })} />;
      break;
    case 'create':
      body = <CreateCharacterScreen busy={busy} onBack={() => setScreen({ name: 'newworld' })} onDone={(c) => setScreen({ name: 'letter', rulePreset: screen.rulePreset, rules: screen.rules, character: c })} />;
      break;
    case 'letter':
      body = <LetterScreen name={screen.character.name} busy={busy} onContinue={() => startNew(screen.rulePreset, screen.rules, screen.character)} />;
      break;
    case 'complete':
      body = <CreateCharacterScreen busy={busy} notice={t('ui.create.missing')} onBack={() => void exitToTitle()} onDone={(c) => run(async () => {
        const out = await kernel.api.dispatch('character.create', c);
        if (!out.ok) { notify('error', t('ui.error.generic', { message: out.error.message })); return; }
        setScreen({ name: 'world', snapshot: screen.snapshot });
      })} />;
      break;
    case 'inventory':
      body = <InventoryScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'people':
      body = <PeopleScreen onBack={() => setScreen(screen.from)} onPerson={(npc) => setScreen({ name: 'person', npc, from: screen })} />;
      break;
    case 'person':
      body = <PersonScreen key={screen.npc} npc={screen.npc} onBack={() => setScreen(screen.from)} onDialogue={() => setScreen({ name: 'dialogue', from: screen })} />;
      break;
    case 'academy':
      body = <AcademyScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'spellbook':
      body = <SpellbookScreen onBack={() => setScreen(screen.from)} onDialogue={() => setScreen({ name: 'dialogue', from: screen.from })} />;
      break;
    case 'crafting':
      body = <CraftingScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'home':
      body = <HomeScreen residence={screen.residence} onBack={() => setScreen(screen.from)} />;
      break;
    case 'journal':
      body = <JournalScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'dialogue':
      body = <DialogueScreen onDone={(next) => setScreen(next === 'combat' ? { name: 'combat', from: screen.from } : screen.from)} />;
      break;
    case 'combat':
      body = <CombatScreen onDone={async () => {
        const v = await kernel.api.query<{ dead: boolean } | null>('character.vitals').catch(() => null);
        setScreen(v?.dead ? { name: 'dead' } : screen.from);
      }} />;
      break;
    case 'dead':
      body = (
        <main class="screen title">
          <div class="title-mark"><h1 class="dead-title">{t('ui.dead.title')}</h1><p class="muted">{t('ui.dead')}</p></div>
          <nav class="menu"><button class="btn primary" onClick={() => void exitToTitle()}>{t('ui.harness.to_title')}</button></nav>
        </main>
      );
      break;
    case 'sheet':
      body = <CharacterSheetScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'rules':
      body = <RulesScreen onBack={() => setScreen(screen.from)} />;
      break;
    case 'settings':
      body = <SettingsScreen inGame={!!screen.from} onBack={() => setScreen(screen.from ?? { name: 'title' })} />;
      break;
    case 'mods':
      body = <ModsScreen onBack={() => setScreen({ name: 'title' })} onInspect={() => setScreen({ name: 'inspector' })} />;
      break;
    case 'inspector':
      body = <InspectorScreen onBack={() => setScreen({ name: 'mods' })} />;
      break;
    case 'saves':
      body = <SavesScreen busy={busy} onBack={() => { void refreshLatest(); setScreen({ name: 'title' }); }} onLoad={load} />;
      break;
    case 'diagnostics':
      body = <DiagnosticsScreen log={log} onBack={() => setScreen(screen.from)} />;
      break;
    case 'world':
      body = <LocationScreen key={screen.snapshot.seed + screen.snapshot.clock.minuteOfEpoch} initial={screen.snapshot} onCrafting={() => setScreen({ name: 'crafting', from: screen })} onHome={(residence) => setScreen({ name: 'home', residence, from: screen })} onDialogue={() => setScreen({ name: 'dialogue', from: { ...screen, snapshot: { ...screen.snapshot } } })} onPerson={(npc) => setScreen({ name: 'person', npc, from: { ...screen, snapshot: { ...screen.snapshot } } })} onCombat={() => setScreen({ name: 'combat', from: { ...screen, snapshot: { ...screen.snapshot } } })} />;
      break;
  }

  // Bottom navigation: switching replaces the screen (its `from` is always the world), so the
  // back button from any tab returns to the world, and from the world asks to leave.
  const world = worldRef.current;
  const nav = inGame(screen) && world ? NAV_OF[screen.name] ?? null : null;
  const goTab = (tab: NavTab) => {
    if (!world) return;
    if (tab === 'more') { kernel.api.snapshot().then((s) => s && setPlaytime(formatDuration(s.playtimeSeconds)), () => undefined); setMore('menu'); return; }
    setMore(null);
    if (tab === 'world') setScreen(world);
    else setScreen({ name: tab, from: world } as Screen);
  };
  const openMore = (target: MoreTarget) => {
    if (!world) return;
    setMore(null);
    setScreen(target === 'settings' ? { name: 'settings', from: world } : { name: target, from: world } as Screen);
  };
  const saveTo = async (slot: string, kind: 'quick' | 'manual') => {
    try {
      await kernel.api.save(slot, kind, '');
      haptic('confirm');
      notify('info', t('ui.notice.saved', { slot: kind === 'quick' ? t('ui.harness.quick_save') : t('ui.more.slot', { n: Number(slot.slice(-1)) }) }));
    } catch (e) { fail(e); }
  };
  const unread = noticeLog.length - seen;

  return (
    <I18n.Provider value={t}>
      <Services.Provider value={services}>
        <div class={nav ? 'with-nav' : ''}>{body}</div>
        {nav && <BottomNav current={more ? 'more' : nav} onGo={goTab} badges={{ more: unread > 0 ? unread : 0 }} />}
        {more === 'menu' && world && (
          <MoreSheet onClose={() => setMore(null)} onOpen={openMore} onSave={saveTo} onExit={() => { setMore(null); void exitToTitle(); }}
            onHistory={() => { setSeen(noticeLog.length); setMore('history'); }} playtime={playtime} seed={world.name === 'world' ? world.snapshot.seed : ''} unread={unread} />
        )}
        {more === 'history' && <NoticeHistory notices={noticeLog} onClose={() => setMore(null)} />}
        <Cinematics />
        <div class="toast-stack" aria-live="assertive">
          {notices.map((n) => <div key={n.id} class={`toast ${n.kind}`}>{n.text}</div>)}
        </div>
      </Services.Provider>
    </I18n.Provider>
  );
}
