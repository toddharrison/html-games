# 17. Technical

## 17.1 Stack
The same as Snowline: TypeScript 7, Vite 8 (`base: './'`), Vitest 5, fast-check 4, no game framework, no runtime dependencies. `@html-games/sound` is a dev dependency bundled by Vite ([packages/sound](../../../../packages/sound/CLAUDE.md)). The deck and the map are Canvas 2D; menus, port screens, and the planner are DOM. Imports carry the `.ts` extension and only erasable TypeScript is used (no enums, namespaces, or constructor parameter properties), so Node runs any module directly. Copy Snowline's `tsconfig`, Vite, and Vitest setup as the starting point.

## 17.2 Layers
| Folder | Holds | May import |
|---|---|---|
| `src/sim/` | The whole game as pure functions over `GameState`: the step, every system, generation | `content/` |
| `src/content/` | Data: deck plans, goods, traits, events, text, tables | nothing |
| `src/render/` | Canvas drawing of the deck and map, from state | `sim/`, `content/` |
| `src/ui/` | DOM screens and input; turns clicks into commands | `sim/`, `content/`, `render/` |
| `src/platform/` | Storage, the audio context, the frame loop, the wall clock | anything |
| `src/tools/` | The bot, golden replays, inspectors | `sim/`, `content/` |

`sim/` and `content/` use no browser API and never import upward. The whole game runs in Node.

