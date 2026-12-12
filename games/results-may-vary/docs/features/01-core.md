# 1. The core

## The workspace
`early look E1–E2` · `2b25200` · `playtest: n/a` · SPEC 18.1, 18.12

`package.json` (`results-may-vary`, version 0.1.0, `dev`/`build`/`preview`/`test`/`test:watch`/`typecheck`), Deadhead's tsconfigs, `vite.config.ts` (`base: './'`, `__APP_VERSION__`, `__APP_COMMIT__`, tests in Node with a 20 s timeout). Dev dependencies `@html-games/core` and `@html-games/sound`. `platform/version.ts` `VERSION` is the form's edition.
- **The shared package** `@html-games/core` (`packages/core/`, its own docs) holds the streams, integer maths, the state hash, the frame loop, keys, pointer, the store, and the guard. `sim/` and `content/` may import only its root entry.

## The state and its seams
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.2–18.6, 5.1, 7.2, 8.2

`M0` · `uncommitted` · `playtest: n/a` · SPEC 7.1, 7.7, 8.2, 8.8, 9.1, 16.1, 18.3: the shapes M0 is built on (the bullets marked **M0**). Shapes only: nothing in play hurts a body, makes a noise, jams a door, carries a body, or leaves a device on the floor yet, so the game plays as before.

