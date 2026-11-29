import { render } from 'preact';
import { KernelClient } from './kernel/host/client';
import { capacitorStorage } from './platform/capacitor-storage';
import { App } from './ui/app';
import { makeTranslator } from './ui/i18n';
import './ui/theme.css';

const root = document.getElementById('app')!;

function pickLocale(): string {
  const langs = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const l of langs) if (/^zh-(TW|HK|MO|Hant)/i.test(l)) return 'zh-Hant';
  return 'en';
}

async function boot() {
  render(<div class="boot">ARCANA</div>, root);
  const worker = new Worker(new URL('./kernel/host/worker.ts', import.meta.url), { type: 'module' });
  const kernel = new KernelClient(worker, capacitorStorage, pickLocale());
  try {
    const { locale, strings } = await kernel.ready;
    document.documentElement.lang = locale;
    render(<App kernel={kernel} t={makeTranslator(strings)} locale={locale} />, root);
  } catch (err) {
    render(
      <div class="fatal">
        <h2>The kernel failed to start.</h2>
        <pre>{err instanceof Error ? `${err.name}: ${err.message}` : String(err)}</pre>
      </div>,
      root,
    );
  }
}

void boot();
