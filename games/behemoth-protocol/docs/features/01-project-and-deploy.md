# 1. Project and dev tools: the project, the scaffold, the deploy, the version stamp, releases, the start-up screen, the sim core, the tuning constants

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Spec, README, CLAUDE.md
`pre-M0` · `initial` · `playtest: n/a` · SPEC (all)
Design spec draft v0, the public README, and the project instructions (2026-11-21).

## Scaffold
`M0` · `initial` · `playtest: n/a` · SPEC §2
Vite 8, TypeScript 7 (strict), Phaser 4.2, Vitest 5. npm scripts: `dev`, `build`, `test`, `typecheck`.

## Monorepo and GitHub Pages deploy
`M3` · `initial` · `playtest: approved` · SPEC §2, §15 "Hosting"
The game is the `behemoth-protocol` npm workspace in the html-games monorepo, at `games/behemoth-protocol/`. Every push to `main` runs typecheck, tests, and build, then deploys to https://toddharrison.github.io/html-games/behemoth-protocol/.
- Repo-level files: `package.json` (workspaces, one root lockfile), `scripts/build-site.mjs` (copies each `games/*/dist` to `dist/<slug>/` and fills the landing page `site/index.html` from each game's `title` and `description` in its package.json), `.github/workflows/deploy.yml`.
- **Gotcha:** the site is served from a subpath, so `vite.config.ts` must keep `base: './'`. Every game shares the github.io origin, so `localStorage` keys must stay prefixed with `behemoth-protocol`.
- **Gotcha:** `node_modules` is hoisted to the repo root. Run `npm install` there, not in this folder.

## Version stamp
`M3` · `8f2917a` · `playtest: approved` · SPEC §10
User request (Nov 23, 2026): the title screen shows the build's version, dim, bottom right (the attract caption has the bottom left), e.g. `v0.3.0 1f7853a`, plus `dev` on the dev server (the code may be ahead of that commit).
- The version is `package.json`'s `version`. **It's semantic** (user, Nov 24, 2026: "treat the version number semantically, increment based on the changes we made"; the rule is in the root CLAUDE.md): patch for fixes and tuning, minor for new features and content, major for what breaks saves; bumped with each set of changes, then `npm install` at the root so the lockfile follows. It was `0.<milestone>.<patch>` before (`0.3.0` for M3); `0.4.0` is the armored train's second pass and the attack trains. The commit is `git rev-parse --short HEAD` at build time (`unknown` without git); the deploy builds the pushed commit.
- `vite.config.ts` `define` (`__APP_VERSION__`, `__APP_COMMIT__`) → `src/version.ts` `VERSION` → `TitleScene.create`.
- **Gotcha:** `vite.config.ts` uses Node APIs, so it's typechecked on its own by `tsconfig.node.json` (`@types/node`); the main `tsconfig.json` leaves it out so Node globals don't leak into browser code. `typecheck` runs both.

## Releases
`M3` · `ea8d22b` · `playtest: n/a` · SPEC §2
A release is a commit of the version, a tag `behemoth-protocol-vX.Y.Z`, and a GitHub pre-release with notes for players (`git tag -l 'behemoth-protocol-v*'` lists them); what each held is on the features entries, by the commit in each tag line. There is no release log in the docs. What a tag doesn't say, kept here from the TODO's hand-off notes when they were slimmed (Dec 22, 2026):
- **0.21.0 was tagged but never deployed or published.** Its deploy failed on a test: sappers boarding a stranded hull walked into the hull's ends and were crushed, and the test's three seeds were clean on the Mac and not on the x64 runner. 0.21.1 is 0.21.0 plus that fix (`5cfe755`; 07-sappers-and-guards.md "Sappers", the Gotcha on a stranded hull).
- **Everything released before 0.20.0 was played and approved by him** (Dec 15, 2026: "i've tested all of that... you can mark all as approved"), the sound desk and the DAW plugin included.
- **Released on his word before he had played it:** 0.31.0 ("let's release to github and i'll test it on the m1", before his look at the start-up screen, the reports, or the sound check), 0.32.0 ("release this to github", before he said he had looked at *Buy action*), and 0.34.0 ("commit and release this to github", none of its four pieces played). 0.30.0 went out without his look or ear, and 0.29.0 carried stage 3's section 10 (the searchlights) unseen.
- 0.31.0's gates left out the text audit (no game screen's text changed), the bench, and the renders.
- The sound check reached the public site in a push with no release (`87a5480`, Dec 18).
- The push of 0.28.0 also put Half a Share and the light and faces packages on the public site and repo (`144980a`).

