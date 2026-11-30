# Modding Guide (declarative content)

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

Types available now: `calendar`, `flag`, `world_preset`, `strings`, `region`,
`location`, `rule`, `rule_preset`, `need`, `activity`, `weather`, `climate`,
`temperature_band`, `schedule`, `npc`, `skill`, `species`, `background`,
`attribute_preset`, `currency`, `item`, `shop`, `condition`, `enemy`, `encounter`. Their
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
* Every `*_key` field in any definition must have English text (otherwise the
  UI would show the raw key).
* Locations: no parent cycles; a child must be in its parent's region; no
  self-connections; each travel edge declared once (bidirectional edges count
  both ways); a known location unreachable from every world start is reported
  as a warning.

## Example: adding a place to the core map

```json
{ "type": "location", "definitions": [{
  "id": "location.my_pack.boathouse", "region": "region.lowmere",
  "name_key": "location.my_pack.boathouse.name", "description_key": "location.my_pack.boathouse.desc",
  "kind": "building", "environment": "indoor", "map": { "x": 80, "y": 90 },
  "connections": [{ "to": "location.lowmere.lakeshore", "minutes": 4 }]
}] }
```

Declare the edge in your own pack (never by editing core). Set
`"known_by_default": false` for a secret place; something must then reveal it
with `world.discover`.

## Example: a new activity

```json
{ "type": "activity", "definitions": [{
  "id": "activity.my_pack.swim", "name_key": "activity.my_pack.swim.name", "done_key": "activity.my_pack.swim.done",
  "location_tags": ["water"], "hours": [{ "from": 6, "to": 20 }], "durations": [30, 60],
  "refuse_if_above": { "need": "need.hygiene", "value": 95, "reason_key": "activity.wash.not_needed" },
  "need_rates": { "need.hygiene": 80, "need.energy": -12 }
}] }
```

`done_key` strings receive `{duration}` (localised) and `{minutes}`. Activities
appear only where a location carries one of their tags. A journey in travel
mode M applies the activity `activity.travel.M` if it exists.

## Example: a new climate for your region

Give your region `"climate": "climate.my_pack.coast"` and define the climate
with an entry for **every** season of the loaded calendars. The validator
refuses a climate whose season has no possible weather at some temperature it
can reach (e.g. only rain in a season that can drop below freezing). Weather
and climates of core can be replaced with `permissions.override`, which is
exactly how the test suite pins calm weather (`tests/helpers.ts`).

## Example: an NPC

```json
{ "type": "schedule", "definitions": [{ "id": "schedule.my_pack.ferryman",
  "blocks": [
    { "from": 0, "to": 6, "location": "home", "activity": "activity.sleep" },
    { "from": 6, "to": 7, "location": "home", "activity": "activity.npc.meal" },
    { "from": 7, "to": 18, "location": "location.lowmere.lakeshore", "activity": "activity.npc.work" },
    { "from": 18, "to": 19, "location": "location.lowmere.drowned_lantern", "activity": "activity.npc.meal" },
    { "from": 22, "to": 24, "location": "home", "activity": "activity.sleep" }
  ],
  "default": { "location": "home", "activity": "activity.npc.leisure" } }] }
```

```json
{ "type": "npc", "definitions": [{ "id": "npc.my_pack.ferryman",
  "name_key": "npc.my_pack.ferryman.name", "epithet_key": "npc.my_pack.ferryman.epithet",
  "description_key": "npc.my_pack.ferryman.desc", "age": 52, "adult": true,
  "importance": "ordinary", "home": "location.lowmere.net_lane", "schedule": "schedule.my_pack.ferryman" }] }
```

Give them a mind (all optional; defaults are neutral):

```json
"personality": { "sociability": 1, "warmth": 2, "curiosity": 0, "discipline": -1, "boldness": 0 },
"values": ["kindness", "hard_work"],
"interests": ["topic.fishing", "topic.weather"], "dislikes": ["topic.history"],
"gift_likes": ["item.apple_cider", "category:food"], "gift_dislikes": ["category:weapon"]
```

