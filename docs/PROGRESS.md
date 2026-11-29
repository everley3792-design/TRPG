# Development State

Read this first when resuming work, then verify against the repository.

* **Current phase:** 0 complete (except on-device verification) → Phase 1 next
* **Version:** 0.1.0 · **Save schema:** 1 · **Save format:** 1
* **Last updated:** 2026-11-29

## Completed modules
kernel runtime (commands, queries, events, transactions, RNG, ids, action
log), migrator, SqlJsDb, content registry + core pack, i18n, save envelope +
save service, GameSession, GameEngine, worker host + client, modules
`session`, `clock`, `flags`, UI shell, Capacitor storage, Android project, CI.

## Partially completed
* Android: APK builds and is inspected; not run on a device.
* Simulation pipeline: spine exists (time events + ordered subscribers); no
  consumers yet.

## Test results (2026-11-29)
`npm run check`: typecheck clean · 85/85 tests passed · content valid.
Headless Chromium end-to-end on the production build: passed (en, zh-TW).
`npm run android:apk`: BUILD SUCCESSFUL, debug APK 4.7 MB, v0.1.0 (100).

## Next recommended task
TODO.md #1 (device verification), then Phase 1.1 Locations.

## Important decisions
See DECISIONS.md.
