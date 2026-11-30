# Changelog

All notable changes. Versions follow semantic versioning; the save schema
version is tracked separately (docs/DATA_SCHEMA.md).

## [0.18.1] — 2026-11-30

Setting and prose rewrite (docs/WORLD_BIBLE.md §0–4, rules §1). Content ids
are unchanged; every player-visible line was rewritten.

### Changed
- Seamist City is now an English collegiate city: St. Laurent College (eleven
  colleges, quads, porters, Hall), College Street, the Old Harbour, Crown
  Street, Starlight Hill, Mirror Lake and the Mistwood. Trams, a branch railway,
  a night omnibus and ferries replace the metro.
- Money is pounds and pence (£1.20), stored in pence; all prices, wages, rents,
  fares, tuition (£700 a term) and story amounts were converted.
- Climate: a cooler North Sea coast with winter gales.
- Every scene (opening, Chapter One, sixteen meetings, thirty-two romance
  scenes, thirty-two evening and intimacy scenes, thirty-one chance events),
  every place, person, item, shop, course, club, job, home, species and
  background was rewritten in the register of a translated literary novel.
- Supporting cast renamed where the old names did not fit (Jasper Holt, Dora
  Bramble, Mrs Hughes, Old Bram, Wynn, Mrs Judd, Mr Quill and others).
- Character-creation name lists are European.

### Note
- Saves made with 0.18.0 still load, but money in them was counted in the old
  unit (it now reads as pence: a 0.18.0 purse of 4,000 shows as £40.00).

## [0.18.0] — 2026-11-30

The world reset (docs/ROADMAP.md R1–R5, docs/WORLD_BIBLE.md, ADR-0019). Every
line of old setting text, every old place and every old NPC is gone; the game
now takes place in Seamist City and at St. Laurent University of Arcane &
Applied Sciences. Saves from 0.17.0 and earlier are **refused** (they belong to
the old world); save schema stays 14, fixture v0.18.0 added.

### Added
- Seamist City: 10 regions, 72 places (campus, University District, Central,
  Old Port, Rust Tooth, Starlight Hill, Mirror Lake, the Mist Belt, the sea and
  the ruins below), a calendar with the Confluence epoch, the Seamist dollar
  (元), two climates and seven weathers.
- Transit: metro, night bus and ferry legs alongside walking, each with a fare
  and service hours (which may run past midnight); fares are charged per leg;
  closed or unaffordable legs are shown and disabled; a walking route is used
  when the player cannot pay.
- People: 59 NPCs — 16 adult heroines (12 on campus, 4 in town) with
  secrets, values, likes, boundaries and romance pace, and 43 supporting
  characters (shopkeepers, staff, faction figures). Schedules are normalised
  for sleep, washing, meals and social time; 31 social ties; 6 factions.
- Creation: 13 peoples and 9 backgrounds; the name is the single free-text
  field in the game (with suggestions and a roll button kept).
- University: 8 departments, 15 courses, 11 clubs, 4 research projects,
  3 qualifications; tuition 28,000 元 a term, at most 12 credits.
- Life: 91 items, 13 shops, 10 jobs, 6 homes (rent or buy), 13 recipes,
  3 crops, 7 harvest tables, 9 encounters and 10 enemies.
