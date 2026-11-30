import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import type { SpellView } from '../../kernel/modules/magic/magic.module';
import { DiceCard } from '../components/dice';
import { TopBar } from '../components';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';

interface MagicState { mp: number; maxMp: number; corruption: number; concentration: string | null; known: SpellView[] }
interface Book { item: string; spell: string; reason: string | null }

/** Every rule a spell follows, in words: cost, reach, target, duration, concentration, components, check, risk. */
export function spellFacts(t: Translate, s: SpellView, itemName: (id: string) => string): string[] {
  const out = [t('ui.magic.fact.cost', { mana: s.mana }) + (s.stamina ? ` · ${t('ui.magic.fact.stamina', { n: s.stamina })}` : ''), t(`ui.magic.use.${s.use}`), t(`ui.magic.range.${s.range}`) + ' · ' + t(`ui.magic.target.${s.target}`)];
  if (s.effects.damage) out.push(t('ui.magic.fact.damage', { dice: s.effects.damage, type: t(`damage.${s.effects.damageType}`) }));
  if (s.effects.heal) out.push(t('ui.magic.fact.heal', { dice: s.effects.heal }));
  if (s.effects.drain) out.push(t('ui.magic.fact.drain', { pct: Math.round(s.effects.drain * 100) }));
  if (s.duration) out.push(t(s.use === 'world' ? 'ui.magic.fact.minutes' : 'ui.magic.fact.rounds', { n: s.duration }));
  if (s.minutes > 1 && s.use !== 'combat') out.push(t('ui.magic.fact.casting_time', { n: s.minutes }));
  if (s.concentration) out.push(t('ui.magic.fact.concentration'));
  if (s.resist) out.push(t('ui.magic.fact.resist', { attr: t(`attr.${s.resist}.short`) }));
  if (s.components.length) out.push(t('ui.magic.fact.components', { list: s.components.map((c) => `${itemName(c.item)}${c.quantity > 1 ? ` ×${c.quantity}` : ''}${c.consumed ? '' : ` (${t('ui.magic.kept')})`}`).join(t('ui.common.list_sep')) }));
  out.push(t('ui.magic.fact.dc', { dc: s.dc }));
  out.push(t('ui.magic.fact.backlash', { risk: [s.backlash.damage, s.backlash.condition ? t(`${s.backlash.condition}.name`) : null, s.backlash.mana_burn ? t('ui.magic.fact.burn', { n: s.backlash.mana_burn }) : null].filter(Boolean).join(t('ui.common.list_sep')) || '—' }));
  return out;
}

/**
 * The spellbook: the wellspring, every known spell with its rules spelled out,
 * casting outside fights, and studying spellbooks the player carries.
 */