## The start-up screen
`M3` · `a6c15c8` · `playtest: pending` · SPEC §2
The user, Dec 21, 2026, from his playtesters: "when the game is starting up and rendering things it shows a black screen and looks frozen. it should show a starting up progress bar"; and Dec 22, "the shaders warmed under the start-up bar" (an M1 in Firefox froze for 76 to 88 ms each time something was first drawn in a battle: Phaser linking a shader on first use). From the page's first paint to the first screen's first frame (the title with its attract battle under it, or a practice link's battle or other screen) the game's own page shows a start-up screen: the dark ground, the name in the game's pixel letters (where the title's stands on a canvas filling the window, so it stays put as the title comes up), a bar, one line naming the step under way, and a small glint running along the bar. The bar moves by the start's real steps as each is done, weighted by what each costs; it never goes back and is full only in the first screen's first frame, when the screen fades off over it (0.2 s). Every shader program the game can draw with is linked under it, so none is linked in play. A start that fails says so on the screen in one line. The sound check, the sound desk, and the picture desk are untouched.
- **The steps** (`STEPS` in `src/startup/steps.ts`, in order; ms on this Mac (M5, the card) from a build served here, the middle of five loads, at 1x and with the main thread slowed six times (the weights are the 6x column); each step from the mark before it):

  | Step | Line | 1x | 6x |
  |---|---|---|---|
  | `code`: the page to the game's first line (its code fetched, read, run) | Loading the game | 50 | 123 |
  | `pictures`: the light's code, the lit pictures and their copies lit once, the light's surface (`startLight`) | Preparing the pictures | 114 | 613 |
  | `check`: the light worked once and timed (`checkLight`) | Checking how fast this computer draws the light | 20 | 62 |
  | `sound`: the sound's quick check (`chooseTier`) | Checking the sound | 42 | 151 |
  | `engine`: the game made, to the boot's first line | Starting the game | 10 | 49 |
  | `warm`: every shader program linked (`startup/warm.ts`) | Preparing the graphics | 46 | 49 |
  | `art`: the units and the Behemoth's parts, then each hull (BootScene) | Drawing the units and hulls | 173 | 345 |
  | `lit`: the boot's pictures copied for the screens outside the battle, the lit ones put in, the letters | Lighting the pictures | 19 | 126 |
  | `title`: the title and its attract battle made, to their first frame | Setting out the title screen | 273 | 1171 |
  | `battle`: a practice link's battle, to its first frame | Laying out the battlefield | 155 | 757 |
  | `screen`: a practice link's map, depot, event, summary, or terrain preview | Opening the first screen | | about 95 (the map) |

  To measure them again: each step leaves a performance mark, `startup <step>` (a part `startup <step> <share>`), and the first frame `startup drawn`. The code's time is from a server on the same machine: a first visit over the network spends longer there, with the bar empty and the glint running.
