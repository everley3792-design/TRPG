# Data Schema

Save schema version: **7** (`src/kernel/data/migrations/`).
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
| `world_rules(rule_id PK, value JSON, changed_at)` | rules | *(schema 3)* Every declared rule, written at world creation (and for rules added later, on load with their default) |
| `entity_needs(entity_id, need_id, value REAL 0–100, state ok/low/critical, updated_at)` | needs | *(schema 3)* 100 = satisfied. `updated_at` always equals world time (eager update) |
| `entity_activity(entity_id PK, activity_id, started_at)` | activities | *(schema 3)* Only exists inside an action; a committed row is an invariant violation |
| `region_weather(region_id PK, weather_id, since_minute, day_index, day_offset REAL)` | weather | *(schema 4)* Current weather of each region with a climate; temperature is computed, not stored |
| `need_entities(entity_id PK, mode detailed/abstract)` | needs | *(schema 5)* `detailed` = updated every tick (player); `abstract` = integrated by the owning module (NPCs) |
| `npc_state(npc_id PK, level 1–4, block_key, itinerary JSON, updated_at, plan_location, plan_activity, plan_started_at, plan_reason)` | npcs | *(schema 5; plan columns schema 8)* Simulation level, the schedule block in effect, legs `[{to, at}]` of the walk in progress, and what free will chose for the block |
| `characters(entity_id PK, name, species_id, background_id, age, legal_adult 0/1, gender, created_at)` | character | *(schema 6)* Player character now; NPC sheets later |
| `character_attributes(entity_id, attribute str…cha, score 1–20)` | character | *(schema 6)* Final scores (point buy + species) |
| `character_skills(entity_id, skill_id, level 0–5, xp)` | character | *(schema 6)* One row per declared skill; `xp ≥ threshold(level)` |
| `character_vitals(entity_id, hp, sp, experience, level 1–20, attribute_points, dead)` | character | *(schema 7)* Max HP/SP are derived, not stored |
| `wallets(entity_id, copper ≥ 0)`, `inventory_entries(entity_id, item_id, quantity > 0)`, `equipment(entity_id, slot, item_id)` | inventory | *(schema 7)* |
| `shop_stock(shop_id, item_id, quantity)`, `shop_state(shop_id, funds, restocked_day)` | shops | *(schema 7)* |
| `entity_conditions(entity_id, condition_id, applied_at, expires_at, source)` | conditions | *(schema 7)* Persistent conditions only |
| `combats(combat_id, encounter_id, status active/won/lost/fled, state JSON, started_at, ended_at)` | combat | *(schema 7)* At most one active |
| `knowledge(entity_id, key, value, learned_at)` | knowledge | *(schema 8)* Namespaced facts: `npc.name:<npc>`, `npc.likes:<npc>:<topic>`, `npc.gift_likes:<npc>:<item>`… |
| `memories(memory_id PK, owner_id, created_at, type, subject_id, location_id, importance 0–10, valence −5…5, text_key, params JSON, persistence lasting/fading, source_memory, source_entity)` | memory | *(schema 8)* ≤ 200 per owner; fading memories lose 1 importance every 3 days |
| `relationships(from_id, to_id, variable, value −100…100, updated_at)` | relationships | *(schema 8)* Directed; one row per variable (affection, trust, respect, familiarity; romance variables later without migration). A row means they have met |
| `social_ties(a_id, b_id, type, since)` | relationships | *(schema 8)* Family, friend, colleague, mentor, rival, neighbour — seeded from content; stories can add or remove ties |
| `story_meta(key, value)` | story | *(schema 9)* `start_day`: the day the world began (for "days since" conditions) |
| `story_conversation(slot = 1, dialogue_id, node_id, npc_id, source player/event/effect, started_at, transcript JSON, last_check JSON)` | story | *(schema 9)* At most one conversation |
| `story_seen(key, count, first_at, last_at)` | story | *(schema 9)* `dialogue.x` finished, `dialogue.x:node` reached, `dialogue.x:node:choice` chosen, `story_event.y` fired |
| `quests(quest_id, status active/completed/failed, stage_id, started_at, updated_at, ended_at)`, `quest_objectives(quest_id, stage_id, objective_id, done_at)` | story | *(schema 9)* A quest runs once |
| `chronicle(entry_id, at, kind quest/choice/event/ambient/note, text_key, params JSON, location_id, importance 1–5)` | story | *(schema 9)* Ambient entries capped at 300 |
| `enrollments(course_id, term, status enrolled/dropped/passed/failed, attended, score, grade, enrolled_at, ended_at)` | academy | *(schema 10)* term = year × 4 + season |
| `academy_attendance(kind class/club, ref_id, day, slot, at)`, `club_members(club_id, joined_at, meetings)`, `research_projects(research_id, status, hours, started_at, completed_at)` | academy | *(schema 10)* |
| `employment(job_id, status employed/quit/dismissed, hired_at, shifts, earned, performance, last_shift_day, missed)` | work | *(schema 10; `missed` schema 11)* scheduled shifts missed since the last worked; 3 → dismissed |
| `tenancies(residence_id, status active/ended, since, paid_until, ended_at, owned)` | housing | *(schema 10; `owned` schema 11)* Storage is the inventory of `storage:<residence>`; owned homes pay no rent and cannot be given up |
| `households(npc_id PK, residence_id, since)` | housing | *(schema 11)* NPCs who live with the player; their home for schedules and sleep |
| `party_members(npc_id PK, joined_at)` | party | *(schema 11)* at most two companions |
| `qualifications(qualification_id PK, awarded_at)` | academy | *(schema 11)* |
| `wellbeing(entity_id PK, stress, updated_at)` | wellbeing | *(schema 14)* |
| `tuition(term PK, due, paid, scholarship, created_at)` | academy | *(schema 14)* first term `bursary` |
| `households.shares_rent` | housing | *(schema 14)* a housemate pays half |
| `mana(entity_id PK, mp, corruption, updated_at, concentration)` | magic | *(schema 13)* no row = a full wellspring never drawn on |
| `spell_cooldowns(entity_id, spell_id, ready_at)` | magic | *(schema 13)* |
| `hook_state(hook_id PK, fired, last_fired)` | hooks | *(schema 12)* `once` and `cooldown_days` of mod hooks |
| `romances(npc_id PK, state none/courting/dating/partners/declined/ended, since, dates, last_date_day, cooldown_until, invited_at, flirt_day, flirts)` | romance | *(schema 11)* `noticed` is derived, never stored; partnership is also a `partner` social tie |
| `plots(plot_id, location_id, crop_id, planted_at, last_watered, growth, status)` | farming | *(schema 10)* `plot_id` = `<location>#n` |
| `reputation(faction_id, value −100…100, updated_at)` | factions | *(schema 10)* |
| `populations(population_id, value ≥ 0, updated_day)` | ecosystem | *(schema 10)* |

