# Map

Where each built thing lives, in the order built. Paths are relative to the game's folder; in a list that starts `src/x/`, later names are in the same folder. What each does: [FEATURES.md](FEATURES.md).

## M0 items 1–4. The shared packages (2026-12-17)
- `packages/light/` (`@html-games/light`): the field, sight, and the WebGL layer, with the review of what the games had ([docs/REVIEW.md](../../../packages/light/docs/REVIEW.md)), a demo page, and screenshots. Its own [CLAUDE.md](../../../packages/light/CLAUDE.md), docs, and tests.
- `packages/core/src/platform/turns.ts`: the turn clock ([core's FEATURES 9](../../../packages/core/docs/FEATURES.md)).

## M0 item 5. The workspace (2026-12-17)
- Workspace: `package.json`, `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts`, `index.html`.
- State and the turn: `src/sim/state.ts`, `rng.ts`, `commands.ts`, `step.ts`, `newGame.ts`.
- Text and originality: `src/content/text/` (`index.ts`, `core.ts`), `src/content/deny.ts`.
- The page: `src/main.ts`, `src/platform/app.ts`, `src/ui/page.css`.
- Tests: `tests/determinism-guard.test.ts`, `originality.test.ts`, `core.test.ts`.
- FEATURES: [01-core.md](features/01-core.md).

## M0 item 6. The placeholder level (2026-12-17)
- The rule: `src/sim/deep/level.ts` (`makeLevel`, `walkable`, `distances`), `noise.ts`; `src/content/deep.ts` (`KIND`, `KINDS`, `DETAIL`, `LEVEL`).
- The light's view: `src/sim/deep/light.ts` (`lightGrid`, `glowSources`); `src/content/light.ts` (`FLAMES`, `GLOWS`, `SEE`, `EXPOSURE`).
- Tests: `tests/level.test.ts`.
- FEATURES: [02-deep.md](features/02-deep.md).

## M0 item 7. The hireling (2026-12-17)
- Who: `src/sim/hireling.ts`; `src/content/hireling.ts` (`BACKGROUNDS`, `TOWNSFOLK`); the `hireling` stream in `src/sim/rng.ts`.
- The body, items, wounds: `src/sim/body.ts`; `src/content/body.ts`, `src/content/items.ts`.
- Commands, walking, the turn: `src/sim/commands.ts`, `walk.ts` (on core's `dijkstra`, new in `packages/core/src/path.ts`), `step.ts`, `state.ts`, `newGame.ts`.
- The light from flames: `src/sim/light.ts`.
- Played: `src/platform/app.ts`.
- Tests: `tests/hireling.test.ts`.
- FEATURES: [03-hireling.md](features/03-hireling.md).

## The look, ahead of M0 item 12 (2026-12-17)
- `src/render/`: `view.ts` (the camera, the frame), `ground.ts` (the baked level), `glow.ts`, `air.ts`, `bodies.ts`, `noise.ts`.
- Sight: `src/sim/light.ts` (`sightOf`, `seen`); how a step is drawn: `src/sim/body.ts` (`strideDone`).
- Numbers: `src/content/light.ts`. Pictures: `scripts/shots.mjs`.
- The light: [`packages/light/src/webgl/`](../../../packages/light/docs/FEATURES.md) (`layer.ts`, `shaders.ts`, `prep.ts`, `rock.ts`, `relief.ts`, `flame.ts`).
- FEATURES: [04-look.md](features/04-look.md).
