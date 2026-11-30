/**
 * Player preferences that belong to the device, not to a world: language,
 * text size, motion. Kept in localStorage (per install); every access is
 * guarded because storage can be unavailable, and the defaults always work.
 */
/** A chosen interface theme, cached with the colours so it applies before the kernel starts. */
export interface ThemePref { id: string; scheme: 'dark' | 'light'; colors: Record<string, string> }
/** `locale`: 'system' or any language the loaded content provides (mods can add languages). */
export interface Prefs { locale: string; textScale: number; motion: 'system' | 'reduced'; theme: ThemePref | null }
export const TEXT_SCALES = [1, 1.15, 1.3] as const;
const KEY = 'arcana.prefs.v1';
const DEFAULTS: Prefs = { locale: 'system', textScale: 1, motion: 'system', theme: null };
const LOCALE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/;
const HEX = /^#[0-9a-fA-F]{6}$/;
export const THEME_TOKENS = ['ink', 'ink_raised', 'plum', 'slate', 'brass', 'parchment', 'forest', 'arcane', 'crimson'] as const;
const validTheme = (t: unknown): t is ThemePref => {
  const x = t as ThemePref | null;
  return !!x && typeof x.id === 'string' && (x.scheme === 'dark' || x.scheme === 'light') && !!x.colors && THEME_TOKENS.every((k) => HEX.test(x.colors[k] ?? ''));
};

export function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...DEFAULTS };
    const p = JSON.parse(raw) as Partial<Prefs>;
    return {
      locale: typeof p.locale === 'string' && LOCALE.test(p.locale) ? p.locale : 'system',
      textScale: TEXT_SCALES.includes(p.textScale as (typeof TEXT_SCALES)[number]) ? p.textScale! : 1,
      motion: p.motion === 'reduced' ? 'reduced' : 'system',
      theme: validTheme(p.theme) ? p.theme : null,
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
  // Themes recolour the nine palette tokens; every other colour derives from them (theme.css).
  for (const k of THEME_TOKENS) {
    const v = p.theme?.colors[k];
    if (v) root.style.setProperty(`--${k.replace('_', '-')}`, v); else root.style.removeProperty(`--${k.replace('_', '-')}`);
  }
  const scheme = p.theme?.scheme ?? 'dark';
  root.style.colorScheme = scheme;
  root.dataset['scheme'] = scheme;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', scheme);
}

/** The device language, matched to what the content offers (before the kernel starts, the core two are assumed). */
export function systemLocale(available: readonly string[] = ['en', 'zh-Hant']): string {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) {
    if (/^zh-(TW|HK|MO|Hant)/i.test(l) && available.includes('zh-Hant')) return 'zh-Hant';
    const exact = available.find((a) => a.toLowerCase() === l.toLowerCase());
    if (exact) return exact;
    const base = available.find((a) => a.split('-')[0]!.toLowerCase() === l.split('-')[0]!.toLowerCase() && !/^zh/i.test(a));
    if (base) return base;
  }
  return 'en';
}

export const resolveLocale = (p: Prefs) => (p.locale === 'system' ? systemLocale() : p.locale);

/** A language's own name for itself (offline: the platform's Intl data). */
export function languageName(code: string): string {
  try { return new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code; } catch { return code; }
}

let available: string[] = ['en', 'zh-Hant'];
/** Languages the loaded content provides (set once the kernel is ready). */
export const setAvailableLocales = (l: string[]) => { available = [...l]; };
export const availableLocales = () => available;

/** Whether animations should be skipped (preference or system setting). */
export const reducedMotion = () => document.documentElement.dataset['motion'] === 'reduced' || matchMedia('(prefers-reduced-motion: reduce)').matches;
