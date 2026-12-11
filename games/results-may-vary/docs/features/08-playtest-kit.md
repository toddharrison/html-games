# 8. The playtest kit

Dev server only: none of it ships (`main.ts` reaches `platform/dev.ts` only behind `import.meta.env.DEV`). No words from here are shown to the player.

## Jump-to scenes
`early look E9` · `uncommitted` · `playtest: pending` · SPEC 18.10, 18.5

`/?scene=<name>&seed=<seed>` (with `&view=`, `&still=1` as any run): the scene's real commands played from the seed, then the run started there with its record, view, paper, and pause (`platform/dev.ts` `startScene` → `startRun`). With no seed a scene plays on its own (its name). **No scene writes state**: a scene's setup and record replay to its state's hash (`tests/scenes.test.ts`).
- `tools/play.ts` `player(s)`: `issue` (recorded only if taken), `must`, `until` (gives up after two game days), and the hook as a player works it: `goUse(kind)` (a `goto` with `use`, as a click), `build(core, mods)` (the fever waited out, the device taken up), `mount()`, `trial(body, dose)` (releases and loads, sets the dial, recharges at the bench when short, waits for the firing).
- `tools/scenes.ts` `SCENES`, `playScene(name, seed?)`, `trialsUntilInked(p, kind)` (the caught animal at dose 1 until it has shown the sign, else the rats in turn at dose 2).
- **The scenes:** `start` (the lab, tick 0) · `bench` (at the workbench, its sheet open) · `ready` (a bare growth ray mounted, a rat in, dose 2, the console sheet open) · `result` (a rat grown, the line on the console sheet) · `wrong` (the caught animal grown through the chamber wall: growth amplified at dose 3 if the cabinet has an amplify, else plain; trials until it breaks out, at most 12) · `notebook` (growth inked; Device 1 burned out; Device 2 of growth and the plainest modifier in the cabinet (amplify, invert, kin, damp, else any) tried at dose 3 until the modifier shows a sign, at most 4 trials; kinds met and blank; Device 2 part legible; opens paused on Method) · `night` (22:00, day 1) · `ladder` (half way up the hatch's ladder).
- **The search:** a scene that needs something of the deal throws `Unfit` on a seed without it, and is played on the seed given, then `<seed>-2`, `<seed>-3`, ... (40 at most; the console says which). Only `notebook` searches: Device 1's flaw must be burnout (about 1 seed in 4) and show within 30 more trials. Over 60 seeds it took at most 21 tries.
- **The scripted play** (`tests/play.test.ts`, Acceptance 3): a bare growth ray inked on a rat and the boar by commands, and replayed to the same hash. On `scripted-play`: 3 trials (the boar at dose 1, rats 2 and 4 at dose 2), inked at tick 1049 (09:29 day 1), hash `0e105a96` both ways.
- Speed: every scene in under 10 ms in Node; the two test files about a third of a second.
- **Gotcha:** only one device can be in use: there is no command to set one down, the hand and the mount hold one each, and the bench won't build while a finished device lies on it. A second device is mounted only after the first burns out; hence the notebook's search.
- **Gotcha:** the growth core is always `hook.stock[0]` (`startHook` puts it first); a scene finds it through the laws, which tools may read and `render/` and `ui/` may not.
- **Gotcha:** a dose-1 growth can't take the 100 kg boar out of the chamber (at most 2 steps: 200 kg, 3 by 2); a dose-3 one can. Trials on the boar that mean to ink must stay at dose 1.

## The tour
`early look E9` · `uncommitted` · `playtest: n/a` · SPEC 18.10

`npm run tour -w results-may-vary` (`scripts/tour.mjs`): a Vite dev server on the game (no hot reload, no file watching), the browser through `openBrowser` (`@html-games/sound/tools`), 1366×768, shots to `renders/tour/NN-<name>.png`; exits non-zero on any page error. `TOUR_SEED` (1001 by default) is the reference number typed on the form and every scene's seed.
- **The shots:** `form`, `rejected` · `island-day` (the fitted view) · `room-<kind>[n]` for every room at 32 px a cell · `island-night` · `ladder` · `workbench-sheet` · `console-ready` · `result-sheet`, `result-chamber` (the sheet closed) · `wrong` · `notebook-method`, `notebook-tallies`, `notebook-inked`, `notebook-device`.
- It drives the page only through the papers' DOM hooks (`data-paper`, `data-field`, `data-act`, `data-page`) and `window.rmv` (`view`, `paper`, `still`), never `setState`. A shot waits 20 animation frames (the zoomed tiles are painted 4 a frame). A paper missing is listed as "not drawn yet" at the end, not an error.
- About 16 s. The form's flow checks that *Proceed regardless* starts the run on the reference number typed; a scene that searched says which seed it played on.
- **Gotcha:** the browser has no mouse: anything clicked on the canvas would be a dispatched `PointerEvent` (see `renders/scientist/drive.mjs`); the tour needs none.
