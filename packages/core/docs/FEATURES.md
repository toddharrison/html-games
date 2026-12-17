# Features

What's built in `@html-games/core`, by entry. See [../CLAUDE.md](../CLAUDE.md) for the rules, [TODO.md](TODO.md) for what's next, and [REVIEW.md](REVIEW.md) for where each piece came from. Tag line: commit or `uncommitted` · tests.

## 1. The package
`2b25200` · n/a

A workspace at `packages/core`, named `@html-games/core`, private, version 0.0.0, with `test` and `typecheck` scripts (the root runs `typecheck` in every workspace without `--if-present`). A game lists it in `devDependencies` as `"*"` (npm links the folder) and Vite bundles what it imports. Three `exports`, each a TypeScript source: `.` → `src/index.ts`, `./platform` → `src/platform/index.ts`, `./guard` → `src/guard/index.ts`.
- **Gotcha:** `tsconfig.json` excludes `src/guard/` (no Node types there); `tsconfig.node.json` checks it with the tests.

## 2. Random streams (root entry, `src/rng.ts`)
`2b25200` · `tests/rng.test.ts`

- `RngState { s: [4 words], n }` (plain data, saved in a game's state). `hashString(str)` (cyrb128), `makeRng(seed, name)`, `makeStreams(seed, names)` → `Record<name, RngState>` (generic over the game's names, made in the order given).
- `nextU32`, `nextInt(r, n)` (throws on n ≤ 0), `nextRange(r, lo, hi)` (inclusive), `chance(r, num, den)` (integer), `pick`, `shuffle` (a copy), `cloneRng` (a copy for look-ahead), `hash2(seed, x, y, salt)` (the position hash: no stream, no order).
- **Gotcha:** the vectors in the test were taken from Deadhead's and Snowline's own code by hand and are literals. If one moves, the change is wrong, not the vector.

## 3. Integer maths and the state hash (root entry, `src/math.ts`, `src/hash.ts`)
`2b25200` · `tests/math.test.ts`, `tests/hash.test.ts`

- `isqrt(n)` (throws below 0), `clamp`, `dist` (rounded down), `scale(v, num, den)` (floor, so toward minus infinity for negatives), `lerp(lo, hi, t, den)` (t clamped).
- `canonicalJson` (keys sorted, undefined left out, typed arrays as plain arrays), `fnv1a` (eight hex digits), `hashValue`.

## 4. The frame loop (platform, `src/platform/loop.ts`)
`2b25200` · `tests/platform.test.ts`

