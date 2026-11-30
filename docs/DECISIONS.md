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
| [0017](adr/0017-first-year.md) | `.scene` authoring format (Chinese first, English tracked) compiled into core; weighted random events with a global gap and a frequency rule; stress (wellbeing) and tuition for pressure; adult content: consensual, enforced boundaries, per-partner sensual scenes with a consent beat, acts fade out, no victimisation mechanics |
| [0018](adr/0018-visual-overhaul.md) | Semantic tokens derived from the nine palette tokens (themes unchanged); one component library and inline-SVG icon set, no emoji; bottom navigation replaces rather than stacks (back returns to the world); contextual HUD on the world screen only; overlays take the back button first; haptics via `navigator.vibrate`, no new dependencies |
| [0019](adr/0019-world-reset.md) | World reset: all pre-0.18 content replaced by Seamist City (generated from `content-src/`); saves carry a world era and older ones are refused, not migrated; transit legs (metro, bus, boat) with fares and service hours; one currency; every NPC ordinary by default |
| [0016](adr/0016-magic.md) | Spells and disciplines as content with a closed effect set; one wellspring (mana) plus components, stamina and cooldowns; casting is the standard transparent D20 check with outcome-scaled strength and price; `magic` owns mana, `combat` applies in-fight effects via `magic.channel`; concentration, resistance, backlash, corruption; courses teach through core hooks |
| [0015](adr/0015-modding-platform.md) | `.arcmod` single-file packages in `mods/`; no executable scripts — declarative hooks over whitelisted events; resilient loading sets aside failing mods and their dependants; content fixed per kernel, changes on restart; missing-pack content dormant, never deleted, player relocated only if their place is gone; tools run the game's own loader; JSON Schemas + inspector instead of form editors |
| [0014](adr/0014-companions-homes-romance.md) | `party` and `romance` owners (schema 11); companions are the NPCs themselves; households decide where NPCs sleep; romance by her consent with kernel-enforced thresholds, boundaries, exclusivity and content levels; mature content as fade to black; scene branches on readiness; world-seeded NPC–NPC chemistry that never takes the player's chance unseen |
| [0013](adr/0013-academy-livelihood-world.md) | Eight new owners; `activities.spend` for all timed actions; terms as seasons and instruction past the cap; pay by the check; homes gate sleep; logistic ecosystems; reputation in prices and first impressions; dungeons as hidden locations revealed by story; measured balance |
| [0012](adr/0012-story-dialogue-events-quests.md) | One `story` owner for dialogue, events, quests, chronicle; JSON conditions/effects checked on load; conversations gate actions and scenes interrupt; seeded, prioritised events; quests as condition stages; bound story items |
| [0011](adr/0011-npc-minds-and-relationships.md) | Knowledge/memory/relationships/social owners; directed per-variable relationships with derived stages; free will by utility at block start; mean-reverting NPC relationships; memory with fading, cap and gossip lineage; social actions with checks and diminishing returns |
| [0010](adr/0010-items-combat-and-balance.md) | Money in copper; shops open by keeper presence; persistent vs combat conditions; need-driven conditions; player-action gates; combat bands; rescue or permanent death; measured level-1 balance with a CI test |
| [0009](adr/0009-d20-and-progression.md) | D20 bands with one-step natural shifts; proficiency +0…+8; point buy 25; species as trade-offs; practice-only progression, self-study cap at Proficient |
| [0008](adr/0008-npc-simulation-levels.md) | Four NPC simulation levels; itineraries; NPC needs integrated over lived timelines; NPC routine unlogged; one-day tick cap |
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
* Needs use a satisfaction scale (100 = good) so every bar reads the same
  way; labels are satisfaction nouns (Nourishment, not Hunger).
* Every rule's value is written into the world at creation, so changing a
  default in content never alters existing worlds; rules introduced later are
  locked in with their default on first load.
* Needs update eagerly on each `time.advanced` for every entity with needs
  (only the player today); level-of-detail updates are required before NPCs
  get needs (risk R2).
* Only rules backed by implemented mechanics are declared — no placeholder
  toggles for systems that do not exist yet.
* Weather: route choice uses base walking times (stable, predictable); the
  cost paid uses weather multipliers, fixed when each leg is walked.
* Tests that check travel and needs arithmetic pin calm weather through a mod
  override of the core climate rather than a test-only code path.
* Queries get a read-only connection view instead of `PRAGMA query_only`
  toggling (performance; same guarantee).
* The player does not learn NPC names by seeing them; strangers are shown by
  role (`epithet_key`) until introductions exist.
* Porters work in an indoor Gatehouse: the fix for night-shift exhaustion was
  a place the world should have had, not lower numbers.
* Combat-derived stats are not displayed until combat uses them (no
  decorative numbers).
* After an action, the view scrolls to its result (actions sit low on the
  page; results appear under the place heading).
* Locale chosen from the system language (`zh-TW/HK/MO/Hant` → zh-Hant, else
  English) until a settings screen exists.
