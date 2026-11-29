import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

export type Translate = (key: string, params?: Record<string, string | number>) => string;

export function makeTranslator(table: Record<string, string>): Translate {
  return (key, params) => {
    const template = table[key] ?? key;
    return params ? template.replace(/\{(\w+)\}/g, (m, n: string) => (n in params ? String(params[n]) : m)) : template;
  };
}

export const I18n = createContext<Translate>((k) => k);
export const useT = () => useContext(I18n);
