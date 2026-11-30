import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { ClockNow } from '../../src/kernel/modules/clock/clock.module';
import type { NeedState } from '../../src/kernel/modules/needs/needs.module';
import type { WeatherView } from '../../src/kernel/modules/weather/weather.module';
import type { GameModule } from '../../src/kernel/runtime';
import type { GameSession } from '../../src/kernel/session';
import { newSession, ok } from '../helpers';

const AETH = 'region.uni_district'; // where a new world begins
const L = (id: string) => `location.${id}`;
const sky = (s: GameSession, region = AETH) => s.query<WeatherView>('weather.region', { region });

/** Lets tests force weather (as a future event or spell would) — optionally the moment the traveller leaves. */
function weatherControl(opts: { stormOnFirstStep?: boolean } = {}): GameModule {
  return {
    id: 'sky', dependsOn: ['weather'], ownsTables: [],
    install(api) {
      api.command({ type: 'sky.set', owner: 'sky', schema: z.strictObject({ region: z.string(), weather: z.string() }), execute: (ctx, p) => ctx.dispatch('weather.set', p) });
      if (opts.stormOnFirstStep) {
        let fired = false;
        api.on('world.entity_moved', (ctx, ev) => { if (!fired && (ev.payload as { entity: string }).entity === 'player') { fired = true; ctx.dispatch('weather.set', { region: AETH, weather: 'weather.storm' }); } });
      }
    },
  };
}

/** A region with no climate (e.g. underground) has no weather at all. */
const cellarPack: RawPack = {
  origin: 'test:cellar', manifest: { mod_id: 'cellar', name: 'C', version: '1.0.0', author: 't', game_version: '*', dependencies: [{ mod_id: 'core', version: '*' }] },
  files: [
    { path: 'r.json', data: { type: 'region', definitions: [{ id: 'region.cellar', name_key: 'a.b', description_key: 'a.b', map: { x: 1, y: 1 } }] } },
    { path: 'l.json', data: { type: 'location', definitions: [{ id: L('cellar.vault'), region: 'region.cellar', name_key: 'a.b', description_key: 'a.b', kind: 'room', environment: 'indoor', map: { x: 1, y: 1 }, connections: [{ to: L('campus.library'), minutes: 3 }] }] } },
  ],
};

/** Advance a world through `days`, sampling weather and temperature every hour. */
function sampleYear(session: GameSession, days: number) {
  const samples: { season: string; hour: number; weather: string; temp: number }[] = [];
  let changes = 0, boundaries = 0;
  session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'weather.changed' && (e.payload as { region: string }).region === AETH) changes++; });
  for (let i = 0; i < days * 24; i++) {
    ok(session.dispatch('clock.advance', { minutes: 60, reason: 'sample' }));
    const c = session.query<ClockNow>('clock.now');
    if (c.hour % 6 === 0) boundaries++;
    const w = sky(session);
    samples.push({ season: c.seasonId, hour: c.hour, weather: w.weather.id, temp: w.temperature });
  }
  return { samples, changes, boundaries };
}

describe('weather: simulation', () => {
  it('is deterministic per world seed', async () => {
    const run = async (seed: string) => {
      const { session } = await newSession({ calm: false, seed });
      return sampleYear(session, 6).samples.map((s) => `${s.weather}@${s.temp}`).join(',');
    };
    expect(await run('a')).toBe(await run('a'));
    expect(await run('a')).not.toBe(await run('b'));
  });

  it('follows the climate across a full year: seasons, day and night, persistence', { timeout: 120_000 }, async () => {
    const { session } = await newSession({ calm: false, seed: 'climate-year' });
    const { samples, changes, boundaries } = sampleYear(session, 120);
    const by = (season: string) => samples.filter((s) => s.season === season);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const share = (season: string, weather: string) => by(season).filter((s) => s.weather === weather).length / by(season).length;

    expect(mean(by('season.summer').map((s) => s.temp)) - mean(by('season.winter').map((s) => s.temp))).toBeGreaterThan(12);
    expect(mean(samples.filter((s) => s.hour === 15).map((s) => s.temp))).toBeGreaterThan(mean(samples.filter((s) => s.hour === 3).map((s) => s.temp)) + 4);
    for (const season of ['season.autumn', 'season.spring', 'season.summer']) expect(share(season, 'weather.snow')).toBe(0);
    expect(share('season.winter', 'weather.sea_fog')).toBeGreaterThan(share('season.summer', 'weather.sea_fog')); // foggy winters
    expect(share('season.winter', 'weather.storm')).toBeGreaterThan(share('season.summer', 'weather.storm')); // winter gales off the North Sea
    // No rain in a hard frost, no snow in warm air (rain's modifier is −2, snow's −1).
    expect(samples.filter((s) => s.weather === 'weather.rain' && s.temp < -6)).toEqual([]);
    expect(samples.filter((s) => s.weather === 'weather.snow' && s.temp > 8)).toEqual([]);
    const rate = changes / boundaries;
    expect(rate).toBeGreaterThan(0.1);
    expect(rate).toBeLessThan(0.45); // persistence 0.6 keeps weather from flickering
    expect(session.runtime.verify()).toEqual([]);
  });
});

