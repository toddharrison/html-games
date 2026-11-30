# Deadhead

**Don't Be a Deadhead** ("Deadhead" for short): a browser roguelike about the captain of a worn freighter in a generated sector. Haul cargo, take jobs, hire and fire a crew, keep the ship running, stay ahead of the payment and the law. The ship is a deck plan the captain walks: one person, one job at a time. An original game in the space-western genre.

This game is one workspace in the html-games monorepo. The repo-wide rules (layout, commands, deploy, commit workflow, versions) are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/deadhead/`.**

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes at the top, then the checklist. They say what is in progress and the exact next step.
2. **Only the spec sections the next item names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; the spec is one file per section in [docs/spec/](docs/spec/). Don't read the whole spec.
3. **Only the docs/FEATURES.md entries for the systems you touch** (once it exists).
4. Then the code.

## Status
**M0 (the deck) is built** (2026-11-29, `f6c711d`): the workspace, the guards, RNG streams, the fixed step and commands, the Dray's deck plan drawn, walking, stations, one scripted flight with a drive fault and a repair, saves, and two golden replays. **M1a (the sector) is built** (`aae101b`): a sector's history simulated from a seed (`src/sim/sector/`), `npm run sector`, `npm run sweep`, the application form, the generation screen, the chart, the gazetteer, the logbook. **M1s (the ships) is built** (2026-11-30, `e80dd16`): fixtures and decks of their own size, the Dray redrawn and the Whippet and Bullock as plans (`src/content/ships/`), 17 components, the zoomable deck view, the ship builder (`/builder.html`, dev server only). **M1b (the trade) is built** (2026-11-30, `413a414`): markets and traffic, courses over lanes and burns, the planner and the watch bill, the port's papers ashore, jobs, the mortgage and its endings, the monthly history step, the event engine, and bot v1 (`npm run bot`). **The M1b follow-up (the money and the black market) is built** (2026-11-30, `559b1f8`): wires from any port, the bunkering reserve, bot v2 and the freight retune (Q21), and, brought forward from M4, the back room, sheets per government, customs on arrival, and SPEC 13.6's penalties (`src/sim/law.ts`). **M2 (crew) is built** (2026-11-30, `2185792`): hands drawn from the sector with service books (the hiring hall), signing on and off, wages and shares paid by hand, posts, orders, initiative and refusal, the watch bill with crew rows, fatigue, experience, the repair check, mood, loyalty, bonds, talks, banter, crew events, captain backgrounds, bot v3 (`src/sim/crew.ts`, `body.ts`, `orders.ts`, `wages.ts`, `mood.ts`, `talk.ts`, `banter.ts`). **The first job is built** (2026-11-30, `7fb460f`): an integrated tutorial: a set first contract to a port chosen for its work, signed for ashore, and the shipper's slip with nine steps ticked by the sim and pencil hints (`src/sim/firstJob.ts`, `src/ui/slip.ts`, `src/ui/hints.ts`). State in [docs/TODO.md](docs/TODO.md). What exists is in [docs/FEATURES.md](docs/FEATURES.md) (an index of `docs/features/`). **The playtest kit is built** (2026-11-30, `138aaea`): jump-to scenes, dev speeds, the dev panel, Copy replay, the tour by section (FEATURES §38). **M3 (upkeep) is built** (2026-11-30, `8c8f456`): wear and ceilings on all 17 parts, faults naming a fixture with tells before them, repair by spares grade, jury-rigs, maintenance, the bench, EVA and the gantry, fire, vacuum, doors, harm, adrift and the tow, hunger, yards and spares, the Whippet and the Bullock on the form, quirks, scars, finds, sound, bot v4 (`sim/upkeep.ts`, `hazards.ts`, `adrift.ts`, `yard.ts`, `character.ts`, `hearing.ts`, `platform/sound.ts`; spec in `docs/spec/08-ship-upkeep.md`). **New debt is built** (2026-11-30, `61b216d`): the application for an advance when she can't pay for a tow, fuel, rations, or the yard (`shortOfCash` in `sim/money.ts`; by comms adrift, none with dead comms) and at any lender's desk; creditors drawn from the sector (lenders, companies, ruling houses, congregations, private lenders, pirate bands) on their own terms; bills on the 1st paid by hand; letters, fees, a worse rate, jobs demanded, her name with lenders; their jobs through the job system; the form's Terms part; the bots borrow when stuck (`sim/credit.ts`, `content/credit.ts`, `ui/loan.ts`; spec 7.3.1). **M4a (the law, and death) is built** (2026-11-30, uncommitted): port, system, and government sheets with charges that travel; the declaration and two inspectors walking the hold at a berth; bluffs and bribes; permits, forgeries, hidden compartments and stowing; the impound for a lien; wanted notices; collectors at the berth; wounds, treating, a doctor ashore, death (the captain's ends the run); the run's notable moments and the epitaph (`sim/inspection.ts`, `papers.ts`, `collectors.ts`, `wounds.ts`, `epitaph.ts`, `moments.ts`, `ui/law.ts`; spec in `docs/spec/13-law-built.md`). M4b (the scope, patrols, chases, pirates, text fights, gear) is next. Commands: `npm run dev|test|typecheck|build|tour|sector|sweep|bot|replay -w deadhead`. Stack: TypeScript 7, Vite 8, Vitest 5, fast-check 4, no game framework, no runtime dependencies; `@html-games/sound` is the one import from outside this folder. Snowline ([games/snowline/](../snowline/)) is the model for project setup, layers, and tooling.

## Testing fast
- `npm run test:changed -w deadhead` (files touched since the last commit), `npm run test:quick -w deadhead` (no property tests), `npm run test:watch -w deadhead`.
- `http://localhost:5173/?scene=<name>&seed=<seed>` (dev server): start, underway, fault, arrived, docked, market, hall, crew, payday, backroom, customs, month3, tell, fire, vacuum, eva, yard, adrift, whippet, bullock, loan, letter, inspection, search, bribe, compartment, impound, death. Backquote: the dev panel (speeds, Skip to arrival, Pass days, cheats, Copy replay).
- `npm run replay -w deadhead -- <file.json>`: a copied replay, headless.
- `npm run tour -w deadhead -- <section...>` (form deck port slip fault handover event customs crew win builder upkeep debt law) from scenes; `-- --changed` lists the shots that changed.
- `npm run bot -w deadhead -- --crew 2 --upkeep` is bot v4 (keeps the ship). `npm run bot -w deadhead` and `npm run sweep -w deadhead` run on worker threads (the cores, at most 8): `-- --threads 1` / `SWEEP_THREADS=1` for one, `-- --check` to prove the bot's runs the same.

