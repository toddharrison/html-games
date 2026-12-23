# Cleanup: the architecture review of Dec 22, 2026, step by step

The user asked for a review of Behemoth's code architecture and its documented architecture (Dec 22, 2026): "correct where the docs are wrong since you use that for orchestrating. let's look where this can be made better, more organized, follow better patterns, more performant, etc. and where pieces should be moved off to the common libraries". This file is what the review found and the steps it proposes that are still to do (seven at first, numbered 1 to 7, with a step 0 for the docs that were wrong; the second half of 4, and 5 to 7, are left). **He clears the context between steps and points a fresh session at one step here.** Each step's section stands on its own.

Reviewed at 0.34.0 (`0f5436a`). Numbers below were measured then; the commands that measure them again are at the end. Paths are relative to `games/behemoth-protocol/` unless they start with `packages/` or name the repo root.

## How to use this file

1. Read "Rules for every step", then the one step he names. Nothing else here is needed for it.
2. Check the step's facts still hold (the code moves; "Measuring again" has the commands).
3. Build it with the `orchestrate` skill in the small sections the step lists, **stopping after each for his go** (his rule for orchestrated builds). A docs-only section can be done directly.
4. **A step is removed from this file when it is completed** (the user, Dec 22: "remove steps from cleanup.md as they are completed"): its row in the table below and its whole section go, and what was built goes into `docs/features/01-code-health.md` "The architecture review's cleanup" (the game's rule for finished work). A finished section of a step still open goes the same way: its record to that entry, its text out of the step here, so this file only holds what is left. A step's number is kept (step 3 stays step 3).
5. When every step is done or declined, delete this file and its line in `docs/TODO.md`.

## Status

Done and removed from this file (FEATURES §1 "The architecture review's cleanup"): step 0, the docs that were wrong; step 1, the session docs slimmed (1a to 1c and the first section of 1d built; the rest closed unbuilt on his word, Dec 23: "move on to step 2. clear out the rest of step 1"; what it left over the size rules is in that entry's Limits, and its open calls are a task in `docs/TODO.md` "Code health"); step 2, the battle scene split (Dec 23: 2a, what the battle's banner says, in `src/scenes/battleBanner.ts`; 2b with 2c in it, what each sim event draws, a table by event type in `src/render/eventEffects.ts`, and every event type ruled on; the scene 1,978 lines to 1,226; his played battle on it is asked for in `docs/PLAYTEST.md`); step 3, the URL params as one table parsed once (Dec 23: 3a, every row of the params table carries its parse; 3b, the page's address read once into one setup and handed down, and the 76 `…FromUrl` doors gone; 3c, `params.ts`, `config.ts`, and `urlParams.ts` import only `content/`, `sim/`, and each other, `?music` reads to a piece's id, and the layers test has a row for every folder and top-level file of `src/`; his practice links on all three are asked for in `docs/PLAYTEST.md`); step 4a, the tools package with the browser moved (Dec 23: `packages/tools`, `@html-games/tools`, holds the headless browser, `sleep`, and `serve`, and every script in the repo takes them from it).

| # | Step | Touches | Risk | State |
|---|---|---|---|---|
| 4 | A tools package | `packages/tools`, Behemoth's `scripts/` | low | 4a built (Dec 23); 4b not started |
| 5 | The slow-machine lessons into the light package | `packages/light`, `render/` | low | not started |
| 6 | Unit kinds as one table of hooks | `sim/`, `render/unitViews.ts` | **the highest here** | not started |
| 7 | `sim/terrain.ts` split, `render/` regrouped | `sim/`, `render/`, imports everywhere | low, wide | not started; waits on the old pictures' removal for its second half |

The order is the order recommended: 6 is last because it is the one that can change what a battle does.

## Rules for every step

- **Nothing in play changes.** Every step is a restructuring. No number in `content/` moves, no save changes shape or key, no seeded battle draws differently. A step that finds a bug writes it in `docs/TODO.md` "Known bugs and gaps" and leaves it.
- **The gates, each step:** root `npm run typecheck`; `npm test -w behemoth-protocol` (3,687 tests after step 3c; a step that touches a package or another game's scripts runs the root `npm test`, 8,439 tests after step 4a; on a busy machine rerun timeouts with `--maxWorkers=3`); `npm run build`; `npm run smoke` at the root. After anything that touches screen text, `npm run audit:text`.
- **For a step that touches `sim/` (6, 7):** the autopilot bench before and after, the same seeds, **every row identical** (`npm run bench`; FEATURES §1 "Autopilot bench"). That, with the seeded tests, is the proof that no draw moved. The CI runner is x64 and plays seeded battles differently from this Mac: "identical here" is the claim, and the deploy's test run is the second check.
- **No headless screenshot tours unless he asks.** After any headless run, `pgrep -fl chrome-headless-shell` shows none.
- **Leave changes uncommitted**; no version bump (a restructuring is not a release).
- **The layers table** (`tests/layers.test.ts` `LAYERS`) is changed on purpose and only where a step says so. Since step 3c it covers all of `src/`: a new folder or top-level file needs a row in `LAYERS` and a line in `ADDRESS` (`{}` if it reads no address) before the test passes, and a file that starts or stops reading the page's address changes `ADDRESS`.
- **Docs follow the code in the same change:** SPEC §12 ([spec/12-architecture.md](spec/12-architecture.md)) is the map of the source, corrected on Dec 22; a step that moves or renames files updates it, `CLAUDE.md`, and every `docs/features/` pointer to the old path (grep for the file's name).
- **The orchestra's second copy** (`band/Band.cpp`) is not touched by any step here.

## What was found sound (not to be reopened)

- **The sim's purity and the layers test.** `content/` and `sim/` import no package, clock, or browser API, and a test says so.
- **Seeded randomness with a stream a subsystem** (`World.rng`, `droneRng`, `ecmRng`, `fireRng`, `rareRng`, `regimentRng`): a battle without a feature draws as it did before the feature.
- **Content as typed tables**, tuning in one file, behaviors picked from one table (`STEPS`, `sim/ai/index.ts`).
- **`audio/cues.ts`**: sim events to placed cues as a pure, tested function. Step 2 copied this shape (`render/eventEffects.ts`).
- **The URL params declared once** (`PARAM_DEFS`) with the mission builder drawn from them, parsed by their own rows and read once into the page's setup (step 3, done).
- **Performance work done by measuring first** (`npm run profile`, `?perf`, the baseline). See "Not recommended".

---

## Step 4. A tools package (4a is built; 4b is left)

**Built, Dec 23 (4a; its record is FEATURES §1 "The architecture review's cleanup", "Step 4a").** `packages/tools` (`@html-games/tools`) holds the headless browser (`openBrowser`, `findShell`), `sleep`, and `serve`, moved word for word from the sound package, with a test that a browser is gone however its script ends. Every script that took them from the sound package takes them from there, and the rules that named the old path name the new one.

**Why (what is left).** Behemoth's scripts paste what the package should hold:

- **Ten paste a Phaser stand-in** (a `phaser-stub` so render code loads in Node), and the copies differ: four lack `FilterMode` and `Scenes.Events`, and two lack `GameObjects.Image`. One fuller stand-in could change what a script does where code tests for a name, so only a before and after of each script's output proves the swap.
- **Six paste the same markdown table printer** (the review counted seven). A second, plain-text padded table is pasted twice (`scripts/fire-light-cost.mjs`, `scripts/battle-light-cost.mjs`).
- **15 of the 21 scripts start a Vite server themselves** (`createServer`), most to load the game's TypeScript in Node.

**What to do (4b).**
- **The package gains a Node loader for a game's TypeScript** (Vite's `ssrLoadModule` with stand-ins for what can't load in Node, the stand-ins the game's to give: the package names no engine) **and the markdown table printer**, in its one entry beside the browser.
- **Behemoth's scripts take them from the package:** the ten pasted stand-ins become one file in the game's `scripts/` (it names Phaser's shapes, so it is the game's); the six printers become the package's; `text-audit.mjs` goes onto `serve`.
- **The lead's rulings, made with 4a (Dec 23):** the bench family (`bench`, `run-bench`, `weapon-lab`) moves to the loader only if its cheap seeded runs print the same before and after, wall-clock figures aside, since the bench is the proof tool for steps 6 and 7; the plain-text table moves only if it prints the same characters; `playtest.mjs` keeps its own server (it serves a page and loads modules from the same server, which neither `serve` nor the loader does alone); `tests/render/nightMeasure.ts` stays where it is (six scripts and two tests load it, and `tests/` is where it is typechecked).
- **The docs follow** (4c's remainder): the package's `CLAUDE.md` and FEATURES for the loader and the printer, the root `CLAUDE.md`'s line for the package, and this step out of this file.

**What must not change.** Every script's output. No other game's scripts (their pasted servers are listed under "Small things found").

**Not in this step.** A shared tour or screenshot harness (the five `tour.mjs` are 210 to 1,250 lines and each is its game's); the text audit as a package (it is Phaser's and this game's); `botPool.ts` in Deadhead and Results May Vary (two near-copies, another game's business).

**The brief is written.** The lead cut 4b as one packet when it planned 4a; the requirements and the brief are kept at `~/.claude/projects/-Users-todd-Projects-html-games/behemoth-cleanup/step4/` (`requirements.md`, `briefs/4b-loader-and-printer.md`). A fresh session dispatches one `implementer` on that brief after checking it against the code as it then is; no new lead is needed unless the scripts have moved.

**Proof.** The gates; each changed script run before and after by its builder with the outputs equal (every line that differs listed: several print timings); `npm run lit:night` and `npm run audit:text` printing what they print today. The counts: `grep -l "CanvasTexture" scripts/*.mjs` lists one file, the stand-in; `grep -c "'---'" scripts/*.mjs | grep -v ':0$'` prints nothing; `grep -l createServer scripts/*.mjs` lists only the servers left alone, each with its reason. Then `pgrep -fl chrome-headless-shell` showing none.

---

## Step 5. The slow-machine lessons into the light package

**Why.** The performance work of Dec 21 and 22 learned three things about drawing with `@html-games/light` on other people's machines, and they are written in this game alone:

- **A browser drawing in software ruins the light** (19 fps against 59 with it off, in the baseline). `render/lightChoice.ts` (110 lines, pure): `isSoftware(renderer)`, `chooseLight` (software, a light too slow on this machine, or no WebGL2 starts at off, and says why), the words for the title.
- **Reading the machine:** `render/lightProbe.ts` (42 lines): `rendererOf(gl)` (the renderer's name where the browser gives it), `probeLight` (the light worked once and waited for, timed).
- **Firefox makes the page wait for the card when the light's canvas is handed over in the frame it was drawn** (about a third of the light's cost on the M1). `render/light/rate.ts` (115 lines, pure): `chooseRate` and `LightClock`, the light shown a frame late or every other frame, never a frame without a picture.

Half a Share draws with the same package (`createLightLayer`, `games/half-a-share/src/render/view.ts`) and has none of this; it is public with an in-development notice.

**What these three depend on today:** types from `config.ts` (`Quality`, `LightCause`, `LightRate`, `LightRateCheck`, `LightLook`), two knobs from `content/tuning.ts` (`LIGHT.tooSlow`, `LIGHT.slowHandOver`), and `probeLight` on the open layer's `OpenLayer` and `OpenFrame`. `render/lightSwitch.ts` (204 lines) is the page's own state (the pilot, the quality, Phaser's textures) and stays in the game.

**What to do.**
- **Into `@html-games/light/webgl`** (or an entry beside it, the lead's call): the renderer's name and the software test; a timed probe that works for either layer; the choice of a starting quality from what was found and a limit the game gives; the rate's choice and its clock. The limits, the qualities' names, and every word shown stay the game's, passed in.
- **Behemoth calls the package's** and keeps `lightSwitch.ts`, its `?quality`, `?lightcheck`, `?lightrate` params, the title's notice, and `?perf`'s lines.
- **Half a Share is not changed here.** Its docs get one line saying the package now has the check, and its light meets the same machines. Using it there is its own piece of work, on his word (the root `CLAUDE.md` puts his direction on what that game is before more building).
- The package's docs: a FEATURES entry and the two findings in its `CLAUDE.md` as rules of thumb (software rendering, the hand-over in Firefox), with the numbers and where they came from.

**What must not change.** What Behemoth chooses at the start on any machine, what it says, and when it shows the light a frame late; `tests/render/lightChoice.test.ts`, `lightRate.test.ts`, and `tests/dev/lightParams.test.ts` keep what they assert (those that test the moved code move with it into the package, pinned as literals: a package never imports from a game).

**Depends on.** Nothing now: step 3, which touched the same types in `config.ts`, is done. Those types come from constants in `params.ts`, which imports only `content/`, `sim/`, and `urlParams.ts`.

**Candidates for later, not in this step** (one user each today): the start-up screen's steps and weights (`startup/steps.ts`, pure), the shader warming (`startup/warm.ts`, Phaser's), and the `?perf` report (`perf/tour.ts`, `perf/report.ts`, 1,050 lines, already handed everything it needs through one `App` object, so it lifts cleanly when a second game has a slow machine to diagnose).

**Proof.** The package's tests and Behemoth's; `?perf` on this Mac reading as before; the smoke run.

---

## Step 6. Unit kinds as one table of hooks

**Why.** A unit kind with rules of its own is an optional block on its `EnemyDef` (`sappers`, `jump`, `apc`, `regiment`, `laser`, `trapdoor`, `masked`, `bomb`, `radar`, `command`, `shield`) and a file in `sim/`. What ties them together is `if (e.def.<kind>)` wherever the kind matters: **109 tests of those eleven blocks in 26 files** (`sim/enemies.ts` 20, `sim/sappers.ts` 14, `sim/apc.ts` 10, `render/unitViews.ts` 9, `dev/bench.ts` 8, `sim/jumpTroops.ts` 7, `sim/command.ts` 6, and nineteen more). In `stepEnemies` (`sim/enemies.ts`, line 146) one line is a six-deep conditional deciding whether a unit may fire, a kind a branch, and movement is chosen the same way three lines above. `AiMemory` (`sim/entities.ts`) has 60 fields, 55 optional, most belonging to one kind. Every unit added touches all of these, and seven kinds have been added since 0.21.0 (sappers, jump troops, the mobile radar, the laser tower, the APC, the regiment, the command jeep).

How a unit *moves* already has the better shape: `STEPS` in `sim/ai/index.ts` is a table from `BehaviorDef.kind` to a step function, typed so a new behavior without a step fails the typecheck.

**What to do.**
- **A table of hooks by kind**, each kind's file exporting its own: what `stepEnemies` asks today in chains (does it move itself; may it fire this step; does it fire by its own rules), and the other places a kind is asked about (destroyed, crushed, sighted, hidden, drawn). `stepEnemies` then walks a unit's kinds in a fixed order and holds no kind's name.
- **Which sites move is the lead's to rule on, one by one.** A test inside the kind's own file (`sim/sappers.ts` asking `e.def.sappers`) is fine where it is. The target is the sites in shared code: `enemies.ts`, `projectiles.ts`, `collision.ts`, `spawner.ts`, `concealment.ts`, `detonation.ts`, `emp.ts`, `render/unitViews.ts`.
- **`AiMemory`'s per-kind fields** grouped under a block a kind, typed by the kind (`e.ai.sapper?.…`), if and only if it can be done without changing a save or a test's pinned state. Optional; it may be a section of its own or dropped.

**What must not change, and why this is the risky one.** The order units are stepped in, the order kinds are asked in, and **the order of every random draw**: a battle is pinned by its seed across some 3,400 tests and the bench, and one draw moved changes every battle after it. Two kinds on one unit (`regiment` with `command`'s reach, an APC's riders) must be asked in today's order. Nothing in `content/` changes: the blocks on `EnemyDef` stay as they are, and so does every number.

**Sections.** 6a the table and `stepEnemies` on it, nothing else moved: bench identical. 6b the other shared sim files, one or two at a time. 6c the drawing side (`render/unitViews.ts`). 6d, optional, `AiMemory`.

**Proof.** The rule for `sim/` steps: every bench row identical before and after each section, all the sim tests, and the deploy's test run on the x64 runner watched after it is pushed (a refactor that reorders float arithmetic can pass here and fail there).

**His call first.** Whether this is worth its risk now. The gain is that a new unit is a file and a row; the cost is a careful pass over the busiest code in the game. If the roster is nearly done, it is worth less.

---

## Step 7. `sim/terrain.ts` split, and `render/` regrouped

Two mechanical moves. The first can be done any time; the second is best done with the old pictures' removal (dynamic light, section 12, which waits on his sign-off of the light), because that removal deletes a quarter of what would be moved.

### 7a. `sim/terrain.ts` (2,699 lines)

It is two things in one file. **Lines 1 to about 2,098 are generation**: pure functions from a seed and a recipe to a chunk's tiles (features, roads, towns and the city's blocks, the fortress, the lane, the rail line, rivers and their crossings, `paintColumn`, `generateChunk`, the tiles' art and links). **Lines 2,100 to 2,699 are the `Terrain` class**: the live grid (46 methods: queries, damage, the chunk cache, salvage drops). An agent sent to change a query reads two thousand lines of generation to find it.

**What to do.** A folder `sim/terrain/` with the generation cut by what it makes (the lane and the rail line; rivers and crossings; roads, towns, and the city; the fortress; the chunk's painting) and the class in its own file; `sim/terrain.ts` may stay as the one door the rest of the game imports from, so no importer changes. **Not one line of arithmetic reordered**: generation is seeded, and every battle's ground is pinned by tests (`tests/sim/terrain.test.ts`, `biomes.test.ts`, `city.test.ts`, `settlements.test.ts`, `crossings.test.ts`, `railLine.test.ts`) and by the bench.

**Proof.** The `sim/` rule: tests and bench rows identical.

### 7b. `render/` regrouped

`render/` has 61 files at its top beside four folders. The light is in three places: `render/light/` (the battle's lights), `render/lit/` (the pictures), and at the top `lightSwitch.ts`, `lightChoice.ts`, `lightProbe.ts`, `litBuildings.ts`, `streetLamps.ts`, `searchlights.ts`, `searchlightView.ts` (while `light/` has its own `searchlights.ts` and `streets.ts`). **44 file names are used more than once in `src/`** (five `strider.ts`, five `carrier.ts`, four `enemies.ts`, four `dreadnought.ts`, three each of `record.ts`, `endless.ts`, `scores.ts`, `monolith.ts`, `ground.ts`, `hazards.ts`, `addons.ts`, `behemoth.ts`, `screen.ts`), so a doc that says "`record.ts`" is ambiguous; the docs should give the folder, and this file does.

**What to do.** Folders by what a file is: the views of things in the battle (`…View.ts`, `unitViews.ts`, `terrainView.ts`), the HUD (`hud.ts`, `hudSchematic.ts`, `progressBar.ts`, `trainStrip.ts`, `threatIndicators.ts`), text (`uiText.ts`, `textLayout.ts`, `pixelFont.ts`), effects (`effects.ts`, `flameField.ts`, `flameLayer.ts`, `statusFx.ts`, `weatherView.ts`), the page's light files into `render/light/`, and the old pictures' generators (`placeholder.ts` 3,269 lines, `tileArt.ts` 1,064, `structureArt.ts` 975, `tileFrames.ts`, `monolithArt.ts`, `mapArt.ts`, `painter.ts`) together, so their removal is one folder. Moves only: no file's contents change but its import paths. Every `docs/features/` pointer and code comment naming a moved path is fixed (grep each name), and SPEC §12's tree.

**Not in 7b.** Renaming files to make names unique (a wider churn; do it only if he wants it). Splitting `sim/` into battle and run folders (see "Not recommended").

**Proof.** Typecheck, tests, build, smoke: a move that compiles and passes is done.

---

## Small things found (not steps; fix when next in the file)

- **Five bare `add.bitmapText`** against `CLAUDE.md`'s `uiText` rule: the battle scene's supply-line label and its Extraction label (`scenes/TopDownBattleScene.ts`, in `create`: grep `bitmapText(`), the salvage numbers (`render/salvageView.ts`, which clamps to the field by hand), the train strip's pips (`render/trainStrip.ts`), and the terrain preview (`scenes/TerrainPreviewScene.ts`, a dev page). Each is either moved to `uiText` or named in `CLAUDE.md` as an exception with its reason.
- **Left by step 2** (the battle scene split, done Dec 23). `scenes/DepotScene.ts` (1,396 lines) and `scenes/TitleScene.ts` (866) may be worth the same treatment as the battle scene had: not looked at. And the jettison and self-destruct bars in `scenes/battleBanner.ts` would throw (`repeat` with a negative count) if a held time ever passed its hold, as they would have in the scene before the move (the sim is not thought to allow it; not checked).
- **The dev console ships to every player.** `main.ts` imports `dev/console.ts` outright, so the console, the mission builder, the tweak store, and the text audit's hook (about 100 KB of source, and `sim/dev.ts`) are in the main chunk on a public visit, where only `?dev` uses them. `perf/tour.ts` shows the cure (a chunk fetched only with its param). Small: about 3% of the game's source.
- **Six save modules validate by hand** (`save/scores.ts`, `endless.ts`, `survivors.ts`, `discoveries.ts`, `record.ts`, `runSave.ts`): each has its own `typeof` chains for a stored file's fields. A few pure checkers (a number, a string, an id in a table, a versioned file) would shorten each, and `@html-games/core` already holds the save envelope, so they could live there if another game's saves want the same. Not looked at in the other games: a lead would check before proposing it.
- **The built chunks are named by accident** (`weatherView-*.js` is Phaser's 1.7 MB; `viewTransform-*.js` holds the sim and content). Nothing is wrong with what loads; named chunks would only make a build's listing readable.
- **`tests/render/nightMeasure.ts`** is a measuring helper, not a test. Ruled on in step 4 (Dec 23): it stays. Six scripts and two tests load it, `tests/` is where it is typechecked (the game's `scripts/` isn't), and `src/` would put a test helper in the shipped source.
- **Left by step 4a: other games' scripts that start their own Vite server.** Seven of Snowline's (`places`, `feel`, `seasons`, `shots`, `kidmap`, `tour`, `sheet`) paste exactly the package's `serve` and could call it. Eight more start one with other settings (`watch: null`, `hmr: false`, `appType: 'mpa'`): Deadhead's `tour`; Half a Share's `desk`, `play`, `screen`, `tour`; Results May Vary's `sounds`, `tour`, `check-save`; and the light package's `shots`. `serve` would need options before they could. Each is its game's business, on his word.
- **Left by step 4a: the browser helper's two gotchas**, kept as they were in the move (`packages/tools/docs/FEATURES.md` 2): `close()` always takes its full 2 s, and a browser killed at the script's exit leaves its throwaway profile in the temp folder.
- **`packages/core/docs/TODO.md`'s hand-off notes are stale** (left by step 0): they still say the package is uncommitted, that Results May Vary is its only user, and that the root docs don't list it.

## Not recommended, and why

- **Optimising the sim or the page's JavaScript.** Measured on Dec 15 (`npm run profile`; FEATURES §1 "Page profile"): the main thread is idle 87.5% of a crowded battle, all of the page's JavaScript about 1.9 ms of a 16.7 ms frame, garbage collection 0.03 ms. The per-step array filters in `stepWorld`, pooling effects, and the terrain view's tile check were each ruled out by number. The cost on slow machines is the light on the graphics side, and "Performance on a slow machine" in `docs/TODO.md` is the plan for it. Nothing in this review adds to that plan.
- **An ECS library.** The battle is plain records and step functions in a fixed order, which is what keeps it deterministic and readable; step 6 fixes the one place that shape strains.
- **The core package's random streams.** They give other numbers than `sim/rng.ts` (mulberry32, floats out): every save, seed, and pinned test would change, and nothing is gained (`packages/core/docs/REVIEW.md`, "Behemoth Protocol").
- **A Phaser kit package** (integer scaling, the pixel font, `uiText`): one game uses Phaser. Waits for a second.
- **A shared tsconfig or Vite config:** each workspace's is about twenty lines and differs where it matters.
- **Splitting `sim/` into battle and run folders.** `sim/` holds both the battle (`World` and its systems) and the run between battles (`run.ts`, `depot.ts`, `sectorMap.ts`, `record.ts`, and others), about 80 files flat. Moving them would rewrite imports across the sim and its 93 test files for navigation alone; SPEC §12's tree now says which is which.
- **The value-import loops in `sim/`** (24 files of the battle import each other in a ring through `world.ts`, `enemies.ts`, `projectiles.ts`, and `weapons.ts`; `world.ts`, `run.ts`, `depot.ts`, and `endless.ts` form another). They work because nothing runs at import time, and untangling them is step 6's side effect at best. Not a goal of its own.

## Measuring again

From `games/behemoth-protocol/` unless said.

- File sizes: `wc -l src/**/*.ts | sort -rn | head -30`; the docs: `wc -c docs/*.md docs/features/*.md docs/spec/*.md | sort -rn | head -30`.
- The scene's event cases against the sim's event types: `grep -o "type: '[a-zA-Z]*'" src/sim/events.ts | sort -u | wc -l` and `grep -o "case '[a-zA-Z]*'" src/scenes/TopDownBattleScene.ts | sort -u | wc -l`.
- What the params' files import from outside `content/` and `sim/` (nothing, since step 3c, and the layers test holds it): `grep -nE "^import .* from '\./(audio|render|startup|scenes|dev|input)" src/config.ts src/params.ts src/urlParams.ts`. No `…FromUrl` is left (`grep -rn "FromUrl" src tests` finds nothing since step 3b).
- Unit-kind tests: `grep -rnoE "\b[a-z]+\.def\.(sappers|jump|apc|regiment|laser|trapdoor|masked|bomb|radar|command|shield)\b" src | awk -F: '{print $1}' | sort | uniq -c | sort -rn`.
- Who imports the browser helper (repo root): `grep -rl "openBrowser" games/*/scripts packages/*/scripts scripts`; none from the sound package since step 4a: `grep -rnE --exclude-dir=node_modules --exclude-dir=dist "(openBrowser|sleep|serve|findShell).*(@html-games/sound/tools|packages/sound/scripts)" games packages scripts` prints nothing.
- Pointers to a features file by path (repo root): `git grep --untracked -n "03-city"` (any file's name, without `.md` to catch a bare name; `--untracked` while new docs are uncommitted; `git grep` keeps out of `renders/`).
- Bare screen text: `grep -rn "bitmapText(" src`.
- What the public entry pulls in, and the folder-to-folder imports: there is no script kept for these; the review walked `import` lines from `src/main.ts`. `tests/layers.test.ts` holds the folder-to-folder imports for all of `src/` since step 3c.
