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
- Numbers: `src/content/light.ts`. Pictures: `scripts/tour.mjs`.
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
- Numbers: `src/content/light.ts` (`FLAME_LOOK`, `RINGS`). Text: `src/content/text/hands.ts`. Pictures: `scripts/tour.mjs`.
- The light package: `LayerLight.sharp`, `LayerFrame.wakes` ([its FEATURES 2](../../../packages/light/docs/FEATURES.md)).
- Tests: `tests/hands.test.ts`.
- FEATURES: [05-flames.md](features/05-flames.md) ("Flames on the page").

## M0 item 9. The party, the sim's half (2026-12-17)
- Who, the march, the route, giving up, following them: `src/sim/party.ts` (`placeParty`, `tickParty`, `playKeep`, `partyNow`); the orders (acted out: no command does one), opinion, and F: `src/sim/orders.ts` (`giveOrder`, `tickOrders`, `settle`, `followParty`, `speak`, `toneOf`).
- The seeing measure: `src/sim/light.ts` (`seeingFrom`, `seeing`). Squeezing past (the party not straight back) and paths with a cost: `src/sim/walk.ts` (`step`, `passCost`, `wayTo`, `bodyAt`), `SQUEEZED` in `src/content/body.ts`. State, events, orders, the turn: `src/sim/state.ts` (`party`, the `said` event), `body.ts` (`keep`), `commands.ts`, `step.ts`, `newGame.ts`, `flames.ts` (`tickLight` returns the field).
- Numbers: `src/content/party.ts`. Text: `src/content/text/party.ts`.
- The scripted hireling: `src/tools/bot.ts` (`choose`, `doOrder` acting each order out, `fidget` the stubborn one's Wait), `scripts/bot.ts` (`npm run bot`).
- Tests: `tests/party.test.ts`, `tests/bot.test.ts`.
- FEATURES: [06-party.md](features/06-party.md) ("The party in the sim").

## M0 item 9. The party, on the page (2026-12-17)
- The party drawn: `src/render/bodies.ts` (`Look`, `HIRELING`, `ALDITH`, `BRAM`, `IVAINE`, `LOOKS` by the roster's `who`, `figure`, `shownBodies`; `drawBodies` takes the bodies to draw); `src/render/view.ts` (the figures, shadows, and rings of `shownBodies` only; `placeOf`, where a body was last drawn). Tests: `tests/figures.test.ts`.
- What they say, F, the foot line: `src/ui/party.ts` (`PARTY_KEYS`, `bubblesOf`, `footOf`, `showParty`, `createSpeech`, `STAY`; no key answers an order); the log's lines: `src/ui/messages.ts` (`toldOf`, `Told`); bound in `src/platform/app.ts` (F, its button, an order dropping to turns, `window.halfShare.placeOf`); `index.html` (`.foot .party`), `src/ui/page.css` (`.said`, `.voices`, `button.answer`).
- Text: `src/content/text/party.ts` (`party.page.*`, `party.answer.*`, `party.foot.*`). Pictures: `scripts/tour.mjs` (the `party-*` pictures in `PICTURES`; walks given again when an order stops them).
- Tests: `tests/party-page.test.ts`.
- FEATURES: [06-party.md](features/06-party.md) ("The party drawn", "The party on the page").

## M0 items 10 and 11. The rules: taking from a flame, the one rule, wounds, endings (2026-12-17)
- Taking from a flame: `src/sim/draw.ts` (`drawable`, `takeFrom`, `Took`); the shrink in the light and its coming back: `src/sim/light.ts` (`flameGives`' `shrunk`, `Flame.shrunk`), `src/sim/flames.ts` (`tickFlames`, `out` with `drawn` and `eaten`), `src/sim/body.ts` (`Item.shrunk`, `Item.taken`). Numbers: `src/content/draw.ts` (`REACH`, `DRAW`, `TAKES`).
- The cast's record (types and empty stubs for the party's packet): `src/sim/cast.ts` (`Cast`, `Spell`, `newCast`, `castLights`, `CastEvent`).
- Creatures as bodies (empty stubs for the creatures' packet): `src/sim/creatures.ts` (`Creature`, `addCreature`, `creatureOf`, `seenCreatures`, `placeCreatures`, `tickCreatures`, `creatureLights`, `CreatureEvent`); `src/content/creatures.ts` (`CreatureKind`, `CREATURES`); `CREATURE_PLACES` in `src/content/body.ts`.
- The one rule and binding: `src/sim/fight.ts` (`strike`, `canStrike`, `Blow`, `Struck`, `stab`, `stabTarget`, `bind`, `bindTarget`, `finishBinding`). Numbers: `src/content/fight.ts` (`FIGHT`, `WEAPONS`, `ARMS`, `HIRELING_ARMS`, `AIMS`, `BIND`, `END`).
- Wounds, down, coming round, death: `src/sim/body.ts` (`hurt` with `by`, `goDown`, `tickBody`, `Body.cold`, `boundAt`, `cameRound`, `tendedBy`, `foe`, `struckBy`, `death`, `Death`, `Wound.by`, `bleedsUnbound`, the `bind` task); `BODY.comesRound`, `BODY.near`, `FEAR.fall` in `src/content/body.ts`. No fear of the dark for a creature: `src/sim/flames.ts` (`tickLight`).
- The endings: `src/sim/end.ts` (`Ending`, `EndingKind`, `Fate`, `atMouth` (either tile of the mouth), `leaving` (what leaving now would be), `leave`, `tickEnd`); `Member.up` in `src/sim/party.ts`.
- Commands, state, the turn: `src/sim/commands.ts` (`stab`, `bind`, `crawl`, `leave`; `canStir`; `hirelingBusy` out cold), `src/sim/state.ts` (`Setup.creatures`, `creatures`, `cast`, `end`, the fight events, `OutCause`), `src/sim/step.ts` (the order; nothing once ended), `src/sim/newGame.ts`; `playBot`'s `opts` in `src/tools/bot.ts`.
- Text: `src/content/text/fight.ts`, `creatures.ts` (the two names), `draw.ts` (the two spell words), `end.ts` (empty), `flames.ts` (drawn out, eaten), registered in `index.ts`.
- Tests: `tests/take.test.ts`, `tests/fight.test.ts`.
- FEATURES: [07-draw.md](features/07-draw.md), [08-fights.md](features/08-fights.md).

## M0 item 11. The creatures, in the sim (2026-12-17)
- Where they live, their turn, what is seen and heard: `src/sim/creatures.ts` (`placeCreatures`, `deadEnds`, `roosts`, `tickCreatures` with `tapperTurn`, `mothTurn`, `sightings`; `creatureLights`; `Creature`'s `home`, `seenBy`, `want`, `circle`, `full`, `light`, `back`, `shy`, `told`). Numbers: `src/content/creatures.ts` (`PLACING`, `TAPPER`, `MOTH`, `FIRST_SIGHT`, `CREATURES.*.flies`).
- Walking with creatures: `src/sim/walk.ts` (`ground`, the terrain rule; `canStep` refusing a tapper's tile; `bodyAt` passing over a moth).
- Text: `src/content/text/creatures.ts` (`creatures.sighted.*`, `creatures.tapping.*`, `creatures.feeding.*`, `creatures.fled`).
- Tests: `tests/creatures.test.ts`; `{ creatures: false }` where creatures would get in the way of a test of something else: `tests/flames.test.ts`, `tests/hireling.test.ts`, `tests/party.test.ts`.
- FEATURES: [08-fights.md](features/08-fights.md) ("The creatures in the sim").

## M0 items 10 and 11. The spells and the party in a fight (2026-12-17)
- Ivaine's spells, her draw, her call: `src/sim/cast.ts` (`wickTurn`, `finishCast`, `spillPower`, `palePower`, `spillHere`, `wayOf`, `castLights`; `Cast.drawing.at`/`power`, `ready`, `tried`, `spark`, her word on a spark). Numbers: `src/content/draw.ts` (`SPILL`, `PALE`, `CAST`, `SHY`). Her call: `src/sim/orders.ts` (`PartyOrder.call`, `openNear`, `mayCall`; only Light! in a fight).
- The party in a fight, binding, the dead, turning home, going up: `src/sim/party.ts` (`danger`, `foesSeen`, `tickFight`, `endFight` with the standoff, `fightTurn`, `closeIn`, `strikeNear`, `carePlan`, `tend`, `waitingForOwn`, `mourn`, `turnHome`, `goUp`, `outside`; `Party.fight`, `watched`, `mourned`, `atMouth`). Numbers: `src/content/party.ts` (`FIGHTING` with `standoff` and `beside`, `TOGETHER`, `HOME`).
- Text: `src/content/text/party.ts` (`party.sight.*`, `.say.clear.*`, `.say.watch.*`, `.call.*`, `.cast.*`, `.say.nothing.*`, `.say.lost`, `.say.spark.*`, `.bind.*`, `.bindYou.*`, `.dead.*`, `.say.turnHome`, `.up.*`), `src/content/text/draw.ts` (`draw.drawing.*`, `draw.cast.*`, `draw.nothing`).
- Tests: `tests/draw.test.ts`, `tests/party-fight.test.ts`.
- FEATURES: [07-draw.md](features/07-draw.md) ("The spells and Ivaine's casting"), [06-party.md](features/06-party.md) ("The party in a fight").

## M0 items 10 and 11. Fights and the draw, on the page (2026-12-17)
- The creatures drawn, wounds, hanging arm and limp, the lunge's nudge, a flame shrunk and leaning, who is drawn (not one gone up): `src/render/bodies.ts` (`tapperLines`, `tapper`, `moth`, `woundAt`, `creatureWoundAt`, `creatureAt`, `staffHead`, `Nudge`, `shownBodies`, `drawBodies`, `flamesAt`); `src/render/glow.ts` (`FlameAt.shrunk`, `drawFlame`).
- The thread, the streak, the ring, the ember, and the layer's lights from `castLights` and `creatureLights`: `src/render/cast.ts` (`castLayerLights`, `castMarks`, `drawRing`, `drawCastGlow`). The blows and the marks in the frame: `src/render/view.ts` (`told`, `nudgesAt`).
- The log: `src/ui/messages.ts` (`toldOf`). The keys and the foot: `src/ui/hands.ts` (`FIGHT_KEYS`, `fightKeysNow`, `wayOut`, `outLine`, `createWayUp`, `woundsOf`, `readout`, `showHands`), `src/ui/party.ts` (`nameOf`, `footOf`, `button`). The ending screen: `src/ui/ending.ts` (`endingOf`, `whereOf`, `waysOn`, `showEnding`). Bound in `src/platform/app.ts` (J, I, the two pushes out at the mouth, crawl, `.` while down, the end); `src/ui/page.css` (`.foot .wounds`, `.ending`).
- Numbers: `src/content/light.ts` (`FIGHT_LOOK`, `CAST_LOOK`). Text: `src/content/text/hands.ts`, `src/content/text/end.ts`.
- Tests: `tests/fight-page.test.ts`; `{ creatures: false }` in `tests/figures.test.ts`.
- FEATURES: [07-draw.md](features/07-draw.md) ("The draw on the page"), [08-fights.md](features/08-fights.md) ("Fights on the page").

## M0 items 10 and 11. The bot and the pictures (2026-12-17)
- The scripted hireling played to the expedition's end, its leaving, the obliging one's binding, and the counts: `src/tools/bot.ts` (`choose`, `goingUp`, `tendWounds`, `tendFlame` taking up a dropped light, `playBot`, `BotRun`, `Whom`, `TEND`); the table: `scripts/bot.ts` (a row a measure, a column a policy). Tests: `tests/bot.test.ts`.
- The pictures of fights and endings, played by the bot in the page: `scripts/tour.mjs` (the fights and endings in `PICTURES`, `sh.play` in `HELPERS`; the ran ending by hand; `GO` given again after a blow and with a light got again).
- FEATURES: [08-fights.md](features/08-fights.md) ("Whole expeditions, measured"), [07-draw.md](features/07-draw.md) ("What it costs, in play"), [06-party.md](features/06-party.md) ("The scripted hireling"), [04-look.md](features/04-look.md) ("Pictures").

## The flame seen from above, the wait keys, no key for an order, the foot's wounds (2026-12-17, 9085873)
- The air each flame feels and its drawing from above: `src/render/bodies.ts` (`flamesAt`: `FlameAt.air` from the draught, the carrying, a draw), `src/render/glow.ts` (`FlameAt.air`, `drawFlame`), `src/render/view.ts` (the air eased per flame), `src/render/air.ts` (`airWayAt`: the way the air runs, worked out once a level; `smokeFrom`: still air spreads, the draught carries). Numbers: `src/content/light.ts` (`FLAME_LOOK.round`, `stream`, `trail`, `ease`).
- The moths kept clear of the tongue and of anyone by the flame: `src/render/bodies.ts` (`fanned`); `FIGHT_LOOK.moth` (`widest`, `tongue`, `near`, `body`).
- Space and `.` and the foot's wait keys: `src/platform/app.ts` (the Space key, a held wait key, the foot following the clock), `src/ui/hands.ts` (`waitKeysNow`, `showHands`'s clock), `src/ui/messages.ts` (`endsAWait`). No key answers an order: `src/ui/party.ts` (`Bubble.order`; `answersOf` gone). The wounds said once, worst first: `src/ui/hands.ts` (`woundList`, `woundsOf`), and on the ending screen `src/ui/ending.ts`. What lies on the floor drawn under whoever stands: `src/render/bodies.ts` (`inDrawOrder`). Nothing said over the end: `src/ui/party.ts` (`bubblesOf`). Text: `src/content/text/hands.ts`.
- Tests: `tests/flame-page.test.ts`; `tests/fight-page.test.ts` (the foot, the wait keys, the end).
- FEATURES: [05-flames.md](features/05-flames.md) ("Flames on the page"), [06-party.md](features/06-party.md) ("The party on the page"), [07-draw.md](features/07-draw.md) ("The draw on the page"), [08-fights.md](features/08-fights.md) ("Fights on the page").

## What is overhead, and nobody standing stock still (2026-12-17, 9085873)
- What hangs from the roof: `src/render/overhead.ts` (`bakeOverhead`, `layOverhead`, `overheadSolid`, `Overhead`, `Pixels`); laid in each frame by `src/render/view.ts` (the `under` mask, `?overhead=` read with core's `makeStore`, `LayerFrame.overhead`); the cap no longer in the ground: `src/render/ground.ts`. The light package's overhead input: `packages/light/src/webgl/layer.ts` (`Overhead`, `LayerFrame.overhead`, the check drawing it white), `shaders.ts` (`highLight`, the third target, the composite).
- The order and the mask: `src/render/bodies.ts` (`inDrawOrder` with what flies last; `drawBodies`' `under`, its `Pen`).
- Idling: `src/render/bodies.ts` (`Idle`, `STILL`, `breathOf`, `idleOf`; `figure`'s `idle`; each look's `gear` by its habit, `Look.hand`).
- Numbers: `src/content/light.ts` (`OVERHEAD`, `IDLE`). Pictures: `renders/overhead.mjs` (throwaway).
- Tests: `tests/overhead.test.ts`, `tests/idle.test.ts`.
- FEATURES: [04-look.md](features/04-look.md) ("What is overhead is drawn overhead", "Nobody stands stock still"); the light package's [FEATURES 2](../../../packages/light/docs/FEATURES.md).

## Going up by walking out (2026-12-17)
- From either tile of the mouth, no key (U is gone): `src/ui/hands.ts` (`wayOut`, `outLine`, `createWayUp`, the way up's button, which says its key: FEATURES 09), `src/platform/app.ts` (a fresh press tells, a second sends `leave`; anything else forgets), `src/sim/end.ts` (`atMouth`, `leaving`), `src/sim/commands.ts` (`leave` on either tile). Text: `fight.out.*` in `src/content/text/fight.ts`, `hands.do.out*`. The tour's ran ending by two real presses (`scripts/tour.mjs`).
- Tests: `tests/fight-page.test.ts` ("the way up").
- FEATURES: [08-fights.md](features/08-fights.md).

## M0 item 12. The screen: the page (2026-12-17)
- The layout, the strips, the clock's words, the pictures' seam: `src/ui/screen.ts` (`layoutOf`, `Layout`, `createScreen`, `Screen`, `Pictures`; the bearer's size is `BEARER_ART`, `src/render/bearer.ts`, a face's `FACE_ART`, `src/render/faces.ts`); `index.html` (`.top`, `.clock`, `.dusk`, `.stack.left` with `.log`, `.stack.right`); `src/ui/page.css` (`.stack`, `.bearer`, `.party`, `.top .clock`, `.settings`, `button.answer.dim|.on`).
- The keys and their buttons: `src/ui/keys.ts` (`DIRS`, `ClockNow`, `KeyAct`, `keyAct`, `Shown`, `Spot`, `keysShown`, `spotOf`); bound in `src/platform/app.ts` (`keyDown`, `keyUp`, a button as a press and a let go, 1 and 2 and the clock's speed, Escape shutting settings, `pointAt` for scripts).
- The captions: `src/ui/hands.ts` (`captionsOf`, `Captions`; the readout gone), `src/ui/party.ts` (`faceWordsOf`; `showParty` and `footOf` gone; `Box`, and `createSpeech`'s `avoid`).
- Settings: `src/ui/settings.ts` (`CAUSES`, `MOTIONS`, `Settings`, `readSettings`, `keepSetting`, `lessMotion`, `dropsFor`, `createSettings`); the drops as causes: `src/ui/messages.ts` (`Drop`, `toldOf`'s `drop`).
- The view: `src/render/view.ts` (`View.lightNow`, `look`, `keepAt`, `pointOf`; `?overhead=` no longer read here).
- Text: `src/content/text/screen.ts` (`screen.*`), `hands.do.swap`.
- Tests: `tests/screen-page.test.ts`; `tests/hands.test.ts`, `tests/fight-page.test.ts`, `tests/party-page.test.ts` updated.
- The runs by pointer and by keys, and the layout check: `scripts/play.mjs` (`npm run play`).
- FEATURES: [09-screen.md](features/09-screen.md).

## M0 item 12. The screen: the pictures (2026-12-18)
- The bearer's picture: `src/render/bearer.ts` (`BEARER_ART`, `BEARER_PARTS`, `Bearer`, `Thing`, `Burning`, `LifeStep`, `Hand`, `Mark`, `Marks`, `drawBearer`; `Pixels` and `show`); what it shows: `src/ui/strips.ts` (`bearerOf`). `src/render/bodies.ts` exports `SKIN`, `BOOT`, `EDGE`, `STEEL`, `COAT`, `HOOD`, `PACK`, `ROLL`, `LOOKS` for it and the faces.
- The party's faces: `src/render/faces.ts` (`FACE_ART`, the set's size, 36 × 36 since the face-maker's eighth round, `Face`, `drawFace`, `facePixels`, `faceRelief` (its `metal`: the steel), `catchlights` (where each open eye catches a light); since the face-maker it puts a face together from parts, below); what each shows, as they are now: `src/ui/strips.ts` (`createFaces`).
- Painted and lit on the page: `src/ui/pictures.ts` (`createPictures`: the `Pictures` the page paints with; `litFace`; `catchlightOf`, the strongest light on someone and its side); the frame's lights from `src/render/view.ts` (`View.frameLights`); wired in `src/platform/app.ts`. The light itself: `lightSprite` in `@html-games/light/webgl` (the light package's [FEATURES 5](../../../packages/light/docs/FEATURES.md)).
- Numbers: `src/content/light.ts` `STRIP_LOOK` (the bearer's, and the faces' `blink`, `glance`, `speak`, `flinch`, `wan`, `sunk`, `foe`), `FACE_LIGHT` (a face's height over the floor standing and down, the eyes' least glint).
- Tests: `tests/strips.test.ts`.
- The pictures of every state: `scripts/screen.mjs` (`npm run screen`, into `renders/screen/`); the layout check's longest wound list: `scripts/play.mjs`.
- FEATURES: [09-screen.md](features/09-screen.md) ("The pictures").

## M0 item 13. The bot and the tour (2026-12-18)
- The bot's six scripted hirelings (obliging, slack, stubborn, deserter, careful, cowardly) and their table: `src/tools/bot.ts`, `scripts/bot.ts` (`npm run bot`); tests `tests/bot.test.ts`.
- The clock's numbers: `src/content/time.ts` (`TIME`: `running`, running's pace, read by `src/platform/app.ts` for the turn clock and a script's turns; `seconds`, a turn's seconds of the Deep's time, read by `src/ui/ending.ts` and the bot).
- The tour: `scripts/tour.mjs` (`npm run tour`, into `renders/tour/` with `list.txt`): `PICTURES` (each a name, seed, what it shows, its set-up, the check that its scene came about, and its close-up), `HELPERS` (`window.sh`: `act`, `walk`, `lit`, `at`, `oblige`, `play`, `mid`, `near`; `sees`, `seenOf`, `torch`, `blows`, `binding`), `GO`, `take` (one picture: its page errors, its scene, its agreement, each a fault naming it). The page held for a picture the same every run: `src/platform/app.ts` (`held`, set by `window.halfShare.still`; `HELD_AT`; the draw's `alpha`, the strips' time, and the spoken lines' time while held).
- Page errors in the page scripts: `openBrowser`'s `missingFiles` in `packages/sound/scripts/browser.mjs` (its [FEATURES 7](../../../packages/sound/docs/FEATURES.md)); `scripts/tour.mjs`, `scripts/screen.mjs` (`take`, `faults`), and `scripts/play.mjs` turn it on, each with the dev server at `appType: 'mpa'`.
- FEATURES: [04-look.md](features/04-look.md) ("Pictures: the tour"), [09-screen.md](features/09-screen.md) ("The pictures"), [06-party.md](features/06-party.md) ("The scripted hireling"), [08-fights.md](features/08-fights.md) ("Whole expeditions, measured").

## The face-maker (first stage, second to fourth rounds, 2026-12-18)
- The machinery: `packages/faces/` (`@html-games/faces`): the parts' format, the head and its one dark line, what a face shows, the pixels, layers (a piece behind or in front), the cut, a piece laid `onto` what is there, a piece drawn for one shape of build (`seams`), tinted inks, an ink leaning `toward` another colour, what an ink `takes` of what is shown on it, the fit rule (by list, by seam, what never goes together, a measure's range and a part's `within`; `refused`), the pick and what a face is whole without (`src/parts.ts`, `make.ts`, `fit.ts`, `pick.ts`); the relief (`src/relief/`); the contact sheets (`src/sheets/`). Its own [CLAUDE.md](../../../packages/faces/CLAUDE.md), [FEATURES](../../../packages/faces/docs/FEATURES.md), [SHEETS](../../../packages/faces/docs/SHEETS.md), and tests.
- The parts: `src/content/faces/aldith.ts` (`ALDITH`, `ALDITH_RECIPE`), `bram.ts`, `ivaine.ts`, `eyes.ts` (`EYES`, the one pair), `facial.ts` (`FACIAL`: stubble, a moustache, a beard, each drawn for each jaw; a moustache and a beard at `layer: 1`, in front of the face, with the hair's front, the cap, and the band), `age.ts` (`AGE`: the marks `sunken cheeks` and `age lines`, each drawn for each jaw), `oval.ts` (`OVAL`, the oval head, and `OVAL_PLAIN`, a plain person on it), `square.ts` (`SQUARE`, `SQUARE_PLAIN`), `hair.ts` (`HAIR`: six heads of hair that are nobody's, `cropped`, `receding`, `bowl`, `curly`, `knot`, `braid`, each in two layers on every crown; the plait in inks of its own), `nose.ts` (`NOSE`: the `button` nose), `heads.ts` (`HEADS`, `CROWNS`, `JAWS`: what a part whole on every head lists; the lean head's jaw is `long`). Each build (five: `lean`, `heavy`, `fine`, `oval`, `square`) is a bare head, whole from the top of its skull to the foot of its neck, with its `slots` (the ears' and `side` among them), its `seams` (`crown`, `jaw`), its `measures` (`eyes apart`, `eyes high`, `mouth high`), and the binding of a bare brow (`BROW_LINEN`); hair and mail lie in two layers (a piece at `layer: -1` behind the head); headgear is its own kind, the `cap` in `bram.ts` and the `band` (laid `onto` what is there) in `ivaine.ts`, beside her `loose` hair; the plain ears are in `bram.ts` beside the bitten; each other part says what it fits (`fits`, or `fitsSeams` for hair, headgear, dress, and facial hair) and what it is never with (`notWith`). The scar's gap in the brow is the scar's `shows.brow`.
- The ninth round's parts (unfinished; 2026-12-19): `src/content/faces/cast.ts` (`CAST`: the kind `cast`, its one part `soft`, a piece and swells for each jaw), `features.ts` (`BROWS.arched`, `MOUTH.bowed`), `eyes.ts` (`lashed`), `hair.ts` (`coronet`, `waves`); the dresses out to the picture's sides in `aldith.ts`, `ivaine.ts`, `bram.ts`. Sheets `17-women`, `17-parts`, `17-cast`, `17-skins`, `18-woman-`.
- The colours, the inks, and the relief's numbers: `src/content/faces/colours.ts` (`RAMPS`: five skins of seven steps, six hair colours, six eye colours, a new one written out a step at a time; `INKS`, in which what lies on skin is a skin step tinted (`on`), stubble a tinted step leaning to the hair's colour (`bristle`), a beard's hair a step of the hair that takes the mouth its own way (`whisker`), and an age line's crease a skin step set into the skin (`crease`); `FaceInk`, `cloth`, `EDGE`, `SHAPE`; `FIGURES`, the three's colours, which `src/render/bodies.ts` draws the figures from).
- The set, the three's recipes, a person from a seed: `src/content/faces/index.ts` (`FACES`, 36 art pixels square, the one place the faces' size is written, with `without`: no hair, headgear, or facial hair is no fault, and their odds in the pick; the marks of age first among the marks; the hair and the nose that are nobody's after the three's in their kinds (`SINCE`); `KINDS`, `THREE`, `OWN` (each build's own person: one of the three, or a plain person on a head drawn since), `fitOf`, `tryOn`, `personFrom`, `KNOCK`, `MARK_ODDS`).
- A face in each state, from its recipe: `src/render/faces.ts` (`Face.look`, `faultsOf`; inside it `Person` (a head at rest and, for one in a band, a head bound with it off), `personOf`, `wornFor`, `write` (which sets a mark's `brow` on after the brows and the facial hair's show of the mouth's name after the mouth, and takes the binding from the cap, else the hair, else the build), `writtenAt`; the pallor and the dead's palettes, with `STRIP_LOOK.wan`, `blanch`, `ashen`, `dead`); the same `facePixels`, `faceRelief`, `catchlights`, `drawFace` as M0 item 12.
- Tests: `tests/three-faces.test.ts` with its record `tests/fixtures/three-faces/` (the three as last recorded, in the ninth round with the dresses out to the picture's sides; taken again only on the user's word), `tests/made-faces.test.ts` (the heads: five builds, the oval and the square each by its shape; a head with no hair, layers, headgear, facial hair, age as marks, the bare heads and the thick brows, the fit and seam tables, the measures, the colours, the pick and its count, every made face whole), `tests/hair-nose.test.ts` (the six heads of hair and the button nose: what each is, each hair an outline of its own on every head), `tests/face-measures.ts` (the measures it shares with `tests/strips.test.ts`).
- The sheets: `scripts/faces.ts` (`npm run faces -w half-a-share`, into `renders/faces/` with `list.txt`: `1-` the three, `2-seeds`, `3-<kind>`, `4-made-`, `5-bare`, `6-<colour>`, `7-measures`, `8-bald`, `9-skins`, `10-headgear`, `11-facial-hair` and its `-relief`, `11-colours-<degree>`, `12-bearded`, `12-moustached`, `13-age` and its `-relief`, `13-old`, `14-heads`, `15-hair` and its `-relief`, `15-hair-colours`, `15-hair-played`, `16-noses` and its `-relief`).
- The face desk: `face-desk.html`, `src/faceDesk.ts` (the page and its entry: the game's faces on `@html-games/faces/desk`; in the build and the public site, linked from nowhere; `desk` in the console is the model); `src/ui/desk.ts` (`FACE_DESK`, the desk's content: `FACES`, the three, `personFrom`, the four ways a state varies, drawn by `facePixels`, `faceRelief`, and `lightFace`, lit in a 23 × 23 room of the game's floor walled in rock); `scripts/desk.mjs` (`npm run desk`, pictures into `renders/desk/` with `list.txt`); `tests/face-desk.test.ts`.
- FEATURES: [10-faces.md](features/10-faces.md); [09-screen.md](features/09-screen.md) ("The pictures") for what a face shows.
