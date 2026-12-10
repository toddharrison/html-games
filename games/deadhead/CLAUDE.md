# Deadhead

**Don't Be a Deadhead** ("Deadhead" for short): a browser roguelike about the captain of a worn freighter in a generated sector. Haul cargo, take jobs, hire and fire a crew, keep the ship running, stay ahead of the payment and the law. The ship is a deck plan the captain walks: one person, one job at a time. An original game in the space-western genre.

This game is one workspace in the html-games monorepo. The repo-wide rules (layout, commands, deploy, commit workflow, versions) are in the root [CLAUDE.md](../../CLAUDE.md). **Paths in this file and in this game's docs are relative to `games/deadhead/`.**

## Starting a session (read little, in this order)
1. **[docs/TODO.md](docs/TODO.md)**: the hand-off notes at the top, then the open checklist. They say what is in progress and the exact next step. (Finished checklists and old notes: `docs/features/00-build-log.md`; the playtest queue: `docs/PLAYTEST.md`; gaps found while building: `docs/KNOWN.md`. Read them only when the task needs them.)
2. **Only the spec sections the next item names.** [docs/SPEC.md](docs/SPEC.md) is a one-screen index; the spec is one file per section in [docs/spec/](docs/spec/). Don't read the whole spec.
3. **Only the docs/FEATURES.md entries for the systems you touch**, and the [docs/MAP.md](docs/MAP.md) entries that say which files they live in.
4. Then the code.

## Status
**Built:** M0 (the deck), M1a (the sector), M1s (the ships), M1b (the trade) and its follow-up (the money and the black market), M2 (crew), the first job, the playtest kit, M3 (upkeep), new debt, M4a (the law, and death), M4b (trouble in transit), M5 (a living sector), M5+ (the mail), M5s (the sky), M5L (the living lanes), the card table and the law on gaming, the playtests of 2026-12-05, the band, ten ship classes in the history and the fleet, distress calls, refits and the drawing table, the ship trade and selling up. **Released as 0.4.0** (2026-12-07); the in-development notice stays on until the user says. Save schema 28 (older saves are refused at every bump).

- **Where a thing lives:** [docs/MAP.md](docs/MAP.md), one entry a milestone with its files and its FEATURES sections. Read the entries for what you touch.
- **What is in progress and what is next:** [docs/TODO.md](docs/TODO.md). **What exists, by system:** [docs/FEATURES.md](docs/FEATURES.md) (an index of `docs/features/`).
- Commands: `npm run dev|test|typecheck|build|tour|sector|sweep|bot|replay|repin -w deadhead`. Stack: TypeScript 7, Vite 8, Vitest 5, fast-check 4, no game framework, no runtime dependencies; `@html-games/sound` is the one import from outside this folder. Snowline ([games/snowline/](../snowline/)) is the model for project setup, layers, and tooling.

