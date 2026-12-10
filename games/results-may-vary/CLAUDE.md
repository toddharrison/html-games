# Results May Vary

**Results May Vary**: a browser roguelike about a scientist the academy threw out, living under an island they have hollowed into a laboratory. Splice animals into specimens, build devices in a fever you can't explain afterwards, and learn what they do by trying them on something and watching. Plan the day, watch the specimens carry it out, and meddle with the scientist's own hands when it goes wrong. The world across the water is sent to and read about in the morning paper, and sends people to stop you. Side-on cutaway, every level on screen. An original game in the mad-science genre.

This game is in the html-games monorepo. The repo-wide rules (layout, commands, deploy, commit workflow, versions) are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/results-may-vary/`.**

**It is not yet a workspace.** There is no `package.json`, no code, and no tests until the first milestone (M0, SPEC 20.1) makes it one; until then the repo's `npm test`, `typecheck`, and `build` don't see it, and the site doesn't list it.

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes at the top, then the open checklist. They say what is in progress and the exact next step.
2. **Only the spec sections the next item names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; the spec is one file per section in [docs/spec/](docs/spec/). Don't read the whole spec.
3. Once they exist (M0 starts them): only the `docs/FEATURES.md` entries for the systems you touch, and the `docs/MAP.md` entries that say which files they live in.
4. Then the code.

## Status
**Spec draft 1, 2026-12-09. Nothing is built.** The user has not yet read the spec: everything but the user's four calls (the name, the side-on cutaway, the pace, outings sent and reported) is provisional, with a question in SPEC 22. The next step is M0, the bench (SPEC 20.1).

## Source of truth
- **The spec** is the design. The README is a short public summary; if they disagree, the spec wins.
- A design decision made in conversation goes into the section file it changes and a dated row in `docs/spec/21-decisions.md`. Open questions are in `docs/spec/22-questions.md` and its parts (the next question is number 62).
- Sections marked *phase 2* are frames: do a design pass with the user before building them.

## Rules that are easy to break
- **Originality (SPEC 3).** Nothing from the works SPEC 3.1 names: no names, coined terms, signature devices, or looks, in the game, its data, or `package.json`. The banned words (SPEC 3.5) appear nowhere in game text or the spec's own voice: the creatures are **specimens**, a **subject** under test, **creatures** in the paper. `tests/originality.test.ts` enforces the deny list in `src/content/deny.ts`; the name generator reads it too.
- **Layers (SPEC 18.2).** `src/sim/` and `src/content/` never import from `render/`, `ui/`, `platform/`, or `tools/`, and use no browser API. The whole game runs in Node.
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

## Commands (planned in SPEC 18; none built yet)
From the repo root once M0 makes the workspace: `npm run dev|test|typecheck|build -w results-may-vary`; later `tour`, `sweep`, `bot`, `replay`, `repin`, `bench` (SPEC 18.8–18.11). Jump-to scenes at `/?scene=<name>&seed=<seed>` and the dev panel on backquote, dev server only (SPEC 18.10).

## Task tracking (SPEC 20.3)
The user clears context often. **docs/TODO.md is the hand-off and the checklist.**
- Write a milestone's checklist before its code. Each item fits one session and names its SPEC sections.
- Tick an item when it works and is tested, write its FEATURES.md entry in the same session, and **update the hand-off notes after every task.** A milestone or item built gets an entry in MAP.md with its files; this file gets only a new rule, never the history.
- Keep every doc small: notes, not narrative.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked. Pushing to `main` deploys the public site.
