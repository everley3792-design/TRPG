/**
 * Player preferences that belong to the device, not to a world: language,
 * text size, motion. Kept in localStorage (per install); every access is
 * guarded because storage can be unavailable, and the defaults always work.
 */
/** A chosen interface theme, cached with the colours so it applies before the kernel starts. */
export interface ThemePref { id: string; scheme: 'dark' | 'light'; colors: Record<string, string> }
/** `locale`: 'system' or any language the loaded content provides (mods can add languages). */
export interface Prefs {
  locale: string; textScale: number; motion: 'system' | 'reduced'; theme: ThemePref | null;
  /** Light vibration on taps, rolls and hits (Android; ignored where unsupported). */
  haptics: boolean;
  /** HUD: everything, or only time, place and what needs attention. */
  hud: 'full' | 'minimal';
  /** Line spacing for reading: normal or relaxed. */
  leading: 'normal' | 'relaxed';
  /** Toasts: every notice, or only important ones (the rest still go to the history). */
  notices: 'all' | 'important';
}
export const TEXT_SCALES = [0.9, 1, 1.15, 1.3] as const;
const KEY = 'arcana.prefs.v1';
const DEFAULTS: Prefs = { locale: 'system', textScale: 1, motion: 'system', theme: null, haptics: true, hud: 'full', leading: 'normal', notices: 'all' };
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
      haptics: p.haptics !== false,
      hud: p.hud === 'minimal' ? 'minimal' : 'full',
      leading: p.leading === 'relaxed' ? 'relaxed' : 'normal',
      notices: p.notices === 'important' ? 'important' : 'all',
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
  root.dataset['leading'] = p.leading;
  hapticsOn = p.haptics;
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

let hapticsOn = true;
const PATTERNS = { tap: 8, confirm: [10, 40, 14], hit: [24, 30, 18], crit: [30, 40, 30, 40, 60], warn: [40, 60, 40] } as const;
/** Optional vibration feedback. Silent when off, under reduced motion, or where the platform has none. */
export function haptic(kind: keyof typeof PATTERNS): void {
  if (!hapticsOn || typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  if (document.documentElement.dataset['motion'] === 'reduced') return;
  try { navigator.vibrate(PATTERNS[kind] as number | number[]); } catch { /* unsupported */ }
}