describe('weather: effects', () => {
  it('exposes people outdoors to weather and temperature, under cover to temperature only, indoors to nothing', async () => {
    const { session } = await newSession({ calm: false, extraModules: [weatherControl()] });
    ok(session.dispatch('sky.set', { region: AETH, weather: 'weather.storm' }));
    const energyRate = () => session.query<NeedState[]>('needs.of').find((n) => n.id === 'need.energy')!.ratePerHour;
    const exposure = () => session.query<Record<string, number>>('weather.exposure', { entity: 'player' });
    expect(exposure()['need.energy'] ?? 0).toBeCloseTo(sky(session).band!.exposure_rates['need.energy'] ?? 0, 6); // the station is covered
    ok(session.dispatch('world.travel', { to: L('uni.mistlamp_street') })); // outdoors
    expect(exposure()['need.energy']).toBeCloseTo(-6 + (sky(session).band!.exposure_rates['need.energy'] ?? 0), 6);
    ok(session.dispatch('world.travel', { to: L('uni.moonlight_mart') })); // indoors
    expect(exposure()).toEqual({});
    expect(energyRate()).toBe(-2);
    ok(session.dispatch('world.travel', { to: L('uni.mistlamp_street') }));
    ok(session.dispatch('rules.set', { rule: 'rule.weather.exposure', value: false }));
    expect(exposure()).toEqual({});
  });

  it('slows walking legs that touch outdoor places, never transit', async () => {
    const { session } = await newSession({ calm: false, extraModules: [weatherControl()] });
    ok(session.dispatch('sky.set', { region: AETH, weather: 'weather.storm' }));
    const here = session.query<{ exits: { to: string; minutes: number; baseMinutes: number; mode: string }[] }>('world.here');
    expect(here.exits.find((e) => e.to === L('uni.mistlamp_street'))).toMatchObject({ baseMinutes: 3, minutes: 6 }); // ⌈3 × 1.8⌉
    expect(here.exits.find((e) => e.to === L('central.station'))).toMatchObject({ baseMinutes: 9, minutes: 9, mode: 'metro' }); // the train keeps its timetable
    expect(ok(session.dispatch<{ minutes: number; baseMinutes: number }>('world.travel', { to: L('uni.mistlamp_street') }))).toMatchObject({ minutes: 6, baseMinutes: 3 });
  });

  it('prices each leg when it is walked, so weather that turns mid-journey slows the rest of it', async () => {
    const { session } = await newSession({ calm: true, extraModules: [weatherControl({ stormOnFirstStep: true })] });
    const out = ok(session.dispatch<{ minutes: number; baseMinutes: number }>('world.travel', { to: L('uni.flats') }));
    // station→street 3 (clear); street→flats ⌈4×1.8⌉=8 (the storm broke on the first step)
    expect(out).toMatchObject({ baseMinutes: 7, minutes: 3 + 8 });
  });

  it('regions without a climate have no weather; only modules may set it', async () => {
    const { session } = await newSession({ calm: false, extraPacks: [cellarPack] });
    expect(sky(session, 'region.cellar')).toBeNull();
    expect(session.dispatch('weather.set', { region: AETH, weather: 'weather.snow' })).toMatchObject({ ok: false });
    expect(session.runtime.verify()).toEqual([]);
  });
});
