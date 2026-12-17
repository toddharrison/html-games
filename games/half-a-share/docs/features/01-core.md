# The core

## The workspace
M0 item 5 · uncommitted · playtest: n/a · SPEC 13.1, 13.2

A workspace (`package.json`: `build`, `test`, `typecheck`; `title`, `description`, `"license": "UNLICENSED"`), Vite `base: './'`, version 0.0.0. Dev dependencies on `@html-games/core`, `@html-games/light`, `@html-games/sound` (`"*"`, linked). `tsconfig.json` checks `src/`; `tsconfig.node.json` the tests and `vite.config.ts`. `vitest` runs `tests/**/*.test.ts` in Node with a 20 s timeout.

## The state, streams, commands, the turn
M0 item 5 · uncommitted · playtest: n/a · SPEC 5.1, 5.2, 13.3, 13.4

- `src/sim/state.ts`: `Setup { seed }`, `GameState { setup, turn, rng }` (plain JSON), `Recorded { at, cmd }`.
- `src/sim/rng.ts`: `STREAMS` (`deep`, `party`, `creatures`, `fights`, `flames`, `names`; a new one goes at the end), `streamsFor(seed)` through core's `makeStreams`.
- `src/sim/commands.ts`: `Command` (only `wait` yet), `applyCommand(s, cmd)` → false when refused (nothing changed, not recorded).
- `src/sim/step.ts`: `step` (one turn: every body in a fixed order, none yet, then the count), `run(s, record, turns)` (a command recorded at t is applied before step t + 1), `replay(setup, record, turns)`, `hashState` (core's `hashValue`).
- **Gotcha:** turns and running are one sim: a running turn with nothing given is a wait, which changes nothing, so the page records only commands that aren't `wait` and a replay is the record and the turn count.

## The guards and originality
M0 item 5 · uncommitted · playtest: n/a · SPEC 3, 13.2, 13.3

- `tests/determinism-guard.test.ts`: `sim/` and `content/` pass core's `determinismProblems`; `content/` imports only `content/`, `sim/` only `sim/` and `content/`, and the one packages either may import are the root entries `@html-games/core` and `@html-games/light`. Layers: `render/` → sim, content, render; `ui/` → those and ui; `tools/` → sim, content, tools.
- `src/content/deny.ts`: `DENY_TERMS` (anywhere) and `DENY_NAMES` (as a name), each under the work it belongs to (SPEC 3.1), plus the guidebook's title pattern "The X's Guide to the Y"; `deniedIn`, `denied`, `denyPattern` (whole words, any whitespace in a phrase). `tests/originality.test.ts` scans `src/` (but `deny.ts`), the text table, `package.json`, and `index.html`.
- **Gotcha:** "torchbearer" is banned (a work's title, SPEC 3.1), so the game's own text says *hireling*, *porter*, or what the hireling does.

## The text table
M0 item 5 · uncommitted · playtest: n/a · SPEC 12.4

`src/content/text/`: one file an area (`core.ts`), keys `<area>.<name>`, merged in `index.ts` (`TEXT`, `AREAS`); `say(key, slots)` fills `{slots}` and **throws on an unknown key**. No string shown to the player anywhere else.

## The page shell
M0 item 5 · uncommitted · playtest: n/a · SPEC 5.2, 12.1, 13.7

- `index.html` (the view canvas, a strip with the notice and the clock, a hidden refusal), `src/main.ts` (a run on `?seed=` or a fresh six-digit seed, the page's own randomness), `src/ui/page.css` (true black around the view).
- `src/platform/app.ts` `startApp(root, seed)`: `createLightLayer` on the view; **no WebGL2 → the refusal (`core.noLight`) and nothing else**, no 2D fallback. Otherwise the run's level and bodies drawn and lit by the flames, and the turn clock (`PACE` 3 turns a second) on `startTurnLoop`: Tab switches turns and running, Space holds; the hireling's keys are in [03-hireling.md](03-hireling.md).
