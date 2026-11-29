/**
 * Memory module — sole owner of event memories (GDD Part 8.4).
 *
 * A memory: owner, when, type, subject (who it is about), where, importance
 * (0–10), valence (−5…+5), a text key with params, persistence. `lasting`
 * memories stay; `fading` ones lose one point of importance every few days
 * and are forgotten at zero. Each owner keeps at most MAX_PER_OWNER, the least
 * important forgotten first. Memories learned from others record their source
 * (gossip lineage), so the same story is not heard twice from the same telling.
 *
 * Commands  memory.record { owner, type, subject?, location?, importance, valence, text_key, params?, persistence, source_memory?, source_entity? }  (modules)
 * Queries   memory.of { owner, subject?, limit? }  memory.count_since { owner, subject, types, since }
 *           memory.strongest { owner, subject }  memory.opinion { owner, subject }  memory.heard { owner, source_memory }
 */
import { z } from 'zod';
import { metrics } from '../../core/calendar';
import type { CalendarDef } from '../../content/schema';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

export const MAX_PER_OWNER = 200;
const FADE_EVERY_DAYS = 3;

export interface Memory {
  memory_id: string; owner_id: string; created_at: number; type: string; subject_id: string | null; location_id: string | null;
  importance: number; valence: number; text_key: string; params: Record<string, string | number>; persistence: 'lasting' | 'fading';
  source_memory: string | null; source_entity: string | null;
}
type Row = Omit<Memory, 'params'> & { params: string };
const parse = (r: Row): Memory => ({ ...r, params: JSON.parse(r.params) as Memory['params'] });

function forgetOverflow(ctx: CommandContext, owner: string): void {
  const n = ctx.db.get<{ n: number }>('SELECT count(*) AS n FROM memories WHERE owner_id = ?', [owner])!.n;
  if (n <= MAX_PER_OWNER) return;
  ctx.db.run(`DELETE FROM memories WHERE memory_id IN (
    SELECT memory_id FROM memories WHERE owner_id = ? ORDER BY (persistence = 'lasting'), importance, created_at LIMIT ?)`, [owner, n - MAX_PER_OWNER]);
}

export const memoryModule: GameModule = {
  id: 'memory',
  dependsOn: ['clock'],
  ownsTables: ['memories'],
  install(api) {
    api.query('memory.of', (ctx, a: { owner: string; subject?: string; limit?: number }) =>
      (a.subject
        ? ctx.db.all<Row>('SELECT * FROM memories WHERE owner_id = ? AND subject_id = ? ORDER BY created_at DESC, memory_id DESC LIMIT ?', [a.owner, a.subject, a.limit ?? 50])
        : ctx.db.all<Row>('SELECT * FROM memories WHERE owner_id = ? ORDER BY created_at DESC, memory_id DESC LIMIT ?', [a.owner, a.limit ?? 50])).map(parse));
    api.query('memory.count_since', (ctx, a: { owner: string; subject: string; types: string[]; since: number }) =>
      ctx.db.get<{ n: number }>(`SELECT count(*) AS n FROM memories WHERE owner_id = ? AND subject_id = ? AND created_at >= ? AND type IN (${a.types.map(() => '?').join(',') || "''"})`,
        [a.owner, a.subject, a.since, ...a.types])!.n);
    api.query('memory.strongest', (ctx, a: { owner: string; subject: string }) => {
      const r = ctx.db.get<Row>('SELECT * FROM memories WHERE owner_id = ? AND subject_id = ? ORDER BY importance DESC, created_at DESC LIMIT 1', [a.owner, a.subject]);
      return r ? parse(r) : null;
    });
    /** Importance-weighted feeling about a subject, from −5 to +5. */
    api.query('memory.opinion', (ctx, a: { owner: string; subject: string }) => {
      const r = ctx.db.get<{ w: number | null; s: number | null }>('SELECT sum(importance) AS w, sum(importance * valence) AS s FROM memories WHERE owner_id = ? AND subject_id = ?', [a.owner, a.subject]);
      return r && r.w ? (r.s ?? 0) / r.w : 0;
    });
    api.query('memory.heard', (ctx, a: { owner: string; source_memory: string }) =>
      !!ctx.db.get('SELECT 1 AS x FROM memories WHERE owner_id = ? AND (memory_id = ? OR source_memory = ?)', [a.owner, a.source_memory, a.source_memory]));

    api.command({
      type: 'memory.record', owner: 'memory', unlogged: true,
      schema: z.strictObject({
        owner: z.string(), type: z.string().regex(/^[a-z][a-z0-9_.]*$/), subject: z.string().optional(), location: z.string().optional(),
        importance: z.number().int().min(0).max(10), valence: z.number().int().min(-5).max(5), text_key: z.string(),
        params: z.record(z.string(), z.union([z.string(), z.number()])).default({}), persistence: z.enum(['lasting', 'fading']),
        source_memory: z.string().optional(), source_entity: z.string().optional(),
      }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) {
        const id = ctx.nextId('mem');
        ctx.db.run(`INSERT INTO memories (memory_id, owner_id, created_at, type, subject_id, location_id, importance, valence, text_key, params, persistence, source_memory, source_entity)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [id, p.owner, ctx.worldMinute(), p.type, p.subject ?? null, p.location ?? null, p.importance, p.valence, p.text_key, JSON.stringify(p.params), p.persistence, p.source_memory ?? null, p.source_entity ?? null]);
        forgetOverflow(ctx, p.owner);
        if (p.importance >= 6) ctx.emit({ type: 'memory.formed', payload: { owner: p.owner, memory: id, type: p.type, subject: p.subject ?? null }, entityIds: [p.owner] });
        return { memory: id };
      },
    });

    // Fading: every FADE_EVERY_DAYS days, fading memories lose a point; at zero they are forgotten.
    api.on('time.advanced', (ctx, ev) => {
      const { from, to } = ev.payload as { from: number; to: number };
      const day = metrics(ctx.query<CalendarDef>('clock.calendar')).minutesPerDay * FADE_EVERY_DAYS;
      const steps = Math.floor(to / day) - Math.floor(from / day);
      if (steps <= 0) return;
      ctx.db.run("UPDATE memories SET importance = MAX(0, importance - ?) WHERE persistence = 'fading'", [steps]);
      ctx.db.run("DELETE FROM memories WHERE persistence = 'fading' AND importance = 0");
    }, { order: 70 });
  },
  verify(ctx: QueryContext) {
    const over = ctx.db.all<{ owner_id: string; n: number }>('SELECT owner_id, count(*) AS n FROM memories GROUP BY owner_id HAVING n > ?', [MAX_PER_OWNER]);
    return over.map((o) => `${o.owner_id} holds ${o.n} memories (cap ${MAX_PER_OWNER})`);
  },
};