- Magic: 8 disciplines and 17 spells rewritten for the new world; six books.
- Story (Traditional Chinese first): the arrival on the red line, the opening
  ceremony and the thirteenth bell, North Hall and three roommates, course
  week; Chapter One of the main story ("The Thirteenth Bell": the forum post,
  Jay's return, Agnes in the restricted stacks, Elena and the drowned bell);
  meetings for the heroines; romance sparks and confessions; quiet evenings
  and intimacy scenes (consent beat, fade to black); 28 random events.

### Changed
- Engine: `WORLD_ERA = 0.18.0`; loading an older save fails with
  `INCOMPATIBLE_SAVE {legacy: true}` and the save list marks it.
- Scene text keeps its line breaks on screen.

### Removed
- All pre-0.18 content: Aetherion, Lowmere, Thornwood, the Undercroft, their
  people, quests and stories (Acts I–II, side quests).

## [0.17.0] — 2026-11-30

The visual overhaul (docs/UI_AUDIT.md, ADR-0018). No gameplay, kernel or
save-schema changes (schema stays 14); fixture v0.17.0 added.

### Added
- Design system: a semantic colour layer over the nine palette tokens
  (background, surface, text, border, accent, success/warning/danger/info,
  disabled) so every theme — including mod themes — gets every role; type,
  radius, elevation, z-index and motion scales.
- Icon set: 53 original line icons (inline SVG, 24 px grid, 1.5 px stroke);
  the interface no longer uses emoji.
- Components: Button (busy state, double-submit guard, haptic tap),
  IconButton, Tabs (arrow keys), Chips, Chip, Badge, bottom Sheet (Escape,
  scrim, Android back, focus return), Meter (value always written out),
  EmptyState, Loading skeleton, SearchField.
- HUD on the world screen: time, date, weather icon and temperature, money,
  health, mana and stress; needs and conditions appear only when they need
  attention. Full or minimal mode.
- Bottom navigation: World · Character · Journal · People · Bag · More.
  Switching replaces the screen (back always leads to the world).
- More sheet: academy, spellbook, recipes, world rules, settings (now
  reachable in a world), notice history, quick save and three slots,
  developer tools behind a disclosure, leaving the world behind a
  confirmation.
- Notice history for the session, with an unread badge; a "important only"
  setting keeps routine notices out of pop-ups.
- Haptics (Android `VIBRATE`): taps, saves, dice landing (firmer on a natural
  20 or 1), being hit; off under reduced motion; a setting to turn it off.
- Dialogue: scene bar with a text-size control and a full-history sheet;
  only the last four lines stay inline.
- Settings grouped into Display, Reading, Accessibility, Feedback and
  Interface; theme cards with previews; a smaller text size; relaxed line
  spacing.

### Changed
- World screen: the place first, then Here / Map tabs; shops open as a
  focused sheet with your purse; saving and navigation left the page.
  "Back to title" is no longer the main screen's top-right control.
- Character: Overview / Skills / Record tabs; meters for every pool;
  attribute cards; untrained skills folded away.
- Bag: purse and weight meter, equipment slots as cards, categories with
  counts, sort by name / weight / value, search (more than six items), one
  item in focus with its actions; discarding asks first.
- People: search, filters (here / close / seeing), presence dot, attitude
  badges; a person has Talk / About tabs; likes shown with icons.
- Journal: Active (main story first) / Done / Failed / Chronicle tabs with
  counts, quest cards, a timeline chronicle.
- Spellbook: wellspring meter, spells grouped by discipline, filter for
  what you can cast now.
- Combat: turn-order strip; health, stamina and mana as meters.
- Academy: tabs and course cards. Title menu: icons.
- Inline styles: 66 → 10 (only computed widths and theme previews remain).

## [0.16.0] — 2026-11-30

The first year.

### Added
- Writing pipeline: `.scene` files (Chinese first, English optional),
  compiled by `npm run scenes`; untranslated lines tracked.
- Entrance: a letter of acceptance; the bells; the opening ceremony (light
  your lamp, declare a major); the housemistress assigns a room — share with
  Wynne, share with Thea, or take the single room; course week. Missing the
  ceremony is noticed. Academic year shown.
- Character creation without typing: names per people, or roll one.
- Chance happenings: 25 weighted random events across campus, dorm, money and
  stress, Lowmere and the Thornwood (rule: off / rare / normal / often).
- Stress (schema 14): raised by failure, fees, loss, heartbreak and hunger;
  eased by sleep, company, dates, baths; strained at 70, overwhelmed at 90.
- Tuition: 180 copper a term from the second; merit and honours scholarships;
  unpaid past day 10 bars classes and exams.
- Housemates: a friend shares a rented home and pays half the rent.
- Romance: three new adult women (Wynne Halder, Agnes Rowan, Kara Devane —
  15 in all) with full routes; at the mature setting each partner has her
  own intimate evening, with a consent beat, fading out before anything
  explicit. The Steam & Cedar bathhouse in Lowmere.
- Presentation: title cards for chapters, levels, love and seasons; combat
  animation (struck, mended, hurt flash, spell glow, guard, critical and
  fumble banners); the letter's seal and unfolding. All off under reduced
  motion.
### Fixed
- Names written with the Chinese middle dot 「・」 were refused by the name rule.
- Kara's schedule had no time to wash (caught by the 30-day simulation).
- Quests now re-check after enrolment, hiring, homes, romance and more.

## [0.15.0] — 2026-11-30

Phase 10: magic, content expansion, polish.

### Added — magic (schema 13)
- The wellspring (mana), refilled by time, faster asleep and where aether is
  thick; exhaustion when emptied.
- 8 disciplines and 17 spells (bolts, wards, volleys, fire, frost, mending,
  purging, rest, veils, phantasms, glyphs, binding, edges, steady hands, a
  summoned familiar, a necromantic drain): every Part 6.4 field, as content.
- Casting is a transparent D20 check: strength and price by outcome,
  backlash on critical failure, resistance saves, concentration that damage
  can break, components, cooldowns, weather and place modifiers, corruption.
- In fights: a Cast menu, spell targets, summoned allies; auto mode heals
  with spells and casts when the weapon is unlikely to land.
- Learning: first class of a magic course (core hooks), passing its exam,
  books (study checks with real prerequisites), mentors (Seren, Lysande),
  research, and the Grey Codex.
- Spellbook screen; mana on the character sheet; Study in the inventory.
### Added — content
- Equipment: wand, staff, aetherweave mantle (foci), spear, hand axe, chain
  shirt; the library counter and Holt's forge.
- Creatures: glass moths, the ash wraith (shrugs off steel), an aether
  familiar.
- Side quests: *Moths in the Glasshouse*, *Seren's Volatile Notes*, *Ash on
  the Charcoal Road*.
### Changed
- Accessibility: muted and faint text now ≥ 4.5:1 on every surface of every
  core theme (faint was 2.3–3.7); touch targets ≥ 44 px; visible focus on
  every focusable element; past dialogue lines more legible.
- NPC tick: the household and the party are read once per pass.
- Android: the mod picker accepts files Android types as octet-stream.

## [0.14.0] — 2026-11-30

Phase 9: the modding platform.

### Added
- Installable mods: one-file `.arcmod` packages installed from the device,
  stored beside saves; turn on/off, load order, uninstall, reinstall to
  update. Changes apply on restart (offered).
- Resilient loading: a mod with any error is set aside with its report, with
  every mod that needs it; the game always starts.
- Reports per mod: status, problems and warnings, definitions it replaces
  (and whose), texts it rewrites, dependants. Built-in packs listed.
- Save compatibility: each save lists mods it needs that are missing (or
  installed but off) and mods that changed; loading without them asks first.
  Nothing a mod made is deleted when it goes: its people, items, quests and
  relationships stay dormant and return with it. A player standing in a
  vanished place is moved to the world's start.
- Hooks (schema 12): the system-extension API — whitelisted events, payload
  matching, story conditions and effects, once / cooldown / seeded chance;
  hooks never trigger hooks. No executable scripts (ADR-0015).
- Themes as content: Lamplight, Parchment (light), High contrast; mods can
  add more. Languages come from content: a mod's string table adds a language.
- Content inspector: packs, load problems, author analysis, dialogue flows.
- Author analysis: quests nothing starts, dialogues nothing shows, events in
  unrevealed places, impossible item requirements, quest cycles, missing
  translations. Core content: zero findings (tested).
- Tools: `npm run mod:check`, `mod:pack`, `mod:schema` (JSON Schemas for all
  44 content types and the manifest).
- Example mod `examples/mods/lakeside_tales`.
### Changed
- `verify` treats content of missing packs as dormant, not as a fault.
- Danger-coloured text derives from the theme (readable on light themes).

## [0.13.0] — 2026-11-30

Closes the gaps left in Phases 5–7 and delivers Phase 8 (romance).

### Added — companions, homes, economy, academy
- `party` module (save schema 11): up to two companions follow the player off
  their schedules, fight as allies with their own stats, remember fighting
  together, and go home when worn out or estranged. Seven NPCs can fight.
- Homes for sale: the Lakeside Cottage (1,200 copper; new place) and the Net
  Loft (700 to buy or rent). Owned homes pay no rent. Partners and close
  friends can move in (households); living together eases loneliness; they
  sleep at your home.
- Townsfolk buy food and drink at open shops every hour; their presence
  lifts market-stall demand.
- Missed shifts: three scheduled shifts missed in a row and you are let go.
- Degree requirements: `qualification` content (credits + required
  courses), awarded on passing; three in core.
### Added — main story Act II, *The Drowned Bell*
- A drowned chapel under Lake Veyra (4 hidden places), Nell the ferrywoman,
  the drowned choir and the Tolling Warden; 11 dialogues, a five-stage quest,
  three outcomes for the bell (flag `STORY_BELL`), and a route past the Warden
  for players who kept the Ember Wick.
### Added — Phase 8, romance
- `romance` module: courting → dating → partners, every step her decision
  (thresholds on her regard, dates and time, scaled by her pace); "not yet"
  and "no" that rest the question; she may ask first and the player may say
  no freely; flirting, six kinds of date, quiet evenings; exclusivity;
  boundaries the kernel enforces (`not_at_work`, `private`, `slow`); ending it.
- World rules (category Romance): enable romance; content level none /
  affectionate / romantic / mature (mature = fade to black, never explicit);
  whether others may ask first.
- Seven new adult NPCs (Seren, Nell, Isaura, Thea, Brannagh, Lysande,
  Kestrel) with schedules, minds and ties; twelve romance routes of four
  scenes each (48 dialogues, en + zh-Hant). Authority figures are never
  romanceable; the loader refuses romance on anyone not explicitly adult.
- NPC–NPC romance: world-seeded chemistry; couples form and part; someone
  drawn to the player is not courting elsewhere.
- Story: conditions `party`, `romance`, `romance_ready`, `content`,
  `private`; effects `party`, `romance`; `partner` ties; choice `branches`.
- UI: a "Between you" panel on each person (state and warmth in words,
  boundaries, flirt, ask, dates, evenings, invitations, ending it),
  companions and households on the same screen, allies in combat, buying
  homes in the life panel. The chronicle records romance steps, first dates,
  invitations, companions, homes, qualifications and couples.
### Fixed
- K30: losing to the barrow wisps no longer opens the Hall of Lanterns; the
  fight can be retried until won (or warded past).
### Changed
- Tick cost with 18 NPCs: 4.3–4.6 ms per hour (was 3.0–3.2 ms with 11).

## [0.12.0] — 2026-11-30

Phases 5, 6 and 7 in one release (0.10 and 0.11 were never published).

### Added — Phase 5, the academy
- `academy` module (save schema 10): terms as seasons, enrolment with
  prerequisites and an 8-credit limit, classes in weekly slots that teach by
  instruction (past the self-study cap), exams in the last three days with an
  attendance bonus and A–F grades, transcript and grade average, missed exams
  failed at the turn of term; clubs with meetings, practice, company and
  members' regard; research projects worked in hours at the right places.
- Content: 4 departments, 9 courses, 4 clubs, 4 research projects; Retort
  Hall (alchemy).
### Added — Phase 6, making a living
- `work` (7 jobs, pay by the check, performance and dismissal, employers'
  regard, faction standing; a market stall), `housing` (rented homes, weekly
  rent, eviction, storage, sleep needs a home of yours, bed comfort),
  `crafting` (12 recipes: cooking, crafting, alchemy; learned recipes),
  `farming` (plots, 4 crops, watering, rain, seasons), `gathering` (6 harvest
  tables: fishing day and night, reeds, woods, Moonwell, ore).
- Shop prices respond to stock and to reputation; the Refectory pantry; 35
  new items (catch, herbs, seeds, ores, tools, dishes, salves, charms).
- `activities.spend`: one interruptible timed-action primitive for all of it.
### Added — Phase 7, the wider world
- `factions` (4: the academy, Lowmere, the Thornwood Wardens, the Order of
  the Lamp; ranks; first impressions, prices, story conditions) and
  `ecosystem` (8 populations with logistic growth and predation; fishing and
  foraging deplete, victories thin predators, ambushes scale with numbers).
- The Thornwood (4 places), the First Barrow dungeon (4 hidden rooms
  discovered through play), the warden Corin Vale, wolves, barrow wisps and
  the Hollow Warden.
- Main story Act I, *The Unfailing Lantern*: 13 dialogues, 13 events, one
  quest of six stages, three endings.
- Story: `victory` trigger; conditions `reputation`, `course`, `job`,
  `club`, `research`, `population`; effects `reputation`, `discover`,
  `population`; `story.apply`, `story.holds`; the chronicle records exams,
  research, jobs, homes, ranks, crops and collapsing populations.
- UI: Academy and Recipes screens, home storage, the "Here, now" panel
  (classes, exams, meetings, research, shifts, gathering, plots, homes,
  stall), region tabs on the map, standing on the character sheet.
- 18 new tests (260), 0.12.0 save fixture, ADR-0013.

### Changed
- NPC free will uses memoised base walking times (faster).
- Wolves, wisps and the Hollow Warden were retuned after measurement (two
  wolves and 0 % wisps were unwinnable at level 1).

### Fixed
- Chinese weekday and season names in story text did not match the calendar
  (潮曜日 → 潮汐日, 燃夏 → 盛陽, …).

## [0.9.0] — 2026-11-29

### Added
- `story` module (save schema 9): dialogue with D20 checks, locked and
  one-time choices, transcripts; story events (`start`, `arrive`, `hour`)
  that interrupt activities and journeys; quests with condition objectives,
  branching, deadlines and failure; the chronicle (quests, choices, events,
  notes, ambient life the player witnesses).
- Content types `dialogue`, `story_event`, `quest`; JSON conditions and
  effects; graph validation and whole-story checks (unknown history, stages,
  foreign flags); items can be `bound`.
- The first week: arrival at the Lantern Gate; quests *Finding Your Feet*,
  *Seeds of Trouble*, *Overdue*, *A Coat of Contention*; kitchen shifts;
  curfew with the night porter and the housemistress's summons; a letter
  from home; ten "getting to know you" conversations; small events. 26
  dialogues, 97 nodes, 10 events, 4 quests, 5 story items, en and zh-Hant.
- Dialogue and Journal screens; conversations on the person screen; "just
  now, here" on the location screen; Settings (language, text size, reduced
  motion); save export and import; saves labelled in the world's calendar.
