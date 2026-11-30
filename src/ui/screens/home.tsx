import { useEffect, useState } from 'preact/hooks';
import type { InventoryView } from '../../kernel/modules/inventory/inventory.module';
import { TopBar } from '../components';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

/** A home's storage: put things away, take them out. */
export function HomeScreen(props: { residence: string; onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [mine, setMine] = useState<InventoryView | null>(null);
  const [stored, setStored] = useState<InventoryView | null>(null);
  const [home, setHome] = useState<{ name_key: string; storage_kg: number; stored_kg: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [a, b, h] = await Promise.all([kernel.api.query<InventoryView>('inventory.of'), kernel.api.query<InventoryView>('housing.storage', { residence: props.residence }),
      kernel.api.query<{ id: string; name_key: string; storage_kg: number; stored_kg: number }[]>('housing.residences')]);
    setMine(a); setStored(b); setHome(h.find((x) => x.id === props.residence) ?? null);
  };
  useEffect(() => { load().catch(fail); }, [props.residence]);
  const move = async (type: 'housing.store' | 'housing.retrieve', item: string) => {
    setBusy(true);
    try { const out = await kernel.api.dispatch(type, { residence: props.residence, item, quantity: 1 }); if (!out.ok) notify('warn', t(out.error.message)); await load(); } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const equipped = new Set(Object.values(mine?.equipment ?? {}).map((i) => i.id));
  return (
    <main class="screen">
      <TopBar title={home ? t(home.name_key) : ''} onBack={props.onBack} />
      {home && <p class="mono faint" style={{ margin: 0 }}>{t('ui.home.capacity', { used: home.stored_kg, cap: home.storage_kg })}</p>}
      <section class="panel">
        <p class="eyebrow">{t('ui.home.stored')}</p>
        {stored && stored.items.length === 0 && <p class="faint">{t('ui.home.empty')}</p>}
        <ul class="list">{stored?.items.map((x) => (
          <li key={x.item.id}><span class="slot-head"><span>{t(x.item.name_key)} <span class="faint">×{x.quantity}</span></span>
            <button class="btn compact" disabled={busy} onClick={() => move('housing.retrieve', x.item.id)}>{t('ui.home.take')}</button></span></li>))}</ul>
      </section>
      <section class="panel">
        <p class="eyebrow">{t('ui.home.carried')}</p>
        <ul class="list">{mine?.items.filter((x) => !equipped.has(x.item.id)).map((x) => (
          <li key={x.item.id}><span class="slot-head"><span>{t(x.item.name_key)} <span class="faint">×{x.quantity}</span></span>
            <button class="btn compact" disabled={busy} onClick={() => move('housing.store', x.item.id)}>{t('ui.home.store')}</button></span></li>))}</ul>
      </section>
    </main>
  );
}
