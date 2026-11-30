import type { ComponentChildren } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import type { ThemeDef } from '../../kernel/content/mod-schema';
import { Chips, TopBar } from '../components';
import { useT } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useServices } from '../kernel-context';
import { availableLocales, haptic, languageName, loadPrefs, savePrefs, TEXT_SCALES, type Prefs } from '../settings';

function Group({ icon, title, children }: { icon: IconName; title: string; children: ComponentChildren }) {
  return (
    <section class="settings-group">
      <h3 class="group-title"><Icon name={icon} size={18} />{title}</h3>
      <div class="group-body">{children}</div>
    </section>
  );
}
function Row({ label, note, children }: { label: string; note?: string; children: ComponentChildren }) {
  return (
    <div class="setting">
      <div class="setting-head"><span class="setting-label">{label}</span>{note && <span class="setting-note">{note}</span>}</div>
      {children}
    </div>
  );
}

/**
 * Device preferences, grouped: Display, Reading, Accessibility, Feedback, Interface.
 * Every change applies at once, except the language, which restarts the interface
 * (in a world, after an autosave).
 */
export function SettingsScreen(props: { onBack: () => void; inGame?: boolean }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs());
  const [themes, setThemes] = useState<ThemeDef[]>([]);
  useEffect(() => { kernel.api.newGameOptions().then((o) => setThemes(o.themes)).catch(fail); }, []);
  const set = (p: Partial<Prefs>) => { const next = { ...prefs, ...p }; setPrefs(next); savePrefs(next); };
  const current = prefs.theme?.id ?? themes[0]?.id;
  const setLocale = async (l: string) => {
    if (prefs.locale === l) return;
    if (props.inGame) await kernel.api.autosave('settings').catch(fail);
    set({ locale: l });
    location.reload();
  };
  return (
    <main class="screen settings">
      <TopBar title={t('ui.settings.title')} onBack={props.onBack} />

      <Group icon="eye" title={t('ui.settings.group.display')}>
        {themes.length > 1 && (
          <Row label={t('ui.settings.theme')}>
            <div class="theme-grid">
              {themes.map((th) => (
                <button key={th.id} class={`theme-card ${current === th.id ? 'on' : ''}`} aria-pressed={current === th.id}
                  onClick={() => set({ theme: { id: th.id, scheme: th.scheme, colors: th.colors } })}>
                  <span class="theme-sample" aria-hidden="true" style={{ background: th.colors.ink, color: th.colors.parchment, borderColor: th.colors.brass }}>
                    <span style={{ color: th.colors.brass }}>Aa</span>
                    <span class="theme-dots"><i style={{ background: th.colors.arcane }} /><i style={{ background: th.colors.forest }} /><i style={{ background: th.colors.crimson }} /></span>
                  </span>
                  <span class="theme-name">{t(th.name_key)}</span>
                </button>
              ))}
            </div>
          </Row>
        )}
        <Row label={t('ui.settings.text_size')}>
          <Chips label={t('ui.settings.text_size')} value={String(prefs.textScale)} onChange={(v) => set({ textScale: Number(v) })}
            options={TEXT_SCALES.map((s, i) => ({ id: String(s), label: t(`ui.settings.size.${i}`) }))} />
        </Row>
      </Group>

      <Group icon="text" title={t('ui.settings.group.reading')}>
        <Row label={t('ui.settings.leading')}>
          <Chips label={t('ui.settings.leading')} value={prefs.leading} onChange={(v) => set({ leading: v })}
            options={[{ id: 'normal', label: t('ui.settings.leading.normal') }, { id: 'relaxed', label: t('ui.settings.leading.relaxed') }]} />
        </Row>
        <p class="prose muted sample">{t('ui.settings.sample')}</p>
        <Row label={t('ui.settings.language')} note={t(props.inGame ? 'ui.settings.language_note_game' : 'ui.settings.language_note')}>
          <Chips label={t('ui.settings.language')} value={prefs.locale} onChange={(l) => void setLocale(l)}
            options={['system', ...availableLocales()].map((l) => ({ id: l, label: l === 'system' ? t('ui.settings.locale.system') : languageName(l) }))} />
        </Row>
      </Group>

      <Group icon="sparkle" title={t('ui.settings.group.access')}>
        <Row label={t('ui.settings.motion')} note={t('ui.settings.motion_note')}>
          <Chips label={t('ui.settings.motion')} value={prefs.motion} onChange={(m) => set({ motion: m })}
            options={(['system', 'reduced'] as const).map((m) => ({ id: m, label: t(`ui.settings.motion.${m}`) }))} />
        </Row>
      </Group>

      <Group icon="bell" title={t('ui.settings.group.feedback')}>
        <Row label={t('ui.settings.haptics')} note={t('ui.settings.haptics_note')}>
          <Chips label={t('ui.settings.haptics')} value={prefs.haptics ? 'on' : 'off'} onChange={(v) => { set({ haptics: v === 'on' }); if (v === 'on') setTimeout(() => haptic('confirm'), 0); }}
            options={[{ id: 'on', label: t('ui.settings.on') }, { id: 'off', label: t('ui.settings.off') }]} />
        </Row>
        <Row label={t('ui.settings.notices')} note={t('ui.settings.notices_note')}>
          <Chips label={t('ui.settings.notices')} value={prefs.notices} onChange={(v) => set({ notices: v })}
            options={[{ id: 'all', label: t('ui.settings.notices.all') }, { id: 'important', label: t('ui.settings.notices.important') }]} />
        </Row>
      </Group>

      <Group icon="world" title={t('ui.settings.group.interface')}>
        <Row label={t('ui.settings.hud')} note={t('ui.settings.hud_note')}>
          <Chips label={t('ui.settings.hud')} value={prefs.hud} onChange={(v) => set({ hud: v })}
            options={[{ id: 'full', label: t('ui.settings.hud.full') }, { id: 'minimal', label: t('ui.settings.hud.minimal') }]} />
        </Row>
      </Group>
    </main>
  );
}
