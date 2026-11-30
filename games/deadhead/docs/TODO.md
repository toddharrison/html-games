# Deadhead — TODO

The hand-off between sessions and the checklist. Rules: SPEC 19.3. Update the hand-off notes after every task.

## Hand-off notes
- **Done:** M0, every item below (2026-11-29, uncommitted). `npm test` 170 tests, typecheck, build, and `npm run tour -w deadhead` (headless first flight, screenshots in `renders/tour/`) all pass. FEATURES.md §1-11.
- **In progress:** nothing. M0's provisional decisions (top of `spec/20-decisions.md`) and Q16-Q17 wait for the user.
- **Next:** M1a: write its checklist first (SPEC 19.1, 19.3).

## M0: the deck
Read for all of it: SPEC 17. Per item, the sections named.

- [x] **Workspace.** `package.json` (`name: deadhead`, `title: "Don't Be a Deadhead"`, `description` with an in-development notice, version 0.1.0, `dev`/`build`/`test`/`typecheck` scripts, `@html-games/sound` dev dependency), tsconfigs, Vite with `base: './'`, `index.html`, the `src/` layer folders, `npm install` at the root. A blank page builds and deploys. (SPEC 17.1, 17.2; root CLAUDE.md "Every game must")
- [x] **Guards.** `tests/determinism-guard.test.ts` and `tests/originality.test.ts` with SPEC 3.4's list. (SPEC 3.4, 17.3)
- [x] **RNG and state.** `sim/rng.ts` with named streams held in `GameState`; `GameState` as plain JSON; tests that streams are independent and repeat. (SPEC 17.3)
- [x] **Step and commands.** The fixed step at both paces, the command queue, pause and speeds, the frame loop in `platform/`. (SPEC 4.3, 17.4)
- [x] **Deck plan format and the Dray.** Tiles, rooms, stations, component places, ladders between decks; the Dray's two decks as content; a test that every station is reachable. (SPEC 8.1–8.3, 8.9)
- [x] **Drawing the deck.** Both decks side by side, scaled to the window, in the worn look; the screen's areas laid out. (SPEC 18.1, 18.2)
- [x] **Walking.** Pathfinding across decks; the captain walks by click. (SPEC 9.1, 18.3)
- [x] **Tasks and stations.** The task model; manning the helm and the engine console; the station menu; hover text. (SPEC 9.2, 9.3, 18.3)
- [x] **The first flight.** A scripted trip between two points: helm or autopilot, one fault on the drive, a repair. Enough of condition and faults to show it. (SPEC 8.4–8.6 in outline, 9.5)
- [x] **Saving.** `deadhead/run` with a version; autosave; resume. (SPEC 4.7, 17.5)
- [x] **Golden replay.** `tools/goldens.ts` and `tests/golden.test.ts` over the first flight. (SPEC 17.4)
- [x] **Docs and listing.** `README.md`; FEATURES.md started; the game added to the root CLAUDE.md status and the root README.

## Follow-ups found in M0
- Day 1 is the 1st, so the run starts on payday ("Payday today"). Start off payday, or skip the first, when payday does something (M1b).
- Docking and undocking take 2 h each (SPEC 4.3): not modelled; casting off is instant (M1b, with the port).
- Repairs roll no Mechanics check (SPEC 11.2), and there is no jury-rig, maintenance, or ceiling loss (M2/M3).
- Doors can't be shut (SPEC 8.1; M3). Lifts work in the format and pathfinding but no ship has one.
- Generated names join `tests/originality.test.ts` with the name generator (M1a).
- `npm run sector`, `sweep`, and `bot` (SPEC 17.6, 17.7) don't exist yet (M1a, M1b).
- The top bar overflows at 1366 px wide: the resume note ("You pick up where you…") is cut off at the right edge.

## Later (one line each until current)
- **M1a** The sector: the history simulation, map, almanac, the ship's past (SPEC 19.1). The user reads chronicles before M1b.
- **M1b** The trade
- **M2** Crew
- **M3** Upkeep
- **M4** Law and trouble
- **M5** A living sector
- **Phase 2** M6–M10, each after a design pass (SPEC 19.2)

## Playtest queue
- **M0, the deck and the first flight.** `npm run dev -w deadhead`, open the page. Click around the deck (both decks; climb by clicking a tile on the other deck); hover things. Click the helm (bridge, top of the upper deck), "Cast off for Pell's Rest"; once under way press Lapse (or L). The drive's fault pauses the game: click the drive (engine room, bottom of the lower deck), "Repair it", press Go on (Space). Back at the helm, Lapse to the dock. Reload the page to see it resume. Judge: the look (worn enough? tiles big enough?), walking pace, the repair's length in real time (Q16), and whether lapse as a toggle is enough for now.
