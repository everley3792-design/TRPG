import { z } from 'zod';
import { describe, expect, it } from 'vitest';
import type { RawPack } from '../../src/kernel/content/registry';
import type { DomainEvent } from '../../src/kernel/core/events';
import type { InventoryView } from '../../src/kernel/modules/inventory/inventory.module';
import type { NeedState } from '../../src/kernel/modules/needs/needs.module';
import type { ShopView } from '../../src/kernel/modules/shops/shops.module';
import type { Vitals } from '../../src/kernel/modules/character/vitals';
import type { GameModule } from '../../src/kernel/runtime';
import type { GameSession } from '../../src/kernel/session';
import { HERO, newSession, ok } from '../helpers';

const L = (id: string) => `location.${id}`;
const inv = (s: GameSession) => s.query<InventoryView>('inventory.of');
const qty = (s: GameSession, item: string) => s.query<number>('inventory.count', { entity: 'player', item: `item.${item}` });
const need = (s: GameSession, id: string) => s.query<NeedState[]>('needs.of').find((n) => n.id === `need.${id}`)!.value;
const vitals = (s: GameSession) => s.query<Vitals>('character.vitals');
const shop = (s: GameSession, id: string) => s.query<ShopView[]>('shops.here').find((x) => x.shop.id === `shop.${id}`)!;
const go = (s: GameSession, to: string) => ok(s.dispatch('world.travel', { to: L(to) }));
const wait = (s: GameSession, minutes: number) => { for (let m = minutes; m > 0; m -= 60) ok(s.dispatch('clock.advance', { minutes: Math.min(60, m), reason: 't' })); };

/** Plays the part of other systems: gives items, applies conditions, grants experience. */
const gm: GameModule = { id: 'gm', ownsTables: [], install(api) {
  api.command({ type: 'gm.give', owner: 'gm', schema: z.strictObject({ item: z.string(), quantity: z.number() }), execute: (ctx, p) => ctx.dispatch('inventory.give', { entity: 'player', item: p.item, quantity: p.quantity }) });
  api.command({ type: 'gm.condition', owner: 'gm', schema: z.strictObject({ condition: z.string() }), execute: (ctx, p) => ctx.dispatch('conditions.apply', { entity: 'player', condition: p.condition, source: 'gm' }) });
  api.command({ type: 'gm.xp', owner: 'gm', schema: z.strictObject({ amount: z.number() }), execute: (ctx, p) => ctx.dispatch('character.gain_experience', { entity: 'player', amount: p.amount, source: 'gm' }) });
  api.command({ type: 'gm.hurt', owner: 'gm', schema: z.strictObject({ amount: z.number() }), execute: (ctx, p) => ctx.dispatch('character.damage', { entity: 'player', amount: p.amount, type: 'bludgeoning', source: 'gm' }) });
  api.command({ type: 'gm.need', owner: 'gm', schema: z.strictObject({ need: z.string(), delta: z.number() }), execute: (ctx, p) => ctx.dispatch('needs.adjust', { entity: 'player', need: p.need, delta: p.delta, reason: 'gm' }) });
} };

