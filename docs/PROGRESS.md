# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** 1 — 1.1 (locations & travel) complete; next 1.2 (player state & needs)
* **Version:** 0.2.0 · **Save schema:** 2 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log, synchronous nested dispatch, post-load upgrade action), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, `world` (regions, locations, travel, knowledge),
location screen with region map, save fixtures for 0.1.0 and 0.2.0, UI
shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers,
  synchronous within composite commands); no time-driven consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 106/106 tests passed · content valid.
Headless Chromium end-to-end (travel, map, save, reload): passed (en, zh-TW).
`npm run android:apk`: BUILD SUCCESSFUL, debug APK v0.2.0 (versionCode 200).

## Next recommended task
TODO.md #1 (device verification), then Phase 1.2 player state & needs.

## Important decisions
See DECISIONS.md.