## Kept true (what the code relies on; found the hard way)
- **Her plan is her own.** Read it with `planOf(s)`, never `getPlan(s.ship.plan)` (a class's drawing); change it with `setPlan`. Her hold, berths, tank, and stores come from it (`statsOf`).
- **Her hull can change in a run** (the ship trade). Her class is `s.ship.plan`, never the form's `s.setup.applicant.shipClass`; `sector.start` points at the hull she has now (with `t` and `gave`): read her price and her past from it.
- **No round of buying a hull, yard work, and selling her back makes money** (`tests/shipTrade.property.test.ts`): keep it true when a price or a yard's rate changes.
- **A class that trades is in `TRADE_CLASSES` and in every table keyed by it** (the typecheck names them); a government's kind is in `GOV_CLASSES` and carries nothing; what she may own is `OWN_CLASSES`.
- **Every seed's sector moves when the history changes.** The seeds the scenes, the tour, and the tests stand on are pins with rules (`src/tools/pins.ts`, `pinRules.ts`; `npm run repin`, below).
- **The gaming law's rule in the history rolls nothing**, so the pinned seeds stand (`tests/gamingLaw.test.ts`): keep it so.
- **The card table is a house game:** the house always wins in the end and the pots are big (the user's rule; measured in spec 7.7: keep it true when its numbers change).
- **A lookup kept in a module must be keyed by everything it is worked out from** (spec 17.3): a route once depended on the day it was first asked for, and a save loaded went another way (FEATURES §119).
- **In play `sec.ports` and `s.markets` grow and hold ghosts, places and bodies move, lanes change their days,** and a game takes about twice as long to make.
- **What a screen keeps is not the save's:** the drawing table's pencilled list, the broker's papers, the chart's view. The sim holds only what a command changed.

## Testing fast
- `npm test -w deadhead` is about 27 s (a new game is made once a form and copied: `newGame`'s `gameCache`; a test that changes a table of numbers before making a game calls `forgetGames()`; `DEADHEAD_CHECK_GAMES=1 npm test -w deadhead` checks every copy against a game made again). `npm run test:changed -w deadhead` (files touched since the last commit), `npm run test:quick -w deadhead` (no property tests), `npm run test:watch -w deadhead`.
- `http://localhost:5173/?scene=<name>&seed=<seed>` (dev server): start, underway, fault, arrived, docked, market, hall, crew, payday, backroom, customs, month3, tell, fire, vacuum, eva, yard, refit, drawing, lots, survey, bill, redbill, traded, sellup, sold, adrift, whippet, bullock, sumpter, hackney, tun, mule, cutter, mastiff, palfrey, loan, letter, inspection, search, bribe, compartment, impound, death, contact, chase, pirates, fight, gear, flee, bar, offer, rumour, salvage, smuggle, almanac, opensky, post, mailbag, sky, raids, waystation, cards, backgame, raid, distress, alongside, lure. With no `&seed=` a scene plays on its own pin. Backquote: the dev panel (speeds, Skip to arrival, Pass days, cheats, Copy replay).
- `npm run replay -w deadhead -- <file.json>`: a copied replay, headless.
- **After any change to the history** (every seed's sector moves): `npm run repin -w deadhead` asks each pinned seed's rule (`src/tools/pinRules.ts`) and finds a new seed where one no longer holds, writing `src/tools/pins.ts` (about 20 s); `-- --goldens` records the golden replays again; `-- --check` only says. Never write a seed that is there for what its sector offers into a scene, the tour, or a test: name its pin, or add one with a rule.
- `npm run music -w deadhead [-- <tune...>]`: each tune rendered seeded to `renders/music/` (WAV, numbers, spectrogram, MIDI); fails on a clip or a render that doesn't repeat.
- `npm run tour -w deadhead -- <section...>` (form deck port slip fault handover event customs crew win builder upkeep debt law trouble sector legacy mail sky fleet trade) from scenes; `-- --changed` lists the shots that changed.
- `npm run bot -w deadhead -- --crew 2 --upkeep` is bot v4 (keeps the ship); `--smuggle` the smuggler, `--opensky` Open Sky; `--class <cls>` any hull she may own; `--trade-up`, `--trade-down`, `--sell-up`, `--refit` the keeper's habits at a yard (asked for, never the default; `--out <dir>` for the report). `npm run bot -w deadhead` and `npm run sweep -w deadhead` run on worker threads (the cores, at most 8): `-- --threads 1` / `SWEEP_THREADS=1` for one, `-- --check` to prove the bot's runs the same.

## Source of truth
- **The spec** is the design. A README is a short public summary; if they disagree, the spec wins.
- A design decision made in conversation goes into the section file it changes and a dated row in `docs/spec/20-decisions.md`. Open questions are in `docs/spec/21-questions.md` (next: Q105).
- Sections marked *phase 2* are frames: do a design pass with the user before building them.

## Rules that are easy to break
- **Originality (SPEC 3).** No names, coined terms, signature devices, or looks from *Firefly*, *Serenity*, *Cowboy Bebop*, *Star Wars*, *Traveller*, *FTL*, or *Elite*, in the game, its data, or `package.json`. `tests/originality.test.ts` enforces the deny list in `src/content/deny.ts` (the name generator uses it too); add to it there.
- **Layers (SPEC 17.2).** `src/sim/` and `src/content/` never import from `render/`, `ui/`, `platform/`, or `tools/`, and use no browser API. The whole game runs in Node.
- **Determinism (SPEC 17.3).** In `sim/` and `content/`: no `Math.random`, `Date`, `performance`, transcendental `Math` calls, or `**`. Randomness comes from a named stream in `sim/rng.ts`, one per system. Entities in ID order; nothing depends on `Set`/`Map`/key order. `GameState` is plain JSON. `tests/determinism-guard.test.ts` enforces this.
- **The UI issues commands; only the sim changes state (SPEC 17.4).**
- **The sector's history is worth its time (SPEC 5.2).** Depth and causes before speed: nothing in the present is dealt from a table without a cause in the chronicle. Tests use short histories.
- **One body, one job (SPEC 2.1).** Nothing on the ship happens without a person standing where it happens.
- **All decks on screen at once (SPEC 2.2).** No deck switching; the view zooms and scrolls, fitting every deck by default.
- **Ship plans are checked (SPEC 8.12).** `sim/plan.ts` runs in the tests and the builder; `getPlan` (a class's drawing) and `planOf`/`setPlan` (a hull's own, in her save) refuse a plan that fails. Edit ships in the builder or by hand; a new ship joins `PLANS` in `sim/plans.ts`.
- **A new screen is a thing in the world first (SPEC 18.6):** a form, a letter, a chalkboard, before it is a menu.
- **Events, traits, banter, and text are data** in `src/content/` (SPEC 14.1, 18.4). No strings in sim or UI code.
- **Tuning:** build numbers marked *(tuning)* as written, report the bot's numbers, and change them only when the user asks (SPEC 17.7).
- **Imports carry the `.ts` extension; erasable TypeScript only** (no enums, namespaces, or constructor parameter properties).
- **Sound rolls `dice()`, never `Math.random`,** and the sim decides what is heard (SPEC 18.5). Read [packages/sound/CLAUDE.md](../../packages/sound/CLAUDE.md) before any sound work.
- **The band has a second copy.** `band/Band.cpp` is `src/platform/music.ts`'s four instruments, seats, and sky ported to C++ for the sound package's DAW plugin ([band/README.md](band/README.md)). Change an instrument, a seat, the sky, or `bandOf` and the same change is owed there.
- **Storage keys start with `deadhead/`.**
- **Tests over about a second need an explicit timeout:** CI is 2.5× to 5× slower than a laptop (5× on the bots' tests), and a timeout there fails every game's deploy. Give it at least ten times what the test takes here.

## Task tracking (SPEC 19.3)
The user clears context often. **docs/TODO.md is the hand-off and the checklist; docs/FEATURES.md is what's built.**
- Write a milestone's checklist before its code. Each item fits one session and names its SPEC sections.
- Tick an item when it works and is tested, write its FEATURES.md entry in the same session, and **update the hand-off notes after every task.** A milestone or an item built gets an entry in [docs/MAP.md](docs/MAP.md) with its files; this file gets only a new rule, never the history.
- Keep every doc small: notes, not narrative.

## Workflow
Follow the root [CLAUDE.md](../../CLAUDE.md): leave changes uncommitted and commit only when asked. Pushing to `main` deploys the public site.
