# Test Plan

Run everything: `npm run check` (typecheck + tests + content validation).

## Current suite — 280 tests, all passing (2026-11-30, v0.13.0)

| File | Layer | Covers |
|---|---|---|
| `tests/unit/rng.test.ts` | unit | determinism, stream independence, state resume, d20 uniformity (χ²), range errors |
| `tests/unit/semver.test.ts` | unit | parsing, comparison, range matching |
| `tests/unit/calendar.test.ts` | unit | design calendar, boundaries, 480-day programme, round-trip, minutesUntil |
| `tests/unit/envelope.test.ts` | unit | round-trip, truncation, tampering, foreign files, newer format |
| `tests/unit/content.test.ts` | unit | location graph checks (parent cycles, self-loops, duplicate edges, cross-region parents, reachability warning), core pack clean, zh-Hant completeness, name keys exist, duplicates, overrides, dependencies (missing/version/cascade/optional/order/cycle), bad manifests, invalid definitions, references, disabling, string merge, fingerprints |
| `tests/integration/runtime.test.ts` | integration | synchronous nested dispatch, rollback discarding nested warnings, atomic commands, full rollback incl. nested + RNG, validation, subscriber isolation, nested failure, dedupe, cascade limit, read-only queries, action log, determinism, re-entrancy guard, install-time checks, flag ownership/types/transitions/events |
| `tests/integration/save.test.ts` | integration + DB | round-trip, backup recovery, failed write, interrupted rotation, corrupt/empty slots, non-DB payload, autosave rotation, export/import, missing content warning, request serialisation, migrations (upgrade, failure, newer refused, contiguity), pragma persistence after export |
| `tests/integration/world.test.ts` | integration + simulation | start position, adjacent and multi-leg travel, position correct during each leg's time, cross-region, refusals, hidden places & discovery, long journeys chunked by day, atomic rollback mid-journey, region map, save/load, **real 0.1.0 save upgrade**, entities at removed locations, 400-journey random walk conserving time and visits |
| `tests/integration/life.test.ts` | integration + simulation | rule lock-in, presets, overrides, invalid choices, new-game-only rules; need decay, pace rule, frozen needs, thresholds, clamping, module-only adjustment; activity availability by place and hour with reasons, rates applied during activities, walking cost, sleep until rested, duration validation; **30-day routine with no critical need, in calm weather and in the real climate** |
| `tests/integration/weather.test.ts` | integration + simulation | determinism per seed; a full simulated year: seasonal and diurnal temperature, snow only in Stillfrost, no rain in hard frost, persistence keeps change rate in 10–45%; exposure outdoors / under cover / indoors / rule off; leg slowdown outdoor vs indoor; weather turning mid-journey slows the remaining legs; regions without climate; player cannot set weather |
| `tests/unit/sql-readonly.test.ts` | unit | read-only SQL classifier (WITH…DELETE, string literals, stacked statements, RETURNING, pragmas) |
| `tests/integration/npcs.test.ts` | integration + simulation | initial placement and levels; presence without names; important NPCs walk and arrive at the computed minute; level 3 appears without transit; level 4 refreshed when the player enters the region; promotion integrates needs first; abstract integration equals hour-by-hour simulation; **all 9 NPCs for 30 days, calm and real climate, never critical, positions match schedules**; persistence |
| `tests/unit/d20.test.ts` | unit | modifier formula, outcome bands, breakdown, natural 20/1 shift one band only, advantage/disadvantage (incl. measured rate), automatic, opposed, group, extended |
| `tests/unit/character-rules.test.ts` | unit | point-buy costs and budget, experience levels and caps, names in any script |
| `tests/integration/character.test.ts` | integration | creation with species/background/adulthood; refusals (under age, under species maturity, no adulthood confirmation, over budget, bad name, unknown species); creating later for old worlds, once; transparent study check with outcome-scaled experience; checks not player-callable; levelling, self-study cap, instruction; mishap on critical failure; Veyl thirst; cold felt by species |
| `tests/unit/derived.test.ts` | unit | levels, HP/SP, AC with armour caps, encumbrance, dice parsing and rolling |
| `tests/integration/items.test.ts` | integration | background kits; using food; equipping, two-handed swaps; encumbrance slows travel; cloak and cold; shops open by keeper schedule, buy/sell, stock and funds, daily restock; weakness from critical hunger shown in checks and lifted by eating; poison damage and saves; levels, attribute increases; regeneration and sleep |
| `tests/integration/combat.test.ts` | integration + simulation | training construct end to end (gate, rolls shown, time passes, no death); determinism; manual stamina use; ambush interrupts travel; rescue on defeat; permanent death refuses all actions; 200-fight soak |
| `tests/simulation/combat-balance.test.ts` | balance | level-1 win-rate bands vs construct, lurker, wolf, wisps and the Hollow Warden (ADR-0010, ADR-0013). Act II fights were measured by a one-off script (ADR-0014), not yet a CI band |
| `tests/unit/utility.test.ts` | unit | NPC free will: obligations kept, critical needs override, loneliness seeks friends, hunger, interests by curiosity vs discipline, travel penalty |
| `tests/integration/social.test.ts` | integration + simulation | social graph seeded and directed; introductions (presence, once, name shown, both remember, 5 min); conversation likes/dislikes learned, diminishing returns; gifts (preferences, item changes hands, two a day); rudeness → lasting memory → gossip once per listener, weaker per telling, colours opinion; two weeks of autonomous life (familiarity grows, free will chooses, values in bounds, nobody lonely to critical); fading and the 200 cap; needs.adjust on abstract NPCs |
| `tests/unit/story.test.ts` | unit | every condition kind and combinator; dialogue graph validation (dangling, unreachable, malformed); whole-story checks (unknown history, stages, foreign flags) |
| `tests/integration/story.test.ts` | integration + simulation | the opening scene blocks other actions and must be answered; regard, knowledge, items, quest start; bound items; *Finding Your Feet* end to end; *Seeds of Trouble* both branches (completion vs failure, lasting memory, chronicle); *Overdue* three ways; *A Coat of Contention* peace removes the rivalry tie; curfew scenes interrupt waiting, three marks → summons; save/load mid-conversation; kitchen once a day; ambient chronicle matches witnessed NPC talk; a week of play with every scene answered |
| `tests/unit/ecosystem.test.ts` | unit | logistic growth bounded by capacity; predators hold prey down; extinction is final |
| `tests/integration/academy.test.ts` | integration | prerequisites, credit limit, drop; classes only in session and place, once, teaching past the self-study cap; exams in the last three days with attendance bonus, grade, standing; a qualification awarded exactly when its course is passed; unexamined courses failed at term's end; clubs; research → Sealed Stacks → main quest |
| `tests/integration/livelihood.test.ts` | integration | apply and work a shift (pay, time, once a day); market stall; sleep only at home, rent, better bed, eviction returns storage; recipes need station/inputs/knowledge; garden plot ripens when watered, withers when not; fishing depletes and the lake recovers; tools; reputation and scarcity move prices |
| `tests/integration/main-story.test.ts` | integration + simulation | Act I end to end: Hollis, the Order, wolf culling measured by the ecosystem, the warden, the door's words, wisps (**retried until won: a loss does not open the hall**, K30), the hall, the heart (words or fight), the wick to Hollis; the academy ending |
| `tests/integration/companions.test.ts` | integration + simulation | companions: only friends follow, keep pace off-schedule, ally in combat with own stats, memory of fighting together, dismiss, two at most, worn out goes home; buying the cottage (no rent, cannot leave), a close friend moves in and sleeps there, asking to leave; NPC customers move stock and till; three missed shifts dismiss, working resets; **Act II end to end** (omen, lakeshore, Nell needs a companion, choir, Warden, choice, telling Corin) and the Ember Wick route |
| `tests/integration/romance.test.ts` | integration + simulation | asked too soon: no, rest, no flirting; ready: the scene's yes takes the step (chronicle, memory); not ready: the same scene's not-yet changes nothing; dating needs dates (place, once a day); partners need more; she asks first, declining is free, rule off → no one asks; not at work; the housemistress never; romance off; content level caps steps and scenes; exclusivity erodes and ends; evenings: private, home, at night, mature fade-to-black key, not tonight holds; ending stays ended; NPC couples are mutual and make NPCs taken |
| `tests/integration/mods.test.ts` | integration + DB | packages (round-trip; unsafe paths, duplicates, size, non-JSON refused); resilient loading (example mod active; broken mod and its dependant set aside, others load, game starts; bad manifest, newer game, clash with core; overrides and text overrides reported both ways; load order override; switched off); the manager (install, settings, reinstall, uninstall, restart, damaged settings); **saves: play with the mod, switch it off, load (warned, playable, nothing shown, nothing lost), switch it on (all back)**; the example mod played; hooks (match, conditions, once, cooldown, no cascades; refused at load; scripts ignored) |
| `tests/unit/analysis.test.ts` | unit | author analysis: core has zero findings; each kind found in a flawed pack, only for the packs asked |
| `tests/integration/magic.test.ts` | integration | the wellspring (size by level and attribute, spend, exhaustion, refill awake/asleep); refusals; learning by attending class (core hook, once); books (prerequisites, study sittings, retry); combat casting (shaping shown, place bonus, mana spent, damage); familiar summoned (component spent, ally turns); concentration consistent over six fights; corruption and pallor |
| `tests/integration/side-quests.test.ts` | integration + simulation | Moths in the Glasshouse, Seren's Volatile Notes (offered only when actionable), Ash on the Charcoal Road, end to end |
| `tests/unit/scene-script.test.ts` | unit | the scene compiler: dialogues, events, quests accepted by the content schemas; Chinese-first strings; errors with file and line |
| `tests/integration/first-year.test.ts` | integration | the bells → ceremony (lamp, major) → room and roommate → enrolment completes the quest; a missed ceremony is noticed; random events fire by weight, never closer than three hours, never when the rule is off; stress bands and conditions; tuition (bursary, due, grace, bar, paying); housemates pay half |
| `tests/integration/fixtures.test.ts` | compatibility | every save in `tests/fixtures/saves/` loads, verifies, plays and re-saves |
| `tests/simulation/clock-long-run.test.ts` | simulation | one simulated year with irregular steps (each boundary once), step limit, 2,000-action perf budget, pruning keeps dedupe guards |
| `tests/architecture/boundaries.test.ts` | architecture | table ownership, schema coverage, module import rules, kernel/UI separation, no nondeterminism in modules |

