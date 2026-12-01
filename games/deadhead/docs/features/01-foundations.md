# Features: Foundations: the workspace, the guards, state, time, the deck, walking, tasks, the first flight, saves, goldens

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3.

## 1. Workspace
`M0 · f6c711d · playtest: n/a · SPEC 17.1, 17.2`
- npm workspace `deadhead`; scripts `dev`, `build` (typecheck then Vite), `test`, `typecheck` (app and node configs). `base: './'`. Version stamp from `package.json` and the git commit via `define` (`__APP_VERSION__`, `__APP_COMMIT__`).
- Copied from Snowline: `tsconfig.json` (strict, erasable syntax only, `.ts` imports), `tsconfig.node.json` (tests, Vite config), devDependency versions.
- Layers: `src/sim`, `src/content`, `src/render`, `src/ui`, `src/platform`, `src/tools`; `src/main.ts` boots the platform.

## 2. Guards
`M0 · f6c711d · playtest: n/a · SPEC 3.4, 17.2, 17.3`
- `tests/determinism-guard.test.ts`: scans `sim/` and `content/` (comments and quoted strings blanked) for `Math.random`, transcendental `Math.*` (incl. `sqrt`), `**`, `Date`, `performance`, browser globals, `new Set/Map`, and classes; imports must be relative with `.ts`, sim from sim/content, content from content only. Also checks render/ui/tools import only what SPEC 17.2 allows.
- `tests/originality.test.ts`: SPEC 3.4's list, whole words and phrases, case-insensitive, over all of `src/`, `package.json`, `index.html`, and each line of the text table. A leading apostrophe (`'verse`) counts as part of the word.
- **Gotcha:** context-dependent terms (`the black`, `companion`, `the empire`) are banned outright, so ordinary prose can trip them. Reword rather than loosen the test.
- Generated names join the originality test at M1a (SPEC 5.6).

## 3. RNG and state
`M0 · f6c711d · playtest: n/a · SPEC 17.3`
- `sim/rng.ts`: sfc32 seeded by cyrb128 of `seed/name`; `STREAMS` lists every named stream (SPEC 17.3's thirteen); `makeStreams` builds all, held in `GameState.rng`. Integer helpers only: `nextInt`, `nextRange`, `chance(num, den)`, `pick`.
- `sim/state.ts`: `GameState`, `Command`, `Recorded`. `sim/newGame.ts`: `newGame(seed)`, `SCHEMA`, `CAPTAIN`. `sim/hash.ts`: `hashValue` (FNV-1a over key-sorted JSON).
- Tests: `tests/rng.test.ts`, `tests/state.test.ts` (plain JSON, round trip, same seed same state).

## 4. Time, the step, and commands
`M0 · f6c711d · playtest: pending · SPEC 4.3, 17.4`
- Time is integer deciseconds (ds) from midnight of day 1. Action step 1 ds, lapse step 600 ds (`content/tuning.ts` `STEP_DS`). Speeds: action 10/20/40 steps a second, lapse 15/30/60 (`STEPS_PER_SECOND`).
- `sim/step.ts`: `step(s)` runs walk, tasks, ship wear, flight in that order; `run(s, recorded, ticks)` applies commands recorded at tick t before step t+1; `replay(seed, recorded, ticks)`.
- `sim/commands.ts`: `applyCommand` checks and applies; refused commands change nothing. Lapse is refused in port and with an alert (`lapseRefused`). `sim/clock.ts`: calendar (30-day months, 12-month years, year 211 for now), `daysToPayday`.
- `platform/loop.ts`: `frameSteps` (pure) turns real ms into whole steps, max 8 a frame; a step that pauses or changes pace ends the frame's stepping. `platform/app.ts` queues UI commands, applies them at the frame's boundary (even paused) and records accepted ones against the tick.
- Pause and speed are in `GameState.clock` (set by commands, and by the sim on an incident); the platform reads them.
- Keys: Space pause, 1-3 speed, L lapse/action. Buttons for all of them.
- M1b: in port with no incident, event, or time being passed the calendar stands still (`clock.ts` `clockStill`): people walk, `time` doesn't move. `step` order now: plan, walk, tasks, then (if time moves) ship, flight, rations, the day (markets, the board), the month (payday, history), events, the end of a wait. A run that has ended (and not flown on) only ticks. Payday is never day 1: `daysToPayday` counts to month 2's 1st in the first month.

## 5. Deck plans and the Dray
`M0 · f6c711d; format and the Dray M1s · e80dd16 · playtest: pending · SPEC 8.1, 8.2, 8.9, 8.12`
- Format (`content/ships/format.ts`, M1s): decks of their own size, each placed at `x, y` in one frame shared by the ship (deck 0 the top), so a ladder at frame (x, y) meets (x, y); short rows padded. Tiles ` # . + O H L` plus `=` catwalk, `~` open (shows the deck below; never walked), `%` superstructure (EVA only, M3). Rooms are rectangles. **Fixtures** `{id, kind, deck, x, y, shape, use, component?, external?}`: shape rows `X` blocks, `o` part of it but standable, `.` not part; use spots relative to (x, y) with a facing, beside or inside (a berth in a bunk). 31 inside kinds, 13 outside (`INTERIOR_KINDS`, `EXTERNAL_KINDS`).
- `sim/deck.ts` `compilePlan` (never throws; malformed things go in `problems`): flat arrays over the frame, `walkable`, derived `roof` (nothing here, the next deck down's hull below), `shown`, `roomOf`, `fixtureOn`, `useOnly` (a use spot inside blocked squares), `bay` (2026-11-30, `dcbddf7`: a hold's cargo floor, not walked; `markBays` grows one-tile lanes from its doorways, ladders, hull cargo doors, stations, and the start, nearest first by `nearestLane`, a bucket-queue search over tile and heading, a step 4 and a turn 3; the rest of the hold's bare floor is bays). Dray 85 bays for 60 t, Whippet 17 for 20 (22 before her spares rack), Bullock 169 for 160. Lookups `fixture`, `fixtureAt`, `fixturesOf`, `workSpot` (a component's first inside use spot), `spots`, `fixtureCells`, `fixtureBox`.
- `sim/plan.ts` `checkPlan(plan, components)`: SPEC 8.12's checks plus start, every walkable tile reachable, superstructure joined (to hull, roof, or over the next deck's hull), inside fixtures on floor or catwalk, outside ones off the hull and touching it, unique ids. Problems are `{rule, deck, x, y, slots}`, worded in `content/text/ship.ts` (`check.<rule>`).
- `sim/plans.ts` `getPlan`: compiles and checks; a plan with problems throws. `CARRIED`: the components every class must have fixtures for (all but the hull). `PLANS`: the Dray, the Whippet, the Bullock.
- **The Whippet** (`content/ships/whippet.ts`, ships.md v1): one deck, 21 × 23, three berths, a 9 × 5 hold with a belly hatch, long swept wings with tanks and wing-root lift engines, radiators aft, the collar at a one-square airlock. **The Bullock** (`content/ships/bullock.ts`): three decks in a 27 × 29 frame, nine berths, the hold two decks high (19 × 12) under a ring gallery with crane controls both sides, twin derricks, six lift engines, stub fins, two reactors, a 4 × 4 drive with four bells, radiators over the middle deck's roof. Both pass every check; seen in the builder (`/builder.html?ship=whippet`); not played until M3. Their fixes to the sketches are listed in SPEC 20 (2026-11-30).
- `sim/path.ts`: a walk may end on a use spot inside a fixture but never pass through one (`canReach`).
- Stations are fixtures: `man` takes a fixture id and an optional `spot`; the engine console is the fixture `engine` (kind `board`). Hover and click work on fixtures (`ui/targets.ts`: `fixture`, `roof`, `super` targets; an open tile is a click on the deck below). Repair is offered only when there is a fault; outside fixtures say so.
- M0's Dray was migrated to fixtures first with the goldens unchanged (`9e648655` / `2d67f086`), then redrawn.
- **The Dray** (`content/ships/dray.ts`, v5 of [ships.md](ships.md), M1s): 25 × 27 frame. Upper deck (x 2-22, y 1-25): bridge (helm, console, breakers), captain's cabin (bed, desk, locker), quarters (two bunks of two), medbay, head, a little cabin, the mess (counter, stove, cold store, table for six) open onto the gallery (catwalks, open tiles over the hold, crane controls); outside: beacon on a strut, comms and sensor masts, thrusters on wing stubs, the derrick folded along the port flank, three radiators on the roof over the engine section. Lower deck (x 0-24, y 0-26): sensor bay (racks, nose gear), workshop, suits, airlock, the hold (13 × 10, two cargo doors, gear wells, tie-downs, door controls), plant room (scrubbers, water tanks, air plant), engine room (reactor, engine board, the 3 × 3 drive through the aft bulkhead); outside: heat shield, nose and aft thrusters, saddle tanks, the docking collar, four lift engines in corner sponsons, swept stub wings with elevons and wingtip thrusters, twin drive bells. 69 fixtures; ladders at (11, 8) and (18, 16); start in the cabin at (8, 7). Generated from the sketch by a script, written by the builder's `planSource`; five fixes to the sketch are in SPEC 20 (2026-11-30).
- Tests (`tests/deck.test.ts`): every ship passes every check; the frame, padding, roof, never walking roof/open/superstructure, use spots inside; each check catches its case.