describe('inventory', () => {
  it('a new character carries their background’s purse and kit, weapons equipped', async () => {
    const { session } = await newSession({ character: { ...HERO, background: 'background.bounty_hunter' } });
    const i = inv(session);
    expect(i.copper).toBe(17500); // £175
    expect(i.items.map((x) => [x.item.id, x.quantity])).toEqual([['item.bandage', 2]]);
    expect(i.equipment['main_hand']?.id).toBe('item.pocket_knife');
    expect(i.equipment['body']?.id).toBe('item.padded_hoodie');
    expect(vitals(session).weapon.item).toBe('item.pocket_knife');
  });

  it('using food takes time, feeds you and is consumed', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.give', { item: 'item.rice_ball', quantity: 2 }));
    ok(session.dispatch('gm.need', { need: 'need.hunger', delta: -40 }));
    const before = need(session, 'hunger');
    ok(session.dispatch('inventory.use', { item: 'item.rice_ball' }));
    expect(qty(session, 'rice_ball')).toBe(1);
    expect(need(session, 'hunger')).toBeCloseTo(before - (5 * 5) / 60 + 22, 4);
    expect(session.dispatch('inventory.use', { item: 'item.folklore_book' })).toMatchObject({ ok: false });
  });

  it('equipping swaps items; a two-handed bow frees the off hand', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.give', { item: 'item.riot_shield', quantity: 1 }));
    ok(session.dispatch('gm.give', { item: 'item.compound_bow', quantity: 1 }));
    ok(session.dispatch('inventory.equip', { item: 'item.riot_shield' }));
    const acWithShield = vitals(session).ac;
    ok(session.dispatch('inventory.equip', { item: 'item.compound_bow' }));
    expect(inv(session).equipment).toMatchObject({ main_hand: { id: 'item.compound_bow' } });
    expect(inv(session).equipment['off_hand']).toBeUndefined();
    expect(qty(session, 'riot_shield')).toBe(1);
    expect(vitals(session).ac).toBe(acWithShield - 1);
    ok(session.dispatch('inventory.unequip', { slot: 'main_hand' }));
    expect(vitals(session).weapon.item).toBeNull();
  });

  it('a heavy pack slows travel', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    const light = session.query<{ exits: { to: string; minutes: number }[] }>('world.here').exits.find((e) => e.to === L('uni.mistlamp_street'))!.minutes;
    ok(session.dispatch('gm.give', { item: 'item.iron_scrap', quantity: 20 })); // 30 kg on a STR 8 frame (capacity 30)
    ok(session.dispatch('gm.give', { item: 'item.water_bottle', quantity: 5 }));
    expect(inv(session).encumbrance).toBe('encumbered');
    expect(session.query<{ exits: { to: string; minutes: number }[] }>('world.here').exits.find((e) => e.to === L('uni.mistlamp_street'))!.minutes).toBe(Math.ceil(light * 1.5));
  });

  it('a cloak keeps the cold off', async () => {
    const cool: RawPack = { origin: 'test:cool', manifest: { mod_id: 'cool', name: 'C', version: '1.0.0', author: 't', game_version: '*', load_order: 200, dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['climate.seamist_coast'] } },
      files: [{ path: 'c.json', data: { type: 'climate', definitions: [{ id: 'climate.seamist_coast', name_key: 'climate.seamist_coast.name', persistence: 0,
        seasons: Object.fromEntries(['autumn', 'winter', 'spring', 'summer'].map((x) => [`season.${x}`, { temp_mean: 11, temp_range: 0, diurnal: 0, weather: { 'weather.overcast': 1 } }])) }] } }] };
    const { session } = await newSession({ calm: false, extraPacks: [cool], extraModules: [gm], character: HERO });
    expect(session.query('weather.exposure', { entity: 'player' })).toEqual({ 'need.energy': -2 }); // 10 °C: cold
    ok(session.dispatch('gm.give', { item: 'item.rain_coat', quantity: 1 }));
    ok(session.dispatch('inventory.equip', { item: 'item.rain_coat' }));
    expect(session.query('weather.exposure', { entity: 'player' })).toEqual({}); // feels 14 °C
  });
});

describe('shops', () => {
  it('open only while the keeper is there; buying moves money, goods and stock; stock returns daily', async () => {
    const { session } = await newSession({ character: HERO });
    go(session, 'port.fish_market'); // by metro, two fares: ~08:04 on a Monday, Granny Siren is at her stall 02–10
    expect(inv(session).copper).toBe(10000 - 160); // two tram fares
    const stall = shop(session, 'fish_market');
    expect(stall.open).toBe(true);
    const price = stall.stock.find((s) => s.item.id === 'item.mullet')!.price;
    ok(session.dispatch('shops.buy', { shop: 'shop.fish_market', item: 'item.mullet', quantity: 2 }));
    expect(inv(session).copper).toBe(10000 - 160 - 2 * price);
    expect(shop(session, 'fish_market').stock.find((s) => s.item.id === 'item.mullet')!.quantity).toBe(10);
    expect(session.dispatch('shops.buy', { shop: 'shop.fish_market', item: 'item.mullet', quantity: 99 })).toMatchObject({ ok: false, error: { message: 'shops.out_of_stock' } });
    wait(session, 5 * 60); // ~13:00: she has gone home
    expect(shop(session, 'fish_market').open).toBe(false);
    expect(session.dispatch('shops.buy', { shop: 'shop.fish_market', item: 'item.mullet', quantity: 1 })).toMatchObject({ ok: false, error: { message: 'shops.closed' } });
    wait(session, 19 * 60); // next morning
    expect(shop(session, 'fish_market').stock.find((s) => s.item.id === 'item.mullet')!.quantity).toBe(12);
  });

  it('sells to shops that buy that kind of thing, within their funds', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    go(session, 'port.fish_market');
    ok(session.dispatch('gm.give', { item: 'item.sea_bass', quantity: 3 }));
    const before = inv(session).copper;
    const offer = shop(session, 'fish_market').buys.find((b) => b.item.id === 'item.sea_bass')!.price;
    ok(session.dispatch('shops.sell', { shop: 'shop.fish_market', item: 'item.sea_bass', quantity: 3 }));
    expect(inv(session).copper).toBe(before + 3 * offer);
    expect(shop(session, 'fish_market').funds).toBe(15000 - 3 * offer);
    expect(session.dispatch('shops.sell', { shop: 'shop.fish_market', item: 'item.folklore_book', quantity: 1 })).toMatchObject({ ok: false, error: { message: 'shops.not_interested' } });
  });
});

