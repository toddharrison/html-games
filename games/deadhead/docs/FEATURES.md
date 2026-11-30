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
12. [The sector's history](#12-the-sectors-history)
13. [The sector's tools and checks](#13-the-sectors-tools-and-checks)
14. [The run starts in the sector](#14-the-run-starts-in-the-sector)
15. [The application and the clerk](#15-the-application-and-the-clerk)
16. [The chart, the gazetteer, the logbook](#16-the-chart-the-gazetteer-the-logbook)
17. [The camera](#17-the-camera)
18. [The ship builder](#18-the-ship-builder)
19. [Money, supplies, the hold](#19-money-supplies-the-hold)
20. [Markets](#20-markets)
21. [Courses and burns](#21-courses-and-burns)
22. [The planner and the lapse](#22-the-planner-and-the-lapse)
23. [In port](#23-in-port)
24. [Jobs](#24-jobs)
25. [The mortgage](#25-the-mortgage)
26. [History in play](#26-history-in-play)
27. [Events](#27-events)
28. [The bot](#28-the-bot)
29. [The law and the back room](#29-the-law-and-the-back-room)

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
- `sim/deck.ts` `compilePlan` (never throws; malformed things go in `problems`): flat arrays over the frame, `walkable`, derived `roof` (nothing here, the next deck down's hull below), `shown`, `roomOf`, `fixtureOn`, `useOnly` (a use spot inside blocked squares). Lookups `fixture`, `fixtureAt`, `fixturesOf`, `workSpot` (a component's first inside use spot), `spots`, `fixtureCells`, `fixtureBox`.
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
- `render/fixtures.ts` `drawFixture`: one drawing per kind (44), in its own squares; inside ones turn to face their first use spot (`frontOf`), outside ones away from the hull (`outwardOf`). Consoles with chairs on their `o` squares, beds and bunks with blankets and pillows, a table with plates and stools at its spots, suits with helmets, racks of crates, the reactor as a squat bolted vessel (no glow, per ships.md), the drive with ribs and a drum, swept wings with a leading-edge stripe, lift-engine fans, fuel tanks with straps, radiator fins with heat stain, masts, the derrick's lattice, the collar's bolted ring, flared bells. Wear by band (scratches, rust, a crack) and a riveted patch per repair.
- `render/scene.ts`: manned station glow at its use spot, the fault outline round the component's first inside fixture, the hover tile, the path, the captain, edge markers (§17).
- `ui/hud.ts` + `ui/style.css`: as M0; the ship panel lists the 17 components in their four groups (small heads, 12 px rows) so it fits at 768 px high.
- `scripts/tour.mjs` (`npm run tour`): through the form, the clerk, a zoom on the gallery and the engine room, the panels, the first flight with the fault seen from a zoomed view (edge marker, then centred by clicking the alert), and the builder on each ship. `window.deadhead` (dev server only) exposes the state, the camera, tile centres, and `fireEvent`, the tour's shortcut to an event.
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
- M1b: the repair is 60 s (Q16, SPEC 4.3); drive wear is 0.1 point a day under way at cruise, by the hour, scaled by the burn (`DRIVE_WEAR_PER_HOUR` 1,500 units; M0's 0.2 point an hour would kill a drive on a lane crossing). The first trip has no events. Casting off and docking are 2 h stages of the flight (§21).

## 10. Saves
`M0 · f6c711d · playtest: pending · SPEC 4.7, 17.5`
- `sim/save.ts`: `encodeSave` / `decodeSave`: `{ game: 'deadhead', schema, version, state, recorded }`. Before 1.0 another schema is refused (`save.older` / `save.newer`), as is a foreign or broken file; reasons are text keys.
- `platform/storage.ts`: one slot, `deadhead/run` in localStorage (`saveRun`, `loadRun`, `deleteRun`); the store is passed in so tests use a stand-in. A failed save returns a reason and the HUD shows it in red (`hud.notice`).
- Autosave: the sim bumps `GameState.saveMarks` at undocking, an incident's end (repair), docking, and payday (month rollover); the platform saves when it changes, and on `visibilitychange` to hidden and `pagehide`. The page resumes the saved run on load ("You pick up where you left off."); a refused save is reported and a new run starts. "Start over" asks, deletes the save, and starts a new seed.
- Tests: `tests/save.test.ts` (key and fields, a resumed run steps to the same hash as one never stopped, refusals in words, failed save reported, marks).
- M1b: schema 4 (money, supplies, cargo, markets, jobs, debt, post, plan, events, tally). A repossessed run deletes its save and saves no more.
- M1b follow-up: schema 5 (`sheets`, `law`, `tally.spent.fines`). A sentenced run deletes its save too.
- Not in M0: permadeath deletion (no endings yet), IndexedDB, `deadhead/settings`, `deadhead/legacy`.

## 11. Golden replays
`M0 · f6c711d · playtest: n/a · SPEC 17.4`
- `tools/firstFlight.ts` `playFirstFlight(seed, { helm, repair })`: plays the first flight by commands, as a player would, and records them. Used by the flight and save tests, and to record the goldens.
- `tools/goldens.ts` `GOLDENS`, `runGolden`; `tests/golden.test.ts` checks each state hash, that it ends docked with the repair done, and that moving one command a tick changes the hash.
- Two goldens on seed `golden-1` (current numbers in §14).
- **Gotcha:** a refused command is not recorded (the platform records only accepted ones), so a replay never needs to know why one was refused.

## 12. The sector's history
`M1a · aae101b · playtest: pending (read chronicles) · SPEC 5.1-5.7, 5.2, 5.9, 8.11`
- `sim/sector/`: `generate.ts` (`beginGeneration` / `stepGeneration(g, years)` / `generateSector`; validation failures remake from `seed/1`, `seed/2`...), `geography.ts` (systems, MST lanes capped at 3 a system plus short extras that cross nothing, bodies with resources and air, beacons), `names.ts` (2-3 cultures from `content/names.ts` families, daughter cultures by vowel shift, deny list `content/deny.ts`), `history.ts` (the landing, the year in SPEC 5.2.3's order), `places.ts`, `people.ts`, `polities.ts`, `orgs.ts`, `conflict.ts` (wars, risings, leagues, plague, blight), `ships.ts`, `present.ts` (governments, ports, start, validation), `tell.ts` (lines, `why`, `life`, `describe`), `types.ts` (plain JSON; an entity's ID is its index), `world.ts` (`record`, refs, lookups).
- `record()` refuses an entry with no earlier cause (the landing alone has none). Slots carry refs (`#p12` person, `#l` place, `#g` polity, `#o` org, `#s` ship, `#y` system, `#b` body, `#c` culture, `#w` war) and `@text.keys`; names are told as they were in the entry's year. `who` lists people who act (checked against birth and death).
- What drives what: crowding (room grows 120 a year from 1,500 up to the ground's capacity) sends colonies; surveys find ore, ice, gas; works open where there's a cause (a mine nearby for a foundry...); food by system with imports over charted lanes cut by blockades and embargoes; tax from income; debt from war and relief borrowed from lenders raises taxes, which sours moods, which brings risings, which bring arms laws; claims on places a polity's own people founded; incidents, then war; battles with admirals and named cutters; peace with indemnities; coups by ambitious admirals after defeats; congregations outlawed lead an exodus; companies that settle a new system govern it by charter; free ports raided band into leagues. Ships are bought on credit: interest 8%, three years' missed interest and the lender takes her; a dead owner's estate goes to the lender if she's on credit.
- The present: governments' strictness, corruption, reach, laws, and relations each cite entries; ports (size by people, authority, yard, lender, **approach** `entry`/`powered`/`dock` from the body's air or a station, a description from its own story); the start is a lender's port of size 3+ with another port in its system and a Dray the lender holds, her parts' condition from age (per part, `PART_AGEING`), owners who never refitted her, damage, refits, and salvage.
- The setup biases: size (systems), settled (colony chance), years, temper (war chance), start state (the last 15 years lean to war or peace, and history runs on up to 40 years until the sector stands as asked and a start exists).
- Tuning (all M1a, `content/sector.ts`): see the file; the sweep's spread is in §13.
- **Gotcha:** modules import each other in a cycle (people ⇄ polities ⇄ orgs ⇄ places ⇄ ships); that's fine for functions, but never run code at module load that calls into another module.

## 13. The sector's tools and checks
`M1a · aae101b · playtest: n/a · SPEC 5.2.9, 17.6`
- `npm run sector -w deadhead -- <seed>` (`scripts/sector.ts`, `tools/sectorReport.ts`): summary, map, governments and laws, ports with descriptions, open hostility, the start, the chronicle (`#id fame year/month text <- causes`). `--why <name>`, `--life <name>`, `--brief`, `--fame N`, and the form's `--years --size --settled --temper --start`.
- `tests/sector.test.ts`: maths, geography by size, `record` refusals, determinism, a property test over 25 short (40-year) histories of random seeds, sizes, and tempers, names against the deny list, one full 200-year sector against SPEC 5.7 (20 s timeout; it takes about 40 ms). `tests/sectorChecks.ts` `checkSector`: causes resolve and point back, every chain reaches the landing, nobody acts outside their life, lines fill, the present cites causes, offices are held, ships are in one place.
- `npm run sweep -w deadhead` (`tests/sector.sweep.ts`; `SWEEP_COUNT`, `SWEEP_FORM=all`): 1,000 default sectors, all pass, in 28 s on an idle laptop (about 22 ms a sector; 118 s with the machine busy). Spread (median, 10-90%): ports 34 (26-45), polities ever 6 (3-10), governments 3 (2-5), people ever 325 (246-418), alive 76 (54-105), ships ever 52 (37-68), entries 1,520 (1,113-1,977), wars 3 (0-9). Remade most for too few unaligned ports (182) or governments (181), then no start (60). Polities ever and entries run below SPEC 5.2.7's 8-15 and 1,500-4,000: not retuned (Q18).
- An entry is never dated earlier in its year than a cause from the same year (`record`).
- Every form (`SWEEP_FORM=all`, 243 sectors, 10 s): all pass; attempts median 1, 90% 5, max 13; 100-year small sectors are the hard ones (from attempt 7 the lender's port may be any size, `START_ANY_SIZE_AFTER`).

## 14. The run starts in the sector
`M1a · aae101b · playtest: pending · SPEC 4.5, 8.11, 17.4, 17.5`
- `GameState` carries `setup` (`sim/setup.ts`: the applicant and the sector form), `sector` (the run's own copy), and `year` (day 1 is the 1st of month 1 of it); `calendar(time, year0)`. Places are sector IDs (`ship.docked`, `flight.from/to`, `depart.to`); `ship.note` and `Person.note` point into the sector. Save schema 2.
- `newGame(setup | seed, sector?)`: a seed means the preset form; the sector is made (and kept per seed and form for the session in `sectorFor`). `sim/sector/arrival.ts` `arrive`: the captain becomes a person of the sector (named in the start port's tongue if the form's name is blank), signs for the Dray (entry `signed`), renames her if asked (entry `renamed`), and owes the lender `SHIP_PRICE` (100,000, SPEC 7.3). Her components start at the sector's `start.parts`.
- Skills by background (`content/start.ts` `BACKGROUNDS`, SPEC 11.4; preset Mechanic: Mechanics 3, Piloting 1, Cooking 1).
- The helm offers every other port in her system, nearest first, at `sector.distances` hours (`sim/flight.ts` `route`, `sim/tasks.ts` `destinations`). The first flight's fault is unchanged.
- Log slots and menu lines carry `#l12` refs; `say(key, slots, names)` names them (`ui/words.ts` `sayIn`). The builder's plate names her yard and year.
- Goldens on seed `golden-1`, preset form: at the helm 1,903 ticks `769a6037` (M1b: `4d167150`; M1s: 2,162 `f686d65d`), on the autopilot 1,790 ticks `b6487b9b` (M1b: `8546bdf4`; M1s: 2,050 `4fbe23e3`); 17.02 h and 18.32 h door to door to place 4 (2 h casting off and 2 h docking each), drive 73 at the end. M1b moved them: the 60 s repair, docking stages, drive wear by the day, markets and the board in `GameState` (schema 4). Both fly a deadhead (the tool takes no job). The M1b follow-up moved them again: sheets and the law in `GameState` (schema 5), the customs roll on arrival, the doubled job rates on the board.
- Her components (M1s): all 17 start from her past (`present.ts` `findStart`, `PART_AGEING` in `content/sector.ts`; the new nine: power 4, cooling 4, fuel 5, thrusters 5, lift engines 5, airframe 4, heat shield 6, landing gear 5, docking collar 4, tuning); marks in the history touch only the old eight.
- **Gotcha:** the save is about 0.5 MB (the sector); fine for localStorage, but a 300-year large sector may be several times that (SPEC 17.5 says to move to IndexedDB if it outgrows it).

## 15. The application and the clerk
`M1a · aae101b · playtest: pending · SPEC 4.5, 5.2.8, 18.6`
- `ui/setup.ts` `openSetupForm`: "Application for a Ship Mortgage" on paper. *Sign here* (top) takes the preset with the shown reference; Part A (name, previous occupation, the name she'll carry, class: Dray only), Part B (sector reference with *Another*, the form code `S` + five digits, size, settled, history length, temper, state at the start); a stamp says *Usual terms* or *Custom terms* (`isPreset`). The last form is kept in `deadhead/settings` (`platform/storage.ts` `loadLastSetup`/`saveLastSetup`); a new form gets a new reference.
- `ui/generating.ts` `openGeneration`: "The clerk looks up the sector": the chart fills as lanes are charted and places founded, the year counts, headlines go by (fame 3, and charting, losses, battles), *Skip to the present*; ends with the ship waiting at the port and *Go aboard*. Paced to about 9 s whatever the length (`WATCH_SECONDS`); a remade sector says so.
- `platform/app.ts`: the form, then the clerk, then the run; *Start over* goes back to the form. A refused save is reported on the form's run.

## 16. The chart, the gazetteer, the logbook
`M1a · aae101b · playtest: pending · SPEC 4.2, 5.1, 5.8, 8.11, 18.6`
- `render/map.ts`: `drawSector` (charted lanes with days, systems ringed in their main holder's colour, a dot per port, "you are here") and `drawSystem` (star, orbits, bodies by kind, a blue ring for air, beacons named for where their lanes go, ports with their approach marks: a triangle for entry, a square for a powered landing, a ring for a dock). `ui/mapPanel.ts`: M or the *Map* button; hover says what's there; click a system to look closer, a port to open it in the gazetteer; a key of governments and approaches.
- `ui/almanac.ts` (A or *Gazetteer*): tabs Ports, Governments, People, Ships, Concerns; each page has what it is and the well-known entries (fame 2+), names are links, *why?* opens the causes (fame 1+; the rest marked "Nothing much is said of it"). A government's page has its kind, capital, leader, holdings, published laws each with the entry behind it, and its neighbours. Ports show the description (`describe`) with the approach.
- `ui/logbook.ts`: *Read the logbook* at the captain's desk (or the *Logbook* button) walks there and opens it: the bill of sale, how she came to the lender, names, owners, a survey of her parts by band, and her entries (fame 1+).
- `npm run tour` now goes through the form, the clerk, the chart and a system, the gazetteer, and the logbook before the first flight (`TOUR_SEED`, default `tour-1`).

## 17. The camera
`M1s · e80dd16 · playtest: pending · SPEC 2.2, 18.2, 18.3`
- `render/layout.ts`: `arrange` places the decks in tile units (side by side sharing rows, or stacked when that gives 5% bigger tiles), each trimmed to its own bounds (`deckBounds`); `fitScale`, `layoutAt`, `layoutDecks` (the fit); `tileAtPoint` checks the deck's own bounds.
- `render/camera.ts`: `Camera {fit, z, cx, cy}` (z the wanted tile size, a float so small wheel steps add up; drawn at whole pixels), `FIT`, `clampCamera` (zoomed out to the fit it becomes the fit; centred on an axis the ship fits, else held to its edges with a 2-tile margin), `zoomAt` (keeps the point under the cursor), `panBy`, `centreOn` (zooms to 32 from the fit), `edgeMarker`. `MAX_SCALE` 48.
- `ui/camera.ts` `bindCamera`: wheel at the cursor (ctrl-wheel is a trackpad pinch), two-finger pinch, + - at the centre; middle or right drag, left drag from empty space (no target under it), arrows; Home and double-click on empty space fit. A left drag swallows its click.
- Alerts: `render/scene.ts` `alertMarkers` (a disc with a warning triangle and an arrow, at the edge, for an alert off screen); clicking one, or the alert in the right panel, centres it (`hud` `focus`).
- `platform/app.ts` keeps the camera; `deadhead/view` holds `{run, camera}` for the current run (`platform/storage.ts` `loadView`/`saveView`), saved at most every 0.5 s and on `pagehide`. A switch between side and stacked on resize resets to the fit.
- Tests: `tests/layout.test.ts` (fit, zoom limits, cursor kept, pan held, centring, edge markers, tiles found through the camera).

## 18. The ship builder
`M1s · e80dd16 · playtest: pending · SPEC 8.12, 17.6`
- `npm run dev -w deadhead`, then `/builder.html` (`?ship=<id>` picks a ship). Dev server only: `builder.html` is not a build input. Entry `platform/builder.ts`; screen `ui/builder/builder.ts` (+ `overlay.ts`, `builder.css`); words `content/text/builder.ts`.
- Tools: **Tiles** (click or drag to paint; painting past a deck grows it, left or above the frame shifts everything), **Rooms** (drag a rectangle of the chosen kind; click one to rename, rekind, delete), **Fixtures** (Place puts down the chosen kind with its usual component, `o` for standable kinds; choose one to set id, kind, component, outside; modes Shape (cycle `.`→`X`→`o`), Use spots (add, turn n→e→s→w, remove), Move; arrows nudge; Delete), **Start**, **Decks** (id, x/y in the frame, w×h, trim, remove, add on top or below). Undo/redo (buttons, Ctrl/Cmd+Z, Shift+Z or Y), Ctrl/Cmd+S saves. The camera as in play (wheel, right/middle drag, Home); the left button is the tool's.
- Live checks: `checkPlan(plan, NEEDS_FIXTURES)` listed on the right (click to centre) and crossed in red on the plan. The derived roof is drawn, as in play (`render/deck.ts`, `ShipLook` with no wear).
- `sim/builder.ts`: `History` (`apply`/`undo`/`redo`, snapshots, 200 deep, a no-op edit is no step), edits (`setTile`, `trimDeck`, `resizeDeck`, `moveDeck`, `addDeck`, `removeDeck`, `addRoom`/`updateRoom`/`removeRoom`, `addFixture`/`updateFixture`/`removeFixture`/`moveFixture`, `cycleCell`, `cycleUse`, `setStart`, `shiftFrame`), `planSource` (the ship file: a glyph drawing as a comment, `FIXTURE_GLYPH`, then the data with frame-y row numbers), `constName`, `blankPlan`.
- Endpoint (`vite.config.ts` `shipEndpoint`, `apply: 'serve'`): `GET /__ships`, `GET /__ships/<id>` (the data via `ssrLoadModule`), `POST /__ships/<id>` (writes the file, keeping its leading comment). The builder's page imports no ship file, so a save doesn't reload it.
- A new ship is saved as its file but isn't played until it is added to `PLANS` in `sim/plans.ts`.
- Tests: `tests/builder.test.ts` (every ship's file reads back the same; edits; undo/redo).

## 19. Money, supplies, the hold
`M1b · 413a414 · playtest: pending · SPEC 4.5, 6.1, 8.7, 8.9`
- `GameState.money` (3,000), `ship.fuel` (`FUEL_UNIT` = DAY x 100 per unit, so a step's burn is whole; half of 160), `ship.rations` (`RATION_UNIT` = DAY per person-day; 30), `ship.cargo` lots `{good, tons, job, cost}` (job -1 is the captain's own). Class numbers in `content/ships/classes.ts` (SPEC 8.9 as written; stores 240 is M1b's).
- `sim/money.ts` `earn`/`spend`: every mark has a receipt (the shoebox, 300 kept) and a line in `tally`. Rations go whenever the clock moves, a person-day a day each (captain and fares). Running out of either only logs (M2/M3).
- HUD supplies: cash, fuel, rations, hold, spares, owed, missed, lien.

## 20. Markets
`M1b · 413a414 · playtest: pending · SPEC 6.2-6.5`
- `sim/market.ts`: a `Market` per port (place order) with `stock` and `target` per good in hundredths of a ton (`STOCK_PER_TON`). `rates` from industries (`MAKE_PER_SIZE` per good, `USE_PER_SIZE` 1 t per input) and people (`PEOPLE_USE` per 1,000, `HARD_GROUND_USE`). A port trades what it makes or uses; hubs trade all. Target 30 days, at least 8 t.
- `outputScale`: each sector's works make 115% of what it uses per good (bounded 25-1500%), so a seed with one ice works still feeds its hard ground. Stored as `GameState.output`.
- `marketDay` (each new day, ports in ID order): works take inputs and make outputs by the share they got, never under 35% (`STALLED_SHARE`), cut back at 4x target; people use 40-100% of their want by stock (`SHORT_USE`); traffic moves 15%/day of the evening-out gap between every pair of ports in a system, 8% over each lane from the best-stocked port at one end to the worst at the other; an embargo, war, or blockade (`cut`) cuts it to 15%; fuel moves 3x and is never cut (ships bunker). `openMarkets` starts near target and runs 120 days.
- Prices: `priceFactor` (SPEC 6.3's curve, integer), `buyPrice` +8% (+12% duty on licensed), `sellPrice` -8% (-12%), banned not traded (contraband is M4). `costToBuy`/`worthSelling` go ton by ton. `remember` keeps `known` prices per port as of the last visit (shown smudged by age).
- `sim/trade.ts` `buyGoods`/`sellGoods` (own cargo; average cost kept).
- Measured (`tests/market.test.ts`, one seed): after 180 days under 25% of (port, good) pairs are under 5% of target. Over 8 seeds, ports with under 10 t of fuel after 180 days: 0-5 of 23-41.
- **Gotcha:** without the output scale and the soft stall, input cycles (mine needs machinery needs metals needs ore) collapse to zero within a year.

## 21. Courses and burns
`M1b · 413a414 · playtest: pending · SPEC 5.1, 10.1, 10.2, 4.3, 7.1`
- `sim/course.ts` `routeBetween`: Dijkstra over ports and charted lanes' beacons (port to port in a system; port to beacon, beacon to beacon across a system, a lane at days x 24 h). `Route {hours, legs, systems}` at a Dray's cruise.
- `wayRate` (class speed x burn speed, a full hold up to 15% slower), `estimate` (helm and autopilot ds, total with 2 h each end, fuel at the autopilot's time, rations, authorities crossed, deadhead), `courseRefused` (no route, or not enough fuel).
- `sim/flight.ts`: `Flight {burn, stage: undock|way|dock, stageLeft, left, deadhead}`; progress = pilot (110/100) x wayRate x thrust; fuel by the burn (`BURNS`), 10% less with the engine board manned; no fuel, no thrust. Commands `plot`, `unplot`, `depart {to, burn?}` (the plotted burn if it's the plotted port), `burn` (someone must have the helm).
- The course slip (`ui/course.ts`) on the chart: click a port in a system; burns, the way, times, fuel, rations, whose space, deadlines aboard, the deadhead line; Plot this course. The helm's menu: the plotted course first, then the ports in her system, then "Plot a course on the chart"; under way, the two other burns.

## 22. The planner and the lapse
`M1b · 413a414 · playtest: pending · SPEC 10.3, 10.4, 18.6`
- `sim/planner.ts`: `Plan {start, blocks [{act, hours}], at, broken}`; acts `helm engine sensors sleep rest accounts charts` at stations by fixture kind (`content/plan.ts`). `planStep` (lapse only, nothing urgent): as each block begins the captain is sent to its station (`tasks.ts` `giveTask`). An alert or event sets `broken`; `pace lapse` carries the old plan on; `planLeft` is what remains. Leaving an accounts block at the desk sets `ledgerAt`.
- `fillPlan` (the bot's too): helm 7, rest 1, helm 8, sleep 8 a day; the first day has an hour of accounts. `shortOfSleep` warns of a day under 8 h.
- The watch bill (`ui/planner.ts`): a chalkboard, your name and the trip's hours as blocks, the menu with each choice's effect, hours 1-16, Fill it for me, Rub out, Wipe, Go to lapse. Opens as she casts off and again when an incident has broken the plan; the Watch bill button.
- No fatigue yet (M2): sleep and rest change nothing but where the captain is.

## 23. In port
`M1b · 413a414 · playtest: pending · SPEC 4.2, 4.3, 6.5, 6.6, 5.8, 18.6`
- `sim/port.ts`: `arrive` (log, deliver, prices noted, the board, the post, the news, arrival events, autosave), `castOff` (the dock fee per started day, `DOCK_FEE` 20-120 by size, on account if short), `startWait` (pass time 1-168 h in lapse), `supplyOffer`/`buySupply` (fuel and rations at the market's price a unit, from its stock, to the room aboard), `newsHere` (the run's news reaches a port after as many days as the lanes between).
- Port business (buy, sell, supply, take, pay) is done ashore: the captain at the airlock (`commands.ts` `ashore`). The lock's menu: Go ashore; the Ashore button walks there.
- The bunkering reserve (Q22, M1b follow-up · uncommitted): `supplyOffer` returns `reserve` when the market's fuel is under a ton: `BUNKER_PRICE_PERCENT` 300 of the base price plus the spread (about 33 a unit), as much as she holds, not taken from the stock. Rations have none. `tests/port.test.ts`.
- The port's papers (`ui/port.ts`): Dock office (fee, fuel, rations, the sheet slip (§29), pass time, the news board), Market board (chalked prices, buy 1/5, sell 1/all, remembered prices from elsewhere, faded and blurred by age), Job board (§24), Lender (§25), and once found, Back room (§29). Closes when the captain walks away.

## 24. Jobs
`M1b · 413a414 · playtest: pending · SPEC 7.1, 7.4, 6.7, 4.5`
- `sim/jobs.ts` on the `jobs` stream (new): `makeBoard` at docking and each new day in port, size 2+ ports, 2 + size slips (at most 7), lasting 3-7 days. Hauls (60%): a good this port holds over 110% of target going to a port under 70%, neither banning it, 6-40 t, `FREIGHT_PER_TON_DAY` x tons x days (24 since the Q21 retune; M1b 12), deadline 150% of the trip + 2 days. Couriers (20%): 500 + 140 a day (M1b 250 + 70), 120% + 1 day. Fares (20%): 240 + 90 a day (M1b 120 + 45), a berth, a one-line passenger (`content/fares.ts`). At most 20 days out. Penalty 50% of the pay. The run's first board leads with a 20 t haul to the nearest port in her system.
- `takeJob` loads the shipper's cargo from the port's stock; `deliver` at docking pays in full, half up to 3 days late, else the penalty; the cargo goes into the port's stock. A haul whose cargo customs seized fails, with the penalty. `berthsFree`: a Dray has 5 for fares.
- The job board: pinned slips (what, pay, by when, trip, penalty, giver), Take it; what's taken; the hold.

## 25. The mortgage
`M1b · 413a414 · playtest: pending · SPEC 7.3, 4.4, 4.6, 18.6`
- `sim/debt.ts`: `Debt {lender, principal, due, missed, lien, paid, billed}`. `payday` on each 1st from month 2: owing from last month is a miss (late fee 250); 1% interest; the minimum (3,000) added to `due`. Second miss: a lien (impound is M4); third: `ending` repossessed. `payDebt` at any lender's desk, or wired from any port's dock office (2%, at least 50; Q21, M1b follow-up: was size 3+); the arrears first; catching up clears the count; principal 0 is `ending` free (`flyOn` command flies on).
- Letters (`post`): bill, late, lien, final notice, caught up, paid in full, picked up at the next docking; shown on the Lender page in their tone. The shoebox and, after the accounts, the ledger (sums by kind, days the money lasts).
- The file, closed (`ui/ending.ts`): PAID IN FULL, REPOSSESSED, or SENTENCED (§29), the ship, the date, the tally; Fly on / Start again.

## 26. History in play
`M1b · 413a414 · playtest: pending · SPEC 5.5, 5.8, 5.2.6`
- `sim/sector/month.ts` `monthStep` on each 1st, on the `politics` stream: people of note die of age at about the history's rate (offices pass on by the history's rules); relations drift a point (hostile neighbours a point more); then 0-2 of: an embargo (score under -35) or its lifting (over -20), a border incident, a tariff (licensed, from debt or troubles), a crackdown (licensed to banned, from smuggling), an amnesty (banned to licensed, under a new leader), a walkout at a sour place (its works stop 10-30 days, `GameState.strikes`), a peace after two years of war. Each cites its causes; entries are dated in the run's month; fame 1+ go into `news`. Governments are recomputed. No places, polities, or ships are founded or lost in play.
- Tests (`tests/month.test.ts`): two years of months pass `checkSector`, same hash twice; news reaches far ports later.

## 27. Events
`M1b · 413a414 · playtest: pending · SPEC 14.1, 11.2`
- Data: `content/events/` (`types.ts` vocabulary: 16 condition kinds, 12 effect kinds; `transit.ts`, `port.ts`, `index.ts` with `EVENT_ROLL`); text in `content/text/events.ts`. Eight events: a drifting cargo can (Piloting, chains to its owner on arrival), a hot reading (Mechanics; ignoring it may be a fault incident), a thirsty hail (sell or give fuel), a restless fare (Talking), a harbour fee (arrival, Talking), the lender's clerk (arrival when behind), a rigger (in port), the can's owner (chain).
- `sim/events.ts`: `holds`, `eligible` (cooldown, once), `checkChance` (SPEC 11.2), `fire` (pauses, breaks the plan), `choose` (rolls on `events.transit` or `events.port`), effects. Rolled every 6 h of time that moves: under way 10%, passing time in port 8%; on docking 30%; a waiting chain for the place first; seen in the last 30 days at half weight. None on the first trip.
- The event slip (`ui/event.ts`): the text, the choices, each check's chance and skill.
- `tests/events.test.ts`: SPEC 14.1's checks (keys, slots, kinds, chains, reachable), every choice of every event chosen, the check formula, a chain on arrival.

## 28. The bot
`M1b · 413a414; v2 M1b follow-up · uncommitted · playtest: n/a · SPEC 17.7`
- `src/tools/bot.ts` `playBot(seed, {maxDays, reserve})`, v2: a careful hauler alone, through commands only (recorded; `tests/bot.test.ts` replays one). In port: ashore, sell its own load, pay what is due unless that strands it (a wire from any dock office), then the trip that pays best a day: the jobs to one port plus a load of legal goods of its own on remembered prices (15% over the buy, 15 t a good at most), less the fuel, on cruise or economy; a stop to bunker at a port on the way when a tank won't reach (`legs`); fuel for the leg + 40; principal above an 8,000 reserve at a desk. Nothing worth a day: wait a day, then the nearest port with a board that isn't the last one. Under way: `fillPlan`, lapse, repair faults, the safest choice in an event, never selling fuel. Customs: reads the paper, pays the fine. No back room.
- `npm run bot -w deadhead [-- --seeds N --days D]` (20 seeds by default) writes `renders/bot/report.txt`: endings, days to clear or repossession, per-run averages (trips, deadheads, jobs, late, failed, events, idle days, earned and spent by kind), cash and principal by month, each run.
- Reports, 20 seeds, 1,800 days. v1 (M1b): 0 paid off, 20 repossessed, median day 150 (120-600). v2 at freight 12: 2 paid off (511-744 days), 18 repossessed (median day 240). v2 at 24 (the Q21 retune, couriers and fares doubled too): 13 paid off, median day 361 (200-1,214), 7 repossessed (median day 240, 120-420); per run: 61 trips (8 deadhead), earned 69k hauls, 30k packets, 13k fares, 15k sales (11k spent on goods), fuel 23k. Also tried (paid off / repossessed): 18 (10/10), 20 (11/9, or 8/12 with couriers and fares rounded differently), 30 (18/2).
- **Gotcha:** couriers (70 a day) and fares (45) paid less a day than a Dray's fuel (about 100 a day at cruise), so in haul-poor sectors every job lost money at M1b's rates; only scaling all three fixed that. A few starts die whatever the rate (Q24).

## 29. The law and the back room
`M1b follow-up · uncommitted · playtest: pending · SPEC 6.8, 13.1-13.3, 13.4 (stand-in), 13.6, 4.6, 18.6`
- `sim/law.ts`, numbers in `content/law.ts` (`LAW`, `OFFENCES`), text in `content/text/law.ts`. `GameState.sheets` (per government, polity order): charges `{id, offence, severity, t, place, cleared}`; `standing` (sum of open), `standingWord` (clean 0, flagged 1-3, wanted 4-7, hunted 8+), `fineFor` (200 x severity² each), `lawDay` (severity 1-2 lapse after 180 days below wanted). `GameState.law {held, notice, rooms}`.
- The back room: `backRoomHere` (a government port with a ban), found by command `backRoom` from the market board's margin note, kept in `law.rooms`. `fencePrice`: banned at legal value x (200 + 40 x strictness)% with the 8% spread; licensed at the market's with no duty; legal not at all; from the port's stock, ton by ton (`fenceDeal`). Command `fence {side, good, tons}`. Each deal: `informerChance` 4 + 5 x (strictness - corruption - far-from-capital), 2-30%, on the `law` stream: a charge (duty 1, banned 2, a load of 5 t+ 3); wanted, arrested there.
- Customs (`customs`, from `arrive`, before delivery): rolled every docking under a government; `customsChance` 5 + 10 x strictness + 10 x standing (5-95%), 100 when wanted; a charge per banned good aboard (hers or a shipper's); clean is a log line. `arrest`: seizure, the notice (found, charges, sum, fine, days), held (`courseRefused` 'why.held'); 12+ is `ending` sentenced. Command `noted` reads the paper and serves a cell's days at once through `turnCalendar` (now in `sim/step.ts`, shared with the step); `payFines` at that government's office clears the sheet and the hold.
- UI: the sheet slip in the dock office (charges, PAID or LAPSED stamps, fines, Pay), the margin note and the Back room tab (`ui/port.ts`), the notice of seizure (`ui/law.ts`), SENTENCED in `ui/ending.ts`, a HUD row when held. Tour: `15-port-backroom`, `37-customs-notice`, `38-port-sheet`, `39-port-sheet-paid` (dev shortcut `window.deadhead.customs`).
- Tests: `tests/law.test.ts` (13: the room only where banned and found, 2-4x prices, licensed without duty, informers, customs chance, find and seizure and the hold and the fine, a load is 3, a shipper's haul fails, wanted on contact, the cell with payday running, the sentence, lapsing, schema 5).
- Not built (M4): compartments, the declaration and its charge, permits, forgeries, bluffs, bribes, deck inspections, patrols, notices at ports, port and system sheets, charges travelling or shared by allies, crew charges, severity 4-5 offences.
