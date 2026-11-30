import type { CalendarDef } from '../kernel/content/schema';
import type { ClockNow } from '../kernel/modules/clock/clock.module';
import type { NeedState } from '../kernel/modules/needs/needs.module';
import type { WeatherHere } from '../kernel/modules/weather/weather.module';
import type { ConditionDef } from '../kernel/content/schema';
import { Chip, Meter } from './components';
import { formatDate, formatTime } from './format';
import { useT } from './i18n';
import { Icon, weatherIcon, type IconName } from './icons';
import { formatMoney } from './money';
import type { CurrencyDef } from '../kernel/content/schema';

export interface HudData {
  clock: ClockNow; cal: CalendarDef | null; weather: WeatherHere | null; place: string | null;
  hp: { hp: number; maxHp: number } | null; mana: { mp: number; maxMp: number } | null;
  stress: { stress: number; band: string } | null; money: number; currencies: CurrencyDef[];
  needs: NeedState[]; conditions: { def: ConditionDef }[];
}

const NEED_ICON: Record<string, IconName> = { 'need.hunger': 'hunger', 'need.hydration': 'mana', 'need.energy': 'stress', 'need.sleep': 'sleep', 'need.hygiene': 'sparkle', 'need.social': 'people' };

/**
 * The world HUD: the time and the sky, the place, then the four numbers the player keeps
 * an eye on (health, mana, stress, money), then only what needs attention — needs that
 * are low and active conditions, as chips. Everything is text plus a bar; colour never
 * carries a value alone. In minimal mode only the first line and the alerts remain.
 */
export function Hud({ d, mode }: { d: HudData; mode: 'full' | 'minimal' }) {
  const t = useT();
  const night = d.clock.hour < 6 || d.clock.hour >= 19;
  const alerts = d.needs.filter((n) => n.enabled && n.state !== 'ok');
  const hpLow = d.hp && d.hp.hp <= d.hp.maxHp * 0.35;
  const stressTone = d.stress && d.stress.stress >= 90 ? 'bad' : d.stress && d.stress.stress >= 70 ? 'warn' : undefined;
  return (
    <header class={`hud ${mode}`} aria-label={t('ui.hud.label')}>
      <div class="hud-top">
        <div class="hud-time" aria-live="polite">
          <span class="hud-clock">{formatTime(d.clock)}</span>
          <span class="hud-date">{d.cal ? formatDate(t, d.cal, d.clock) : ''}</span>
        </div>
        <div class="hud-side">
          {d.weather && (
            <span class={`hud-weather ${d.weather.weather.magical ? 'magical' : ''}`} title={t(d.weather.weather.name_key)}>
              <Icon name={weatherIcon(d.weather.weather.id, night)} size={18} label={t(d.weather.weather.name_key)} />
              <span>{d.weather.temperature}°</span>
            </span>
          )}
          {mode === 'full' && <span class="hud-money" title={t('ui.inventory.money')}><Icon name="coin" size={14} label={t('ui.inventory.money')} /><span>{formatMoney(t, d.currencies, d.money)}</span></span>}
        </div>
      </div>
      {mode === 'full' && (
        <div class="hud-stats">
          {d.hp && <Meter compact tone={hpLow ? 'bad' : 'hp'} icon="heart" label={t('ui.sheet.hp')} value={d.hp.hp} max={d.hp.maxHp} />}
          {d.mana && d.mana.maxMp > 0 && <Meter compact tone="mana" icon="mana" label={t('ui.hud.mana')} value={d.mana.mp} max={d.mana.maxMp} />}
          {d.stress && <Meter compact tone={stressTone ?? 'stress'} icon="stress" label={t('ui.sheet.stress')} value={d.stress.stress} max={100} text={t(`wellbeing.band.${d.stress.band}`)} />}
        </div>
      )}
      {(alerts.length > 0 || d.conditions.length > 0 || (mode === 'minimal' && (hpLow || stressTone))) && (
        <div class="hud-alerts">
          {mode === 'minimal' && hpLow && d.hp && <Chip tone="bad" icon="heart">{t('ui.sheet.hp')} {d.hp.hp}/{d.hp.maxHp}</Chip>}
          {mode === 'minimal' && stressTone && d.stress && <Chip tone={stressTone} icon="stress">{t(`wellbeing.band.${d.stress.band}`)}</Chip>}
          {alerts.map((n) => <Chip key={n.id} tone={n.state === 'critical' ? 'bad' : 'warn'} {...(NEED_ICON[n.id] ? { icon: NEED_ICON[n.id] } : {})}>{t(n.name_key)} · {t(`ui.needs.${n.state}`)}</Chip>)}
          {d.conditions.map((c) => <Chip key={c.def.id} tone="info">{t(c.def.name_key)}</Chip>)}
        </div>
      )}
    </header>
  );
}
