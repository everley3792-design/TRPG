import type { Speaker } from '../kernel/modules/story/story.module';
import type { Translate } from './i18n';

/**
 * Story params follow one convention: a param ending in `_key` is a string key
 * to translate and is substituted under the name without the suffix
 * (`{ npc_key: 'npc.x.name' }` fills `{npc}`).
 */
export function storyParams(t: Translate, params: Record<string, string | number>, base: Record<string, string> = {}): Record<string, string | number> {
  const out: Record<string, string | number> = { ...base };
  for (const [k, v] of Object.entries(params)) {
    if (k.endsWith('_key') && typeof v === 'string') out[k.slice(0, -4)] = t(v);
    else out[k] = v;
  }
  return out;
}

export function speakerName(t: Translate, s: Speaker, player: string): string | null {
  if (s.kind === 'player') return player || t('ui.story.you');
  if (s.kind === 'npc') return s.name_key ? t(s.name_key) : t(s.epithet_key);
  return null;
}
