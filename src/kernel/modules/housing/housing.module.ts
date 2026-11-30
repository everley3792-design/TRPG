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
 * Commands  housing.rent / housing.leave { residence }  housing.store / housing.retrieve { residence, item, quantity }  (player)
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
const tenancy = (ctx: QueryContext, r: string) => ctx.db.get<{ status: string; paid_until: number | null; since: number }>('SELECT status, paid_until, since FROM tenancies WHERE residence_id = ?', [r]);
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
  // Belongings come back with you.
  for (const x of ctx.query<{ items: { item: { id: string }; quantity: number }[] }>('inventory.of', { entity: store(r.id) }).items) {
    ctx.dispatch('inventory.take', { entity: store(r.id), item: x.item.id, quantity: x.quantity });
    ctx.dispatch('inventory.give', { entity: PLAYER, item: x.item.id, quantity: x.quantity });
  }
  ctx.emit({ type: `housing.${kind}`, payload: { residence: r.id }, entityIds: [PLAYER, r.id] });
}

export const housingModule: GameModule = {
  id: 'housing',
  dependsOn: ['clock', 'world', 'inventory'],
  ownsTables: ['tenancies'],
  install(api) {
    const res = (id: string) => api.content.get('residence', id);

    api.query('housing.residences', (ctx) => api.content.list('residence').map((r) => {
      const t = tenancy(ctx, r.id);
      return { id: r.id, name_key: r.name_key, description_key: r.description_key, location: r.location, rent_per_week: r.rent_per_week, comfort: r.comfort,
        storage_kg: r.storage_kg, stored_kg: t?.status === 'active' ? weightIn(ctx, r.id) : 0, starting: r.starting, status: t?.status ?? null, paid_until: t?.paid_until ?? null, here: here(ctx) === r.location };
    }));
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
      const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: PLAYER })?.activityId;
      const def = act ? ctx.content.get('activity', act) : undefined;
      if (!def?.requires_home) return {};
      const loc = here(ctx);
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
      type: 'housing.leave', owner: 'housing', schema: resArg,
      validate: (ctx, p) => (!active(ctx, p.residence) ? 'housing.not_yours' : res(p.residence)?.starting ? 'housing.keep_dorm' : null),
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
        if (ctx.query<number>('inventory.money', { entity: PLAYER }) >= r.rent_per_week) {
          ctx.dispatch('inventory.adjust_money', { entity: PLAYER, delta: -r.rent_per_week, reason: `rent:${r.id}` });
          ctx.db.run('UPDATE tenancies SET paid_until = ? WHERE residence_id = ?', [t.paid_until + week(ctx), r.id]);
          ctx.emit({ type: 'housing.rent_paid', payload: { residence: r.id, copper: r.rent_per_week }, entityIds: [PLAYER, r.id] });
        } else endTenancy(ctx, r, 'evicted');
      }
    }, { order: 55 });
  },
  initialize: (ctx) => seed(ctx),
  onLoad: (ctx) => seed(ctx),
  verify(ctx) {
    return ctx.content.list('residence').filter((r) => r.starting).filter((r) => tenancy(ctx, r.id)?.status !== 'active').map((r) => `the starting home ${r.id} is not the player's`);
  },
};
