import { useEffect, useMemo, useState } from 'preact/hooks';
import type { ConditionDef, ItemDef } from '../../kernel/content/schema';
import type { InventoryView } from '../../kernel/modules/inventory/inventory.module';
import { Button, Chip, Chips, Confirm, EmptyState, Loading, Meter, SearchField, TopBar } from '../components';
import { useT } from '../i18n';
import { Icon, type IconName } from '../icons';
import { useServices } from '../kernel-context';
import { formatMoney, useCurrencies } from '../money';
import { haptic } from '../settings';

const SLOTS = ['main_hand', 'off_hand', 'body', 'cloak'] as const;
type Cat = 'all' | 'supplies' | 'gear' | 'books' | 'materials' | 'other';
type Sort = 'name' | 'weight' | 'value';
const CAT_OF = (i: ItemDef): Exclude<Cat, 'all'> =>
  i.teaches_spell ? 'books'
    : ['food', 'drink', 'medicine'].includes(i.category) ? 'supplies'
      : ['weapon', 'armor', 'clothing'].includes(i.category) || i.equipment ? 'gear'
        : ['tool', 'material'].includes(i.category) ? 'materials' : 'other';
const ICON_OF: Record<Exclude<Cat, 'all'>, IconName> = { supplies: 'hunger', gear: 'sword', books: 'spellbook', materials: 'craft', other: 'bag' };