and people they already know:

```json
{ "type": "social_tie", "definitions": [{ "id": "social_tie.my_pack.ferry_family",
  "a": "npc.my_pack.ferryman", "b": "npc.bram_kettering", "type": "family",
  "values": { "affection": 45, "familiarity": 80, "trust": 50 } }] }
```

Schedule blocks whose activity has `npc_role: "free"` (core: leisure,
socialising) are decided by the NPC's free will; `obligation` and `routine`
blocks are kept unless a need is critical. The intents free will chooses
between are fixed ids (`activity.npc.meal`, `activity.sleep`, `activity.rest`,
`activity.npc.socialize`, `activity.npc.leisure`): a pack can retune them, not
rename them.

A companion needs combat stats (without them, she cannot be invited along):

```json
"combat": { "level": 2, "hp": 12, "ac": 12, "initiative": 2,
  "attacks": [{ "id": "attack.my_pack.oar", "name_key": "attack.my_pack.oar", "to_hit": 4, "damage": "1d6+1", "damage_type": "bludgeoning" }] }
```

Romance is opt-in per character, and only for adults (the loader refuses
`open` or `with_npcs` on anyone without `adult: true` and age ≥ 18). Do not
make someone with authority over the player (a teacher, a housemistress)
romanceable:

```json
"romance": { "open": true, "pace": "slow", "exclusive": true, "boundaries": ["not_at_work", "private"], "with_npcs": true }
```

Romance scenes are ordinary dialogues gated by `romance`, `romance_ready` and
`content` conditions; a choice's `branches` lets her answer depend on
whether she is ready, and the `romance` effect takes the step only after
she has said yes:

```json
{ "id": "warm", "text_key": "…", "next": "notyet",
  "branches": [{ "if": { "romance_ready": { "npc": "npc.my_pack.ferryman", "step": "courting" } }, "next": "yes" }] }
```

Write intimacy for the `mature` level as a fade to black. The core never
shows anything explicit, and nor should a pack.

`adult` must always be stated explicitly. Give every NPC enough sleep (about
8 h) and three meals: the test suite runs every NPC for 30 simulated days and
fails if any need reaches *critical*.

## Example: a practice activity

```json
{ "id": "activity.my_pack.sketch", "name_key": "…", "done_key": "…", "location_tags": ["study"],
  "durations": [60, 120],
  "practice": { "skill": "skill.ancient_civilizations", "xp_per_hour": 8 },
  "check": { "attribute": "int", "skill": "skill.ancient_civilizations", "dc": 13, "label_key": "…" },
  "mishap": { "need_deltas": { "need.energy": -5 }, "text_key": "…" },
  "outcome_keys": { "success": "…", "failure": "…" } }
```

A new species must keep its attribute modifiers within ±2 and totalling at
most +2, and set `min_player_age` to at least 18 and at least its
`maturity_age`.

## Example: an encounter

```json
{ "type": "encounter", "definitions": [{ "id": "encounter.my_pack.wolves", "name_key": "…", "intro_key": "…", "victory_key": "…",
  "enemies": [{ "enemy": "enemy.my_pack.wolf", "count": 2 }], "lethal": true,
  "ambush": { "location": "location.my_pack.pinewood", "hours": [{ "from": 18, "to": 24 }], "chance": 0.3 },
  "rescue": { "location": "location.lowmere.square", "text_key": "…" } }] }
```

Run `npm test` after adding enemies: the balance suite measures level-1 win
rates against core encounters and fails if they leave their design bands.

## Example: a conversation and a quest

```json
{ "type": "flag", "definitions": [{ "id": "MY_PACK_FERRY_PAID", "owner": "story", "type": "boolean", "default": false }] }
```

