import { useEffect, useState } from 'preact/hooks';
import type { ConditionDef } from '../../kernel/content/schema';
import type { InventoryView } from '../../kernel/modules/inventory/inventory.module';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { formatMoney, useCurrencies } from '../money';

const SLOTS = ['main_hand', 'off_hand', 'body', 'cloak'] as const;

export function InventoryScreen(props: { onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const currencies = useCurrencies(kernel);
  const [inv, setInv] = useState<InventoryView | null>(null);
  const [conds, setConds] = useState<{ def: ConditionDef }[]>([]);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [i, c] = await Promise.all([kernel.api.query<InventoryView>('inventory.of'), kernel.api.query<{ def: ConditionDef }[]>('conditions.of', { entity: 'player' })]);
    setInv(i); setConds(c);
  };
  useEffect(() => { load().catch(fail); }, []);
  const act = async (type: string, payload: Record<string, unknown>, done?: (r: Record<string, number | string>) => void) => {
    setBusy(true);
    try {
      const out = await kernel.api.dispatch<Record<string, number | string>>(type, payload);
      if (!out.ok) notify('warn', t(out.error.message)); else done?.(out.result);
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  if (!inv) return <main class="screen"><TopBar title={t('ui.inventory.title')} onBack={props.onBack} /></main>;
  return (
    <main class="screen">
      <TopBar title={t('ui.inventory.title')} onBack={props.onBack} />
      <dl class="kv">
        <dt>{t('ui.inventory.money')}</dt><dd class="mono">{formatMoney(t, currencies, inv.copper)}</dd>
        <dt>{t('ui.sheet.capacity')}</dt><dd class="mono">{t('ui.inventory.weight', { weight: inv.weight, capacity: inv.capacity })}</dd>
      </dl>
      {inv.encumbrance !== 'none' && <p class="tag warn">{t(`ui.inventory.${inv.encumbrance}`)}</p>}
      {conds.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.conditions.heading')}</p>
          <ul class="list">{conds.map((c) => <li key={c.def.id}><span class="person">{t(c.def.name_key)}</span><span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(c.def.description_key)}</span></li>)}</ul>
        </section>
      )}
      <section class="panel">
        <p class="eyebrow">{t('ui.inventory.equipped')}</p>
        <dl class="kv">
          {SLOTS.map((s) => (
            <>
              <dt>{t(`slot.${s}`)}</dt>
              <dd>{inv.equipment[s] ? <>{t(inv.equipment[s]!.name_key)} <button class="btn compact inline" disabled={busy} onClick={() => act('inventory.unequip', { slot: s })}>{t('ui.inventory.unequip')}</button></> : <span class="faint">—</span>}</dd>
            </>
          ))}
        </dl>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.inventory.carried')}</p>
        {inv.items.length === 0 ? <p class="faint">{t('ui.inventory.empty')}</p> : (
          <ul class="list">
            {inv.items.map(({ item, quantity }) => (
              <li key={item.id}>
                <span class="slot-head"><span>{t(item.name_key)}{quantity > 1 && <span class="faint"> ×{quantity}</span>}</span><span class="mono faint">{item.weight * quantity} kg</span></span>
                <span class="muted" style={{ fontSize: 'var(--fs-sm)' }}>{t(item.description_key)}</span>
                <div class="row wrap">
                  {item.consumable && <button class="btn compact" disabled={busy} onClick={() => act('inventory.use', { item: item.id }, (r) => notify('info', `${t('ui.inventory.used', { item: t(item.name_key) })}${Number(r['healed']) > 0 ? ' ' + t('ui.inventory.healed', { hp: r['healed']! }) : ''}`))}>{t('ui.inventory.use')}</button>}
                  {item.equipment && <button class="btn compact" disabled={busy} onClick={() => act('inventory.equip', { item: item.id })}>{t('ui.inventory.equip')}</button>}
                  {item.teaches_spell && <button class="btn compact" disabled={busy} onClick={() => act('magic.study', { item: item.id }, (r) => notify('info', t(r['learned'] ? 'ui.magic.studied' : 'ui.magic.study_more', { minutes: Number(r['minutes']) })))}>{t('ui.magic.study')}</button>}
                  {item.bound ? <span class="tag warn">{t('ui.inventory.bound')}</span>
                    : <button class="btn compact danger" disabled={busy} onClick={() => act('inventory.discard', { item: item.id, quantity: 1 })}>{t('ui.inventory.discard')}</button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
