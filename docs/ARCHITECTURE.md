# Architecture

Status: **Phase 2 complete** — Phases 0–2: foundation, world simulation core,
and the RPG layer (characters, D20, skills, items, equipment, shops,
conditions, combat, progression). This document describes what is implemented.
Planned structure is marked *(planned)*.

## 1. Phase 0 audit (2026-11-29)

The repository was empty at audit time: no commits, no source, no saves, no
prior documentation. There was therefore nothing to preserve, migrate or
deprecate, and no existing stack to justify replacing. The stack below was
chosen fresh (ADR-0001).

| Area | Status after Phase 0 |
|---|---|
| Build pipeline (Vite, TypeScript strict) | Implemented |
| Test framework (Vitest, 85 tests) | Implemented |
| Persistence (SQLite via sql.js, migrations) | Implemented |
| Save system (slots, atomic writes, backup, recovery, import/export API) | Implemented |
| Command bus / transactions / action log | Implemented |
| Domain event bus (persisted, deduplicated, isolated subscribers) | Implemented |
| Deterministic RNG streams | Implemented |
| Content pipeline (packs = mod format, validation, fingerprints) | Implemented |
| Localisation (en, zh-Hant) | Implemented |
| Kernel-in-Web-Worker + UI client | Implemented |
| Clock + calendar module | Implemented (Phase 1 groundwork) |
| World flags module | Implemented (Phase 1 groundwork) |
| World module: regions, locations, travel graph, positions, knowledge (Phase 1.1) | Implemented |
| Rules, needs, activities modules (Phase 1.2) | Implemented |
| Weather module: climates, temperature, exposure, travel slowdown (Phase 1.3) | Implemented |
| NPCs module: schedules, itineraries, four simulation levels, need integration (Phase 1.4) | Implemented |
| Character and dice modules: species, backgrounds, attributes, skills, D20 checks, practice (Phase 2.1) | Implemented |
| Inventory, shops, conditions, combat; vitals and levels (Phase 2.2–2.3) | Implemented |
| Knowledge, memory, relationships, social modules; NPC free will (Phase 3) | Implemented |
| Story module: dialogue, story events, quests, chronicle (Phase 4) | Implemented |
| Academy, work, housing, crafting, farming, gathering (Phases 5–6) | Implemented |
| Factions, ecosystem, the Thornwood and the First Barrow, main story Act I (Phase 7) | Implemented |
| UI shell (title, location view with region map, saves, diagnostics) | Implemented |
| Android packaging (Capacitor 8, SDK 36, min SDK 24) | APK builds; **not yet installed on a device** |
| CI (GitHub Actions: verify + APK artifact) | Written; first run happens on push |
| Every gameplay system in GDD Parts 4–18 | Planned |

## 2. Layering

```
┌──────────────────────── UI thread ────────────────────────┐
│ src/ui (Preact screens)  ←→  src/kernel/host/client.ts    │
│ src/platform (Capacitor filesystem, lifecycle)            │
└───────────────▲───────────────────────────┬───────────────┘
   postMessage  │ results, events, logs,    │ calls, storage results
                │ storage requests          ▼
┌──────────────────────── Kernel worker ────────────────────┐
│ host/worker.ts → GameEngine (serialised request queue)    │
│   GameSession = SqlDb + GameRuntime + modules             │
│     GameRuntime: command bus · query bus · event bus      │
│     modules/: session · clock · flags · world · rules ·   │
│     needs · activities · weather · npcs · character ·     │
│     dice · inventory · shops · conditions · combat ·      │
│     knowledge · memory · relationships · social · story · │
│     factions · ecosystem · academy · work · housing ·     │
│     crafting · farming · gathering                        │
│   ContentRegistry (static definitions, immutable)         │
│   SaveService → ByteStorage (proxied to the UI thread)    │
└───────────────────────────────────────────────────────────┘
```

Rules (enforced by `tests/architecture/boundaries.test.ts`):

* `src/kernel` never imports Preact, Capacitor, `src/ui` or `src/platform`.
  The kernel runs unchanged in the worker, in Node tests and in scripts.
* A module writes only to tables listed in its `ownsTables`; no table has two
  owners; every table in the schema has an owner.
* Modules import each other only as `import type`. Behaviour crosses module
  boundaries only through commands, queries and events.
* Gameplay modules never call `Math.random`, `Date.now()` or `new Date()`.

## 3. Data ownership

