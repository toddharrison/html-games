# Half a Share

**Half a Share**: a roguelike RPG about the porter and torchbearer a party of adventurers hires for half a share. Follow them into the Deep, hold the light (which is also what their magic is drawn from), carry, map, obey or not, and come up to be paid, or alone, or not at all. What one hireling learns reaches the next only through the margins of a guidebook, the Companion, the house copy chained to the hirelings' table, rumour, chalk marks, and the bodies of those who went before. Turn-based, with running time a key away; about 30 minutes a run.

This game is in the html-games monorepo. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/half-a-share/`.**

**It is a workspace** (since M0 item 5): the repo's `npm test`, `typecheck`, and `build` include it, and the site lists it with an in-development notice. It imports [`@html-games/core`](../../packages/core/CLAUDE.md) (streams, integer maths, the hash, the turn clock, input, the store, the guard), [`@html-games/light`](../../packages/light/CLAUDE.md) (the light field and sight; its `/webgl` layer draws the light), and `@html-games/sound`.

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes, then the open checklist.
2. **Only the spec sections the task names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; don't read the whole spec.
3. Only the [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch, and the [docs/MAP.md](docs/MAP.md) entries that say where they live.
4. Then the code.

## Status
Spec draft 3, 2026-12-17; every question (Q1–Q30) is answered by the user, and what is still *provisional* or *(tuning)* in a section is a smaller working call. **M0 is in progress** (docs/TODO.md): the shared light and turn clock, the workspace with its sim core, the placeholder level, the hireling walking it by the light they hold, the look (the view, the baked ground, the air), and flames (torch, lantern, candle with lives, held, hooded, set down, lit and struck, the draught, the crystal, the dark; drawn, keyed, and read out at the page's foot), the party of three (following the light, their orders, opinion), the draw (the wick's spells taken from the hireling's flame), and creatures and fights (a shy tapper and flame-eating snuff-moths, wounds, binding, four endings) are built.

## Source of truth
- **The spec** is the design. A decision made in conversation goes into the section file it changes and a dated row in `docs/spec/15-decisions.md`; open questions are in `docs/spec/16-questions.md` (the next is Q31).

## Rules that are easy to break
- **Originality (SPEC 3).** The guidebook homage is its voice only: no title pattern, lines, jokes, or numbers from the work it honours. No names or terms from the works SPEC 3.1 lists.
- **You are the help (SPEC 2.1).** No experience from kills; the hireling never becomes the party's best fighter.
- **Light is the key idea (SPEC 2.2, 9, 12.1, 13.7).** Nothing is drawn or known outside a light; what looks lit is lit, by the sim's light; the light on screen gets real care (shadows, glow round corners, reflections). Casters draw from the hireling's flame where it is, never take it.
- **Word needs a hand to carry it (SPEC 2.4, 11).** Nothing learned passes to a later hireling except by the house copy, the table, a mark, or the dead.
- **Machinery goes in packages (SPEC 13.8; the user's call).** What isn't this game's content (the light field and its WebGL layer, the turn clock, and the candidates SPEC 13.8 lists) is built general in `packages/`, with this game as its first user; the game keeps its numbers and rules.
- **Layers (SPEC 13.2).** `src/sim/` and `src/content/` never import from `render/`, `ui/`, `platform/`, or `tools/`, and use no browser API; the whole game runs in Node. **Their only package imports are the root entries of `@html-games/core` and `@html-games/light`** (never `/platform`, `/webgl`, `/guard`, or `@html-games/sound`); `content/` imports only `content/`. `render/` may import `sim/`, `content/`, `render/`; `ui/` those and `ui/`; `tools/` `sim/`, `content/`, `tools/`. `tests/determinism-guard.test.ts` enforces it.
- **Determinism (SPEC 13.3).** In `sim/` and `content/`: no `Math.random`, `Date`, `performance`, browser globals, transcendental `Math`, or `**`; no classes, `Set`, or `Map`; integer units. Each system rolls only its own named stream (`sim/rng.ts`). `GameState` is plain JSON.
- **The UI issues commands; only the sim changes state (SPEC 13.4).** A refused command changes nothing and isn't recorded. Turns and running are one sim: a running turn with nothing given is a wait.
- **Nothing is seen through rock.** What the hireling knows is lit **and** in sight (`sim/light.ts` `seen`); a new glow, body, or sound's source is drawn only through it.
- **The drawing agrees with the sim's light.** What the game draws lit, the sim's field calls lit (the layer takes the field each turn); the game's light numbers live in `content/`, never in the package. A glow drawn in the emissive canvas is also a weak source in the field.
- **Text is data** in `src/content/text/` (SPEC 12.4); `say` throws on a missing key. The Companion's voice, never winking.
- **Imports carry `.ts`; erasable TypeScript only.** Storage keys start `half-a-share/`. Sound rolls `dice()`, never `Math.random`.
- **Tests over about a second need an explicit timeout** of at least ten times what they take here (CI is slower).
- **Headless browsers only through `openBrowser`** (`@html-games/sound/tools`), and `pgrep -fl chrome-headless-shell` shows none of yours afterwards.

## Commands
From the repo root: `npm run dev|test|typecheck|build|shots -w half-a-share` (`shots`: pictures of five places on three seeds, of the flames and the party on one, and of the creatures, the draw, a fight, and each ending, with the agreement check, into `renders/shots/`); `npm run play -w half-a-share -- --by pointer|keys [--seed 42]` plays a whole expedition in a real page by mouse events alone or by key events alone, failing on a page error, and `-- --layout` checks the screen at 800 × 600, 1280 × 800, and 1920 × 1080 (nothing overlapping or cut off, the hireling and an order clear of the strips; pictures into `renders/play/`); `npm run bot -w half-a-share` plays four scripted hirelings through whole expeditions on 60 seeds and prints a table (endings, deaths and causes, spells, flame used). `/?seed=<seed>` starts a run on that seed. Keys (SPEC 12.6, 12.7; every key but the steps has a button beside what it acts on, shown while the sim would take it): Tab switches turns and running, 1 and 2 set running's pace (1×, 2×); Space waits a turn in turns and holds when running, `.` waits a turn either way, and either held keeps waiting; arrows or WASD step (Q E Z C diagonals), Escape stops an order (with settings open, only shuts them), X changes hands, a click walks there; flames (SPEC 12.6): L light, R raise, V lower, H hood, T wick, G set down or take up, O put out, P fill the lantern, K hang it on the hook or take it off; the party (SPEC 7.9): F follow them; no key does or refuses an order, the player acts it out. Fights (SPEC 10.5): J strike with the knife, I bind a wound; down but awake, the arrows crawl. Going up is walking out through the mouth (a second press, once told; by pointer, its button clicked twice). Settings (a button by the clock, no key): running's three drops to turns, the overhead's solidity (the same value as `?overhead=`), less motion; kept under `half-a-share/drops`, `overhead`, `motion`.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked.
