# 18. Technical

The same stack and discipline as Snowline and Deadhead. Where theirs fits, it is copied; 18.12 says what is reused, copied, and new. Paths are relative to `games/results-may-vary/`.

## 18.1 Stack
- TypeScript 7, Vite 8 (`base: './'`), Vitest 5, fast-check 4. No game framework, no runtime dependencies. `@html-games/core` and `@html-games/sound` are dev dependencies bundled by Vite, the only imports from outside this folder; `sim/` and `content/` may import only the core's root entry, which is pure.
- The cutaway is Canvas 2D; the in-world screens (the paper, the notebook, the chalkboard, the forms) are DOM over it (SPEC 19.5).
- Imports carry the `.ts` extension; erasable TypeScript only (no enums, namespaces, or constructor parameter properties), so Node runs any module directly.
- Start from copies of Deadhead's `tsconfig.json`, `tsconfig.node.json`, `vite.config.ts` (without its ship-builder endpoint), and `vitest.sweep.config.ts`. The version stamp is `__APP_VERSION__` (the `package.json` version) and `__APP_COMMIT__` (the short commit), as there; saves and copied replays carry it.
- What the repo requires (root `CLAUDE.md`): `build` (typecheck, then `vite build` to `dist/`), `test` (`vitest run`), and `typecheck` scripts; `name` `results-may-vary`; `title`, `description`, `"license": "UNLICENSED"`; the version changes only at a release; storage names start `results-may-vary`.

## 18.2 Layers
| Folder | Holds | May import |
|---|---|---|
| `src/sim/` | The whole game as pure functions over `GameState`: the step, every system, the cells, island and region generation, the deal, the notebook's rule | `content/` |
| `src/content/` | Data: principles, modifiers, looks, forms, flaws, instruments, species, rock kinds, rooms, fixtures, text, tuning | `content/` only |
| `src/render/` | Canvas drawing of the cutaway and its bodies, from state | `sim/`, `content/` |
| `src/ui/` | The in-world screens; turns keys and clicks into commands | `sim/`, `content/`, `render/` |
| `src/platform/` | Storage, the frame loop, input, the audio context, the dev panel | anything |
| `src/tools/` | The bot, golden replays, scenes, pins, inspectors | `sim/`, `content/` |

`sim/` and `content/` use no browser API and never import upward. The whole game runs in Node.

