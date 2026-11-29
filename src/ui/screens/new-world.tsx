import { useEffect, useState } from 'preact/hooks';
import type { RuleDef, RulePresetDef } from '../../kernel/content/schema';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

/** Choose how the world treats you (rule preset). Character creation joins this screen in Phase 2. */
export function NewWorldScreen(props: { busy: boolean; onBack: () => void; onBegin: (rulePreset: string, rules: Record<string, boolean>) => void }) {
  const t = useT();
  const { kernel, fail } = useServices();
  const [presets, setPresets] = useState<RulePresetDef[] | null>(null);
  const [chosen, setChosen] = useState<string | null>(null);
  const [locked, setLocked] = useState<RuleDef[]>([]);
  const [choices, setChoices] = useState<Record<string, boolean>>({});

  useEffect(() => {
    kernel.api.newGameOptions().then((o) => {
      setPresets(o.presets); setChosen(o.presets[0]?.id ?? null);
      const bools = o.newGameRules.filter((r) => r.type === 'boolean');
      setLocked(bools); setChoices(Object.fromEntries(bools.map((r) => [r.id, r.default as boolean])));
    }, fail);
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
      {locked.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.newworld.locked_rules')}</p>
          {locked.map((r) => (
            <label key={r.id} class="check">
              <input type="checkbox" checked={!!choices[r.id]} onChange={(e) => setChoices({ ...choices, [r.id]: (e.target as HTMLInputElement).checked })} />
              <span>{t(r.name_key)}<br /><span class="faint" style={{ fontSize: 'var(--fs-xs)' }}>{t(r.description_key)}</span></span>
            </label>
          ))}
        </section>
      )}
      <button class="btn primary compact" disabled={!chosen || props.busy} onClick={() => chosen && props.onBegin(chosen, choices)}>{t('ui.create.next')}</button>
    </main>
  );
}
