/**
 * The icon set: original line icons on a 24 px grid, 1.5 px stroke, currentColor.
 * No emoji anywhere in the interface — every pictogram comes from here, and every
 * icon is either decorative (aria-hidden, next to a text label) or carries a label.
 */
import type { JSX } from 'preact';

const P: Record<string, JSX.Element> = {
  world: <><circle cx="12" cy="12" r="8.5" /><path d="M3.5 12h17M12 3.5c2.6 2.6 2.6 14.4 0 17M12 3.5c-2.6 2.6-2.6 14.4 0 17" /></>,
  character: <><circle cx="12" cy="8" r="3.5" /><path d="M5 20c.8-3.8 3.6-6 7-6s6.2 2.2 7 6" /></>,
  journal: <><path d="M6 3.5h11a1.5 1.5 0 0 1 1.5 1.5v15H7a1.5 1.5 0 0 1-1.5-1.5V4" /><path d="M5.5 18.5A1.5 1.5 0 0 1 7 17h11.5M9 7.5h6M9 10.5h4" /></>,
  people: <><circle cx="9" cy="8.5" r="3" /><path d="M3.5 19c.6-3.2 2.8-5 5.5-5s4.9 1.8 5.5 5" /><circle cx="16.5" cy="9" r="2.5" /><path d="M15.5 14.2c2.4.1 4.3 1.8 4.9 4.8" /></>,
  bag: <><path d="M5 8.5h14l-1 11.5H6z" /><path d="M9 8.5V7a3 3 0 0 1 6 0v1.5" /></>,
  more: <><circle cx="5.5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="18.5" cy="12" r="1.2" /></>,
  back: <path d="M14.5 5.5 8 12l6.5 6.5" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  chevron: <path d="M9.5 5.5 16 12l-6.5 6.5" />,
  chevronDown: <path d="M5.5 9.5 12 16l6.5-6.5" />,
  search: <><circle cx="10.5" cy="10.5" r="6" /><path d="M15 15l5 5" /></>,
  filter: <path d="M4 6h16M7 12h10M10 18h4" />,
  sort: <path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3" />,
  coin: <><circle cx="12" cy="12" r="8" /><path d="M12 7.5v9M9.5 9.5c.4-1 1.3-1.5 2.5-1.5 1.6 0 2.5.8 2.5 1.8 0 2.4-5 1.4-5 4 0 1 1 1.7 2.5 1.7 1.2 0 2.1-.5 2.5-1.5" /></>,
  heart: <path d="M12 19.5s-7-4.3-7-9.4A3.9 3.9 0 0 1 12 8a3.9 3.9 0 0 1 7 2.1c0 5.1-7 9.4-7 9.4z" />,
  mana: <path d="M12 3.5c3 4 5.5 7 5.5 10a5.5 5.5 0 0 1-11 0c0-3 2.5-6 5.5-10z" />,
  stress: <path d="M3.5 12h4l2-5 3.5 10 2-5h5.5" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3 2" /></>,
  location: <><path d="M12 20.5s-6-5.8-6-10.5a6 6 0 0 1 12 0c0 4.7-6 10.5-6 10.5z" /><circle cx="12" cy="10" r="2.2" /></>,
  map: <><path d="M3.5 6.5 9 4l6 2.5L20.5 4v13.5L15 20l-6-2.5L3.5 20z" /><path d="M9 4v13.5M15 6.5V20" /></>,
  save: <><path d="M5 4.5h11l3 3V19.5H5z" /><path d="M8 4.5v5h7v-5M8 19.5v-5h8v5" /></>,
  load: <><path d="M4 7.5V18.5h16V9.5h-8l-2-2z" /></>,
  settings: <><circle cx="12" cy="12" r="3" /><path d="M12 3.5v2.5M12 18v2.5M3.5 12H6M18 12h2.5M6 6l1.8 1.8M16.2 16.2 18 18M6 18l1.8-1.8M16.2 7.8 18 6" /></>,
  rules: <><path d="M5 5.5h14M5 12h14M5 18.5h14" /><circle cx="9" cy="5.5" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="8" cy="18.5" r="1.6" /></>,
  code: <path d="M8.5 7 3.5 12l5 5M15.5 7l5 5-5 5" />,
  exit: <><path d="M10 4.5H5v15h5" /><path d="M14 8l4 4-4 4M18 12H9" /></>,
  dice: <><path d="M12 3 20 7.5v9L12 21l-8-4.5v-9z" /><path d="M4 7.5 12 12l8-4.5M12 12v9" /></>,
  academy: <><path d="M3 9.5 12 5l9 4.5-9 4.5z" /><path d="M7 11.5v4.5c1.5 1.2 3.2 1.8 5 1.8s3.5-.6 5-1.8v-4.5M21 9.5v5" /></>,
  spellbook: <><path d="M4 5.5c2.7-1 5.3-1 8 .8 2.7-1.8 5.3-1.8 8-.8v13c-2.7-1-5.3-1-8 .8-2.7-1.8-5.3-1.8-8-.8z" /><path d="M12 6.3v13" /></>,
  craft: <><path d="M14.5 4.5l5 5-9.5 9.5H5v-5z" /><path d="M12.5 6.5l5 5" /></>,
  home: <><path d="M4 11 12 4.5l8 6.5" /><path d="M6 9.5v10h12v-10M10 19.5v-5h4v5" /></>,
  shop: <><path d="M4 9.5 5.5 4.5h13L20 9.5" /><path d="M4 9.5c0 1.4 1.1 2.5 2.7 2.5S9.3 10.9 9.3 9.5c0 1.4 1.2 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1.1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v7.5h13V12" /></>,
  bell: <><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" /><path d="M10 20.5a2 2 0 0 0 4 0" /></>,
  history: <><path d="M4 12a8 8 0 1 0 2.4-5.7" /><path d="M4 4.5v4h4M12 8v4l3 2" /></>,
  check: <path d="M5 12.5 10 17.5 19 7" />,
  warn: <><path d="M12 4 21 19.5H3z" /><path d="M12 10v4.5M12 17v.5" /></>,
  info: <><circle cx="12" cy="12" r="8.5" /><path d="M12 11v5.5M12 8v.5" /></>,
  sword: <><path d="M19.5 4.5 10 14M19.5 4.5V9L11.5 17M19.5 4.5H15L7 12.5" /><path d="M6 13l5 5M4.5 19.5 7 17" /></>,
  sun: <><circle cx="12" cy="12" r="4" /><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6 7 7M17 17l1.4 1.4M5.6 18.4 7 17M17 7l1.4-1.4" /></>,
  moon: <path d="M18.5 15A7.5 7.5 0 0 1 9 5.5a7.5 7.5 0 1 0 9.5 9.5z" />,
  cloud: <path d="M7 18.5a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 18.5z" />,
  rain: <><path d="M7 15a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 15z" /><path d="M8.5 18l-1 2.5M12.5 18l-1 2.5M16.5 18l-1 2.5" /></>,
  snow: <><path d="M7 14.5a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 14.5z" /><path d="M8.5 18.5h.01M12 20h.01M15.5 18.5h.01" stroke-width="2.4" /></>,
  fog: <path d="M4 9h16M6 13h12M4 17h16" />,
  storm: <><path d="M7 14a4 4 0 0 1-.6-8 5.5 5.5 0 0 1 10.6 1.3A3.4 3.4 0 0 1 17 14z" /><path d="M12.5 14 10.5 17.5h3L11.5 21" /></>,
  wind: <path d="M3.5 9h11a2.5 2.5 0 1 0-2.5-2.5M3.5 15h14a2.5 2.5 0 1 1-2.5 2.5M3.5 12h7" />,
  sparkle: <path d="M12 4c.6 3.8 2.2 5.4 6 6-3.8.6-5.4 2.2-6 6-.6-3.8-2.2-5.4-6-6 3.8-.6 5.4-2.2 6-6zM18.5 16.5c.2 1.3.7 1.8 2 2-1.3.2-1.8.7-2 2-.2-1.3-.7-1.8-2-2 1.3-.2 1.8-.7 2-2z" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
  text: <path d="M4 18.5 9 5.5l5 13M5.8 14h6.4M15 18.5l2.8-7.5 2.7 7.5M15.9 16.3h3.8" />,
  hunger: <><path d="M7 3.5v6a2 2 0 0 0 4 0v-6M9 9.5v11M16 20.5v-17c-2 1-3 4-3 7h3" /></>,
  sleep: <path d="M4 14.5h7l-7 6h7M13 4.5h7l-7 6h7" />,
};

export type IconName = keyof typeof P;
export const ICONS = Object.keys(P) as IconName[];

/** Weather ids to icons (unknown or magical weather gets the sparkle). */
export function weatherIcon(id: string, night = false): IconName {
  const k = id.replace(/^weather\./, '');
  if (/storm|thunder/.test(k)) return 'storm';
  if (/snow|sleet|frost/.test(k)) return 'snow';
  if (/rain|drizzle|shower/.test(k)) return 'rain';
  if (/fog|mist|haze/.test(k)) return 'fog';
  if (/wind|gale/.test(k)) return 'wind';
  if (/cloud|overcast|grey/.test(k)) return 'cloud';
  if (/clear|fair|sun/.test(k)) return night ? 'moon' : 'sun';
  return 'sparkle';
}

export function Icon({ name, size = 20, label, class: cls }: { name: IconName; size?: number; label?: string; class?: string }) {
  return (
    <svg class={`icon ${cls ?? ''}`} width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"
      stroke-linecap="round" stroke-linejoin="round" role={label ? 'img' : undefined} aria-label={label} aria-hidden={label ? undefined : 'true'} focusable="false">
      {P[name]}
    </svg>
  );
}
