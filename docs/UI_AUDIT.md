# UI/UX Audit, Redesign Plan and Outcome (0.16.0 → 0.17.0)

Audited 2026-11-30 from the production build in headless Chromium at 390×844
(zh-TW), dark and light (Parchment) themes, every reachable screen, plus a
read of all 30 UI source files. Screenshots: produced by the audit script
(`scratchpad`, not committed).

## 1. What exists

* **Visual style:** a coherent dark-academia palette (nine tokens matching the
  brief exactly), serif display + serif body + system sans for UI, thin brass
  rules, 4 px radius. Themes recolour the nine tokens (Lamplight, Parchment,
  High contrast, mods).
* **Components:** `TopBar`, `Confirm`, `DiceCard`, `Sigil`; everything else is
  ad-hoc markup with shared classes (`.btn`, `.panel`, `.list`, `.tag`).
* **Motion:** screen enter, toast, dice tumble, title cards, combat effects;
  reduced motion respected.

## 2. Most important usability problems (by impact)

1. **No HUD.** In the world, HP, mana, money and stress are not visible at
   all; six need bars occupy the top even when every need is fine.
2. **Navigation is buried.** Character, inventory, people, journal, academy,
   magic, crafting live in a button grid at the *bottom* of a ~2,000 px page,
   mixed with save controls and developer data (world seed, `manual_1`).
3. **The main screen does everything at once.** Place, people, exits, map,
   activities, life panel, shops and system all stack in one column; the
   player must scroll to find what can be done.
4. **A costly action in the prime spot:** "back to title" is the top-right
   control of the main screen.
5. **Character sheet is an unstructured wall** (~3,000 px): all 36 skills,
   34 untrained, before anything else.
6. **Inventory has no categories, sorting, search or item focus.**
7. **Dialogue has no history, no reading options; the HUD question is moot
   because the HUD doesn't exist.**
8. **Journal, people, spellbook lack categories/filters** (long flat lists).
9. **Shops are inline panels at the bottom of the place**, not a focused
   transaction view.
10. **No icon system** (one emoji); every navigation target is a text pill.
11. **Tokens are not semantic** (`--ink`, `--brass` used directly), 66 inline
    `style={{…}}` values across screens, no elevation/z-index/motion-duration
    scale beyond two values.
12. **Settings** is one short page with no grouping; no haptics, reading or
    HUD options.
13. **Feedback hierarchy is flat:** every notice is the same toast; there is
    no notification history.
14. **Missing states:** several lists render nothing when empty; loading is a
    bare "loading…" line.

## 3. Design system (implemented in 0.17.0)

* **Semantic colour tokens** over the nine palette tokens: background
  primary/secondary/elevated, surface primary/secondary/interactive, text
  primary/secondary/muted, border subtle/strong, accent primary/secondary,
  success/warning/danger/info/disabled. Themes keep recolouring only the nine
  palette tokens, so every theme gets every semantic token.
* **Type scale** (mobile): hero 32, page 26, section 20, card 17, body 15,
  secondary 13, metadata 12 — all × the text-size setting.
* **Spacing** 4 px base (existing); **radii** sm 4 / md 8 / full;
  **elevation** 0–3; **z-index** content / sticky / nav / sheet / overlay /
  toast / cinema; **motion** fast 120 / standard 180 / panel 240 /
  scene 500 ms, one easing; reduced motion zeroes them.
* **Icons:** a small inline-SVG set (1.5 px stroke, 24 px grid) — no emoji.
* **Components:** Button (pressed, busy, double-submit guard), IconButton,
  Tabs / segmented control, Chip filter, Sheet (bottom sheet), Meter (bar +
  text value, never colour alone), Stat row, EmptyState, Badge.

## 4. Screen-by-screen plan

| Screen | Change |
|---|---|
| World (main) | **HUD** at top: time, date, weather icon + temperature, place; status row HP / mana / money / stress (text + bar). Needs only when not fine, as chips. **Bottom navigation**: World · Character · Journal · People · Bag · More. Main body in tabs: *Here* (place, result, people, actions, life, shops as a sheet) and *Map* (map + exits + travel). Save/load, rules, settings, dev tools, exit move to **More**. |
| Dialogue | History drawer, text size shortcut, clear speaker line, larger choices (existing), no HUD. |
| Character | Tabs: Overview (vitals, needs, conditions, stress, standing) · Skills (trained first; untrained collapsed) · Record (academy, jobs, factions). |
| Inventory | Category chips, sort (name / weight / value), search, tap to focus an item (details + actions), equipped slots on top. |
| People | Search, chips (all / here / friends / romance), state tags. |
| Journal | Tabs: active (main first) / completed / failed / chronicle. |
| Magic | Grouped by discipline, filter castable now. |
| Academy, Combat, Shops, Crafting, Home, Settings, Mods | Token pass; settings grouped (Display, Reading, Accessibility, Feedback, Gameplay); combat gets a turn-order strip; shops become a focused sheet with money and transaction feedback. |
| Notifications | Categories with icons, history in More, intensity setting; haptics (navigator.vibrate, optional, off by default on desktop). |

## 5. Roadmap

A audit (this) → B tokens, icons, components → C HUD, bottom nav, world
screen, More sheet → D character, inventory, people, journal, dialogue,
magic → E remaining screens, settings, feedback, notification history →
F browser + Android build checks (real devices still unavailable) → G
consistency pass, docs.

## 6. Risky changes

* The world screen is split into tabs and a shell around it: navigation and
  the Android back button must keep working (each screen's `from` chain is
  kept; the bottom nav replaces, not stacks).
* Moving saves to More must not lose the quick-save path.
* Shops moving into a sheet must keep buy/sell flows identical (kernel
  commands unchanged).
* No gameplay logic changes; kernel untouched except where a query is needed
  for the HUD (none expected: all data exists).

## 7. Outcome (0.17.0)

Implemented as planned, with these deliberate differences:

* **Exits stay on the *Here* tab**, not the Map tab: walking to the next room
  is the most frequent action in the game and should not cost a tab switch.
  The Map tab is for planning longer routes (tap a place → route and time).
* **No search field in the journal or spellbook**: both lists are short and
  categorised; search appears in the bag and people lists only once they are
  long (> 6 entries).
* **Discipline sigils stay** (✦ △ ✚ …): they are content data (mods set
  them), typographic symbols rather than emoji.
* **The HUD lives on the world screen only.** Other primary screens show
  their own content; dialogue and combat hide navigation entirely.

Verification: headless Chromium at 390×844 (both themes) and 360×740 at the
largest text size; no horizontal overflow on World, Character, Journal,
People, Bag or More; no console errors on the full path from title through
creation, the first scene, every tab, the More sheet, settings, academy and
spellbook. `npm run check` passes (318 tests). Not verified: a real Android
device (haptics, hardware back with an open sheet, TalkBack) — TODO #1.

Metrics: world screen 2,000 → ~1,100 px; character sheet ~3,000 px → one
screen per tab; inline styles 66 → 10; emoji in the interface 4 → 0.