- NPC free will considers weather (shelter from rain and cold); levels 3–4
  integrate needs from their chosen plan; social pairing is linear per place;
  three more social ties; `relationships.tie`; `world.visits`.
- 16 new tests (242 total, incl. the 0.9.0 fixture), ADR-0012.

### Fixed
- The title screen still said character creation was to come.
- Story content found by validation while writing it: a dialogue led to a
  missing node and had an unreachable one; a quest's failure effect
  overwrote the reason it failed.

## [0.8.0] — 2026-11-29

### Added
- `knowledge`, `memory`, `relationships` and `social` modules (save schema
  8): directed multi-variable relationships (affection, trust, respect,
  familiarity) with derived stages; social-tie graph seeded from content;
  structured memories with importance, valence, fading and a 200-per-person
  cap; knowledge of names, interests and gift preferences.
- NPC free will (`npcs/utility.ts`): at each schedule block NPCs weigh
  obligations, needs, friends, gathering places and interests; the plan and
  its reason are stored in `npc_state`.
- Autonomous social life: co-located NPCs talk hourly; compatibility moves
  affection towards a set point; quarrels with a week's cooldown; friendship
  and enmity milestones become lasting memories; gossip about the player
  spreads with lineage and colours first impressions.
- Player actions: introduce (first-impression check), chat about 14 topics,
  compliment, give gifts, be rude — each takes time, most roll CHA
  (Persuasion), kindness the same day has diminishing returns.
