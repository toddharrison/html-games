# 13. Technical

Results May Vary's arrangement, on the repo's shared packages (the user's call, Q20).

## 13.1 Stack
TypeScript 7, Vite 8 (`base: './'`), Vitest 5, Canvas 2D for the scene and **WebGL for the light** (SPEC 13.7), no game framework. `@html-games/light` for the light (SPEC 13.8), `@html-games/core` for seeded named streams, integer maths, the state hash, the save envelope, the frame loop, keys, pointer, the store, and the guard checks; `@html-games/sound` for sound. Imports carry `.ts`; erasable TypeScript only.

## 13.2 Layers
`src/sim/` (the rules) and `src/content/` (data and text) run in Node with no browser API, importing only the root entries of `@html-games/core`, `@html-games/light`, and `@html-games/faces` (SPEC 12.8: who a person is to look at is content, and from M1 state). `render/` draws, `ui/` issues commands, `platform/` is the page, `tools/` the bot, scenes, and scripts. A guard test enforces it.

## 13.3 Determinism
The world seed makes the world; each system rolls only its own named stream. Integer units, entities in ID order, plain-JSON state, no `Math.random`, `Date`, or transcendental `Math` in the sim. The same seed and commands give the same hash.

## 13.4 Turns, commands, the bot
- The UI issues commands; only the sim changes state; a refused command changes nothing. A turn is one sim step (SPEC 5.1); running mode is the frame loop issuing *wait* when no command is pending, so turns and running are the same sim.
- **The bot** plays the hireling (careful, greedy, loyal, cowardly) with real parties on many seeds, and reports expedition length in turns and minutes, deaths and their causes, how often parties come back, and what reaches the house copy. It is what measures the 30-minute target.
- **The bot in M0** *(provisional)*: six scripted hirelings, each a way a player might be the help, told apart by what they do and never by what they are told. Four are measures of obedience (SPEC 7.9): **obliging**, which is this section's *loyal* (every order done at once, the party's wounds bound, up only with them), slack, stubborn, and the deserter. Two more are tempers:
  - **Careful** does what the obliging one does and looks after itself and the light besides: it has the next flame going before the one in hand gutters, binds any wound of its own as soon as nothing is within reach of it, keeps a fighter between itself and whatever the party is fighting while still lighting them, and takes a flame out of a flame-eater's reach when it can do so without leaving the party dark.
  - **Cowardly** does as it is told while it is quiet. When something is seen it backs off toward the mouth with the light, as far as keeps the thing out of sight, and comes back when the party calls the fight clear. Hurt, or seeing one of the three go down, or its last flame put out, it makes for the mouth and goes up without them: the ending a hireling gets by running, come to by play.
  - *Greedy* waits for loot to be greedy about (M1).
- Its report, a column a hireling: how each expedition ended and how often the party came back (all three, some, none); its length in turns, in the Deep's time (SPEC 5.1), and in minutes of play at running's 1× and 2× (the least a player could take; one who plays by turns takes longer); deaths and their causes; flame used (what burning, the draw, and flame-eaters each took, and what was left in the pack). Nothing is tuned by it (SPEC "Numbers").

## 13.5 Saves
The world (town, Deep, people, house copy, marks, bodies) and the expedition in progress, under `half-a-share/` keys in the shared store, in the core's save envelope, schema-numbered. An expedition resumes on reload; a dead hireling is never resumable.

## 13.6 Checks
A tour script for screenshots (through `openBrowser`, never a spawned browser; it fails, naming the picture, on a page error, on a picture whose scene never came about, and on drawn light that disagrees with the sim's), the originality test, the determinism and layer guards, goldens, and tests over a second given timeouts sized for CI.

## 13.7 Light
- **The sim's light** is worked out each turn, per tile, in integers, from every source: strength, falloff, shadowcasting from walls, and one bounce off pale and wet rock for the glow round corners. It is deterministic and is what every rule reads (sight, fighting, creatures, the draw, the damps).
- **The drawn light** comes from the same sources at a finer resolution, with soft shadows, colour, flicker, and reflections, and agrees with the sim (SPEC 12.1).
- **WebGL for the light from the start** (the user's call, Q28): the scene (tiles, formations, bodies) is drawn in Canvas 2D, then lit by a WebGL layer that takes the scene as a texture and the light's sources and occluders: soft shadows, colour, flicker, bounce round corners, reflections on water. Where WebGL is missing the page says so; there is no 2D fallback *(provisional)*.
- **Agreement is tested:** at each tile's centre the drawn light is lit exactly where the sim says the tile is lit and in sight (`checkAgreement` in the light package; its `shots` and the game's check every tile on screen).
- **Bodies shade light only in the drawing**, partly and never to black; the sim's light passes them, and its shadows are the rock's.

## 13.8 Shared packages
The user's call (2026-12-17): **make common libraries where needed, for future games.** What is machinery and not this game's content goes into a package under `packages/` from the start, with Half a Share as its first user, built general (the way the sound desk is the sound package's, with a game's content as its first). The game keeps its content, its numbers, and its rules.

| Package | Holds | Status |
|---|---|---|
| **`@html-games/light`** (new, at M0) | Root entry, pure and safe in a sim: the tile light field (sources, integer falloff, shadowcasting over an opacity grid, one bounce off reflective tiles), sight and field of view, and the light falling on a point (what the draw reads). `/webgl`: the light layer (a scene canvas in, lit out), its shaders, and the agreement check. A page to work on light, like the sound desk, if and when a second game wants one | Planned: M0 |
| `@html-games/core/platform` (addition) | The turn clock: turns, or running at a set pace issuing *wait*, switched at any moment (SPEC 5.2) | Planned: M0, checked against core's frame loop |
| **`@html-games/faces`** (new, after M0; the name provisional) | A face put together from a recipe of parts: the picture and its relief, the outline, the seeded pick, the contact sheets (SPEC 12.8). The parts and recipes are the game's | Planned: the first stage, before M1 |
| Candidates, decided when their milestone comes | Tile-grid paths (M0, after reading Snowline's and Deadhead's own); people's minds and opinions (M1, after Deadhead's crew); rumour that bends as it travels (M4, after Deadhead's); in-world paper and handwriting (M3, after Results May Vary's and Deadhead's forms) | Each a look at what the other games have first, like core's [REVIEW.md](../../../../packages/core/docs/REVIEW.md) |

- A package never imports from a game; the game's numbers (a torch's strength, the draw's falloff) live in the game's `content/`.
- A new package gets its own `CLAUDE.md`, `docs/`, and tests, and a line in the root CLAUDE.md, as `core` and `sound` have.
