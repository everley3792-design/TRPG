# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** Phase 1 complete; next Phase 2 (character creation, species, attributes, skills, D20)
* **Version:** 0.5.0 · **Save schema:** 5 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
`rules`, `needs`, `activities`, `weather`, `npcs` (schedules, itineraries,
four simulation levels, need integration), location screen with region map, needs and
actions, new-world (preset) and World Rules screens, save fixtures for 0.1.0–0.5.0, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 155/155 tests passed · content valid.
Headless Chromium end-to-end (NPC presence, weather, travel, map labels incl.
overlap check, meals, sleep, rules, save/reload): passed.
`npm run android:apk`: BUILD SUCCESSFUL, debug APK v0.5.0 (versionCode 500).

## Next recommended task
TODO.md #1 (device verification), then Phase 2 (character creation and the D20 core).

## Important decisions
See DECISIONS.md.
