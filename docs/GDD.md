# Game Design Document — ARCANA: THE LIVING ACADEMY

The authoritative full design brief is the **Master Development Prompt**
(Parts 0–30). This document records the design as it is *realised in the
build* and the canon decided so far. It is not a copy of the brief.

## Pillars (from the brief)

1. The world exists independently of the player.
2. Interconnected systems over isolated features; nothing decorative pretends
   to be gameplay.
3. No mandatory playstyle — study, romance, adventure, trade, quiet life.
4. Every significant action has traceable consequences (action log, events,
   memories).
5. Offline-first, mobile-first, menu-driven.
6. Built to be modded and to grow for years.

## Canon established in Phase 0

All names live in content string tables (`content/core/strings`) and can be
changed without code changes.

| Item | en | zh-Hant |
|---|---|---|
| Game | ARCANA — The Living Academy | ARCANA — 活著的學院 |
| World | Elyndra | 艾琳德拉 |
| University | Aetherion Academy | 以太里昂學院 |
| Main storyline | The Fracture of Ether | 以太裂隙 |
| Calendar | Reckoning of the Mended Sky (era "MS") | 癒天紀年 |

**Calendar** (`calendar.elyndra_mended_sky`): 24-hour day, 60-minute hour,
7-day week — Lumenday, Tideday, Thornday, Emberday, Veilday, Stoneday,
Hearthday — and four 30-day seasons — Kindling, Highsun, Emberfall,
Stillfrost — giving a 120-day year. The era counts from the mending that
followed the Fracture; world minute 0 is midnight at the start of 1 Kindling,
1247 MS. A four-year academic programme spans 480 days.

**Opening preset** (`world_preset.aetherion_first_term`): the world begins at
06:00 on Lumenday, 1 Kindling 1247 MS, at the Lantern Gate.

**Geography (Phase 1.1).** Aetherion Academy crowns the Spindle, a basalt
headland above Lake Veyra; the lake town of Lowmere lies at its foot, joined
to the academy by the 412-step Cliff Stair.

| Region | Locations (walking minutes between neighbours) |
|---|---|
| Aetherion Grounds | Lantern Gate —6— The Concourse; the Concourse links Hall of Convocation (4), Meridian Lecture Wing (5), The Long Refectory (5), The Vellum Library (6), The Warding Yard (7), Wren House (8); Library —9— Lecture Wing —6— The Glass Gardens; Refectory —5— Wren House —1— Wren House Common Room |
| Lowmere | The Cliff Stair —10— Tidewell Square; the Square links Market Row (4), The Drowned Lantern (3), Veyra Lakeshore (9) |
| Between | Lantern Gate —20— The Cliff Stair |

## Needs balance (Phase 1.2)

100 = satisfied. Idle decay per hour at 1× pace: Nourishment 5, Hydration 6.5,
Rest 4.25, Energy 2, Hygiene 2. Low at 35/35/30/30/30, critical at 12/12/10/10/10.
Tuned so that a normal day — up at 06:00, three meals, to bed around 22:00 —
ends with Rest *low*, not critical; a full night's sleep from *low* takes
about 7–9 hours. Walking costs an extra 10 Energy and 3 Hydration per hour.
Verified by a 30-day simulated routine that never reaches *critical*
(`tests/integration/life.test.ts`). The first version of these numbers failed
that test (Rest reached critical every night) and was retuned.

Critical needs currently have no mechanical consequence beyond the warning:
health, check penalties and collapse arrive with Phase 2 (KNOWN_ISSUES K12).

## Weather (Phase 1.3)

Both regions share the **Veyra Highlands** climate but are simulated
independently — the lake town can be fogged in while the headland is clear.
Four weather periods per day; weather persists with probability 0.6.