- **The time to the title, before and after** (the first animation frame with the title and its attract battle up, from the page's start; a `?dev` build served here, five loads of each alternated, the middle; Dec 22, two other agents working on the machine): 695 → 754 ms at 1x; 2752 → 2681 at 6x (two earlier sittings at 6x read +82 and +102: the spread between loads is about 300 ms there). A practice link to its battle: 613 → 630 at 1x, 2267 → 2319 at 6x. Of the 1x cost, the warming is about 46 ms (its 18 links, about 25 ms, and its four frames); the bar alone, with no warming, measured no later than before.
- **How long steps are cut, and what isn't:** the boot is cut after each hull and between its parts (`BootScene.prepare`, async; each `step` lets a frame through where none has come for 100 ms, and waits for one past 200: `SLICE` in `screen.ts`). With the main thread slowed six times the bar moved 9 or 10 times in the start; the longest it sat still was the title's own step, 1.1 to 1.4 s (the title and its attract battle are made in one go; a battle's, 0.74 to 0.81 s), and the next, the pictures, about 0.6 s. Neither is cut: the title and battle are each one scene's `create`, and the pictures are `makeLitSet` and `setOnce` (render/lit/), made whole as the pilot is made.
- **What keeps moving:** the glint is a CSS animation of its transform alone (`steps(65)`, whole 4 px jumps), which Chrome and Firefox run off the main thread. Checked here: a 1.5 s busy loop in the page on the start-up screen, screencast: 52 frames came in 1.4 s of it, all different (nothing else on the screen could change).
- **The shaders warmed** (`warmShaders`, `src/startup/warm.ts`): Phaser 4.2 links a program the first time a batch needs it. Found by playing the old build and reading Phaser's programs after: the title (12 s), a day Assault at full and at off (25 s each), a thunderstorm Pursuit with the Monolith (15 s), the map, a depot, a summary: the picture batch's program for each count of textures a batch holds (1 to 16 on this Mac, the card's units: `renderer.maxTextures`), the shapes' (`FLAT`), and the tile sprite's (the Monolith's tread links): 18, and nothing else (the camera's single-quad program is only for filters, which the game doesn't use). They are linked by drawing, under the screen, a batch of 1 to 16 blank one-pixel textures made for it (removed after), a shape between batches, and a tile sprite: two batches the first frame, then as many as fit 100 ms by the frame before (`BUDGET`). It runs right after the game is made, before the boot draws: after it, the first link waits for the boot's hundreds of texture uploads (about 130 ms here), which otherwise go on while the title is set out. The light's own program is made with its layer, at the start. **Read off `?perf`** (the scripts' browser on the card): before, "the game's 17, 37.2 ms in all, … 5 of them before the battle", with 9 links in the full run and 3 in off; after, "the game's 18, 27.2 ms in all, the longest call 2.1 ms, 18 of them before the battle" and no run with a link in it. In software (SwiftShader): before, 17 links, 2,653 ms, the longest 1,415 ms, 9 of them in the full run (1,217 ms, its longest frame 168 ms); after, 18 links, 914 ms, the longest 155 ms, all before the battle, the full run's longest frame 74 ms. After the change the title, a practice battle at full and at off, a thunderstorm Pursuit, the map, and a depot each linked nothing after the screen came off. A light quality changed in play links nothing (the same programs serve every quality).
- **A start that fails** says so in `index.html`'s own script (it must work before the game's code is there): the game's code or a part it fetches not arriving (a script's or a preload's load error, a module that couldn't be fetched): "The game didn't arrive. Check the connection and load the page again."; a browser that can't read the code (a syntax error; `nomodule`): "This browser can't run the game. A recent Chrome, Edge, Firefox, or Safari can."; any other error while the screen is up: "The game stopped while starting. Loading the page again may help." The glint stops and the line turns amber. Tried here: a build without its main script, one without the light's chunk, and an error thrown in the boot's drawing.
- **`?slowstart=N`** (1 to 20; dev switches; not a practice run): each step after the code takes N times as long, the page waiting out the rest after it; nothing made changes. `?slowstart=8` makes this Mac's start about six seconds.
- **With `?perf`** the screen shows as on any visit, under the tour's line along the top (z-index 5, under the tour's 10 and 11 and the dev console's 20 and up), and comes off at the battle's first frame.
- **A battle chosen in play** (from the map, Enter): 0.16 s at 1x, 0.74 s at 6x from the key to the battle's first frame, in one frame: the map's last frame stays on the screen, still, never black (the same before and after). Not covered: it is the battle scene's `create` in one go, so a line would have to be put up a frame before the battle is started (`flow.ts` `enterNode`), and shown only after a delay (by CSS, off the main thread) so a fast machine's 0.16 s doesn't flash it.
- Key files: `index.html` (the screen, its style, the failure script), `src/startup/steps.ts` (the steps, weights, lines, failures, the bar's arithmetic: `planOf`, `advance`, `lineOf`; pure), `src/startup/screen.ts` (`startUp`, `step`, `drawn`), `src/startup/warm.ts`, `src/main.ts` (the steps before the game is made), `src/scenes/BootScene.ts` (`prepare`, `handOver`), `src/config.ts` (`firstScreenFrom`, the page's setup's `firstScreen`), `src/params.ts` (`?slowstart`'s row), `tests/startup/steps.test.ts`.
- **Gotcha:** the name on the screen is the pixel font's letters (`render/text/pixelFont.ts` `GLYPHS`) drawn once into `index.html` as SVG paths, and the failure lines are in `index.html` and in `FAILURES`: `tests/startup/steps.test.ts` fails when either drifts (the test's `path` makes the paths again).
- **Gotcha:** `BootScene.create` now only starts `prepare`, which runs over several frames; the first screen is started at its end.
- **Gotcha:** a new kind of drawing (a filter, a mesh, a point light, lighting on a sprite, a second tile sprite of another texture beside the first) or a Phaser upgrade can bring a program the warming doesn't make: `?perf`'s "Shader links:" line should say all of them were before the battle, and no run should have a "Shader links in it" line.
- **Gotcha:** a page asked for at `?quality=off` makes no light layer, so the dev console's lever to full or low makes it, and links the light's program, in play (a dev lever; a layer made for nothing on every page asked off would change what is made).
- **Gotcha:** `startup/warm.ts` makes textures (its blank ones), so `tests/render/litProof.test.ts` ("names by hand every other file that makes a texture") wants it in `MADE_ELSEWHERE` (`render/lit/exempt.ts`). **That entry is owed** (outside this change's files): the test fails until it is there.
- **Gotcha:** `scripts/smoke.mjs`'s "the page is empty" can't see this page blank any more: the start-up screen is always in its body (a failure shows on it, and the smoke still fails on the error).

## Sim core
`M0` · `initial` · `playtest: n/a` · SPEC §12
Fixed 60 Hz stepper, a world/entity store, and the seeded RNG (`sim/rng.ts`), all with tests. Since Dec 15, 2026 the stepper is the shared core package's `frameSteps` ("Code health pass" below); `sim/loop.ts` keeps `SIM_HZ`, `SIM_DT`, and `TIMER_SLACK`.

## Tuning constants in one file
`M2` · `initial` · `playtest: n/a` · CLAUDE.md "Content is data-driven"
`src/content/tuning.ts` holds every game-wide tuning knob. Per-unit tables stay in their own content files, and render/audio feel constants stay in their modules. No change in behavior; 317 tests.
- Moved here from content files: `MASS`, `WADING`, `DEFLECT`, `RIPPLE_GAP`, `FIRE_CONTROL`, `POOL`, `SPAWNER`, `CONCEALMENT`, `LAST_STAND`, `COVER`, `TERRAIN_GEN` (+ `riverMargin`, formerly `RIVER_MARGIN` in sim/terrain.ts), `TRAILER_MINE`, `RUN` (content/run.ts deleted), `DEPOT` (the stock tables stay in content/depot.ts).
- Renamed: `MAX_RAM` → `RAM.max`, `SELF_DESTRUCT_HOLD` → `DETONATION.selfDestructHold`, `DEFAULT_FRAME` (sim/frame.ts) → `CAMERA`.
- Newly named (they were inline numbers): `MOVEMENT` (accelFloor, edgeMargin), `RAM.speedDipCut`/`crushRadius`, `DEGRADE` (tread exponent; power/sensor/traverse floors via `degraded()` in behemoth.ts; reload penalty), `DETONATION.fringe`, `ENEMY` (first cooldown, reload jitter, aim tolerance, min terrain speed).
- Left inline on purpose: collision/tracing internals (`FACE_DEPTH`, `SUBSTEP`, beam step), `START_X`, `DESPAWN_BEHIND`.
