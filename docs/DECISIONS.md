# Decisions

Architecture decision records live in [`adr/`](adr/).

| ADR | Decision |
|---|---|
| [0001](adr/0001-stack.md) | TypeScript + Vite + Preact + Capacitor + sql.js + zod + Vitest |
| [0002](adr/0002-sqlite-wasm-snapshot-saves.md) | In-memory SQLite (WASM); saves are checksummed snapshots; `SqlDb` seam for a native driver |
| [0003](adr/0003-kernel-in-worker.md) | Kernel in a Web Worker; storage proxied to the UI thread |
| [0004](adr/0004-commands-events-transactions.md) | One transaction per action incl. subscribers (savepoint each); persisted, deduplicated events; exclusive table ownership |
| [0005](adr/0005-content-packs-are-mods.md) | Base content is a mod-format pack; definitions never stored in saves |
| [0006](adr/0006-deterministic-rng.md) | Named deterministic RNG streams persisted in the save |
| [0007](adr/0007-synchronous-nested-dispatch.md) | `ctx.dispatch()` delivers the nested command's events before returning; `kernel.after_load` runs module `onLoad` upgrades |

Smaller decisions:

* World time is one integer (minutes since epoch); every date is derived via
  the calendar definition.
* `clock.advance` is capped at 30 days per action so skipped time is always
  simulated in bounded chunks.
* Portrait-first responsive layout; rotation is not locked (single-column
  layout up to 640 px).
* Travel advances the clock leg by leg through `clock.advance` (≤ 1 day per
  step) and moves the traveller after each leg's time has passed.
* `world` owns positions for every entity (player and, later, NPCs), so
  "who is here" is one indexed query.
* Locale chosen from the system language (`zh-TW/HK/MO/Hant` → zh-Hant, else
  English) until a settings screen exists.
