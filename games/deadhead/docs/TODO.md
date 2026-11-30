# Deadhead — TODO

The hand-off between sessions and the checklist. Rules: SPEC 19.3. Update the hand-off notes after every task.

## Hand-off notes
- **Done:** the spec, draft 2 (2026-11-29). No code exists.
- **In progress:** nothing.
- **Next:** M0, first item below. Read SPEC 17 and 19.1 first, and look at Snowline's setup (`package.json`, `tsconfig*.json`, `vite.config.ts`) to copy.

## M0: the deck
Read for all of it: SPEC 17. Per item, the sections named.

- [ ] **Workspace.** `package.json` (`name: deadhead`, `title: "Don't Be a Deadhead"`, `description` with an in-development notice, version 0.1.0, `dev`/`build`/`test`/`typecheck` scripts, `@html-games/sound` dev dependency), tsconfigs, Vite with `base: './'`, `index.html`, the `src/` layer folders, `npm install` at the root. A blank page builds and deploys. (SPEC 17.1, 17.2; root CLAUDE.md "Every game must")
- [ ] **Guards.** `tests/determinism-guard.test.ts` and `tests/originality.test.ts` with SPEC 3.4's list. (SPEC 3.4, 17.3)
- [ ] **RNG and state.** `sim/rng.ts` with named streams held in `GameState`; `GameState` as plain JSON; tests that streams are independent and repeat. (SPEC 17.3)
- [ ] **Step and commands.** The fixed step at both paces, the command queue, pause and speeds, the frame loop in `platform/`. (SPEC 4.3, 17.4)
- [ ] **Deck plan format and the Dray.** Tiles, rooms, stations, component places, ladders between decks; the Dray's two decks as content; a test that every station is reachable. (SPEC 8.1–8.3, 8.9)
- [ ] **Drawing the deck.** Both decks side by side, scaled to the window, in the worn look; the screen's areas laid out. (SPEC 18.1, 18.2)
- [ ] **Walking.** Pathfinding across decks; the captain walks by click. (SPEC 9.1, 18.3)
- [ ] **Tasks and stations.** The task model; manning the helm and the engine console; the station menu; hover text. (SPEC 9.2, 9.3, 18.3)
- [ ] **The first flight.** A scripted trip between two points: helm or autopilot, one fault on the drive, a repair. Enough of condition and faults to show it. (SPEC 8.4–8.6 in outline, 9.5)
- [ ] **Saving.** `deadhead/run` with a version; autosave; resume. (SPEC 4.7, 17.5)
- [ ] **Golden replay.** `tools/goldens.ts` and `tests/golden.test.ts` over the first flight. (SPEC 17.4)
- [ ] **Docs and listing.** `README.md`; FEATURES.md started; the game added to the root CLAUDE.md status and the root README.

## Later (one line each until current)
- **M1a** The sector: the history simulation, map, almanac, the ship's past (SPEC 19.1). The user reads chronicles before M1b.
- **M1b** The trade
- **M2** Crew
- **M3** Upkeep
- **M4** Law and trouble
- **M5** A living sector
- **Phase 2** M6–M10, each after a design pass (SPEC 19.2)

## Playtest queue
Nothing yet.