## 6. Drawing the deck and the screen
`M0 · f6c711d; M1s · e80dd16 · playtest: pending · SPEC 18.1, 18.2`
- `render/layout.ts` and `render/camera.ts`: see §17. About 20 px tiles fitted at 1366 × 768.
- `render/deck.ts`: the still layer, redrawn when `deckKey` changes (size, camera, bands, patches), from a `ShipLook` (name and wear; `shipLook(s)` in play, no wear in the builder). Order: the roof of the deck below (dim plating, staggered seams, rivets, scorch by the hull's band, a shadow under the deck above), superstructure (girders joined to neighbours, trussed), outside fixtures, hull plating, floors (by room, seams, scuffs, oil), catwalks (grating, a rail on each edge facing an open tile), open tiles (the deck below's floor in deep shadow, long shadows from the edges), lamp light per room, hazard stripes on the floor round the drive, bulkheads/hatches/doors/ladders, room names (painted on the longest clear run of floor in the room, capped at 24 px), inside fixtures. Looks seeded from the ship's name (`render/noise.ts`).
- `render/cargo.ts` (2026-11-30, `dcbddf7`; SPEC 8.2): `baySlots(plan)` (the bays in filling order: rows farthest from the hull's cargo doors, or the doorways, first; cached per plan), `stowage(plan, cargo, hold)` (tile index to four quarters, each good its share of the bays by tons over the hold, at least a quarter, goods merged in the order they came aboard), `drawBay` (a painted edge where a bay meets a lane, a lashing ring), `drawStowed` (17 packings in `PACKING`: crates, cases, sacks, cartons, drums, barrels, ore bins, ingots, ice, bales, pens; strapped when a tile is full). `ShipLook` carries `cargo` (the open hold: not a compartment's) and `hold`; `deckKey` includes the cargo; an open tile draws the cargo below it under the shadow. Tests: `tests/cargo.test.ts`, and `tests/deck.test.ts`'s bays.
- `render/supplies.ts` (2026-11-30, uncommitted; SPEC 8.7): the supplies drawn where they are kept. `ShipLook.supplies` (`deck.ts` `supplies(s)`): fuel and rations as fractions in steps (`FUEL_STEPS` 20, `RATION_STEPS` 32, rounded up so a little still shows), the reserve mark (a day's cruise over the tank), spares as a list of grades best first, and `RACKS` for the class; `deckKey` includes them. `fittings(plan)` (cached): counters, cold stores, and shelves in a galley or mess hold rations, racks in a stores room too, other racks and shelves spares; rations in emptying order (counter and shelf last, then cold store, stores racks first). `stocking(plan, supplies)`: fixture index to a `Stock`, a tank's `{fill, mark, from}` or a fitting's item slots. `fixtures.ts`: `sightGlass` on `fuelTank`, `contents` in rows along a fitting's back, `ITEM` (tin, jar, sack, packet, greens, carton, and the three grades), the new `shelf` kind (Whippet's pantry). The builder draws ships stocked. Tests: `tests/supplies.test.ts`.
- `render/fixtures.ts` `drawFixture`: one drawing per kind (44), in its own squares; inside ones turn to face their first use spot (`frontOf`), outside ones away from the hull (`outwardOf`). Consoles with chairs on their `o` squares, beds and bunks with blankets and pillows, a table with plates and stools at its spots, suits with helmets, racks of crates, the reactor as a squat bolted vessel (no glow, per ships.md), the drive with ribs and a drum, swept wings with a leading-edge stripe, lift-engine fans, fuel tanks with straps, radiator fins with heat stain, masts, the derrick's lattice, the collar's bolted ring, flared bells. Wear by band (scratches, rust, a crack) and a riveted patch per repair.
- `render/scene.ts`: manned station glow at its use spot, the fault outline round the component's first inside fixture, the hover tile, the path, the captain, edge markers (§17).
- `ui/hud.ts` + `ui/style.css`: as M0; the ship panel lists the 17 components in their four groups (small heads, 12 px rows) so it fits at 768 px high.
- `scripts/tour.mjs` (`npm run tour`): through the form, the clerk, a zoom on the gallery and the engine room, the panels, the first flight with the fault seen from a zoomed view (edge marker, then centred by clicking the alert), and the builder on each ship. `window.deadhead` (dev server only) exposes the state, the camera, tile centres, and `fireEvent`, the tour's shortcut to an event. Since §38 the tour is in sections, and `window.deadhead` lives in `platform/dev.ts`.
- **Gotcha:** an element with a CSS `display` ignores `hidden`; `style.css` forces `[hidden] { display: none !important }`.

## 7. Walking
`M0 · f6c711d · playtest: pending · SPEC 9.1, 18.3`
- `sim/path.ts`: Dijkstra over tiles, 8 directions, no corner cutting, ladders/lifts to the same tile on the next deck; costs in mm (1000 / 1414 / ladder 4500 = 3 s at walking pace); ties by tile index. `reachable` for tests.
- `sim/walk.ts`: 150 mm a ds (1.5 m/s, tuning). `sendTo` re-paths from the next tile when mid-move; `walk` returns the ds left after arriving, which goes to the task (so in lapse a walk is charged to the task).
- Click a floor tile to walk (`ui/targets.ts` `clickFor`). No collisions: two people can pass.
- Tests: `tests/walk.test.ts` (property tests over all tile pairs: legal steps, symmetric cost; 8 m in 54 steps; ladder 3 s), `tests/layout.test.ts`.

## 8. Tasks and stations
`M0 · f6c711d · playtest: pending · SPEC 9.2, 9.3, 18.3`
- `sim/state.ts` `Task`: `man` (a station: a fixture and an optional use `spot`, no end), `depart` (walk to the helm, cast off, become `man`), `repair` (a component's fault, worked at `workSpot`: its first inside fixture's first use spot). `doing` is false while walking there. One per person; a new command replaces it.
- `sim/tasks.ts`: `tasksStep` (arrival, then work with the ds left after walking), `rateTenths` (6 + 2 x skill: 0.6x to 1.6x), `stationSpot`, `stationChoices` (station kinds only, `STATION_KINDS`), `componentChoices`, `destinations`. Work done stays on the `Fault` (`done`/`need`) when the task is dropped.
- Effects in M0: the helm manned gives full speed (`flight.ts` `manned`); the engine console manned shows exact condition (`ui/targets.ts` `exactKnown`, hover and status panel). Other stations can be stood at; their menu says "Nothing to do here yet."
- `ui/targets.ts`: `targetAt`, `hoverText`, `clickFor` (a floor click walks; a station or component opens its menu: its tasks, then "Walk here"; the captain's own menu has "Step away"). `ui/input.ts` draws the menu (paper slip, Esc or "Never mind" closes) and the hover tip.
- Captain: Mechanics 2, Piloting 2 (`content/start.ts`).
- M2: anyone can do any task (`who` on the commands); a crew member's is an **order** (`Task.ordered`) and holds over the watch bill (§31). Repairs roll Mechanics when the work is done (`repairChance`, `repairDifficulty`; §32); two people on one repair both work it. Rates use `skillOf` (fatigue counts).
- Tests: `tests/tasks.test.ts` (rate, manning, replacement, repair work kept, refusals, every tile's hover line and every menu with slots filled, exact condition only with the console manned).

## 9. The first flight
`M0 · f6c711d · playtest: pending · SPEC 8.4-8.6 (outline), 9.5, 4.3`
- `content/start.ts`: Haddon Quay to Pell's Rest and back, 6 h each at full speed (M0). The Second Wind's components start at set conditions (drive 62/85, worn). 2 used spares.
- `sim/flight.ts`: `startFlight` (needs the captain at the helm; autosave mark), `flightStep` (progress = ds x pilot factor (110 manned, 100 autopilot) x thrust %), `shipStep` (drive wear 0.2 pt/h while running; a fault ages and wears its part), `timeToRun`.
- The fault: first flight only, at 30-60% of the way rolled on the `faults` stream; a weeping coolant line: thrust 50%, +1 pt wear per 5 min, shutdown after 5 min unfixed (thrust 0, drifting). It raises an alert, drops to action pace, and pauses. Repair: 2 min of work at rate 1.0, one spare; clears the alert, adds a patch, autosave mark.
- Bands (SPEC 8.4) in `sim/ship.ts` `band`; condition held in units of 1/360000 point (`CONDITION_POINT`) so wear rates in tenths a point an hour are whole numbers per ds.
- Numbers (all M0, tuning): trip 6 h; drive wear 2 tenths/h; fault thrust 50%, extra wear 120 tenths/h, shutdown 5 min, repair 2 min. Measured (`tests/flight.test.ts`): helm manned about 6.05 h door to door with the fault fixed promptly; autopilot about 1.1x that.
- Not in M0: the Mechanics check on a repair (SPEC 11.2), jury-rigs, maintenance, ceilings falling, tells, docking/undocking time (2 h each, SPEC 4.3), fuel.
- **Gotcha:** action pace is real time at 1x, so any work an incident asks for costs real minutes.
- M3: the fault names the drive fixture (`raiseFault`); left alone it shuts the drive down (adrift, the slip), then burns; random faults and tells don't roll on the first trip.
- M1b: the repair is 60 s (Q16, SPEC 4.3); drive wear is 0.1 point a day under way at cruise, by the hour, scaled by the burn (`DRIVE_WEAR_PER_HOUR` 1,500 units; M0's 0.2 point an hour would kill a drive on a lane crossing). The first trip has no events. Casting off and docking are 2 h stages of the flight (§21).

## 10. Saves
`M0 · f6c711d · playtest: pending · SPEC 4.7, 17.5`
- `sim/save.ts`: `encodeSave` / `decodeSave`: `{ game: 'deadhead', schema, version, state, recorded }`. Before 1.0 another schema is refused (`save.older` / `save.newer`), as is a foreign or broken file; reasons are text keys.
- `platform/storage.ts`: one slot, `deadhead/run` in localStorage (`saveRun`, `loadRun`, `deleteRun`); the store is passed in so tests use a stand-in. A failed save returns a reason and the HUD shows it in red (`hud.notice`).
- Autosave: the sim bumps `GameState.saveMarks` at undocking, an incident's end (repair), docking, and payday (month rollover); the platform saves when it changes, and on `visibilitychange` to hidden and `pagehide`. The page resumes the saved run on load ("You pick up where you left off."); a refused save is reported and a new run starts. "Start over" asks, deletes the save, and starts a new seed.
- Tests: `tests/save.test.ts` (key and fields, a resumed run steps to the same hash as one never stopped, refusals in words, failed save reported, marks).
- M1b: schema 4 (money, supplies, cargo, markets, jobs, debt, post, plan, events, tally). A repossessed run deletes its save and saves no more.
- M1b follow-up: schema 5 (`sheets`, `law`, `tally.spent.fines`). A sentenced run deletes its save too.
- M2: schema 6 (`Person` xp, fatigue, dozing, crew file; `bonds`, `hall`, `hallAt`, `former`, `employer`, `said`, `talking`, `stove`, `captain`; `Plan.rows`; tally wages, shares, hired, fired, quit).
- M3: schema 8 (upkeep, hazards, adrift, yard; §39). Sound on or off in `deadhead/sound`.
- Not in M0: permadeath deletion (no endings yet), IndexedDB, `deadhead/settings`, `deadhead/legacy`.

## 11. Golden replays
`M0 · f6c711d · playtest: n/a · SPEC 17.4`
- `tools/firstFlight.ts` `playFirstFlight(seed, { helm, repair, ashore })`: plays the first flight (the first job since §37: plot, cast off, the fault, dock, ashore to sign it over) by commands, as a player would, and records them. Used by the flight and save tests, and to record the goldens.
- `tools/goldens.ts` `GOLDENS`, `runGolden`; `tests/golden.test.ts` checks each state hash, that it ends docked with the repair done, and that moving one command a tick changes the hash.
- Two goldens on seed `golden-1` (current numbers in §14). The hold's lanes (2026-11-30, `dcbddf7`) re-recorded them: walks through the hold keep to the lanes, so the repair comes later: `55ccc865` (helm, 3,607 ticks) / `2855f07b` (autopilot, 3,747), were `221e476d` (3,519) / `996d542a` (3,684), same commands at new ticks. M3: `b670ab8b` (helm, 3,519 ticks) / `6db90d10` (autopilot, 3,684), were `a30f1d53` (3,458) / `aadb7e00` (3,459).
- **Gotcha:** a refused command is not recorded (the platform records only accepted ones), so a replay never needs to know why one was refused.
