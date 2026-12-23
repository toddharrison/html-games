# @html-games/core

What every game's core needs, shared instead of copied: **seeded named random streams** (with the position hash and shuffle), **integer maths**, **the state hash**, **the save envelope**, **the shortest path**, the **fixed-tick frame loop**, a **turn clock** (turns, or running, switched at will), **edge-triggered keys and pointer gestures**, a **namespaced store**, and **the determinism guard** a game's tests call with its own folders. Made from Deadhead's and Snowline's own versions (which was taken, and why, is in the review: [docs/REVIEW.md](docs/REVIEW.md)). Results May Vary is its first user; Half a Share is being built on it (the turn clock was made for it); Behemoth Protocol takes the store, `frameSteps`, and the guard's file helpers for a layers test of its own (not the random streams); Deadhead and Snowline don't use it yet.

This is a workspace in the html-games monorepo, beside the games. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/core/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off notes and what is open.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch: names, shapes, gotchas.
3. [docs/REVIEW.md](docs/REVIEW.md) before moving any game onto the package, or adding to it.

## Three entries
| Import | Holds | Where it may run |
|---|---|---|
| `@html-games/core` (`src/index.ts`) | Streams, integer maths, the state hash, the save envelope (`sealEnvelope`, `openEnvelope`), the shortest path (`dijkstra`) | Anywhere, a game's `sim/` included: pure, no browser or Node API, and it passes the determinism rules itself |
| `@html-games/core/platform` (`src/platform/`) | The frame loop, the turn clock, keys, pointer, the store | A game's page (`platform/`, `ui/`); never its sim |
| `@html-games/core/guard` (`src/guard/`) | The determinism scan, the import rule, the layer rule | Node: a game's tests |

## What goes here, and what stays in a game
- **Here:** a job at least two games do the same way, that a game needs, with nothing of any game in it; or, by the root rule "make common libraries where needed, for future games", a new game's machinery built general from the start (the turn clock). Only what a game uses, plus what costs nothing to carry with it: no speculative API.
- **In the game:** its list of stream names and which system rolls which; its speeds, bindings, and what a key or a click does; its camera; its save format; which of its folders are pure and which layer may import which. Its own maths helpers (Deadhead's `DIRECTIONS`) and its float randomness (Snowline's `chance(r, p)`).
- **Not here yet:** the save stores (IndexedDB, files): each game keeps its own (REVIEW.md says what each has). The envelope is here; Results May Vary is the first game on it.
- The package never imports from a game, not even in its tests: what it must match in a game is pinned as literals.

## Rules
- **The same seed and name give bit-for-bit the numbers Deadhead's and Snowline's own generators give**, and `hash2` Snowline's. `tests/rng.test.ts` pins them. Changing the generator breaks every save, replay, golden, and pinned seed of a game on it: don't, and never "fix" a pinned vector.
- **The root entry is held to the determinism rules it enforces:** no `Math.random`, `Date`, `performance`, browser globals, transcendental `Math` calls, `**`, classes, `Set`, or `Map` (`tests/guard.test.ts` scans it). Integer arithmetic.
- **Written to the games' TypeScript rules:** imports carry `.ts`, erasable syntax only (no enums, namespaces, or constructor parameter properties), no runtime dependencies. Sources are exported as TypeScript; a game's Vite bundles what it imports, and its `tsc` checks it.
- **`src/guard/` is Node-only**, so it is checked by `tsconfig.node.json`, not `tsconfig.json` (which has no Node types).
- **A change to a shape here is a change to every game on it.** Say so in the game's docs too.

## Commands
- `npm test -w @html-games/core`, `npm run typecheck -w @html-games/core`. The root `npm test` and `npm run typecheck` include them; there is nothing to build.

## Task tracking
As in the games: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off; [docs/FEATURES.md](docs/FEATURES.md) lists what's built, with gotchas. Work that changes a game is also recorded in that game's own TODO and FEATURES.