- Content types `topic` and `social_tie`; NPC `personality`, `values`,
  `interests`, `dislikes`, `gift_likes`, `gift_dislikes`; activity
  `npc_role`; need `need.social` and rule `rule.needs.social`.
- Person and People screens; names and attitude in "People here"; 0.8.0
  save fixture; ADR-0011.

### Changed
- `needs.adjust` on abstract entities keeps their integration timeline;
  `needs.integrate` accepts per-need `multipliers`.
- `npcs.at` returns `name_key` (once introduced) and `attitude`.

### Fixed
- Person journal showed "someone" for the person just met (names loaded
  before the introduction).

## [0.7.0] — 2026-11-29

### Added
- `inventory` (money, items, equipment, use, encumbrance), `shops` (keeper-
  gated, daily restock and float), `conditions` (persistent, need-driven,
  hourly damage and saves), `combat` (turn-based, manoeuvres, items, flee,
  auto mode, enemy AI, ambushes, loot, rescue or permanent death) modules;
  vitals, experience, levels 1–20 and attribute increases in `character`.
  Save schema 7.
- Content types `currency`, `item`, `shop`, `condition`, `enemy`,
  `encounter`; background kits and purses; activities can start fights.
- Core content: 4 currencies, 20 items, 3 shops and the outfitter Odile
  Fenwick, 12 conditions, the warding construct and the mire lurker, the
  yard bout and the lakeshore ambush, the permanent-death rule.
