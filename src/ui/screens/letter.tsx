import { useEffect, useState } from 'preact/hooks';
import { Icon } from '../icons';
import { useT } from '../i18n';
import { reducedMotion } from '../settings';

/** The letter of acceptance: sealed, opened, read — then the journey to Aetherion begins. */
export function LetterScreen(props: { name: string; busy: boolean; onContinue: () => void }) {
  const t = useT();
  const [stage, setStage] = useState<'sealed' | 'open'>(reducedMotion() ? 'open' : 'sealed');
  useEffect(() => { if (stage === 'sealed') { const h = setTimeout(() => setStage('open'), 1400); return () => clearTimeout(h); } return undefined; }, []);
  return (
    <main class="screen letter-screen" onClick={() => setStage('open')}>
      <div class={`envelope ${stage}`} aria-hidden={stage === 'open'}>
        <div class="seal"><Icon name="sparkle" size={24} /></div>
      </div>
      {stage === 'open' && (
        <article class="letter" aria-live="polite">
          <p class="eyebrow">{t('ui.letter.from')}</p>
          <h2>{t('ui.letter.title')}</h2>
          <p class="prose">{t('ui.letter.dear', { name: props.name })}</p>
          <p class="prose">{t('ui.letter.body')}</p>
          <p class="prose">{t('ui.letter.ceremony')}</p>
          <p class="signature">{t('ui.letter.sign')}</p>
          <button class="btn primary" disabled={props.busy} onClick={(e) => { e.stopPropagation(); props.onContinue(); }}>{t('ui.letter.go')}</button>
        </article>
      )}
    </main>
  );
}
