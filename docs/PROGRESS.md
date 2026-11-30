# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** Phases 0–10 delivered; first year (0.16.0); visual overhaul (0.17.0). Open: device verification (TODO #1), Act III, year levels (KNOWN_ISSUES)
* **Version:** 0.17.0 · **Save schema:** 14 · **Save format:** 1
* **Last updated:** 2026-11-30

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
`rules`, `needs`, `activities`, `weather`, `npcs` (schedules, itineraries,
four simulation levels, need integration), `character` (incl. vitals and levels), `dice`, `inventory`, `shops`,
`conditions`, `combat`, `knowledge`, `memory`, `relationships`, `social`
(NPC free will in `npcs`), `story` (dialogue, events, quests, chronicle), `factions`, `ecosystem`, `academy`, `work`, `housing`, `crafting`, `farming`, `gathering`, `party`, `romance`, `hooks`, `magic` (spellbook, combat casting), `wellbeing` (stress), tuition, housemates, scene compiler, random events, letter and title cards, mod manager (`mods/`), mods/inspector screens, themes, content analysis, mod tools, person "Between you" panel, allies in combat, academy/recipes/home screens, region tabs, person, people, dialogue, journal and settings screens, save export/import, character creation and sheet, inventory, combat
and death screens, dice card, location screen with region map, needs and
actions, new-world (preset) and World Rules screens, save fixtures for 0.1.0–0.17.0, design system (semantic tokens, icon set, components), HUD, bottom navigation and More sheet, notice history, haptics, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-30)
`npm run check`: typecheck clean · 294/294 tests passed · content valid. `npm run android:apk` (0.14.0): BUILD SUCCESSFUL.
0.13.0 headless Chromium (en, zh-TW): the person screen's "Between you" panel (state, warmth, boundaries, flirt refused at work with her stated reason); no console errors.
Headless Chromium end-to-end (academy, recipes, life panel, region map, standing, opening scene, dialogue, journal, settings, save labels, introductions, conversation, people, combat, shops, inventory, creation, study, NPCs,
weather, travel, save/reload): passed.
`npm run android:apk`: see TEST_PLAN for the 0.13.0 build result.

## Next recommended task
TODO.md #1 (device verification, incl. export/import), then Phase 9; Act III and year levels (K27, K31) are content work for Phase 10.

## Important decisions
See DECISIONS.md.