- `frameSteps(carry, elapsedMs, perSecond, max?)` → `{ steps, carry }`: pure. Elapsed time is clamped to `MAX_FRAME_MS` (250); a frame that reaches `max` drops the backlog (carry at most 1).
- `stepCap(perSecond)`: the default cap, `max(5, ceil(perSecond / 15))` (four frames' worth at 60 frames a second; 22 at 320 ticks a second).
- `startLoop({ perSecond(), before?(), step(), draw(alpha, now) })` → stop function. `perSecond` is read each frame (0 while paused); `before` runs at the boundary before the frame's ticks, paused or not; `step` returning `true` ends the frame's ticks and zeroes the carry (a pause, a new speed); `draw` gets the carried fraction.
- **Gotcha:** paused, the fraction is held (Snowline's), not zeroed (Deadhead's), so the picture doesn't jump back to the last tick.
- **Gotcha:** a rate of 0 runs no tick whatever is carried, and a capped frame carries only the fraction of a tick: a whole tick carried into a paused frame once ran a tick under *Paused* (found in review, 2026-12-11).

## 5. Keys and pointer (platform, `src/platform/keys.ts`, `src/platform/pointer.ts`)
`2b25200` · `tests/platform.test.ts`

- `trackKeys(target, { down(code, e), up(code) })` → `{ held(code), release(), dispose() }`. Codes are `KeyboardEvent.code`. A press is reported once (auto-repeat and a second keydown ignored); a release on keyup, and for every held key on `blur` or `release()`. Keys typed into a field (`inField`: input, textarea, select, editable text) and keys with Ctrl or Meta are not reported down; a held key's release is reported whatever is held with it.
- `bindPointer(el, { click?, pan?, zoom?, move?, leave? })` → stop function. Positions in the element's CSS pixels. A left press that stays within `DRAG_SLOP` (5 px; `movedPast`) is a `click` on release; a press of any button past the slop pans by the moved amount each move, and is no click. The wheel calls `zoom(wheelFactor(...), x, y)` (lines ×16, pages ×400; Ctrl, a trackpad pinch, zooms faster). Right-click's menu is suppressed. `move` and `leave` only when no button is down.
- **Gotcha:** macOS sends no keyup for a key let go while Command is held, so `trackKeys` releases every held key when Command goes down or comes up. A key still held then stays released until pressed again.
- **Gotcha:** `click` comes from `pointerup`, not the `click` event, so there is no click to swallow after a drag.

## 6. The store (platform, `src/platform/store.ts`)
`2b25200` · `tests/platform.test.ts`

- `makeStore(prefix, backing?)` → `{ get(key, fallback), set(key, value): boolean, remove(key) }`. Keys are `<prefix>/<key>` (an empty key is the prefix alone); values JSON. `backing` is asked for the storage on each call (default: the page's `localStorage`); a test passes a stand-in.
- Never throws: missing, blocked, or full storage, or text that isn't JSON, gives the fallback or `false`.

## 7. The guard (Node, `src/guard/index.ts`)
`2b25200` · `tests/guard.test.ts`

Each check takes a file's text (and path) and returns messages, none when it passes; a game's test asserts `toEqual([])`.
- `sourceFiles(dir)`: every `.ts` under a folder, sorted (none if it doesn't exist).
- `codeOnly(text)`: comments and quoted strings blanked (template strings kept: their `${}` is code). `BANNED`: Deadhead's list. `determinismProblems(text)`.
- `importsOf(text)`: static, side-effect, dynamic, and `export ... from` specifiers, comments ignored.
- `importProblems(text, file, { dirs, packages })`: the pure folders' rule: relative imports carry `.ts` and land in `dirs`; a package import is one of `packages`, exactly (a subpath such as `@html-games/core/platform` is refused).
- `layerProblems(text, file, may)`: every relative import lands in one of `may`; stylesheets and packages are not its business.
- **Gotcha:** folders are compared with a trailing slash, so `sim` doesn't admit `simple`.

## 8. The save envelope (root entry, `src/save.ts`)
`uncommitted` · `tests/save.test.ts`

Deadhead's `sim/save.ts`, generic over the game's name and what it saves. Made for Results May Vary's save (its SPEC 18.7). The store under it is the game's.
- `SaveHeader { game, schema, version }`. `sealEnvelope(header, fields)` → JSON text: the header's three fields, then the game's fields, in one object (the fields may not be named `game`, `schema`, or `version`). Deadhead's saves are this shape already (`state`, `recorded` beside the header), so it could move here with its stored runs unchanged.
- `openEnvelope<T>(text, game, schema)` → `{ ok: true, version, fields: Partial<T> }` or a `Refusal`: `{ ok: false, why: 'notSave' }` (not JSON, not an object, no `game` string, or this game's with no whole-number `schema` or string `version`), `'otherGame'` with the `game` it names, `'older'` or `'newer'` with the `version` that wrote it. No migration: before 1.0 a game refuses another schema.
- The game checks its own fields (any may be missing in `fields`) and maps a refusal to its own text; what it leaves out of its state for the seed to rebuild is its own.
- **Gotcha:** `otherGame` is decided before the rest of the header is checked, so any JSON object with another `game` string is "another game's", not "not a save".

## 9. The turn clock (platform, `src/platform/turns.ts`)
`uncommitted` · `tests/turns.test.ts`

For a turn-based game that can also run: one sim of whole turns, played two ways and switched at any moment. Made for Half a Share (its SPEC 5.2), its first user.
- `makeTurnClock(pace, mode = 'turns')` → `TurnClock { mode, pace, speed, paused, autoDrop, carry }` (plain data). `pace` is turns a second at 1×; `speed` multiplies it.
- **Turns:** the world moves only while the game's `busy()` says the player has something to do. A command waiting runs a turn at once; an order that goes on (a walk) plays out at the pace; idle, the clock draws the last turn to its end at the pace, then holds a full turn ready. A command given while a turn is still being drawn follows on from it at the same speed. Only when more than one waits (`waiting()`) do turns pass faster, up to `HASTE.most`, the speed easing either way (`clock.haste`). **Running:** turns pass at the pace whether the player acts or not (the game makes an empty turn a wait).
- `turnsDue(clock, elapsedMs, busy)` → `{ turns, carry }`: pure, on `frameSteps`. `switchMode(clock)` keeps the carry. `runFrame(hooks, elapsedMs)` → turns run: `before`, then the turns; in turns mode it stops mid-frame when `busy()` goes false; a turn returning `'drop'` while running, with `autoDrop` on, switches to turns and zeroes the carry; one returning `'none'` (a command refused, no turn passed) leaves the picture on the last turn. `startTurnLoop({ clock, busy, waiting?, before?, turn, draw })` runs it on `requestAnimationFrame` and draws every frame (a flame flickers while the world waits) → stop function.
- **Gotcha:** `draw`'s alpha is the carry, which runs on to 1 and stays there when idle in turns: the picture rests on the latest turn, not between two.
- **Gotcha:** read a held key in `turn`, not `before`: queued a frame after a step, it outlives the key and a tap walks twice.
- **Gotcha:** don't hurry the turn being drawn for a single command: at five times the pace, two taps lurched (the user, 2026-12-17).

## 10. The shortest path (root entry, `src/path.ts`)
`uncommitted` · `tests/path.test.ts`

Deadhead's and Results May Vary's path code is the same method (Dijkstra, integer costs, ties to the lower index): this is that method without either game's floor rules. Made for Half a Share's walking (its M0 item 7); Deadhead and Results May Vary keep their own until moved (REVIEW "By game").
- `dijkstra(size, start, goal, neighbours)` → the nodes from `start` (not counted) to the goal, `[]` if already there, `null` if there is no way. Nodes are integer ids `0..size-1`; `neighbours(node, step)` calls `step(next, cost)` for each, costs whole and above 0. `goal` is a node or a test (the nearest node it accepts).
- **Gotcha:** ties go to the lower id twice over: in the heap, and a node keeps the lower-numbered of two equally cheap ways in. The same question always gets the same path.
