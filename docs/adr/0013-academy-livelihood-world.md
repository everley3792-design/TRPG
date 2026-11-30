# ADR-0013 — Academy life, livelihoods and the wider world

Date: 2026-11-30 · Status: Accepted

**One owner per system, eight new modules.** `academy` (enrolments,
attendance, clubs, research), `work` (employment, the market stall),
`housing` (tenancies; storage is the inventory of `storage:<home>`),
`crafting` (no tables: recipes are content, learned recipes are knowledge),
`farming` (plots), `gathering` (no tables: harvests come out of `ecosystem`),
`factions` (reputation) and `ecosystem` (populations). Schema 10. Every
timed action goes through one new primitive, `activities.spend`: the
activity's need rates apply, time passes hour by hour, and a scene or a fight
stops it — the same rules for a class, a shift, a recipe, a fishing trip.

**Terms are seasons.** 30 days; enrolment until the last three (exam) days;
up to 8 credits. Classes meet in weekly slots at their place; attending runs
to the end of the slot, rolls participation and teaches by *instruction* —
the way past the self-study cap (closing K19). Arriving after half the slot
teaches but does not count as attendance. The exam (once, 08–18, two hours)
adds up to +6 for attendance; grades A–F by outcome and margin; courses not
examined fail at the turn of term. Grades move academy reputation.

**Work pays by the check.** A shift runs to the end of its window; pay is
wage × hours × 0.5–1.5 by outcome; performance accumulates and a run of bad
shifts gets you dismissed (no re-hire). Employers' regard and the job's
faction follow good work. The market stall (locations tagged
`market_stalls`, 08–13) sells your own goods at 0.7–1.5× value by a CHA
(Negotiation) check: the first business.

**Homes gate sleep.** `activity.requires_home` (sleep) needs a home of yours
where you stand; the Wren House bed is yours from the start; others are
rented weekly in advance, paid automatically from the purse when due, and
lost (with your stored things returned) when you cannot pay. A home's
`comfort` scales sleep's restorative rates (through the needs module's
exposure hook, like weather and conditions).

**Crafting, farming, gathering are content.** Recipes (station tags, inputs,
outputs, skill, DC, minutes, level; above level 0 they must be learned).
Crops (season, days, watering interval; rain waters outdoor plots; neglect or
season's end withers). Harvest tables (location tags, hours, tool, weighted
entries by season and skill, optionally drawn from a population).

**Ecosystems are logistic.** P += r·P·(1−P/K) − predation × predators × prey
share, daily; harvests and victories subtract; encounter chance and harvest
weights scale with the population's share. Measured: an overfished perch
stock recovers in about ten days; removing wolves lets deer approach capacity.

**Factions colour everything they touch.** Reputation −100…100 with named
ranks; members' first impressions (+standing/10), shop prices (−10 %…+30 %)
and story conditions read it; exams, research, jobs, stalls and story choices
change it. Shop prices also rise up to 25 % as stock runs short.

**The wider world uses existing mechanisms.** The Thornwood is a region; the
First Barrow is a dungeon region of hidden locations discovered by story
effects (`discover`) as you solve its door, survive its wisps and read its
hall — no new routing rules. A story trigger `victory` (win encounter X)
completes the pattern. Main story Act I (*The Unfailing Lantern*) runs from
the library's hum through research, the Sealed Stacks, the Order of the
Lamp, the warden (reputation, persuasion, or culling wolves — measured by the
ecosystem), the barrow, to three endings that move three factions.

**Balance, measured** (`tests/simulation/combat-balance.test.ts`): lone wolf
55 % for a level-1 duelist, 8 % for a scholar; two wisps 38 % for an
armoured duelist; the Hollow Warden 3 % at level 1 (a boss — the Order's
words avoid the fight). First versions were 2 wolves (lost), wisps 0 %:
retuned before release.

**Performance.** Base walking minutes for NPC decisions are memoised in the
world module (`world.base_minutes`), which paid for the new modules: 3.0–3.2
ms per hourly tick with 11 NPCs (0.9.0: 2.7–3.1).
