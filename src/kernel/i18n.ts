/**
 * Localisation lookup over `strings` definitions from loaded content packs.
 * Missing keys fall back to the fallback locale, then to the key itself (so a
 * missing translation is visible, never a blank button).
 */
import type { ContentRegistry } from './content/registry';

export class Strings {
  private readonly primary: Record<string, string>;
  private readonly fallback: Record<string, string>;

  constructor(registry: ContentRegistry, readonly locale: string, readonly fallbackLocale = 'en') {
    this.primary = Strings.table(registry, locale);
    this.fallback = Strings.table(registry, fallbackLocale);
  }

  /** Merge every string table for a locale; later packs win for the same key. */
  static table(registry: ContentRegistry, locale: string): Record<string, string> {
    const out: Record<string, string> = {};
    for (const def of registry.list('strings')) if (def.locale === locale) Object.assign(out, def.strings);
    return out;
  }

  static locales(registry: ContentRegistry): string[] {
    return [...new Set(registry.list('strings').map((d) => d.locale))].sort();
  }

  has(key: string): boolean { return key in this.primary || key in this.fallback; }

  t(key: string, params?: Record<string, string | number>): string {
    const template = this.primary[key] ?? this.fallback[key] ?? key;
    if (!params) return template;
    return template.replace(/\{(\w+)\}/g, (m, name: string) => (name in params ? String(params[name]) : m));
  }

  /** Keys present in the fallback locale but missing from `locale` (content validation). */
  static missingKeys(registry: ContentRegistry, locale: string, fallbackLocale = 'en'): string[] {
    const a = Strings.table(registry, locale);
    const b = Strings.table(registry, fallbackLocale);
    return Object.keys(b).filter((k) => !(k in a)).sort();
  }
}
