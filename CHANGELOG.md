# Changelog

All notable changes. Versions follow semantic versioning; the save schema
version is tracked separately (docs/DATA_SCHEMA.md).

## [0.1.0] — 2026-11-29

### Added
- Project foundation: TypeScript (strict), Vite, Preact, Vitest, Capacitor 8
  Android project, GitHub Actions CI (verify + debug APK artifact).
- Kernel runtime: transactional commands, read-only queries, persisted domain
  events with dedupe keys and per-subscriber isolation, cascade limits,
  action log, reproducible ids, deterministic named RNG streams.
- SQLite persistence (sql.js) with append-only migrations; save schema 1.
- Save system: checksummed envelope, atomic tmp/verify/rotate writes, backup
  generation, automatic recovery, rotating autosaves, export/import API.
- Content pipeline: pack manifests (mod format), dependency resolution,
  schema validation, duplicate/override rules, reference checks,
  fingerprints, validator CLI.
- Core content: Elyndra calendar (Mended Sky reckoning), opening preset,
  English and Traditional Chinese strings.
- Modules: `session`, `clock` (calendar, boundary events), `flags` (declared,
  typed, owned world flags).
- Kernel in a Web Worker with a typed message protocol.
- UI: title, Foundation Harness, saved worlds, diagnostics; Android back
  button and background autosave.
- 85 automated tests including fault-injected saves, one-year simulation and
  architecture rules.
