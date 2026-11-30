/**
 * Factions module — sole owner of the player's reputation with each faction
 * (GDD Part 17). Reputation runs −100…+100; a faction's `ranks` name the
 * standing. Members' first impressions of the player lean on it, shops whose
 * keeper belongs to a faction price by it, and stories read and change it.
 *
 * Commands  factions.adjust { faction, delta, reason }  (modules)
 * Queries   factions.reputation { faction }  factions.all  factions.of_npc { npc }  factions.standing { npc }
 * Events    factions.reputation_changed { faction, from, to, rank }
 */
import { z } from 'zod';
import type { FactionDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const value = (ctx: QueryContext, f: FactionDef) => ctx.db.get<{ value: number }>('SELECT value FROM reputation WHERE faction_id = ?', [f.id])?.value ?? f.initial;
export const rankOf = (f: FactionDef, v: number) => [...f.ranks].sort((a, b) => b.min - a.min).find((r) => v >= r.min) ?? f.ranks[f.ranks.length - 1]!;

function seed(ctx: CommandContext): void {
  for (const f of ctx.content.list('faction')) ctx.db.run('INSERT INTO reputation (faction_id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT DO NOTHING', [f.id, f.initial, ctx.worldMinute()]);
}

export const factionsModule: GameModule = {
  id: 'factions',
  dependsOn: ['clock'],
  ownsTables: ['reputation'],
  install(api) {
    api.query('factions.reputation', (ctx, a: { faction: string }) => { const f = api.content.get('faction', a.faction); return f ? value(ctx, f) : 0; });
    api.query('factions.all', (ctx) => api.content.list('faction').map((f) => { const v = value(ctx, f); return { id: f.id, name_key: f.name_key, description_key: f.description_key, value: Math.round(v), rank_key: rankOf(f, v).name_key }; }));
    api.query('factions.of_npc', (_ctx, a: { npc: string }) => api.content.list('faction').filter((f) => f.members.includes(a.npc)).map((f) => f.id));
    /** The player's best and worst standing among an NPC's factions (−100…100), 0 if none. */
    api.query('factions.standing', (ctx, a: { npc: string }) => {
      const vs = api.content.list('faction').filter((f) => f.members.includes(a.npc)).map((f) => value(ctx, f));
      return vs.length ? vs.reduce((n, v) => n + v, 0) / vs.length : 0;
    });
    api.command({
      type: 'factions.adjust', owner: 'factions',
      schema: z.strictObject({ faction: z.string(), delta: z.number().min(-200).max(200), reason: z.string().min(1).max(80) }),
      validate: (ctx, p) => (ctx.source === 'player' ? 'Not a player action' : api.content.get('faction', p.faction) ? null : `Unknown faction "${p.faction}"`),
      execute(ctx, p) {
        const f = api.content.get('faction', p.faction)!;
        const from = value(ctx, f);
        const to = Math.max(-100, Math.min(100, Math.round((from + p.delta) * 100) / 100));
        ctx.db.run('INSERT INTO reputation (faction_id, value, updated_at) VALUES (?, ?, ?) ON CONFLICT(faction_id) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at', [f.id, to, ctx.worldMinute()]);
        const before = rankOf(f, from).name_key, after = rankOf(f, to).name_key;
        ctx.emit({ type: 'factions.reputation_changed', payload: { faction: f.id, from, to, rank: after, rankChanged: before !== after }, entityIds: ['player', f.id] });
        return { value: to, rank_key: after };
      },
    });
  },
  initialize: (ctx) => seed(ctx),
  onLoad: (ctx) => seed(ctx),
};
