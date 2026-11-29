/**
 * Utility AI for NPC free will (GDD Part 8.3) — pure, so it can be tested and
 * reasoned about without a world.
 *
 * At the start of every schedule block an NPC weighs what the schedule
 * suggests against what it needs and who it is. Obligations (work, classes,
 * sleep) and routines (meals, washing) are kept unless a need is critical;
 * free time is decided by score:
 *
 *   follow the schedule   1 + 0.1·discipline
 *   eat                   when hungry: 1.6 + how hungry
 *   rest                  when worn out: 1.5 + how tired
 *   seek company          how lonely + 0.2·sociability (+ friends nearby)
 *   pursue an interest    0.7 + 0.15·curiosity
 *
 * each with a little noise (so the same person does not do the same thing
 * every day), a travel penalty (an hour's walk costs a point) and a weather
 * penalty for places open to rain and cold (`Place.penalty`): on a foul
 * afternoon an outdoor plan loses to staying in.
 */
export interface Personality { sociability: number; warmth: number; curiosity: number; discipline: number; boldness: number }
export type NeedSnapshot = Record<string, { value: number; state: 'ok' | 'low' | 'critical' }>;
export type PlanReason = 'schedule' | 'hungry' | 'exhausted' | 'tired' | 'lonely' | 'friend' | 'interest' | 'shelter';
export interface Plan { location: string; activity: string; reason: PlanReason }
export interface Place { location: string; minutes: number; /** Discomfort of being there now (weather), in score points. */ penalty?: number }

export interface Intents { meal: string; sleep: string; rest: string; socialize: string; leisure: string }

export interface PlanInput {
  suggested: { location: string; activity: string; penalty?: number };
  role: 'obligation' | 'routine' | 'free';
  personality: Personality;
  needs: NeedSnapshot;
  home: Place;
  food: Place[];
  /** Where friends are right now (awake, reachable). */
  friends: Place[];
  /** Public gathering places. */
  gatherings: Place[];
  /** Places matching the NPC's interests. */
  interests: Place[];
  intents: Intents;
  /** Uniform 0–1 draws from the NPC stream. */
  noise: () => number;
}

const travel = (p: Place) => p.minutes / 60 + (p.penalty ?? 0);
const nearest = (ps: Place[]) => [...ps].sort((a, b) => a.minutes - b.minutes || a.location.localeCompare(b.location))[0];

export function choosePlan(i: PlanInput): Plan {
  const need = (id: string) => i.needs[id];
  const hunger = need('need.hunger');
  const sleep = need('need.sleep');
  const energy = need('need.energy');
  const social = need('need.social');
  const food = nearest(i.food) ?? i.home;

  // Critical needs override anything.
  if (sleep?.state === 'critical' && i.suggested.activity !== i.intents.sleep) return { location: i.home.location, activity: i.intents.sleep, reason: 'exhausted' };
  if (hunger?.state === 'critical' && i.suggested.activity !== i.intents.meal) return { location: food.location, activity: i.intents.meal, reason: 'hungry' };
  if (i.role !== 'free') return { location: i.suggested.location, activity: i.suggested.activity, reason: 'schedule' };

  const options: { plan: Plan; score: number }[] = [];
  const add = (plan: Plan, score: number) => options.push({ plan, score: score + i.noise() * 0.3 });
  const { penalty: weather = 0, ...suggested } = i.suggested;
  add({ ...suggested, reason: 'schedule' }, 1 + 0.1 * i.personality.discipline + (suggested.activity === i.intents.socialize && social ? (100 - social.value) / 80 : 0) - weather);
  // Foul weather where the schedule says to be: staying in is an option.
  if (weather > 0.3 && suggested.location !== i.home.location) add({ location: i.home.location, activity: i.intents.leisure, reason: 'shelter' }, 0.9 - travel(i.home));
  if (hunger && hunger.state !== 'ok') add({ location: food.location, activity: i.intents.meal, reason: 'hungry' }, 1.6 + (50 - hunger.value) / 25 - travel(food));
  if (energy && energy.state !== 'ok') add({ location: i.home.location, activity: i.intents.rest, reason: 'tired' }, 1.5 + (40 - energy.value) / 25 - travel(i.home));
  if (social) {
    const lonely = (100 - social.value) / 60 + 0.2 * i.personality.sociability;
    const friend = nearest(i.friends);
    if (friend) add({ location: friend.location, activity: i.intents.socialize, reason: 'friend' }, lonely + 0.4 - travel(friend));
    const gathering = nearest(i.gatherings);
    if (gathering) add({ location: gathering.location, activity: i.intents.socialize, reason: 'lonely' }, lonely - travel(gathering));
  }
  if (i.interests.length) {
    const pick = [...i.interests].sort((a, b) => a.location.localeCompare(b.location))[Math.floor(i.noise() * i.interests.length)]!;
    add({ location: pick.location, activity: i.intents.leisure, reason: 'interest' }, 0.7 + 0.15 * i.personality.curiosity - travel(pick));
  }
  options.sort((a, b) => b.score - a.score);
  return options[0]!.plan;
}
