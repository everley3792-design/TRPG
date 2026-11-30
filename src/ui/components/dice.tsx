import { useEffect, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import { useT } from '../i18n';

import { haptic, reducedMotion } from '../settings';
const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);

/** A check, shown in full: the die, every bonus, the DC and the outcome. The roll animates unless motion is reduced. */
export function DiceCard({ check, skillName }: { check: CheckOutcome; skillName?: string | undefined }) {
  const t = useT();
  const [face, setFace] = useState<number | null>(reducedMotion() || check.automatic ? check.natural : null);
  useEffect(() => {
    if (face !== null) return;
    let n = 0;
    const id = setInterval(() => {
      n++;
      if (n >= 9) { clearInterval(id); setFace(check.natural); } else setFace(-(1 + Math.floor(Math.random() * 20))); // cosmetic tumble only
    }, 100);
    return () => clearInterval(id);
  }, []);
  const settled = face !== null && face > 0;
  // The roll lands: a firmer pulse for a natural 20 or 1.
  useEffect(() => { if (settled) haptic(check.natural === 20 || check.natural === 1 ? 'crit' : 'tap'); }, [settled]);
  const shown = face === null ? '·' : Math.abs(face);
  return (
    <section class={`dice-card ${settled ? `settled ${check.outcome}` : 'rolling'}`} aria-live="polite" aria-busy={!settled}>
      <p class="eyebrow">{t(check.label_key)} · {t('ui.dice.vs', { dc: check.dc })}</p>
      <div class="dice-row">
        <span class={`die ${check.natural === 20 && settled ? 'nat20' : ''} ${check.natural === 1 && settled ? 'nat1' : ''}`} aria-label={`d20: ${settled ? check.natural : '…'}`}>{shown}</span>
        {check.rolls.length > 1 && settled && check.rolls[0] !== check.rolls[1] && (
          <span class="faint mono">({check.rolls.join(' / ')} · {check.natural === Math.max(...check.rolls) ? t('ui.dice.advantage') : t('ui.dice.disadvantage')})</span>
        )}
        <span class="mono parts">
          {sign(check.attributeModifier)} <span class="faint">{t(`attr.${check.attribute}.short`)}</span>
          {check.skill && <> {sign(check.skillBonus)} <span class="faint">{skillName ?? ''}</span></>}
          {check.modifiers.map((m) => <> {sign(m.value)} <span class="faint">{m.source}</span></>)}
        </span>
      </div>
      {settled && (
        <p class="dice-result">
          <span class="mono">{t('ui.dice.total')} {check.total}</span>
          <span class="outcome">{t(`outcome.${check.outcome}`)}</span>
        </p>
      )}
    </section>
  );
}