- `sim/state.ts`: `Setup` (`seed`, `applicant`), `GameState` (plain JSON), `Recorded` (`at`, `cmd`). **M0:** `noises: Noise[]` (one tick's sounds), `ending: Ending | null` (`Ending` = `{ kind: 'killed', tick }`); both empty or null in `newGame`.
- `sim/rng.ts`: `STREAMS` (`island`, `wildlife`, `laws`, `fever`, `trials`, `grant`, `names`, `roam`, and **M0** `fights`, which nothing rolls yet), `streamsFor(seed)`.
- `content/cells.ts`: `CELL_KINDS` (codes 0–13: air … wall), `CELL` by name, `solidKind` (all but air and sea). `content/rooms.ts` `ROOM_KINDS`; `content/fixtures.ts` `FIXTURE_KINDS`, `USABLE` (workbench, console, bed); `content/species.ts` `SPECIES` (human, rat, boar).
- `sim/world.ts`: `World` (`cells[y * w + x]`, `rev`, `site`), `Room`, `Fixture`; `kindAt` (outside the grid: air above the sea line, basalt from it down), `setCell` (bumps `rev` on a change), `isSolid`, `fixtureBy` (a fixture by its id: an id is never a place in the list), `fixtureAt`, `ladderAt`, `roomAt`, `standable(s, x, y, h)`. **M0:** `Fixture.stuck?: true` (a door jammed shut) and `doorStuckAt(s, x, y)`: a stuck door's cells are as solid to every body in `sim/walk.ts`'s blocking (walking, pacing, climbing) and in `sim/path.ts`'s standing, so no path goes through one. Any fixture marked `stuck` counts, whatever its kind. No door is stuck yet.
- `sim/body.ts`: `Body` (positions in mm: x the centre, y the bottom of the feet's cell), `makeBody`, `feetCell`, `boxOf(species, mass)` (cube-root scaling in integer cm, rounded up; under half a metre both ways shares a cell). Boar: 2×1 at 100 kg, 3×2 at 250 kg, 4×2 at 350 kg.
  - **M0:** a body carries SPEC 8.2's stats, copied from its species by `makeBody`: `strength` (grams it can lift), `sight`, `hearing`, `smell`, `nerve` (0–10), `heatMin`, `heatMax` (tenths of a °C), `weapon`, `armour` (harm points a blow), `harm` (0–100, 0 at the start), `mind` (the id of the body whose mind it holds: its own unless swapped). `Place` gains `carried` (a small body in the scientist's hand: `tickBodies` leaves it alone, as one in the rack); `Motion` gains `down` (lying where it fell: down, or dead), drawn lying flat ([07-bodies-drawn.md](07-bodies-drawn.md)).
  - **M0, the species' numbers** (`content/species.ts`, all *(tuning)*). From the spec: the scientist (7.1) strength 40 kg, senses 5, nerve 5, temper 3, 5–40 °C, fists + 0 (16.1), armour 0; the rat (8.8) smell 7, nerve 2; the boar (9.1) tusks + 15, smell 8, hide armour 2. Mass × the four-legged lift 1.5 (8.2): rat strength 450 g, boar 150 kg. From the real animal *(provisional)*: rat sight 3, hearing 7, bite + 2 (armour 0); boar sight 3, hearing 6, nerve 6.
- **M0, who is who:** the scientist's own body is always body 0; `scientist.body` is the body the player drives, the one holding the scientist's mind. Swapped with body A (not built): A's `mind` is 0, body 0's `mind` is A's id, `scientist.body` is A's id, and the two have exchanged wits, temper, and nerve; nothing else changes.
- **M0, the hand:** `ScientistState.hand` is `Hand | null`, `Hand` = `{ kind: 'device', n }` or `{ kind: 'body', id }` (`sim/scientist.ts`); `deviceInHand(scientist)` gives the held device's number or null. Only devices are held yet. A device (`sim/hook/types.ts`) may be `where: 'floor'`, with `at: { x, y }` the cell it lies in (null anywhere else); nothing puts one there yet.
- **M0, harm:** `content/harm.ts` `HARM` (hurt from 30, badly hurt from 60, down from 90, dead at 100, *(tuning)*). `sim/harm.ts`: `harmState(b)` → `well`, `hurt`, `badly`, `down`, `dead`; `hurt(s, b, n, cause)` (adds, held to 100; `cause` is `fall`, `blow`, `heat`, `cold`, `wither`, `spark`, or `scald`) and `heal(s, b, n)` (takes off, held to 0). **They are the only way a body's harm changes**; what follows from harm goes inside them. For now they change the number only. A negative `n` does nothing.
- **M0, noises:** `sim/noise.ts`: `Noise` (`kind`: `fire`, `bang`, `breakout`, `blow`; `x`, `y` in mm, where the sound starts; optional `device`, `dose`, `body`), `noise(s, n)` appends to `s.noises`. `step` empties `noises` at the start of every tick, so after a step they hold that tick's sounds. Nothing makes one yet.
- **M0, the cells a seed makes:** `sim/made.ts` `madeCells(seed)`: the grid as `newGame` leaves it before any play (the island, then the base), from the seed alone, read-only; the last seed's answer is kept. `tests/seam.test.ts` holds it equal to a new game's cells.
- `sim/clock.ts`: `TICKS_PER_HOUR` 300, `TICKS_PER_DAY` 7,200, `TICKS_PER_SECOND` 20, `timeOf(tick)` (tick 0 is 06:00 day 1), `ClockState`, `newClock`, `applyClock` (speed 1/2/4, refused when unchanged).
- **Start-state makers** so an owner can add fields without touching `newGame.ts`: `newClock()`, `newScientist(body)`, `emptyHook()`, `emptyKnown()`.
- `sim/island/site.ts`: `Site` and **the site's guarantees** (in its header), which `tests/core.test.ts` checks on the island as generated.
- **Gotcha (M0):** a state's hash is not the early look's (new fields, a new stream); no test pins a hash literal. The other streams' rolls are unmoved: what a seed makes and deals is the same.

## Commands, the tick, run and replay
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.4, 18.5

- `sim/commands.ts`: `Command` (a union on `c`), `applyCommand` → the scientist (`move`, `climb`, `stop`, `goto`, `use`), the clock (`speed`), the hook (the rest). True if it applied; a refused one changes nothing.
- `sim/step.ts`: `step` (the last tick's `noises` cleared, then scientist, bodies, hook, clock, then `tick++`), `run(s, record, ticks)` (a command recorded at t is applied when `s.tick === t`, before step t + 1; entries behind the state are skipped), `replay(setup, record, ticks)`, `hashState`.
- `sim/newGame.ts`: streams, island, base, deal, then `startHook`; a blank applicant gets `applicantName(seed)`.

## The text table
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 19.4, 3.5

`content/text/index.ts` merges one file an area (`core`, `island`, `base`, `scientist`, `hook`, `papers`, and M0's `body`, `sound`, `save`, `dev`, each filled by its owner) into `TEXT`, with `AREAS` and `say(key, slots)` (`{name}` slots; a missing key gives the key). Every key starts with its area and a dot. `content/deny.ts`: SPEC 3.5's lists verbatim, `denyPattern`, `deniedIn(text, asName)`, `denied`.

## The page and its dev hooks
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.10, 19.2

- `index.html`: `#app` holding `canvas.view` (the whole window), `header.strip` (with the in-development notice, filled from `core.noticeShort`, its title `core.notice`), and `div.papers` (the papers' layer). `ui/page.css`.
- `main.ts` (not edited after the core): in the dev server `?scene=&seed=` → `startScene`, `?seed=` → a run with no form, `?view=cx,cy,ppc`, `?still=1`; otherwise `showForm` with a fresh six-digit reference number, then `startRun`.
- `platform/app.ts` `startRun(root, { setup, state?, record?, view?, paper?, paused? })`; in the dev server `window.rmv`: `state`, `send` (queued for the next boundary; dropped while paused), `advance(ticks)`, `view`, `paper`, `pause` (clears the queue), `still`, `setState` (throwaway checks only).
- `render/camera.ts`: `View` (`cx`, `cy`, `ppc`), `Screen` (`w`, `h`, `top`), `fitView`, `clampView`, `zoomAt`, `panBy`, `cellToScreen`, `screenToCell` (fractional cells), `MAX_PPC` 32 *(tuning)*. `render/draw.ts` `drawWorld` and `Frame` call the six layer files in order.

## The guards
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.3, 18.6, 18.8, 3.5

`tests/determinism-guard.test.ts` (through `@html-games/core/guard`: the scan, the import rule, the layers), `tests/known-guard.test.ts` (no `laws` or `genes` in code in `render/` or `ui/`, no import of `sim/laws.ts`), `tests/originality.test.ts` (every file under `src/` but `deny.ts`, `package.json`, `index.html`, the text table, 300 generated names), `tests/text.test.ts`, `tests/core.test.ts`, `tests/seam.test.ts` (M0's shapes). `tests/helpers.ts` `testState(seed)` and `IDS`: the hand-built two-level lab for unit tests.
- **Gotcha:** the site's guarantees are checked on `makeIsland`'s world, not `newGame`'s: the base carves its shaft through the tube's roof.
- **Gotcha:** the known guard strips comments but keeps strings, so `s['laws']` is caught; a comment may speak of the laws.
