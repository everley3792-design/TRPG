# ADR-0019: World reset — Seamist City, transit and the save era

* Status: accepted (0.18.0)
* Context: docs/ROADMAP.md (decisions table), docs/WORLD_BIBLE.md

## Decision

1. **Replace, do not migrate.** All pre-0.18 content (places, people,
   stories, items) is deleted. Content is generated from
   `content-src/world/*.py` (data) and `content-src/scenes/**/*.scene`
   (story), Traditional Chinese first.
2. **Saves carry a world era.** `WORLD_ERA = '0.18.0'`. A save whose game
   version is older is refused (`INCOMPATIBLE_SAVE`, `legacy: true`) instead
   of loaded into a world whose ids no longer exist. `listSaves` reports
   `compat.legacy`; the UI shows the reason and disables loading.
3. **Transit is a travel mode, not a teleport.** Connections gain `mode`
   (walk, metro, bus, boat), `fare` and optional `service: [from, to)` hours
   (may wrap midnight). Routing ignores closed legs; ride legs are not slowed
   by weather or load; fares are charged per hop to the player only; when the
   fastest route is unaffordable a fare-free route is used.
4. **One currency** (`currency.seamist_dollar`, 元); amounts are whole units.
5. **Every NPC is ordinary by default.** With 59 NPCs the per-hour cost is
   ~0.19 ms/NPC; stories promote individuals when they need detail.

## Consequences

* The save schema did not change (14); only content ids did.
* Tests for old content were rewritten against the new world; old fixtures
  live in `tests/fixtures/legacy/` and are asserted to be refused.
* English scene text is a placeholder (the Chinese) until translated
  (`docs/TRANSLATION_TODO.md`).
