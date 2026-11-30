import { describe, expect, it } from 'vitest';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';
import { advance, sys, travel, until } from '../play';

const money = (s: GameSession) => s.query<number>('inventory.money', { entity: 'player' });
const count = (s: GameSession, item: string, entity = 'player') => s.query<number>('inventory.count', { entity, item });
const give = (s: GameSession, item: string, quantity = 1) => sys(s, 'inventory.give', { entity: 'player', item, quantity });
const session = async (seed: string, character: unknown = HERO) => (await newSession({ seed, character })).session;
const need = (s: GameSession, id: string) => s.query<{ id: string; value: number }[]>('needs.values', { entity: 'player' }).find((n) => n.id === id)!.value;

describe('work', () => {
  it('apply where the work is; a shift runs to its end, pays by the check, teaches, and once a day', async () => {
    const s = await session('work');
    travel(s, 'campus.cafeteria');
    ok(s.dispatch('work.apply', { job: 'job.cafeteria' }));
    expect(s.dispatch('work.shift', { job: 'job.cafeteria' }).ok).toBe(false); // morning: no shift
    until(s, 17);
    const m = money(s);
    const r = ok(s.dispatch<{ pay: number; minutes: number }>('work.shift', { job: 'job.cafeteria' }));
    expect(r.minutes).toBe(120);
    expect(r.pay).toBeGreaterThanOrEqual(190); // 190/h × 2 h × at least half
    expect(money(s)).toBe(m + r.pay);
    expect(s.query<{ hour: number }>('clock.now').hour).toBe(19);
    expect(s.query('work.holds', { job: 'job.cafeteria' })).toBe(true);
    const again = s.dispatch('work.shift', { job: 'job.cafeteria' });
    expect(again.ok).toBe(false);
    const sk = s.dispatch('work.apply', { job: 'job.library' }); // applied for at the library, not here
    expect(!sk.ok && sk.error.message).toBe('academy.wrong_place');
    expect(s.runtime.verify()).toEqual([]);
  });

  it('a market stall sells your own goods to passers-by', async () => {
    const s = await session('stall');
    give(s, 'item.sea_bass', 3);
    travel(s, 'port.fish_market');
    until(s, 9);
    const m = money(s);
    const r = ok(s.dispatch<{ copper: number }>('work.stall', { items: [{ item: 'item.sea_bass', quantity: 3 }] }));
    expect(r.copper).toBeGreaterThan(0);
    expect(money(s)).toBe(m + r.copper);
    expect(count(s, 'item.sea_bass')).toBe(0);
    const bound = s.dispatch('work.stall', { items: [{ item: 'item.sea_bass', quantity: 1 }] });
    expect(bound.ok).toBe(false);
  });
});

describe('homes', () => {
  it('you sleep only where you live; rent buys a better bed; unpaid rent ends the tenancy and returns your things', async () => {
    const s = await session('home');
    travel(s, 'uni.flats');
    advance(s, 14 * 60); // evening, tired enough
    const notMine = s.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 });
    expect(!notMine.ok && notMine.error.message).toBe('housing.not_your_bed');
    ok(s.dispatch('housing.rent', { residence: 'residence.mistlamp_flat' }));
    const sleepBefore = need(s, 'need.sleep');
    ok(s.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 }));
    const gainedHere = need(s, 'need.sleep') - sleepBefore;
    // Store something, then let the money run out.
    give(s, 'item.iron_scrap', 2);
    ok(s.dispatch('housing.store', { residence: 'residence.mistlamp_flat', item: 'item.iron_scrap', quantity: 2 }));
    expect(count(s, 'item.iron_scrap', 'storage:residence.mistlamp_flat')).toBe(2);
    sys(s, 'inventory.adjust_money', { entity: 'player', delta: -money(s), reason: 'test' });
    advance(s, 8 * 24 * 60);
    expect(s.query<{ id: string; status: string }[]>('housing.residences').find((r) => r.id === 'residence.mistlamp_flat')!.status).toBe('ended');
    expect(count(s, 'item.iron_scrap')).toBe(2);
    // The dormitory bed is always yours, and the feather bed was better.
    travel(s, 'campus.north_dorm');
    advance(s, 10 * 60);
    const dormBefore = need(s, 'need.sleep');
    ok(s.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 }));
    expect(gainedHere).toBeGreaterThan(need(s, 'need.sleep') - dormBefore);
    expect(s.query<{ text_key: string }[]>('story.chronicle').map((e) => e.text_key)).toEqual(expect.arrayContaining(['chronicle.moved_in', 'chronicle.evicted']));
    expect(s.runtime.verify()).toEqual([]);
  });
});

