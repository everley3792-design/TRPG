# ADR-0015 — The modding platform: data-only mods, resilient loading, dormant content

Date: 2026-11-30 · Status: Accepted

**A mod is one JSON file.** `.arcmod` = `{ format: "arcana-mod/1", manifest,
files[] }`. No archive library, nothing to unpack onto the filesystem, paths
checked (relative, `.json`, no `..`), 8 MB cap. Installed packages live in
`mods/` through the same `ByteStorage` as saves (Capacitor Filesystem on
Android and the web, memory in tests); settings in `mods/state.json`
(enabled, load-order overrides). A damaged settings file resets to
"everything installed is on" rather than locking the player out.

**No executable scripts — hooks instead.** Part 21.6 asks for a restricted
sandbox *if* scripts exist, and prefers declarative content. JavaScript
inside a WebView worker cannot be meaningfully confined against a hostile
author on Android (shared origin, `fetch`, timing, prototype pollution of the
kernel), and every useful extension the brief lists can be expressed as data.
So `entry_points` is ignored with a warning, and systems are extended through
`hook` definitions: one whitelisted, documented domain event, payload fields
to match, story conditions, story effects. A hook can do exactly what a
story effect can, nothing more; it cannot start a fight; effects applied by
a hook never trigger hooks (no hidden cascades); `once`, `cooldown_days` and
`chance` are persisted (`hook_state`, schema 12) and seeded. The sandbox is
the absence of code.

**Loading never fails because of a mod.** `loadContent` loads built-in packs
and installed mods; any installed mod with an error is set aside with its
report and the registry is rebuilt, until only clean mods remain (bounded
rounds). Dependants of a set-aside or switched-off mod fail with "missing
dependency". Built-in packs are never set aside: a core error is a build bug
and the game refuses to start a world, as before.

**Content is fixed for a kernel's lifetime.** Changing mods writes settings
and offers a restart; the engine reports `pendingRestart` by comparing what
would load (active order and versions, package contents) with what is
loaded. No hot-swapping, so no half-loaded registries, no stale references
in a running world.

**Dormant, never deleted (Part 21.7).** A save records its packs
(`content_lock`, and in every save header). When a pack is missing, its
rows stay: an item whose definition is absent is not shown; an NPC without
a definition is not simulated; a quest without its definition is not
listed; relationships and memories are untouched. `verify` no longer
counts these as problems. Re-enable the mod and everything returns as it was
(tested end to end). The single fallback is the player's own position: a
player in a place that is not loaded is moved to the world's start when the
save loads (logged). The load screen names missing or changed mods and asks
before loading without them.

**Conflicts are reported, not guessed.** Replacing a definition still needs
`permissions.override`; the report lists, both ways, what each mod replaced
and from whom, and how many texts it rewrote per locale.

**Tools follow the game's own code paths.** `mod:check` and `mod:pack` call
the same `loadContent` the game runs, so "it checks" means "it loads".
`mod:schema` emits JSON Schemas from the zod schemas for editor validation
and completion; together with the in-app inspector (packs, findings,
dialogue flow) this is the editor story. Form-based in-app editors for NPCs,
events and quests were judged not worth their size and maintenance against
schema-aware text editing; see KNOWN_ISSUES.

**Author analysis** (`content/analysis.ts`) finds what loads but cannot work:
quests nothing starts, dialogues nothing shows, events at hidden places
nothing reveals, items required that nothing provides, quests waiting on
each other, missing translations. Core content is held to zero findings by a
test.

**Themes and languages are content.** `theme` recolours the nine palette
tokens only (layout cannot be broken); `strings` for a new locale adds a
language, listed by its own name via `Intl.DisplayNames`.