## Manual / scripted checks

0.16.0: headless Chromium (zh-TW): character creation without any text input (roll a name), the letter of acceptance (seal, unfolding, legible when settled), arrival. Found and fixed: Chinese names with 「・」 were refused. Not clicked in a browser: combat animations, title cards (covered by code review; triggered by kernel events tested elsewhere).

0.15.0: production build in headless Chromium: buy a book at the library counter, study it (learned in one 90-minute sitting), the spell's rules listed, cast it (dice card, mana 10 → 9); no console errors. Contrast of every theme's text tokens computed (WCAG AA ≥ 4.5:1 for muted and faint after the change). Combat casting covered by integration tests, not clicked through in a browser.

0.14.0: production build in headless Chromium (en, zh-TW): Mods screen, install `lakeside_tales.arcmod` through the file picker, restart offered and taken, the mod active at load position #2 after restart, inspector (packs, zero findings, a dialogue flow), Settings lists languages by their own names and four themes (incl. the mod's), Parchment applied; layout fits 390 px; no console errors.

0.13.0: production build in headless Chromium (en, zh-TW): the person screen's "Between you" panel for Maren (state and warmth in words, her two boundaries, flirt refused at her post with her reason, ask offered); no console errors. Not checked in a browser: dates, evenings, companions in the combat screen, buying a home (covered by integration tests only).

