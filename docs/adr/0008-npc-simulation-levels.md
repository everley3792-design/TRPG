# ADR-0008 — NPC simulation levels, itineraries and need integration

Date: 2026-11-29 · Status: Accepted

**Context.** GDD Part 3.4 asks for four simulation levels so a populated
world stays affordable on mobile. NPC needs (Part 8.2) must stay plausible for
NPCs nobody is watching, without simulating them minute by minute.

**Decision.**
1. NPC routines are content (`schedule`: hour blocks per weekday, each a place
   and an activity). An NPC's position at any time follows from its schedule;
   movement is an **itinerary** (legs with absolute arrival minutes) planned
   at each block start over the weather-adjusted travel graph.
2. Levels: 1 nearby (at the player's location), 2 important, 3 ordinary in
   the player's region, 4 distant. Levels 1–2 replay ticks precisely (arrivals
   at the exact minute, `world.move` back-dated with `at`); level 3 appears at
   its block's place when the block changes; level 4 refreshes daily and
   immediately when the player enters its region. Levels are recomputed on
   every tick and whenever the player moves.
3. **NPC needs are integrated by the npcs module over what the NPC actually
   did** (`needs.integrate` with segments of activity, minutes and location).
   Levels 1–2 integrate every tick over the replayed timeline (walking and
   weather exposure included); levels 3–4 integrate over the schedule's
   routine at least once per day. The needs module's own per-tick update is
   used only for entities whose activity changes between ticks (the player).
4. NPC routine commands (`activities.set`, `needs.integrate`, `world.move`,
   …) are not written to the action log; their effects remain in the event
   log. Otherwise NPC routine would evict player history from the
   size-limited action log.
5. `clock.advance` is capped at one day per tick; runaway limits were raised
   to sizes appropriate for a populated day.

**Why integration, not ticking.** The first implementation ticked NPC needs
from the needs module. Because schedule blocks and ticks are both an hour long,
the activity visible at every tick start was "walking to the next block", so
NPCs never ate and starved (found by the 30-day cast simulation). The module
that knows an NPC's minute-by-minute timeline must be the one to integrate it.

**Consequences.** Level-3/4 needs ignore walking and weather (documented
approximation; error bounded to one day). Cost is ~0.1 ms per NPC per tick on
desktop Node; more NPCs will need cheaper level-3 handling (KNOWN_ISSUES).
