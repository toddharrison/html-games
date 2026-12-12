# 8. The playtest kit

Dev server only: none of it ships (`main.ts` reaches `platform/dev.ts` only behind `import.meta.env.DEV`). No words from here are shown to the player. The dev panel: [14-dev.md](14-dev.md).

## Jump-to scenes
`early look E9`, M0 · uncommitted · `playtest: pending` · SPEC 18.10, 18.5

`/?scene=<name>&seed=<seed>` (with `&view=`, `&still=1` as any run): the scene's real commands played from the seed, then the run started there with its record, view, paper, and pause (`platform/dev.ts` `startScene` → `startRun`). With no seed a scene plays on its pin's seed, else on its name. **No scene writes state**: a scene's setup and record replay to its state's hash (`tests/scenes.test.ts`).
- `tools/play.ts` `player(s)`: `issue` (recorded only if taken), `must`, `until` (gives up after two game days), and the hook as a player works it: `goUse(kind)` (a `goto` with `use`, as a click), `walk(x, y)`, `hand(cmd)` (a command of the hands, waited out), `build(core, mods)` (the fever waited out, the device taken up), `mount()`, `trial(body, dose)` (releases and loads, sets the dial, recharges at the bench when short, waits for the firing).
- `tools/scenes.ts` `SCENES` (each `name`, `pin?`, `play`, `view`, `paper?`, `paused?`), `playScene(name, seed?)`, `trialsUntilInked(p, kind)` (the caught animal at dose 1 until it has shown the sign, else the rats in turn at dose 2).
- **The early look's scenes:** `start` (the lab, tick 0) · `bench` (at the workbench, its sheet open) · `ready` (a bare growth ray mounted, a rat in, dose 2, the console sheet open) · `result` (a rat grown, the line on the console sheet) · `wrong` (the caught animal grown through the chamber wall: growth amplified at dose 3 if the cabinet has an amplify, else plain; trials until it breaks out, at most 12) · `notebook` (growth inked; Device 1 burned out; Device 2 of growth and the plainest modifier in the cabinet (amplify, invert, kin, damp, else any) tried at dose 3 until the modifier shows a sign, at most 4 trials; kinds met and blank; Device 2 part legible; opens paused on Method) · `night` (22:00, day 1) · `ladder` (half way up the hatch's ladder).
- **Pinned, not searched** (SPEC 18.10): a scene that needs something of a seed names a pin (`tools/pins.ts`) whose rule is that the scene plays there (`tools/pinRules.ts` `plays`); `npm run repin` finds another when a change takes it away. On a seed without what it needs the scene throws `Unfit`, and `playScene` throws, naming the seed, why, and the pin. Nothing searches. The pinned: `notebook` (`notebookScene`: Device 1 burns out), `cells` (`cellsScene`), `fight`, `down`, `ending` (`boarReturns`), `rat` (`ratScene`), `stoop` (`stoopScene`). The rest play on any seed.
- **The scripted play** (`tests/play.test.ts`, Acceptance 3): a bare growth ray inked on a rat and the boar by commands, and replayed to the same hash. On `scripted-play`: 3 trials (the boar at dose 1, two rats at dose 2), inked at tick 1049 (09:29 day 1), hash `8c275d3a` both ways (it was `0e105a96` before M0's deal).
- Speed: every scene in under 25 ms in Node; the scenes and pins tests about a third of a second together.
- **Gotcha:** the growth core is always `hook.stock[0]` (`startHook` puts it first); a scene finds it through the laws, which tools may read and `render/` and `ui/` may not.
- **Gotcha:** a dose-1 growth can't take the 100 kg boar out of the chamber (at most 2 steps: 200 kg, 3 by 2); a dose-3 one can. Trials on the boar that mean to ink must stay at dose 1.
- **Gotcha:** the notebook still needs Device 1 to burn out, though a device can now be set down (`putdown`, `drop`): its trials and Device 2's legible line were built on that road, and the pin keeps it.

## The scenes of M0
`M0` · `uncommitted` · `playtest: pending` · SPEC 18.10, 7.1, 7.4, 7.7, 10.4, 11.8, 16.1, 4.6, 19.5

Each reached by commands as a player's clicks and keys would; the roads *(provisional)*:
- `hand`: a bare growth ray built and taken up, the dial turned to 2, at the workbench facing the rat rack (F would fire at a rat). The hand's tag at the foot of the screen.
- `cells` (pin `cellsScene`): a set ray built, dial 2, fired from the hand at the first open cell in front at head height, two cells on or more; fired again if a use doesn't land. The cell is held air (glassy, `render/held.ts`), 20 minutes a step it landed with. **Opens paused**, the change still flashing. Set rather than growth: in the lab's fixtures no wall has two open cells in line for growth to fill from where the scientist stands, and held air is a cell no island makes.
- `tags`: a growth ray mounted; trials at dose 1 on the rats in turn until one changes (450 g), released to the rack. The cage tag is pinned by `window.rmv.tag(body)` (the tour) or a hover or click on the rack: **the page can't open a tag from the scene's address** (`startRun` has no tag option).
- `fight` (pin `boarReturns`): the `wrong` scene's breakout, then nothing sent: the boar bolts its hour, comes back for the applicant at the console, and its first blow lands. **Opens paused** on that blow (the applicant hurt or badly hurt).
- `down` (the same pin): the same road until the applicant is down (90–99). **Opens paused**: the boar's next blow, ten ticks on, usually kills.
- `ending` (the same pin): the same road until the applicant is killed. The page holds on them 3 s, then drops the file copy (TERMINATED). Fled has no scene (*Withdraw the application* reaches it from any run).
- `rat` (pin `ratScene`): a bare swap ray, dial 2, set down at the power room's closed end (a cell from the wall); a rat carried there from the rack and set down, where it runs from the applicant into the corner (it runs away from where they face); the ray taken up and fired at the applicant (`self`), whose nearest mind within 3 cells is the rat's. The player drives the rat, loose; the applicant's body, with the rat's mind, runs from it. The swap lasts 2 hours a step it landed with.
- `stoop` (pin `stoopScene`): a growth ray fired at the applicant until they are a cell too tall (105 kg or more, 1×3), a step off the workbench and back, a recharge started: kneeling at the bench, working stooped. Pinned because on some islands the rock over the bench is open and the grown applicant stands upright.
- **Gotcha:** `boarReturns` must down the applicant before killing them; on most seeds the boar's blows (57 × 50–150%) go from badly hurt straight to dead, so the fight and the ending play almost anywhere but the down scene doesn't.
- **Gotcha:** the scenes that open paused show the strip's *Paused*; Space plays on.

## Golden replays
`M0` · `uncommitted` · `playtest: n/a` · SPEC 18.8

- **A day by held keys** (`tools/goldens.ts` `heldKeysDay`, `HELD_KEYS_SETUP`): from 06:00 on day 1 to 06:00 on day 2 on seed `held-keys` (it needs nothing of a deal): D (or A) held to the workbench and let go, `use`, a growth ray built and taken up, held keys to the hatch's ladder, W held half way up it and S back down, R, F at what is in front (a cell), at 22:00 a click on the bed, asleep to 06:00. 14 commands; `tests/golden.test.ts` replays it to `b520b467`. A hash that moves means the sim plays differently: check the change is meant, then write the new one in the test.
- **Saved midway** (`SAVE_GOLDENS`, [12-save.md](12-save.md) The golden): `wrong`, `notebook`, and now `cells` (saved with the set ray in hand: the loaded run fires it and holds a cell), `down` (saved with the ray mounted: the loaded run breaks out, bolts, fights, harms the applicant to down), `rat` (saved with the swap ray lying in the power room: the loaded run carries the rat there and swaps into it).
- The file runs in about a quarter of a second.

## The hearing check
`M0` · `uncommitted` · `playtest: n/a` · SPEC 19.6

`tests/heard.test.ts`: the scenes' real states heard at the scientist's ear with their captions (`hearNoises`, `hearHeld`, `captionText`): `cells` ends on the tick the ray fired (a `fire` of the device's core's hum at the dial's dose, *"{hum}, swelling"*); `hand` (the device's hum at the ear, its pan 0); `wrong` (the breakout, *masonry giving way*); `fight` (the blow, at the applicant's body, *a heavy thud*); `ready` with a trial begun (the relays, gone when it is done). About a twentieth of a second.

## The tour
`early look E9`, M0 · uncommitted · `playtest: n/a` · SPEC 18.10

`npm run tour -w results-may-vary` (`scripts/tour.mjs`): a Vite dev server on the game (no hot reload, no file watching, a port of its own), the browser through `openBrowser` (`@html-games/sound/tools`), 1366×768, shots to `renders/tour/NN-<name>.png`; exits non-zero on any page error. `TOUR_SEED` (1001 by default) is the reference number typed on the form and the seed of every scene that needs nothing of one; a pinned scene plays on its pin (the tour reads `SCENES` for which).
- **The shots** (38 on seed 1001): `form`, `rejected` · `island-day` (the fitted view) · `room-<kind>[n]` for every room at 32 px a cell · `island-night` · `ladder` · `workbench-sheet` · `console-ready` · `result-sheet`, `result-chamber` (the sheet closed) · `wrong` · `notebook-method`, `notebook-tallies`, `notebook-inked`, `notebook-device` · `hand-tag` · `cell-changed` · `cage-tag` (`rmv.tag` on the rat weighed) · `fight` (the applicant hurt by the first blow) · `scientist-down` · `ending-hold`, `ending-sheet` (waits up to 10 s for the file copy) · `rat` · `stooped` · `dev-panel` (a keydown with `code` `Backquote`, then `[data-dev-panel]`).
- It drives the page only through the papers' and tags' DOM hooks (`data-paper`, `data-field`, `data-act`, `data-page`, `data-tag`, `data-dev-panel`), `window.rmv` (`view`, `paper`, `still`, `tag`), and the dev panel's key, never `setState`. A shot waits 20 animation frames (the zoomed tiles are painted 4 a frame). A paper, tag, or panel missing is listed as "not drawn yet" at the end, not an error.
- About 27 s. The form's flow checks that *Proceed regardless* starts the run on the reference number typed; it takes no shot of the run it starts (the opening's camera move would be mid-way).
- **Gotcha:** the browser has no mouse: anything clicked on the canvas would be a dispatched `PointerEvent` (see `renders/scientist/drive.mjs`); the tour needs none.
- **Gotcha:** the view's closest zoom is 32 px a cell (`render/camera.ts` `MAX_PPC`): a shot can't come closer to the scientist than that.
