# Deadhead — Features

What is built, by system. Rules: SPEC 19.3. Each entry: tag line, what it does, key files, tuning, gotchas.

## Contents
1. [Workspace](#1-workspace)
2. [Guards](#2-guards)
3. [RNG and state](#3-rng-and-state)
4. [Time, the step, and commands](#4-time-the-step-and-commands)
5. [Deck plans and the Dray](#5-deck-plans-and-the-dray)
6. [Drawing the deck and the screen](#6-drawing-the-deck-and-the-screen)
7. [Walking](#7-walking)
8. [Tasks and stations](#8-tasks-and-stations)
9. [The first flight](#9-the-first-flight)
10. [Saves](#10-saves)
11. [Golden replays](#11-golden-replays)

## 1. Workspace
`M0 · uncommitted · playtest: n/a · SPEC 17.1, 17.2`
- npm workspace `deadhead`; scripts `dev`, `build` (typecheck then Vite), `test`, `typecheck` (app and node configs). `base: './'`. Version stamp from `package.json` and the git commit via `define` (`__APP_VERSION__`, `__APP_COMMIT__`).
- Copied from Snowline: `tsconfig.json` (strict, erasable syntax only, `.ts` imports), `tsconfig.node.json` (tests, Vite config), devDependency versions.
- Layers: `src/sim`, `src/content`, `src/render`, `src/ui`, `src/platform`, `src/tools`; `src/main.ts` boots the platform.

## 2. Guards
`M0 · uncommitted · playtest: n/a · SPEC 3.4, 17.2, 17.3`
- `tests/determinism-guard.test.ts`: scans `sim/` and `content/` (comments and quoted strings blanked) for `Math.random`, transcendental `Math.*` (incl. `sqrt`), `**`, `Date`, `performance`, browser globals, `new Set/Map`, and classes; imports must be relative with `.ts`, sim from sim/content, content from content only. Also checks render/ui/tools import only what SPEC 17.2 allows.
- `tests/originality.test.ts`: SPEC 3.4's list, whole words and phrases, case-insensitive, over all of `src/`, `package.json`, `index.html`, and each line of the text table. A leading apostrophe (`'verse`) counts as part of the word.
- **Gotcha:** context-dependent terms (`the black`, `companion`, `the empire`) are banned outright, so ordinary prose can trip them. Reword rather than loosen the test.
- Generated names join the originality test at M1a (SPEC 5.6).

## 3. RNG and state
`M0 · uncommitted · playtest: n/a · SPEC 17.3`
- `sim/rng.ts`: sfc32 seeded by cyrb128 of `seed/name`; `STREAMS` lists every named stream (SPEC 17.3's thirteen); `makeStreams` builds all, held in `GameState.rng`. Integer helpers only: `nextInt`, `nextRange`, `chance(num, den)`, `pick`.
- `sim/state.ts`: `GameState`, `Command`, `Recorded`. `sim/newGame.ts`: `newGame(seed)`, `SCHEMA`, `CAPTAIN`. `sim/hash.ts`: `hashValue` (FNV-1a over key-sorted JSON).
- Tests: `tests/rng.test.ts`, `tests/state.test.ts` (plain JSON, round trip, same seed same state).

## 4. Time, the step, and commands
`M0 · uncommitted · playtest: pending · SPEC 4.3, 17.4`
- Time is integer deciseconds (ds) from midnight of day 1. Action step 1 ds, lapse step 600 ds (`content/tuning.ts` `STEP_DS`). Speeds: action 10/20/40 steps a second, lapse 15/30/60 (`STEPS_PER_SECOND`).
- `sim/step.ts`: `step(s)` runs walk, tasks, ship wear, flight in that order; `run(s, recorded, ticks)` applies commands recorded at tick t before step t+1; `replay(seed, recorded, ticks)`.
- `sim/commands.ts`: `applyCommand` checks and applies; refused commands change nothing. Lapse is refused in port and with an alert (`lapseRefused`). `sim/clock.ts`: calendar (30-day months, 12-month years, year 211 for now), `daysToPayday`.
- `platform/loop.ts`: `frameSteps` (pure) turns real ms into whole steps, max 8 a frame; a step that pauses or changes pace ends the frame's stepping. `platform/app.ts` queues UI commands, applies them at the frame's boundary (even paused) and records accepted ones against the tick.
- Pause and speed are in `GameState.clock` (set by commands, and by the sim on an incident); the platform reads them.
- Keys: Space pause, 1-3 speed, L lapse/action (M0 stand-in until the planner, SPEC 10.3). Buttons for all of them.

## 5. Deck plans and the Dray
`M0 · uncommitted · playtest: pending · SPEC 8.1-8.3, 8.9`
- Format (`content/ships/format.ts`): one ASCII grid per deck (` ` outside, `#` bulkhead, `.` floor, `+` door, `O` hull hatch, `H` ladder, `L` lift), all decks one size so ladders meet at the same x,y; rooms and component footprints as rectangles; stations as floor tiles with a facing; components with a work tile.
- `content/ships/dray.ts`: 15 x 38 grid, two decks drawn bow up. Upper: bridge, cabin, medbay, two quarters (6 berths), galley, plant room (life support). Lower: workshop, airlock, stores, hold, engine room (drive, reactor, engine console). Ladders forward (7,18) and aft (3,30).
- `sim/deck.ts`: `compilePlan` (throws on ragged rows, unknown tiles, overlapping rooms, components off the floor), `getPlan` (cached), lookups.
- Tests (`tests/deck.test.ts`): every floor tile in one room, stations face something solid, ladders meet, the hull is sealed, every station, component, and walkable tile reachable from the start; 3 decks and lifts work.
- Door shutting (SPEC 8.1) is not built: doors are always open until M3.

## 6. Drawing the deck and the screen
`M0 · uncommitted · playtest: pending · SPEC 18.1, 18.2`
- `render/layout.ts`: trims the grid to used rows/columns (13 x 36 for the Dray), picks side by side or stacked by which gives the bigger whole-pixel tile, `tileAtPoint` for clicks. About 16 px tiles at 1366 x 768.
- `render/deck.ts`: the still layer, redrawn when `deckKey` changes (size, bands, patches): hull plating, plates with seams, scuffs, oil (more in engine room, hold, workshop), mismatched panels, lamp light per room, bulkhead bevels and rivets, bridge windows, hazard stripes (doors, ladders, round the drive), painted room names, furniture per station kind, components with wear by band (scratches, rust, a crack) and one riveted patch per repair. Looks seeded from the ship's name (`render/noise.ts`).
- `render/scene.ts`: each frame: manned station glow, fault outline and warning triangle (blinking), hover tile, the captain's path, the captain (coat, head, cap), interpolated between steps in action pace.
- `ui/hud.ts` + `ui/style.css`: top bar (date, time, payday, pause/speeds/lapse, pace word, where bound and hours to run, title, in-development notice, Start over), left roster, right ship status (band word + shape, exact number with the engine console manned), supplies, alerts with their clock, the builder's plate (version), bottom log on paper. System fonts only.
- `scripts/tour.mjs` (`npm run tour`): headless Chromium through the first flight, screenshots to `renders/tour/`, fails on page errors. `window.deadhead` (platform) exposes the state and tile centres for it.
- **Gotcha:** an element with a CSS `display` ignores `hidden`; `style.css` forces `[hidden] { display: none !important }`.

## 7. Walking
`M0 · uncommitted · playtest: pending · SPEC 9.1, 18.3`
- `sim/path.ts`: Dijkstra over tiles, 8 directions, no corner cutting, ladders/lifts to the same tile on the next deck; costs in mm (1000 / 1414 / ladder 4500 = 3 s at walking pace); ties by tile index. `reachable` for tests.
- `sim/walk.ts`: 150 mm a ds (1.5 m/s, tuning). `sendTo` re-paths from the next tile when mid-move; `walk` returns the ds left after arriving, which goes to the task (so in lapse a walk is charged to the task).
- Click a floor tile to walk (`ui/targets.ts` `clickFor`). No collisions: two people can pass.
- Tests: `tests/walk.test.ts` (property tests over all tile pairs: legal steps, symmetric cost; 8 m in 54 steps; ladder 3 s), `tests/layout.test.ts`.

## 8. Tasks and stations
`M0 · uncommitted · playtest: pending · SPEC 9.2, 9.3, 18.3`
- `sim/state.ts` `Task`: `man` (a station, no end), `depart` (walk to the helm, cast off, become `man`), `repair` (a component's fault). `doing` is false while walking there. One per person; a new command replaces it.
- `sim/tasks.ts`: `tasksStep` (arrival, then work with the ds left after walking), `rateTenths` (6 + 2 x skill: 0.6x to 1.6x), `stationChoices`, `componentChoices`, `destinations`. Work done stays on the `Fault` (`done`/`need`) when the task is dropped.
- Effects in M0: the helm manned gives full speed (`flight.ts` `manned`); the engine console manned shows exact condition (`ui/targets.ts` `exactKnown`, hover and status panel). Other stations can be stood at; their menu says "Nothing to do here yet."
- `ui/targets.ts`: `targetAt`, `hoverText`, `clickFor` (a floor click walks; a station or component opens its menu: its tasks, then "Walk here"; the captain's own menu has "Step away"). `ui/input.ts` draws the menu (paper slip, Esc or "Never mind" closes) and the hover tip.
- Captain: Mechanics 2, Piloting 2 (`content/start.ts`).
- Tests: `tests/tasks.test.ts` (rate, manning, replacement, repair work kept, refusals, every tile's hover line and every menu with slots filled, exact condition only with the console manned).

## 9. The first flight
`M0 · uncommitted · playtest: pending · SPEC 8.4-8.6 (outline), 9.5, 4.3`
- `content/start.ts`: Haddon Quay to Pell's Rest and back, 6 h each at full speed (M0). The Second Wind's components start at set conditions (drive 62/85, worn). 2 used spares.
- `sim/flight.ts`: `startFlight` (needs the captain at the helm; autosave mark), `flightStep` (progress = ds x pilot factor (110 manned, 100 autopilot) x thrust %), `shipStep` (drive wear 0.2 pt/h while running; a fault ages and wears its part), `timeToRun`.
- The fault: first flight only, at 30-60% of the way rolled on the `faults` stream; a weeping coolant line: thrust 50%, +1 pt wear per 5 min, shutdown after 5 min unfixed (thrust 0, drifting). It raises an alert, drops to action pace, and pauses. Repair: 2 min of work at rate 1.0, one spare; clears the alert, adds a patch, autosave mark.
- Bands (SPEC 8.4) in `sim/ship.ts` `band`; condition held in units of 1/360000 point (`CONDITION_POINT`) so wear rates in tenths a point an hour are whole numbers per ds.
- Numbers (all M0, tuning): trip 6 h; drive wear 2 tenths/h; fault thrust 50%, extra wear 120 tenths/h, shutdown 5 min, repair 2 min. Measured (`tests/flight.test.ts`): helm manned about 6.05 h door to door with the fault fixed promptly; autopilot about 1.1x that.
- Not in M0: the Mechanics check on a repair (SPEC 11.2), jury-rigs, maintenance, ceilings falling, tells, docking/undocking time (2 h each, SPEC 4.3), fuel.
- **Gotcha:** action pace is real time at 1x, so any work an incident asks for costs real minutes; M0's repair is 2 game minutes for that reason (Q16).

## 10. Saves
`M0 · uncommitted · playtest: pending · SPEC 4.7, 17.5`
- `sim/save.ts`: `encodeSave` / `decodeSave`: `{ game: 'deadhead', schema, version, state, recorded }`. Before 1.0 another schema is refused (`save.older` / `save.newer`), as is a foreign or broken file; reasons are text keys.
- `platform/storage.ts`: one slot, `deadhead/run` in localStorage (`saveRun`, `loadRun`, `deleteRun`); the store is passed in so tests use a stand-in. A failed save returns a reason and the HUD shows it in red (`hud.notice`).
- Autosave: the sim bumps `GameState.saveMarks` at undocking, an incident's end (repair), docking, and payday (month rollover); the platform saves when it changes, and on `visibilitychange` to hidden and `pagehide`. The page resumes the saved run on load ("You pick up where you left off."); a refused save is reported and a new run starts. "Start over" asks, deletes the save, and starts a new seed.
- Tests: `tests/save.test.ts` (key and fields, a resumed run steps to the same hash as one never stopped, refusals in words, failed save reported, marks).
- Not in M0: permadeath deletion (no endings yet), IndexedDB, `deadhead/settings`, `deadhead/legacy`.

## 11. Golden replays
`M0 · uncommitted · playtest: n/a · SPEC 17.4`
- `tools/firstFlight.ts` `playFirstFlight(seed, { helm, repair })`: plays the first flight by commands, as a player would, and records them. Used by the flight and save tests, and to record the goldens.
- `tools/goldens.ts` `GOLDENS`, `runGolden`; `tests/golden.test.ts` checks each state hash, that it ends docked with the repair done, and that moving one command a tick changes the hash.
- Two goldens on seed `golden-1`: at the helm (2087 ticks, `3e8cb510`, 6.03 game hours door to door) and on the autopilot (1802 ticks, `2a143ed5`, 6.62 h, 1.10x). Drive 62 to 60 over the trip.
- **Gotcha:** a refused command is not recorded (the platform records only accepted ones), so a replay never needs to know why one was refused.
