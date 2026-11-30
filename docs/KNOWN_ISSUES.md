# Known Issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| K1 | APK has not been installed on any device or emulator (no KVM in the build container) | Android runtime behaviour (module worker, WASM, Filesystem, back button, lifecycle autosave) is **unverified on device** | TODO #1 |
| K2 | ~~Save-list labels use a locale-neutral form~~ — resolved in 0.9.0 (world calendar, player's language) | | — |
| K3 | Export/import UI added in 0.9.0; **Android export (Documents/ARCANA) and the file picker are untested on a device** | Unverified on Android | TODO #1 |
| K4 | ~~Developer harness was the only gameplay screen~~ | Resolved in 0.2.0 (location view) | — |
| K5 | ~~No settings screen~~ — 0.9.0: language, text size, reduced motion (device-local) | | — |
| K6 | Display fonts fall back to system serifs (no bundled font files) | Typography varies by device | Bundle a licensed OFL serif with Chinese coverage in Phase 10 (size budget) |
| K7 | App icon and splash are Capacitor defaults | Cosmetic | Original icon set before first shared build |
| K9 | Only walking exists; travel cannot be interrupted mid-route | Journeys always complete | Travel modes (Part 16.4) and interruption with encounters |
| K10 | ~~The map shows only the current region~~ — region tabs since 0.12.0 | | — |
| K11 | ~~Only the Refectory sells food~~ — resolved in 0.7.0 (fish stall, tavern; carryable food) | A player with an irregular schedule has no way to eat outside meal times | Tavern and market food with money and inventory (Phases 2 and 6) |
| K12 | ~~Critical needs only warn~~ — resolved in 0.7.0 (weakness, exhaustion) | No health loss, check penalties or collapse yet | Health and D20 modifiers in Phase 2 |
| K13 | Aether glimmer has no mechanical effect yet | Flavour only until the magic system exists | Phase 2+ |
| K14 | ~~Species temperature tolerance not modelled~~ | Resolved in 0.6.0 (felt temperature) | — |
| K15 | ~~NPCs cannot be spoken to~~ — introductions, topics, compliments, gifts in 0.8.0; there is still no authored dialogue | Conversations are systemic (outcome lines), not written exchanges | Dialogue and events (Phase 4) |
| K16 | ~~NPC schedules are fixed~~ — free will (0.8.0) now weighs weather (0.9.0) | | — |
| K17 | Level-3/4 NPC needs ignore walking and weather (integrated from the schedule) | Small, bounded error (≤ 1 day) | Documented approximation (ADR-0008) |
| K18 | MP is not shown | Nothing uses it before spells | Magic system |
| K19 | ~~Expert and Master unreachable~~ — classes teach by instruction since 0.12.0 | | — |
| K20 | No species subtypes; no player customisation of appearance | Creation covers people, background, attributes, name and age | Later Phase 2 / 10 |
| K21 | Silence, magical suppression and concentration disruption are not implemented | They only matter with spellcasting | Magic system |
| K22 | ~~No parties or NPC combatants~~ — 0.13.0: up to two companions fight as allies. Still no ranged positioning; allies take no orders and use one attack | | Ally tactics, later |
| K23 | Enemy exact health is hidden (bar only) by design; there is no "examine" to learn more | | Knowledge system |
| K24 | ~~Levels 3–4 integrated from the schedule, not the plan~~ — 0.9.0 integrates the chosen plan for its block | Walking time between blocks is still not counted for levels 3–4 (K17) | — |
| K25 | Friend-seeking rarely fires in the core cast (no NPC pair reaches *friend* within a month by default) | Free time is mostly schedule or interests | Tune ties/compatibility when the cast grows |
| K26 | ~~NPC social life invisible~~ — 0.9.0 shows conversations and quarrels where the player stands; gossip itself is still not overheard | | Overheard gossip lines |
| K27 | Authored story: the first week, main story Acts I–II, three side quests (0.15.0), and twelve four-scene romance routes | Act III not written (K45); romance routes have no scenes after partnership | Content expansion |
| K30 | ~~Losing a dungeon fight still opened the way on~~ — 0.13.0: the next room is discovered only by winning (or warding past); the fight can be retried | | — |
| K31 | Degree requirements exist from 0.13.0 (qualifications: credits + required courses, awarded on passing). **No year levels**: one catalogue for every term | Academic structure still flat by year | Course content by year |
| K32 | ~~Missed shifts, households and owned property~~ — 0.13.0: three missed shifts dismiss; homes can be bought; partners and close friends can move in. No player-run business | | Business, later |
| K33 | NPCs buy food and drink at open shops hourly (stock and till move) and their presence lifts stall demand (0.13.0). They still hold no jobs, pay no rent and do not sell | Economy is only partly agent-driven | Agent economy (later) |
| K34 | ~~Combat is solo~~ — 0.13.0 companions | | — |
| K35 | During a date the NPC's own schedule is not paused: she may walk off when the two hours end | Cosmetic; the date itself is complete | Hold her for the date |
| K36 | Privacy at a `housing` location counts awake neighbours: Net Lane (five homes, one location) is rarely private in the evening; sleeping neighbours are treated as behind their own doors | "Together" at her home on Net Lane often refuses; a home of your own always works | Split streets into homes |
| K37 | NPC–NPC couples form from a world-seeded chemistry: in a 90-day sample of 6 worlds, 2 had a couple (one had two). Couples are visible in ties and the chronicle only; they have no scenes | Sparse by design; no couple drama | Couple scenes |
| K38 | Hourly tick with 18 NPCs measured at 4.3–4.6 ms (was 3.0–3.2 ms with 11); still linear | Fine on desktop; **unmeasured on device** | Profile on device (K1) |
| K39 | Act II boss (Tolling Warden): 33 % win rate for a level-4 hero with one companion, 47 % at level 5, 0 % alone; the Ember Wick skips it. Defeat rescues to the lakeshore | Hard by design; retryable | Playtest |
| K28 | Dialogue is systemic in structure (no voice, portraits or animation); NPC lines do not vary by mood | Presentation is text | Phase 10 polish; mood-dependent variants via conditions |
| K29 | Distant NPCs' activity is refreshed daily, so from afar someone may read as asleep at noon (ADR-0008); the UI never shows it, but tools and tests must travel there to look | | Documented |
| K8 | `debug` APK only; no release signing configuration | Not distributable to stores | Release keystore handling when distribution is planned |
| K40 | No form-based in-app editors for NPCs, events, quests or dialogue: authors edit JSON with the generated JSON Schemas (`npm run mod:schema`), `mod:check`, and the in-app inspector (dialogue flow, findings) | Authoring needs a text editor | Revisit if authors ask (ADR-0015) |
| K41 | Mods cannot run code (by design): systems are extended only through hooks on 22 whitelisted events; a mod cannot add new commands, screens or rules logic | Some "system extension" mods are not possible | Widen the hook whitelist and effect set on request |
| K42 | Mod changes apply after a restart (content is fixed for a kernel's lifetime) | One extra step | By design |
| K43 | Installing a mod from a file was verified in headless Chromium (web storage); **the Android file picker and storage for mods are unverified on a device** | | TODO #1 |
| K44 | Magic covers 8 of the 19 disciplines in the brief (Arcane, Elemental, Healing, Illusion, Rune, Enchantment, Summoning, Necromancy) with 17 spells; no spell research or creation, no NPC casters, no area spells beyond "every foe" | Breadth, not depth: the rules take any number of spells | Content (mods can add disciplines and spells) |
| K45 | Main story Act III is not written; the bell's choice (STORY_BELL) has no consequence yet | The story stops after Act II with a teaser | Content |
| K46 | Accessibility checked by contrast calculation and touch-target audit, not with a screen reader on a device | Real TalkBack behaviour unknown | TODO #1 |
| K47 | Scenes are written in Traditional Chinese first: in English, 406 untranslated scene texts show the Chinese (listed in docs/TRANSLATION_TODO.md) | English play is mixed-language in scenes | Translate before 1.0 |
| K48 | 0.18 content volume: one main-story chapter, 16 heroine meetings, 16 spark/confession/evening/intimacy sets, 31 chance happenings; no side quests yet | Story runs out after Chapter One | 0.19–0.26 per docs/ROADMAP.md |
| K49 | Name lists for character creation live in the interface (not content): mods cannot add names yet | | Move to content |
| K50 | Stress has no dedicated relief activities beyond sleep, rest, company, dates, baths and passing exams; no therapy, hobbies or club-based relief yet | | Clubs and hobbies as relief |
| K51 | Haptics, the hardware back button closing an open sheet, and the sticky HUD under a real status bar were verified in headless Chromium only, not on a device | Feel and edge cases on Android unknown | TODO #1 |
| K52 | ~~Bag and people search needed the keyboard~~ — removed in 0.18.0: the name is the only free-text field (ROADMAP decision); lists use tabs, shelves and sort | | — |
| K53 | The HUD shows money only in full mode; in minimal mode money is on the Bag tab | One extra tap | Setting |

| K54 | Saves from 0.17.0 and earlier belong to the old world and are refused (marked in the save list) | Old progress cannot continue | By design (ADR-0019) |
| K55 | NPC simulation costs ~0.19 ms per NPC per in-game hour with 59 NPCs (all ordinary); the 30-day test budget was raised in proportion | Long waits take longer on slow phones | Profile on device (TODO #1); promote only story-relevant NPCs |
| K56 | Saves made with 0.18.0 keep their money in the old unit, which now reads as pence (a 4,000 purse shows £40.00) | Those players are poorer | Start a new world; internal build only |