export function SpellbookScreen(props: { onBack: () => void; onDialogue: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [m, setM] = useState<MagicState | null>(null);
  const [books, setBooks] = useState<Book[]>([]);
  const [names, setNames] = useState<Record<string, string>>({});
  const [result, setResult] = useState<{ check: CheckOutcome; line: string; skill: string } | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = async () => {
    const [st, b, items] = await Promise.all([kernel.api.query<MagicState | null>('magic.state'), kernel.api.query<Book[]>('magic.books'), kernel.api.query<{ id: string; name_key: string }[]>('inventory.item_names')]);
    setM(st); setBooks(b); setNames(Object.fromEntries(items.map((i) => [i.id, i.name_key])));
  };
  useEffect(() => { load().catch(fail); }, []);
  const itemName = (id: string) => (names[id] ? t(names[id]!) : id);
  const run = async (type: string, payload: Record<string, unknown>, describe: (r: Record<string, unknown>) => { check: CheckOutcome; line: string; skill: string }) => {
    if (busy) return;
    setBusy(true);
    try {
      const r = await kernel.api.dispatch<Record<string, unknown>>(type, payload);
      if (!r.ok) notify('warn', t(r.error.message)); else setResult(describe(r.result));
      if (await kernel.api.query('story.active')) { props.onDialogue(); return; }
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  if (!m) return <main class="screen"><TopBar title={t('ui.magic.title')} onBack={props.onBack} /><p class="faint">{t('ui.common.loading')}</p></main>;
  const disciplineOf = (s: SpellView) => `${s.discipline.sigil} ${t(s.discipline.name_key)}`;
  return (
    <main class="screen spellbook">
      <TopBar title={t('ui.magic.title')} onBack={props.onBack} />
      <section class="panel">
        <p class="eyebrow">{t('ui.magic.wellspring')}</p>
        <div class="mana-bar" role="meter" aria-valuemin={0} aria-valuemax={m.maxMp} aria-valuenow={m.mp} aria-label={t('ui.magic.wellspring')}>
          <span style={{ width: `${m.maxMp ? (100 * m.mp) / m.maxMp : 0}%` }} />
        </div>
        <p class="mono faint" style={{ margin: 0 }}>{t('ui.magic.mana', { mp: m.mp, max: m.maxMp })}{m.corruption > 0 ? ` · ${t('ui.magic.corruption', { n: m.corruption })}` : ''}</p>
        <p class="faint" style={{ margin: 0, fontSize: 'var(--fs-xs)' }}>{t('ui.magic.refill')}</p>
      </section>

      {result && (
        <section class="panel" aria-live="polite">
          <DiceCard check={result.check} skillName={result.skill} />
          <p class="narration result-line">{result.line}</p>
        </section>
      )}

      <section class="panel">
        <p class="eyebrow">{t('ui.magic.known', { n: m.known.length })}</p>
        {m.known.length === 0 && <p class="faint">{t('ui.magic.none')}</p>}
        <ul class="list">
          {m.known.map((s) => (
            <li key={s.id}>
              <button class="btn ghost mod-row" aria-expanded={open === s.id} onClick={() => setOpen(open === s.id ? null : s.id)}>
                <span>{t(s.name_key)} <span class="faint">· {disciplineOf(s)} {t('ui.magic.level', { n: s.level })}</span></span>
                <span class="mono faint">{s.mana} ◇</span>
              </button>
              {open === s.id && (
                <div class="panel inset">
                  <p class="prose muted">{t(s.description_key)}</p>
                  <ul class="list spell-facts">{spellFacts(t, s, itemName).map((f, i) => <li key={i}>{f}</li>)}</ul>
                  {s.use !== 'combat' && (
                    <button class="btn compact primary" disabled={busy || s.world !== null}
                      onClick={() => run('magic.cast', { spell: s.id }, (r) => ({ check: r['check'] as CheckOutcome, skill: t(s.name_key),
                        line: t(Number(r['strength']) >= 1 ? 'ui.magic.cast_ok' : Number(r['strength']) > 0 ? 'ui.magic.cast_weak' : r['backlash'] ? 'ui.magic.cast_backlash' : 'ui.magic.cast_failed', { spell: t(s.name_key) }) }))}>
                      {t('ui.magic.cast')}
                    </button>
                  )}
                  {s.world && s.use !== 'combat' && <p class="faint" style={{ margin: 0 }}>{t(s.world)}</p>}
                  {s.use === 'combat' && <p class="faint" style={{ margin: 0 }}>{t('ui.magic.in_fights')}</p>}
                </div>
              )}
            </li>
          ))}
        </ul>
      </section>

      {books.length > 0 && (
        <section class="panel">
          <p class="eyebrow">{t('ui.magic.books')}</p>
          <ul class="list">{books.map((b) => (
            <li key={b.item} class="slot-head">
              <span>{itemName(b.item)}</span>
              {b.reason ? <span class="faint">{t(b.reason)}</span>
                : <button class="btn compact" disabled={busy} onClick={() => run('magic.study', { item: b.item }, (r) => ({ check: r['check'] as CheckOutcome, skill: t('magic.check.study'),
                  line: t(r['learned'] ? 'ui.magic.studied' : 'ui.magic.study_more', { minutes: Number(r['minutes']) }) }))}>{t('ui.magic.study')}</button>}
            </li>))}</ul>
        </section>
      )}
    </main>
  );
}