describe('conditions', () => {
  it('critical hunger brings weakness, which every check shows; eating lifts it', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.need', { need: 'need.hunger', delta: -75 })); // 80 → 5: critical
    expect(session.query<{ def: { id: string } }[]>('conditions.of', { entity: 'player' }).map((c) => c.def.id)).toEqual(['condition.weakness']);
    ok(session.dispatch('gm.give', { item: 'item.rice_ball', quantity: 2 }));
    go(session, 'campus.library');
    wait(session, 60);
    const study = ok(session.dispatch<{ check: { modifiers: { source: string; value: number }[] } }>('activities.perform', { activity: 'activity.study.research', minutes: 60 }));
    expect(study.check.modifiers).toContainEqual({ source: 'condition.weakness.name', value: -2 });
    ok(session.dispatch('inventory.use', { item: 'item.rice_ball' }));
    ok(session.dispatch('inventory.use', { item: 'item.rice_ball' }));
    expect(session.query<unknown[]>('conditions.of', { entity: 'player' })).toEqual([]);
  });

  it('poison hurts hourly until shaken off or expired', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    const hp0 = vitals(session).hp;
    ok(session.dispatch('gm.condition', { condition: 'condition.poison' }));
    const removed: string[] = [];
    session.runtime.onCommitted((evs: DomainEvent[]) => { for (const e of evs) if (e.type === 'conditions.removed') removed.push((e.payload as { source: string }).source); });
    wait(session, 4 * 60);
    expect(removed.length).toBe(1);
    expect(['save', 'expired']).toContain(removed[0]);
    expect(vitals(session).hp).toBeLessThan(hp0 + 20);
    expect(session.runtime.verify()).toEqual([]);
  });
});

describe('progression and recovery', () => {
  it('experience raises levels, hit points and (at level 4) an attribute increase', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    const v1 = vitals(session);
    const out = ok(session.dispatch<{ level: number; leveledUp: boolean }>('gm.xp', { amount: 600 }));
    expect(out).toMatchObject({ level: 4, leveledUp: true });
    const v4 = vitals(session);
    expect(v4.maxHp).toBeGreaterThan(v1.maxHp);
    expect(v4.attributePoints).toBe(1);
    ok(session.dispatch('character.raise_attribute', { attribute: 'con' }));
    expect(vitals(session).attributePoints).toBe(0);
    expect(session.dispatch('character.raise_attribute', { attribute: 'con' })).toMatchObject({ ok: false });
  });

  it('hit points recover with time, faster asleep', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.hurt', { amount: 10 }));
    const low = vitals(session).hp;
    wait(session, 60);
    expect(vitals(session).hp).toBe(low + 2); // 1 + CON 13 (+1)
    go(session, 'campus.north_dorm');
    wait(session, 15 * 60);
    ok(session.dispatch('gm.hurt', { amount: 10 }));
    const before = vitals(session).hp;
    ok(session.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 }));
    expect(vitals(session).hp).toBe(Math.min(vitals(session).maxHp, before + 2 * 6));
  });
});
