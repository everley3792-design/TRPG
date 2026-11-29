# ADR-0006 — Deterministic, named RNG streams

Date: 2026-11-29 · Status: Accepted

**Decision.** All gameplay randomness uses xoshiro128** streams seeded from the
world seed and a stream name (`dice`, `npc`, `weather`, …), with state stored
in the save and updated transactionally. Gameplay modules may not use
`Math.random` or wall-clock time (architecture test).

**Why.** Reproducible bug reports and simulation tests; save/load cannot be
used to change an already-determined outcome unless a rule allows it;
independent streams mean adding a weather roll never changes the next dice
roll.
