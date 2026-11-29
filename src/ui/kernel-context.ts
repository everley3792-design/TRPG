import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { KernelClient } from '../kernel/host/client';

export interface Notice { id: number; kind: 'info' | 'warn' | 'error'; text: string }

export interface AppServices {
  kernel: KernelClient;
  locale: string;
  notify(kind: Notice['kind'], text: string): void;
  /** Report a failed kernel call to the player without hiding the underlying error. */
  fail(err: unknown): void;
}

export const Services = createContext<AppServices>(null as never);
export const useServices = () => useContext(Services);
