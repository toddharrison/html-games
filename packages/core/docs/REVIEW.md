# Review: what the games' cores share

Written 2026-12-11, when the package was made for Results May Vary (its SPEC 18.12, Q63). For each candidate the user named: what is truly the same in Deadhead and Snowline, what differs and which was taken, and what stays a game's own. Then, for each game, what it could later take and what would have to be true first. **Deadhead, Snowline, and Behemoth Protocol were read, not changed.**

## By candidate

### Random streams (`rng.ts`)
- **The same:** both games' `sim/rng.ts` are one generator: cyrb128 of `` `${seed}/${name}` ``, sfc32, twelve warm-up draws, `RngState { s, n }`, `nextU32`, `nextRange`, `pick`. `nextInt` is the same arithmetic in both (`floor(u32 / 2^32 * n)`); Deadhead throws on a bound of 0 or less, Snowline goes through `nextFloat`.
- **Differs:** `chance`. Deadhead's is `chance(r, num, den)` (integer: `nextInt(den) < num`); Snowline's is `chance(r, p)` on a float. **Taken: Deadhead's**, since the sim works in integers; Snowline's `nextFloat` and `hash2f` (floats) were left out for the same reason. `shuffle`, `cloneRng`, and the position hash `hash2` are Snowline's only: taken as they are. `makeStreams` is generic: each game passes its own list of names.
- **Proved:** `tests/rng.test.ts` pins numbers taken from both games' own code (the same seed and name, the same numbers; Snowline's `shuffle` and `hash2`).
- **Stays the game's:** its list of stream names (Deadhead's 27, Snowline's 9, Results May Vary's 8) and which system rolls which; Snowline's float `chance`, `nextFloat`, `hash2f`.

### Integer maths (`math.ts`)
- **Deadhead's only** (Snowline's sim works in floats and allows `Math.sqrt`). Taken: `isqrt`, `clamp`, `dist`, `scale`, `lerp`.
- **Stays Deadhead's:** `DIRECTIONS` (its sixteen compass vectors) and `segmentsCross` (its map's lanes): no other game needs them.

### The state hash (`hash.ts`)
- **The same:** `fnv1a`, `hashValue`, and `canonicalJson` for plain JSON.
- **Differs:** Snowline's `canonicalJson` also reads a typed array as a plain array. **Taken: Snowline's.** For plain JSON (all Deadhead has) it gives Deadhead's text exactly, so a Deadhead hash would not move.