/** What the player carries: summary, what is worn, then the bag with categories, sorting, search and one item in focus. */
export function InventoryScreen(_props: { onBack: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const currencies = useCurrencies(kernel);
  const [inv, setInv] = useState<InventoryView | null>(null);
  const [conds, setConds] = useState<{ def: ConditionDef }[]>([]);
  const [cat, setCat] = useState<Cat>('all');
  const [sort, setSort] = useState<Sort>('name');
  const [q, setQ] = useState('');
  const [focus, setFocus] = useState<string | null>(null);
  const [discarding, setDiscarding] = useState<ItemDef | null>(null);
  const load = async () => {
    const [i, c] = await Promise.all([kernel.api.query<InventoryView>('inventory.of'), kernel.api.query<{ def: ConditionDef }[]>('conditions.of', { entity: 'player' })]);
    setInv(i); setConds(c);
  };
  useEffect(() => { load().catch(fail); }, []);
  const act = async (type: string, payload: Record<string, unknown>, done?: (r: Record<string, number | string>) => void) => {
    try {
      const out = await kernel.api.dispatch<Record<string, number | string>>(type, payload);
      if (!out.ok) notify('warn', t(out.error.message)); else { haptic('confirm'); done?.(out.result); }
      await load();
    } catch (e) { fail(e); }
  };

  const counts = useMemo(() => {
    const c: Record<Cat, number> = { all: 0, supplies: 0, gear: 0, books: 0, materials: 0, other: 0 };
    for (const x of inv?.items ?? []) { c.all++; c[CAT_OF(x.item)]++; }
    return c;
  }, [inv]);
  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return (inv?.items ?? [])
      .filter((x) => cat === 'all' || CAT_OF(x.item) === cat)
      .filter((x) => !needle || t(x.item.name_key).toLowerCase().includes(needle))
      .sort((a, b) => sort === 'weight' ? b.item.weight * b.quantity - a.item.weight * a.quantity
        : sort === 'value' ? b.item.value - a.item.value
          : t(a.item.name_key).localeCompare(t(b.item.name_key)));
  }, [inv, cat, sort, q]);

  if (!inv) return <main class="screen"><TopBar title={t('ui.inventory.title')} /><Loading /></main>;
  return (
    <main class="screen inventory">
      <TopBar title={t('ui.inventory.title')} />

      <section class="summary-card">
        <div class="summary-money"><Icon name="coin" size={20} /><span>{formatMoney(t, currencies, inv.copper)}</span></div>
        <Meter label={t('ui.sheet.capacity')} value={inv.weight} max={inv.capacity} tone={inv.encumbrance === 'overloaded' ? 'bad' : inv.encumbrance === 'encumbered' ? 'warn' : undefined}
          text={t('ui.inventory.weight', { weight: inv.weight, capacity: inv.capacity })} />
        {inv.encumbrance !== 'none' && <Chip tone={inv.encumbrance === 'overloaded' ? 'bad' : 'warn'} icon="warn">{t(`ui.inventory.${inv.encumbrance}`)}</Chip>}
        {conds.length > 0 && <div class="hud-alerts">{conds.map((c) => <Chip key={c.def.id} tone="info">{t(c.def.name_key)}</Chip>)}</div>}
      </section>

      <section class="stack tight">
        <p class="eyebrow">{t('ui.inventory.equipped')}</p>
        <div class="slot-grid">
          {SLOTS.map((s) => {
            const it = inv.equipment[s];
            return (
              <div key={s} class={`slot-card ${it ? 'filled' : ''}`}>
                <span class="meta">{t(`slot.${s}`)}</span>
                <span class="slot-item">{it ? t(it.name_key) : '—'}</span>
                {it && <button class="link-btn" onClick={() => act('inventory.unequip', { slot: s })}>{t('ui.inventory.unequip')}</button>}
              </div>
            );
          })}
        </div>
      </section>

      <section class="stack">
        <p class="eyebrow">{t('ui.inventory.carried')}</p>
        <Chips label={t('ui.inventory.category')} value={cat} onChange={(c) => { setCat(c); setFocus(null); }}
          options={(['all', 'supplies', 'gear', 'books', 'materials', 'other'] as const).filter((c) => c === 'all' || counts[c] > 0).map((c) => ({ id: c, label: t(`ui.inventory.cat.${c}`), count: counts[c] }))} />
        {inv.items.length > 6 && <SearchField value={q} onInput={setQ} label={t('ui.inventory.search')} />}
        {inv.items.length > 1 && (
          <div class="sort-row">
            <Icon name="sort" size={16} />
            {(['name', 'weight', 'value'] as const).map((s) => (
              <button key={s} class={`link-btn ${sort === s ? 'on' : ''}`} aria-pressed={sort === s} onClick={() => setSort(s)}>{t(`ui.inventory.sort.${s}`)}</button>
            ))}
          </div>
        )}
        {inv.items.length === 0 ? <EmptyState icon="bag" title={t('ui.inventory.empty')} hint={t('ui.inventory.empty_hint')} />
          : shown.length === 0 ? <EmptyState icon="search" title={t('ui.inventory.no_match')} /> : (
            <ul class="item-list">
              {shown.map(({ item, quantity }) => {
                const open = focus === item.id;
                return (
                  <li key={item.id} class={`item ${open ? 'open' : ''}`}>
                    <button class="item-head" aria-expanded={open} onClick={() => setFocus(open ? null : item.id)}>
                      <Icon name={ICON_OF[CAT_OF(item)]} size={18} />
                      <span class="item-name">{t(item.name_key)}{quantity > 1 && <span class="faint"> ×{quantity}</span>}</span>
                      {item.bound && <span class="badge warn">{t('ui.inventory.bound')}</span>}
                      <span class="meta">{Math.round(item.weight * quantity * 100) / 100} kg</span>
                      <Icon name={open ? 'chevronDown' : 'chevron'} size={16} />
                    </button>
                    {open && (
                      <div class="item-body reveal">
                        <p class="m0 small muted">{t(item.description_key)}</p>
                        <p class="meta m0">{t('ui.inventory.value', { money: formatMoney(t, currencies, item.value) })} · {t(`item_category.${item.category}`)}</p>
                        <div class="row wrap">
                          {item.consumable && <Button compact tone="primary" onClick={() => act('inventory.use', { item: item.id }, (r) => notify('info', `${t('ui.inventory.used', { item: t(item.name_key) })}${Number(r['healed']) > 0 ? ' ' + t('ui.inventory.healed', { hp: r['healed']! }) : ''}`))}>{t('ui.inventory.use')}</Button>}
                          {item.equipment && <Button compact tone="primary" onClick={() => act('inventory.equip', { item: item.id })}>{t('ui.inventory.equip')}</Button>}
                          {item.teaches_spell && <Button compact onClick={() => act('magic.study', { item: item.id }, (r) => notify('info', t(r['learned'] ? 'ui.magic.studied' : 'ui.magic.study_more', { minutes: Number(r['minutes']) })))}>{t('ui.magic.study')}</Button>}
                          {!item.bound && <Button compact tone="danger" onClick={() => setDiscarding(item)}>{t('ui.inventory.discard')}</Button>}
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
      </section>
      {discarding && <Confirm danger text={t('ui.inventory.discard_confirm', { item: t(discarding.name_key) })} onNo={() => setDiscarding(null)}
        onYes={() => { const it = discarding; setDiscarding(null); void act('inventory.discard', { item: it.id, quantity: 1 }); }} />}
    </main>
  );
}
