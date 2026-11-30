# API Reference (kernel)

## Commands

| Command | Owner | Payload | Result | Events |
|---|---|---|---|---|
| `kernel.new_game` | kernel | `{ seed, presetId, rules }` — `source` must be `system` | `{ presetId }` | `world.created` (dedupe) |
| `clock.advance` | clock | `{ minutes: 1…43200, reason }` | `{ from, to }` | `time.advanced`, `time.day_started` (dedupe `day:N`), `time.season_started` (dedupe), `time.year_started` (dedupe) |
| `kernel.after_load` | kernel | `{}` — `source` must be `system`; runs automatically on every load | `{ modules }` | — |
| `world.travel` | world | `{ to, entity='player' }` — the player may only move themself; destination and route must be known | `{ from, to, minutes, path }` | per leg: `time.*` (via `clock.advance`), `world.entity_moved`, `world.location_first_visit` (dedupe); then `world.travel_completed` |
| `world.place` | world | `{ entity, location }` — modules/system only | `{ from, to }` | `world.entity_moved` (mode `placed`) |
| `world.discover` | world | `{ entity='player', location }` — modules/system only | `{ discovered }` | `world.location_discovered` (dedupe) |
| `rules.set` | rules | `{ rule, value }` — refused for `new_game_only` rules and invalid values | `{ changed }` | `rules.changed { rule, from, to }` |
| `needs.adjust` | needs | `{ entity, need, delta, reason }` — modules only | `{ value }` | `needs.state_changed` if a threshold is crossed |
| `activities.perform` | activities | `{ activity, minutes }` or `{ activity, untilFull: true }` — player; must be available here and now | `{ minutes, stoppedEarly, done_key }` | `time.*`, `needs.state_changed`, `activities.completed` |
| `activities.set` / `activities.clear` | activities | `{ entity, activity }` / `{ entity }` — modules only (travel uses these) | `{ previous }` / null | — |
| `weather.set` | weather | `{ region, weather }` — modules/system only | `{ changed }` | `weather.changed { region, from, to, at }` |
| `world.move` | world | `{ entity, to, at? }` — adjacent step, no clock change, modules only | `{ from, to }` | `world.entity_moved` |
| `needs.track` | needs | `{ entity, mode }` — modules only | `{ mode }` | — |
| `needs.integrate` | needs | `{ entity, segments[{activity, minutes, location?}], multipliers? }` — abstract entities; segments must cover exactly the time since last update | null | `needs.state_changed` |
| `character.create` | character | `{ name, species, background, age, adult: true, attributes }` — player, once | `{ created }` | `character.created` |
| `character.practice` | character | `{ entity, skill, xp, source: self/instruction }` — modules only | `{ gained, level, improved, capped }` | `character.skill_improved` |
| `dice.check` | dice | `{ entity, attribute, skill?, dc, label_key, advantage?, disadvantage?, modifiers?, hidden? }` — modules only | full `CheckOutcome` | `dice.rolled` |
| `inventory.use` / `equip` / `unequip` / `discard` | inventory | player: `{ item }` / `{ item }` / `{ slot }` / `{ item, quantity }` | | `inventory.item_used` |
| `inventory.give` / `take` / `adjust_money` | inventory | modules only | | `inventory.item_acquired`, `inventory.money_changed` |
| `shops.buy` / `shops.sell` | shops | player: `{ shop, item, quantity }` — keeper must be present | `{ cost }` / `{ paid }` | `shops.traded` |
| `conditions.apply` / `remove` | conditions | modules only | | `conditions.applied` / `removed` |
| `character.damage` / `heal` / `set_vitals` / `gain_experience` / `die` | character | modules only | | `character.hp_changed`, `character.level_up`, `character.died` |
| `character.raise_attribute` | character | player: `{ attribute }` — needs an attribute point | `{ score }` | `character.attribute_raised` |
| `combat.start` | combat | modules/system: `{ encounter }` | `{ combat }` | `combat.started` |
| `combat.act` | combat | player: `{ action: attack/power_strike/defend/second_wind/item/flee/auto, target?, item? }` | `{ combat }` | `dice.rolled`, `combat.ended` |
| `combat.set_auto` | combat | player: `{ auto }` | | |
| `social.introduce` | social | player: `{ npc }` — present, awake, not yet introduced; 5 min; CHA (Persuasion) DC 10 | `{ check, attitude, stage, heardOf }` | `dice.rolled`, `relationships.changed`, `social.interacted` |
| `social.chat` | social | player: `{ npc, topic }` — introduced; 15 min; DC 10 (+3 disliked, −2 liked) | `{ check, reaction, learned, diminished, attitude, stage }` | same |
| `social.compliment` / `social.rude` | social | player: `{ npc }`; 5 / 2 min | | same |
| `social.gift` | social | player: `{ npc, item }` — not equipped; two per person per day | `{ reaction: loved/accepted/disliked }` | same |
| `story.start` | story | player: `{ dialogue }` — offered, conditions hold, the person present and awake | `{ dialogue }` | `story.dialogue_started`, `story.node_entered` |
| `story.choose` | story | player: `{ choice }` — visible and available at the current node | `{ ended, check }` | `story.choice_made`, `dice.rolled`, `story.node_entered`, quest events |
| `story.continue` / `story.leave` | story | player: `{}` — leave only at an end node or from a conversation the player started | | `story.dialogue_ended` |
| `academy.enroll` / `drop` / `attend` / `take_exam` | academy | player: `{ course }` | attend: `{ check, minutes, counted, practice }`; exam: `{ check, grade, passed, attendanceBonus }` | `academy.*` |
| `academy.join_club` / `leave_club` / `attend_club` | academy | player: `{ club }` | | `academy.club_*` |
| `academy.start_research` / `academy.research` | academy | player: `{ research }` / `{ research, hours 1–6 }` | `{ check, progress, hours, completed }` | `academy.research_completed` |
| `work.apply` / `quit` / `shift` | work | player: `{ job }` | shift: `{ check, minutes, pay, practice, dismissed }` | `work.*` |
| `work.stall` | work | player: `{ items[{item, quantity}] }` at `market_stalls` 08–13 | `{ check, copper }` | `work.stall_sold` |
| `housing.rent` / `leave` | housing | player: `{ residence }` — an owned home cannot be left (`housing.owned_home`) | | `housing.moved_in` / `moved_out` / `evicted` / `rent_paid` |
| `housing.buy` | housing | player: `{ residence }` with a `price`, standing there | | `housing.bought` |
| `housing.invite_home` / `ask_to_leave` | housing | player: `{ npc, residence }` (a non-dormitory home of yours; partners or close friends with affection ≥ 60, trust ≥ 50) / `{ npc }` | | `housing.household_joined` / `household_left` |
| `party.invite` / `dismiss` | party | player: `{ npc }` — has `combat`, here, a friend (or dating/partners), not working; max 2 | `{ members }` | `party.joined` / `party.left` |
| `party.join` / `leave` | party | modules/stories: `{ npc, reason }` | | |
| `wellbeing.adjust` | wellbeing | modules/stories: `{ delta, reason }` | `{ stress }` | `wellbeing.band_changed` |
| `academy.pay_tuition` | academy | player: `{ amount? }` on campus | `{ paid }` | `academy.tuition_paid` (`academy.tuition_due` each term) |
| `housing.share` | housing | player: `{ npc, residence }` a rented home, a friend with trust ≥ 30 | | `housing.household_joined` |
| `story.scene` | story | modules: `{ dialogue }` (no offer needed) | | |
| `magic.cast` | magic | player: `{ spell }` outside fights (`use` world/both) | `{ check, strength, backlash }` | `magic.cast`, `magic.backlash` |
| `magic.study` | magic | player: `{ item }` a book with `teaches_spell` | `{ check, learned, spell, minutes }` | `magic.learned` |
| `magic.channel` | magic | modules (combat): `{ spell }` — spend, roll, price | `{ check, strength, backlash, saveDc }` | `magic.cast` |
| `magic.restore` | magic | modules: `{ amount }` | `{ mp }` | |
| `combat.act { action: 'cast', spell, target? }` | combat | player | | |
| `romance.flirt` | romance | player: `{ npc }` — CHA (Persuasion), ≤ 3 a day with diminishing returns | `{ check, landed, state }` | `relationships.changed` |
| `romance.ask` | romance | player: `{ npc, step courting/dating/partners }` — she decides | `{ accepted, step, answer? not_yet/no }` | `romance.changed` / `romance.declined` |
| `romance.respond` | romance | player: `{ npc, accept }` to her invitation | `{ accepted }` | |
| `romance.date` | romance | player: `{ npc, kind walk/meal/music/garden/stargaze/study }` — 120 min, once a day, the place must suit | `{ check, minutes, loved, first, ready }` | `romance.date` |
| `romance.together` | romance | player: `{ npc }` — partners, private, her home or yours, 19–02 | `{ willing, mature, text_key }` (mature = fade to black) | `romance.together` |
| `romance.end` | romance | player: `{ npc }` | | `romance.changed` |
| `romance.step` | romance | modules/stories: `{ npc, step | end }` (after she said yes in a scene) | | `romance.changed` |
| `housing.store` / `retrieve` | housing | player: `{ residence, item, quantity }` | | |
| `crafting.make` | crafting | player: `{ recipe, batches 1–6 }` | `{ check, made, outputs, minutes }` | `crafting.made` |
| `farming.plant` / `water` / `harvest` / `clear` | farming | player: `{ plot, crop? }` | harvest: `{ item, quantity }` | `farming.*` |
| `gathering.go` | gathering | player: `{ table }` | `{ check, minutes, items }` | `gathering.found` |
| `factions.adjust` / `ecosystem.take` / `ecosystem.adjust` / `activities.spend` / `story.apply` | modules | | | |
| `relationships.tie` | relationships | modules: `{ a, b, type, remove? }` | `{ changed }` | `relationships.tie_changed` |
| `relationships.adjust` | relationships | modules: `{ from, to, deltas, reason, quiet? }` — clamped to ±100 | relationship | `relationships.changed` (unless quiet), `relationships.stage_changed` |
| `memory.record` | memory | modules: `{ owner, type, subject?, location?, importance, valence, text_key, params, persistence, source_memory?, source_entity? }` | `{ memory }` | `memory.formed` (importance ≥ 6) |
| `knowledge.learn` | knowledge | modules: `{ entity, key, value? }` | `{ fresh }` | `knowledge.learned` |
| `flags.set` | flags | `{ flag, value }` — caller must be the flag's declared owner or `system` | `{ changed }` | `world.flag_changed { flag, from, to }` |

