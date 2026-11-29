# ADR-0005 — Base content uses the mod format

Date: 2026-11-29 · Status: Accepted

**Decision.** Base game content is the pack `core`, loaded by the same
registry as third-party mods. Static definitions are never stored in saves;
saves record pack ids, versions and fingerprints.

**Why.** Modding is a first-class requirement; dogfooding the format keeps it
real. Keeping definitions out of saves lets content be fixed or extended
without migrating player state, and lets the game warn precisely when a save's
content changed.
