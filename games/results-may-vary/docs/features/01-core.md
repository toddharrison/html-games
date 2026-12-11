# 1. The core

## The workspace
`early look E1–E2` · `2b25200` · `playtest: n/a` · SPEC 18.1, 18.12

`package.json` (`results-may-vary`, version 0.1.0, `dev`/`build`/`preview`/`test`/`test:watch`/`typecheck`), Deadhead's tsconfigs, `vite.config.ts` (`base: './'`, `__APP_VERSION__`, `__APP_COMMIT__`, tests in Node with a 20 s timeout). Dev dependencies `@html-games/core` and `@html-games/sound`. `platform/version.ts` `VERSION` is the form's edition.
- **The shared package** `@html-games/core` (`packages/core/`, its own docs) holds the streams, integer maths, the state hash, the frame loop, keys, pointer, the store, and the guard. `sim/` and `content/` may import only its root entry.

## The state and its seams
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.2–18.6, 5.1, 7.2, 8.2

- `sim/state.ts`: `Setup` (`seed`, `applicant`), `GameState` (plain JSON), `Recorded` (`at`, `cmd`).
- `sim/rng.ts`: `STREAMS` (`island`, `wildlife`, `laws`, `fever`, `trials`, `grant`, `names`, `roam`), `streamsFor(seed)`.
- `content/cells.ts`: `CELL_KINDS` (codes 0–13: air … wall), `CELL` by name, `solidKind` (all but air and sea). `content/rooms.ts` `ROOM_KINDS`; `content/fixtures.ts` `FIXTURE_KINDS`, `USABLE` (workbench, console, bed); `content/species.ts` `SPECIES` (human, rat, boar).
- `sim/world.ts`: `World` (`cells[y * w + x]`, `rev`, `site`), `Room`, `Fixture`; `kindAt` (outside the grid: air above the sea line, basalt from it down), `setCell` (bumps `rev` on a change), `isSolid`, `fixtureBy` (a fixture by its id: an id is never a place in the list), `fixtureAt`, `ladderAt`, `roomAt`, `standable(s, x, y, h)`.
- `sim/body.ts`: `Body` (positions in mm: x the centre, y the bottom of the feet's cell), `makeBody`, `feetCell`, `boxOf(species, mass)` (cube-root scaling in integer cm, rounded up; under half a metre both ways shares a cell). Boar: 2×1 at 100 kg, 3×2 at 250 kg, 4×2 at 350 kg.
- `sim/clock.ts`: `TICKS_PER_HOUR` 300, `TICKS_PER_DAY` 7,200, `TICKS_PER_SECOND` 20, `timeOf(tick)` (tick 0 is 06:00 day 1), `ClockState`, `newClock`, `applyClock` (speed 1/2/4, refused when unchanged).
- **Start-state makers** so an owner can add fields without touching `newGame.ts`: `newClock()`, `newScientist(body)`, `emptyHook()`, `emptyKnown()`.
- `sim/island/site.ts`: `Site` and **the site's guarantees** (in its header), which `tests/core.test.ts` checks on the island as generated.

## Commands, the tick, run and replay
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.4, 18.5

- `sim/commands.ts`: `Command` (a union on `c`), `applyCommand` → the scientist (`move`, `climb`, `stop`, `goto`, `use`), the clock (`speed`), the hook (the rest). True if it applied; a refused one changes nothing.
- `sim/step.ts`: `step` (scientist, bodies, hook, clock, then `tick++`), `run(s, record, ticks)` (a command recorded at t is applied when `s.tick === t`, before step t + 1; entries behind the state are skipped), `replay(setup, record, ticks)`, `hashState`.
- `sim/newGame.ts`: streams, island, base, deal, then `startHook`; a blank applicant gets `applicantName(seed)`.

## The text table
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 19.4, 3.5

`content/text/index.ts` merges one file an area (`core`, `island`, `base`, `scientist`, `hook`, `papers`) into `TEXT`, with `AREAS` and `say(key, slots)` (`{name}` slots; a missing key gives the key). Every key starts with its area and a dot. `content/deny.ts`: SPEC 3.5's lists verbatim, `denyPattern`, `deniedIn(text, asName)`, `denied`.

## The page and its dev hooks
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.10, 19.2

- `index.html`: `#app` holding `canvas.view` (the whole window), `header.strip` (with the in-development notice, filled from `core.noticeShort`, its title `core.notice`), and `div.papers` (the papers' layer). `ui/page.css`.
- `main.ts` (not edited after the core): in the dev server `?scene=&seed=` → `startScene`, `?seed=` → a run with no form, `?view=cx,cy,ppc`, `?still=1`; otherwise `showForm` with a fresh six-digit reference number, then `startRun`.
- `platform/app.ts` `startRun(root, { setup, state?, record?, view?, paper?, paused? })`; in the dev server `window.rmv`: `state`, `send` (queued for the next boundary; dropped while paused), `advance(ticks)`, `view`, `paper`, `pause` (clears the queue), `still`, `setState` (throwaway checks only).
- `render/camera.ts`: `View` (`cx`, `cy`, `ppc`), `Screen` (`w`, `h`, `top`), `fitView`, `clampView`, `zoomAt`, `panBy`, `cellToScreen`, `screenToCell` (fractional cells), `MAX_PPC` 32 *(tuning)*. `render/draw.ts` `drawWorld` and `Frame` call the six layer files in order.

## The guards
`early look E2` · `2b25200` · `playtest: n/a` · SPEC 18.3, 18.6, 18.8, 3.5

`tests/determinism-guard.test.ts` (through `@html-games/core/guard`: the scan, the import rule, the layers), `tests/known-guard.test.ts` (no `laws` or `genes` in code in `render/` or `ui/`, no import of `sim/laws.ts`), `tests/originality.test.ts` (every file under `src/` but `deny.ts`, `package.json`, `index.html`, the text table, 300 generated names), `tests/text.test.ts`, `tests/core.test.ts`. `tests/helpers.ts` `testState(seed)` and `IDS`: the hand-built two-level lab for unit tests.
- **Gotcha:** the site's guarantees are checked on `makeIsland`'s world, not `newGame`'s: the base carves its shaft through the tube's roof.
- **Gotcha:** the known guard strips comments but keeps strings, so `s['laws']` is caught; a comment may speak of the laws.