## Source of truth
- **The spec** is the design. A README is a short public summary; if they disagree, the spec wins.
- A design decision made in conversation goes into the section file it changes and a dated row in `docs/spec/20-decisions.md`. Open questions are in `docs/spec/21-questions.md` (next: Q42).
- Sections marked *phase 2* are frames: do a design pass with the user before building them.

## Rules that are easy to break
- **Originality (SPEC 3).** No names, coined terms, signature devices, or looks from *Firefly*, *Serenity*, *Cowboy Bebop*, *Star Wars*, *Traveller*, *FTL*, or *Elite*, in the game, its data, or `package.json`. `tests/originality.test.ts` enforces the deny list in `src/content/deny.ts` (the name generator uses it too); add to it there.
- **Layers (SPEC 17.2).** `src/sim/` and `src/content/` never import from `render/`, `ui/`, `platform/`, or `tools/`, and use no browser API. The whole game runs in Node.
- **Determinism (SPEC 17.3).** In `sim/` and `content/`: no `Math.random`, `Date`, `performance`, transcendental `Math` calls, or `**`. Randomness comes from a named stream in `sim/rng.ts`, one per system. Entities in ID order; nothing depends on `Set`/`Map`/key order. `GameState` is plain JSON. `tests/determinism-guard.test.ts` enforces this.
- **The UI issues commands; only the sim changes state (SPEC 17.4).**
- **The sector's history is worth its time (SPEC 5.2).** Depth and causes before speed: nothing in the present is dealt from a table without a cause in the chronicle. Tests use short histories.
- **One body, one job (SPEC 2.1).** Nothing on the ship happens without a person standing where it happens.
- **All decks on screen at once (SPEC 2.2).** No deck switching; the view zooms and scrolls, fitting every deck by default.
- **Ship plans are checked (SPEC 8.12).** `sim/plan.ts` runs in the tests and the builder; `getPlan` refuses a plan that fails. Edit ships in the builder or by hand; a new ship joins `PLANS` in `sim/plans.ts`.
- **A new screen is a thing in the world first (SPEC 18.6):** a form, a letter, a chalkboard, before it is a menu.
- **Events, traits, banter, and text are data** in `src/content/` (SPEC 14.1, 18.4). No strings in sim or UI code.
- **Tuning:** build numbers marked *(tuning)* as written, report the bot's numbers, and change them only when the user asks (SPEC 17.7).
- **Imports carry the `.ts` extension; erasable TypeScript only** (no enums, namespaces, or constructor parameter properties).
- **Sound rolls `dice()`, never `Math.random`,** and the sim decides what is heard (SPEC 18.5). Read [packages/sound/CLAUDE.md](../../packages/sound/CLAUDE.md) before any sound work.
- **Storage keys start with `deadhead/`.**
- **Tests over about a second need an explicit timeout:** CI is about 2.5× slower than a laptop, and a timeout there fails every game's deploy.

## Task tracking (SPEC 19.3)
The user clears context often. **docs/TODO.md is the hand-off and the checklist; docs/FEATURES.md is what's built.**
- Write a milestone's checklist before its code. Each item fits one session and names its SPEC sections.
- Tick an item when it works and is tested, write its FEATURES.md entry in the same session, and **update the hand-off notes after every task.**
- Keep every doc small: notes, not narrative.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked. Pushing to `main` deploys the public site.
