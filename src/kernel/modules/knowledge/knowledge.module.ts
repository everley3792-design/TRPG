/**
 * Knowledge module — sole owner of what entities know (GDD Part 18).
 * Keys are namespaced facts: `npc.name:<npc>`, `npc.likes:<npc>:<topic>`,
 * `npc.dislikes:<npc>:<topic>`. Systems check knowledge before revealing
 * anything (the player learns a name by being introduced, not by looking).
 *
 * Commands  knowledge.learn { entity, key, value? }  (modules)
 * Queries   knowledge.has { entity, key }  knowledge.list { entity, prefix }
 * Events    knowledge.learned { entity, key }
 */
import { z } from 'zod';
import type { GameModule } from '../../runtime';

export const knowledgeModule: GameModule = {
  id: 'knowledge',
  dependsOn: ['clock'],
  ownsTables: ['knowledge'],
  install(api) {
    api.query('knowledge.has', (ctx, a: { entity: string; key: string }) =>
      !!ctx.db.get('SELECT 1 AS x FROM knowledge WHERE entity_id = ? AND key = ?', [a.entity, a.key]));
    api.query('knowledge.list', (ctx, a: { entity: string; prefix: string }) =>
      ctx.db.all<{ key: string; value: string | null }>("SELECT key, value FROM knowledge WHERE entity_id = ? AND key LIKE ? ESCAPE '\\' ORDER BY key", [a.entity, `${a.prefix.replace(/[\\%_]/g, (c) => `\\${c}`)}%`]));
    api.command({
      type: 'knowledge.learn', owner: 'knowledge', unlogged: true,
      schema: z.strictObject({ entity: z.string(), key: z.string().min(1).max(200), value: z.string().max(500).optional() }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) {
        ctx.db.run('INSERT INTO knowledge (entity_id, key, value, learned_at) VALUES (?, ?, ?, ?) ON CONFLICT(entity_id, key) DO UPDATE SET value = excluded.value', [p.entity, p.key, p.value ?? null, ctx.worldMinute()]);
        const fresh = ctx.db.changes() > 0;
        ctx.emit({ type: 'knowledge.learned', payload: { entity: p.entity, key: p.key }, entityIds: [p.entity], dedupeKey: `knows:${p.entity}:${p.key}` });
        return { fresh };
      },
    });
  },
};
