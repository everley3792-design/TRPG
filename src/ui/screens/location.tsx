import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { CalendarDef, RegionDef } from '../../kernel/content/schema';
import type { SessionSnapshot } from '../../kernel/engine';
import { minutesUntil } from '../../kernel/core/calendar';
import type { AvailableActivity, PerformResult } from '../../kernel/modules/activities/activities.module';
import type { CheckOutcome } from '../../kernel/modules/dice/dice.module';
import type { CharacterSheet } from '../../kernel/modules/character/character.module';
import { PROFICIENCY } from '../../kernel/core/d20';
import { DiceCard } from '../components/dice';
import type { ClockNow } from '../../kernel/modules/clock/clock.module';
import type { NeedState } from '../../kernel/modules/needs/needs.module';
import type { NpcPresence } from '../../kernel/modules/npcs/npcs.module';
import type { WeatherHere } from '../../kernel/modules/weather/weather.module';
import type { ChronicleEntry } from '../../kernel/modules/story/story.module';
import { storyParams } from '../story-text';
import type { ShopView } from '../../kernel/modules/shops/shops.module';
import type { ConditionDef } from '../../kernel/content/schema';
import { formatMoney, useCurrencies } from '../money';
import type { HereView, MapView } from '../../kernel/modules/world/world.module';
import { Button, Confirm, EmptyState, Sheet, Tabs } from '../components';
import { Hud } from '../hud';
import { Icon } from '../icons';
import type { Vitals } from '../../kernel/modules/character/vitals';
import { haptic, loadPrefs } from '../settings';
import { formatMinutes } from '../format';
import { useT, type Translate } from '../i18n';
import { useServices } from '../kernel-context';
import { reducedMotion } from '../settings';
import { LifePanel } from './life-panel';

const MODE_ICON: Record<string, 'location' | 'map' | 'clock' | 'sparkle'> = { walk: 'location', metro: 'clock', bus: 'clock', boat: 'sparkle' };

type RouteInfo = { ok: true; minutes: number; hops: { to: string }[] } | { ok: false; reason: string };
interface Pending { to: string; name: string; route: RouteInfo }