## 18.3 Determinism and the named streams
In `sim/` and `content/` (Deadhead's rules, which are the stricter):
- No `Math.random`, `Date`, `performance`, or browser globals. No `Math.sin/cos/tan/pow/exp/log/sqrt`-family calls or `**`: integer arithmetic, lookup tables, and `sim/math.ts` (`isqrt`, `dist`, `scale`, `lerp`). No classes, `Set`, or `Map`; nothing depends on key order. Entities in ID order. `GameState` is plain JSON.
- **Integer units:** positions in millimetres (a cell is 1,000), mass in grams, heat in tenths of a °C, power in watts, time in ticks. Effects round down (SPEC 10.7).
- **Named streams** (`sim/rng.ts`: sfc32 seeded by a cyrb128 hash of the seed and the stream's name; state in `GameState`). A system rolls only on its own stream, so a new roll in one never moves another. Per-cell choices in generation use the position hash `hash2`, so a cell's result doesn't depend on visiting order.

| Stream | System | Stream | System |
|---|---|---|---|
| `island` | Geology and generation (SPEC 5.2), with `hash2` | `region` | The mainland made (SPEC 13.1) |
| `wildlife` | Habitats' animals (SPEC 5.6) | `evidence` | What the world notices and passes on (SPEC 13.3, 13.4) |
| `laws` | The inventions' deal (SPEC 10.3) | `boat` | The supply boat and the catalogue (SPEC 13.5) |
| `genes` | The gene deal (SPEC 9.3) | `outings` | How an outing resolves (SPEC 14.3) |
| `fever` | Flaws made at the workbench (SPEC 10.8) | `heroes` | Who comes, and how they act (SPEC 15) |
| `trials` | Spread and flaws showing, at each use (SPEC 10.8, 10.9) | `fights` | The fight rule (SPEC 16.1) |
| `splice` | Splicing and what hatches (SPEC 9.5, 9.8) | `grant` | The grant application and Reviewer 2 (SPEC 4.4, 15.3) |
| `specimens` | New bodies' small differences, temperament (SPEC 8) | `names` | Generated names (SPEC 3.4) |
| `work` | Specimens' choices among tasks (SPEC 12.3) | `paper` | The paper's wording (SPEC 13.7, 14.5) |
| `cells` | Cave-ins and fire, where SPEC 6 rolls at all | | |

A section that needs another stream adds one; two systems never share. Physics that can be worked out (water, falling, heat) rolls nothing.

## 18.4 The tick and the driven scientist
- **The tick:** 20 a real second at 1×, 12 game seconds each (SPEC 4.3). 2× and 4× and the night's fast pace run more ticks a second, never longer ones, so a run is the same at any speed. The morning, with time stopped, runs no ticks.
- **The frame loop** (Deadhead's `platform/loop.ts`): elapsed time becomes whole ticks with the fraction carried; a frame runs at most its cap and drops the backlog beyond; the renderer draws between the last two ticks by the carried fraction. Drawing never feeds back.
- **Held keys are commands** (Snowline's `platform/input.ts`, edge-triggered): pressing a direction issues `move` stamped with the next tick, releasing it `stop`; climbing likewise. Nothing is sent while a key stays held, so a record stays small. A click on a place issues `goto`; the path is found inside the sim (Deadhead's `sim/path.ts`, made side-on: floors, ladders, and lifts as integer costs, ties to the lower cell index), so replays are exact.
- **Speed** is the player's to set (`speed`, recorded); the sim drops it to 1× on an alarm (SPEC 4.3). Results never depend on it.
- **The pause** stops the ticks, and no command reaches the sim while paused (SPEC 4.3). Reading and pencilling guesses need none (18.6).
- **Each tick, in a fixed order** *(provisional)*: commands; the scientist; specimens' tasks; bodies (walking, climbing, falling, swimming); devices (delays, collars, traps, emitters, effects landing); cells (water, collapse, then heat, fire, and smoke every 20th tick); senses and hearing; incidents and alarms; the clock.

## 18.5 Commands and replays
- The UI never changes state. It issues **commands** (plain data in `sim/commands.ts`: move, stop, goto, use, pick up, put down, fire, dial, build, mount, trial, chalk a line, pull a lever, call by intercom, and the morning's roster, orders, drills, and order form). Each is checked and applied at a tick boundary; one that can't be carried out is **refused**, changes nothing, and isn't recorded.
- A run is its setup (the grant application, SPEC 4.4, with the seed as its reference number) and its record of `Recorded { at, cmd }`. `run` and `replay` in `sim/step.ts` play one from the other. This gives golden replays, bug reports anyone can play, and the bot, which plays by the same commands.

## 18.6 Dealt and known
Snowline's rule, applied to the laws, the gene deal, and the notebook:
- `content/` says what a thing **can** be: the deck of principles and modifiers, the looks, hums, and smells, the trait decks. `GameState.laws` and `GameState.genes` hold the deal: what each **is** on this island. `GameState.known` holds the notebook: what was observed, the tallies, the ink.
- **Guesses are the player's, not the sim's** *(provisional)*: the pencilled guesses are kept by the UI beside the run (in its save, 18.7), never in `GameState`, so pencilling is not a command and can be done while paused. Nothing in `sim/` reads them.
- Systems read a dealt property only through the deal, never straight from a content table. The notebook's rule (SPEC 11.5) reads only `known` and the observations.
- **The screens show only what is known.** `render/` and `ui/` never read `laws` or `genes`; a test scans them for it. The dev panel's reveal (18.10) is the one exception, in `platform/dev.ts`.
- **Generation never reads the deal's streams,** and nothing placed in the island branches on the deal. A test deals two different laws for one seed and checks the island is the same.

## 18.7 Saves
| Name | Store | Holds |
|---|---|---|
| `results-may-vary` | IndexedDB database | The run: a save envelope, saved each morning (SPEC 4.7) |
| `results-may-vary/settings` | localStorage | Options, keys, the last grant application |
| `results-may-vary/record` | localStorage | The record of programmes (SPEC 17.7) |
| `results-may-vary/view` | localStorage | The camera and zoom |

- **The envelope** (Deadhead's `sim/save.ts`): game, schema, version, state, the command record, and the player's pencilled guesses. Before 1.0 a save of another schema is refused with a plain message, not migrated. A failed save is reported to the player, never swallowed.
- **Left out, because the seed rebuilds it** (Snowline's `platform/saves.ts`): the generated island, the region, the laws, and the gene deal. A dug base is not the generated island: the save holds every cell that differs from it, by index.
- **Export and import** to a file, the backup (as Snowline).
- A game loaded from a save goes the same way as one played straight through: nothing kept between ticks outside `GameState` except what state alone gives, keyed by all it is worked out from (Deadhead's rule, its spec 17.3).

## 18.8 Testing
- **`npm test` gates every game's deploy:** deterministic, under 30 s. **CI is 2.5× to 5× slower than a laptop: any test over about a second gets an explicit timeout of at least ten times what it takes locally.** Slow suites are split into files that run side by side.
- **The determinism guard** (`tests/determinism-guard.test.ts`, Deadhead's copy) and **the known guard** (18.6).
- **Golden replays** (`src/tools/goldens.ts`, `tests/golden.test.ts`): a setup and a record, a day of the scientist driven by held keys among them, to a known state hash; and a run saved and loaded midway against the same run straight through.
- **Unit tests** per system on hand-built states; a test that needs a deal builds its own.
- **The effect engine** (SPEC 10.7): the worked example as a test; invert twice is no invert; growth then shrink at the same steps gives the mass back, less rounding.
- **The notebook** (SPEC 11.5): hand-built tallies ink exactly when the rule says; a trial with two uninked parts counts for neither; no sign is written that the instruments present couldn't read.
- **Property tests** (fast-check, fixed seed, bounded runs): water is conserved but at the sea and the pumps; duplicate and fuse conserve mass; no body rests inside a solid cell unless phased; specimen and device numbers are unique and never reused; a refused command changes nothing; `known` holds nothing that wasn't observed.
- **The deal:** the same seed gives the same laws; every deal over 1,000 seeds is fair (SPEC 10.3); changing the deal leaves the island alone.
- **The originality test** (SPEC 3.5): the deny list in `src/content/deny.ts` against the text table, the content, the name generator's output, and `package.json`.
- **Generation:** about 25 fixed seeds pass SPEC 5.8's checks in `npm test`; `npm run sweep` runs 1,000.

## 18.9 The bot
`src/tools/bot.ts` plays whole runs through commands, driving the scientist by `goto` and `use` as a player's clicks would.
- **Two modes, as Snowline's:** **learning** knows only `known` and finds the laws by testing as a player must (bare cores on rats, then a second kind, then one modifier at a time, until SPEC 11.5 inks); **told** is handed `GameState.laws` and the gene deal, and still meets every flaw. The gap between them is what learning costs.
- **Policies:** **careful** (uses nothing until it is inked and its device has shown no flaw in five uses), **bold** (uses a device once it has a sign), **reckless** (uses what it builds).
- **`npm run bot`** plays many seeds and writes `renders/bot/report.txt`: days survived and how runs ended; the day each principle inked and how many trials it took, by kind of subject; rats and specimens spent on tests; tests gone wrong and incidents per ten days; the day of the Demonstration; and the learning and told modes side by side.
- Worker threads (Deadhead's `scripts/botPool.ts`); `--check` proves the runs identical to a serial loop.
- **Balance is judged from this report and the user's playtests.** Numbers marked *(tuning)* are built as written, reported, and changed only when the user asks.

## 18.10 The playtest kit
Dev server only, behind `import.meta.env.DEV`, so none of it ships (Deadhead's `platform/dev.ts`, `tools/scenes.ts`, `tools/play.ts`, `tools/cheats.ts`).
- **The bench lab** *(provisional, Q56)*: a small hand-drawn cross-section in `content/` (the lab with its three stations, the test chamber and rat rack, a bed, a chalkboard, an intercom point, a lever) where runs start until the island is generated (SPEC 20.1). The laws are dealt from the seed as in a full run. It holds lab rats and one caught island animal of another kind, since nothing inks on one kind (SPEC 11.5); the scientist may test on themself. Scenes and tests keep it after.
- **Jump-to scenes** (`/?scene=<name>&seed=<seed>`), each reached by real commands from a seed, never by writing state: a lab ready to test, a trial running, a test gone wrong, a notebook with pages in all three states, a scientist swapped into a rat, and one for each feature as it is built.
- **Pinned seeds** (`src/tools/pins.ts`, `pinRules.ts`, `npm run repin`): a scene or test that needs what a seed offers names a pin with a rule, never a seed.
- **The dev panel** (backquote): speeds, skip to evening or dawn, pass days, the state hash, Copy replay (`npm run replay`), and cheats that mark the run dev-touched: components of any kind, reveal the laws, ink a page, spawn a hero, flood a room, set a body's stats.
- **Every feature is reachable from the dev panel or a scene in the change that adds it** (Behemoth Protocol's rule); a test plays every scene.
- **`npm run tour`** (Deadhead's `scripts/tour.mjs`): headless screenshots by section, from scenes, failing on page errors; `--changed` lists shots that differ.
- **Headless browsers** open only through `openBrowser` from `@html-games/sound/tools`, which kills its browser however the script ends. After any run, `pgrep -fl chrome-headless-shell` shows none (root `CLAUDE.md`).

## 18.11 Performance
60 frames a second at 1366 × 768 on a mid-range laptop, with the whole island on screen (SPEC 19.2) and the night's fast pace running.
- **Cells:** the island is drawn into cached tiles of cells, redrawn only where a cell changed; bodies are drawn over them. A creature is drawn in code from what it expresses (SPEC 19.1) and cached until its body changes.
- **Water and collapse** work only on active cells: those that changed, and their neighbours. Settled water sleeps; the sea is a source at its level, with pressure by depth (SPEC 5.4). A span is checked only when a cell in or under it changes.
- **Heat** spreads every 20th tick, and only near what is hot.
- **Paths** are kept per walkable graph and dropped when a cell on it changes (keyed by the cells' change count).
- **Budget** *(tuning)*: a tick of a full base (a few hundred bodies, wildlife included) under 1 ms in Node, so 4× (80 ticks a second) leaves the frame alone. The night's pace is 320 ticks a second (SPEC 4.3), a raid running included: at 1 ms a tick that is about 5 ms of each 16 ms frame. Where a machine can't keep up, the night runs as fast as it can and ticks never grow (SPEC 4.3). `npm run bench` reports milliseconds a tick on pinned seeds, by hand, never in `npm test`.
- **If Canvas 2D can't hold it:** only `render/` reads state to draw, so the renderer can move to WebGL without touching the sim or the papers. Decided 2026-12-11 (the user's): Canvas for now, weighed again at M1 on the measured frame time.
- **Sound:** what is heard is decided in the sim (`sim/hearing.ts`); the sound itself is `@html-games/sound`'s, every roll through one `dice()` (SPEC 19.6); its cost is measured with the package's bench.

## 18.12 What comes from the other games, and what is new
**Changed 2026-12-11 (Q63):** what this table lists as copied for *Determinism*, the frame loop and input of *The step*, and `platform/storage.ts` of *Saves* is not copied but imported from `@html-games/core` (the streams, `hash2`, `shuffle`, integer maths, the state hash; `/platform`: the loop, keys, pointer, a store; `/guard`: the determinism and layer checks). The save envelope joins it when saves are built. The rest of the column is still copied and made this game's own.

| What | Reused (imported) | Copied, then this game's own | New here |
|---|---|---|---|
| Setup | `@html-games/sound`; `openBrowser`, `sleep` from `@html-games/sound/tools` | Deadhead's tsconfigs, `vite.config.ts` and version stamp, `vitest.sweep.config.ts`, scripts | |
| Determinism | | `sim/rng.ts` (Deadhead's integer `chance`, Snowline's `hash2` and `shuffle`), `sim/math.ts`, `sim/hash.ts`, Deadhead's determinism guard | Integer units for mass, heat, and power |
| The step | | `sim/step.ts`'s `run` and `replay`, `sim/commands.ts`, `Recorded`, `platform/loop.ts`, Snowline's `platform/input.ts` | A body driven by held keys among many that work on their own |
| Moving | | `sim/path.ts`, `sim/walk.ts` | A side-on grid with gravity; walking, climbing by grip, swimming, digging; bodies of many sizes, some changing size mid-run |
| The cells | | | Digging, spans and cave-ins, water under sea pressure, heat, fire, and smoke, in cells that change |
| Dealt and known | | Snowline's `rules.ts` and `knowledge.ts` shape | The effect engine (SPEC 10.7); the notebook's rule (SPEC 11.5); the genome and splicing (SPEC 9) |
| Saves | | `sim/save.ts`, `platform/storage.ts`, Snowline's `platform/saves.ts` | A save of the cells that differ from the island |
| Tools | | `tools/bot.ts` and `scripts/botPool.ts`, Snowline's two bot modes, scenes, pins, the dev panel, cheats, `scripts/tour.mjs`, goldens, the originality test | `npm run bench`; the bench lab |
| The rest | | Snowline's `sim/hearing.ts` shape | Creatures drawn in code from what they express; a headless mainland with what each institution knows; the paper's text and layout from events |
