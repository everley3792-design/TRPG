import { useEffect, useState } from 'preact/hooks';
import type { RuleState } from '../../kernel/modules/rules/rules.module';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

export function RulesScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [rules, setRules] = useState<RuleState[] | null>(null);
  const [busy, setBusy] = useState(false);

  const load = () => kernel.api.query<RuleState[]>('rules.all').then(setRules, fail);
  useEffect(() => { void load(); }, []);

  const set = async (rule: string, value: boolean | number | string) => {
    setBusy(true);
    try {
      const out = await kernel.api.dispatch('rules.set', { rule, value });
      if (!out.ok) notify('error', t('ui.error.generic', { message: out.error.message }));
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const categories = [...new Set(rules?.map((r) => r.def.category) ?? [])];
  return (
    <main class="screen">
      <TopBar title={t('ui.rules.title')} onBack={props.onBack} />
      {categories.map((cat) => (
        <section class="panel" key={cat}>
          <p class="eyebrow">{t(`rule.category.${cat}`)}</p>
          <ul class="list">
            {rules!.filter((r) => r.def.category === cat).map(({ def, value, locked }) => (
              <li key={def.id}>
                <div class="slot-head">
                  <span>{t(def.name_key)}</span>
                  {def.type === 'boolean' && (
                    <button class={`btn compact toggle ${value ? 'primary' : ''}`} role="switch" aria-checked={value === true} disabled={locked || busy} onClick={() => set(def.id, !value)}>
                      {value ? t('ui.rules.on') : t('ui.rules.off')}
                    </button>
                  )}
                  {def.type === 'number' && (
                    <span class="stepper">
                      <button class="btn compact" aria-label="−" disabled={locked || busy || (value as number) <= def.min} onClick={() => set(def.id, Math.max(def.min, (value as number) - def.step))}>−</button>
                      <span class="mono">{value as number}×</span>
                      <button class="btn compact" aria-label="+" disabled={locked || busy || (value as number) >= def.max} onClick={() => set(def.id, Math.min(def.max, (value as number) + def.step))}>+</button>
                    </span>
                  )}
                  {def.type === 'enum' && (
                    <select class="btn compact" disabled={locked || busy} value={value as string} onChange={(e) => set(def.id, (e.target as HTMLSelectElement).value)}>
                      {def.values.map((v) => <option value={v.id}>{t(v.name_key)}</option>)}
                    </select>
                  )}
                </div>
                <span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(def.description_key)}</span>
                {locked && <span class="tag">{t('ui.rules.locked')}</span>}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </main>
  );
}