## 17.3 Determinism
In `sim/` and `content/`:
- No `Math.random`, `Date`, or `performance`. No `Math.sin/cos/tan/pow/exp/log/sqrt`-family calls or `**`, whose results can differ between engines; use integer arithmetic, lookup tables, and piecewise-linear curves, with any shared helpers in `sim/math.ts`.
- Randomness comes from **named streams** in `sim/rng.ts`, each seeded from the run's seed and its name, each with its state in `GameState`: `geography`, `history`, `names`, `economy`, `politics`, `crew`, `faults`, `events.transit`, `events.port`, `law`, `fights`, `rumours`, `banter`, and others as needed (`cards` is the card table's, 7.7). A system rolls only on its own stream, so adding a roll in one never changes another.
- Process entities in ID order. Never let logic depend on `Set`, `Map`, or object key order.
- `GameState` is plain JSON data: no classes, functions, or cycles.
- **What is remembered between steps outside `GameState` may only be what the state alone gives**, whenever it is asked for: a lookup kept in a module (routes, reaches, a plan's links) is keyed by everything it is worked out from. A game loaded from a save starts with nothing remembered and must go the same way as one played straight through (`tests/golden.test.ts`: a made game and its copy). Routes use the hours as last reckoned (`Sector.distances`, `Sector.approaches`), never the day's positions.
- The step length is fixed (SPEC 4.3); the frame rate never reaches the sim.
- `tests/determinism-guard.test.ts` scans `sim/` and `content/` for the banned calls and gates the deploy.

## 17.4 Commands and replays
The UI never changes state. It issues **commands** (plain data: walk here, order this, plan that, buy, choose) that the sim applies at step boundaries. A run is its seed plus its command list, which gives:
- **golden replays** (`src/tools/goldens.ts`, `tests/golden.test.ts`): recorded command lists whose final state hash must not change unless a change is meant;
- reproducible bug reports;
- the bot, which plays by issuing the same commands.

## 17.5 Saves
| Key | Holds |
|---|---|
| `deadhead/run` | The current run's `GameState`, with a save version |
| `deadhead/legacy` | SPEC 16.1 |
| `deadhead/settings` | Options, hints seen |

If a run outgrows `localStorage`, move it to an IndexedDB database named `deadhead`. A failed save is reported to the player, never swallowed.

## 17.6 Testing
- `npm test` runs in CI and gates every game's deploy: deterministic and under 30 s. **The CI runner is 2.5× to 5× slower than a laptop (5× on the bots' tests, 2026-12-05, when the 0.3.0 deploy failed on one): any test over about a second gets an explicit timeout, of at least ten times what it takes on a laptop.**
- **A new game is slow too** (its fleet plays 120 days before she arrives, SPEC 6.9.3): `newGame` keeps the last eight games made, as text, by their whole form, and hands out copies (`gameCache`; `forgetGames()` for a test that changes a table of numbers and then makes a game). `DEADHEAD_CHECK_GAMES=1 npm test` makes every game again and fails where a copy differs. The longest suites are split into files that run side by side (`scenes.N.test.ts` from `tests/scenesSuite.ts`, the three bots, the years' decade). `npm test` is about 27 s on a laptop (it was 50 s).
- Sector generation is slow by design (SPEC 5.2.7): tests build small sectors with short histories, and one full-length generation runs with an explicit timeout (SPEC 5.2.9).
- Unit tests per system; property tests (fast-check) for generation (SPEC 5.7's rules over many seeds) and for invariants (money and cargo are conserved, nobody is in two places, prices stay positive).
- The determinism guard (17.3), golden replays (17.4), the originality test (SPEC 3.4), the event walk (SPEC 14.1).
- By hand, as scripts: `npm run sweep` (generate 1,000 sectors, report failures and spread), `npm run sector -- <seed>` (print a sector: chronicle, governments, laws, ports, prices; `--why` and `--life`, SPEC 5.2.9), `npm run bot`, `npm run tour` (headless screenshots of every screen, failing on page errors; follow Snowline's scripts). The ship builder (SPEC 8.12) is a dev-only page, `builder.html`, whose entry is in `platform/`. Output goes to a git-ignored `renders/`.
- The playtest kit, dev server only (`platform/dev.ts`, `tools/scenes.ts`, `tools/cheats.ts`; FEATURES §38): jump-to scenes (`/?scene=<name>&seed=<seed>`) reached by real commands, extra speeds, Skip to arrival, the dev panel (backquote) with cheats that mark a run dev-touched, Copy replay and `npm run replay`; the tour by section from scenes with `--changed`; the bot and sweep on worker threads, identical to a serial run.
- **Pinned seeds** (2026-12-06; FEATURES §150). A scene, the tour, or a test that needs what a sector offers (every scene playing, a law on gaming at the start, a band's waters near, a region in reach, a fixer with the lift) names a pin in `src/tools/pins.ts`, never a seed; each pin has a rule that can be asked of any seed (`src/tools/pinRules.ts`). A change to the history moves every sector: `npm run repin` keeps the pins whose rules hold and finds the first seed for those that don't (`--goldens` records the golden replays again). A scene with no seed named plays on its pin, and says what it may say where a sector lacks its situation (`Scene.pin`, `mayFail`). Scenes stay real runs: nothing is written into a sector to make one play.

## 17.7 The bot
`src/tools/bot.ts` plays whole runs through commands, on the setup presets (SPEC 4.5), with policies (careful hauler, smuggler, reckless) and the planner's own "fill it for me". `npm run bot` plays many seeds and writes `renders/bot/report.txt`: months survived, cash over time, how runs ended, months to pay off, crew turnover, time spent adrift. **Balance is judged from this report and from the user's playtests. Numbers marked *(tuning)* are built as written, reported, and changed only when the user asks.**

**The ships and refits (item 15, 2026-12-07; FEATURES §166-§168; every rule the bot's own, provisional).** `--class <cls>` starts her in any of the ten hulls she may own (a seed with no such hull on a lot gets a Dray, as a player does, and is counted out of the report). The keeper works each as a player would: a Tun trades fuel and ice, a Mule tows. Four habits, each asked for by its flag and each the keeper: `--trade-up` (a bigger hold for general cargo when the bill can be signed and her reserve is left), `--trade-down` (any trade that clears her mortgage), `--sell-up` (in place of being repossessed), `--refit` (unused quarters made hold at her first yard). They issue the commands the screens issue and know what the screens show. With none asked for a bot plays as it always did. `--out <dir>` writes the report elsewhere than `renders/bot/`.

## 17.8 Performance
60 frames a second on a mid-range laptop. Sector generation may take up to about 20 s (SPEC 5.2.7); it runs in slices, as a pure function called repeatedly, so the page stays responsive and Node can run it straight through. A lapse at 1 h per second is 60 sim steps a second and must leave the frame untouched; the daily economy and monthly politics steps must not hitch.
