import { useEffect, useRef, useState } from 'preact/hooks';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import type { ConversationView } from '../../kernel/modules/story/story.module';
import { DiceCard } from '../components/dice';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';
import { loadPrefs, reducedMotion, savePrefs, TEXT_SCALES } from '../settings';
import { IconButton, Sheet } from '../components';
import { speakerName } from '../story-text';

const ATTR: Record<string, string> = { str: 'attr.str.short', dex: 'attr.dex.short', con: 'attr.con.short', int: 'attr.int.short', wis: 'attr.wis.short', cha: 'attr.cha.short' };
const sign = (n: number) => (n >= 0 ? `+${n}` : `${n}`);
/** Past lines shown above the current one; the rest are a tap away in the history. */
const INLINE_PAST = 4;

/** A conversation or scene: what has been said, what is being said, and what you can answer. */
export function DialogueScreen(props: { onDone: (next: 'world' | 'combat') => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [v, setV] = useState<ConversationView | null>(null);
  const [skills, setSkills] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(false);
  const [scale, setScale] = useState(loadPrefs().textScale);
  const bottom = useRef<HTMLDivElement>(null);

  const load = async () => {
    const c = await kernel.api.query<ConversationView | null>('story.active');
    if (!c) { props.onDone((await kernel.api.query<string | null>('combat.active')) ? 'combat' : 'world'); return; }
    setV(c);
    requestAnimationFrame(() => bottom.current?.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'end' }));
  };
  useEffect(() => {
    load().catch(fail);
    kernel.api.query<{ skills: { id: string; name_key: string }[] } | null>('character.sheet').then((s) => s && setSkills(Object.fromEntries(s.skills.map((x) => [x.id, x.name_key])))).catch(() => undefined);
  }, []);

  const act = async (type: string, payload: Record<string, unknown> = {}) => {
    if (busy) return;
    setBusy(true);
    try {
      const out = await kernel.api.dispatch(type, payload);
      if (!out.ok) notify('warn', t(out.error.message));
      await load();
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  if (!v) return <main class="screen dialogue"><p class="faint">{t('ui.common.loading')}</p></main>;
  const name = (s: ConversationView['node']['speaker']) => speakerName(t, s, v.params['player'] ?? '');
  const speaker = name(v.node.speaker);
  const cycleSize = () => {
    const next = TEXT_SCALES[(TEXT_SCALES.indexOf(scale as (typeof TEXT_SCALES)[number]) + 1) % TEXT_SCALES.length]!;
    setScale(next); savePrefs({ ...loadPrefs(), textScale: next });
  };
  const hidden = Math.max(0, v.transcript.length - INLINE_PAST);
  return (
    <main class="screen dialogue">
      <header class="scene-bar">
        <p class="eyebrow m0">{v.npc && v.npc.kind === 'npc' ? (v.npc.name_key ? t(v.npc.name_key) : t(v.npc.epithet_key)) : t('ui.story.scene')}</p>
        <div class="row">
          <IconButton icon="text" label={t('ui.story.text_size')} onClick={cycleSize} />
          <IconButton icon="history" label={t('ui.story.history')} onClick={() => setHistory(true)} disabled={v.transcript.length === 0} />
        </div>
      </header>
      {hidden > 0 && <button class="link-btn earlier" onClick={() => setHistory(true)}>{t('ui.story.earlier', { n: hidden })}</button>}
      <ol class="transcript" aria-label={t('ui.story.transcript')}>
        {v.transcript.slice(hidden).map((l, i) => (
          <li key={i} class={`line ${l.speaker.kind} past ${l.choice ? 'said' : ''}`}>
            {name(l.speaker) && <span class="who">{name(l.speaker)}</span>}
            <span class="what">{t(l.text_key, v.params)}</span>
          </li>
        ))}
        <li class={`line ${v.node.speaker.kind} now`} aria-live="polite">
          {speaker && <span class="who">{speaker}</span>}
          <span class="what">{t(v.node.text_key, v.params)}</span>
        </li>
      </ol>
      {v.lastCheck && <DiceCard check={v.lastCheck as unknown as CheckOutcome} skillName={(v.lastCheck as unknown as CheckOutcome).skill ? t(skills[(v.lastCheck as unknown as CheckOutcome).skill!] ?? '') : undefined} />}
      <div class="menu answers" ref={bottom}>
        {v.choices.map((c) => (
          <button key={c.id} class={`btn ${c.available ? '' : 'locked'}`} disabled={busy || !c.available} onClick={() => act('story.choose', { choice: c.id })}>
            <span>{t(c.text_key, v.params)}</span>
            {c.check && <span class="hint">{t(ATTR[c.check.attribute] ?? c.check.attribute)}{c.check.skill && skills[c.check.skill] ? ` · ${t(skills[c.check.skill]!)}` : ''} {sign(c.check.bonus)} · {t('ui.story.dc', { dc: c.check.dc })}</span>}
            {!c.available && <span class="hint">{t('ui.story.locked')}</span>}
          </button>
        ))}
        {v.canContinue && <button class="btn primary" disabled={busy} onClick={() => act('story.continue')}>{t('ui.story.continue')}</button>}
        {v.ended && <button class="btn primary" disabled={busy} onClick={() => act('story.leave')}>{t('ui.story.end')}</button>}
        {!v.ended && v.canLeave && <button class="btn compact ghost" disabled={busy} onClick={() => act('story.leave')}>{t('ui.story.walk_away')}</button>}
      </div>
      {history && (
        <Sheet title={t('ui.story.history')} onClose={() => setHistory(false)}>
          <ol class="transcript history">
            {v.transcript.map((l, i) => (
              <li key={i} class={`line ${l.speaker.kind} ${l.choice ? 'said' : ''}`}>
                {name(l.speaker) && <span class="who">{name(l.speaker)}</span>}
                <span class="what">{t(l.text_key, v.params)}</span>
              </li>
            ))}
          </ol>
        </Sheet>
      )}
    </main>
  );
}
