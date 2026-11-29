# Modding Guide (Phase 0 — declarative content only)

The base game is itself a content pack (`content/core`). Mods use the same
format and the same loader. What works today: manifests, dependencies, load
order, typed JSON definitions, overrides with explicit permission, validation
reports, and save-side tracking of which packs a world used. Installing mods
from the device, a mod manager UI, scripting and editors are planned
(Phase 9).

## Pack layout

```
my_pack/
  mod_manifest.json
  flags/anything.json
  strings/en.json
  …                     any sub-folders; every .json except the manifest is a content file
```

## Manifest

```json
{
  "mod_id": "my_pack",
  "name": "My Pack",
  "version": "1.0.0",
  "author": "You",
  "description": "",
  "game_version": ">=0.1.0 <1.0.0",
  "load_order": 0,
  "dependencies": [{ "mod_id": "core", "version": "^0.1.0", "optional": false }],
  "content_types": ["flag", "strings"],
  "permissions": { "override": [] },
  "entry_points": []
}
```

Version ranges: `1.2.3`, `>=`, `>`, `<=`, `<`, `^`, `~`, `*`, space = AND,
`||` = OR.

## Content file

```json
{ "type": "flag", "definitions": [ { "id": "MY_FLAG", "owner": "my_module", "type": "boolean", "default": false } ] }
```

Types available now: `calendar`, `flag`, `world_preset`, `strings`. Their
fields are defined in `src/kernel/content/schema.ts` and documented in
[DATA_SCHEMA.md](DATA_SCHEMA.md).

## Rules the loader enforces

* Invalid manifest, wrong game version, missing/mismatched required
  dependency or dependency cycle → the pack is rejected (and so are packs
  that depend on it).
* Any invalid definition → the **whole pack** is rejected, with every problem
  listed at once.
* Redefining an existing id is an error unless your manifest lists it in
  `permissions.override` (or `type:*`). Overrides are recorded.
* Cross-references (e.g. a preset's calendar) must resolve.
* String tables for a locale merge in load order — this is how translation
  mods work.

## Validate

```
npm run validate:content
```

## Saves and mods

Every save records the packs and fingerprints it was played with. Loading a
save whose packs are missing or changed shows a warning; the world still
loads. Policies for entities created by a removed mod arrive with the first
module that creates entities (see ROADMAP).