| Data | Owner | Table(s) |
|---|---|---|
| World seed, preset, rules, playtime, versions | `session` | `save_metadata` |
| Content packs a save was built with | `session` | `content_lock` |
| World time | `clock` | `world_clock` |
| World flag values | `flags` | `world_flags` |
| Where every entity is | `world` | `entity_locations` |
| What each entity knows about places (discovery, visits) | `world` | `location_knowledge` |
| World rule values (locked in at creation) | `rules` | `world_rules` |
| Need values and states per entity | `needs` | `entity_needs` |
| What each entity is doing right now | `activities` | `entity_activity` |
| Each region's current weather and daily temperature offset | `weather` | `region_weather` |
| How each entity's needs are simulated (detailed / integrated) | `needs` | `need_entities` |
| NPC simulation level, current block, itinerary | `npcs` | `npc_state` |
| Character identity, attributes, skill levels and experience; hit points, stamina, adventure level | `character` | `characters`, `character_attributes`, `character_skills`, `character_vitals` |
| Money, carried items, equipment | `inventory` | `wallets`, `inventory_entries`, `equipment` |
| Shop stock and funds | `shops` | `shop_stock`, `shop_state` |
| Persistent conditions | `conditions` | `entity_conditions` |
| Fights | `combat` | `combats` |
| What entities know | `knowledge` | `knowledge` |
| Event memories | `memory` | `memories` |
| Regard between entities; social ties | `relationships` | `relationships`, `social_ties` |
| Conversations, gifts, NPC social life, gossip | `social` | — (acts through the owners above) |
| Courses, attendance, clubs, research | `academy` | `enrollments`, `academy_attendance`, `club_members`, `research_projects` |
| Jobs | `work` | `employment` |
| Homes and rent | `housing` | `tenancies` (storage: inventory of `storage:<home>`) |
| Garden plots | `farming` | `plots` |
| Reputation | `factions` | `reputation` |
| Wild populations | `ecosystem` | `populations` |
| Recipes, harvests | `crafting`, `gathering` | — (content, knowledge, inventory, ecosystem) |
| Dialogue in progress, story history, quests, chronicle | `story` | `story_meta`, `story_conversation`, `story_seen`, `quests`, `quest_objectives`, `chronicle` |
| RNG stream state, id counters, action log, event log | kernel runtime | `rng_streams`, `id_counters`, `action_log`, `event_log` |
| Schema version | migrator | `schema_migrations` |
| Static definitions (calendar, flags, strings, presets…) | content packs | not in the save — loaded from packs every launch |

Static content is deliberately *not* copied into saves: a content or mod update
changes the definitions without rewriting player state. The save records pack
versions and fingerprints so changes are detected and reported on load.

## 4. Execution model

Every state change is a **command** (`CommandDef`: type, owning module, zod
schema, optional `validate`, `execute`). `GameRuntime.dispatch`:

1. Validates the payload against the schema (no transaction opened on failure).
2. Opens a transaction (SQLite savepoint).
3. Runs `validate` (business rules) then `execute`. `execute` mutates only the
   owner's tables, may emit events and may dispatch nested commands (each nested
   command runs in its own savepoint and gets its own `action_log` row linked
   by `parent_action`).
4. Drains the event queue (also after every nested command — see ADR-0007): each event is delivered to subscribers in ascending
   `order`; **each subscriber runs in its own savepoint**. A subscriber that
   throws is rolled back alone (its writes, its emitted events and its RNG
   draws), the event is marked `partial`, and the failure is returned in
   `outcome.warnings` and logged. Errors are never swallowed silently.
5. Flushes RNG stream states and writes the `action_log` row.
6. Commits. Only then are events published to UI listeners.

Any unhandled error rolls the whole action back. Runaway cascades are bounded
(`EVENT_LIMITS`: depth 24, 5,000 events, 500 nested commands per action) and
convert into a refused action rather than a hang.

**Queries** are read-only by construction: the runtime switches SQLite to
`PRAGMA query_only` while a query runs, so an accidental write fails loudly.

**Events** with a `dedupeKey` are one-shot facts (`day:37`, `world.created`).
A second emission with the same key is dropped. Pruning keeps dedupe rows, so
the guard survives log rotation.

**Nested commands are synchronous** (ADR-0007): when `ctx.dispatch()`
returns, the nested command's events and all reactions have been delivered.
Travel relies on this — each leg's `clock.advance` runs every time-driven
system while the traveller is still at the previous stop.

**Settling** (ADR-0007 amendment): `ctx.settle()` delivers a command's own
pending events immediately. `world.travel` settles on arrival at every stop, so
reactions to an arrival happen before the next leg is priced and walked.

**Queries are read-only by construction**: they receive a connection view
whose mutating methods throw and whose reads must be statements classified as
read-only (`isReadOnlySql`, cached per SQL string). This replaced toggling
`PRAGMA query_only` around every query, which had grown to ~70% of a
simulation tick (PERFORMANCE.md).

**NPC simulation** (ADR-0008): four levels — nearby, important, ordinary in
the player's region, distant. Movement is an itinerary planned at each
schedule block; NPC needs are integrated by the npcs module over what each NPC
actually did. Ticks are capped at one day.

**Checks** (ADR-0009): modules request them with `dice.check`; the dice
module reads bonuses from `character.check_bonus`, draws from the `dice` RNG
stream and publishes the full breakdown. Pure rules live in `core/d20.ts` and
`core/character-rules.ts`, shared with the UI so creation screens enforce
exactly the kernel's rules.

