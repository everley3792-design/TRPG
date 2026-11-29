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

  /**
   * Every string key referenced by a loaded definition (any field named `*_key`,
   * at any depth) that has no text in `locale`. A missing key would show up
   * in the UI as its raw id.
   */
  static unresolvedReferences(registry: ContentRegistry, locale = 'en'): { type: string; id: string; key: string }[] {
    const table = Strings.table(registry, locale);
    const out: { type: string; id: string; key: string }[] = [];
    const walk = (type: string, id: string, v: unknown, field = ''): void => {
      if (Array.isArray(v)) v.forEach((x) => walk(type, id, x, field));
      else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) walk(type, id, x, k);
      else if (typeof v === 'string' && field.endsWith('_key') && !(v in table)) out.push({ type, id, key: v });
    };
    for (const type of registry.types()) for (const def of registry.list(type)) walk(type, (def as { id: string }).id, def);
    return out;
  }

  /** Keys present in the fallback locale but missing from `locale` (content validation). */
  static missingKeys(registry: ContentRegistry, locale: string, fallbackLocale = 'en'): string[] {
    const a = Strings.table(registry, locale);
    const b = Strings.table(registry, fallbackLocale);
    return Object.keys(b).filter((k) => !(k in a)).sort();
  }
}
