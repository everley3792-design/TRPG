import { useState } from 'preact/hooks';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { loadPrefs, savePrefs, TEXT_SCALES, type Prefs } from '../settings';

/** Device preferences. Language takes effect on restart of the interface (no world is open here). */
export function SettingsScreen(props: { onBack: () => void }) {
  const t = useT();
  const [prefs, setPrefs] = useState<Prefs>(loadPrefs());
  const set = (p: Partial<Prefs>) => { const next = { ...prefs, ...p }; setPrefs(next); savePrefs(next); };
  return (
    <main class="screen">
      <TopBar title={t('ui.settings.title')} onBack={props.onBack} />
      <section class="panel">
        <p class="eyebrow">{t('ui.settings.language')}</p>
        <div class="row wrap">
          {(['system', 'en', 'zh-Hant'] as const).map((l) => (
            <button key={l} class={`btn compact ${prefs.locale === l ? 'primary' : ''}`} aria-pressed={prefs.locale === l}
              onClick={() => { if (prefs.locale !== l) { set({ locale: l }); location.reload(); } }}>{t(`ui.settings.locale.${l === 'zh-Hant' ? 'zh_hant' : l}`)}</button>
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
