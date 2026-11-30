/**
 * Wellbeing module — the player's stress (DoL-style pressure, without the cruelty).
 * Sole owner of `wellbeing`.
 *
 * Stress runs 0–100 and starts at 25. Life moves it: failed exams, fees falling
 * due, losing a job or a fight, eviction, heartbreak, going hungry or sleepless
 * push it up; passing, sleep, time with friends, dates, evenings with a partner,
 * rest and play bring it down. Left alone it drifts back toward 25.
 * At 70 the player is *strained* (−1 to checks), at 90 *overwhelmed* (−2, tiring
 * faster) — conditions that lift as stress falls. Stories read it (`stress`
 * condition) and move it (`stress` effect), so events can answer a bad week.
 *
 * Commands  wellbeing.adjust { delta, reason }   (modules, stories)
 * Queries   wellbeing.state → { stress, band }
 * Events    wellbeing.band_changed { from, to }
 */
import { z } from 'zod';
import type { CommandContext, GameModule, QueryContext } from '../../runtime';

const PLAYER = 'player';
const BASE = 25;
export const BANDS = [{ id: 'calm', from: 0 }, { id: 'uneasy', from: 40 }, { id: 'strained', from: 70 }, { id: 'overwhelmed', from: 90 }] as const;
const CONDITIONS: Record<string, string | undefined> = { strained: 'condition.strained', overwhelmed: 'condition.overwhelmed' };
const band = (stress: number) => [...BANDS].reverse().find((b) => stress >= b.from)!.id;
const read = (ctx: QueryContext) => ctx.db.get<{ stress: number }>('SELECT stress FROM wellbeing WHERE entity_id = ?', [PLAYER])?.stress ?? BASE;

function set(ctx: CommandContext, stress: number, reason: string): void {
  const before = read(ctx);
  const next = Math.round(Math.max(0, Math.min(100, stress)) * 100) / 100;
  ctx.db.run('INSERT INTO wellbeing (entity_id, stress, updated_at) VALUES (?, ?, ?) ON CONFLICT(entity_id) DO UPDATE SET stress = excluded.stress, updated_at = excluded.updated_at', [PLAYER, next, ctx.worldMinute()]);
  const from = band(before), to = band(next);
  if (from === to) return;
  for (const [b, cond] of Object.entries(CONDITIONS)) {
    if (!cond || !ctx.content.get('condition', cond)) continue;
    if (b === to) ctx.dispatch('conditions.apply', { entity: PLAYER, condition: cond, source: 'wellbeing' });
    else ctx.dispatch('conditions.remove', { entity: PLAYER, condition: cond });
  }
  ctx.emit({ type: 'wellbeing.band_changed', payload: { from, to, reason }, entityIds: [PLAYER] });
}
const adjust = (ctx: CommandContext, delta: number, reason: string) => { if (delta) set(ctx, read(ctx) + delta, reason); };

export const wellbeingModule: GameModule = {
  id: 'wellbeing',
  dependsOn: ['character', 'needs', 'activities', 'conditions'],
  ownsTables: ['wellbeing'],

  install(api) {
    api.query('wellbeing.state', (ctx) => { const s = read(ctx); return { stress: Math.round(s), band: band(s) }; });
    api.command({
      type: 'wellbeing.adjust', owner: 'wellbeing', unlogged: true,
      schema: z.strictObject({ delta: z.number().min(-100).max(100), reason: z.string().min(1).max(80) }),
      validate: (ctx) => (ctx.source === 'player' ? 'Not a player action' : null),
      execute(ctx, p) { adjust(ctx, p.delta, p.reason); return { stress: read(ctx) }; },
    });

    // What happens to the player moves it.
    const on = (type: string, delta: (p: Record<string, unknown>) => number) =>
      api.on(type, (ctx, ev) => { if (!ctx.query('character.sheet')) return; adjust(ctx, delta((ev.payload ?? {}) as Record<string, unknown>), type); }, { order: 85 });
    on('academy.exam_taken', (p) => (p['passed'] ? -8 : 12));
    on('academy.term_ended', (p) => 5 * ((p['failed'] as unknown[] | undefined)?.length ?? 0));
    on('academy.tuition_due', (p) => (Number(p['due']) > 0 ? 6 : p['scholarship'] === 'bursary' ? 0 : -4)); // a scholarship is a relief; the first-term bursary is just how it starts
    on('work.dismissed', () => 15);
    on('work.hired', () => -3);
    on('housing.evicted', () => 20);
    on('combat.ended', (p) => (p['result'] === 'lost' ? 12 : p['result'] === 'won' ? -3 : 4));
    on('romance.changed', (p) => ({ courting: -6, dating: -8, partners: -10, ended: 15 } as Record<string, number>)[String(p['to'])] ?? 0);
    on('romance.declined', () => 3);
    on('romance.date', () => -6);
    on('romance.together', () => -10);
    on('social.interacted', (p) => (p['action'] === 'rude' ? 2 : ['chat', 'gift', 'compliment'].includes(String(p['action'])) ? -1 : 0));
    on('quests.completed', () => -4);
    on('quests.failed', () => 8);

    // Hour by hour: sleep, play and company ease it; critical needs grind it up; otherwise it drifts home.
    api.on('time.advanced', (ctx, ev) => {
      if (!ctx.query('character.sheet')) return;
      const { from, to } = ev.payload as { from: number; to: number };
      const hours = (to - from) / 60;
      if (hours <= 0) return;
      const act = ctx.query<{ activityId: string } | null>('activities.current', { entity: PLAYER })?.activityId ?? '';
      const needs = ctx.query<{ state: string; enabled: boolean }[]>('needs.values', { entity: PLAYER });
      const critical = needs.filter((n) => n.enabled && n.state === 'critical').length;
      const easing = act === 'activity.sleep' ? 1.5 : ['activity.rest', 'activity.npc.leisure', 'activity.date', 'activity.npc.socialize'].includes(act) ? 1 : 0;
      const s = read(ctx);
      const drift = (BASE - s) * Math.min(1, 0.02 * hours);
      adjust(ctx, drift - easing * hours + 1.5 * critical * hours, 'hours');
    }, { order: 86 });
  },

  verify(ctx) {
    const s = ctx.db.get<{ stress: number }>('SELECT stress FROM wellbeing WHERE entity_id = ?', [PLAYER])?.stress;
    return s !== undefined && (s < 0 || s > 100 || !Number.isFinite(s)) ? [`stress is ${s}`] : [];
  },
};
