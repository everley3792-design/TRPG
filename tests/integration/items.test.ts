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
    const { session } = await newSession({ character: { ...HERO, background: 'background.lowmere_born' } });
    const i = inv(session);
    expect(i.copper).toBe(80);
    expect(i.items.map((x) => [x.item.id, x.quantity])).toEqual([['item.perch_skewer', 2]]);
    expect(i.equipment['main_hand']?.id).toBe('item.dagger');
    expect(vitals(session).weapon.item).toBe('item.dagger');
  });

  it('using food takes time, feeds you and is consumed', async () => {
    const { session } = await newSession({ character: HERO });
    const before = need(session, 'hunger');
    ok(session.dispatch('inventory.use', { item: 'item.rye_roll' }));
    expect(qty(session, 'rye_roll')).toBe(1);
    expect(need(session, 'hunger')).toBeCloseTo(before - (5 * 5) / 60 + 20, 4);
    expect(session.dispatch('inventory.use', { item: 'item.dagger' })).toMatchObject({ ok: false });
  });

  it('equipping swaps items; a two-handed bow frees the off hand', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.give', { item: 'item.buckler', quantity: 1 }));
    ok(session.dispatch('gm.give', { item: 'item.hunting_bow', quantity: 1 }));
    ok(session.dispatch('inventory.equip', { item: 'item.buckler' }));
    const acWithShield = vitals(session).ac;
    ok(session.dispatch('inventory.equip', { item: 'item.hunting_bow' }));
    expect(inv(session).equipment).toMatchObject({ main_hand: { id: 'item.hunting_bow' } });
    expect(inv(session).equipment['off_hand']).toBeUndefined();
    expect(qty(session, 'buckler')).toBe(1);
    expect(vitals(session).ac).toBe(acWithShield - 1);
    ok(session.dispatch('inventory.unequip', { slot: 'main_hand' }));
    expect(vitals(session).weapon.item).toBeNull();
  });

  it('a heavy pack slows travel', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    const light = session.query<{ exits: { to: string; minutes: number }[] }>('world.here').exits.find((e) => e.to === L('aetherion.concourse'))!.minutes;
    ok(session.dispatch('gm.give', { item: 'item.mire_lurker_hide', quantity: 20 })); // 30 kg on a STR 8 frame (capacity 30)
    ok(session.dispatch('gm.give', { item: 'item.spring_water', quantity: 5 }));
    expect(inv(session).encumbrance).toBe('encumbered');
    expect(session.query<{ exits: { to: string; minutes: number }[] }>('world.here').exits.find((e) => e.to === L('aetherion.concourse'))!.minutes).toBe(Math.ceil(light * 1.5));
  });

  it('a cloak keeps the cold off', async () => {
    const cool: RawPack = { origin: 'test:cool', manifest: { mod_id: 'cool', name: 'C', version: '1.0.0', author: 't', game_version: '*', load_order: 200, dependencies: [{ mod_id: 'core', version: '*' }], permissions: { override: ['climate.veyra_highlands'] } },
      files: [{ path: 'c.json', data: { type: 'climate', definitions: [{ id: 'climate.veyra_highlands', name_key: 'climate.veyra_highlands.name', persistence: 0,
        seasons: Object.fromEntries(['kindling', 'highsun', 'emberfall', 'stillfrost'].map((x) => [`season.${x}`, { temp_mean: 6, temp_range: 0, diurnal: 0, weather: { 'weather.overcast': 1 } }])) }] } }] };
    const { session } = await newSession({ calm: false, extraPacks: [cool], extraModules: [gm], character: HERO });
    expect(session.query('weather.exposure', { entity: 'player' })).toEqual({ 'need.energy': -2 }); // 5 °C: cold
    ok(session.dispatch('gm.give', { item: 'item.travellers_cloak', quantity: 1 }));
    ok(session.dispatch('inventory.equip', { item: 'item.travellers_cloak' }));
    expect(session.query('weather.exposure', { entity: 'player' })).toEqual({}); // feels 9 °C
  });
});

