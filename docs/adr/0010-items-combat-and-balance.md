# ADR-0010 — Items, conditions, combat and level-1 balance

Date: 2026-11-29 · Status: Accepted

**Items and money.** Money is one integer (copper) per entity; currencies
(copper 1, silver 10, gold 100, aether crystal 1000) only format it. Items are
stackable counts; equipping moves one unit into a slot (main hand, off hand,
body, cloak). Weight over carrying capacity (10 + 2.5 × STR kg) slows travel
×1.5, over twice capacity ×2.5. Equipment can add cold/heat tolerance.

**Shops** open only while their keeper NPC stands at the shop (schedules
decide opening hours). Stock restocks daily toward its listed quantity; buying
back is limited by a daily float. Nothing resets arbitrarily.

**Conditions.** Persistent conditions live in `entity_conditions` (expiry,
hourly damage, hourly saves); combat-only ones live in the combat state.
Need-driven conditions (`from_needs`) make critical needs matter: hunger or
thirst → weakness (−2 checks), sleep or energy → exhaustion (−3 checks).
Conditions that only make sense with spellcasting (silence, magical
suppression, concentration disruption) are deferred to the magic system.

**Gates.** Modules may veto player commands (`api.gate`): an active fight
allows only `combat.*`; death allows nothing.

**Combat.** Initiative order; the player acts on their turn (or the same AI
acts for them in auto mode). Attacks are checks against AC (+4 defending)
using the ADR-0009 bands: critical doubles damage dice, partial grazes for
half. Manoeuvres spend stamina (power strike: −2 to hit, +1 die; second wind:
heal 1d8 + CON). Fights take six seconds per round of world time. Ambushes
fire on arrival and stop a journey at that stop. Defeat follows the rules:
non-lethal fights end at 0 HP harmlessly; lethal ones rescue the player
(3 hours later, at a set place, 10% of their purse gone, `battered`) unless
the new-game-only `rule.combat.permadeath` is on, in which case the character
dies and every action is refused.

**Balance decisions (measured, then fixed).** A 200-fight soak and a win-rate
sweep across builds showed a scholar could never beat even the *training*
construct (0%, even armed). Causes and fixes:
1. Negative attribute modifiers reduced damage, doubly punishing weak
   characters → attributes add to damage but never subtract.
2. The construct resisted piercing (useless to dagger users) and hit hard →
   it is a padded training device: no resistances but poison, +2, 1d4, 12 HP.
3. Auto-play used power strike regardless of hit chance → only when the
   reduced chance is still ≥ 50%; it flees when nearly beaten with no healing.
Resulting level-1 win rates (60 fixed seeds each), now a CI regression test
(`tests/simulation/combat-balance.test.ts`): construct — scholar with dagger
≈23%, duelist with short sword ≈98%; mire lurker — duelist ≈43%, armoured
duelist ≈65%, scholar ≈2%. The lakeshore at night is meant to be dangerous.

**Not yet.** MP is not shown or used until spells exist; parties, ranged
positioning and NPC combatants are later phases.