### The frame loop (`platform/loop.ts`)
- **The same job:** whole ticks from elapsed time, the fraction carried, a cap per frame with the backlog dropped, drawing between ticks by the fraction.
- **Differs:** Deadhead's is a pure `frameSteps` plus `startLoop` reading its clock (a fixed cap of 8, a dev boost with its own cap, the carry zeroed while paused, the frame's stepping ended on a pause or a change of pace). Snowline's is a `Loop` class (a speed multiplier, a cap of `max(5, ceil(speed × 3))`, the fraction held while paused so the picture doesn't jolt, stepping stopped when a tick pauses). **Taken: Deadhead's shape** (pure `frameSteps`, a hooks object, no class), with the rate the game's to give each frame (0 when paused), a cap from the rate (`stepCap`: four frames' worth at 60 a second, never under 5), `step()` returning true to end the frame early, and **Snowline's held fraction while paused**.
- **Stays the game's:** its ticks a second, its speeds, what pausing is.

### Key and pointer input (`platform/keys.ts`, `platform/pointer.ts`)
- **The same rules:** a press counts once (`e.repeat` ignored), keys in a form field and keys with Ctrl or Meta are left alone, focus lost lets go of what is held (Snowline releases; Deadhead clears its held `[`/`]`).
- **Differs:** almost everything else. Snowline's `Input` class holds a stack of directions, bindings from its settings, Shift to sneak, Alt to face, and a menu mode; Deadhead's `ui/input.ts` is clicks, menus, tooltips, and single keys, and its `ui/camera.ts` has the gestures (a 5-pixel slop, the wheel zooming at the pointer with lines and pages scaled and a Ctrl-wheel pinch, middle and right drags panning, a left drag panning only on empty space, two-finger pinch, double-click to fit). **Taken: the edge rules alone** (`trackKeys`), and from Deadhead's camera the slop, the wheel factor, and a `bindPointer` where any drag pans and a press that didn't drag is a click.
- **Stays the game's:** bindings, what a key does, held-direction stacks, menus, hover text, the camera's maths; touch pinch and double-click (nothing needs them yet).

### Storage and saves (`platform/store.ts`)
- **The same job:** a slug-prefixed localStorage key, JSON, never throwing (Snowline's `settings` in `ui/dom.ts`; Deadhead's `pageStore` in `platform/storage.ts`, with the store passed in so tests use a stand-in, and a failed save reported). **Taken:** `makeStore(prefix, backing?)`: Snowline's get/set, Deadhead's injectable backing, and `set` answering whether it stored (so a failed save is reported, never swallowed).
- **The save envelope** (`save.ts`, root entry; added 2026-12-11, when Results May Vary began saving): Deadhead's, generic: `sealEnvelope` and `openEnvelope` over the game's name and fields, refusing another game's or another schema's save, with the shape Deadhead writes today. **The save stores stay each game's.** What each game had: Deadhead's `sim/save.ts` is an envelope of game, schema, version, state, and the command record, refusing another schema before 1.0, stored in one localStorage slot (`deadhead/run`). Snowline's `platform/saves.ts` is an IndexedDB record without the deal and the map (both rebuilt from the seed), with export and import to a file. Results May Vary's (its `platform/saves.ts`) is Snowline's kind: IndexedDB, one slot, a file, with what the seed rebuilds left out.

### The determinism guard (`guard/`)
- **The same:** both games' `tests/determinism-guard.test.ts` blank comments and strings and scan `sim/` and `content/` for banned names, and check imports stay in those folders.
- **Differs:** Deadhead's bans more (`Math.sqrt` and `fround`, `globalThis`, `crypto`, `structuredClone`, `new Set` and `Map`, classes), requires the `.ts` extension, keeps `content/` to itself, and checks the other layers. **Taken: Deadhead's**, as functions a game's test calls with its own folders, plus one thing new: a pure folder may import named packages (exactly; not a subpath).
- **Stays the game's:** which folders are pure, which layer may import which, and the test file that runs them.

## By game

### Deadhead
- **Could take:** all of the root entry, unchanged in effect. Its `sim/rng.ts` would keep `STREAMS` and call `makeStreams(seed, STREAMS)`; its `sim/math.ts` would keep `DIRECTIONS` and `segmentsCross`; its `sim/hash.ts` would go. The loop, the store (`makeStore('deadhead')`, the same keys), and the guard functions.
- **First:** its own guard refuses any package import from `sim/` (it requires relative imports), so the guard moves to the package's with `packages: ['@html-games/core']` before anything else. Then a full `npm test` with its goldens and pins: the vectors say the numbers and hashes are the same, and the goldens are what would show otherwise. Its loop's pause would hold the fraction (a drawing change only) and its cap would come from the rate, not 8 (frame feel, not results); its dev boost passes its rate as `perSecond`. Its camera's gestures (left drag only on empty space, pinch, double-click) aren't in `bindPointer`: it would keep its own or the package would grow them.

### Snowline
- **Could take:** every random function it shares with the package (the same numbers: the vectors include its `shuffle` and `hash2`), the state hash (identical), the loop, `trackKeys` under its `Input` (bindings, the direction stack, sneaking, and facing stay its own), and `makeStore('snowline')` for `settings` (the same `snowline/<key>` keys, so nothing stored moves).
- **First:** its float randomness stays its own: 33 `chance(r, p)` calls and 56 `nextFloat`/`hash2f` calls. They can stay in its `sim/rng.ts`, built on the package's `nextU32` and `hash2`, and change nothing. Rewriting them to integer `chance(r, num, den)` is the same rule on paper but not proved the same on every draw in floating point: its goldens and replay files would have to be re-run, and any that move re-pinned. Its sim also fails the stricter guard today (`Math.sqrt` in 4 files, `new Set`/`Map` in 9 places, classes in `sim/state.ts`, `sim/route.ts`, `sim/worldgen/grid.ts`): it would keep its own guard, or clear those first. Its loop's cap would change (frame feel only).

### Behemoth Protocol
- **Taken, 2026-12-15:** the store (`makeStore('behemoth-protocol')` behind its `save/store.ts`: the run save, scores, discoveries, mute, and the mission builder's presets, at the keys and with the text they had), `frameSteps` in place of its `FixedStepper` (60 a second, its cap of 5 passed in), and the guard's `sourceFiles`, `importsOf`, and `codeOnly` for a layers test of its own (`layerProblems` takes folders only, and its layers allow single files: `config`, `viewTransform`). The two items below are as written before that.
- **Could take, cheaply:** `makeStore('behemoth-protocol')` for its localStorage keys (most are already `behemoth-protocol/<key>`; `behemoth-protocol.muted` and an old `behemoth` key are not), and `frameSteps` in place of its `FixedStepper` (60 a second, cap 5) if its update kept the 250 ms clamp in mind. The layer rule from the guard.
- **First, for the rest:** its random is mulberry32 in an `Rng` class, one word of state, floats out: the package's streams give other numbers, so every save, scripted battle, and seeded test would change, and its sim is floats and classes by design, so the determinism scan doesn't fit it. Phaser owns its input (`input/controls.ts`, with the gamepad) and its frame, so `trackKeys`, `bindPointer`, and `startLoop` don't apply. It would take a new-runs-only switch and a version bump to move its random, and nothing it needs is gained.
