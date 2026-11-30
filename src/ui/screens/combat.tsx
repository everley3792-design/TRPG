import { useEffect, useState } from 'preact/hooks';
import type { CombatView, LogEntry } from '../../kernel/modules/combat/combat.module';
import type { InventoryView } from '../../kernel/modules/inventory/inventory.module';
import { TopBar } from '../components';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';
import { formatMoney, useCurrencies } from '../money';

const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** Translate log params that are string keys (combatant and item names). */
function line(t: Translate, e: LogEntry): string {
  const p = Object.fromEntries(Object.entries(e.params ?? {}).map(([k, v]) => [k, typeof v === 'string' && v.includes('.') ? t(v) : v]));
  return t(e.text_key, p);
}

function checkText(e: LogEntry): string | null {
  const c = e.check;
  if (!c) return null;
  const mods = c.modifiers.reduce((n, m) => n + m.value, 0);
  const dice = c.rolls.length > 1 ? `${c.rolls.join('/')}→${c.natural}` : `${c.natural}`;
  return `d20 ${dice} ${sign(c.attributeModifier + c.skillBonus + mods)} = ${c.total} vs ${c.dc}`;
}

export function CombatScreen(props: { onDone: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const currencies = useCurrencies(kernel);
  const [v, setV] = useState<CombatView | null>(null);
  const [items, setItems] = useState<InventoryView['items']>([]);
  const [mode, setMode] = useState<'main' | 'target' | 'items'>('main');
  const [pending, setPending] = useState<'attack' | 'power_strike'>('attack');
  const [busy, setBusy] = useState(false);
  const load = async () => {
    const [c, inv] = await Promise.all([kernel.api.query<CombatView | null>('combat.view'), kernel.api.query<InventoryView>('inventory.of')]);
    setV(c); setItems(inv.items.filter((i) => i.item.consumable?.usable_in_combat));
  };
  useEffect(() => { load().catch(fail); }, []);
  const act = async (payload: Record<string, unknown>) => {
    setBusy(true); setMode('main');
    try {
      const out = await kernel.api.dispatch('combat.act', payload);
      if (!out.ok) notify('warn', t(out.error.message));
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };
  const setAuto = async (auto: boolean) => { setBusy(true); try { await kernel.api.dispatch('combat.set_auto', { auto }); await load(); } catch (e) { fail(e); } finally { setBusy(false); } };

  if (!v) return <main class="screen"><p class="faint">{t('ui.common.loading')}</p></main>;
  const st = v.state;
  const me = st.combatants.find((c) => c.id === 'player')!;
  const foes = st.combatants.filter((c) => c.side === 'enemy');
  const allies = st.combatants.filter((c) => c.side === 'ally');
  const live = foes.filter((c) => c.out === 'no');
  const ended = v.status !== 'active';
  const choose = (a: 'attack' | 'power_strike') => { if (live.length === 1) void act({ action: a, target: live[0]!.id }); else { setPending(a); setMode('target'); } };

  return (
    <main class="screen combat">
      <TopBar eyebrow={t('combat.round', { n: st.round })} title={t('combat.title')} />
      <section class="foes">
        {foes.map((f) => (
          <div key={f.id} class={`foe ${f.out !== 'no' ? 'out' : ''}`}>
            <span class="person">{t(f.name_key)}</span>
            {/* Exact enemy health is not something you can know; the bar shows how it looks. */}
            <span class="need-bar"><span style={{ width: `${(100 * f.hp) / f.maxHp}%` }} /></span>
            {f.conditions.length > 0 && <span class="tag">{f.conditions.map((c) => t(`${c.id}.name`)).join(t('ui.common.list_sep'))}</span>}
          </div>
        ))}
      </section>
      <section class="me">
        <dl class="kv">
          <dt>{t('ui.sheet.hp')}</dt><dd class="mono">{me.hp} / {me.maxHp}</dd>
          <dt>{t('ui.sheet.sp')}</dt><dd class="mono">{me.sp} / {me.maxSp}</dd>
        </dl>
        {me.conditions.length > 0 && <span class="tag warn">{me.conditions.map((c) => t(`${c.id}.name`)).join(t('ui.common.list_sep'))}</span>}
      </section>
      {allies.length > 0 && (
        <section class="foes allies" aria-label={t('combat.allies')}>
          {allies.map((a) => (
            <div key={a.id} class={`foe ${a.out !== 'no' ? 'out' : ''}`}>
              <span class="person">{t(a.name_key)} <span class="faint">· {t('combat.ally')}</span></span>
              <span class="mono faint">{a.hp} / {a.maxHp}</span>
              <span class="need-bar"><span style={{ width: `${(100 * a.hp) / a.maxHp}%` }} /></span>
            </div>
          ))}
        </section>
      )}

      {!ended && v.playerTurn && mode === 'main' && (
        <section class="panel">
          <p class="eyebrow">{t('combat.your_turn')}</p>
          <div class="menu">
            <button class="btn primary" disabled={busy} onClick={() => choose('attack')}>{t('combat.action.attack')}</button>
            <button class="btn" disabled={busy || me.sp < 2} onClick={() => choose('power_strike')}><span>{t('combat.action.power_strike')}</span><span class="hint">{t('combat.cost_sp', { n: 2 })} · {t('combat.hint.power_strike')}</span></button>
            <button class="btn" disabled={busy} onClick={() => act({ action: 'defend' })}><span>{t('combat.action.defend')}</span><span class="hint">{t('combat.hint.defend')}</span></button>
            <button class="btn" disabled={busy || me.sp < 3} onClick={() => act({ action: 'second_wind' })}><span>{t('combat.action.second_wind')}</span><span class="hint">{t('combat.cost_sp', { n: 3 })} · {t('combat.hint.second_wind')}</span></button>
            <button class="btn" disabled={busy || items.length === 0} onClick={() => setMode('items')}>{t('combat.action.item')}</button>
            <button class="btn" disabled={busy} onClick={() => act({ action: 'flee' })}><span>{t('combat.action.flee')}</span><span class="hint">{t('combat.hint.flee')}</span></button>
          </div>
        </section>
      )}
      {!ended && mode === 'target' && (
        <section class="panel"><div class="menu">
          {live.map((f) => <button key={f.id} class="btn" onClick={() => act({ action: pending, target: f.id })}>{t(f.name_key)}</button>)}
          <button class="btn compact" onClick={() => setMode('main')}>{t('ui.common.back')}</button>
        </div></section>
      )}
      {!ended && mode === 'items' && (
        <section class="panel"><div class="menu">
          {items.map((i) => <button key={i.item.id} class="btn" onClick={() => act({ action: 'item', item: i.item.id })}><span>{t(i.item.name_key)}</span><span class="hint">×{i.quantity}</span></button>)}
          <button class="btn compact" onClick={() => setMode('main')}>{t('ui.common.back')}</button>
        </div></section>
      )}
      {!ended && (
        <div class="row">
          <button class={`btn compact ${st.auto ? 'primary' : ''}`} disabled={busy} onClick={() => setAuto(!st.auto)}>{st.auto ? t('combat.auto') : t('combat.manual')}</button>
        </div>
      )}

      {ended && v.result && (
        <section class="panel result">
          <p class="prose">{t(v.result.text_key)}</p>
          {v.result.experience > 0 && <p class="tag warn">{t('combat.result.experience', { xp: v.result.experience })}</p>}
          {v.result.loot.length > 0 && <p class="muted">{t('combat.result.loot', { items: v.result.loot.map((l) => `${l.item.startsWith('item.') ? t(`${l.item}.name`) : l.item}${l.quantity > 1 ? ` ×${l.quantity}` : ''}`).join(t('ui.common.list_sep')) })}</p>}
          {v.result.rescued && v.result.rescued.lostCopper > 0 && <p class="muted">{t('combat.result.lost_money', { money: formatMoney(t, currencies, v.result.rescued.lostCopper) })}</p>}
          <button class="btn primary compact" onClick={props.onDone}>{t('combat.continue')}</button>
        </section>
      )}

      <section class="panel">
        <ul class="list combat-log">
          {[...st.log].reverse().slice(0, 30).map((e, i) => (
            <li key={`${st.log.length - i}`}>
              <span>{line(t, e)}</span>
              {checkText(e) && <span class="mono faint">{checkText(e)} · {t(`outcome.${e.check!.outcome}`)}</span>}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
