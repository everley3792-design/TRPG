# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** Phases 5–7 complete; next Phase 8 (romance routes, boundaries, mature-content settings)
* **Version:** 0.12.0 · **Save schema:** 10 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
`rules`, `needs`, `activities`, `weather`, `npcs` (schedules, itineraries,
four simulation levels, need integration), `character` (incl. vitals and levels), `dice`, `inventory`, `shops`,
`conditions`, `combat`, `knowledge`, `memory`, `relationships`, `social`
(NPC free will in `npcs`), `story` (dialogue, events, quests, chronicle), `factions`, `ecosystem`, `academy`, `work`, `housing`, `crafting`, `farming`, `gathering`, academy/recipes/home screens, region tabs, person, people, dialogue, journal and settings screens, save export/import, character creation and sheet, inventory, combat
and death screens, dice card, location screen with region map, needs and
actions, new-world (preset) and World Rules screens, save fixtures for 0.1.0–0.12.0, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 260/260 tests passed · content valid.
Headless Chromium end-to-end (academy, recipes, life panel, region map, standing, opening scene, dialogue, journal, settings, save labels, introductions, conversation, people, combat, shops, inventory, creation, study, NPCs,
weather, travel, save/reload): passed.
`npm run android:apk`: BUILD SUCCESSFUL, debug APK v0.12.0 (versionCode 1200).

## Next recommended task
TODO.md #1 (device verification, incl. export/import), then Phase 8.

## Important decisions
See DECISIONS.md.
