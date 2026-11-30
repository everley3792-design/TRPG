/**
 * Party module — companions (GDD Part 10.6). Sole owner of `party_members`.
 *
 * A friend who can fight (content `npc.combat`) may be asked along: they must
 * be present, awake, off duty, and think well enough of the player — a
 * friend, or someone the player is seeing. At most MAX_PARTY. Companions
 * travel with the player (placed wherever the player arrives), set their
 * schedule aside, fight beside the player as allies, and go home when
 * dismissed — or when they are exhausted or starving, or the friendship sours.
 *
 * Commands  party.invite / party.dismiss { npc }   (player)   party.join / party.leave { npc, reason }   (modules, stories)
 * Queries   party.members  party.view  party.can_fight { npc }
 * Events    party.joined / party.left { npc, reason }
 */
import { z } from 'zod';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
export const MAX_PARTY = 2;
const COMPANION_ACTIVITY = 'activity.npc.companion';
const members = (ctx: QueryContext) => ctx.db.all<{ npc_id: string }>('SELECT npc_id FROM party_members ORDER BY joined_at, npc_id').map((r) => r.npc_id);
const where = (ctx: QueryContext, e: string) => ctx.query<{ locationId: string } | null>('world.location_of', { entity: e })?.locationId ?? null;
const activityOf = (ctx: QueryContext, e: string) => ctx.query<{ activityId: string } | null>('activities.current', { entity: e })?.activityId ?? null;

function willing(ctx: QueryContext, npc: string): string | null {
  const r = ctx.query<{ stage: string; values: { affection: number } }>('relationships.get', { from: npc, to: PLAYER });
  const romance = ctx.hasQuery('romance.state') ? ctx.query<string>('romance.state', { npc }) : 'none';
  if (!['friend', 'close_friend'].includes(r.stage) && !['dating', 'partners'].includes(romance)) return 'party.not_close';
  const act = activityOf(ctx, npc);
  if (act === 'activity.sleep') return 'social.asleep';
  if (act && ctx.content.get('activity', act)?.npc_role === 'obligation') return 'party.working';
  return null;
}

function join(ctx: CommandContext, npc: string, reason: string): void {
  ctx.db.run('INSERT INTO party_members (npc_id, joined_at) VALUES (?, ?) ON CONFLICT DO NOTHING', [npc, ctx.worldMinute()]);
  const here = where(ctx, PLAYER);
  if (here && where(ctx, npc) !== here) ctx.dispatch('world.place', { entity: npc, location: here });
  if (ctx.content.get('activity', COMPANION_ACTIVITY)) ctx.dispatch('activities.set', { entity: npc, activity: COMPANION_ACTIVITY });
  ctx.emit({ type: 'party.joined', payload: { npc, reason }, entityIds: [PLAYER, npc] });
}
function leave(ctx: CommandContext, npc: string, reason: string): void {
  ctx.db.run('DELETE FROM party_members WHERE npc_id = ?', [npc]);
  ctx.emit({ type: 'party.left', payload: { npc, reason }, entityIds: [PLAYER, npc] });
}

export const partyModule: GameModule = {
  id: 'party',
  dependsOn: ['world', 'relationships', 'activities'],
  ownsTables: ['party_members'],
  install(api) {
    api.query('party.members', (ctx) => members(ctx));
    api.query('party.can_fight', (_ctx, a: { npc: string }) => !!api.content.get('npc', a.npc)?.combat);
    api.query('party.view', (ctx) => members(ctx).map((id) => {
      const npc = api.content.get('npc', id);
      return { id, name_key: npc?.name_key ?? id, combat: npc?.combat ?? null };
    }));
    const npcArg = z.strictObject({ npc: z.string() });
    api.command({
      type: 'party.invite', owner: 'party', schema: npcArg,
      validate(ctx, p) {
        const npc = api.content.get('npc', p.npc);
        if (!npc) return 'social.unknown_person';
        if (!npc.combat) return 'party.not_a_fighter';
        if (members(ctx).includes(p.npc)) return 'party.already';
        if (members(ctx).length >= MAX_PARTY) return 'party.full';
        if (where(ctx, p.npc) !== where(ctx, PLAYER)) return 'social.not_here';
        return willing(ctx, p.npc);
      },
      execute(ctx, p) { join(ctx, p.npc, 'invited'); return { members: members(ctx) }; },
    });
    api.command({
      type: 'party.dismiss', owner: 'party', schema: npcArg,
      validate: (ctx, p) => (members(ctx).includes(p.npc) ? null : 'party.not_member'),
      execute(ctx, p) { leave(ctx, p.npc, 'dismissed'); return { members: members(ctx) }; },
    });
    const sysArg = z.strictObject({ npc: z.string(), reason: z.string().min(1).max(60) });
    api.command({
      type: 'party.join', owner: 'party', schema: sysArg,
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : !api.content.get('npc', p.npc) ? 'social.unknown_person' : members(ctx).length >= MAX_PARTY && !members(ctx).includes(p.npc) ? 'party.full' : null),
      execute(ctx, p) { join(ctx, p.npc, p.reason); return null; },
    });
    api.command({
      type: 'party.leave', owner: 'party', schema: sysArg,
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) { if (members(ctx).includes(p.npc)) leave(ctx, p.npc, p.reason); return null; },
    });
    // Companions go where the player goes.
    api.on('world.entity_moved', (ctx, ev) => {
      const { entity, to } = ev.payload as { entity: string; to: string };
      if (entity !== PLAYER) return;
      for (const m of members(ctx)) if (where(ctx, m) !== to) ctx.dispatch('world.place', { entity: m, location: to });
    }, { order: 20 });
    // Tired, hungry or estranged companions go home.
    api.on('time.advanced', (ctx) => {
      for (const m of members(ctx)) {
        const critical = ctx.query<{ state: string; enabled: boolean }[]>('needs.values', { entity: m }).some((n) => n.enabled && n.state === 'critical');
        const r = ctx.query<{ values: { affection: number } }>('relationships.get', { from: m, to: PLAYER });
        if (critical) leave(ctx, m, 'worn_out');
        else if (r.values.affection < 10) leave(ctx, m, 'estranged');
      }
    }, { order: 33 });
  },
};
