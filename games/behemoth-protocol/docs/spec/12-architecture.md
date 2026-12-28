# 12. Architecture sketch

Part of the design spec; the index is [SPEC.md](../SPEC.md).

*Corrected against the source on Dec 22, 2026 (0.34.0). The first sketch named files that were never made; what it planned and isn't built is listed at the end of this part.*

Four pages, each with its own entry: `index.html` → `src/main.ts` (the game); `sound.html` → `src/soundDesk.ts` (the sound desk); `soundcheck.html` → `src/soundCheck.ts` (the sound check); `pictures.html` → `src/pictureDesk.ts` (the picture desk; dev server only, not in the build).

```
src/
  main.ts           # the game's start: the page's address read once into its setup, then the start-up steps, the light, the sound's contexts, Phaser, the scenes
  config.ts         # the page's setup (`pageSetup`: the table's record and what is made of it, built once from the address main.ts reads), the functions of the record
                    #   (`recipeFrom`, `loadoutFrom`, …, for the setup and for whatever has params of its own), the resolution, the battle's layout on the screen
  params.ts         # every URL param declared once (`PARAM_DEFS`): each row's builder control (or none: `dev`, `terrain`) and its parse, the value's type; the mission builder draws them.
                    #   Imports only `content/`, `sim/`, and urlParams.ts: the looks' and the baked voices' lists are named (`selectFrom`) and made by the builder, the music reads to a piece's id
  urlParams.ts      # the rows' machinery: a row's shape, reading one or the whole table, the common kinds of parse; names nothing of the game's
  viewTransform.ts  # how the battle sits on the screen (sim +x is screen up): render, input, and the sound's left and right
  version.ts        # the build's version stamp
  content/          # typed data tables; imports only itself
    tuning.ts         # every game-wide knob
    weapons.ts  enemies.ts  behaviors.ts  chassis.ts  hulls/  addons.ts  trailer.ts  upgrades.ts
    terrain.ts  biomes.ts  structures.ts  obstacles.ts  conditions.ts  approaches.ts  trainCars.ts
    modes.ts  directives.ts  doctrines.ts  difficulties.ts  depot.ts  mapEvents.ts  callsigns.ts
    commendations.ts  recognition.ts  trials.ts      # the service record and field trials
    botStyles.ts  botPolicy.ts                       # the playtest bots' styles, as data
    sound.ts          # the sound's choices by name, for the URL params: the pieces' ids, the output buffers, the sample rates asked for
  sim/              # pure TS: no Phaser, no package, no clock, no browser. Two things live here:
    # 1. the battle: one `World` (world.ts) and `stepWorld`, which calls each system's step in a fixed order
    world.ts          # the battle's whole state, `createWorld`, `stepWorld`
    loop.ts  rng.ts  math.ts  events.ts  entities.ts  frame.ts  damageLevel.ts
    behemoth.ts  strider.ts   # the hull: components, damage, mass, power and the capacitor, movement, turrets; a hull on legs
    weapons.ts  projectiles.ts  arc.ts  rail.ts  laser.ts  emp.ts  fire.ts  pools.ts  spills.ts  detonation.ts
    collision.ts  terrain.ts  hazards.ts  concealment.ts  conditions.ts  lightning.ts
    terrain/          # the terrain; terrain.ts above is its one door (it only re-exports), and the files here import each other directly:
      grid.ts           # the live grid, `Terrain`: chunks generated ahead and dropped behind, queries, damage, salvage drops, blasts
      tile.ts  recipe.ts  draws.ts   # what a tile is (`stopsShots`, `LINK`, `BEND`); the recipe and `Resolved`; the seeded draws and salts the pieces share
      features.ts       # a chunk's features (forests, towns, rock, fields, works, defenses, roads) and the cache of each chunk's features and river
      featurePaint.ts   # what each kind of feature paints over a cell, and its art
      roads.ts  settlements.ts  fortress.ts   # country roads; villages, towns, the city and its boulevard, farmyards; a Breach fortress
      lane.ts  railLine.ts  rivers.ts         # the guaranteed lane; an armored train's line; rivers, their crossings, and their approaches
      chunk.ts          # a chunk's painting: `paintColumn`, dead ends filled, `generateChunk`, art and links
    enemies.ts  ai/   # a unit's step, and behaviors as reusable pieces (ai/index.ts dispatches by `BehaviorDef.kind`; ai/nav.ts)
    unitKinds.ts      # the unit kinds' table: a row a kind, what each answers as a unit is bought, stepped, hit, run down, destroyed, counted, hidden, and kept clear of, in the order they are asked
    encounter.ts  spawner.ts  objective.ts  lastStand.ts  chaser.ts  civilians.ts
    sappers.ts  jumpTroops.ts  apc.ts  regiment.ts  command.ts  radar.ts  mask.ts  shield.ts  trapdoor.ts  bomb.ts  ecm.ts   # one unit kind or device each
    train.ts  trainCars.ts  sidings.ts  monolith.ts  trailer.ts  drones.ts  salvage.ts
    dev.ts            # the dev console's levers on a world
    # 2. the run between battles
    run.ts  sectorMap.ts  depot.ts  upgrades.ts  mapEvents.ts  endless.ts  survivors.ts
    record.ts  trials.ts  scores.ts                  # the service record's rules, field trials, the score
    practice.ts  battleSetup.ts                      # a practice run's hull and battle, from the URL params as plain values
  save/             # versioned JSON through `gameStore()` (store.ts, the core package's store), one file a save:
                    #   runSave.ts (version 18), scores.ts, discoveries.ts, record.ts (and the `locksOpen` key), endless.ts, survivors.ts
  input/            # controls.ts (keys and mouse to a `PlayerCommand`), gamepad.ts, pad*.ts, listScroll.ts;
                    #   and the bots: demoBot.ts and bot/drive.ts (the autopilot in battle), botRun.ts (map, depot, events), botSwitch.ts
  audio/            # procedural Web Audio on `@html-games/sound`: cues.ts (pure: events → placed cues), synth.ts (recipes, loops),
                    #   battleAudio.ts (a battle's sound), context.ts (the contexts and the slow-machine tier), mute.ts, random.ts,
                    #   music/ (scores, the orchestra and its tables, heat, pace, duck, the bake, offline render),
                    #   desk.ts and deskSession.ts (the sound desk's content), soundCheck.ts, soundBench.ts, probe.ts, smallTimings.ts
  render/           # Phaser views of the sim, a folder by what a file is (since cleanup step 7b); a new file goes in the folder of its kind:
    views/            # the views of things in the battle, one a kind of thing drawn: unitViews.ts, trainView.ts, monolithView.ts, terrainView.ts, …View.ts, laserLanes.ts;
                      #   kindDraws.ts, the unit kinds as drawn: a row a kind that draws in a way of its own, keyed by the sim's kind names, which unitViews.ts asks;
                      #   and the terrain view's ground.ts, softEdges.ts, and tileFrames.ts (the tiles' frame names, read too by the lit terrain and the light pilot)
    hulls/            # each hull's battle view; compositor.ts (the pieces every hull's view is made of) and gunRig.ts are their shared pieces
    hud/              # the battle's HUD and its colours: hud.ts, hudSchematic.ts, progressBar.ts, trainStrip.ts, threatIndicators.ts, cutaway.ts (a part's integrity as a colour)
    text/             # screen text: uiText.ts, textLayout.ts, pixelFont.ts, recordLayout.ts (the service record's screen as text and numbers)
    effects/          # what a battle throws up that is not a thing in it: effects.ts, flameField.ts, flameLayer.ts, smokeShade.ts, statusFx.ts, weatherView.ts,
                      #   bolt.ts and pinnedLines.ts (lightning and point-defense lines), railWake.ts; and eventEffects.ts, what each sim event draws:
                      #   a table by event type, and the list of the types that draw nothing
    lit/              # the lit pictures (colour and height): one module a family (family.ts, families.ts, index.ts), heights/, hulls/, terrain/,
                      #   once.ts (lit once, for quality off and the screens outside the battle), desk.ts (the picture desk's content)
    light/            # the battle's light on `@html-games/light/webgl`'s open layer: pilot.ts (the layer and a battle's frame), lights.ts, fires.ts,
                      #   lamps.ts, streets.ts, windows.ts, searchlights.ts, pools.ts, heights.ts, fade.ts, order.ts, drawn.ts,
                      #   rate.ts (the rate's counts and line, on `@html-games/light/machine`'s clock and choice);
                      #   and the page's light: lightSwitch.ts and lightChoice.ts (the pilot, the quality, the start's check, on `@html-games/light/machine`:
                      #   the renderer's name, the software test, the timed probe, the choice; the game's limit and words), litBuildings.ts, streetLamps.ts,
                      #   searchLamps.ts (the follower that moves the searchlights' beams), searchlightView.ts
    depotProfile/     # the depot's exploded view
    oldPictures/      # what is left of the old pictures since stage 3's section 12: placeholder.ts, tileArt.ts, structureArt.ts, monolithArt.ts, mapArt.ts.
                      #   placeholder.ts, monolithArt.ts, and structureArt.ts are tables the lit pictures and the views read (sizes, pivots, places; structureArt.ts's
                      #   shadeOf); tileArt.ts lays out the terrain sheets' frames (lookSheets) with nothing drawn in them; the two old pictures still painted are
                      #   mapArt.ts's sector map icons and placeholder.ts's patrol boat and gunboat, with the effects' motes and marks and the two empty heat masks.
                      #   Cleanup step 7b listed painter.ts and views/tileFrames.ts among the old pictures; both are read by what stays, so they were kept out (painter.ts at the top; tileFrames.ts in views/, by the terrain view)
    palette.ts  interp.ts  reveal.ts  looks.ts  painter.ts   # at the top, as each is read across the folders: every layer's colours; the frame's interpolation
                      #   (every view); how much of a unit the dark shows (the views, the effects, and the lights); a battle's look (the lit pictures, the map's icons,
                      #   the views, the dev console, the picture desk; named in the layers table); the pixel-plotting helper (the map's icons, the boats, the effects'
                      #   motes, what a hull's `textures` paints, the pixel font, the rail wake's canvas)
  scenes/           # Phaser scenes: Boot, Title, Map, TopDownBattle (and DemoBattle, the title's preview), Depot, Event, Summary, Record, TerrainPreview;
                    #   page.ts (the page's setup, where the scenes find it and hand it on), flow.ts (scene to scene, and the saves at node boundaries), demo.ts, record.ts, recordHooks.ts, battleBanner.ts (what the battle's banner and status line say, and when; pure),
                    #   endless.ts, phrase.ts, screen.ts
  startup/          # the start-up screen: steps.ts (pure), screen.ts, warm.ts (the shaders linked under it)
  dev/              # console.ts, builder.ts and scenario.ts (the mission builder), tweaks.ts, textAudit.ts: on the page, with `?dev`;
                    #   bench.ts, runBench.ts, endlessBench.ts, weaponLab.ts, playtestTurns.ts: run by scripts/, never on the page
  perf/             # `?perf`: tour.ts (a chunk of its own, fetched only then), report.ts
scripts/            # Node: benches, the playtest, the text audit, the profile, the light's tables and screenshots, the music's render and exchange;
                    #   phaser-stand-in.mjs: the Phaser a script hands `loadGame` (`@html-games/tools`) to load `src/` in Node
band/               # the orchestra in C++ for the sound package's DAW plugin
tests/              # by the same folders as src/, plus layers.test.ts; helpers that aren't tests: sim/trainHelpers.ts, render/nightMeasure.ts, render/lit/support.ts
```