describe('shops', () => {
  it('open only while the keeper is there; buying moves money, goods and stock; stock returns daily', async () => {
    const { session } = await newSession({ character: HERO });
    go(session, 'lowmere.market_row'); // ~06:34 on a workday: Bram is at his stall 06–12
    const stall = shop(session, 'bram_fish_stall');
    expect(stall.open).toBe(true);
    const price = stall.stock.find((s) => s.item.id === 'item.perch_skewer')!.price;
    ok(session.dispatch('shops.buy', { shop: 'shop.bram_fish_stall', item: 'item.perch_skewer', quantity: 2 }));
    expect(inv(session).copper).toBe(120 - 2 * price);
    expect(shop(session, 'bram_fish_stall').stock.find((s) => s.item.id === 'item.perch_skewer')!.quantity).toBe(10);
    expect(session.dispatch('shops.buy', { shop: 'shop.bram_fish_stall', item: 'item.perch_skewer', quantity: 99 })).toMatchObject({ ok: false, error: { message: 'shops.out_of_stock' } });
    wait(session, 7 * 60); // ~13:30: Bram has gone to lunch
    expect(shop(session, 'bram_fish_stall').open).toBe(false);
    expect(session.dispatch('shops.buy', { shop: 'shop.bram_fish_stall', item: 'item.perch_skewer', quantity: 1 })).toMatchObject({ ok: false, error: { message: 'shops.closed' } });
    wait(session, 17 * 60); // next morning
    expect(shop(session, 'bram_fish_stall').stock.find((s) => s.item.id === 'item.perch_skewer')!.quantity).toBe(12);
  });

  it('sells to shops that buy that kind of thing, within their funds', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    go(session, 'lowmere.market_row');
    wait(session, 120); // Odile opens at 08:00
    ok(session.dispatch('gm.give', { item: 'item.mire_lurker_hide', quantity: 3 }));
    const before = inv(session).copper;
    ok(session.dispatch('shops.sell', { shop: 'shop.odile_outfitter', item: 'item.mire_lurker_hide', quantity: 3 }));
    expect(inv(session).copper).toBe(before + 3 * 6); // 40% of 15
    expect(shop(session, 'odile_outfitter').funds).toBe(600 - 18);
    expect(session.dispatch('shops.sell', { shop: 'shop.odile_outfitter', item: 'item.rye_roll', quantity: 1 })).toMatchObject({ ok: false, error: { message: 'shops.not_interested' } });
  });
});

describe('conditions', () => {
  it('critical hunger brings weakness, which every check shows; eating lifts it', async () => {
    const { session } = await newSession({ character: HERO, extraModules: [gm] });
    ok(session.dispatch('gm.need', { need: 'need.hunger', delta: -75 })); // 80 → 5: critical
    expect(session.query<{ def: { id: string } }[]>('conditions.of', { entity: 'player' }).map((c) => c.def.id)).toEqual(['condition.weakness']);
    go(session, 'aetherion.vellum_library');
    wait(session, 60);
    const study = ok(session.dispatch<{ check: { modifiers: { source: string; value: number }[] } }>('activities.perform', { activity: 'activity.study.research', minutes: 60 }));
    expect(study.check.modifiers).toContainEqual({ source: 'condition.weakness.name', value: -2 });
    ok(session.dispatch('inventory.use', { item: 'item.rye_roll' }));
    ok(session.dispatch('inventory.use', { item: 'item.rye_roll' }));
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
    go(session, 'aetherion.wren_house');
    wait(session, 15 * 60);
    ok(session.dispatch('gm.hurt', { amount: 10 }));
    const before = vitals(session).hp;
    ok(session.dispatch('activities.perform', { activity: 'activity.sleep', minutes: 120 }));
    expect(vitals(session).hp).toBe(Math.min(vitals(session).maxHp, before + 2 * 6));
  });
});
