/**
 * Inventory module — sole owner of money, carried items and equipment.
 *
 * Commands (player)   inventory.use { item }  inventory.equip { item }  inventory.unequip { slot }  inventory.discard { item, quantity }
 * Commands (modules)  inventory.give { entity, item, quantity }  inventory.take { entity, item, quantity }
 *                     inventory.adjust_money { entity, delta, reason }
 * Queries             inventory.of { entity? }  inventory.count { entity, item }  inventory.equipped { entity }
 *                     inventory.travel_multiplier { entity }  inventory.temperature_tolerance { entity }
 * Events              inventory.item_acquired { entity, item, quantity }  inventory.money_changed { entity, delta, reason }
 *
 * A new character receives their background's purse and kit (on `character.created`).
 */
import { z } from 'zod';
import type { ItemDef } from '../../content/schema';
import { carryCapacity, encumbrance } from '../../core/derived';
import { GameError } from '../../core/errors';
import type { SqlDb } from '../../data/sql';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';

export interface InventoryView {
  copper: number;
  items: { item: ItemDef; quantity: number }[];
  equipment: Record<string, ItemDef>;
  weight: number;
  capacity: number;
  encumbrance: 'none' | 'encumbered' | 'overloaded';
}

const count = (db: SqlDb, entity: string, item: string) => db.get<{ quantity: number }>('SELECT quantity FROM inventory_entries WHERE entity_id = ? AND item_id = ?', [entity, item])?.quantity ?? 0;
const money = (db: SqlDb, entity: string) => db.get<{ copper: number }>('SELECT copper FROM wallets WHERE entity_id = ?', [entity])?.copper ?? 0;
const equipped = (db: SqlDb, entity: string) => Object.fromEntries(db.all<{ slot: string; item_id: string }>('SELECT slot, item_id FROM equipment WHERE entity_id = ?', [entity]).map((r) => [r.slot, r.item_id]));

function give(ctx: CommandContext, entity: string, item: string, quantity: number): void {
  ctx.db.run('INSERT INTO inventory_entries (entity_id, item_id, quantity) VALUES (?, ?, ?) ON CONFLICT(entity_id, item_id) DO UPDATE SET quantity = quantity + excluded.quantity', [entity, item, quantity]);
  ctx.emit({ type: 'inventory.item_acquired', payload: { entity, item, quantity }, entityIds: [entity, item] });
}

function take(ctx: CommandContext, entity: string, item: string, quantity: number): void {
  const have = count(ctx.db, entity, item);
  if (have < quantity) throw new GameError('VALIDATION', `Only ${have} of "${item}" to give up`);
  if (have === quantity) ctx.db.run('DELETE FROM inventory_entries WHERE entity_id = ? AND item_id = ?', [entity, item]);
  else ctx.db.run('UPDATE inventory_entries SET quantity = quantity - ? WHERE entity_id = ? AND item_id = ?', [quantity, entity, item]);
}

function adjustMoney(ctx: CommandContext, entity: string, delta: number, reason: string): number {
  const now = money(ctx.db, entity) + delta;
  if (now < 0) throw new GameError('VALIDATION', 'Not enough money');
  ctx.db.run('INSERT INTO wallets (entity_id, copper) VALUES (?, ?) ON CONFLICT(entity_id) DO UPDATE SET copper = excluded.copper', [entity, now]);
  if (delta) ctx.emit({ type: 'inventory.money_changed', payload: { entity, delta, reason }, entityIds: [entity] });
  return now;
}

function weightOf(ctx: QueryContext, entity: string): number {
  let w = 0;
  for (const r of ctx.db.all<{ item_id: string; quantity: number }>('SELECT item_id, quantity FROM inventory_entries WHERE entity_id = ?', [entity])) w += (ctx.content.get('item', r.item_id)?.weight ?? 0) * r.quantity;
  for (const id of Object.values(equipped(ctx.db, entity))) w += ctx.content.get('item', id)?.weight ?? 0;
  return Math.round(w * 100) / 100;
}

function capacityOf(ctx: QueryContext, entity: string): number {
  const str = ctx.hasQuery('character.sheet') ? ctx.query<{ attributes: { str: { score: number } } } | null>('character.sheet', { entity })?.attributes.str.score ?? 10 : 10;
  return carryCapacity(str);
}