/** The player's view of where they are: the place, the way on, and the time it costs. */
export function LocationScreen(props: { initial: SessionSnapshot; onCombat: () => void; onPerson: (npc: string) => void; onDialogue: () => void; onCrafting: () => void; onHome: (residence: string) => void }) {
  const t = useT();
  const { kernel, notify, fail } = useServices();
  const [clock, setClock] = useState<ClockNow>(props.initial.clock);
  const [cal, setCal] = useState<CalendarDef | null>(null);
  const [here, setHere] = useState<HereView | null>(null);
  const [map, setMap] = useState<MapView | null>(null);
  const [needs, setNeeds] = useState<NeedState[]>([]);
  const [activities, setActivities] = useState<AvailableActivity[]>([]);
  const [weather, setWeather] = useState<WeatherHere | null>(null);
  const [people, setPeople] = useState<NpcPresence[]>([]);
  const [shops, setShops] = useState<ShopView[]>([]);
  const [conds, setConds] = useState<{ def: ConditionDef }[]>([]);
  const [money, setMoney] = useState(0);
  const [recent, setRecent] = useState<ChronicleEntry[]>([]);
  const [mapRegion, setMapRegion] = useState<string | null>(null);
  const [otherMap, setOtherMap] = useState<MapView | null>(null);
  const [knownRegions, setKnownRegions] = useState<string[]>([]);
  const currencies = useCurrencies(kernel);
  const [result, setResult] = useState<{ check: CheckOutcome | null; lines: string[] } | null>(null);
  const [skillNames, setSkillNames] = useState<Record<string, string>>({});
  const placeRef = useRef<HTMLElement>(null);
  // Actions sit low on the page and their results appear under the place heading: bring the result into view.
  const showResult = () => requestAnimationFrame(() => placeRef.current?.scrollIntoView({
    behavior: reducedMotion() ? 'auto' : 'smooth', block: 'start',
  }));
  const [regions, setRegions] = useState<RegionDef[]>([]);
  const [narration, setNarration] = useState<string | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'here' | 'map'>('here');
  const [shopOpen, setShopOpen] = useState<string | null>(null);
  const [vitals, setVitals] = useState<{ hp: number; maxHp: number } | null>(null);
  const [mana, setMana] = useState<{ mp: number; maxMp: number } | null>(null);
  const [stress, setStress] = useState<{ stress: number; band: string } | null>(null);
  const hudMode = loadPrefs().hud;

  const refresh = async () => {
    const [c, h, m, n, a, w] = await Promise.all([
      kernel.api.query<ClockNow>('clock.now'),
      kernel.api.query<HereView>('world.here'),
      kernel.api.query<MapView>('world.map'),
      kernel.api.query<NeedState[]>('needs.of'),
      kernel.api.query<AvailableActivity[]>('activities.available'),
      kernel.api.query<WeatherHere | null>('weather.here'),
    ]);
    setClock(c); setHere(h); setMap(m); setNeeds(n); setActivities(a); setWeather(w);
    const [pp, sh, cd, mn, fight, scene, rc] = await Promise.all([
      kernel.api.query<NpcPresence[]>('npcs.at', { location: h.location.id }),
      kernel.api.query<ShopView[]>('shops.here'),
      kernel.api.query<{ def: ConditionDef }[]>('conditions.of', { entity: 'player' }),
      kernel.api.query<number>('inventory.money', { entity: 'player' }),
      kernel.api.query<string | null>('combat.active'),
      kernel.api.query<unknown>('story.active'),
      kernel.api.query<ChronicleEntry[]>('story.recent', { minutes: 90 }),
    ]);
    setPeople(pp); setShops(sh); setConds(cd); setMoney(mn); setRecent(rc);
    const [vt, mg, wb] = await Promise.all([
      kernel.api.query<Vitals | null>('character.vitals'),
      kernel.api.query<{ mp: number; maxMp: number } | null>('magic.state').catch(() => null),
      kernel.api.query<{ stress: number; band: string }>('wellbeing.state').catch(() => null),
    ]);
    setVitals(vt); setMana(mg); setStress(wb);
    // Regions with places the player knows, for the map's region switcher.
    const all = await kernel.api.query<RegionDef[]>('world.regions');
    const maps = await Promise.all(all.map((r) => kernel.api.query<MapView>('world.map', { region: r.id })));
    setKnownRegions(all.filter((_, i) => maps[i]!.nodes.length > 0).map((r) => r.id));
    if (fight) props.onCombat();
    else if (scene) props.onDialogue();
  };

  useEffect(() => {
    Promise.all([kernel.api.query<CalendarDef>('clock.calendar'), kernel.api.query<RegionDef[]>('world.regions')])
      .then(([c, r]) => { setCal(c); setRegions(r); })
      .catch(fail);
    refresh().catch(fail);
    kernel.api.query<CharacterSheet | null>('character.sheet').then((c) => c && setSkillNames(Object.fromEntries(c.skills.map((s) => [s.id, t(s.name_key)])))).catch(() => undefined);
  }, []);

  const act = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try { await fn(); await refresh(); } catch (e) { fail(e); } finally { setBusy(false); }
  };

  const go = (to: string) => act(async () => {
    setPending(null);
    setTab('here');
    setResult(null);
    const out = await kernel.api.dispatch<{ minutes: number; path: string[]; interrupted?: boolean }>('world.travel', { to });
    if (!out.ok) { notify('error', t('ui.error.generic', { message: t(out.error.message) })); return; }
    if (out.result.interrupted) { if (!(await kernel.api.query('story.active'))) notify('warn', t('ui.world.interrupted')); return; } // refresh() opens the fight or the scene
    const name = nameOf(t, map, here, to);
    const via = out.result.path.slice(0, -1).map((id) => nameOf(t, map, here, id));
    const base = t('ui.world.travelled', { place: name, minutes: out.result.minutes });
    setNarration(via.length ? t('ui.world.with_via', { text: base, via: t('ui.world.travel_via', { via: via.join(t('ui.common.list_sep')) }) }) : base);
    haptic('tap');
    showResult();
  });

  const ask = async (to: string) => {
    if (busy || to === here?.location.id) return;
    try {
      const route = await kernel.api.query<RouteInfo>('world.route', { to });
      setPending({ to, name: nameOf(t, map, here, to), route });
    } catch (e) { fail(e); }
  };

  const perform = (activity: string, opts: { minutes?: number; untilFull?: boolean }) => act(async () => {
    const out = await kernel.api.dispatch<PerformResult>('activities.perform', { activity, ...opts });
    if (!out.ok) { notify('warn', t(out.error.message)); return; }
    const r = out.result;
    if (r.combat) return; // refresh() opens the fight
    setNarration(t(r.done_key, { duration: formatMinutes(t, r.minutes), minutes: r.minutes }));
    const lines: string[] = [];
    if (r.mishap_key) lines.push(t(r.mishap_key));
    if (r.outcome_key) lines.push(t(r.outcome_key));
    if (r.practice) {
      const name = skillNames[r.practice.skill] ?? r.practice.skill;
      if (r.practice.gained > 0) lines.push(t('ui.practice.gained', { skill: name, xp: r.practice.gained }));
      if (r.practice.improved) lines.push(t('ui.practice.improved', { skill: name, level: t(`proficiency.${PROFICIENCY[r.practice.level]}`) }));
      if (r.practice.capped) lines.push(t('ui.practice.capped', { skill: name }));
    }
    setResult(r.check || lines.length ? { check: (r.check as CheckOutcome | null) ?? null, lines } : null);
    showResult();
  });

  /** Timed actions from the life panel (classes, shifts, gathering…): result shown like an activity's. */
  const runLife = (type: string, payload: Record<string, unknown>, describe: (r: Record<string, unknown>) => string[]) => act(async () => {
    const out = await kernel.api.dispatch<Record<string, unknown>>(type, payload);
    if (!out.ok) { notify('warn', t(out.error.message)); return; }
    setNarration(null);
    setResult({ check: (out.result?.['check'] as CheckOutcome | undefined) ?? null, lines: describe(out.result ?? {}) });
    showResult();
  });

  const pickRegion = async (id: string) => {
    if (!here || id === here.location.region) { setMapRegion(null); setOtherMap(null); return; }
    setMapRegion(id); setOtherMap(await kernel.api.query<MapView>('world.map', { region: id }));
  };

  const regionName = (id: string) => { const r = regions.find((x) => x.id === id); return r ? t(r.name_key) : id; };
  const minutesPerDay = cal ? cal.minutes_per_hour * cal.hours_per_day : 1440;
  const dayProgress = ((clock.hour * (cal?.minutes_per_hour ?? 60) + clock.minute) / minutesPerDay) * 100;
  const shop = shops.find((x) => x.shop.id === shopOpen) ?? null;

  return (
    <main class="screen world">
      <Hud mode={hudMode} d={{ clock, cal, weather, place: here ? t(here.location.name_key) : null, hp: vitals, mana, stress, money, currencies, needs, conditions: conds }} />
      <div class="daybar" aria-hidden="true"><span style={{ width: `${dayProgress}%` }} /></div>
      {here && (
        <article class="place" ref={placeRef}>
          <p class="eyebrow"><Icon name="location" size={14} /> {t(here.region.name_key)}{here.parent ? ` · ${t(here.parent.name_key)}` : ''}</p>
          <h2>{t(here.location.name_key)}</h2>
          {weather && (weather.environment === 'indoor'
            ? <p class="weather faint">{t('ui.weather.outside', { weather: t(weather.weather.name_key), temp: weather.temperature })}</p>
            : <p class={`weather ${weather.weather.magical ? 'magical' : ''}`}>{t('ui.weather.line', { weather: t(weather.weather.name_key), temp: weather.temperature, band: weather.band ? t(weather.band.name_key) : '' })}</p>)}
          {(narration || result) && (
            <div class="result-card reveal" aria-live="polite">
              {narration && <p class="narration">{narration}</p>}
              {result?.check && <DiceCard check={result.check} skillName={result.check.skill ? skillNames[result.check.skill] : undefined} />}
              {result?.lines.map((l) => <p class="narration result-line">{l}</p>)}
            </div>
          )}
          {tab === 'here' && <p class="prose">{t(here.location.description_key)}</p>}
          {tab === 'here' && weather && weather.environment === 'outdoor' && <p class="prose weather-prose">{t(weather.weather.description_key)}</p>}
          {here.visitCount <= 1 && clock.minuteOfEpoch - here.sinceMinute < 60 && <span class="tag warn">{t('ui.world.first_visit')}</span>}
        </article>
      )}

      <Tabs label={t('ui.world.view')} value={tab} onChange={setTab} tabs={[
        { id: 'here', label: t('ui.world.tab_here'), icon: 'location' },
        { id: 'map', label: t('ui.world.map'), icon: 'map' },
      ]} />

      {tab === 'map' && map && (
        <section class="panel reveal">
          <p class="eyebrow">{t((mapRegion && otherMap ? otherMap : map).region.name_key)}</p>
          {knownRegions.length > 1 && (
            <div class="chips" role="tablist" aria-label={t('ui.world.regions')}>
              {knownRegions.map((r) => {
                const sel = (mapRegion ?? map.region.id) === r;
                return <button key={r} role="tab" aria-selected={sel} class={`chip ${sel ? 'on' : ''}`} onClick={() => void pickRegion(r)}>{regionName(r)}</button>;
              })}
            </div>
          )}
          <div class="map-frame"><RegionMap map={mapRegion && otherMap ? otherMap : map} regions={regions} t={t} onPick={ask} /></div>
          <p class="meta m0">{t('ui.world.map_hint')}</p>
        </section>
      )}

      {tab === 'here' && here && (
        <>
          {recent.length > 0 && (
            <ul class="recent" aria-label={t('ui.world.recent')}>
              {recent.map((e) => <li key={e.id} class="narration">{t(e.text_key, storyParams(t, e.params))}</li>)}
            </ul>
          )}

          <section class="panel">
            <p class="eyebrow">{t('ui.world.exits')}</p>
            <div class="menu">
              {here.exits.map((e) => {
                const other = map && !map.nodes.some((n) => n.id === e.to) ? map.links.find((l) => l.to === e.to)?.region : undefined;
                return (
                  <button key={e.to} class={`btn exit mode-${e.mode}`} disabled={busy || !e.open || (e.fare > 0 && money < e.fare)} onClick={() => go(e.to)}>
                    <span class="between"><Icon name={MODE_ICON[e.mode] ?? 'location'} size={16} />{t(e.name_key)}{other && <span class="faint"> {t('ui.world.leads_to', { region: regionName(other) })}</span>}</span>
                    <span class="hint">
                      {!e.open ? t('ui.world.closed')
                        : e.mode === 'walk' ? t('ui.world.walk', { minutes: e.minutes })
                          : t('ui.world.ride', { mode: t(`ui.world.mode.${e.mode}`), minutes: e.minutes })}
                      {e.open && e.fare > 0 && ` · ${formatMoney(t, currencies, e.fare)}`}
                      {e.minutes > e.baseMinutes && <span class="slowed"> · {t('ui.weather.slowed')}</span>}
                    </span>
                  </button>
                );
              })}
            </div>
          </section>

          <section class="panel">
            <p class="eyebrow">{t('ui.people.heading')}</p>
            {people.length === 0 ? <p class="faint small m0">{t('ui.people.none')}</p> : (
              <ul class="list people">
                {people.map((p) => (
                  <li key={p.id}>
                    <details>
                      <summary>
                        <span class="person">{p.name_key ? t(p.name_key) : t(p.epithet_key)}</span>
                        {p.activity && <span class="doing"> — {t(p.activity.doing_key)}</span>}
                      </summary>
                      <p class="prose muted">{t(p.description_key)}</p>
                      {p.name_key ? <p class="meta m0">{t(p.name_key)} · {t(`social.attitude.${p.attitude ?? 'neutral'}`)}</p>
                        : <p class="meta m0">{t('ui.people.unknown_name')}</p>}
                      <button class="btn compact" onClick={() => props.onPerson(p.id)}>{t(p.name_key ? 'ui.people.approach' : 'ui.people.approach_stranger')}</button>
                    </details>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {shops.length > 0 && (
            <section class="panel">
              <p class="eyebrow">{t('ui.shop.heading')}</p>
              <div class="menu">
                {shops.map((s) => (
                  <button key={s.shop.id} class="btn" onClick={() => setShopOpen(s.shop.id)}>
                    <span class="between"><Icon name="shop" size={18} /> {t(s.shop.name_key)}</span>
                    <span class={`hint ${s.open ? 'open' : ''}`}>{s.open ? t('ui.shop.open_short') : t('ui.shop.closed')}</span>
                  </button>
                ))}
              </div>
            </section>
          )}

          <section class="panel">
            <p class="eyebrow">{t('ui.activity.heading')}</p>
            {activities.length === 0 && <EmptyState icon="clock" title={t('ui.activity.none')} />}
            <ul class="list activities">
              {activities.map((a) => (
                <li key={a.id} class={a.available ? '' : 'unavailable'}>
                  <span class="slot-head"><span>{t(a.name_key)}</span></span>
                  {a.check && <span class="check-line">{t('ui.activity.check', { label: t(a.check.label_key), dc: a.check.dc })}{a.practice ? ` · ${t('ui.activity.practises', { skill: skillNames[a.practice.skill] ?? '' })}` : ''}</span>}
                  {a.available && a.encounter ? (
                    <div class="row"><button class="btn compact primary" disabled={busy} onClick={() => perform(a.id, {})}>{t('ui.activity.begin')}</button></div>
                  ) : a.available ? (
                    <div class="row">
                      {a.durations.map((m) => <button key={m} class="btn compact" disabled={busy} onClick={() => perform(a.id, { minutes: m })}>{formatMinutes(t, m)}</button>)}
                      {a.anyDuration && cal && (
                        <button class="btn compact" disabled={busy} onClick={() => perform(a.id, { minutes: minutesUntil(cal, clock.minuteOfEpoch, 6) })}>{t('ui.harness.until_morning')}</button>
                      )}
                      {a.untilFull && <button class="btn compact primary" disabled={busy} onClick={() => perform(a.id, { untilFull: true })}>{t(a.untilFull.label_key)}</button>}
                    </div>
                  ) : (
                    <span class="faint small">{a.reason ? t(a.reason.key, a.reason.params) : ''}</span>
                  )}
                </li>
              ))}
            </ul>
          </section>

          <LifePanel stamp={clock.minuteOfEpoch} busy={busy} location={here.location.id} tags={here.location.tags} run={runLife} onCrafting={props.onCrafting} onHome={props.onHome} />
        </>
      )}

      {shop && (
        <Sheet title={t(shop.shop.name_key)} onClose={() => setShopOpen(null)}>
          <div class="between">
            <span class={`tag ${shop.open ? 'warn' : ''}`}>{shop.open ? t('ui.shop.open', { keeper: shop.keeper_epithet_key ? t(shop.keeper_epithet_key) : '' }) : t('ui.shop.closed')}</span>
            <span class="wallet"><Icon name="coin" size={16} /> {formatMoney(t, currencies, money)}</span>
          </div>
          {!shop.open ? <EmptyState icon="clock" title={t('ui.shop.closed')} hint={t('ui.shop.closed_hint')} /> : (
            <>
              <ul class="list stock">
                {shop.stock.map((x) => (
                  <li key={x.item.id}>
                    <span>{t(x.item.name_key)} <span class="meta">{t('ui.shop.stock', { n: x.quantity })}</span></span>
                    <Button compact disabled={busy || x.quantity < 1 || money < x.price} onClick={() => act(async () => {
                      const out = await kernel.api.dispatch<{ cost: number }>('shops.buy', { shop: shop.shop.id, item: x.item.id, quantity: 1 });
                      if (!out.ok) notify('warn', t(out.error.message)); else { haptic('confirm'); notify('info', t('ui.shop.bought', { item: t(x.item.name_key), money: formatMoney(t, currencies, out.result.cost) })); }
                    })}>{t('ui.shop.buy')} · {formatMoney(t, currencies, x.price)}</Button>
                  </li>
                ))}
              </ul>
              {shop.buys.length > 0 && (
                <>
                  <p class="eyebrow">{t('ui.shop.sell')} <span class="faint">· {t('ui.shop.funds', { money: formatMoney(t, currencies, shop.funds) })}</span></p>
                  <ul class="list stock">
                    {shop.buys.map((x) => (
                      <li key={x.item.id}>
                        <span>{t(x.item.name_key)} <span class="meta">×{x.quantity}</span></span>
                        <Button compact disabled={busy || shop.funds < x.price} onClick={() => act(async () => {
                          const out = await kernel.api.dispatch<{ paid: number }>('shops.sell', { shop: shop.shop.id, item: x.item.id, quantity: 1 });
                          if (!out.ok) notify('warn', t(out.error.message)); else { haptic('confirm'); notify('info', t('ui.shop.sold', { item: t(x.item.name_key), money: formatMoney(t, currencies, out.result.paid) })); }
                        })}>{t('ui.shop.sell')} · {formatMoney(t, currencies, x.price)}</Button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </Sheet>
      )}

      {pending && (
        pending.route.ok ? (
          <Confirm
            text={<>
              <strong>{pending.name}</strong><br />
              <span class="muted">{t('ui.world.trip', { minutes: pending.route.minutes })}{pending.route.hops.length > 1 ? ` · ${t('ui.world.travel_via', { via: pending.route.hops.slice(0, -1).map((h) => nameOf(t, map, here, h.to)).join(t('ui.common.list_sep')) })}` : ''}</span>
            </>}
            onNo={() => setPending(null)} onYes={() => go(pending.to)} />
        ) : (
          <Confirm text={<><strong>{pending.name}</strong><br /><span class="muted">{pending.route.reason}</span></>} onNo={() => setPending(null)} onYes={() => setPending(null)} />
        )
      )}
    </main>
  );
}

function nameOf(t: Translate, map: MapView | null, here: HereView | null, id: string): string {
  const node = map?.nodes.find((n) => n.id === id);
  if (node) return t(node.name_key);
  const exit = here?.exits.find((e) => e.to === id);
  return exit ? t(exit.name_key) : id;
}

/** Region map: known places as nodes, travel edges as lines, links out of the region as dashed stubs. */
function RegionMap({ map, regions, t, onPick }: { map: MapView; regions: RegionDef[]; t: Translate; onPick: (id: string) => void }) {
  const pos = useMemo(() => new Map(map.nodes.map((n) => [n.id, n.map])), [map]);
  const seen = new Set<string>();
  const stubs = map.links.filter((l) => !seen.has(l.region) && !!seen.add(l.region)).map((l) => {
    const from = pos.get(l.from)!;
    const target = regions.find((r) => r.id === l.region);
    let dx = (target?.map.x ?? map.region.map.x) - map.region.map.x;
    let dy = (target?.map.y ?? map.region.map.y) - map.region.map.y;
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    return { ...l, x1: from.x, y1: from.y, x2: from.x + dx * 9, y2: from.y + dy * 9, label: target ? t(target.name_key) : l.region };
  });
  // Fit the view to what is drawn, so sparse regions don't waste screen height.
  const xs = [...map.nodes.map((n) => n.map.x), ...stubs.map((s) => s.x2)];
  const ys = [...map.nodes.map((n) => n.map.y), ...stubs.map((s) => s.y2)];
  const minX = Math.min(...xs) - 8, maxX = Math.max(...xs) + 8, minY = Math.min(...ys) - 9, maxY = Math.max(...ys) + 7;
  const anchor = (x: number) => (x - minX < 14 ? 'start' : maxX - x < 14 ? 'end' : 'middle');
  const labelX = (x: number) => (anchor(x) === 'start' ? x - 2 : anchor(x) === 'end' ? x + 2 : x);
  return (
    <svg class="region-map" viewBox={`${minX} ${minY} ${maxX - minX} ${maxY - minY}`} role="group" aria-label={t(map.region.name_key)}>
      {map.edges.map((e) => {
        const a = pos.get(e.a)!, b = pos.get(e.b)!;
        return <line key={`${e.a}|${e.b}`} class="edge" x1={a.x} y1={a.y} x2={b.x} y2={b.y} />;
      })}
      {stubs.map((s) => (
        <g key={`${s.from}>${s.to}`} class="stub">
          <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} />
          <text x={labelX(s.x2)} y={s.y2 + (s.y2 > s.y1 ? 4 : -2)} text-anchor={anchor(s.x2)}>{s.label}</text>
        </g>
      ))}
      {map.nodes.map((n) => (
        <g key={n.id} class={`node ${n.current ? 'current' : ''} ${n.visited ? 'visited' : ''} kind-${n.kind}`}
          role="button" tabIndex={n.current ? -1 : 0} aria-label={t(n.name_key)} aria-current={n.current ? 'location' : undefined}
          onClick={() => onPick(n.id)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onPick(n.id); } }}>
          <circle class="hit" cx={n.map.x} cy={n.map.y} r={6} />
          <circle class="dot" cx={n.map.x} cy={n.map.y} r={n.current ? 2.6 : 1.8} />
          <text x={labelX(n.map.x)} y={n.map.y - 4} text-anchor={anchor(n.map.x)}>{t(n.name_key)}</text>
        </g>
      ))}
    </svg>
  );
}