## Queries

| Query | Returns |
|---|---|
| `clock.now` | `WorldDate & { calendarId }` — minuteOfEpoch, year, yearIndex, seasonIndex/Id, dayOfSeason, dayOfYear, dayIndex, weekdayIndex/Id, hour, minute |
| `clock.calendar` | the active `CalendarDef` |
| `flags.get { flag }` | value (stored or declared default) |
| `flags.all` | `Record<flag, value>` for every declared flag |
| `session.info` | `{ worldSeed, presetId, rules, createdAt, createdWithVersion, playtimeSeconds }` |
| `session.content_lock` | packs this world has used |
| `world.location_of { entity }` | `{ locationId, sinceMinute }` or null |
| `world.here { entity? }` | `HereView`: location, region, parent, sinceMinute, visitCount, known exits with `minutes` (weather-adjusted) and `baseMinutes`, other occupants |
| `world.map { region?, entity? }` | `MapView`: known nodes (visited/current), edges inside the region, links to other regions |
| `world.route { to, entity? }` | `{ ok: true, from, hops, minutes }` or `{ ok: false, reason }` |
| `world.occupants { location }` | entity ids at a location |
| `world.regions` | all region definitions |
| `rules.get { rule }` / `rules.all` | value / `{ def, value, locked }[]` |
| `rules.presets` | rule presets, recommended first |
| `needs.of { entity? }` | `{ id, name_key, value, state, enabled, ratePerHour }[]` |
| `weather.region { region }` | `{ region, weather, temperature, band, sinceMinute }` or null (no climate) |
| `weather.here { entity? }` | the same plus the location's `environment` |
| `weather.exposure { entity }` | per-hour need changes from weather and temperature at the entity's location (empty indoors or when the rule is off) |
| `weather.leg_multiplier { from, to }` | walking-time multiplier for a leg |
| `needs.mode { entity }` / `needs.last_update { entity }` / `needs.values { entity }` | tracking mode / minute of last update / values and states without rates (cheap) |
| `inventory.item_names` | every item id with its name key (for journals: gifts leave the inventory) |
| `weather.exposure_at { location }` | exposure for anyone standing there now |
| `npcs.at { location }` | NPCs present: `{ id, epithet_key, description_key, activity{id, doing_key}, level, name_key, attitude }` — `name_key` only once introduced |
| `npcs.state { npc }` | `{ level, blockKey, itinerary, location, activity, plan{location, activity, reason, since} }` |
| `social.person { npc }` | what the player can see: name (if known), attitude, stage, learned likes/dislikes/gift preferences, known ties, the player's journal |
| `social.people` / `social.topics` | people the player knows / conversation topics |
| `relationships.get { from, to }` / `.of { entity }` / `.ties { entity }` | values + stage + met / all of an entity's / social ties |
| `memory.of { owner, subject?, limit? }` / `.strongest` / `.opinion` / `.count_since` / `.heard` | memories / most important about a subject / importance-weighted feeling −5…5 / count by type since / whether a story (by root) was heard |
| `knowledge.has { entity, key }` / `knowledge.list { entity, prefix }` | facts known |
| `story.active` | the conversation: speaker, line, choices (with check DC and the player's bonus, locked ones marked), transcript, last check, `{player}` param — or null |
| `story.offers { npc }` | conversations the player can start with this person now |
| `story.quests` / `story.quest { id }` | quests with current stage, objectives (live), outcome / one quest's status and stage |
| `story.chronicle { kinds?, limit? }` / `story.recent { location?, minutes? }` | the record / what just happened here (ambient life, events). Params ending `_key` are display keys |
| `story.seen { key }` | how often a story step happened |
| `world.visits { location, entity? }` / `world.base_minutes { from, to }` | arrivals at a place / memoised base walking time |
| `academy.term` / `courses` / `transcript` / `clubs` / `projects` / `here` | term day and credits / this term's catalogue with status / grades and GPA / clubs / research / what can be done here now |
| `work.jobs` / `work.here` / `work.holds { job }` | |
| `housing.residences` / `housing.storage { residence }` / `housing.may_rest` | |
| `crafting.recipes { kind? }` / `farming.plots { location? }` / `farming.crops` / `gathering.here` | |
| `factions.all` / `factions.reputation { faction }` / `factions.standing { npc }` / `ecosystem.share { id }` / `ecosystem.of_region { region }` | |
| `story.holds { condition }` | evaluate a content condition |
| `wellbeing.state` / `academy.tuition` / `academy.year` | stress and its band; fees this term, owed, scholarship, blocked; academic year |
| `magic.state` / `magic.spell { spell }` / `magic.castable { spell, context }` / `magic.save_dc { spell }` / `magic.books` | the wellspring, known spells with every rule and why each cannot be cast now; books and why each cannot be studied |
| `party.members` / `party.view` / `party.can_fight { npc }` | companions |
| `housing.household` / `housing.home_of { npc }` | who lives with you / where an NPC sleeps (household home or content home) |
| `academy.qualifications` | every qualification with `awarded_at` |
| `romance.view { npc }` | qualitative only: state, warmth (distant/warming/close/ready), next step, boundaries, exclusive, invited, cooling off, dates, content level |
| `romance.state { npc }` / `romance.ready { npc, step }` / `romance.all` / `romance.content_level` | |
| `npcs.levels` | count of NPCs per level |
| `character.sheet { entity? }` | name, species, background, age, attributes {score, modifier}, skills {level, xp, next, capped} — or null |
| `character.check_bonus { entity, attribute, skill? }` | `{ attributeModifier, skillBonus, level }` |
| `character.need_multipliers` / `character.temperature_tolerance` `{ entity }` | species traits |
| `inventory.of { entity? }` | money, items, equipment, weight, capacity, encumbrance |
| `shops.here { entity? }` | shops at the location: open?, stock with prices, what they would buy, funds |
| `conditions.of` / `conditions.effects` `{ entity }` | active conditions / combined effects |
| `character.vitals { entity? }` | HP, SP, level, experience, attribute points, AC, initiative, capacity, weapon, dead |
| `combat.active` / `combat.view { id? }` | active fight id / full fight state and result |
| `activities.current { entity }` | `{ activityId, startedAt }` or null |
| `activities.available { entity? }` | activities possible at this location (with `check` and `practice` info): `{ id, name_key, durations, anyDuration, untilFull, available, reason }` — impossible-here activities are omitted, not-now ones carry a reason |

## Writing a module

```ts
export const weatherModule: GameModule = {
  id: 'weather',
  dependsOn: ['clock'],
  ownsTables: ['weather_state'],            // add the table in a new migration
  install(api) {
    api.query('weather.current', (ctx) => ctx.db.get('SELECT … FROM weather_state'));
    api.command({ type: 'weather.roll', owner: 'weather', schema: z.strictObject({}),
      execute(ctx) { const r = ctx.rng('weather'); /* write weather_state */ ctx.emit({ type: 'weather.changed', payload: {} }); } });
    api.on('time.day_started', (ctx) => { ctx.dispatch('weather.roll', {}); }, { order: 20 });
  },
  initialize(ctx, setup) { /* seed initial rows inside the new-game action */ },
  verify(ctx) { return []; /* invariant problems after load */ },
};
```

`CommandContext`: `db`, `content`, `query`, `worldMinute()`, `actionId`,
`actor`, `source`, `log`, `rng(stream)`, `nextId(prefix)`, `emit(spec)`,
`dispatch(type, payload)` — synchronous: the nested command's events and their
reactions are delivered before it returns. `settle()` delivers the
command's own pending events immediately. Queries receive a read-only
connection (`ctx.db` in a query cannot write).

Optional module hook `onLoad(ctx)` runs inside `kernel.after_load` for
content-aware save upgrades.

Rules: commands and queries must be namespaced `<module>.*`; write only your
own tables; never use `Math.random`/wall-clock time; transactions are
synchronous — no `await` inside `execute` or handlers.

## Engine (host API, async)

Mods and tools (0.14.0): `mods()` → `{ loaded, next, pendingRestart, unreadable }`; `installMod(bytes)`; `uninstallMod(id)`; `setModEnabled(id, on)`; `setModOrder(id, n | null)` — each returns the same view, changes apply on restart. `listSaves()` adds `compat { missing[{id, version, installed}], changed[], added[] }` per save. `inspect()` → packs with counts by type, load issues, analysis findings, dialogues; `dialogueFlow(id)` → nodes, choices, conditions, checks, branches. `newGameOptions()` adds `themes`. Query `hooks.state { hook }`; event `hooks.fired { hook, on }`.


`newGame(setup)`, `load(slot)`, `dispatch(type, payload, opts?)`,
`query(name, args?)`, `snapshot()`, `save(slot, kind?, label?)`,
`autosave(reason)`, `listSaves()`, `deleteSave(slot)`, `exportSave(slot)`,
`importSave(slot, bytes)`, `closeSession()`, `diagnostics()`,
`newGameOptions()` (rule presets, world presets, playable species,
backgrounds, attribute presets, skills — no world required).
`newGame` accepts `{ seed, presetId, rulePreset?, rules, character? }`. All calls are
serialised. From the UI thread they are reached as `kernel.api.*` through the
worker.

## Error codes

`VALIDATION`, `NOT_FOUND`, `CONFLICT`, `PERMISSION`, `INVARIANT`, `LIMIT`,
`STORAGE`, `CORRUPT_SAVE`, `INCOMPATIBLE_SAVE`, `CONTENT`, `NO_SESSION`.
