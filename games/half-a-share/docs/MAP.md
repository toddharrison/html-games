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

## M0 item 8. Flames, the sim's half (2026-12-17)
- The rules: `src/sim/flames.ts` (burning, guttering, going out, water, the draught's blowing out, the crystal, the dark, the flame commands, `finishTask`, `lightPlan`); the draught: `src/sim/draught.ts`; the light each flame gives: `src/sim/light.ts` (`flameGives`, `flames`, `crystalLight`).
- State: `src/sim/body.ts` (`Item.life`, `Item.trim`, the hook, `Body.task`, `Body.inDark`, `freeHand`), `src/sim/state.ts` (`draught`, `crystal`, the flame events), `src/sim/commands.ts` (the commands, `act`, `refusal`, `playLight`), `src/sim/step.ts` (the turn), `src/sim/hireling.ts` (`skillOf`).
- Numbers: `src/content/flames.ts`; `src/content/light.ts` (`GLOWS.held`); `src/content/items.ts` (`KIT`). Text: `src/content/text/flames.ts`.
- Tests: `tests/flames.test.ts`.
- FEATURES: [05-flames.md](features/05-flames.md).

## M0 item 8. Flames, on the page (2026-12-17)
- The drawing: `src/render/view.ts` (each flame's layer light, the crystal's held light, the rings), `glow.ts` (`drawFlame`, `dipOf`, `drawCrystal`), `bodies.ts` (`flamesAt`, `hookAt`, the hooked lantern), `air.ts` (smoke in the draught, one smoke a holder), `ground.ts` (the shallows' sheet of water).
- The keys, the readout, the messages: `src/ui/hands.ts` (`commandFor`, `keysNow`, `lifeOf`, `readout`, `showHands`), `src/ui/messages.ts` (`toldOf`, `createLog`), `src/platform/app.ts`, `index.html`, `src/ui/page.css`.
- Numbers: `src/content/light.ts` (`FLAME_LOOK`, `RINGS`). Text: `src/content/text/hands.ts`. Pictures: `scripts/shots.mjs`.
- The light package: `LayerLight.sharp`, `LayerFrame.wakes` ([its FEATURES 2](../../../packages/light/docs/FEATURES.md)).
- Tests: `tests/hands.test.ts`.
- FEATURES: [05-flames.md](features/05-flames.md) ("Flames on the page").

## M0 item 9. The party, the sim's half (2026-12-17)
- Who, the march, the route, giving up, following them: `src/sim/party.ts` (`placeParty`, `tickParty`, `playKeep`, `playStand`, `partyNow`); the orders, opinion, and the commands: `src/sim/orders.ts` (`giveOrder`, `tickOrders`, `partyCommand`, `speak`, `toneOf`).
- The seeing measure: `src/sim/light.ts` (`seeingFrom`, `seeing`). Squeezing past (the party not straight back) and paths with a cost: `src/sim/walk.ts` (`step`, `passCost`, `wayTo`, `bodyAt`), `SQUEEZED` in `src/content/body.ts`. State, events, orders, the turn: `src/sim/state.ts` (`party`, the `said` event), `body.ts` (`keep`, `stand`), `commands.ts`, `step.ts`, `newGame.ts`, `flames.ts` (`tickLight` returns the field).
- Numbers: `src/content/party.ts`. Text: `src/content/text/party.ts`.
- The scripted hireling: `src/tools/bot.ts`, `scripts/bot.ts` (`npm run bot`).
- Tests: `tests/party.test.ts`.
- FEATURES: [06-party.md](features/06-party.md) ("The party in the sim").

## M0 item 9. The party, on the page (2026-12-17)
- The party drawn: `src/render/bodies.ts` (`Look`, `HIRELING`, `ALDITH`, `BRAM`, `IVAINE`, `LOOKS` by the roster's `who`, `figure`, `shownBodies`; `drawBodies` takes the bodies to draw); `src/render/view.ts` (the figures, shadows, and rings of `shownBodies` only; `placeOf`, where a body was last drawn). Tests: `tests/figures.test.ts`.
- What they say, the answers, the keys, the foot line: `src/ui/party.ts` (`PARTY_KEYS`, `answersOf`, `bubblesOf`, `footOf`, `showParty`, `createSpeech`, `STAY`); the log's lines: `src/ui/messages.ts` (`toldOf`, `Told`); bound in `src/platform/app.ts` (F, Enter, N, the buttons, an order dropping to turns, `window.halfShare.placeOf`); `index.html` (`.foot .party`), `src/ui/page.css` (`.said`, `.voices`, `button.answer`).
- Text: `src/content/text/party.ts` (`party.page.*`, `party.answer.*`, `party.foot.*`). Pictures: `scripts/shots.mjs` (`PARTY_SHOTS`; walks given again when an order stops them).
- Tests: `tests/party-page.test.ts`.
- FEATURES: [06-party.md](features/06-party.md) ("The party drawn", "The party on the page").
