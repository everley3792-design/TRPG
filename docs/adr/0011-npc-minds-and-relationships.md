# ADR-0011 — NPC minds: free will, memory, relationships, social life

Date: 2026-11-29 · Status: Accepted

**Ownership.** Four new owners, so no module writes another's state:
`knowledge` (what an entity knows — the player learns a name by being
introduced, a like by hearing it), `memory` (structured event memories),
`relationships` (directed, multi-variable regard plus the social-tie graph),
and `social`, which owns no tables and acts only through the other three,
`needs` and `inventory`. Free will lives in `npcs` because it decides that
module's own state (the plan for the current block).

**Relationships are directed and per variable.** `from → to` has affection,
trust, respect and familiarity, each −100…+100 and independent. Storage is
one row per variable, so the romance variables of Phase 8 (attraction,
romantic interest, comfort…) arrive as new names, not a migration. The
*stage* (stranger → first meeting → acquaintance → friend → close friend;
dislike, enmity) is derived, never stored. The player sees only a qualitative
attitude, never numbers.

**Free will is a utility function at block start**, pure (`npcs/utility.ts`)
and unit-tested. Content marks each NPC activity's role: `obligation` (work,
classes, sleep) and `routine` (meals, washing) are kept unless a need is
critical; `free` blocks are decided by score — keep the schedule (discipline),
eat, rest, seek friends or a gathering place (loneliness, sociability), follow
an interest (curiosity) — minus travel time, plus small noise from the `npc`
stream. Deciding only at block start keeps the cost proportional to blocks,
not ticks; the stored plan is reused when an NPC is promoted mid-block, so
nobody teleports away when the player walks in.

**NPC ↔ NPC relationships are mean-reverting.** A first version fed current
feeling back into each conversation; in a 30-day run three pairs ran to
−90…−100 and there were 37 quarrels. Now each talk moves affection 8 % of the
way towards a *set point* (compatibility of interests and values, warmth,
social ties) plus noise. Quarrels need a bad moment for both, a bold
participant, and a week's cooldown. Measured over 30 days: extremes −15…+40,
five quarrels, 26 stage changes. Background drift is `quiet` (no
`relationships.changed` event per talk); stage changes always emit.

**Memory.** Importance 0–10, valence −5…+5, `lasting` or `fading` (−1
importance every three days; forgotten at zero), at most 200 per owner (least
important fading memories forgotten first). Memories record their source, so
gossip has lineage: a story is never heard twice by the same person, loses one
point of importance and one of valence with each telling, and colours a
stranger's first impression of the player (`memory.opinion`).

**Player actions take time and a D20 check** (CHA + Persuasion) where
persuasion is involved; interests and dislikes change both the DC and the
effect, and are learned by talking. Kindness on the same day is worth
1, ⅔, ½, ⅖ …; unkindness is never discounted. Gifts: two per person per day.

**Consequences.** Social need (`need.social`, rule `rule.needs.social`)
decays faster for sociable NPCs (needs.integrate `multipliers`).
`needs.adjust` on an abstract entity no longer moves its integration
timeline (a latent bug that Phase 3 would have triggered). Cost, same
harness, 30 days of hourly ticks with ten NPCs: 0.7.0 1.85–2.14 ms/tick,
0.8.0 2.65–3.06 ms/tick, of which the social pass is ≈0.5–0.7 ms. Level-3
NPCs are integrated before a block only when it is free time (profiling
showed the unconditional version at 10 % of tick time); free will reads
needs through the cheap `needs.values` query.
