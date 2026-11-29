# TODO — next tasks, in order

1. **Device verification (Phase 0 close-out).** Install the debug APK on a
   physical Android device (ideally one Android 7–9 low-end and one current).
   Check: worker + WASM start, new game, save, background (autosave fires),
   kill + relaunch, continue, back button, safe-area insets. Record results in
   TEST_PLAN.md and PERFORMANCE.md.
2. ~~Phase 1.1 — Locations~~ — done in 0.2.0.
3. ~~Phase 1.2 — needs~~ — done in 0.3.0 (rules, needs, activities). The
   player identity row moves to Phase 2 character creation.
4. ~~Phase 1.3 — Weather~~ — done in 0.4.0.
5. ~~Phase 1.4 — NPC schedules and simulation levels~~ — done in 0.5.0.
5a. ~~Phase 2.1 — character creation, species, D20, skills~~ — done in 0.6.0.
5c. **Phase 2.2 — inventory, equipment, status conditions** (next).
5d. Phase 2.3 — basic combat, derived stats (HP/MP/SP/AC), progression.
5b. Cheaper level-3 NPC handling before the cast grows past a few dozen.
6. ~~Replace the Foundation Harness with the location view~~ — done in 0.2.0.
7. Settings screen: text size, reduced motion, language. (World Rules screen
   exists since 0.3.0.)
8. Export/import UI (Android share sheet / file picker).
9. Travel interruption: let an event during a leg stop the journey at the
   current stop (needed for encounters, Phase 2/7).
10. Region switcher on the map (browse other regions' known places).
11. Format the save-list date with the calendar and locale instead of the
   neutral `Y1247 S1 D2` label.
