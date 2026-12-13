# 12. The save

The run's one slot and its file (SPEC 4.7, 18.7). This entry is the save itself and its API, and (last) the page's side: loading at the start, autosaving, the ending deleting it, export and import from things in the world.

## The envelope and what is left out
`M0` · `30d1b39` · `playtest: pending` · SPEC 18.7, 18.12

`sim/save.ts`, pure, in `@html-games/core`'s envelope (`sealEnvelope`, `openEnvelope`: the package's FEATURES). One JSON text: `game` (`results-may-vary`), `schema` (`SCHEMA`, 4: 2 and 3 at M0 item 13, when the stores became pieces rolled on a new stream and the deal grew feeds and pairings; 4 at its second pass, for the sources and their stream, and, in the same unreleased build, a trial's `ends`, the bench's reopened and fill work, and uses drawn from the sources), `version` (the edition, `platform/version.ts` `VERSION`, passed in), then `state`, `record` (every `Recorded` command from tick 0), and `guesses`.
- **Left out, because the seed rebuilds it:** `state.world.cells` (only the cells that differ from `madeCells(seed)` are kept, as `world.changed`: index, kind, index, kind, ... in index order), `state.world.site`, and `state.laws.cores`, `mods`, `feeds`, and `pairings`. Loading makes `newGame(state.setup)` and takes from it those things only; everything else is the saved state's.
- **Kept:** everything else, as it is, by leaving out named fields rather than listing kept ones, so a field added to `GameState`, `World`, or `Laws` later is carried with no change here. `laws.flaws` (dealt in the fever, in play) is kept, and so is `hook.pieces` (a piece's shape and fittings were rolled in play, by the cheat as well as at the start). So are `hook.sources` (each source's shape, energy, level, and the device it is in), the grip's cell's level on its device's `build`, each trial's `ends` (the ends it fired with), and the bench's work under way (a device opened again, with the arrangement it is being closed as; a fill, with the measures done): a run saved in the middle of either goes on as one played straight through (`tests/save.test.ts`).
- **Size:** about a quarter to a third of the state's JSON (the grid is most of a state; the pieces, about 6 kB, are kept): `wrong` 18.7 kB against 70.5 kB, `notebook` 24.6 kB against 74.6 kB, `night` 16.2 kB against 69.0 kB (before the pieces: 11.4, 13.5, 9.4 kB).
- **Before 1.0 another schema is refused, never migrated.** Raise `SCHEMA` with any change to the state's shape an older save can't be read into, and with any change to what a seed makes (an older save's `changed` would then lie on another island).
- **Guesses** (`Guesses`: a kind, its look, → the principle or modifier id pencilled) are the page's (`ui/papers/pages.ts`): they ride in the envelope and nothing in `sim/` reads them.
- **Gotcha:** `run(s, record, t)` applies the commands recorded at `t` after its last step, so a state it ends on already holds them. To play on from a loaded state with a record, pass only the commands after `state.tick` (`tools/goldens.ts` does). The record in a save ends at the save's tick; `replay(setup, record, state.tick)` gives the saved state's hash.

## The API the page calls
`M0` · `30d1b39` · `playtest: pending` · SPEC 4.7, 18.7

The store, `platform/saves.ts` (browser only): IndexedDB database `results-may-vary`, object store `saves`, one key `run`, holding the save text (the same text a file holds).
- `saveRun(state, record, guesses): Promise<boolean>`: puts the run in the slot, over what was there (the text is written out at once, as the run stands when asked). `true` once the write has completed; `false` if the browser didn't store it (no IndexedDB, blocked, full, refused): the page then tells the player `say('save.failed')`. Never throws.
- `saveRunClosing(state, record, guesses): boolean` (M0, the page's side): the same text put at once into localStorage, `results-may-vary/closing`, for the page's last moment (below). `saveRun`'s success removes it.
- `loadRun(): Promise<Loaded | null>`: a closing copy, if there is one and it reads, is the latest: it is put into the slot, removed, and returned (one that doesn't read is removed). Else `null` when the slot is empty (show the form), or a `Loaded` (below); a slot that can't be read gives `{ ok: false, key: 'save.unreadable', slots: {} }`. Never throws.
- `clearRun(): Promise<boolean>`: empties the slot and removes the closing copy (at an ending); `false` if the browser didn't.
- The database is opened once and kept open (opened again after it closes or errs).
- `saveFile(state, record, guesses): void`: offers the run as a download, `results-may-vary-<seed>-day-<n>.json` (`application/json`).
- `readFile(file: Blob): Promise<Loaded>`: the run in a file the player chose, or why it is refused. It does not touch the slot: the page starts the run and saves it.

`Loaded` (`sim/save.ts`), for the slot and the file alike:
- `{ ok: true, state, record, guesses, version }`: the state hashes as the one saved (`hashState`), and played on goes as the run straight through. `version` is the edition that wrote it.
- `{ ok: false, key, slots }`: show `say(key, slots)`. The keys (`content/text/save.ts`):

| Key | When | Slots |
|---|---|---|
| `save.refused.notSave` | not JSON, not an object, no header, or this game's header without a state, record, and guesses of the right shape | |
| `save.refused.otherGame` | another game's save | `game` (its name as written) |
| `save.refused.older` | a lower schema | `version` (the edition that wrote it) |
| `save.refused.newer` | a higher schema | `version` |
| `save.unreadable` | the slot could not be read (`loadRun` only) | |
| `save.failed` | for the page to show when `saveRun` answers false | |
| `save.notCleared` | for the page to show when `clearRun` answers false (M0) | |

- **For the page:** a refused slot is left as it is (a new run's first save overwrites it). Don't save a run that has ended (`state.ending`): the ending clears the slot, and a save on hide after it would bring the run back.
- **Gotcha:** `readSave` checks the envelope and the state's outline (setup, world's `changed`, laws), not every field: a hand-edited file can still load a state the sim can't play.

## The golden
`M0` · `30d1b39` · `playtest: n/a` · SPEC 18.8

`tools/goldens.ts` `SAVE_GOLDENS` (by scene name: `wrong`, `notebook`, and M0's `cells`, `down`, `rat`), `savedMidway(g)`: the scene's setup and record replayed to its midpoint (the tick of the record's middle command: `wrong` with the ray mounted and its flaw dealt, before any trial; `notebook` with Device 1's flaw dealt and two trials written), saved to text, loaded, and played on, against the same record replayed straight through; hashes compared at the save, half way on, and the end. `tests/golden.test.ts`; `tests/save.test.ts` (round trips of a fresh run and both scenes, the broken wall's cells, a field nobody has heard of, what is left out, every refusal).
- Both files run in about a fifth of a second together.

## The page's side
`M0` · `30d1b39` · `playtest: pending` · SPEC 4.3, 4.6, 4.7, 18.7

- **At the start** (`main.ts`): `loadRun()`. A run comes back **paused**, the guesses pencilled back (`setGuesses`), the camera from `results-may-vary/view`. An empty slot shows the form; a refused one shows the form with the refusal on the registry's note (06-papers.md), and the slot is left as it is until the new run's first save overwrites it.
- **`?seed=`** (dev server only) starts a fresh run that saves (over the slot) and never loads. **A scene never saves** (`startRun`'s `saves`, off by default).
- **When it saves** (`platform/app.ts` `save`): as a saving run starts; at 06:00 each day (the day's number changing); at the pause (the stand-in for quitting from the pause, SPEC 4.3); when the page is hidden (`visibilitychange`); and as it closes (`pagehide`, through `saveRunClosing`). With each, the camera into `results-may-vary/view`. A run that has ended is never saved. `save.failed` shows on a slip if the slot refused.
- **At the ending:** the slot is emptied (`clearRun`; `save.notCleared` on a slip if it couldn't be).
- **Export:** *A fair copy of the work to date, to be filed away.* on the notebook's inside cover (`saveFile`). **Import:** the folder of filed copies on the form's blotter (`readFile`); a run taken up is saved into the slot at once; a refusal goes on the registry's note.
- **Measured** (`renders/page/run.txt`, Chromium): paused at tick 52, reloaded: tick 52, the same hash, paused, no form; reloaded while running at tick 83: back at tick 83, paused; a filed copy from tick 83 taken up at tick 83; withdrawn: the slot empty.
- **Gotcha:** Chrome aborts an IndexedDB write begun as the page unloads (`pagehide` and `visibilitychange` fire, the write never lands: measured), hence the synchronous localStorage closing copy. Don't drop it for an IDB-only save on close.
