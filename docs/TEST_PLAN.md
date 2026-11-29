# Test Plan

Run everything: `npm run check` (typecheck + tests + content validation).

## Current suite — 85 tests, all passing (2026-11-29)

| File | Layer | Covers |
|---|---|---|
| `tests/unit/rng.test.ts` | unit | determinism, stream independence, state resume, d20 uniformity (χ²), range errors |
| `tests/unit/semver.test.ts` | unit | parsing, comparison, range matching |
| `tests/unit/calendar.test.ts` | unit | design calendar, boundaries, 480-day programme, round-trip, minutesUntil |
| `tests/unit/envelope.test.ts` | unit | round-trip, truncation, tampering, foreign files, newer format |
| `tests/unit/content.test.ts` | unit | core pack clean, zh-Hant completeness, name keys exist, duplicates, overrides, dependencies (missing/version/cascade/optional/order/cycle), bad manifests, invalid definitions, references, disabling, string merge, fingerprints |
| `tests/integration/runtime.test.ts` | integration | atomic commands, full rollback incl. nested + RNG, validation, subscriber isolation, nested failure, dedupe, cascade limit, read-only queries, action log, determinism, re-entrancy guard, install-time checks, flag ownership/types/transitions/events |
| `tests/integration/save.test.ts` | integration + DB | round-trip, backup recovery, failed write, interrupted rotation, corrupt/empty slots, non-DB payload, autosave rotation, export/import, missing content warning, request serialisation, migrations (upgrade, failure, newer refused, contiguity), pragma persistence after export |
| `tests/simulation/clock-long-run.test.ts` | simulation | one simulated year with irregular steps (each boundary once), step limit, 2,000-action perf budget, pruning keeps dedupe guards |
| `tests/architecture/boundaries.test.ts` | architecture | table ownership, schema coverage, module import rules, kernel/UI separation, no nondeterminism in modules |

## Manual / scripted checks performed for Phase 0

* Production web build driven in headless Chromium (390×844): new world →
  advance across a day boundary → manual save → exit (autosave) → **page
  reload** → load → state identical. Zero console errors. Repeated with
  `zh-TW` locale.
* APK built with `npm run android:apk`; manifest, version, bundled assets and
  debug signature inspected with `aapt2` / `apksigner`.

## Not yet done

* Install and run on a physical Android device or emulator (no KVM in the
  build container). **Top priority.**
* UI component tests; Android back-button and backgrounding on device.
* Fixture saves from each released version loaded in CI (starts with the first
  shared build).

## Simulation test expansion plan

Each new module adds invariants to the long-run suite (1, 7, 30 days, one
season, one year): no impossible NPC states, money conserved across
transactions, events don't multiply, relationships valid, no duplicated
resources, deadlines fire once, flags coherent.