- Player-action gates; travel stops at an ambush; species + gear felt
  temperature; conditions in checks, needs and travel.
- Inventory, combat and death screens; shops, conditions and fight entry on
  the location screen; level, HP/SP, AC, weapon and attribute increases on
  the sheet; new-game-only rules at world creation.
- Balance regression suite; 0.7.0 save fixture; ADR-0010.

### Fixed
- Level-1 balance: scholars could never beat the training construct (0%).
  Damage no longer reduced by negative attribute modifiers; construct
  softened and its piercing resistance removed; auto-play power strikes only
  when likely to land and flees when hopeless (see ADR-0010).
- Critical damage drew a useless extra die from the RNG stream.
- English combat log agreement ("You hits", "misses You").

## [0.6.0] — 2026-11-29

### Added
- `character` module (save schema 6): creation (name, people, background,
  age with explicit adulthood, point-buy attributes), sheets, skill experience
  and levels, practice with a self-study cap.
- `dice` module and pure `core/d20.ts`: checks with five outcome bands,
  one-step natural 20/1 shifts, advantage/disadvantage, opposed, group and
  extended checks; transparent `dice.rolled` events.
- Content types `skill` (36), `species` (4), `background` (6),
  `attribute_preset` (4); activities gain `practice`, `check`, `mishap`,
  `outcome_keys`; 4 practice activities at the Library, Warding Yard and Glass
  Gardens.
