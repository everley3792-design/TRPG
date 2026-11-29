# ADR-0007 — Nested commands deliver their events before returning; post-load upgrade action

Date: 2026-11-29 · Status: Accepted · Amends ADR-0004

**Context.** Travel is the first command that composes others: it advances
the clock once per leg. Under ADR-0004 as first implemented, the event queue
was drained only after the *root* command finished, so every reaction to
`time.advanced` during a three-leg journey ran after arrival and saw the final
time and position. A test (`world.test.ts`, "hop by hop") exposed it. For a
simulation pipeline (needs, schedules, NPC awareness) that is wrong: systems
must observe the world as it is at each step.

**Decision.**
1. `ctx.dispatch()` has synchronous semantics: before it returns, the nested
   command's events and all reactions to them (recursively) have been
   delivered, inside the nested command's savepoint. The root dispatch still
   drains whatever remains at the end. Delivery order stays FIFO.
2. If a nested command is rolled back, everything recorded since it began —
   queued and emitted events, subscriber failures, the delivery cursor — is
   forgotten with it.
3. A kernel action `kernel.after_load` runs after migrations on every load and
   calls each module's optional `onLoad(ctx)`. Upgrades that need content
   (e.g. placing the player in a save from before positions existed) happen
   there, transactionally and logged, instead of in SQL migrations that cannot
   see content.

**Consequences.** Composite commands behave as their authors expect. A
module's subscriber can run while its own command is mid-execution (via a
nested dispatch); subscribers must not assume their module's command is
finished. Each load adds one `action_log` row.

## Amendment (0.4.0) — `ctx.settle()`

Events a command emits *itself* (not via a nested command) were delivered at
the next drain point — the next nested `ctx.dispatch()` or the end of the
action. A weather test exposed the consequence: a reaction to arriving at
stop N ran only after leg N+1's cost had been fixed. `ctx.settle()` delivers
all pending events (and their reactions) immediately; composite commands call
it at consistent states. `world.travel` settles on arrival at every stop, which
is also the hook future encounters will use to interrupt a journey.
