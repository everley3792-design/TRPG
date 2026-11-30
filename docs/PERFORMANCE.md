# Performance

Targets (GDD Part 23) are engineering targets, not claims. Only measured
numbers appear below.

## Measurements

| Date | Environment | Measure | Result |
|---|---|---|---|
| 2026-11-29 | Node 22, 4-core cloud container | 2,000 × `clock.advance` (each: transaction, event persisted, action log row) | 283 ms total, **0.14 ms/action** |
| 2026-11-29 | Node 22 | one simulated year, irregular steps | ~150 ms |
| 2026-11-29 | Vite production build | UI JS (gzip) / kernel worker JS / SQLite WASM (gzip) | 15.5 kB / 207 kB / 341 kB |
| 2026-11-29 | Debug APK | size | 4.7 MB |
| 2026-11-29 (0.2.0) | Node 22 | 400 random journeys, 1,109 legs (each leg: nested clock.advance + events + position + knowledge) | 423 ms, **1.06 ms/journey** |
| 2026-11-29 (0.2.0) | Node 22 | 2,000 × `clock.advance`, re-measured | 333 ms, 0.17 ms/action |
| 2026-11-29 (0.3.0) | Node 22 | 30 simulated days of a scripted student: 775 player actions (travel, meals, 15-minute sleep steps, needs on every tick) | 1,754 ms, **≈2.3 ms/action** |
| 2026-11-29 (0.4.0, before fix) | Node 22 | hourly tick incl. needs + weather (2 regions) | 0.86 ms/tick — regression |
| 2026-11-29 (0.4.0) | Node 22 | same, after read-only query view + rules read once per tick | **0.41 ms/tick**; 400 journeys 2.03 ms/journey; 30 days 776 actions in ~0.9–1.0 s |

| 2026-11-29 (0.5.0) | Node 22 | hourly tick with needs, weather and 9 NPCs (levels 1–4) | 1.35–1.4 ms/tick (≈0.1 ms per NPC); journeys ≈5 ms; 30 days of the full cast ≈1.7–2.4 s |

| 2026-11-29 (0.6.0) | Node 22 | hourly tick incl. species lookups | 1.43 ms/tick; journeys ≈6.4 ms (unchanged within noise) |

| 2026-11-29 (0.7.0) | Node 22 | hourly tick: needs, weather, 10 NPCs, conditions, shops, regeneration | 1.83 ms/tick; journeys ≈7.4 ms; 30 days of the cast ≈2.7–3.4 s |
| 2026-11-29 (0.7.0) | Node 22 | balance suite: 300 auto-played fights | ≈8 s |
| 2026-11-30 (0.15.0) | Node 22, same machine, interleaved runs | 0.14.0 vs 0.15.0 (magic, hooks, side content) | **0.14.0: 4.8–5.7 ms · 0.15.0: 4.9–6.0 ms per hour** — no measurable regression; run-to-run noise ±15 % on this container (the 4.3–4.6 ms recorded for 0.13.0 was a quieter moment). Profile: NPC tick ~38 %, social ~11 %, magic and hooks not visible |
| 2026-11-30 (0.13.0) | Node 22 | 0.12.0 tick + 18 NPCs (7 new) + NPC customers, NPC–NPC romance, party, romance initiative | **4.3–4.6 ms/tick** (linear in NPCs: ~0.2 ms each). Profile: NPC tick 37 %, no new module above 1 %. The CI budget for 2,000 hourly actions was raised from 10 s to 14 s with the cast (8.1 s alone; over 10 s under the parallel suite) |
| 2026-11-30 (0.12.0) | Node 22 | 0.9.0 tick + 11 NPCs + factions, ecosystem, academy, work, housing, farming (daily), memoised NPC route times | **3.0–3.2 ms/tick** (before memoising: 3.3–3.5) |
| 2026-11-29 (0.9.0) | Node 22 | 0.8.0 tick + weather in free will + plan-based abstract integration + linear social pairing + story (quest evaluation every tick, hourly events), player at Wren House | **2.74–3.09 ms/tick** (unchanged within noise from 0.8.0) |
| 2026-11-29 (0.8.0) | Node 22 | hourly tick + free will + hourly NPC social pass (10 NPCs, player at the Concourse, 720 ticks after 48 warm-up) | **2.65–3.06 ms/tick**; same harness on 0.7.0: 1.85–2.14 ms. Social pass ≈0.5–0.7 ms. First version measured 3.3–3.9 ms: unconditional level-3 integration at every block change (10 % of ticks) and full `needs.of` in decisions — fixed |

**0.5.0 NPC cost work.** First NPC version: 1.95 ms/tick. Fixes: a cheap
`needs.last_update` query instead of computing full need states to read a
timestamp; weather exposure resolved once per integration segment instead of
once per need; abstract NPCs re-placed only when their schedule block changes;
NPC routine commands unlogged. Result 1.35–1.4 ms/tick.

**Regression found and fixed in 0.4.0.** Profiling showed ~37 `PRAGMA
query_only` toggles per tick (two per query) costing ~70% of the tick, and the
needs module re-reading every rule once per need. Queries now get a read-only
connection view (writes impossible by construction, no pragma), and rules are
read once per evaluation. Result: 0.86 → 0.41 ms per hourly tick.

No Android device measurements yet.

## Structural decisions that protect performance

* The kernel (simulation + SQLite) runs in a Web Worker; the UI thread only
  renders. Database work cannot block input or animation.
* Prepared statements are cached per connection.
* Queries are synchronous in-memory SQLite reads (microseconds) — no
  round-trips to disk during play. Disk I/O happens only at save time.
* Logs are pruned before every save so save size does not grow without bound.
* Simulation steps are capped (30 days per `clock.advance`) so a long skip is
  processed in bounded chunks.

## Watch list

* NPC social pass pairs people at random once per hour (linear since 0.9.0).
* Quest evaluation runs on every tick and many events; cost grows with active
  quests × objectives (a handful today).

* Save export time and size once NPCs exist (R5 in ARCHITECTURE.md).
* Worker start-up time on low-end devices (WASM compile).