describe('crafting, gardens and the wild', () => {
  it('recipes need the station, the inputs and the skill; the check decides the yield', async () => {
    const s = await session('cook');
    give(s, 'item.mullet', 3);
    const nowhere = s.dispatch('crafting.make', { recipe: 'recipe.grilled_fish', batches: 1 });
    expect(!nowhere.ok && nowhere.error.message).toBe('crafting.no_station');
    travel(s, 'campus.north_dorm'); // the dorm kitchen
    const tooMany = s.dispatch('crafting.make', { recipe: 'recipe.grilled_fish', batches: 4 });
    expect(!tooMany.ok && tooMany.error.message).toBe('crafting.missing_inputs');
    const r = ok(s.dispatch<{ made: number }>('crafting.make', { recipe: 'recipe.grilled_fish', batches: 3 }));
    expect(count(s, 'item.mullet')).toBe(0);
    expect(count(s, 'item.grilled_fish')).toBe(r.made);
    const locked = s.dispatch('crafting.make', { recipe: 'recipe.sea_salt_caramel', batches: 1 });
    expect(!locked.ok && locked.error.message).toBe('crafting.unknown_recipe');
  });

  it('a garden plot: plant in season, water it or lose it, harvest when ripe', async () => {
    const s = await session('garden');
    give(s, 'item.moonmint_seeds', 2);
    travel(s, 'campus.glasshouses');
    const plot = 'location.campus.glasshouses#1';
    ok(s.dispatch('farming.plant', { plot, crop: 'crop.moonmint' }));
    ok(s.dispatch('farming.plant', { plot: 'location.campus.glasshouses#2', crop: 'crop.moonmint' }));
    for (let d = 0; d < 5; d++) { advance(s, 24 * 60); travel(s, 'campus.glasshouses'); if (d < 4) s.dispatch('farming.water', { plot }); }
    const plots = s.query<{ plot_id: string; status: string }[]>('farming.plots', { location: 'location.campus.glasshouses' });
    expect(plots.find((p) => p.plot_id === plot)!.status).toBe('ready');
    expect(plots.find((p) => p.plot_id.endsWith('#2'))!.status).toBe('withered'); // calm weather: no rain to save it
    const r = ok(s.dispatch<{ quantity: number }>('farming.harvest', { plot }));
    expect(count(s, 'item.moonmint')).toBe(r.quantity);
    expect(r.quantity).toBeGreaterThanOrEqual(3);
  });

  it('fishing draws from the lake\'s populations, which recover over time', async () => {
    const s = await session('fish');
    give(s, 'item.fishing_rod');
    travel(s, 'port.pier');
    until(s, 8);
    const share = () => s.query<number>('ecosystem.share', { id: 'population.harbour_fish' });
    const before = share();
    let caught = 0;
    for (let i = 0; i < 6; i++) caught += ok(s.dispatch<{ items: { quantity: number }[] }>('gathering.go', { table: 'harvest.harbour' })).items.reduce((n, x) => n + x.quantity, 0);
    expect(caught).toBeGreaterThan(0);
    expect(share()).toBeLessThan(before);
    sys(s, 'ecosystem.take', { population: 'population.harbour_fish', amount: 300, reason: 'test' });
    const low = share();
    advance(s, 10 * 24 * 60);
    expect(share()).toBeGreaterThan(low);
    const noRod = await session('norod');
    travel(noRod, 'port.pier');
    until(noRod, 8);
    const nr = noRod.dispatch('gathering.go', { table: 'harvest.harbour' });
    expect(!nr.ok && nr.error.message).toBe('gathering.needs_tool');
  });
});

describe('factions and the economy', () => {
  it('standing changes ranks, prices and first impressions', async () => {
    const s = await session('rep');
    travel(s, 'central.mall');
    until(s, 11);
    const price = () => s.query<{ shop: { id: string }; stock: { item: { id: string }; price: number }[] }[]>('shops.here').find((x) => x.shop.id === 'shop.mall')!.stock.find((x) => x.item.id === 'item.fishing_rod')!.price;
    const p0 = price();
    sys(s, 'factions.adjust', { faction: 'faction.seamist', delta: 60, reason: 'test' });
    expect(price()).toBeLessThan(p0);
    expect(s.query<{ id: string; rank_key: string }[]>('factions.all').find((f) => f.id === 'faction.seamist')!.rank_key).toBe('faction.seamist.rank.local');
    // Scarcity raises prices.
    sys(s, 'factions.adjust', { faction: 'faction.seamist', delta: -60, reason: 'test' });
    sys(s, 'inventory.adjust_money', { entity: 'player', delta: 500, reason: 'test' });
    for (let i = 0; i < 2; i++) ok(s.dispatch('shops.buy', { shop: 'shop.mall', item: 'item.fishing_rod', quantity: 1 }));
    expect(price()).toBeGreaterThan(p0);
  });
});
