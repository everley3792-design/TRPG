import { useEffect, useState } from 'preact/hooks';
import type { RulePresetDef } from '../../kernel/content/schema';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

/** Choose how the world treats you (rule preset). Character creation joins this screen in Phase 2. */
export function NewWorldScreen(props: { busy: boolean; onBack: () => void; onBegin: (rulePreset: string) => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [presets, setPresets] = useState<RulePresetDef[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    kernel.api.newGameOptions().then((o) => { setPresets(o.presets); setChosen(o.presets[0]?.id ?? null); }, fail);
  }, []);

  return (
    <main class="screen">
      <TopBar title={t('ui.newworld.title')} onBack={props.onBack} />
      <p class="prose muted">{t('ui.newworld.prompt')}</p>
      <div class="choices" role="radiogroup">
        {presets?.map((p) => (
          <button key={p.id} role="radio" aria-checked={chosen === p.id} class={`choice ${chosen === p.id ? 'selected' : ''}`} onClick={() => setChosen(p.id)}>
            <span class="choice-head">
              <span class="choice-title">{t(p.name_key)}</span>
              {p.recommended && <span class="tag warn">{t('ui.newworld.recommended')}</span>}
            </span>
            <span class="muted">{t(p.description_key)}</span>
          </button>
        ))}
      </div>
      <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-sm)' }}>{t('ui.newworld.later')}</p>
      <button class="btn primary compact" disabled={!chosen || props.busy} onClick={() => chosen && props.onBegin(chosen)}>{t('ui.newworld.begin')}</button>
    </main>
  );
}
