# ADR-0002 — SQLite (WASM) in memory, snapshot saves

Date: 2026-11-29 · Status: Accepted

**Decision.** The live world is a sql.js in-memory SQLite database inside the
kernel worker. A save is a full database image wrapped in a checksummed
envelope and written atomically. All DB access goes through the `SqlDb`
interface.

**Why.** Identical engine in tests, browser and Android (no web/native
divergence); synchronous queries keep commands atomic and simple; save slots,
export/import and backups are just files; full relational querying and
migrations as required by the brief.

**Costs / risks.** Whole-DB export per save (R5) and memory equal to world
size. sql.js resets pragmas and frees statements on export — handled in
`SqlJsDb.export()` and tested.

**Exit path.** If saves become too large, implement `SqlDb` on
`@capacitor-community/sqlite` (native, on-disk, WAL) for Android, keeping
envelope export for backups/sharing. Gameplay code does not change.
