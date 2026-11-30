/**
 * Pure evaluation of story conditions against a `Resolver` — the module
 * supplies one backed by queries; tests supply plain objects.
 */
import { CONTENT_LEVELS, type Condition } from '../../content/story-schema';

export interface Resolver {
  flag(id: string): boolean | number | string;
  quest(id: string): { status: 'inactive' | 'active' | 'completed' | 'failed'; stage: string | null };
  regard(npc: string): { values: Record<'affection' | 'trust' | 'respect' | 'familiarity' | 'attraction', number>; stage: string };
  knows(key: string): boolean;
  itemCount(item: string): number;
  money(): number;
  hour(): number;
  weekday(): string;
  /** Days since the world began. */
  day(): number;
  location(): string | null;
  region(): string | null;
  present(npc: string): boolean;
  visits(location: string): number;
  skill(id: string): number;
  attribute(id: string): number;
  need(id: string): number | null;
  seen(key: string): number;
  /** Minutes since it last happened (null if never). */
  sinceSeen(key: string): number | null;
  minutesPerDay(): number;
  reputation(faction: string): number;
  courseStatus(course: string): 'enrolled' | 'passed' | 'failed' | null;
  holdsJob(job: string): boolean;
  inClub(club: string): boolean;
  researched(id: string): boolean;
  population(id: string): number;
  party(): string[];
  romanceState(npc: string): string;
  romanceReady(npc: string, step: string): boolean;
  contentLevel(): (typeof CONTENT_LEVELS)[number];
  isPrivate(): boolean;
  stress(): number;
}

const within = (v: number, c: { gte?: number | undefined; lte?: number | undefined }) => (c.gte === undefined || v >= c.gte) && (c.lte === undefined || v <= c.lte);

export function evaluate(c: Condition, r: Resolver): boolean {
  if ('all' in c) return c.all.every((x) => evaluate(x, r));
  if ('any' in c) return c.any.some((x) => evaluate(x, r));
  if ('not' in c) return !evaluate(c.not, r);
  if ('flag' in c) {
    const v = r.flag(c.flag);
    if (c.eq !== undefined && v !== c.eq) return false;
    if (c.gte !== undefined || c.lte !== undefined) return typeof v === 'number' && within(v, c);
    return c.eq !== undefined || v === true;
  }
  if ('quest' in c) {
    const q = r.quest(c.quest);
    if (c.status && !c.status.includes(q.status)) return false;
    if (c.stage !== undefined && !(q.status === 'active' && q.stage === c.stage)) return false;
    return true;
  }
  if ('regard' in c) {
    const g = r.regard(c.regard.npc);
    if (c.regard.stage && !(c.regard.stage as string[]).includes(g.stage)) return false;
    return within(g.values[c.regard.variable ?? 'affection'], c.regard);
  }
  if ('knows' in c) return r.knows(c.knows);
  if ('item' in c) return r.itemCount(c.item) >= (c.count ?? 1);
  if ('money' in c) return r.money() >= c.money;
  if ('hours' in c) {
    const [from, to] = c.hours;
    const h = r.hour();
    return from <= to ? h >= from && h < to : h >= from || h < to;
  }
  if ('weekday' in c) return c.weekday.includes(r.weekday());
  if ('day' in c) return within(r.day(), c.day);
  if ('at' in c) return r.location() === c.at;
  if ('in_region' in c) return r.region() === c.in_region;
  if ('present' in c) return r.present(c.present);
  if ('visited' in c) return r.visits(c.visited) > 0;
  if ('skill' in c) return r.skill(c.skill) >= c.level;
  if ('attribute' in c) return r.attribute(c.attribute) >= c.score;
  if ('need' in c) { const v = r.need(c.need); return v !== null && within(v, c); }
  if ('reputation' in c) return within(r.reputation(c.reputation.faction), c.reputation);
  if ('course' in c) { const s = r.courseStatus(c.course.id); return s !== null && c.course.status.includes(s); }
  if ('job' in c) return r.holdsJob(c.job);
  if ('club' in c) return r.inClub(c.club);
  if ('research' in c) return r.researched(c.research);
  if ('population' in c) return within(r.population(c.population.id), c.population);
  if ('party' in c) { const p = r.party(); return (c.party.npc === undefined || p.includes(c.party.npc)) && p.length >= (c.party.gte ?? 0); }
  if ('romance' in c) return c.romance.state.includes(r.romanceState(c.romance.npc) as never);
  if ('romance_ready' in c) return r.romanceReady(c.romance_ready.npc, c.romance_ready.step);
  if ('content' in c) return CONTENT_LEVELS.indexOf(r.contentLevel()) >= CONTENT_LEVELS.indexOf(c.content);
  if ('private' in c) return r.isPrivate();
  if ('stress' in c) { const s = r.stress(); return (c.stress.gte === undefined || s >= c.stress.gte) && (c.stress.lte === undefined || s <= c.stress.lte); }
  if ('money_lte' in c) return r.money() <= c.money_lte;
  if ('seen' in c) {
    if (r.seen(c.seen) < (c.count ?? 1)) return false;
    if (c.within_days === undefined) return true;
    const since = r.sinceSeen(c.seen);
    return since !== null && since < c.within_days * r.minutesPerDay();
  }
  return false;
}