Retention: `GameRuntime.prune()` runs before each save and keeps the latest
5,000 actions and 10,000 non-deduplicated events. Dedupe-keyed events are
never pruned.

## Static definitions (content packs, not in saves)

| Type | Key fields | Notes |
|---|---|---|
| `calendar` | `minutes_per_hour`, `hours_per_day`, `weekdays[]`, `seasons[{id, days}]`, `epoch_year`, `era_key` | Core: 24 h, 7-day week, 4 × 30-day seasons = 120-day year |
| `flag` | `id` (SCREAMING_SNAKE), `owner` (module id), `type` ∈ boolean/integer/enum/string, `default`, constraints, optional enum `transitions` | Undeclared flags cannot be written |
| `world_preset` | `calendar`, `start_location`, `start_minute` | References checked at load |
| `region` | `name_key`, `description_key`, `map{x,y}` (world map, 0–100), optional `climate` | No climate = no weather |
| `location` | `region`, optional `parent`, `name_key`, `description_key`, `kind` (district/building/room/outdoor/landmark/wilderness), `environment` (indoor/outdoor/covered), `map{x,y}` (region map, 0–100), `known_by_default`, `connections[{to, minutes, mode='walk', bidirectional=true}]`, `tags[]` | Whole-registry checks: no parent cycles, parent in same region, no self-loops, each edge declared once, known places reachable from a start (warning) |
| `rule` | `name_key`, `description_key`, `category`, `new_game_only`, `type` boolean / number (`min`, `max`, `step`) / enum (`values`), `default` | Defaults checked against the type |
| `rule_preset` | `name_key`, `description_key`, `recommended`, `order`, `values{ruleId: value}` | Values checked against each rule |
| `need` | `name_key`, `enabled_by_rule` (boolean rule), `initial`, `decay_per_hour`, `low`, `critical`, `order` | `critical < low` |
| `activity` | `name_key`, `done_key` (required if player-selectable), `doing_key` (third person), `practice{skill, xp_per_hour}`, `check{attribute, skill?, dc, label_key}`, `mishap{need_deltas, text_key}` (on critical failure), `outcome_keys{outcome: key}`, `player_selectable`, `location_tags[]`, `hours[{from,to}]`, `durations[]`, `any_duration`, `until_full{need, max_minutes, label_key}`, `refuse_if_above{need, value, reason_key}`, `need_rates{needId: per hour}`, `hours_key`, `npc_role` (obligation/routine/free — how NPC free will treats a block doing this) | Travel in mode M uses `activity.travel.M` if defined |
| `weather` | `name_key`, `description_key`, `precipitation` (none/rain/snow), `temp_modifier`, `min_temp`/`max_temp` (on base temperature), `travel_multiplier` (≥1), `exposure_rates{need: per hour}` (outdoors), `magical` | |
| `climate` | `persistence` (0–0.95), `seasons{seasonId: {temp_mean, temp_range, diurnal, weather{weatherId: weight}}}` | Every calendar season covered; some weather possible at every reachable temperature |
| `schedule` | `blocks[{days?, from, to, location ('home' or id), activity}]`, `default{location, activity}` | Blocks inside the day, weekdays real, no overlaps per weekday |
| `npc` | `name_key`, `epithet_key`, `description_key`, `age`, **`adult` (explicit)**, `importance` (important/ordinary), `home`, `schedule`, `tags`, `personality{sociability, warmth, curiosity, discipline, boldness}` (−3…3), `values[]`, `interests[]`/`dislikes[]` (topics), `gift_likes[]`/`gift_dislikes[]` (item ids or `category:<c>`) | Every place in the schedule reachable from home; topics exist |
| `topic` | `name_key`, `place_tags[]` (where people interested in it like to spend free time) | |
| `dialogue` | `npc?`, `offer{label_key, conditions?, priority, once}?`, `start`, `nodes{id: {speaker?, text_key, effects[], next \| choices[{id, text_key, conditions?, show_locked, once, effects[], next \| check{attribute, skill?, dc, label_key, success, failure, partial?, critical_failure?}, chronicle_key?}] \| end}}` | Graph checked on parse (targets exist, all reachable, one way on); `next: "end"` on a choice closes the conversation |
| `story_event` | `trigger` start/arrive/hour/victory (`encounter`), `location?`, `conditions?`, `chance`, `priority`, `once`, `cooldown_days?`, `wakes`, `dialogue?` or `text_key`, `effects[]` | |
| `department` | `name_key`, `description_key`, `location` | |
| `course` | `department`, `name_key`, `description_key`, `instructor_key`, `skill`, `location`, `sessions[{weekday, from, to}]`, `credits` 1–4, `requires{skill, level}`, `xp_per_session`, `exam{attribute, dc, label_key}`, `terms[]` | |
| `club` | `name_key`, `description_key`, `location`, `meets[]`, `skill`, `xp_per_meeting`, `members[]`, `dues`, `join_conditions` | |
| `research` | `name_key`, `description_key`, `skill`, `level`, `hours`, `location_tags[]`, `check{attribute, dc, label_key}`, `rewards[effects]`, `completion_key`, `conditions` | |
| `job` | `name_key`, `description_key`, `employer`, `location`, `shifts[{weekdays[], from, to}]`, `wage`, `skill`, `attribute`, `dc`, `requires{skill, level, regard, reputation}`, `faction` | |
| `residence` | `name_key`, `description_key`, `location`, `rent_per_week`, `comfort` 0.6–1.6, `storage_kg`, `landlord`, `starting` | |
| `recipe` | `name_key`, `kind` cooking/crafting/alchemy, `inputs[]`, `outputs[]`, `skill`, `attribute`, `dc`, `minutes`, `station_tags[]`, `level` | Level > 0 needs knowledge `recipe:<id>` |
| `crop` | `name_key`, `seed`, `days`, `seasons[]`, `water_every`, `harvest{item, min, max}` | |
| `harvest_table` | `name_key`, `kind` fishing/foraging/mining/trapping, `location_tags[]`, `hours`, `skill`, `attribute`, `dc`, `minutes`, `tool`, `entries[{item, weight, seasons, min_level, population}]` | |
| `faction` | `name_key`, `description_key`, `ranks[{min, name_key}]`, `members[]`, `initial` | |
| `population` | `name_key`, `region`, `kind`, `capacity`, `initial`, `growth`, `prey`, `predation` | |
| `quest` | `name_key`, `summary_key`, `giver?`, `category` main/side/personal, `stages[{id, journal_key, objectives[{id, text_key, condition, optional}], on_complete[], next?}]`, `on_complete[]`, `on_fail[]`, `fail_if?`, `deadline_days?`, `completion_key`, `failure_key?` | Stages and `next` checked |
| *conditions* | `all`/`any`/`not`, `flag{eq,gte,lte}`, `quest{status,stage}`, `regard{npc,variable,gte,lte,stage}`, `knows`, `item{count}`, `money`, `hours[from,to)`, `weekday[]`, `day{gte,lte}`, `at`, `in_region`, `present`, `visited`, `skill{level}`, `attribute{score}`, `need{gte,lte}`, `seen{count,within_days}`, `reputation{faction,gte,lte}`, `course{id,status}`, `job`, `club`, `research`, `population{id,gte,lte}` | Unknown `seen` keys and quest stages are load errors |
| *effects* | `set_flag`, `add_flag`, `regard`, `npc_regard`, `tie`, `meet`, `give`, `take`, `money`, `learn`, `npc_remembers`, `start_quest`, `quest_stage`, `complete_quest`, `fail_quest`, `advance`, `need`, `practice`, `experience`, `combat`, `chronicle`, `reputation`, `discover`, `population` | Flags set by stories must be owned by `story` |
| `social_tie` | `a`, `b` (NPCs), `type`, `values{affection, trust, respect, familiarity}`, optional `b_to_a` | Seeded once per world (new worlds and on load) |
| `skill` | `name_key`, `description_key`, `attribute`, `category` | 36 in core |
| `species` | `name_key`, `description_key`, `biology_key`, `playable`, `lifespan`, `maturity_age`, `min_player_age` (≥ 18, ≥ maturity), `max_player_age`, `attribute_modifiers`, `need_multipliers`, `temperature_tolerance{cold, heat}` | Modifiers within ±2, total ≤ +2 |
| `background` | `name_key`, `description_key`, `skills[]` (start at Beginner), `starting_money`, `starting_items[]` | Distinct skills |
| `attribute_preset` | `name_key`, `description_key`, `scores` | Must be a legal point buy |
| `currency` | `name_key`, `symbol_key`, `value` (copper) | |
| `item` | `name_key`, `description_key`, `category`, `weight` (kg), `value` (copper), `max_stack`, `consumable{minutes, need_deltas, remove_conditions, heal, usable_in_combat}`, `equipment{slot, two_handed, weapon{damage, damage_type, attribute, skill, reach}, armor{ac, max_dex}, temperature_tolerance}`, `bound` (story item: cannot be sold, discarded or given), `teaches_spell`, `equipment.focus{casting, mana}` | |
| `shop` | `name_key`, `location`, `keeper` (NPC), `markup`, `buys_at`, `buys_categories`, `funds`, `stock[{item, quantity, restock_per_day}]` | |
| `condition` | `name_key`, `description_key`, `scope` combat/persistent, `rounds`/`minutes`, `save{attribute, dc}`, `from_needs[]`, `effects{check_modifier, attack_disadvantage, ac_modifier, damage_modifier, skip_turn, damage_per_turn, damage_type, need_rates, travel_multiplier}` | Combat conditions need `rounds` |
| `enemy` | `creature_type`, `level`, `hp`, `ac`, `initiative`, `attacks[{to_hit, damage, damage_type, applies{condition, chance}}]`, `resistances`, `temperament`, `experience`, `loot[]` | |
| `npc` (0.13.0 additions) | `combat{level, hp, ac, initiative, attacks[]}` (can be a companion); `romance{open, pace slow/steady/quick, exclusive, boundaries[not_at_work, private, slow], with_npcs}` — anyone with `open` or `with_npcs` must be `adult: true` and age ≥ 18 (load-time check) | |
| `discipline` | `name_key`, `description_key`, `skill`, `attribute`, `corrupting`, `sigil` | |
| `spell` | `discipline`, `level` 1–5, `requires[]`, `upgrade`, `mana`, `stamina`, `use` combat/world/both, `minutes`, `range`, `target` self/ally/enemy/all_enemies/place, `duration`, `concentration`, `cooldown_minutes`, `components[{item, quantity, consumed}]`, `dc`, `resist`, `effects{damage{dice,type}, heal, condition, summon, cleanse[], world[], drain}`, `environment{hindered_by[], helped_by_tags[]}`, `backlash{damage, condition, mana_burn}` | Known as knowledge `spell:<id>` |
| `hook` | `on` (whitelisted event), `match{field: value}`, `conditions`, `effects[]` (no `combat`), `once`, `cooldown_days`, `chance` | See MODDING_GUIDE |
| `theme` | `name_key`, `scheme` dark/light, `colors{ink, ink_raised, plum, slate, brass, parchment, forest, arcane, crimson}` (#rrggbb), `order` | |
| `qualification` | `name_key`, `description_key`, `credits`, `required[]` (courses), `rewards[]` (story effects) | Awarded when its credits and courses are passed |
| `encounter` | `enemies[{enemy, count}]`, `lethal`, `ambush{location, hours, chance}`, `rescue{location, text_key}`, `intro_key`, `victory_key` | |
| `temperature_band` | `name_key`, `from` (inclusive) / `to` (exclusive) °C, `exposure_rates` (outdoors and under cover) | Bands must not overlap |
| `strings` | `locale`, `strings{key: text}` | Tables for one locale merge in load order |

ID conventions: pack ids `^[a-z][a-z0-9_-]{1,63}$`; definition ids dotted
lowercase (`calendar.elyndra_mended_sky`); flags `^[A-Z][A-Z0-9_]{2,95}$`;
string keys dotted lowercase with at least one dot.

## Planned tables (not yet created)

Per GDD Part 20.6: `players`, businesses, … (`households` and owned homes arrived in schema 11). Each will arrive with
its owning module and a new migration.
