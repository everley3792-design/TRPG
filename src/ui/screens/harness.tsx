import { useEffect, useState } from 'preact/hooks';
import type { CalendarDef } from '../../kernel/content/schema';
import type { DomainEvent } from '../../kernel/core/events';
import type { SessionSnapshot } from '../../kernel/engine';
import type { ClockNow } from '../../kernel/modules/clock/clock.module';
import { minutesUntil } from '../../kernel/modules/clock/calendar';
import { TopBar } from '../components';
import { formatDate, formatDuration, formatTime } from '../format';
import { useT } from '../i18n';
import { useServices } from '../kernel-context';

const MANUAL_SLOTS = ['manual_1', 'manual_2', 'manual_3'];

/**
 * Phase 0 harness: drives the real kernel (commands, time, saves). It is a
 * developer-facing screen and is labelled as such; it will be replaced by the
 * location view in Phase 1.
 */
export function HarnessScreen(props: { initial: SessionSnapshot; onExit: () => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [clock, setClock] = useState<ClockNow>(props.initial.clock);
  const [cal, setCal] = useState<CalendarDef | null>(null);
  const [events, setEvents] = useState<DomainEvent[]>([]);
  const [busy, setBusy] = useState(false);
  const [playtime, setPlaytime] = useState(props.initial.playtimeSeconds);
  const [slot, setSlot] = useState(props.initial.slot ?? MANUAL_SLOTS[0]!);

  useEffect(() => {
    kernel.api.query<CalendarDef>('clock.calendar').then(setCal, fail);
    const off = kernel.onEvents((evs) => setEvents((prev) => [...evs.slice().reverse(), ...prev].slice(0, 40)));
    const tick = setInterval(() => kernel.api.snapshot().then((s) => s && setPlaytime(s.playtimeSeconds), () => undefined), 15000);
    return () => { off(); clearInterval(tick); };
  }, []);

  const advance = async (minutes: number) => {
    if (busy) return;
    setBusy(true);
    try {
      const out = await kernel.api.dispatch('clock.advance', { minutes, reason: 'wait' });
      if (!out.ok) notify('error', t('ui.error.generic', { message: out.error.message }));
      setClock(await kernel.api.query<ClockNow>('clock.now'));
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const save = async (target: string, kind: 'manual' | 'quick') => {
    setBusy(true);
    try {
      await kernel.api.save(target, kind, '');
      notify('info', t('ui.notice.saved', { slot: target }));
    } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const minutesPerDay = cal ? cal.minutes_per_hour * cal.hours_per_day : 1440;
  const dayProgress = ((clock.hour * (cal?.minutes_per_hour ?? 60) + clock.minute) / minutesPerDay) * 100;

  return (
    <main class="screen">
      <TopBar eyebrow={t('ui.harness.heading')} onBack={props.onExit} />
      <section class="clock" aria-live="polite">
        <div class="time">{formatTime(clock)}</div>
        <div class="date">{cal ? formatDate(t, cal, clock) : '—'}</div>
        <div class="daybar" aria-hidden="true"><span style={{ width: `${dayProgress}%` }} /></div>
      </section>
      <p class="explainer">{t('ui.harness.explainer')}</p>

      <section class="panel">
        <p class="eyebrow">{t('ui.harness.wait')}</p>
        <div class="grid-actions">
          <button class="btn compact" disabled={busy} onClick={() => advance(10)}>{t('ui.harness.minutes', { n: 10 })}</button>
          <button class="btn compact" disabled={busy} onClick={() => advance(60)}>{t('ui.harness.hours', { n: 1 })}</button>
          <button class="btn compact" disabled={busy} onClick={() => advance(8 * 60)}>{t('ui.harness.hours', { n: 8 })}</button>
          <button class="btn compact" disabled={busy || !cal} onClick={() => cal && advance(minutesUntil(cal, clock.minuteOfEpoch, 6))}>{t('ui.harness.until_morning')}</button>
        </div>
      </section>

      <section class="panel">
        <div class="row">
          <button class="btn compact" disabled={busy} onClick={() => save('quick', 'quick')}>{t('ui.harness.quick_save')}</button>
        </div>
        <div class="row">
          <select class="btn compact" value={slot} onChange={(e) => setSlot((e.target as HTMLSelectElement).value)} aria-label={t('ui.harness.save_slot')}>
            {MANUAL_SLOTS.map((s) => <option value={s}>{s}</option>)}
          </select>
          <button class="btn compact primary" disabled={busy} onClick={() => save(slot, 'manual')}>{t('ui.harness.save_slot')}</button>
        </div>
        <dl class="kv">
          <dt>{t('ui.harness.playtime')}</dt><dd>{formatDuration(playtime)}</dd>
          <dt>{t('ui.harness.seed')}</dt><dd class="mono">{props.initial.seed}</dd>
        </dl>
      </section>

      <section class="panel">
        <p class="eyebrow">{t('ui.harness.events')}</p>
        {events.length === 0 ? <p class="faint" style={{ margin: 0 }}>{t('ui.harness.no_events')}</p> : (
          <ul class="list">
            {events.map((e) => (
              <li key={e.id}>
                <span class="event-type">{e.type}</span>
                <span class="mono faint">{e.id} · {e.actionId} · minute {e.worldMinute}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </main>
  );
}
