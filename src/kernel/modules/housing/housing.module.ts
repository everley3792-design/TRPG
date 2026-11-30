/**
 * Housing module — where the player may sleep, and what it costs (GDD Part 12.3).
 * Sole owner of `tenancies`. The starting residence (the Wren House dormitory)
 * is the player's from the first day. Others are rented by the week: the first
 * week is paid on moving in, and each week after is taken from the purse on
 * the day it falls due — or the tenancy ends and anything stored there comes
 * back to the player.
 *
 * Sleeping needs a bed you have the right to (`activity.requires_home`); a
 * better bed restores more (`comfort` scales sleep's restorative rates). Each
 * home has storage (kilograms), kept as the inventory of `storage:<home>`.
 *
 * Homes with a `price` can be bought: owned homes pay no rent and are never
 * lost. A partner (romance) or close friend may be asked to live with the
 * player in a home the player rents or owns — a household: their "home" in
 * their schedule becomes the player's, and being home together is company.
 * They move out if the relationship sours or the home is lost.
 *
 * Commands  housing.rent / housing.buy / housing.leave { residence }  housing.invite_home { npc, residence }  housing.ask_to_leave { npc }  housing.store / housing.retrieve { residence, item, quantity }  (player)
 * Queries   housing.residences  housing.storage { residence }  housing.may_rest { entity? }  housing.need_rates { entity }
 * Events    housing.moved_in / housing.moved_out / housing.evicted { residence }  housing.rent_paid { residence, copper }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef, ResidenceDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const store = (r: string) => `storage:${r}`;
const day = (ctx: QueryContext) => metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay;
const week = (ctx: QueryContext) => day(ctx) * 7;
const here = (ctx: QueryContext, e = PLAYER) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const tenancy = (ctx: QueryContext, r: string) => ctx.db.get<{ status: string; paid_until: number | null; since: number; owned: number }>('SELECT status, paid_until, since, owned FROM tenancies WHERE residence_id = ?', [r]);
const household = (ctx: QueryContext) => ctx.db.all<{ npc_id: string; residence_id: string; since: number; shares_rent: number }>('SELECT npc_id, residence_id, since, shares_rent FROM households ORDER BY since, npc_id');
const active = (ctx: QueryContext, r: string) => tenancy(ctx, r)?.status === 'active';

function weightIn(ctx: QueryContext, r: string): number {
  const inv = ctx.query<{ items: { item: { weight: number }; quantity: number }[] }>('inventory.of', { entity: store(r) });
  return Math.round(inv.items.reduce((n, x) => n + x.item.weight * x.quantity, 0) * 100) / 100;
}

function seed(ctx: CommandContext): void {
  for (const r of ctx.content.list('residence').filter((x) => x.starting)) ctx.db.run("INSERT INTO tenancies (residence_id, status, since) VALUES (?, 'active', ?) ON CONFLICT DO NOTHING", [r.id, ctx.worldMinute()]);
}

function endTenancy(ctx: CommandContext, r: ResidenceDef, kind: 'moved_out' | 'evicted'): void {
  ctx.db.run("UPDATE tenancies SET status = 'ended', ended_at = ? WHERE residence_id = ?", [ctx.worldMinute(), r.id]);
  for (const h of household(ctx).filter((x) => x.residence_id === r.id)) moveOut(ctx, h.npc_id, 'home_lost');
  // Belongings come back with you.
  for (const x of ctx.query<{ items: { item: { id: string }; quantity: number }[] }>('inventory.of', { entity: store(r.id) }).items) {
    ctx.dispatch('inventory.take', { entity: store(r.id), item: x.item.id, quantity: x.quantity });
    ctx.dispatch('inventory.give', { entity: PLAYER, item: x.item.id, quantity: x.quantity });
  }
  ctx.emit({ type: `housing.${kind}`, payload: { residence: r.id }, entityIds: [PLAYER, r.id] });
}

function moveOut(ctx: CommandContext, npc: string, reason: string): void {
  ctx.db.run('DELETE FROM households WHERE npc_id = ?', [npc]);
  ctx.dispatch('relationships.tie', { a: PLAYER, b: npc, type: 'roommate', remove: true });
  ctx.emit({ type: 'housing.household_left', payload: { npc, reason }, entityIds: [PLAYER, npc] });
}

export const housingModule: GameModule = {
  id: 'housing',
  dependsOn: ['clock', 'world', 'inventory'],
  ownsTables: ['tenancies', 'households'],
  install(api) {
    const res = (id: string) => api.content.get('residence', id);

    api.query('housing.residences', (ctx) => api.content.list('residence').map((r) => {
      const t = tenancy(ctx, r.id);
      return { id: r.id, name_key: r.name_key, description_key: r.description_key, location: r.location, rent_per_week: r.rent_per_week, comfort: r.comfort,
        storage_kg: r.storage_kg, stored_kg: t?.status === 'active' ? weightIn(ctx, r.id) : 0, starting: r.starting, status: t?.status ?? null, paid_until: t?.paid_until ?? null, here: here(ctx) === r.location,
        price: r.price ?? null, owned: t?.status === 'active' && t.owned === 1, household: household(ctx).filter((h) => h.residence_id === r.id).map((h) => h.npc_id) };
    }));
    api.query('housing.household', (ctx) => household(ctx));
    /** Where an NPC who lives with the player now sleeps (null: their own home). */
    api.query('housing.home_of', (ctx, a: { npc: string }) => {
      const h = ctx.db.get<{ residence_id: string }>('SELECT residence_id FROM households WHERE npc_id = ?', [a.npc]);
      return h ? api.content.get('residence', h.residence_id)?.location ?? null : null;
    });
    api.query('housing.storage', (ctx, a: { residence: string }) => ctx.query('inventory.of', { entity: store(a.residence) }));
    /** May `entity` sleep where they stand? With the comfort of that bed. */
    api.query('housing.may_rest', (ctx, a?: { entity?: string }) => {
      const loc = here(ctx, a?.entity ?? PLAYER);
      const r = api.content.list('residence').find((x) => x.location === loc && active(ctx, x.id));
      return r ? { allowed: true, residence: r.id, comfort: r.comfort } : { allowed: false, residence: null, comfort: 1 };
    });
    /** Extra need rates from where the player sleeps: comfort scales sleep's restoration. */
    api.query('housing.need_rates', (ctx, a: { entity: string }) => {
      if (a.entity !== PLAYER) return {};
      const loc = here(ctx);
      const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: PLAYER })?.activityId;
      const def = act ? ctx.content.get('activity', act) : undefined;
      // Home together: company while both are there and awake.
      const company = household(ctx).some((h) => api.content.get('residence', h.residence_id)?.location === loc && here(ctx, h.npc_id) === loc
        && ctx.query<{ activityId: string } | null>('activities.current', { entity: h.npc_id })?.activityId !== 'activity.sleep') && !def?.requires_home;
      if (!def?.requires_home) return company ? { 'need.social': 6 } : {};
      const r = api.content.list('residence').find((x) => x.location === loc && active(ctx, x.id));
      if (!r || r.comfort === 1) return {};
      const out: Record<string, number> = {};
      for (const [k, v] of Object.entries(def.need_rates)) if (v > 0) out[k] = Math.round(v * (r.comfort - 1) * 100) / 100;
      return out;
    });

    const resArg = z.strictObject({ residence: z.string() });
    api.command({
      type: 'housing.rent', owner: 'housing', schema: resArg,
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r) return 'housing.no_such_home';
        if (active(ctx, r.id)) return 'housing.already_yours';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        return ctx.query<number>('inventory.money', { entity: PLAYER }) >= r.rent_per_week ? null : 'shops.cannot_afford';
      },
      execute(ctx, p) {
        const r = res(p.residence)!;
        if (r.rent_per_week) ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -r.rent_per_week, reason: `rent:${r.id}` });
        ctx.db.run("INSERT INTO tenancies (residence_id, status, since, paid_until) VALUES (?, 'active', ?, ?) ON CONFLICT(residence_id) DO UPDATE SET status = 'active', since = excluded.since, paid_until = excluded.paid_until, ended_at = NULL",
          [r.id, ctx.worldMinute(), r.rent_per_week ? ctx.worldMinute() + week(ctx) : null]);
        ctx.emit({ type: 'housing.moved_in', payload: { residence: r.id }, entityIds: [PLAYER, r.id] });
        return null;
      },
    });
    api.command({
      type: 'housing.buy', owner: 'housing', schema: resArg,
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r?.price) return 'housing.not_for_sale';
        if (tenancy(ctx, r.id)?.owned) return 'housing.already_yours';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        return ctx.query<number>('inventory.money', { entity: PLAYER }) >= r.price ? null : 'shops.cannot_afford';
      },
      execute(ctx, p) {
        const r = res(p.residence)!;
        ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -r.price!, reason: `buy:${r.id}` });
        ctx.db.run("INSERT INTO tenancies (residence_id, status, since, paid_until, owned) VALUES (?, 'active', ?, NULL, 1) ON CONFLICT(residence_id) DO UPDATE SET status = 'active', paid_until = NULL, owned = 1, ended_at = NULL",
          [r.id, ctx.worldMinute()]);
        ctx.emit({ type: 'housing.bought', payload: { residence: r.id, copper: r.price }, entityIds: [PLAYER, r.id] });
        return null;
      },
    });
    api.command({
      type: 'housing.invite_home', owner: 'housing', schema: z.strictObject({ npc: z.string(), residence: z.string() }),
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r || !active(ctx, r.id) || r.starting) return 'housing.needs_own_home';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        if (here(ctx, p.npc) !== r.location) return 'social.not_here';
        if (ctx.db.get('SELECT 1 AS x FROM households WHERE npc_id = ?', [p.npc])) return 'housing.already_living';
        const rel = ctx.query<{ stage: string; values: { affection: number; trust: number } }>('relationships.get', { from: p.npc, to: PLAYER });
        const romance = ctx.hasQuery('romance.state') ? ctx.query<string>('romance.state', { npc: p.npc }) : 'none';
        if (romance !== 'partners' && rel.stage !== 'close_friend') return 'housing.not_close_enough';
        return rel.values.affection >= 60 && rel.values.trust >= 50 ? null : 'housing.not_ready';
      },
      execute(ctx, p) {
        ctx.db.run('INSERT INTO households (npc_id, residence_id, since) VALUES (?, ?, ?)', [p.npc, p.residence, ctx.worldMinute()]);
        ctx.dispatch('memory.record', { owner: p.npc, type: 'player.home_together', subject: PLAYER, importance: 7, valence: 4, text_key: 'memory.npc.moved_in', params: { home: p.residence }, persistence: 'lasting' });
        ctx.emit({ type: 'housing.household_joined', payload: { npc: p.npc, residence: p.residence }, entityIds: [PLAYER, p.npc] });
        return null;
      },
    });
    /** A housemate: a friend who moves into a home you rent and pays half the rent. */
    api.command({
      type: 'housing.share', owner: 'housing', schema: z.strictObject({ npc: z.string(), residence: z.string() }),
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r || !active(ctx, r.id) || r.starting) return 'housing.needs_own_home';
        if (!r.rent_per_week || tenancy(ctx, r.id)?.owned) return 'housing.nothing_to_share';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        if (here(ctx, p.npc) !== r.location) return 'social.not_here';
        if (ctx.db.get('SELECT 1 AS x FROM households WHERE npc_id = ?', [p.npc])) return 'housing.already_living';
        if (household(ctx).some((h) => h.residence_id === r.id)) return 'housing.room_taken';
        const rel = ctx.query<{ stage: string; values: { affection: number; trust: number } }>('relationships.get', { from: p.npc, to: PLAYER });
        if (!['friend', 'close_friend'].includes(rel.stage)) return 'housing.not_close_enough';
        return rel.values.trust >= 30 ? null : 'housing.not_ready';
      },
      execute(ctx, p) {
        ctx.db.run('INSERT INTO households (npc_id, residence_id, since, shares_rent) VALUES (?, ?, ?, 1)', [p.npc, p.residence, ctx.worldMinute()]);
        ctx.dispatch('relationships.tie', { a: PLAYER, b: p.npc, type: 'roommate' });
        ctx.dispatch('memory.record', { owner: p.npc, type: 'player.housemate', subject: PLAYER, importance: 5, valence: 3, text_key: 'memory.npc.housemate', params: { home: p.residence }, persistence: 'lasting' });
        ctx.emit({ type: 'housing.household_joined', payload: { npc: p.npc, residence: p.residence, shares_rent: true }, entityIds: [PLAYER, p.npc] });
        return null;
      },
    });
    api.command({
      type: 'housing.ask_to_leave', owner: 'housing', schema: z.strictObject({ npc: z.string() }),
      validate: (ctx, p) => (ctx.db.get('SELECT 1 AS x FROM households WHERE npc_id = ?', [p.npc]) ? null : 'housing.not_living'),
      execute(ctx, p) {
        ctx.dispatch('relationships.adjust', { from: p.npc, to: PLAYER, deltas: { affection: -10, trust: -8 }, reason: 'asked_to_leave' });
        moveOut(ctx, p.npc, 'asked'); return null;
      },
    });
    api.command({
      type: 'housing.leave', owner: 'housing', schema: resArg,
      validate: (ctx, p) => (!active(ctx, p.residence) ? 'housing.not_yours' : res(p.residence)?.starting ? 'housing.keep_dorm' : tenancy(ctx, p.residence)?.owned ? 'housing.owned_home' : null),
      execute(ctx, p) { endTenancy(ctx, res(p.residence)!, 'moved_out'); return null; },
    });

    const moveArg = z.strictObject({ residence: z.string(), item: z.string(), quantity: z.number().int().min(1).max(99) });
    api.command({
      type: 'housing.store', owner: 'housing', schema: moveArg,
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r || !active(ctx, r.id)) return 'housing.not_yours';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        if (ctx.query<number>('inventory.count', { entity: PLAYER, item: p.item }) < p.quantity) return 'You do not have that many';
        const eq = Object.values(ctx.query<{ equipment: Record<string, { id: string }> }>('inventory.of', { entity: PLAYER }).equipment).some((i) => i.id === p.item);
        if (eq) return 'social.unequip_first';
        const w = (api.content.get('item', p.item)?.weight ?? 0) * p.quantity;
        return weightIn(ctx, r.id) + w <= r.storage_kg ? null : 'housing.storage_full';
      },
      execute(ctx, p) {
        ctx.dispatch('inventory.take', { entity: PLAYER, item: p.item, quantity: p.quantity });
        ctx.dispatch('inventory.give', { entity: store(p.residence), item: p.item, quantity: p.quantity });
        return { stored_kg: weightIn(ctx, p.residence) };
      },
    });
    api.command({
      type: 'housing.retrieve', owner: 'housing', schema: moveArg,
      validate(ctx, p) {
        const r = res(p.residence);
        if (!r || !active(ctx, r.id)) return 'housing.not_yours';
        if (here(ctx) !== r.location) return 'academy.wrong_place';
        return ctx.query<number>('inventory.count', { entity: store(r.id), item: p.item }) >= p.quantity ? null : 'You do not have that many';
      },
      execute(ctx, p) {
        ctx.dispatch('inventory.take', { entity: store(p.residence), item: p.item, quantity: p.quantity });
        ctx.dispatch('inventory.give', { entity: PLAYER, item: p.item, quantity: p.quantity });
        return { stored_kg: weightIn(ctx, p.residence) };
      },
    });

    // Rent falls due weekly; paid from the purse or the tenancy ends.
    api.on('time.day_started', (ctx) => {
      for (const t of ctx.db.all<{ residence_id: string; paid_until: number }>("SELECT residence_id, paid_until FROM tenancies WHERE status = 'active' AND paid_until IS NOT NULL AND paid_until <= ?", [ctx.worldMinute()])) {
        const r = res(t.residence_id);
        if (!r) continue;
        // A housemate pays their half.
        const share = household(ctx).some((h) => h.residence_id === r.id && h.shares_rent) ? Math.ceil(r.rent_per_week / 2) : r.rent_per_week;
        if (ctx.query<number>('inventory.money', { entity: PLAYER }) >= share) {
          ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -share, reason: `rent:${r.id}` });
          ctx.db.run('UPDATE tenancies SET paid_until = ? WHERE residence_id = ?', [t.paid_until + week(ctx), r.id]);
          ctx.emit({ type: 'housing.rent_paid', payload: { residence: r.id, copper: share, shared: share !== r.rent_per_week }, entityIds: [PLAYER, r.id] });
        } else endTenancy(ctx, r, 'evicted');
      }
      // A household lasts as long as the bond: estrangement or the end of a romance and they move out.
      for (const h of household(ctx)) {
        const rel = ctx.query<{ values: { affection: number } }>('relationships.get', { from: h.npc_id, to: PLAYER });
        const romance = ctx.hasQuery('romance.state') ? ctx.query<string>('romance.state', { npc: h.npc_id }) : 'none';
        if (rel.values.affection < 20 || romance === 'ended') moveOut(ctx, h.npc_id, 'estranged');
      }
    }, { order: 55 });
  },
  initialize: (ctx) => seed(ctx),
  onLoad: (ctx) => seed(ctx),
  verify(ctx) {
    return ctx.content.list('residence').filter((r) => r.starting).filter((r) => tenancy(ctx, r.id)?.status !== 'active').map((r) => `the starting home ${r.id} is not the player's`);
  },
};