**Player-action gates** (ADR-0010): `api.gate` lets a module veto player
commands — an active fight allows only `combat.*`, death allows nothing.
Time-driven subscribers added in Phase 2: shops restock (50), vitals
regenerate hourly (60).

**Activity clock steps** are one hour (sleep-until-rested: 15 minutes), so
weather and exposure are re-evaluated at least hourly during long activities.

**Post-load upgrades**: after migrations, the `kernel.after_load` action calls
each module's `onLoad(ctx)` for upgrades that need content.

**Pipeline order on `time.advanced`** (subscriber `order`, lower first):

| Order | Module | Work |
|---|---|---|
| 10 | needs | apply idle decay + current activity's rates; emit threshold changes |
| 20 | weather | roll new weather at each period boundary crossed (4 per day); roll daily temperature offsets |
| 15 | conditions | expire conditions; hourly condition damage and saves |
| 30 | npcs | at each block start decide the plan (free will, ADR-0011); replay levels 1–2 precisely (walk, arrive, switch activity, integrate needs); move levels 3–4 on block change / daily; reclassify all NPCs |
| 35 | social | at hour boundaries, co-located awake NPCs (levels 1–3) may talk: relationships drift, quarrels, gossip |
| 50 | shops | daily restock |
| 60 | character | hourly regeneration |
| 70 | memory | fading memories lose importance every three days |
| — | ecosystem (25), farming (35), academy (45), housing (55) | on `time.day_started`: populations grow and are eaten; plots grow, wither, ripen; unexamined courses fail at term's end; rent falls due |
| 90 | story | re-evaluate quests; at hour boundaries fire `hour` story events (also on `world.travel_completed`: `arrive` events) |

**Simulation pipeline (Part 3.3).** Phase 0 provides its spine:
`clock.advance` emits `time.advanced` and per-boundary
`time.day_started` / `time.season_started` / `time.year_started`. Phase 1
modules (needs, NPC schedules, weather…) subscribe with explicit `order`
values, which *is* the pipeline order, executed atomically per action.

## 5. Persistence and saves

See [SAVE_SYSTEM.md](SAVE_SYSTEM.md) and [DATA_SCHEMA.md](DATA_SCHEMA.md).
In short: the live world is an in-memory SQLite database (sql.js) inside the
worker; a save is an envelope (magic, header JSON with SHA-256, DB image)
written with a tmp → verify → rotate → rename protocol that always leaves one
verifiable generation on disk.

## 6. Content and mods

Base content is the pack `content/core`, loaded through the exact pipeline mods
will use (manifest validation, dependency ordering, schema validation,
duplicate/override checks, reference checks, fingerprinting). See
[MODDING_GUIDE.md](MODDING_GUIDE.md).

## 7. Risk register

| # | Risk | Severity | Mitigation in place | Still open |
|---|---|---|---|---|
| R1 | **Save compatibility** across versions and mods | High | Append-only migrations with per-step transactions; newer-schema saves refused; content lock + diff on load; static content kept out of saves | Mod-removal policy for mod-created entities (Phase 9) |
| R2 | **NPC simulation scale** on low-end Android | High | Kernel off the UI thread; four simulation levels implemented (ADR-0008); NPC needs integrated per level; NPC routine kept out of the action log; ~0.1 ms per NPC per tick (desktop) | Unmeasured on device; level-3 cost should drop further before the cast grows past a few dozen | Needs real NPC load tests in Phase 1/3 and on-device profiling |
| R3 | **Event duplication / infinite loops** | High | Dedupe keys persisted; cascade limits; per-subscriber isolation; long-run tests | — |
| R4 | **Cross-system consistency** | High | Single-owner tables (tested); all changes via transactional commands | Discipline must hold as modules multiply — tests enforce it |
| R5 | **Snapshot save size/latency** (whole DB exported per save) | Medium | Saves are async off the UI thread; logs pruned before export | Measure at Phase 3 scale; incremental/native SQLite driver behind the same `SqlDb` interface if needed (ADR-0002) |
| R6 | **Android WebView variance** (module workers, WASM) | Medium | Standard APIs only; min SDK 24 | Unverified on device — first device test is the top Phase 1 task |
| R7 | **Mod isolation** | Medium | Declarative JSON only; zod validation; override permission; `entry_points` reserved | Script sandbox design (Phase 9) |
| R8 | **Migration mistakes** | Medium | Contiguity check; failing migration leaves last good version; content-aware `onLoad` upgrades; **a real save from every version (`tests/fixtures/saves/`) is loaded, verified and played in CI** | Keep adding a fixture per release |
| R9 | **Content scale** (thousands of events) | Medium | Typed definitions + validator CLI + CI gate | Editors and narrative-graph checks (Phase 4/9) |
| R10 | Toolchain is very new (TS 7, Vite 8, Preact 11) | Low | Exact versions pinned; full suite green | Watch upstream regressions |
