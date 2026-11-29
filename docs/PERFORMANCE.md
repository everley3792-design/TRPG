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

* Save export time and size once NPCs exist (R5 in ARCHITECTURE.md).
* Worker start-up time on low-end devices (WASM compile).
