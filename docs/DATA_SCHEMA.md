# Data Schema

Save schema version: **2** (`src/kernel/data/migrations/`).
Migrations are append-only; never edit a shipped migration.

## Dynamic state (inside every save)

| Table | Owner | Purpose |
|---|---|---|
| `schema_migrations(version PK, name, applied_at)` | migrator | Applied migrations |
| `save_metadata(key PK, value JSON)` | session | `world_seed`, `world_preset`, `world_rules`, `created_at`, `created_with_version`, `last_saved_with_version`, `playtime_seconds` |
| `content_lock(pack_id PK, version, hash, first_seen, last_seen)` | session | Packs this world has been played with (world minutes) |
| `rng_streams(stream PK, s0..s3)` | kernel | xoshiro128** state per named stream |
| `id_counters(prefix PK, next)` | kernel | Reproducible ids: `act_N`, `evt_N`, … |
| `action_log(seq PK, action_id UNIQUE, command, actor, source, parent_action, started_minute, ended_minute, payload JSON, result JSON, rng_draws, event_count, status)` | kernel | Every accepted command. `status` ∈ ok, partial. Indexed by command, minute |
| `event_log(seq PK, event_id UNIQUE, type, source, action_id, world_minute, entity_ids JSON, payload JSON, dedupe_key UNIQUE, depth, status)` | kernel | Every committed domain event. `status` ∈ delivered, partial |
| `world_clock(id=1, minute ≥ 0, calendar_id)` | clock | Authoritative world time (minutes since epoch) |
| `world_flags(flag_id PK, value JSON, updated_at, updated_by)` | flags | Only flags that differ from their declared default |
| `entity_locations(entity_id PK, location_id, since_minute)` | world | *(schema 2)* Authoritative position of the player and any other placed entity. Indexed by location |
| `location_knowledge(entity_id, location_id, discovered_at, first_visit, last_visit, visit_count)` | world | *(schema 2)* Discovery of hidden places and visit history; known-by-default places get a row on first visit |

Retention: `GameRuntime.prune()` runs before each save and keeps the latest
5,000 actions and 10,000 non-deduplicated events. Dedupe-keyed events are
never pruned.

## Static definitions (content packs, not in saves)

| Type | Key fields | Notes |
|---|---|---|
| `calendar` | `minutes_per_hour`, `hours_per_day`, `weekdays[]`, `seasons[{id, days}]`, `epoch_year`, `era_key` | Core: 24 h, 7-day week, 4 × 30-day seasons = 120-day year |
| `flag` | `id` (SCREAMING_SNAKE), `owner` (module id), `type` ∈ boolean/integer/enum/string, `default`, constraints, optional enum `transitions` | Undeclared flags cannot be written |
| `world_preset` | `calendar`, `start_location`, `start_minute` | References checked at load |
| `region` | `name_key`, `description_key`, `map{x,y}` (world map, 0–100) | |
| `location` | `region`, optional `parent`, `name_key`, `description_key`, `kind` (district/building/room/outdoor/landmark/wilderness), `environment` (indoor/outdoor/covered), `map{x,y}` (region map, 0–100), `known_by_default`, `connections[{to, minutes, mode='walk', bidirectional=true}]`, `tags[]` | Whole-registry checks: no parent cycles, parent in same region, no self-loops, each edge declared once, known places reachable from a start (warning) |
| `strings` | `locale`, `strings{key: text}` | Tables for one locale merge in load order |

ID conventions: pack ids `^[a-z][a-z0-9_-]{1,63}$`; definition ids dotted
lowercase (`calendar.elyndra_mended_sky`); flags `^[A-Z][A-Z0-9_]{2,95}$`;
string keys dotted lowercase with at least one dot.

## Planned tables (not yet created)

Per GDD Part 20.6: `players`, `npc_instances`, `npc_needs`, `npc_schedules`,
`npc_memories`, `relationships`,
`quest_progress`, `inventory_entries`, `faction_memberships`, `properties`,
`households`, `academic_records`, `chronicle_entries`, … Each will arrive with
its owning module and a new migration.