0.12.0: production build in headless Chromium (en, zh-TW): opening scene;
region tabs (Aetherion, Lowmere, Thornwood) and the Thornwood map; Academy
term line, enrol in two courses, research list; the Refectory's "Here, now"
panel (kitchen hand, make something); Recipes screen; standing on the sheet.
Found and fixed: Chinese weekday and season names in story text that did not
match the calendar. Zero console errors.

0.9.0: production build in headless Chromium (en, zh-TW): Settings (text
size applied live, back to standard); new world opens on the Lantern Gate
scene; continue, answer (Maren's weather line), play to the end; Journal
shows *Finding Your Feet* (main) and the chronicle with calendar dates;
inventory marks the key a keepsake; save; title "Continue" and the save list
use the world calendar; save list offers Export. Zero console errors.
Not verified: export/import on Android (no device).

0.8.0: production build in headless Chromium (en, zh-TW): company need on
the location screen; Gatehouse — the day porter shown by role; approach,
introduce (name and attitude appear), chat about the weather (liked, learned)
and fighting (disliked, learned), journal entries, People screen. Found and
fixed: journal named the person just met "someone"; five footer buttons
wrapped badly at 390 px. Zero console errors.

0.7.0: production build in headless Chromium (en, zh-TW): permanent-death
toggle at new world; Minor Nobility kit (short sword, cloak); construct
fight with manual attacks then auto, rolls in the log, victory +10 xp; sheet
shows level, HP/SP, AC 12, weapon; Market Row at 07:01 — fish stall open,
outfitter closed; buy and eat a skewer. Found and fixed: English log
agreement ("You hits"). Zero console errors.

0.6.0: production build in headless Chromium (en, zh-TW): five-step creation
(Veyl, Scholar's Ward, Scholar preset → 7/8/14/15/15/8 with species
modifiers; + disabled at budget; Next blocked until name and adulthood) →
Library → wait for opening → research 2 h: check line "Intelligence +
Research vs DC 12", dice card (d20 15 +2 +1 = 18, Success) scrolled into
view, outcome text, +20 experience, sheet shows Research. Zero console errors.

0.5.0: production build in headless Chromium: the day porter at work in the
Gatehouse (description expands on tap, name withheld); the Refectory at
06:19 (night porter eating, cook at work) and 08:19 (two students and the
archivist eating); diagnostics L1 4 · L2 1 · L3 2 · L4 2, invariants ok.
**Map label overlap check** in both regions and locales (40 labels, no
overlaps; one found and fixed). Zero console errors.

0.4.0: production build in headless Chromium (en, zh-TW): weather line and
outdoor description at the Lantern Gate; "Outside: …" indoors; temperature
follows the day (4.7 → 12.9 → 6.5 °C); exits show "slowed by the weather"
when Lowmere is fogged in while the headland is clear. **Every map label
tapped opens its route** (found broken, fixed). Zero console errors.

0.3.0: production build in headless Chromium (en and zh-TW): choose
Balanced Adventure → walk to the Refectory → eat (narration, 06:41) → Wren
House shows Sleep as unavailable ("not tired enough") → wait to 22:46 →
sleep until rested (9 h 15 min) → switch Thirst off in World Rules → the
Hydration bar disappears. Zero console errors.

0.2.0: production build in headless Chromium (en and zh-TW): new world at
Lantern Gate → exit to the Concourse (06:06) → tap the Glass Gardens on the
map → route confirmation (11 min via Meridian Lecture Wing) → arrive 06:17 →
save → exit → page reload → Continue → Glass Gardens 06:17. Zero console
errors.

### Phase 0

* Production web build driven in headless Chromium (390×844): new world →
  advance across a day boundary → manual save → exit (autosave) → **page
  reload** → load → state identical. Zero console errors. Repeated with
  `zh-TW` locale.
* APK built with `npm run android:apk`; manifest, version, bundled assets and
  debug signature inspected with `aapt2` / `apksigner`.

## Not yet done

* Install and run on a physical Android device or emulator (no KVM in the
  build container). **Top priority.**
* UI component tests; Android back-button and backgrounding on device.

## Simulation test expansion plan

Each new module adds invariants to the long-run suite (1, 7, 30 days, one
season, one year): no impossible NPC states, money conserved across
transactions, events don't multiply, relationships valid, no duplicated
resources, deadlines fire once, flags coherent.
