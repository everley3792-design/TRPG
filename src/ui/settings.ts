/**
 * Player preferences that belong to the device, not to a world: language,
 * text size, motion. Kept in localStorage (per install); every access is
 * guarded because storage can be unavailable, and the defaults always work.
 */
export interface Prefs { locale: 'system' | 'en' | 'zh-Hant'; textScale: number; motion: 'system' | 'reduced' }
export const TEXT_SCALES = [1, 1.15, 1.3] as const;
const KEY = 'arcana.prefs.v1';
const DEFAULTS: Prefs = { locale: 'system', textScale: 1, motion: 'system' };

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      locale: p.locale === 'en' || p.locale === 'zh-Hant' ? p.locale : 'system',
      textScale: TEXT_SCALES.includes(p.textScale as (typeof TEXT_SCALES)[number]) ? p.textScale! : 1,
      motion: p.motion === 'reduced' ? 'reduced' : 'system',
    };
  } catch { return { ...DEFAULTS }; }
}

export function savePrefs(p: Prefs): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch { /* the choice still applies to this run */ }
  applyPrefs(p);
}

/** Text size and motion apply live through CSS variables / attributes. */
export function applyPrefs(p: Prefs): void {
  const root = document.documentElement;
  root.style.setProperty('--text-scale', String(p.textScale));
  if (p.motion === 'reduced') root.dataset['motion'] = 'reduced'; else delete root.dataset['motion'];
}

export function systemLocale(): 'en' | 'zh-Hant' {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) if (/^zh-(TW|HK|MO|Hant)/i.test(l)) return 'zh-Hant';
  return 'en';
}

export const resolveLocale = (p: Prefs) => (p.locale === 'system' ? systemLocale() : p.locale);

/** Whether animations should be skipped (preference or system setting). */
export const reducedMotion = () => document.documentElement.dataset['motion'] === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