function equip(ctx: CommandContext, entity: string, itemId: string): void {
  const def = ctx.content.get('item', itemId)!;
  const slot = def.equipment!.slot;
  const current = equipped(ctx.db, entity);
  const toFree = [slot, ...(def.equipment!.two_handed ? ['off_hand'] : [])];
  // Equipping an off-hand item frees a two-handed main-hand weapon.
  const main = current['main_hand'] ? ctx.content.get('item', current['main_hand']) : undefined;
  if (slot === 'off_hand' && main?.equipment?.two_handed) toFree.push('main_hand');
  take(ctx, entity, itemId, 1);
  for (const s of toFree) {
    if (current[s]) { give(ctx, entity, current[s]!, 1); ctx.db.run('DELETE FROM equipment WHERE entity_id = ? AND slot = ?', [entity, s]); }
  }
  ctx.db.run('INSERT INTO equipment (entity_id, slot, item_id) VALUES (?, ?, ?)', [entity, slot, itemId]);
}

const positiveQty = z.number().int().min(1).max(999);

export const inventoryModule: GameModule = {
  id: 'inventory',
  dependsOn: ['character', 'needs'],
  ownsTables: ['wallets', 'inventory_entries', 'equipment'],

  install(api) {
    api.query('inventory.of', (ctx, args?: { entity?: string }): InventoryView => {
      const entity = args?.entity ?? PLAYER;
      const items = ctx.db.all<{ item_id: string; quantity: number }>('SELECT item_id, quantity FROM inventory_entries WHERE entity_id = ? ORDER BY item_id', [entity])
        .flatMap((r) => { const item = api.content.get('item', r.item_id); return item ? [{ item, quantity: r.quantity }] : []; });
      const eq = Object.fromEntries(Object.entries(equipped(ctx.db, entity)).flatMap(([s, id]) => { const d = api.content.get('item', id); return d ? [[s, d]] : []; }));
      const weight = weightOf(ctx, entity);
      const capacity = capacityOf(ctx, entity);
      return { copper: money(ctx.db, entity), items, equipment: eq, weight, capacity, encumbrance: encumbrance(weight, capacity).level };
    });
    api.query('inventory.item_names', (ctx) => ctx.content.list('item').map((i) => ({ id: i.id, name_key: i.name_key })));
    api.query('inventory.count', (ctx, a: { entity: string; item: string }) => count(ctx.db, a.entity, a.item));
    api.query('inventory.money', (ctx, a: { entity: string }) => money(ctx.db, a.entity));
    api.query('inventory.equipped', (ctx, a: { entity: string }) => equipped(ctx.db, a.entity));
    api.query('inventory.travel_multiplier', (ctx, a: { entity: string }) => encumbrance(weightOf(ctx, a.entity), capacityOf(ctx, a.entity)).travelMultiplier);
    api.query('inventory.temperature_tolerance', (ctx, a: { entity: string }) => {
      const t = { cold: 0, heat: 0 };
      for (const id of Object.values(equipped(ctx.db, a.entity))) {
        const tol = ctx.content.get('item', id)?.equipment?.temperature_tolerance;
        if (tol) { t.cold += tol.cold; t.heat += tol.heat; }
      }
      return t;
    });

    // ── module commands ──
    const moduleOnly = (ctx: CommandContext) => (ctx.source === 'player' ? 'Not a player action' : null);
    api.command({
      type: 'inventory.give', owner: 'inventory',
      schema: z.strictObject({ entity: z.string(), item: z.string(), quantity: positiveQty }),
      validate: (ctx, p) => moduleOnly(ctx) ?? (api.content.get('item', p.item) ? null : `Unknown item "${p.item}"`),
      execute(ctx, p) { give(ctx, p.entity, p.item, p.quantity); return { quantity: count(ctx.db, p.entity, p.item) }; },
    });
    api.command({
      type: 'inventory.take', owner: 'inventory',
      schema: z.strictObject({ entity: z.string(), item: z.string(), quantity: positiveQty }),
      validate: (ctx, p) => moduleOnly(ctx) ?? (count(ctx.db, p.entity, p.item) >= p.quantity ? null : 'Not enough of that item'),
      execute(ctx, p) { take(ctx, p.entity, p.item, p.quantity); return { quantity: count(ctx.db, p.entity, p.item) }; },
    });
    api.command({
      type: 'inventory.adjust_money', owner: 'inventory',
      schema: z.strictObject({ entity: z.string(), delta: z.number().int(), reason: z.string().min(1).max(80) }),
      validate: (ctx, p) => moduleOnly(ctx) ?? (money(ctx.db, p.entity) + p.delta >= 0 ? null : 'Not enough money'),
      execute: (ctx, p) => ({ copper: adjustMoney(ctx, p.entity, p.delta, p.reason) }),
    });

    // ── player commands ──
    api.command({
      type: 'inventory.use', owner: 'inventory',
      schema: z.strictObject({ item: z.string() }),
      validate(ctx, p) {
        const def = api.content.get('item', p.item);
        if (!def?.consumable) return 'That cannot be used';
        return count(ctx.db, PLAYER, p.item) > 0 ? null : 'You do not have that';
      },
      execute(ctx, p) {
        const c = api.content.get('item', p.item)!.consumable!;
        take(ctx, PLAYER, p.item, 1);
        if (c.minutes > 0) ctx.dispatch('clock.advance', { minutes: c.minutes, reason: `use:${p.item}` });
        for (const [need, delta] of Object.entries(c.need_deltas)) {
          if (ctx.query<{ id: string }[]>('needs.of', { entity: PLAYER }).some((n) => n.id === need)) ctx.dispatch('needs.adjust', { entity: PLAYER, need, delta, reason: p.item });
        }
        for (const cond of c.remove_conditions) if (ctx.hasCommand('conditions.remove')) ctx.dispatch('conditions.remove', { entity: PLAYER, condition: cond });
        let healed = 0;
        if (c.heal && ctx.hasCommand('character.heal')) healed = ctx.dispatch<{ healed: number }>('character.heal', { entity: PLAYER, dice: c.heal }).healed;
        ctx.emit({ type: 'inventory.item_used', payload: { entity: PLAYER, item: p.item }, entityIds: [PLAYER, p.item] });
        return { used: p.item, healed };
      },
    });
    api.command({
      type: 'inventory.equip', owner: 'inventory',
      schema: z.strictObject({ item: z.string() }),
      validate(ctx, p) {
        if (!api.content.get('item', p.item)?.equipment) return 'That cannot be equipped';
        return count(ctx.db, PLAYER, p.item) > 0 ? null : 'You do not have that';
      },
      execute(ctx, p) { equip(ctx, PLAYER, p.item); return { equipment: equipped(ctx.db, PLAYER) }; },
    });
    api.command({
      type: 'inventory.unequip', owner: 'inventory',
      schema: z.strictObject({ slot: z.string() }),
      validate: (ctx, p) => (equipped(ctx.db, PLAYER)[p.slot] ? null : 'Nothing is equipped there'),
      execute(ctx, p) {
        const id = equipped(ctx.db, PLAYER)[p.slot]!;
        ctx.db.run('DELETE FROM equipment WHERE entity_id = ? AND slot = ?', [PLAYER, p.slot]);
        give(ctx, PLAYER, id, 1);
        return { equipment: equipped(ctx.db, PLAYER) };
      },
    });
    api.command({
      type: 'inventory.discard', owner: 'inventory',
      schema: z.strictObject({ item: z.string(), quantity: positiveQty }),
      validate: (ctx, p) => (api.content.get('item', p.item)?.bound ? 'inventory.bound' : count(ctx.db, PLAYER, p.item) >= p.quantity ? null : 'You do not have that many'),
      execute(ctx, p) { take(ctx, PLAYER, p.item, p.quantity); return { quantity: count(ctx.db, PLAYER, p.item) }; },
    });

    // A new character arrives with their background's purse and kit.
    api.on('character.created', (ctx, ev) => {
      const { entity, background } = ev.payload as { entity: string; background: string };
      const bg = api.content.get('background', background);
      if (!bg) return;
      if (bg.starting_money) adjustMoney(ctx, entity, bg.starting_money, 'starting purse');
      for (const s of bg.starting_items) {
        give(ctx, entity, s.item, s.quantity);
        const def = api.content.get('item', s.item);
        if (def?.equipment && !equipped(ctx.db, entity)[def.equipment.slot]) equip(ctx, entity, s.item);
      }
    });
  },

  verify(ctx) {
    const problems: string[] = [];
    for (const r of ctx.db.all<{ entity_id: string; item_id: string }>('SELECT entity_id, item_id FROM inventory_entries UNION ALL SELECT entity_id, item_id FROM equipment')) {
      if (!ctx.content.get('item', r.item_id)) problems.push(`${r.entity_id} carries unknown item ${r.item_id} (kept)`);
    }
    for (const r of ctx.db.all<{ entity_id: string; slot: string; item_id: string }>('SELECT * FROM equipment')) {
      const def = ctx.content.get('item', r.item_id);
      if (def && def.equipment?.slot !== r.slot) problems.push(`${r.entity_id}: ${r.item_id} equipped in the wrong slot ${r.slot}`);
    }
    return problems;
  },
};
