import { useEffect, useState } from 'preact/hooks';
import type { ThemeDef } from '../../kernel/content/mod-schema';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { availableLocales, languageName, loadPrefs, savePrefs, TEXT_SCALES, type Prefs } from '../settings';

/** Device preferences. Language takes effect on restart of the interface (no world is open here). */
export function SettingsScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs());
  const [themes, setThemes] = useState<ThemeDef[]>([]);
  useEffect(() => { kernel.api.newGameOptions().then((o) => setThemes(o.themes)).catch(fail); }, []);
  const set = (p: Partial<Prefs>) => { const next = { ...prefs, ...p }; setPrefs(next); savePrefs(next); };
  const current = prefs.theme?.id ?? themes[0]?.id;
  return (
    <main class="screen">
      <TopBar title={t('ui.settings.title')} onBack={props.onBack} />
      <section class="panel">
        <p class="eyebrow">{t('ui.settings.language')}</p>
        <div class="row wrap">
          {['system', ...availableLocales()].map((l) => (
            <button key={l} class={`btn compact ${prefs.locale === l ? 'primary' : ''}`} aria-pressed={prefs.locale === l} lang={l === 'system' ? undefined : l}
              onClick={() => { if (prefs.locale !== l) { set({ locale: l }); location.reload(); } }}>{l === 'system' ? t('ui.settings.locale.system') : languageName(l)}</button>
          ))}
        </div>
        <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-xs)' }}>{t('ui.settings.language_note')}</p>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.settings.text_size')}</p>
        <div class="row wrap">
          {TEXT_SCALES.map((s, i) => (
            <button key={s} class={`btn compact ${prefs.textScale === s ? 'primary' : ''}`} aria-pressed={prefs.textScale === s} onClick={() => set({ textScale: s })}>{t(`ui.settings.size.${i}`)}</button>
          ))}
        </div>
        <p class="prose muted">{t('ui.settings.sample')}</p>
      </section>
      {themes.length > 1 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.settings.theme')}</p>
          <div class="row wrap">
            {themes.map((th) => (
              <button key={th.id} class={`btn compact theme-choice ${current === th.id ? 'primary' : ''}`} aria-pressed={current === th.id}
                onClick={() => set({ theme: { id: th.id, scheme: th.scheme, colors: th.colors } })}>
                <span class="swatch" aria-hidden="true" style={{ background: th.colors.ink, borderColor: th.colors.brass, color: th.colors.parchment }}>Aa</span>{t(th.name_key)}
              </button>
            ))}
          </div>
        </section>
      )}
      <section class="panel">
        <p class="eyebrow">{t('ui.settings.motion')}</p>
        <div class="row wrap">
          {(['system', 'reduced'] as const).map((m) => (
            <button key={m} class={`btn compact ${prefs.motion === m ? 'primary' : ''}`} aria-pressed={prefs.motion === m} onClick={() => set({ motion: m })}>{t(`ui.settings.motion.${m}`)}</button>
          ))}
        </div>
      </section>
    </main>
  );
}
