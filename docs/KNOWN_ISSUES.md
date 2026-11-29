# Known Issues

| # | Issue | Impact | Plan |
|---|---|---|---|
| K1 | APK has not been installed on any device or emulator (no KVM in the build container) | Android runtime behaviour (module worker, WASM, Filesystem, back button, lifecycle autosave) is **unverified on device** | TODO #1 |
| K2 | Save-list labels use a locale-neutral form (`Y1247 S1 D2 06:00`) | Cosmetic | Format from `worldMinute` with the calendar in the UI |
| K3 | Export/import exist in the engine API but have no UI | Players cannot yet move saves between devices | TODO #8 |
| K4 | ~~Developer harness was the only gameplay screen~~ | Resolved in 0.2.0 (location view) | — |
| K5 | No settings screen (text size, reduced motion and language follow system preferences only) | Accessibility options limited | TODO #7 |
| K6 | Display fonts fall back to system serifs (no bundled font files) | Typography varies by device | Bundle a licensed OFL serif with Chinese coverage in Phase 10 (size budget) |
| K7 | App icon and splash are Capacitor defaults | Cosmetic | Original icon set before first shared build |
| K9 | Only walking exists; travel cannot be interrupted mid-route | Journeys always complete | Travel modes (Part 16.4) and interruption with encounters |
| K10 | The map shows only the current region | Other regions are reachable via exits but not browsable | Region switcher (TODO #10) |
| K11 | ~~Only the Refectory sells food~~ — resolved in 0.7.0 (fish stall, tavern; carryable food) | A player with an irregular schedule has no way to eat outside meal times | Tavern and market food with money and inventory (Phases 2 and 6) |
| K12 | ~~Critical needs only warn~~ — resolved in 0.7.0 (weakness, exhaustion) | No health loss, check penalties or collapse yet | Health and D20 modifiers in Phase 2 |
| K13 | Aether glimmer has no mechanical effect yet | Flavour only until the magic system exists | Phase 2+ |
| K14 | ~~Species temperature tolerance not modelled~~ | Resolved in 0.6.0 (felt temperature) | — |
| K15 | ~~NPCs cannot be spoken to~~ — introductions, topics, compliments, gifts in 0.8.0; there is still no authored dialogue | Conversations are systemic (outcome lines), not written exchanges | Dialogue and events (Phase 4) |
| K16 | ~~NPC schedules are fixed~~ — free will in 0.8.0 for free time and critical needs; weather does not yet affect NPC choices | A free afternoon in the rain is spent as in sun | Weather in the utility score |
| K17 | Level-3/4 NPC needs ignore walking and weather (integrated from the schedule) | Small, bounded error (≤ 1 day) | Documented approximation (ADR-0008) |
| K18 | MP is not shown | Nothing uses it before spells | Magic system |
| K19 | Expert and Master skill levels are unreachable | Self-study caps at Proficient; teaching arrives with courses | Phase 5 |
| K20 | No species subtypes; no player customisation of appearance | Creation covers people, background, attributes, name and age | Later Phase 2 / 10 |
| K21 | Silence, magical suppression and concentration disruption are not implemented | They only matter with spellcasting | Magic system |
| K22 | No parties, ranged positioning or NPC combatants; one enemy type per encounter in core | Combat is solo | Phase 7 (parties), content |
| K23 | Enemy exact health is hidden (bar only) by design; there is no "examine" to learn more | | Knowledge system |
| K24 | NPC free will only uses abstract needs for levels 3–4 (integrated from the schedule, not the plan) | A level-3 NPC who spent free time socialising is integrated as if at leisure; bounded error | Integrate levels 3–4 from stored plans |
| K25 | Friend-seeking rarely fires in the core cast (no NPC pair reaches *friend* within a month by default) | Free time is mostly schedule or interests | Tune ties/compatibility when the cast grows |
| K26 | The player cannot yet see NPC–NPC relationships beyond known ties, nor overhear quarrels and gossip as text | Social life is real but mostly invisible | Event/dialogue presentation (Phase 4) |
| K8 | `debug` APK only; no release signing configuration | Not distributable to stores | Release keystore handling when distribution is planned |
