# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** 1 — 1.1 (locations & travel), 1.2 (rules, needs, activities), 1.3 (weather) complete; next 1.4 (NPC schedules & simulation levels)
* **Version:** 0.4.0 · **Save schema:** 4 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
`rules`, `needs`, `activities`, `weather`, location screen with region map, needs and
actions, new-world (preset) and World Rules screens, save fixtures for 0.1.0–0.4.0, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 143/143 tests passed · content valid.
Headless Chromium end-to-end (weather, travel, map labels, meals, sleep, rules, save/reload): passed (en, zh-TW).
`npm run android:apk`: BUILD SUCCESSFUL, debug APK v0.4.0 (versionCode 400).

## Next recommended task
TODO.md #1 (device verification), then Phase 1.4 NPC schedules and simulation levels.

## Important decisions
See DECISIONS.md.
