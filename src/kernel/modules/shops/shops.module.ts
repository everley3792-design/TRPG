/**
 * Shops module — sole owner of shop stock and funds.
 *
 * A shop is open only while its keeper NPC is at the shop's location (their
 * schedule decides) and the player is there too. Stock restocks daily up to
 * its listed quantity; funds refill daily to the shop's float, which limits
 * what it can buy back. Nothing resets arbitrarily.
 *
 * Commands  shops.buy { shop, item, quantity }  shops.sell { shop, item, quantity }   (player)
 * Queries   shops.here { entity? }
 * Events    shops.traded { shop, item, quantity, copper, direction }
 */
import { z } from 'zod';
import type { ItemDef, ShopDef } from '../../content/schema';
import { metrics } from '../../core/calendar';
import type { CalendarDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';

export interface ShopView {
  shop: ShopDef;
  open: boolean;
  keeper_epithet_key: string | null;
  stock: { item: ItemDef; quantity: number; price: number }[];
  buys: { item: ItemDef; quantity: number; price: number }[];
  funds: number;
}

export const priceToBuy = (shop: ShopDef, item: ItemDef) => Math.max(1, Math.ceil(item.value * shop.markup));
export const priceToSell = (shop: ShopDef, item: ItemDef) => (!item.bound && shop.buys_at > 0 && shop.buys_categories.includes(item.category) ? Math.floor(item.value * shop.buys_at) : 0);

/**
 * Prices move with supply and standing: an item the shop is short of costs up
 * to a quarter more; the keeper's factions charge friends less and those they
 * distrust more (and pay them accordingly).
 */
function standingFactor(ctx: QueryContext, shop: ShopDef): number {
  if (!ctx.hasQuery('factions.standing')) return 1;
  const s = ctx.query<number>('factions.standing', { npc: shop.keeper });
  return s >= 50 ? 0.9 : s >= 25 ? 0.95 : s <= -50 ? 1.3 : s <= -25 ? 1.15 : 1;
}
export function buyPrice(ctx: QueryContext, shop: ShopDef, item: ItemDef): number {
  const declared = shop.stock.find((s) => s.item === item.id)?.quantity ?? 0;
  const supply = declared ? 1 + 0.25 * (1 - Math.min(1, stockOf(ctx, shop.id, item.id) / declared)) : 1;
  return Math.max(1, Math.ceil(item.value * shop.markup * supply * standingFactor(ctx, shop)));
}
export function sellPrice(ctx: QueryContext, shop: ShopDef, item: ItemDef): number {
  const base = priceToSell(shop, item);
  return base ? Math.max(1, Math.floor(base / standingFactor(ctx, shop))) : 0;
}

const where = (ctx: QueryContext, e: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const isOpen = (ctx: QueryContext, shop: ShopDef) => where(ctx, shop.keeper) === shop.location;
const stockOf = (ctx: QueryContext, shop: string, item: string) => ctx.db.get<{ quantity: number }>('SELECT quantity FROM shop_stock WHERE shop_id = ? AND item_id = ?', [shop, item])?.quantity ?? 0;
const fundsOf = (ctx: QueryContext, shop: string) => ctx.db.get<{ funds: number }>('SELECT funds FROM shop_state WHERE shop_id = ?', [shop])?.funds ?? 0;
const today = (ctx: QueryContext) => Math.floor(ctx.worldMinute() / metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay);

function seed(ctx: CommandContext): void {
  for (const shop of ctx.content.list('shop')) {
    ctx.db.run('INSERT INTO shop_state (shop_id, funds, restocked_day) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [shop.id, shop.funds, today(ctx)]);
    for (const s of shop.stock) ctx.db.run('INSERT INTO shop_stock (shop_id, item_id, quantity) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [shop.id, s.item, s.quantity]);
  }
}

function canTrade(ctx: QueryContext, shopId: string): ShopDef | string {
  const shop = ctx.content.get('shop', shopId);
  if (!shop) return `Unknown shop "${shopId}"`;
  if (where(ctx, PLAYER) !== shop.location) return 'You are not there';
  return isOpen(ctx, shop) ? shop : 'shops.closed';
}

/**
 * NPC customers (K33): each hour, residents at an open shop who are eating, at
 * leisure or socialising may buy something to eat or drink — stock falls
 * through the day (and prices with scarcity rise) until the daily restock.
 */
const CUSTOMER_ACTIVITIES = new Set(['activity.npc.meal', 'activity.npc.leisure', 'activity.npc.socialize']);
function npcCustomers(ctx: CommandContext): void {
  const rng = ctx.rng('economy');
  for (const shop of ctx.content.list('shop')) {
    if (!isOpen(ctx, shop)) continue;
    const customers = ctx.query<string[]>('world.occupants', { location: shop.location })
      .filter((e) => e !== shop.keeper && !!ctx.content.get('npc', e) && CUSTOMER_ACTIVITIES.has(ctx.query<{ activityId: string } | null>('activities.current', { entity: e })?.activityId ?? ''));
    for (const _c of customers) {
      if (!rng.chance(0.35)) continue;
      const wares = ctx.db.all<{ item_id: string; quantity: number }>('SELECT item_id, quantity FROM shop_stock WHERE shop_id = ? AND quantity > 0 ORDER BY item_id', [shop.id])
        .filter((w) => ['food', 'drink'].includes(ctx.content.get('item', w.item_id)?.category ?? ''));
      if (!wares.length) break;
      const w = wares[rng.int(0, wares.length - 1)]!;
      const item = ctx.content.get('item', w.item_id)!;
      ctx.db.run('UPDATE shop_stock SET quantity = quantity - 1 WHERE shop_id = ? AND item_id = ?', [shop.id, w.item_id]);
      ctx.db.run('UPDATE shop_state SET funds = funds + ? WHERE shop_id = ?', [buyPrice(ctx, shop, item), shop.id]);
    }
  }
}

export const shopsModule: GameModule = {
  id: 'shops',
  dependsOn: ['inventory', 'npcs'],
  ownsTables: ['shop_stock', 'shop_state'],

  install(api) {
    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      if (Math.floor(to / 60) > Math.floor(from / 60)) npcCustomers(ctx);
    }, { order: 52 });
    api.query('shops.here', (ctx, args?: { entity?: string }): ShopView[] => {
      const loc = where(ctx, args?.entity ?? PLAYER);
      const out: ShopView[] = [];
      for (const shop of api.content.list('shop').filter((s) => s.location === loc)) {
        const stock = ctx.db.all<{ item_id: string; quantity: number }>('SELECT item_id, quantity FROM shop_stock WHERE shop_id = ? ORDER BY item_id', [shop.id])
          .flatMap((r) => { const item = api.content.get('item', r.item_id); return item ? [{ item, quantity: r.quantity, price: buyPrice(ctx, shop, item) }] : []; });
        const mine = ctx.query<{ items: { item: ItemDef; quantity: number }[] }>('inventory.of', { entity: PLAYER }).items;
        const buys = mine.filter((m) => sellPrice(ctx, shop, m.item) > 0).map((m) => ({ item: m.item, quantity: m.quantity, price: sellPrice(ctx, shop, m.item) }));
        const keeper = api.content.get('npc', shop.keeper);
        out.push({ shop, open: isOpen(ctx, shop), keeper_epithet_key: keeper?.epithet_key ?? null, stock, buys, funds: fundsOf(ctx, shop.id) });
      }
      return out;
    });

    api.command({
      type: 'shops.buy', owner: 'shops',
      schema: z.strictObject({ shop: z.string(), item: z.string(), quantity: z.number().int().min(1).max(99) }),
      validate(ctx, p) {
        const shop = canTrade(ctx, p.shop);
        if (typeof shop === 'string') return shop;
        const item = api.content.get('item', p.item);
        if (!item || stockOf(ctx, p.shop, p.item) < p.quantity) return 'shops.out_of_stock';
        return ctx.query<number>('inventory.money', { entity: PLAYER }) >= buyPrice(ctx, shop, item) * p.quantity ? null : 'shops.cannot_afford';
      },
      execute(ctx, p) {
        const shop = api.content.get('shop', p.shop)!;
        const cost = buyPrice(ctx, shop, api.content.get('item', p.item)!) * p.quantity;
        ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -cost, reason: `buy:${p.item}` });
        ctx.dispatch('inventory.give', { entity: PLAYER, item: p.item, quantity: p.quantity });
        ctx.db.run('UPDATE shop_stock SET quantity = quantity - ? WHERE shop_id = ? AND item_id = ?', [p.quantity, p.shop, p.item]);
        ctx.db.run('UPDATE shop_state SET funds = funds + ? WHERE shop_id = ?', [cost, p.shop]);
        ctx.emit({ type: 'shops.traded', payload: { shop: p.shop, item: p.item, quantity: p.quantity, copper: cost, direction: 'buy' }, entityIds: [PLAYER, p.shop] });
        return { cost };
      },
    });

    api.command({
      type: 'shops.sell', owner: 'shops',
      schema: z.strictObject({ shop: z.string(), item: z.string(), quantity: z.number().int().min(1).max(99) }),
      validate(ctx, p) {
        const shop = canTrade(ctx, p.shop);
        if (typeof shop === 'string') return shop;
        const item = api.content.get('item', p.item);
        if (!item || sellPrice(ctx, shop, item) === 0) return 'shops.not_interested';
        if (ctx.query<number>('inventory.count', { entity: PLAYER, item: p.item }) < p.quantity) return 'You do not have that many';
        return fundsOf(ctx, p.shop) >= sellPrice(ctx, shop, item) * p.quantity ? null : 'shops.no_funds';
      },
      execute(ctx, p) {
        const shop = api.content.get('shop', p.shop)!;
        const pay = sellPrice(ctx, shop, api.content.get('item', p.item)!) * p.quantity;
        ctx.dispatch('inventory.take', { entity: PLAYER, item: p.item, quantity: p.quantity });
        ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: pay, reason: `sell:${p.item}` });
        ctx.db.run('INSERT INTO shop_stock (shop_id, item_id, quantity) VALUES (?, ?, ?) ON CONFLICT(shop_id, item_id) DO UPDATE SET quantity = quantity + excluded.quantity', [p.shop, p.item, p.quantity]);
        ctx.db.run('UPDATE shop_state SET funds = funds - ? WHERE shop_id = ?', [pay, p.shop]);
        ctx.emit({ type: 'shops.traded', payload: { shop: p.shop, item: p.item, quantity: p.quantity, copper: pay, direction: 'sell' }, entityIds: [PLAYER, p.shop] });
        return { paid: pay };
      },
    });

    // Daily restock and float refill.
    api.on('time.advanced', (ctx) => {
      const day = today(ctx);
      for (const shop of api.content.list('shop')) {
        const st = ctx.db.get<{ restocked_day: number; funds: number }>('SELECT restocked_day, funds FROM shop_state WHERE shop_id = ?', [shop.id]);
        if (!st || st.restocked_day >= day) continue;
        const days = day - st.restocked_day;
        for (const s of shop.stock) {
          ctx.db.run('UPDATE shop_stock SET quantity = MIN(?, quantity + ?) WHERE shop_id = ? AND item_id = ? AND quantity < ?', [s.quantity, s.restock_per_day * days, shop.id, s.item, s.quantity]);
        }
        ctx.db.run('UPDATE shop_state SET restocked_day = ?, funds = MAX(funds, ?) WHERE shop_id = ?', [day, shop.funds, shop.id]);
      }
    }, { order: 50 });
  },

  initialize: (ctx) => seed(ctx),
  onLoad: (ctx) => seed(ctx),
};
