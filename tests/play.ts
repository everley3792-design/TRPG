/** Helpers for tests that play the game as a player would (answering scenes, fighting, walking, waiting). */
import type { ConversationView } from '../src/kernel/modules/story/story.module';
import type { GameSession } from '../src/kernel/session';
import { ok } from './helpers';

export const L = (id: string) => `location.${id}`;
export const where = (s: GameSession, id: string) => s.query<{ locationId: string } | null>('world.location_of', { entity: id })?.locationId;
export const active = (s: GameSession) => s.query<ConversationView | null>('story.active');

/** Say `pick` if offered, else the first available choice; continue; leave at the end. Fights are auto-played. */
export function play(s: GameSession, pick: string[] = []): string[] {
  const said: string[] = [];
  for (let guard = 0; guard < 400; guard++) {
    if (s.query('combat.active')) { ok(s.dispatch('combat.act', { action: 'auto' })); continue; }
    const v = active(s);
    if (!v) return said;
    const open = v.choices.filter((c) => c.available);
    const choice = open.find((c) => pick.includes(c.id)) ?? open[0];
    if (choice) { said.push(choice.id); ok(s.dispatch('story.choose', { choice: choice.id })); }
    else if (v.canContinue) ok(s.dispatch('story.continue', {}));
    else ok(s.dispatch('story.leave', {}));
  }
  throw new Error('conversation did not end');
}
/** Let time pass hour by hour, answering any scene that comes up. */
export function advance(s: GameSession, minutes: number): void {
  for (let left = minutes; left > 0; left -= 60) { play(s); ok(s.dispatch('clock.advance', { minutes: Math.min(60, left), reason: 't' })); }
  play(s);
}
/** Advance to the next time the clock shows `hour`:00 (today or tomorrow). */
export function until(s: GameSession, hour: number): void {
  const n = s.query<{ hour: number; minute: number }>('clock.now');
  const mins = (((hour - n.hour + 24) % 24) * 60 - n.minute + 1440) % 1440;
  if (mins) advance(s, mins);
}
export function travel(s: GameSession, to: string): void {
  for (let i = 0; i < 4 && where(s, 'player') !== L(to); i++) { const r = s.dispatch('world.travel', { to: L(to) }); play(s); if (!r.ok) throw new Error(`travel to ${to}: ${r.error.message}`); }
}
/** Go to wherever `npc` is and wait for them to be awake. */
export function meet(s: GameSession, npc: string): void {
  for (let i = 0; i < 72; i++) {
    play(s);
    if (where(s, npc) !== where(s, 'player')) { s.dispatch('world.travel', { to: where(s, npc)! }); play(s); }
    const act = s.query<{ activityId: string } | null>('activities.current', { entity: npc })?.activityId;
    if (where(s, npc) === where(s, 'player') && act !== 'activity.sleep' && act !== 'activity.travel.walk') return;
    advance(s, 60);
  }
  throw new Error(`could not find ${npc}`);
}
/** System-side setup (what a story or another module would do). */
export const sys = (s: GameSession, type: string, payload: unknown) => ok(s.runtime.dispatch(type, payload, { source: 'system' }));