| Season | Mean °C | Day-to-day ± | Day/night ± | Typical |
|---|---|---|---|---|
| Kindling | 11 | 4 | 5 | clear / overcast, spring rain, lake fog |
| Highsun | 21 | 4 | 6 | mostly clear, summer storms |
| Emberfall | 10 | 4 | 4 | overcast, fog, rain |
| Stillfrost | −1 | 5 | 3 | snow, overcast; rain only above freezing |

Travel: lake fog ×1.25, rain ×1.3, snow ×1.5, storm ×1.8 on legs touching an
outdoor place. Exposure outdoors: rain −2, snow −3, storm −6 Energy per hour.
Temperature bands (outdoors and under cover): freezing (< 0 °C) −5 Energy,
cold (0–8) −2 Energy, mild (8–22), warm (22–28) −1.5 Hydration, hot (≥ 28)
−4 Hydration −1.5 Energy. Story preset switches exposure off.

**Aether glimmer** is rare (weight 1 in every season): drifting motes of
light, the sky "remembering the Fracture". It currently has no mechanical
effect; it is reserved for the magic system (Phase 2+) and the main story.

## Residents (Phase 1.4)

Ordinary residents and staff — not the romance cast (Phase 8). Names are
hidden from the player until introductions exist (Phase 3).

| NPC | Role | Home | Routine (workdays) |
|---|---|---|---|
| Maren Tallow, 46 | day porter | Net Lane, Lowmere | Gatehouse 06–14, lunch at the Drowned Lantern, evenings there |
| Hollis Brann, 58 | night porter | Porters' Cottages | Gatehouse 22–06, sleeps by day |
| Ysolde Varrick, 61 · *important* | housemistress | Wren House | Wren House rounds, meals in the Refectory |
| Tamsin Orrel, 39 | Refectory cook | Porters' Cottages | kitchen 06–20 with breaks |
| Peregrine Lusk, 72 | archivist | Vellum Library | the stacks; Glass Gardens on Hearthday |
| Ines Calloway, 44 | keeper of the Drowned Lantern | the tavern | serves 12–02 |
| Bram Kettering, 33 | fishmonger | Net Lane | lakeshore at dawn, Market Row 06–12 |
| Liesl Amaranth, 19 · *important* | second-year prefect | Wren House | lectures, library, practice yard; Lowmere on Hearthday |
| Joss Wendell, 18 | first-year | Wren House | lectures, Glass Gardens; Market Row on Hearthday |

All NPCs are adults with explicitly stated adult status. New places: the
Gatehouse (indoor, beside the Lantern Gate), Porters' Cottages, Net Lane.

## Peoples of Elyndra (Phase 2.1)

| People | Strengths | Costs | Lifespan / player age |
|---|---|---|---|
| Human | — (no weaknesses either) | — | ~80 / 18–70 |
| Veyl, lake and fjord folk | cold +6 °C, +1 WIS, +1 CON | heat −3 °C, thirst ×1.3, −1 STR | ~140 / 20–120 |
| Ashkin, ember-blooded | heat +8 °C, sleep ×0.9, +1 STR, +1 CON | cold −4 °C, hunger ×1.25, −1 WIS | ~90 / 18–75 |
| Aethari, born near Fracture sites | sleep ×0.8, +1 INT, +1 CHA | energy ×1.15, −1 CON | ~300 / 25–280 |

Backgrounds: Scholar's Ward, Lowmere Born, Travelling Players, Borderland
Ranger's Daughter, Apothecary's Apprentice, Minor Nobility.

Practice: Vellum Library (Research, History; 07–22), Warding Yard (Unarmed
Combat drills; 06–21), Glass Gardens (Magical Biology; 08–18).

## Combat and economy (Phase 2.2–2.3)

* **Shops**: Bram's fish stall (Market Row, workdays 06–12), the Drowned
  Lantern's bar (12–02), Fenwick's Outfitters (Market Row, 08–12 and 13–18
  on workdays; buys gear and hides at 40%). The Refectory stays free.
