import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import { DiceCard } from '../components/dice';
import { TopBar } from '../components';
import { formatMinutes } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

interface Recipe { id: string; name_key: string; kind: string; inputs: { item: string; quantity: number }[]; outputs: { item: string; quantity: number }[]; minutes: number; dc: number; here: boolean; skilled: boolean; missing: string[] }

/** Recipes the player knows: what each needs, and making them where there is a station. */
export function CraftingScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [recipes, setRecipes] = useState<Recipe[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [last, setLast] = useState<{ check: CheckOutcome; line: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [r, n, inv] = await Promise.all([kernel.api.query<Recipe[]>('crafting.recipes'), kernel.api.query<{ id: string; name_key: string }[]>('inventory.item_names'), kernel.api.query<{ items: { item: { id: string }; quantity: number }[] }>('inventory.of')]);
    setRecipes(r); setNames(Object.fromEntries(n.map((x) => [x.id, x.name_key]))); setCounts(Object.fromEntries(inv.items.map((x) => [x.item.id, x.quantity])));
  };
  useEffect(() => { load().catch(fail); }, []);
  const make = async (r: Recipe, batches: number) => {
    setBusy(true);
    try {
      const out = await kernel.api.dispatch<{ check: CheckOutcome; made: number; minutes: number }>('crafting.make', { recipe: r.id, batches });
      if (!out.ok) notify('warn', t(out.error.message));
      else setLast({ check: out.result.check, line: out.result.made ? t('ui.craft.made', { item: t(names[r.outputs[0]!.item] ?? ''), n: out.result.made * r.outputs[0]!.quantity, time: formatMinutes(t, out.result.minutes) }) : t('ui.craft.ruined') });
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const kinds = ['cooking', 'crafting', 'alchemy'].filter((k) => recipes.some((r) => r.kind === k));
  return (
    <main class="screen crafting">
      <TopBar title={t('ui.craft.title')} onBack={props.onBack} />
      {last && <section class="panel"><DiceCard check={last.check} /><p class="narration result-line">{last.line}</p></section>}
      {kinds.map((k) => (
        <section class="panel" key={k}>
          <p class="eyebrow">{t(`crafting.check.${k}`)}</p>
          <ul class="list">
            {recipes.filter((r) => r.kind === k).map((r) => {
              const can = r.here && r.skilled && r.missing.length === 0;
              const max = Math.min(6, ...r.inputs.map((i) => Math.floor((counts[i.item] ?? 0) / i.quantity)));
              return (
                <li key={r.id}>
                  <span class="slot-head"><span>{t(r.name_key)}</span><span class="mono faint">{formatMinutes(t, r.minutes)} · {t('ui.story.dc', { dc: r.dc })}</span></span>
                  <span class="faint" style={{ fontSize: 'var(--fs-sm)' }}>{r.inputs.map((i) => `${t(names[i.item] ?? i.item)} ${counts[i.item] ?? 0}/${i.quantity}`).join(t('ui.common.list_sep'))} → {r.outputs.map((o) => `${t(names[o.item] ?? o.item)} ×${o.quantity}`).join(t('ui.common.list_sep'))}</span>
                  {can ? <div class="row">{[1, 2, 3].filter((n) => n <= max).map((n) => <button key={n} class="btn compact" disabled={busy} onClick={() => make(r, n)}>{t('ui.craft.make', { n })}</button>)}</div>
                    : <span class="faint" style={{ fontSize: 'var(--fs-xs)' }}>{!r.here ? t('crafting.no_station') : !r.skilled ? t('crafting.needs_skill') : t('crafting.missing_inputs')}</span>}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </main>
  );
}
