# Results May Vary

**Results May Vary**: a browser roguelike about a scientist the academy threw out, living under an island they have hollowed into a laboratory. Splice animals into specimens, build devices in a fever you can't explain afterwards, and learn what they do by trying them on something and watching. Plan the day, watch the specimens carry it out, and meddle with the scientist's own hands when it goes wrong. The world across the water is sent to and read about in the morning paper, and sends people to stop you. Side-on cutaway, every level on screen. An original game in the mad-science genre.

This game is in the html-games monorepo. The repo-wide rules (layout, commands, deploy, commit workflow, versions) are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/results-may-vary/`.**

**It is a workspace** (since the early look, SPEC 20.0): the repo's `npm test`, `typecheck`, and `build` include it, and the site lists it. It imports the shared core [`@html-games/core`](../../packages/core/CLAUDE.md) (random streams, integer maths, the state hash, the frame loop, input, the store, the guard) and `@html-games/sound`.

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes at the top, then the open checklist. They say what is in progress and the exact next step.
2. **Only the spec sections the next item names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; the spec is one file per section in [docs/spec/](docs/spec/). Don't read the whole spec.
3. Only the [docs/FEATURES.md](docs/FEATURES.md) entries for the systems you touch, and the [docs/MAP.md](docs/MAP.md) entries that say which files they live in.
4. Then the code.

## Status
**Spec draft 1, 2026-12-09. The early look (SPEC 20.0) is built** (uncommitted; the papers and the drawn bodies landing with its last wave): a generated island in cutaway with the starting base, the scientist, the day and the night, the hook in the sim (the deal, the fever, Device N, trials, the notebook's rule, the test gone wrong), jump-to scenes, and the tour. **Nothing is saved**: a reload returns to the form. **Placeholders**, each marked in its file: the island's geology and the base's layout rule (M1), the deck cut to what can be enacted with growth always dealt, one form (the ray), four flaws, the first row of SPEC 11.8. The next step is M0 ([docs/TODO.md](docs/TODO.md)). The user has not yet read the spec: everything but the user's four calls (the name, the side-on cutaway, the pace, outings sent and reported) is provisional, with a question in SPEC 22.

## Source of truth
- **The spec** is the design. The README is a short public summary; if they disagree, the spec wins.
- A design decision made in conversation goes into the section file it changes and a dated row in `docs/spec/21-decisions.md`. Open questions are in `docs/spec/22-questions.md` and its parts (the next question is number 65).
- Sections marked *phase 2* are frames: do a design pass with the user before building them.

## Rules that are easy to break
- **Originality (SPEC 3).** Nothing from the works SPEC 3.1 names: no names, coined terms, signature devices, or looks, in the game, its data, or `package.json`. The banned words (SPEC 3.5) appear nowhere in game text or the spec's own voice: the creatures are **specimens**, a **subject** under test, **creatures** in the paper. `tests/originality.test.ts` enforces the deny list in `src/content/deny.ts`; the name generator reads it too.
- **Layers (SPEC 18.2).** `src/sim/` and `src/content/` never import from `render/`, `ui/`, `platform/`, or `tools/`, and use no browser API. The whole game runs in Node. **Their one package import is `@html-games/core`'s root entry** (never `/platform` or `/guard`, never `@html-games/sound`); `content/` imports only `content/`. `render/` may import `sim/`, `content/`, `render/`; `ui/` those and `ui/`; `tools/` `sim/`, `content/`, `tools/`.
- **Determinism (SPEC 18.3).** In `sim/` and `content/`: no `Math.random`, `Date`, `performance`, browser globals, transcendental `Math` calls, or `**`; no classes, `Set`, or `Map`; integer units (mm, g, tenths of °C, W, ticks). Each system rolls only its own named stream. Entities in ID order. `GameState` is plain JSON. `tests/determinism-guard.test.ts` enforces it.
- **The UI issues commands; only the sim changes state (SPEC 18.5).** Held keys and clicks are commands on the sim's tick; a refused command changes nothing and isn't recorded. Nothing reaches the sim while paused (SPEC 4.3).
- **Dealt and known (SPEC 18.6).** What a component or a gene block does is read only through `GameState.laws` and `GameState.genes`; `render/` and `ui/` never read either (a test scans for it). The screens show only the notebook (`GameState.known`). Generation never reads the deal's streams. Pencilled guesses are the UI's, never the sim's.
- **Nothing unknown is ever explained (SPEC 2.1, 2.2).** No tooltip, label, colour, or hover says what an unknown thing does; components are named only by look, hum, and smell; a principle's name appears only on a notebook page. Tallies, never a probability.
- **A flaw only adds or stops, and spread is never more than a step (SPEC 10.8, 10.9).** Anything that lets either change the principle, the steps beyond one, or the reach breaks the notebook's rule (SPEC 11.5).
- **The scientist is one body (SPEC 2.3).** Splicing, building, testing, the chalkboard by day, a lever, the intercom, a device: only standing there. The morning is the one exception (SPEC 4.2).
- **Every level on screen (SPEC 19.2).** The whole island fits the default view; zoom and scroll, never a level switch.
- **Screens are things in the lab first (SPEC 19.5):** a form, a chalkboard, a notebook, a paper, before a menu.
- **Text is data** in `src/content/text/` (SPEC 19.4). No strings in sim or UI code. The lab-report register, never winking; B-movie violence, no gore.
- **Tuning:** build numbers marked *(tuning)* as written, report the bot's numbers (SPEC 18.9), and change them only when the user asks.
- **Imports carry the `.ts` extension; erasable TypeScript only** (no enums, namespaces, or constructor parameter properties) (SPEC 18.1).
- **Sound rolls `dice()`, never `Math.random`,** and the sim decides what is heard (SPEC 19.6). Read [packages/sound/CLAUDE.md](../../packages/sound/CLAUDE.md) before any sound work.
- **Storage keys start with `results-may-vary`** (SPEC 18.7).
- **Tests over about a second need an explicit timeout** of at least ten times what they take here: CI is 2.5× to 5× slower, and a timeout there fails every game's deploy (SPEC 18.8).
- **Headless browsers only through `openBrowser`** (`@html-games/sound/tools`), and `pgrep -fl chrome-headless-shell` shows none of yours afterwards (SPEC 18.10, root CLAUDE.md).

## Commands
From the repo root: `npm run dev|test|typecheck|build|tour -w results-may-vary`; later `sweep`, `bot`, `replay`, `repin`, `bench` (SPEC 18.8–18.11). `tour` (`scripts/tour.mjs`) screenshots the form, the island by day and night, every room zoomed, and the hook's scenes at 1366×768 into `renders/tour/`, failing on any page error ([docs/features/08-playtest-kit.md](docs/features/08-playtest-kit.md)).

In the dev server only: `/?seed=<seed>` starts a run with no form; `/?scene=<name>&seed=<seed>` a jump-to scene: `start`, `bench`, `ready`, `result`, `wrong`, `notebook`, `night`, `ladder` (`src/tools/scenes.ts`); `&view=<cx>,<cy>,<ppc>` sets the view, `&still=1` holds animations; `window.rmv` drives the run (`state`, `send`, `advance`, `view`, `paper`, `pause`, `still`, `setState`: [docs/features/01-core.md](docs/features/01-core.md)). The dev panel on backquote comes later (SPEC 18.10).

## Rules the code relies on
- **Scenes are reached by commands, never by writing state** (`tools/play.ts`): a scene's setup and record replay to its hash, and `tests/scenes.test.ts` checks every scene holds what it promises. A scene that needs something of the deal throws `Unfit` and is searched for from its seed; tools may read the laws to decide. Scripts and the tour use `window.rmv`'s `view`, `paper`, `pause`, `still`, `advance`, never `setState`.
- **The screens never read `hook.effects` or `hook.pending`** (they name what landed), nor the laws. What they may read is listed in [docs/features/05-hook.md](docs/features/05-hook.md).
- **The base relies only on the site's guarantees** (`sim/island/site.ts`), checked on `makeIsland`'s world (the base cuts through the tube's roof). An island change keeps them.
- **Built `wall` and `rubble` cells are the terrain's to draw**, not the rooms'; air above `site.surface` is drawn as sky.
- **A script that drives the page** runs Vite with `hmr: false` and `watch: null` (another edit must not reload it mid-run) and clicks the canvas with dispatched `PointerEvent`s (the helper has no mouse).

## Task tracking (SPEC 20.3)
The user clears context often. **docs/TODO.md is the hand-off and the checklist.**
- Write a milestone's checklist before its code. Each item fits one session and names its SPEC sections.
- Tick an item when it works and is tested, write its FEATURES.md entry in the same session, and **update the hand-off notes after every task.** A milestone or item built gets an entry in MAP.md with its files; this file gets only a new rule, never the history.
- Keep every doc small: notes, not narrative.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked. Pushing to `main` deploys the public site.