* **Danger**: the Veyra Lakeshore between 20:00 and 05:00 (35% per arrival):
  a mire lurker. Defeat without permanent death: you wake three hours later on
  a bench by the Tidewell, purse lighter, battered.
* **Training**: the warding construct in the Warding Yard — non-lethal,
  a quarter of the experience.
* **Level-1 balance** (ADR-0010): construct ≈23% for an armed scholar, ≈98%
  for a duelist; lurker ≈43% for a duelist, ≈65% armoured, ≈2% for a scholar.

## Magic (Phase 10)

**Source.** Aether seeps into Elyndra through the seam of the Mended Sky — thicker
at the Moonwell and in the Glass Gardens (places tagged `aether`) and in the
sky-weather called an *aether glimmer*.

**Channel and capacity.** Every person has a *wellspring*: 4 + 2 per level + 2 ×
the best of INT/WIS/CHA modifiers, plus a focus (wand, staff, mantle). It refills
about 1 an hour awake and 3 asleep, doubled where aether is thick. Emptying it
leaves the caster *spent* (−1 to checks, tiring faster) until a quarter returns.

**Construction and activation.** A spell is a shape. Casting is a check with the
discipline's attribute and skill against the spell's DC (place +2, hindering
weather −2, focus +n, conditions apply). Critical success: full strength, double
dice. Success: full. Partial: half strength; held conditions do not take.
Failure: nothing, half the mana lost. Critical failure: nothing, full mana and
extra burnt, and *backlash* (damage, often aether burn).

**Maintenance and interference.** Spells held by *concentration* are one at a
time; a new one ends the old, and taking damage calls for a CON check (DC 10 or
half the damage). Targets may *resist* (d20 + their level against the caster's
save DC: 8 + attribute + skill + focus): damage halves, conditions fail.

**Disciplines** (content; mods add more): Arcane Theory (bolts, wards, light),
Elemental Magic (fire and frost; weather matters), Healing (mending, purging,
rest), Illusion (veils and fears), Rune Magic (glyphs that hold), Enchantment
(edges and steady hands), Summoning (a familiar for the fight; needs an aether
mote), Necromancy (drains life; *corrupting* — at 5 corruption the caster bears a
grave pallor; it fades one a week). The academy does not teach necromancy.

**Learning.** Classes (attending the first session teaches the introductory
spells; passing the exam the next), books (study: a check and an hour and a half
or more; needs the skill at level − 1 and any spell it builds on), mentors
(Seren: fire; Lysande: mending), research (ward glyphs, moonpetals), and loot
(the Grey Codex from the Hollow Warden).

## Realised systems (0.15.0)

| System | State |
|---|---|
| Time, calendar, flags, rules | Implemented; rule presets; romance and content settings |
| Needs, activities, weather | Implemented; Veyra Highlands climate; exposure; aether glimmer |
| Character creation, D20, skills | 4 peoples, 6 backgrounds, point buy or presets, 36 skills, transparent checks, practice and instruction |
| Items, shops, economy | 100+ items, 8 shops by keeper schedule, supply- and reputation-driven prices, NPC customers |
| Conditions, combat | Persistent and combat conditions; turn-based fights; companions; summons; spells; rescue or permanent death |
| Magic | 8 disciplines, 17 spells, wellspring, concentration, resistance, backlash, corruption, books, foci, course-taught spells |
| NPCs | 18 people with schedules, free will, needs, memories, relationships, gossip, NPC–NPC romance; four simulation levels |
| Story | Dialogue, events, quests, chronicle; first week, main story Acts I–II, 3 side quests, 12 romance routes |
| Academy | 9 courses, exams, clubs, research, qualifications (no year levels) |
| Life | Jobs, missed shifts, rented and owned homes, households, cooking, crafting, alchemy, farming, gathering |
| World | 3 regions + 2 dungeons (barrow, drowned undercroft), factions, ecosystems |
| Mods | `.arcmod` packages, manager, hooks, themes, languages, inspector, tools |
