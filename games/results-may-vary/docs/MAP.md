# Map

Where each built thing lives, in the order built (SPEC 20.3). Paths are relative to the game's folder; in a list that starts `src/x/`, later names are in the same folder. What each does: [FEATURES.md](FEATURES.md).

## E1. The shared package (2026-12-11)
The repo's `packages/core/` (`@html-games/core`), with its own [CLAUDE.md](../../../packages/core/CLAUDE.md), docs, and tests; the review the user asked for is its [docs/REVIEW.md](../../../packages/core/docs/REVIEW.md). Its FEATURES are its own.

## E2. The workspace and the core (2026-12-11)
- Workspace: `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `index.html`, `src/platform/version.ts`.
- State and seams: `src/sim/state.ts`, `rng.ts`, `world.ts`, `body.ts`, `clock.ts`, `island/site.ts`; `src/content/cells.ts`, `rooms.ts`, `fixtures.ts`, `species.ts`.
- Commands and the tick: `src/sim/commands.ts`, `step.ts`, `newGame.ts`.
- Text: `src/content/text/` (`index.ts`, `core.ts`, a file for each area), `src/content/deny.ts`.
- The page: `src/main.ts`, `src/platform/app.ts`, `src/render/camera.ts`, `src/render/draw.ts`, `src/ui/page.css`.
- Tests: `tests/helpers.ts`, `determinism-guard.test.ts`, `known-guard.test.ts`, `originality.test.ts`, `text.test.ts`, `core.test.ts`.
- FEATURES: [01-core.md](features/01-core.md).

## E3. The placeholder island and the starting base (2026-12-11)
The stubs of E2 replaced in place, their exports kept.
- The island: `src/sim/island/index.ts` (`makeIsland`), `build.ts` (the processes in SPEC 5.2's order, `islandProblems`); `src/content/island.ts` (`ISLAND`), `src/content/text/island.ts`.
- The base: `src/sim/base.ts` (`placeBase`); `src/content/base.ts` (`BASE`, `LEAST`), `src/content/text/base.ts`.
- Tests: `tests/island.test.ts`, `tests/base.test.ts`.
- FEATURES: [02-island.md](features/02-island.md) (Generation), [03-base.md](features/03-base.md) (Placement).

## E4. The cutaway (2026-12-11)
- The island drawn: `src/render/terrain.ts` (`drawTerrain`), `src/render/island/sky.ts` (`skyAt`, `daylight`), `tiles.ts` (`tileAt`, the tile cache).
- Rooms and fixtures drawn: `src/render/rooms.ts` (`drawRooms`), `fixtures.ts` (`drawFixtures`, `DRAW`).
- The camera, strip, and hover: `src/render/camera.ts`, `overlay.ts` (`thingAt`); `src/ui/strip.ts`, `hover.ts`; `src/platform/app.ts`, `input.ts`.
- FEATURES: [02-island.md](features/02-island.md) (The island drawn), [03-base.md](features/03-base.md) (Rooms and fixtures drawn), [04-scientist.md](features/04-scientist.md) (The page).

## E5. The scientist (2026-12-11)
- `src/sim/scientist.ts` (`applyScientist`, `tickScientist`), `walk.ts` (`tickBodies`, rates, falls, pacing), `path.ts` (`findPath`), `clock.ts` (the night pace, the bed); `src/platform/input.ts` (`bindInput`); `src/content/text/scientist.ts`.
- Tests: `tests/scientist.test.ts`, `path.test.ts`, `clock.test.ts`.
- FEATURES: [04-scientist.md](features/04-scientist.md).

## E6. The hook (2026-12-11)
- Content: `src/content/looks.ts`, `principles.ts`, `modifiers.ts`, `flaws.ts`, `signs.ts`, `hook.ts` (`HOOK`), `text/hook.ts`.
- The deal: `src/sim/laws.ts` (`dealLaws`, `coreOf`, `modOf`).
- `src/sim/hook/index.ts` (`startHook`, `applyHook`, `tickHook`), `types.ts`, `stations.ts`, `bench.ts` (the fever, devices, recharge), `chamber.ts` (the console, trials, watching, the breakout), `effect.ts` (SPEC 10.7's steps).
- Drawn: `src/render/bodies.ts`, `src/render/bodies/` (`size.ts`, `human.ts`, `fourLegged.ts`, `marks.ts`, `device.ts`, `pen.ts`), `src/render/effects.ts` (the beam, the sparks, the breakout's dust).
- Tests: `tests/deal.test.ts`, `effect.test.ts`, `hook.test.ts`, `drawn.test.ts`.
- FEATURES: [05-hook.md](features/05-hook.md); bodies and effects drawn: [07-bodies-drawn.md](features/07-bodies-drawn.md).

## E7. The notebook (2026-12-11)
- The rule: `src/sim/hook/notebook.ts` (`tally`, `inkingSign`, `loneUninked`, `writeLine`, `sayLine`).
- The book and the sheets: `src/ui/papers/index.ts` (`openPaper`), `notebook.ts`, `workbench.ts`, `console.ts`, `pages.ts` (what a page shows, the guesses), `draw.ts` (the fever scribble, tallies, swatches), `papers.css`; `src/content/text/papers.ts`.
- Tests: `tests/notebook.test.ts`, `papers.test.ts`, `known-guard.test.ts`.
- FEATURES: [05-hook.md](features/05-hook.md) (The notebook's rule); the paper: [06-papers.md](features/06-papers.md).

## E8. The grant application (2026-12-11)
- `src/ui/form.ts` (`showForm`), `src/ui/papers/form.css`; `src/sim/names.ts` (`applicantName`, `personName`), `src/sim/grant.ts` (`reviewsFor`); `src/content/names.ts`, `grant.ts`.
- Tests: `tests/grant.test.ts`.
- FEATURES: [06-papers.md](features/06-papers.md).

## E9. Scenes and the tour (2026-12-11)
- `src/tools/play.ts` (`player`), `scenes.ts` (`SCENES`, `playScene`, `trialsUntilInked`); `src/platform/dev.ts` (`startScene`); `scripts/tour.mjs` (`npm run tour`).
- Tests: `tests/scenes.test.ts`, `play.test.ts`; the originality test and the deny list are E2's.
- FEATURES: [08-playtest-kit.md](features/08-playtest-kit.md).

## M0. The seam (2026-12-11)
The shapes M0's packets are built on, laid into the early look's files; nothing in play uses them yet.
- Harm: `src/content/harm.ts` (`HARM`), `src/sim/harm.ts` (`harmState`, `hurt`, `heal`).
- Noises and the ending: `src/sim/noise.ts` (`Noise`, `noise`), `src/sim/state.ts` (`noises`, `ending`), `step.ts` (empties `noises`), `newGame.ts`.
- Bodies' stats, `carried`, `down`: `src/content/species.ts`, `src/sim/body.ts`, `walk.ts` (`tickBodies`); `down` drawn in `src/render/bodies.ts`.
- The hand and a device on the floor: `src/sim/scientist.ts` (`Hand`, `deviceInHand`), `src/sim/hook/types.ts` (`DeviceWhere`, `Device.at`); readers in `src/sim/hook/bench.ts`, `chamber.ts`, `src/render/bodies.ts`, `src/ui/papers/workbench.ts`, `console.ts`.
- Stuck doors: `src/sim/world.ts` (`Fixture.stuck`, `doorStuckAt`), `walk.ts`, `path.ts`.
- The fight stream: `src/sim/rng.ts`. The cells a seed makes: `src/sim/made.ts` (`madeCells`).
- Text areas, empty: `src/content/text/body.ts`, `sound.ts`, `save.ts`, `dev.ts`.
- Tests: `tests/seam.test.ts`.
- FEATURES: [01-core.md](features/01-core.md) (The state and its seams).

## M0 items 5 and 6. Taking apart, the deck and flaws grown; the hand and the ray from it (2026-12-11)
- Content: `src/content/principles.ts` (mend, wither, spark, swap built), `flaws.ts` (kickback, scald), `hook.ts` (the hand's times and reaches, harm a step, swap), `signs.ts`; text in `src/content/text/hook.ts`, `papers.ts`.
- The hand: `src/sim/hook/held.ts` (what is carried), `hand.ts` (`applyHand`, `tickHand`: take, drop, exchange, dial, fire), `ray.ts` (the beam, the aim, sight, `landCells`, `endCells`).
- A use, in the chamber or from the hand: `src/sim/hook/trial.ts` (`useDevice`, the flaws, watching, `tickTrials`); `chamber.ts` (the console; loading from the hand), `breakout.ts` (the test gone wrong, moved out of `chamber.ts`), `effect.ts` (the new principles, heat and cold harm, the swap), `bench.ts` (taking apart, the extra flaws), `stations.ts` (`worksThisTick`), `types.ts`, `index.ts`.
- Commands: `src/sim/commands.ts` (the hand's, `dismantle`; everything refused once the run has ended). Unrested: `src/sim/clock.ts`.
- The sheets: `src/ui/papers/workbench.ts` (take apart), `console.ts` (load from the hand); `src/render/effects.ts` (the chamber's beam from its last chamber trial).
- Tools: `src/tools/play.ts` (`walk`, `hand`), `scenes.ts`.
- Bodies kept where they no longer fit (SPEC 8.8): `src/sim/hook/kept.ts` (`tickKept`, `releaseTo`, `letOutTo`), the pen's breakout in `breakout.ts`, `letOut` in `chamber.ts`; the console sheet's "let it out".
- Tests: `tests/hand.test.ts`, `cells.test.ts`, `deck.test.ts`, `kept.test.ts`; `deal.test.ts` (1,000 seeds).
- FEATURES: [09-hand.md](features/09-hand.md); [05-hook.md](features/05-hook.md) (The trial outside the chamber, Cells and doors, the deck and the flaws).

## M0 item 9. Harm, fights, minds, the step up (2026-12-11)
- Harm: `src/sim/harm.ts` (`hurt`, `heal`, `harmState`, `lying`, `named`, `tickHarm`), `src/content/harm.ts` (`HARM`, `PACE`, `MENDING`, `FALLS`); falls and the pace in `src/sim/walk.ts`; the ending in `GameState.ending`.
- The fight rule: `src/sim/fight.ts` (`toHit`, `blowHarm`, `tickFights`), `src/content/fights.ts` (`FIGHTS`); `Body.fight` (`src/sim/body.ts`).
- Minds: `src/sim/minds.ts` (`ownMind`, `foeOf`, `intent`), moved by `src/sim/walk.ts` `tickBodies`.
- Driving and the swap's abilities: `src/sim/scientist.ts`. The step up: `src/sim/walk.ts` (`stride`), `path.ts` (`stepTo`), `scientist.ts` (`followPath`).
- Text: `src/content/text/body.ts`. Tests: `tests/harm.test.ts`, `fight.test.ts`, `minds.test.ts`, `scientist.test.ts`, `path.test.ts`.
- FEATURES: [10-harm.md](features/10-harm.md); the step up: [04-scientist.md](features/04-scientist.md).

## M0 item 10. The save (2026-12-11)
- The envelope: the repo's `packages/core/src/save.ts` (`sealEnvelope`, `openEnvelope`; its FEATURES 8).
- `src/sim/save.ts` (`writeSave`, `readSave`, `SCHEMA`), `src/platform/saves.ts` (`saveRun`, `loadRun`, `clearRun`, `saveFile`, `readFile`), `src/content/text/save.ts`.
- The golden: `src/tools/goldens.ts` (`SAVE_GOLDENS`, `savedMidway`).
- Tests: `tests/save.test.ts`, `golden.test.ts`.
- FEATURES: [12-save.md](features/12-save.md).

## M0 item 11. Sound (2026-12-11)
- Hearing: `src/sim/hearing.ts` (`hearHeld`, `hearNoises`, `Heard`); `src/content/sound.ts` (`SOUNDS`, `FIRE`, `HEARING`, `THROUGH`), `src/content/text/sound.ts`.
- Played: `src/platform/audio.ts` (`roll`, `liveSound`, `renderSound`), `src/platform/sound/recipes.ts` (`HUM_RECIPES`, `humSource`, `fire`, `bang`, `breakout`, `blow`, `relayClick`); wired in `src/platform/app.ts`.
- Captions and the switch: `src/ui/captions.ts` (`captionText`, `captionSpot`, `makeCaptions`), `src/ui/strip.ts` (the switch plate), `src/ui/page.css`.
- Renders: `scripts/sounds.mjs` (`npm run sounds`).
- Tests: `tests/hearing.test.ts`.
- FEATURES: [11-sound.md](features/11-sound.md).

## M0, the page's side of items 4, 6, 9, 10: cage tags, the hand from the page, the ending, the save wired (2026-12-11)
- The hand from the page: `src/platform/input.ts` (F, G, R), `src/platform/app.ts` (the click order, the keys, the save's wiring, the ending's hold, `rmv.tag`), `src/render/overlay.ts` (`pointing`, the cages), `src/ui/hover.ts` (`bodyName`, a floor device named).
- Tags and slips: `src/ui/handTag.ts` (`handTag`, `makeHandTag`), `cageTag.ts` (`tagEntry`, `cageTag`, `makeCageTag`), `slip.ts` (`makeSlip`), `src/ui/page.css`.
- The ending: `src/ui/ending.ts` (`endingView`, `showEnding`); withdrawing: `src/sim/commands.ts` (`withdraw`), `src/sim/state.ts` (`Ending` `fled`).
- The save wired: `src/main.ts` (load at the start, `?seed=`, the form's import), `src/platform/saves.ts` (`saveRunClosing`, the closing copy, the kept connection), `src/ui/form.ts` (the blotter's folder and registry note), `src/ui/papers/notebook.ts` (the inside cover: file a copy, withdraw), `pages.ts` (`guessesOf`, `setGuesses`, `canRead`), `index.ts` (`PaperContext.fileCopy`), `form.css`, `papers.css`.
- Text: `src/content/text/papers.ts` (`papers.cover.*`, `papers.hand.*`, `papers.tag.*`, `papers.ending.*`, `papers.blotter.*`), `save.ts` (`save.notCleared`).
- After the first playtest: bodies found by their drawn figure (`src/render/overlay.ts`); the signature written stroke by stroke (`src/ui/papers/draw.ts`, `src/ui/form.ts`, `form.css`); the opening (`src/ui/opening.ts`, `src/platform/app.ts`, `src/main.ts`); no tick after the ending (`app.ts`); the Sound switch held in place (`src/ui/strip.ts`, `strip.css`).
- Tests: `tests/tags.test.ts`, `ending.test.ts`, `opening.test.ts`; `papers.test.ts`.
- FEATURES: [06-papers.md](features/06-papers.md) (the signature, the blotter, the ending's file copy, the inside cover, the hand's tag, cage tags, slips), [04-scientist.md](features/04-scientist.md) (The page in M0: the opening, the drawn figure, the switch), [12-save.md](features/12-save.md) (The page's side).

## M0. The hand, cells, harm, and fights drawn (2026-12-11)
- Bodies: `src/render/bodies.ts` (`harmPose`, `lungeOf`, `flashing`), `bodies/human.ts` (crawl, lie, `harmLook`), `bodies/fourLegged.ts`, `bodies/marks.ts` (`dazed`, `fleeing`, `sheet`), `bodies/device.ts` (`drawLying`).
- Cells and the hand beam: `src/render/effects.ts` (`handBeamLine`, `changeShown`), `held.ts` (`drawHeld`), `rooms.ts`, `island/tiles.ts`, `fixtures.ts` (jammed doors), `draw.ts`.
- The strip: `src/ui/strip.ts` (`health`), `strip.css`; `src/content/text/scientist.ts`.
- Tests: `tests/drawn.test.ts`.
- FEATURES: [07-bodies-drawn.md](features/07-bodies-drawn.md) (The hand, cells, harm, and fights drawn).

## M0 item 12. Pinned seeds and the bot (2026-12-11)
- Pins: `src/tools/pins.ts` (`PINS`, `Pin`), `src/tools/pinRules.ts` (`PIN_RULES`, `PinRule`, `cabinet`); `scripts/repin.ts` (`npm run repin`).
- The bot: `src/tools/bot.ts` (`playBot`, `drive`, `BOT_PINS`, `BOT_DAYS`, `BotRun`), `src/tools/botReport.ts` (`botReport`); `scripts/bot.ts` (`npm run bot`), `scripts/botPool.ts` (`playBots`), `scripts/botWorker.ts`; output `renders/bot/report.txt`.
- Tests: `tests/bot.test.ts`, `tests/pins.test.ts`.
- FEATURES: [13-bot.md](features/13-bot.md).

## M0 item 12. The scenes, the goldens, the tour (2026-12-11)
- Scenes: `src/tools/scenes.ts` (`SCENES` with `pin`, `playScene`; the new scenes `hand`, `cells`, `tags`, `fight`, `down`, `ending`, `rat`, `stoop`); their pins in `src/tools/pins.ts` and `pinRules.ts` (`plays`).
- Goldens: `src/tools/goldens.ts` (`heldKeysDay`, `HELD_KEYS_SETUP`; `SAVE_GOLDENS` over the new scenes).
- The tour: `scripts/tour.mjs` (the new scenes' shots, the cage tag, the ending's file copy, the dev panel).
- Tests: `tests/scenes.test.ts`, `golden.test.ts`, `heard.test.ts` (the hearing rule on the scenes' states), `pins.test.ts`.
- FEATURES: [08-playtest-kit.md](features/08-playtest-kit.md).

## M0 item 12. The dev panel, Copy replay, and the save checked in the browser (2026-12-11)
- The panel: `src/platform/devPanel.ts` (`installDevPanel`), `devPanel.css`, `src/platform/dev.ts` (installs it in the dev server); words `src/content/text/dev.ts`; `window.rmv`'s `hash`, `record`, `rate`, `reset` (`src/platform/app.ts`).
- Cheats and replays: `src/tools/cheats.ts` (`Cheat`, `STATS`, `cheat`, `devTouched`, `replayFile`, `readReplay`, `runReplay`); `GameState.cheats` (`src/sim/state.ts`, `Cheated`); `scripts/replay.ts` (`npm run replay`).
- The browser check: `scripts/check-save.mjs` (`npm run check:save`), output `renders/check/`.
- Tests: `tests/cheats.test.ts`.
- FEATURES: [14-dev.md](features/14-dev.md).

## M0 item 13. The case in the sim (2026-12-12)
- The case's rules: `src/content/bench.ts` (`ENERGIES`, `LETTER`, `QUALITIES`, `SHAPES`, `CASES`, `mountsOf`, `CONDUIT`, `OUTSIDE`, `FORMS`, `FEED`, `BENCH`); words `src/content/text/bench.ts` (`bench.energy.*`, `bench.pairing.*`, `bench.feed`, `bench.line.*`, `bench.sheet.*`, moved from `papers.bench.*`).
- Pieces: `src/sim/hook/pieces.ts` (`heldPieces`, `heldCount`, `storeKinds`, `turnedCells`, `turnedFittings`, `conduitFittings`, `buildKinds`), `stores.ts` (`givePiece`); `HookState.pieces`, `Piece`, `Fitting` (`src/sim/hook/types.ts`); the `pieces` stream (`src/sim/rng.ts`); the start in `src/sim/hook/index.ts` (`startHook`).
- The flow and the router: `src/sim/hook/flow.ts` (`flowOf`, `closeProblems`, `partsFor`), `router.ts` (`arrange`, `Want`, `rayOf`).
- The build: `src/sim/hook/bench.ts` (`startBuild`, `meet`, the fever's `build` and `ends`, taking apart), `src/sim/commands.ts` (`build`, `switch`), `Build`, `Charge`, `End`, `Device.build|ends|on` (`types.ts`); burnout in `trial.ts`.
- The deal: `src/sim/laws.ts` (`feeds`, `pairings`, `feedOf`, `pairingOf`); page keys `src/sim/hook/notebook.ts` (`pairingKey`, `feedKey`, `keyOf`); invert gone (`src/content/modifiers.ts`, `signs.ts`); the save leaves both out (`src/sim/save.ts`, `SCHEMA` 2).
- Brought along: `src/ui/papers/workbench.ts` (the old sheet through `rayOf`), `pages.ts` (`predictEnds`), `notebook.ts`; `src/sim/hearing.ts`, `src/render/bodies.ts`; `src/tools/play.ts`, `scenes.ts`, `goldens.ts`, `bot.ts`, `cheats.ts`, `pinRules.ts`, `pins.ts` (`damp` for `invert`); `scripts/check-save.mjs`.
- Tests: `tests/flow.test.ts`, `pieces.test.ts`, `router.test.ts`; `deal.test.ts`, `hook.test.ts` (the command), `deck.test.ts` (taking apart, burnout), `papers.test.ts` (`predictEnds`), `save.test.ts`; `tests/helpers.ts` (`handDeal`, `plainPiece`, `rayBuild`, `madeDevice`).
- FEATURES: [15-bench.md](features/15-bench.md), [05-hook.md](features/05-hook.md) (the stock, the fever and devices).

## M0 item 13. The bench built: the engine, the benchtop, the emitter, and the tools (2026-12-12)
- The engine: `src/sim/hook/trial.ts` (`actOf`, `useDevice`, shots, the feeds' signs), `effect.ts`, `ray.ts` (`cellsFrom`, a dish's field), `notebook.ts` (`endParts`), `types.ts` (`Shot`); `src/content/signs.ts` (`FEED_SIGNS`).
- The emitter: `src/sim/hook/emitter.ts` (`throwSwitch`, `tickEmitters`), `hand.ts` (`switch`), `chamber.ts`; `src/render/overlay.ts` (`pointing`); `SCHEMA` 3. Tests `tests/emitter.test.ts`.
- The benchtop: `src/ui/bench/` (`arrange.ts` the arrangement and its handling, no DOM; `report.ts` the slip's words; `draw.ts`; `index.ts` `makeBenchtop`; `bench.css`); `src/content/looks.ts` (`form`); `src/ui/papers/workbench.ts` (`benchWork`, *Open the case*); `src/platform/app.ts` (`openStation`, the bench's pause, `RunOptions.bench`, `rmv.bench`, `rmv.arrange`). Tests `tests/bench.test.ts`.
- Devices drawn as built: `src/render/bodies/device.ts` (`drawDevice`, `deviceShape`, `restOn`, `leadOf`, `SCALE`, `drawLying`, `mountAim`, `drawMounted`), `src/render/bodies.ts` (`benchSpots`, `workSpot`), `bodies/human.ts` (`aimedMuzzles`), `src/render/effects.ts` (a beam per barrel, `pulses`), `src/ui/handTag.ts` (the drawn device, the switch), `src/ui/page.css`. Tests `tests/drawn.test.ts`.
- The notebook's pages: `src/ui/papers/pages.ts` (`predictEnds`, `Will`, `deviceView(…, ends)`, `feedsOf`, `pageNames`, `theory`), `notebook.ts` (pairing pages, a core's Fed block, a will per end), `papers.css`; `src/content/text/papers.ts`. Tests `tests/papers.test.ts`.
- The dev panel: `src/tools/cheats.ts` (ink on pairing and feed pages, `lawLines`), `src/platform/devPanel.ts`, `src/content/text/dev.ts`. Tests `tests/cheats.test.ts`.
- The router grown: `src/sim/hook/router.ts` (`arrange`: two cores, drive or join, `Want.on`, barrels 0–3, a dish, ends on the front wall first). Tests `tests/router.test.ts`.
- The tools: `src/tools/play.ts` (`make`), `scenes.ts` (`bench` the benchtop out, `arranged`, `two`, `emitter`, `beams`; `Scene.bench`), `pins.ts` and `pinRules.ts` (`emitterScene`), `goldens.ts` (the emitter saved midway), `bot.ts` (goals for feeds, pairings, the emitter; builds by `build` through `arrange`; `Built`), `botReport.ts` (feeds, pairings, devices built); `src/platform/dev.ts` (a scene's `bench`); `scripts/tour.mjs` (the bench's shots), `check-save.mjs` (the benchtop put away). Tests `tests/predict.test.ts` (`predictEnds` against the engine), `scenes.test.ts`, `bot.test.ts`, `golden.test.ts`.
- FEATURES: [15-bench.md](features/15-bench.md), [05-hook.md](features/05-hook.md), [06-papers.md](features/06-papers.md), [07-bodies-drawn.md](features/07-bodies-drawn.md), [08-playtest-kit.md](features/08-playtest-kit.md), [13-bot.md](features/13-bot.md), [14-dev.md](features/14-dev.md).
