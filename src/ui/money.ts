import { useEffect, useState } from 'preact/hooks';
import type { CurrencyDef } from '../kernel/content/schema';
import type { Translate } from './i18n';
import type { AppServices } from './kernel-context';

let cache: CurrencyDef[] | null = null;

/** Currencies, loaded once (largest first). */
export function useCurrencies(kernel: AppServices['kernel']): CurrencyDef[] {
  const [c, setC] = useState<CurrencyDef[]>(cache ?? []);
  useEffect(() => { if (!cache) kernel.api.newGameOptions().then((o) => { cache = o.currencies; setC(o.currencies); }).catch(() => undefined); }, []);
  return c;
}

/** 123 copper → "1 g 2 s 3 c" (skipping empty denominations; crystals only above 1000). */
export function formatMoney(t: Translate, currencies: CurrencyDef[], copper: number): string {
  if (!currencies.length) return `${copper}`;
  // One denomination kept in hundredths (pounds and pence): "£1,234.50", "£0.60".
  if (currencies.length === 1) {
    const sign = copper < 0 ? '−' : '';
    const v = Math.abs(copper);
    return `${sign}${t(currencies[0]!.symbol_key)}${Math.floor(v / 100).toLocaleString('en-US')}.${String(v % 100).padStart(2, '0')}`;
  }
  if (copper === 0) return `0 ${t(currencies[currencies.length - 1]!.symbol_key)}`;
  const parts: string[] = [];
  let left = copper;
  for (const c of currencies) {
    const n = Math.floor(left / c.value);
    if (n > 0) { parts.push(`${n} ${t(c.symbol_key)}`); left -= n * c.value; }
  }
  return parts.join(' ');
}