- Species need multipliers and felt temperature (cold/heat tolerance).
- Character creation (5 steps), character sheet, dice card with skippable
  animation; older worlds prompt for a character on load.
- Content checks: legal presets, species modifiers as trade-offs, distinct
  background skills. ADR-0009.

### Fixed
- Results of actions appeared above the fold on phones; the view now scrolls
  to them.
- zh-Hant colon in "trained in" line; English third-person activity text.

## [0.5.0] — 2026-11-29

### Added
- `npcs` module (save schema 5) with content types `schedule` and `npc`:
  weekday/rest-day hour blocks, walking itineraries over the weather-adjusted
  graph, four simulation levels (nearby, important, ordinary in region,
  distant), refresh on entering a region, promotion with catch-up.
- Need tracking modes and `needs.integrate` (segments of activity, minutes,
  location); `world.move` (adjacent step, back-dated arrival); `doing_key` for
  third-person activity text; `weather.exposure_at`.
- Core content: 9 residents and staff, NPC activities, the Gatehouse, Porters'
  Cottages and Net Lane; bilingual text.
- "People here" on the location screen (role and activity; names withheld);
  NPC levels in diagnostics.
- Content validation: every `*_key` referenced by any definition must have
  English text (found 50 missing keys on first run); schedules checked for
  overlaps and reachability.
- 0.5.0 save fixture; older saves gain the cast on load.
- ADR-0008.

### Changed
- `clock.advance` is capped at one day; runaway limits sized for a populated
  day (20,000 nested commands, 50,000 events).
- NPC routine commands are not written to the action log.

### Fixed
- NPCs starved: needs were ticked with the activity held at each tick start,
  which for hour-long schedule blocks was always "walking". NPC needs are now
  integrated over the timeline actually lived (found by the 30-day cast test).
- Day porter had no breakfast; night porter and cook slept 7 h; night porter
  exhausted on cold, wet nights outdoors (now works in the Gatehouse).
- Distant NPCs were not refreshed when the player entered their region.
- Map label overlap (Gatehouse × Wren House Common Room).

## [0.4.0] — 2026-11-29

### Added
- `weather` module (save schema 4) with content types `weather`, `climate`,
  `temperature_band`; regions gain an optional `climate`. Weather per region
  in four daily periods with persistence; temperature from season, daily
  offset, time of day and weather; exposure outdoors (rule
  `rule.weather.exposure`, off in Story); walking slowed on outdoor legs.
- Core content: Veyra Highlands climate, seven weathers incl. the rare
  aether glimmer, five temperature bands, bilingual descriptions.
