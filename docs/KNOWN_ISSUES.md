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
| K22 | No parties, ranged positioning or NPC combatants; one enemy type per encounter in core | Combat is solo | Phase 7 (parties), content |
| K23 | Enemy exact health is hidden (bar only) by design; there is no "examine" to learn more | | Knowledge system |
| K24 | ~~Levels 3–4 integrated from the schedule, not the plan~~ — 0.9.0 integrates the chosen plan for its block | Walking time between blocks is still not counted for levels 3–4 (K17) | — |
| K25 | Friend-seeking rarely fires in the core cast (no NPC pair reaches *friend* within a month by default) | Free time is mostly schedule or interests | Tune ties/compatibility when the cast grows |
| K26 | ~~NPC social life invisible~~ — 0.9.0 shows conversations and quarrels where the player stands; gossip itself is still not overheard | | Overheard gossip lines |
| K27 | Authored story: the first week and Act I of the main story; academy, work and the wild give a daily life beyond them | Act II onwards not written | Content expansion |
| K30 | Losing a dungeon fight does not block the way: the room is already discovered when the fight starts, and defeat rescues you to the Hollow Oak | Forgiving by design; a determined player can walk past lost fights | Decide with playtesting |
| K31 | Courses have one catalogue for every term; no year levels, no degree requirements | Academic structure is shallow | Course content by year |
| K32 | Jobs do not track missed shifts; households and owned property do not exist (homes are rented) | Phase 6 is partial on households/business | Later content and systems |
| K33 | NPCs do not take part in the economy (no NPC buyers at the stall, no NPC jobs or rents) | The economy is player-centred | Agent economy (later) |
| K34 | Combat is still solo; no companions in the barrow | | Phase 7+ parties |
| K28 | Dialogue is systemic in structure (no voice, portraits or animation); NPC lines do not vary by mood | Presentation is text | Phase 10 polish; mood-dependent variants via conditions |
| K29 | Distant NPCs' activity is refreshed daily, so from afar someone may read as asleep at noon (ADR-0008); the UI never shows it, but tools and tests must travel there to look | | Documented |
| K8 | `debug` APK only; no release signing configuration | Not distributable to stores | Release keystore handling when distribution is planned |