```json
{ "type": "dialogue", "definitions": [{ "id": "dialogue.my_pack.ferry", "npc": "npc.my_pack.ferryman",
  "offer": { "label_key": "dialogue.my_pack.ferry.offer", "conditions": { "hours": [7, 18] } },
  "start": "ask",
  "nodes": {
    "ask": { "text_key": "dialogue.my_pack.ferry.ask", "choices": [
      { "id": "pay", "text_key": "dialogue.my_pack.ferry.pay", "conditions": { "money": 5 }, "show_locked": true,
        "effects": [{ "money": -5 }, { "set_flag": { "flag": "MY_PACK_FERRY_PAID", "value": true } }], "next": "aboard" },
      { "id": "haggle", "text_key": "dialogue.my_pack.ferry.haggle",
        "check": { "attribute": "cha", "skill": "skill.negotiation", "dc": 12, "label_key": "story.check.persuade", "success": "aboard", "failure": "ask" } },
      { "id": "leave", "text_key": "dialogue.my_pack.ferry.leave", "next": "end" } ] },
    "aboard": { "text_key": "dialogue.my_pack.ferry.aboard", "effects": [{ "advance": 40 }], "end": true } } }] }
```

A quest's objectives are conditions; a stage completes when every required
one holds:

```json
{ "type": "quest", "definitions": [{ "id": "quest.my_pack.crossing", "name_key": "…", "summary_key": "…", "completion_key": "…",
  "stages": [{ "id": "cross", "journal_key": "…", "objectives": [{ "id": "paid", "text_key": "…", "condition": { "flag": "MY_PACK_FERRY_PAID" } }] }] }] }
```

Story events start scenes or add a line to the chronicle:

```json
{ "type": "story_event", "definitions": [{ "id": "story_event.my_pack.fog", "trigger": "arrive", "location": "location.lowmere.lakeshore",
  "conditions": { "hours": [5, 8] }, "chance": 0.3, "once": false, "cooldown_days": 3, "text_key": "story_event.my_pack.fog.text" }] }
```

Rules: flags your stories set must be owned by `story`; node and choice ids
are lower-case words; `seen` keys must name real dialogues, nodes, choices or
events; text may use `{player}`. Scenes must be answerable to an end: an event
scene cannot be walked away from.

## Example: a course, a job, a recipe, a fishing spot

```json
{ "type": "course", "definitions": [{ "id": "course.my_pack.navigation", "department": "department.natural",
  "name_key": "…", "description_key": "…", "instructor_key": "…", "skill": "skill.navigation",
  "location": "location.aetherion.lecture_wing", "sessions": [{ "weekday": "weekday.stone", "from": 13, "to": 15 }],
  "credits": 1, "exam": { "attribute": "wis", "dc": 12, "label_key": "…" } }] }
```

```json
{ "type": "job", "definitions": [{ "id": "job.my_pack.ferry_hand", "name_key": "…", "description_key": "…",
  "employer": "npc.my_pack.ferryman", "location": "location.lowmere.lakeshore",
  "shifts": [{ "from": 7, "to": 12 }], "wage": 5, "skill": "skill.navigation", "attribute": "wis", "dc": 12, "faction": "faction.lowmere" }] }
```

```json
{ "type": "recipe", "definitions": [{ "id": "recipe.my_pack.fish_pie", "name_key": "…", "kind": "cooking",
  "inputs": [{ "item": "item.lake_perch", "quantity": 2 }, { "item": "item.flour", "quantity": 1 }],
  "outputs": [{ "item": "item.my_pack.fish_pie", "quantity": 2 }],
  "skill": "skill.cooking", "attribute": "wis", "dc": 12, "minutes": 50, "station_tags": ["kitchen"] }] }
```

A harvest entry with a `population` takes from that ecosystem population and
is found less often as it shrinks; declare the population with a region,
capacity, growth and (optionally) its prey. Hidden places (`known_by_default:
false`) are revealed by the story effect `{ "discover": "location.…" }` —
that is how dungeons open room by room.

## Validate

```
npm run validate:content
```

## Saves and mods

Every save records the packs and fingerprints it was played with. Loading a
save whose packs are missing or changed shows a warning; the world still
loads. Policies for entities created by a removed mod arrive with the first
module that creates entities (see ROADMAP).