- **The layers** are checked by `tests/layers.test.ts`, and its `LAYERS` table is the rule, with a row for every folder of `src/` and every file at its top (a new one without a row fails the test): `content/` imports only itself; `sim/` only itself and `content/`, with no package, clock, browser API, or `Math.random`; `save/` reads `sim/` and `content/`; `audio/`, `input/`, and `render/` read `sim/`, `content/`, `config.ts`, and `viewTransform.ts`, plus `audio/` → `save/` (mute's setting) and `render/` → `input/gamepad` (the HUD's key names). `params.ts` reads only `content/`, `sim/apc`, and `urlParams.ts`; `config.ts` only `content/`, three files of `sim/` (types), and `params.ts`; `urlParams.ts`, `viewTransform.ts`, and `version.ts` nothing; so what reads `config.ts` reaches nothing else through it. The rest are written to what they read, a folder whole or by its files where only one to three are reached: `scenes/` (the sim, the content, the saves, `render/`, `input/`, `config.ts`, `viewTransform.ts`, `version.ts`, and two files each of `audio/` and `startup/`; not the params table, which the scenes read through the page's setup), `dev/` (the sim, the content, the table, `render/`, and named files of `input/`, `scenes/`, `save/`, and `audio/`), `perf/`, `startup/` (only `config.ts`, for the type `FirstScreen`), `main.ts`, and the pages of their own. A second check in that test, `ADDRESS`, says for every part whether it may read an address: nothing names the page's `location` but `main.ts` (once, into the page's setup), `config.ts` (`RESOLUTION`), the terrain preview, the mission builder, the dev console's reloads, and the picture desk's and the sound check's pages; the params table's readers (`paramValue`, `paramValues`, `pageSetup`, `pageParams`, `isPractice`) and `URLSearchParams` besides those only in `params.ts`, `urlParams.ts`, `scenes/page.ts` (which holds the setup), and the builder's model (`dev/scenario.ts`); each named with its reason, and a line goes when its file no longer reads one.
- **The battle is plain data and step functions:** one `World` object, entities as plain records (`sim/entities.ts`), and `stepWorld` calling each system in a fixed order. A unit kind with rules of its own is an optional block on its `EnemyDef` (`sappers`, `jump`, `apc`, `regiment`, `laser`, `trapdoor`, `masked`, `bomb`, `radar`, `command`, `shield`), a file in `sim/` that holds its rules, and a row in one table (`UNIT_KINDS`, `sim/unitKinds.ts`) of what it answers when shared code asks. The file that buys, steps, and destroys a unit (`sim/enemies.ts`: `spawnEnemy`, `stepEnemies` and its `moveEnemy`, `destroyEnemy`), the landing of a hit and the field trial's kill it may count (`damageEnemy`, `sim/projectiles.ts`), the helper that says a unit is out of reach (`sealed`, `sim/entities.ts`), a unit run down (`crushUnder`, `sim/collision.ts`), the reactor's detonation (`detonate`, `sim/detonation.ts`), an EMP on Auto weighing a pulse (`pulseWorth`, `sim/emp.ts`), a unit's threat and the live enemies' (`unitThreat`, `liveThreat`, `sim/spawner.ts`), whether a unit is hidden (`concealed`, `sim/concealment.ts`), and whom a unit keeps clear of (`separation`, `sim/ai/nav.ts`) ask through the table, in the rows' order, and test no block themselves: a unit's own kinds for a question about that unit, and every kind for what one gives the units round it (a jeep's reload pace, a radar's aid to a gun, a ride on an APC's deck) or sets in the way of the hull's fire (a shield's plate, asked by its rounds, its laser, and its slugs). The units' view asks a table of the drawing side's own, keyed by the same names (`KIND_DRAWS`, `render/views/kindDraws.ts`; a kind that draws as any unit does is a line of `DRAWN_AS_ANY` beside it, and the typecheck holds the two to the kinds), and tests no block either. The autopilot, the dev console's levers, the command jeep's own view, and a kind's own behavior (`sim/ai/`) still test the block where they stand. **A new optional field of `EnemyDef` is a row there or a line in its not-a-kind list (`NOT_A_KIND`), and the typecheck fails until it is one.** A kind's per-unit state is one optional block on a unit's memory (`AiMemory`, `sim/entities.ts`: `trapdoor`, `mask`, `jump`, `sap`, `apc`, `regiment`, `bomb`, `radar`; the type of each of the four newer ones is declared beside the kind's rules, in its own file), on units of the kind only and not there until the kind's own code first writes to it; the rest of the memory is what any unit may have: the behaviors' state, what the common rules keep, and the few fields a kind shares with something else or sets on another unit. How a unit moves is its behavior, a piece picked by `BehaviorDef.kind` from one table (`STEPS`, `sim/ai/index.ts`). No ECS library.
- **A frame** (`TopDownBattleScene.update`): input to a `PlayerCommand` (or a bot's, `input/botSwitch.ts`); whole sim steps by `frameSteps` (the core package; 60 Hz, at most 5 a frame), the leftover fraction kept for drawing between steps (`render/interp.ts`); then the sound (`audio/cues.ts` through `BattleAudio`), the scene's own `handleEvents` (the service record; then for each event its banner call asked of `scenes/battleBanner.ts`, the scene's own bookkeeping, and what it draws, by the table in `render/effects/eventEffects.ts`), the views, the light, and the HUD. **A new event type gets a handler in that table or a line in its draws-nothing list: the two cover `SimEvent['type']`, and the typecheck fails until they do.** **The sim appends to `World.events` and the scene empties it** in `handleEvents`, once every event has been walked; every reader that frame sees the same list.
- Saves happen only at node boundaries (no mid-battle saves in v1).
- **Sketched here first and not built:** weapon modifiers and elite variants (`modifiers.ts`, `weaponMods.ts`, `elites.ts`; §6.1, §7.2), a profile save with Protocol (NG+) levels (`progression.ts`, `protocolLevels.ts`; the service record, §9.1, holds the unlocks that are built), a side-on battle scene, and Profile and RunSetup scenes (the title does the run's setup). Named differently than sketched: power is in `sim/behemoth.ts`, the modes in `content/modes.ts` and `sim/objective.ts`, events in `mapEvents.ts`, the HUD in `render/hud/hud.ts` and `render/hud/hudSchematic.ts`.

## Playtest bots
*The user's request (Dec 9, 2026; §15 "Playtest bots (Dec 9)"): "train the bot to play each hull based on it's strength and avoid the back and forth weaving. I will need capable playtest bots now that we have different hull types for correctly balancing the game. I would also like to add support to the dev panel to view the game played by bots of different configurations."*

The autopilot that drives the title's preview is also the playtest tool, and balance is read from its numbers, so it has to play each hull well enough that a loss says something about the hull.
- **A bot is a configuration:** a hull, a loadout, and a **play style** (the user's call). The hull and loadout are whatever the run or battle is set up with.
- **Play styles** are data, one table (weights and thresholds, no code of their own): **cautious** (weighs ground and incoming fire more, brakes sooner, fights from reach, keeps its weak side away, drives for the extraction; at the depot repairs first and keeps a reserve), **standard** (the middle; the title's preview and the default), **aggressive** (the straight line, surges, closes with and rams what its hull can crush, goes for objectives and salvage; at the depot buys guns and upgrades first and repairs to a floor). The three must differ measurably. *The styles were my call; approved by the user after watching them (Dec 13, 2026).*
- **Each hull is played as what it is,** read from the hull's data (its drive, what it can and can't crush, its arcs, its turrets and their bindings, its bays, its armor by side), never from its id: a new hull is played by what its data says. The Lance turns onto what is worth its casemate gun and lets its side guns take what is already in their arcs; the Strider walks over what it can and keeps its legs out of what hurts them; the Skimmer never drives into what it can't crush, uses water, ice, and minefields as roads, and plans for its slide; the Dreadnought drives through what it flattens and leaves its stern to an Auto turret; the Carrier fights at its drones' reach.
- **It holds a line.** Steering reversals a minute at or under 4 on the turreted hulls and 6 on the Lance, with no hull the worse for it. *The targets were mine; approved with the styles.* As built: 0.6 to 2.6 on the turreted hulls and 3.3 on the Lance (it was 4.8 to 15). Only the cautious style weighs incoming fire when it picks its line: the same weight on the standard style measured worse and brought the weaving back, so standard turns its front to the guns that matter instead of moving off its line.
- **It plays the whole run:** the map, depots (repair, rearm, buy, fit, bind, by its style's policy, through the game's own actions, prices, and limits), and events. A run by a bot is deterministic for its seed, hull, style, and settings (the user's call: the bots spend at depots).
- **It reads only what a player could see,** as the autopilot always has, and plays by the sim's rules: no rule of its own.
- **It plays like someone at the controls** (the user's playtest of the bots, Dec 12, 2026; §15 "Playtest bots: three notes (Dec 12)"). **It fires a trigger when the turret guns on it are on the target:** a turret's guns fire along the turret wherever the cursor is, so it holds the trigger until the turret has come round. **A tracked hull keeps out of deep water:** it goes for a ford or a bridge it can reach, and fords only where there is no crossing in sight. **It spends what it earns:** its upgrade lists run through the whole hull, and when a hull at its rated load is too heavy for an upgrade it buys Load on the drive first, to make room. *The numbers and the lists' order are mine, provisional.*
- **In a Pursuit** (§4.4; Dec 13, 2026, mine, provisional) it keeps its lead, read as the HUD shows it, in seconds of the hull's own cruise: each style has a margin under which it surges (holding cruise only into what it would pay for) and a narrower one under which it surges into anything (cautious 6 and 2 s, standard 4 and 1, aggressive 2.5 and 0.5). The command post is its first target, and a hull with nothing that could shoot it steers onto it and plows it.
- **Watching one** (dev mode): the mission builder's Bot control and `?bot=<style>` put a bot at the controls of whatever is launched, on the real page; the dev console hands the controls over and takes them back mid-battle; the screen says a bot is driving.
- **Measuring:** the bench plays battles and whole runs, headless, every hull under any style, and reports them side by side. Results are reported, never targeted, and no content or tuning number is moved to make a bot look better: what a bot can't play round is the balance work the tool exists to show.

