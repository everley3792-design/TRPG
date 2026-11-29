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
06:00 on Lumenday, 1 Kindling 1247 MS.

## Realised systems

| System | State |
|---|---|
| World time & calendar | Implemented (authoritative clock, boundary events) |
| World flags | Implemented (declared, typed, owned) |
| Everything else in Parts 4–18 | Planned — see ROADMAP.md |
