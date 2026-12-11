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