- Weather line, outdoor description and "slowed by the weather" in the UI.
- `ctx.settle()` (ADR-0007 amendment); travel settles on arrival at each stop.
- Registry checks: climates cover every season and always have a possible
  weather; temperature bands do not overlap.
- 0.4.0 save fixture; older saves get weather on load.

### Changed
- Queries receive a read-only connection view instead of `PRAGMA query_only`
  toggling; needs read rules once per tick. Tick cost 0.86 → 0.41 ms.
- Activities advance the clock in one-hour steps (was one day).
- Pure calendar maths moved to `src/kernel/core/calendar.ts`.

### Fixed
- Map labels were not tappable; with edge-anchored labels only the dot
  responded. The whole node is now one tap target.
- A reaction to arriving at a stop ran only after the next leg had been
  priced (found by a weather test; fixed with `ctx.settle()`).

## [0.3.0] — 2026-11-29

### Added
- `rules` module with content types `rule` and `rule_preset`: values locked in
  at world creation, presets (Balanced Adventure, Story, Survival),
  new-game-only rules, World Rules screen.
- `needs` module (content type `need`): Nourishment, Hydration, Rest, Energy,
  Hygiene with idle decay, pace rule, per-need switches, ok/low/critical
  thresholds and events.
- `activities` module (content type `activity`): context actions by location
  tag and hour, fixed/any/until-full durations, refusal reasons, per-hour need
  rates; travel runs `activity.travel.walk`.
- New-world screen with rule presets; needs bars and "Here you can" actions on
  the location screen.
- Save schema 3; 0.3.0 save fixture; upgraded old saves gain needs and rules.
- Registry checks for rule defaults, preset values and need toggles.

### Fixed
- Rest decayed too fast (5.5/h): a normal day ended near critical. Retuned to
  4.25/h with slower, longer sleep, found by the 30-day routine simulation.
- Architecture ownership scanner read SQL keywords inside comments.
- zh-Hant spacing around durations and full-width parentheses in travel
  narration.

## [0.2.0] — 2026-11-29

### Added
- `world` module: regions, locations, travel graph with deterministic cheapest
  routes, per-leg time passage, entity positions, hidden locations and
  discovery, visit history (save schema 2).
- Content types `region` and `location`; whole-registry checks for parent
  cycles, self-loops, duplicate edges, cross-region parents and reachability.
- Core content: Aetherion Grounds (10 locations) and Lowmere (5 locations),
  bilingual descriptions; the world now starts at the Lantern Gate.
- Location screen with exits, narration and a tappable region map with route
  confirmation; diagnostics shows recent events.
- `kernel.after_load` action and module `onLoad` hook for content-aware save
  upgrades.
- Save fixtures for 0.1.0 and 0.2.0, loaded and played in CI.

### Changed
- `ctx.dispatch()` now delivers the nested command's events before returning
  (ADR-0007). Previously reactions ran only after the root command finished,
  so time-driven systems saw the end state of a multi-step action.
- The developer harness screen was replaced by the location screen.

## [0.1.0] — 2026-11-29

### Added
- Project foundation: TypeScript (strict), Vite, Preact, Vitest, Capacitor 8
  Android project, GitHub Actions CI (verify + debug APK artifact).
- Kernel runtime: transactional commands, read-only queries, persisted domain
  events with dedupe keys and per-subscriber isolation, cascade limits,
  action log, reproducible ids, deterministic named RNG streams.
- SQLite persistence (sql.js) with append-only migrations; save schema 1.
- Save system: checksummed envelope, atomic tmp/verify/rotate writes, backup
  generation, automatic recovery, rotating autosaves, export/import API.
- Content pipeline: pack manifests (mod format), dependency resolution,
  schema validation, duplicate/override rules, reference checks,
  fingerprints, validator CLI.
- Core content: Elyndra calendar (Mended Sky reckoning), opening preset,
  English and Traditional Chinese strings.
- Modules: `session`, `clock` (calendar, boundary events), `flags` (declared,
  typed, owned world flags).
- Kernel in a Web Worker with a typed message protocol.
- UI: title, Foundation Harness, saved worlds, diagnostics; Android back
  button and background autosave.
- 85 automated tests including fault-injected saves, one-year simulation and
  architecture rules.
