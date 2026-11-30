# ADR-0014 — Companions, homes, and romance by consent

Date: 2026-11-30 · Status: Accepted

**Two new owners, schema 11.** `party` owns `party_members`; `romance` owns
`romances`. `housing` gains `households` and an `owned` column on
`tenancies`; `work` gains `missed` on `employment`; `academy` gains
`qualifications`. Old saves upgrade through migration 0011 and load
unchanged (fixtures v0.1.0 → v0.12.0 pass with the new build).

**Companions are NPCs, not copies.** A companion is the NPC herself, with
an activity (`activity.npc.companion`, an obligation) that takes her off her
schedule. She is placed where the player arrives, her needs keep running,
and she goes home when one becomes critical or her affection drops below 10.
In a fight she is an `ally` combatant built from her content `combat` block;
she targets the weakest enemy; enemies pick among the player and allies by
weakness. Fighting together raises trust, affection and familiarity and
leaves a lasting memory. Only friends (or someone the player is seeing)
follow, never while working; at most two.

**A household is where an NPC sleeps.** `housing.home_of` is the single
answer to "where is her home", used by the NPC module's schedules. Moving in
needs a home of your own (not the dormitory) and partners or a close friend
with affection ≥ 60 and trust ≥ 50; a household dissolves on eviction,
estrangement or the end of a romance. Owned homes pay no rent and cannot be
given up.

**Romance: she decides, and the game never offers a way around her answer.**
- *Who:* only content that says `romance.open`, only adults (checked at load
  and in `verify`), never someone with authority over the player. The world
  rule `rule.romance.enabled` and the content level `rule.romance.content`
  (none / affectionate / romantic / mature) gate everything.
- *Steps:* noticed (derived from her attraction and familiarity, never
  stored) → courting → dating → partners. Each step has thresholds on *her*
  regard (affection, attraction, trust, familiarity), dates and time,
  scaled by her pace (slow ×1.3, steady ×1, quick ×0.8; a `slow` boundary
  +0.15).
- *Asking:* close to ready → "not yet" (3 days); far → "no" (14 days; a
  first "no" is the `declined` state, during which flirting is refused). The
  player loses nothing for asking. When she asks first (rule
  `npc_initiative`), declining costs nothing and she will not ask again for
  30 days.
- *Boundaries* are enforced by the kernel, not by text: `not_at_work`,
  `private` (no one else awake in the room; sleeping neighbours on a housing
  street are behind their own doors), `slow`.
- *Exclusivity:* exclusive partners lose trust daily while the player is
  seeing anyone else, remember it, and end it below trust 15.
- *What the player sees* is qualitative (distant / warming / close / ready),
  never her numbers.
- *Mature* intimacy is a fade to black, at night, in private, between
  partners, when she is willing (energy and affection); "not tonight" holds
  for the night.

**Scenes take the step; the kernel decides.** Romance dialogues use the
new `branches` on a choice: the same line ("I'd like to see more of you")
leads to her yes or her not-yet depending on `romance_ready`, and only the yes
node carries the `romance` effect. `romance.step` re-checks that she is
available, that the content level allows the step and that it follows the
current state; her readiness is the scene's job (`romance_ready`), and a pack
that skips that guard is a content bug the core routes avoid.

**NPCs fall for each other too.** On each quarrel-free conversation,
attraction drifts toward a set point from a chemistry value fixed per pair
*per world* (hashed with the world seed) plus compatibility. When both are
drawn, fond and familiar enough, they become partners (a `partner` tie,
memories, a chronicle line); partners part if fondness collapses. Someone
drawn to or seeing the player is not looking elsewhere, so the player's
chance is never taken away unseen. An NPC partnered with another NPC is
`taken` for the player.

**Measured, not assumed.** Act II boss tuned from 0–3 % to 33 % (level 4,
one companion) / 47 % (level 5); choir 70 %. NPC couples: 2 of 6 sampled
worlds within 90 days. Tick cost with 18 NPCs 4.3–4.6 ms (linear).
