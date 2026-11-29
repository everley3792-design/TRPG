# Save System

Implementation: `src/kernel/save/` and `GameSession.snapshot()`.

## File format (envelope v1)

| Offset | Size | Content |
|---|---|---|
| 0 | 8 | ASCII `ARCSAVE1` |
| 8 | 4 | header length N, uint32 little-endian |
| 12 | N | header, UTF-8 JSON |
| 12+N | rest | SQLite database image (the whole world) |

Header fields: `format`, `gameVersion`, `schemaVersion`, `slot`, `kind`
(manual/auto/quick/import), `label`, `savedAt` (real time), `worldMinute`,
`worldDateLabel`, `playtimeSeconds`, `content[{pack_id, version, hash}]`,
`payloadSize`, `payloadSha256`.

## Slots

Slot ids match `^[a-z0-9_]{1,32}$`. Files live under `saves/` in the app's
private storage (Android internal storage via `@capacitor/filesystem`,
`Directory.Data`; IndexedDB on web).

| File | Role |
|---|---|
| `S.arc` | current generation |
| `S.bak` | previous generation |
| `S.tmp` | write in progress |
| `S.meta.json` | listing cache (copy of the header; non-authoritative) |

Reserved slots: `quick`, `auto_1`–`auto_3` (rotating autosaves),
`manual_1`–`manual_3` in the current UI (any valid id works through the API).

## Write protocol

1. Encode; decode it again in memory (never write what cannot be read).
2. Write `S.tmp`; read it back; verify the checksum.
3. If `S.arc` exists: delete `S.bak`, rename `S.arc → S.bak`.
4. Rename `S.tmp → S.arc`.
5. Write `S.meta.json` (failure here is logged, not fatal).

Interruption analysis: before step 3 the old `S.arc` is untouched; between 3
and 4 there is a verified `S.tmp` and a `S.bak`. Load tries `arc → bak → tmp`
and reports `recoveredFrom` so the UI can tell the player. Tested with
injected truncation, write and rename failures
(`tests/integration/save.test.ts`).

## Load

1. Read and verify (magic, header bounds, size, SHA-256).
2. Refuse newer `format` / newer schema with `INCOMPATIBLE_SAVE`.
3. Open the DB image; run pending migrations (each in its own transaction).
4. Run `kernel.after_load`: each module's `onLoad` performs content-aware
   upgrades (e.g. 0.1.0 saves get the player placed at the preset start).
5. Diff the content lock against installed packs → `missing / changed / added`
   (shown to the player; loading continues).
6. Run every module's `verify()` invariants → `problems` (logged and shown in
   Diagnostics).

## Backward-compatibility fixtures

`tests/fixtures/saves/v<version>.arc` holds a real save from each released
version (`vite-node scripts/make-save-fixture.ts`). CI loads every fixture,
runs migrations and upgrades, checks invariants, plays a step, and re-saves.

## Autosave triggers (current)

* App moved to background (`appStateChange`, and `visibilitychange` on web).
* Returning to the title screen.

Autosaves rotate across three slots so one bad autosave never replaces the
only copy.

## Export / import

`GameEngine.exportSave(slot)` returns the verified envelope bytes;
`importSave(slot, bytes)` validates and stores them. The UI buttons for
export/import are not built yet (see KNOWN_ISSUES).
