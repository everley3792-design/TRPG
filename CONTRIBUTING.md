# Contributing

## Before you change anything
Read `docs/PROGRESS.md`, then `docs/ARCHITECTURE.md`. Verify against the code —
documents can lag.

## Rules
* `npm run check` must pass before every commit.
* Gameplay state changes only through commands of the owning module. Never
  write another module's table; never import another module except as a type.
* No `Math.random`, `Date.now()` or `new Date()` in gameplay modules; use
  `ctx.rng(stream)` and `ctx.worldMinute()`.
* Command and event handlers are synchronous.
* New tables arrive in a **new** migration. Never edit a shipped migration.
* New content types: add the zod schema and reference extractor in
  `src/kernel/content/schema.ts`, document them in DATA_SCHEMA.md and
  MODDING_GUIDE.md, and add tests.
* Every user-facing string goes in `content/core/strings/*.json`; keep zh-Hant
  complete (`npm run validate:content` fails otherwise).
* Don't mark features done without tests; record limitations in
  KNOWN_ISSUES.md.

## Commits
Small and focused; imperative subject line; update CHANGELOG.md for anything
user-visible and docs/PROGRESS.md at the end of a work session.
