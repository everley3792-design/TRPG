# ARCANA: The Living Academy

An offline-first fantasy RPG, life simulation and autonomous world simulation
for Android, set in the world of Elyndra around Aetherion Academy.

**Status: 0.16.0 — Phases 0–10 delivered; the first year in progress.** Engine, saves, content pipeline and
Android packaging are in place; the world has places, walking travel, world
rules, needs, context actions, weather, residents who live their own days, character creation,
D20-driven practice, items and shops, conditions and turn-based combat, and
NPCs with personalities, free will, memories and relationships who talk,
quarrel and gossip among themselves; dialogue with checks and branching
choices, story events, quests and a chronicle of consequences — the first
week at Aetherion as playable story; academy courses, exams, clubs and
research and qualifications; jobs, rented and owned homes, households,
cooking, crafting, alchemy, gardens, fishing, foraging and mining; a town
that shops on its own; factions and reputation, living ecosystems, the
Thornwood and its barrow, the drowned chapel under the lake, and Acts I–II
of the main story and three side quests; magic (eight disciplines, seventeen spells, a wellspring, learned in class, from books and from friends); companions who fight beside you; and fifteen romance
routes with adult characters, where every step is her choice, boundaries
are kept by the rules, and the content level is the player's setting
(intimacy fades to black). Mods install from a file on the device (data only, never code), with a
manager, an inspector and author tools; see docs/MODDING_GUIDE.md. See [docs/PROGRESS.md](docs/PROGRESS.md).

## Requirements

* Node.js ≥ 22
* For Android builds: JDK 21 and the Android SDK (platform 36, build-tools 36)
  with `ANDROID_HOME` set

## Commands

| Command | What it does |
|---|---|
| `npm install` | install dependencies |
| `npm run dev` | dev server with hot reload (saves go to the browser's IndexedDB) |
| `npm run check` | typecheck + all tests + content validation |
| `npm test` | tests only |
| `npm run validate:content` | validate every content pack |
| `npm run build` | typecheck + production web build into `dist/` |
| `npm run android:apk` | build, sync and assemble `android/app/build/outputs/apk/debug/app-debug.apk` |

Set `ARCANA_SOURCEMAP=1` to emit source maps for a local build.

## Layout

```
content/core/         base game content (same format as mods)
src/kernel/           engine — no UI or platform imports (runs in a Web Worker)
  core/               errors, logger, RNG, hashing, semver, events
  data/               SQL driver and migrations
  content/            content schemas and registry
  save/               save envelope, storage interface, save slots
  modules/            gameplay modules (session, clock, flags, world, rules, needs, activities, weather, npcs, character, dice, inventory, shops,
                      conditions, combat, knowledge, memory, relationships, social, story,
                      factions, ecosystem, academy, work, housing, crafting,
                      farming, gathering)
  host/               worker entry, protocol, UI-thread client
  runtime.ts          command/query/event bus
  session.ts          one open world
  engine.ts           host-facing facade
src/platform/         Capacitor integrations
src/ui/               Preact screens and design tokens
tests/                unit · integration · simulation · architecture · fixtures/saves
docs/                 architecture, schema, save system, modding, ADRs, …
android/              Capacitor Android project
```

## Documentation

[Architecture](docs/ARCHITECTURE.md) · [Data schema](docs/DATA_SCHEMA.md) ·
[Save system](docs/SAVE_SYSTEM.md) · [API](docs/API_REFERENCE.md) ·
[Modding](docs/MODDING_GUIDE.md) · [Tests](docs/TEST_PLAN.md) ·
[Performance](docs/PERFORMANCE.md) · [GDD](docs/GDD.md) ·
[Roadmap](docs/ROADMAP.md) · [TODO](docs/TODO.md) ·
[Known issues](docs/KNOWN_ISSUES.md) · [Decisions](docs/DECISIONS.md) ·
[Release notes](docs/RELEASE_NOTES.md) · [Contributing](CONTRIBUTING.md) ·
[Changelog](CHANGELOG.md)

## Content and licensing of assets

All names, settings and text are original. No third-party art is included;
the app icon is still the Capacitor default.
