# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** Phase 2 — 2.1 complete; next 2.2 (inventory, equipment, conditions)
* **Version:** 0.6.0 · **Save schema:** 6 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
`rules`, `needs`, `activities`, `weather`, `npcs` (schedules, itineraries,
four simulation levels, need integration), `character`, `dice`, character
creation and sheet screens, dice card, location screen with region map, needs and
actions, new-world (preset) and World Rules screens, save fixtures for 0.1.0–0.6.0, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 188/188 tests passed · content valid.
Headless Chromium end-to-end (character creation, study with dice, sheet; NPC
presence, weather, travel, map labels, save/reload): passed.
`npm run android:apk`: BUILD SUCCESSFUL, debug APK v0.6.0 (versionCode 600).

## Next recommended task
TODO.md #1 (device verification), then Phase 2.2 (inventory, equipment, conditions).

## Important decisions
See DECISIONS.md.
