import { useEffect, useState } from 'preact/hooks';
import type { DomainEvent } from '../kernel/core/events';
import { useT } from './i18n';
import { useServices } from './kernel-context';

interface Card { id: number; kind: 'chapter' | 'done' | 'level' | 'heart' | 'season'; eyebrow: string; title: string }

/**
 * Title cards over the game for the moments that deserve one: a chapter of the
 * main story begins or ends, a level is gained, a romance deepens, a season
 * turns. Text-first: no portraits; tap to dismiss; still shown (without motion)
 * when motion is reduced.
 */
export function Cinematics() {
  const t = useT();
  const { kernel } = useServices();
  const [cards, setCards] = useState<Card[]>([]);
  useEffect(() => {
    let seq = 0;
    const push = (c: Omit<Card, 'id'>) => {
      const id = ++seq;
      setCards((cs) => [...cs, { ...c, id }]);
      setTimeout(() => setCards((cs) => cs.filter((x) => x.id !== id)), 2800);
    };
    return kernel.onEvents((events: DomainEvent[]) => {
      for (const e of events) {
        const p = (e.payload ?? {}) as Record<string, unknown>;
        if (e.type === 'quests.started' || e.type === 'quests.completed') {
          void kernel.api.query<{ name_key: string; category: string } | null>('story.quest', { id: String(p['quest']) }).then((q) => {
            if (q?.category === 'main') push({ kind: e.type === 'quests.started' ? 'chapter' : 'done', eyebrow: t(e.type === 'quests.started' ? 'ui.cine.chapter' : 'ui.cine.chapter_done'), title: t(q.name_key) });
          }).catch(() => undefined);
        } else if (e.type === 'character.level_up' && p['entity'] === 'player') push({ kind: 'level', eyebrow: t('ui.cine.level'), title: t('ui.cine.level_n', { n: Number(p['to']) }) });
        else if (e.type === 'romance.changed' && ['courting', 'dating', 'partners'].includes(String(p['to']))) push({ kind: 'heart', eyebrow: t('ui.cine.romance'), title: t(`ui.cine.romance.${String(p['to'])}`) });
        else if (e.type === 'time.season_started') push({ kind: 'season', eyebrow: t('ui.cine.season'), title: t(`calendar.season.${String(p['seasonId'] ?? '').replace(/^season\./, '')}`) });
      }
    });
  }, []);
  if (!cards.length) return null;
  const c = cards[0]!;
  return (
    <div class={`cine-card ${c.kind}`} role="status" onClick={() => setCards((cs) => cs.slice(1))}>
      <span class="cine-eyebrow">{c.eyebrow}</span>
      <span class="cine-title">{c.title}</span>
      <span class="cine-rule" aria-hidden="true" />
    </div>
  );
}
