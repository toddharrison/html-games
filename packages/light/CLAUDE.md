# @html-games/light

Light for a tile game, shared: **a deterministic light field** (sources, a quadratic falloff to a radius, shadows by symmetric shadowcasting, beams, and one bounce that glows round corners), **sight** (field of view and line of sight, symmetric), and **a WebGL2 layer** that draws a game's Canvas 2D scene lit by the same lights, with soft shadows from the rock's true outline, raked relief, colour, flicker, the coloured bounce, water that bends and gathers light, crystals that split it, dust, smoke, mist and gas that catch it, and what glows of itself. Made for Half a Share (its SPEC 9, 12.1, 13.7, 13.8), its first user; general by the root rule "make common libraries where needed, for future games". What the games had before is in [docs/REVIEW.md](docs/REVIEW.md).

This is a workspace in the html-games monorepo. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/light/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off and what is open.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch.

## Two entries
| Import | Holds | Where it may run |
|---|---|---|
| `@html-games/light` (`src/`) | The grid, `fieldOfView`, `visibleFrom`, `canSee`, `lightField`, `lightAt`, `bounceOf`, `inBeam`, `falloff` | Anywhere, a game's `sim/` included: pure, whole numbers, under core's determinism rules (`tests/light.test.ts` scans it) |
| `@html-games/light/webgl` (`src/webgl/`) | `createLightLayer`, `checkAgreement`, and what a game builds for it: `rockField` (the rock's outline), `makeRelief` (the ground's shape), `flickerOf`; and `lightSprite`, a small picture of something standing in the world lit by the same lights on the CPU. All but the layer is tested in Node | A game's page (`lightSprite` runs in Node too, but not in a sim) |

## Rules
- **The root entry is held to core's determinism rules** (no `Math.random`, transcendental `Math`, `**`, `Date`, browser APIs, classes, `Set`, or `Map`), and imports nothing outside `src/`. Typed arrays inside, plain numbers out.
- **The drawing agrees with the field.** The layer multiplies by the sim's lit mask (a tile at or over the game's `see` threshold) and keeps the sim's own brightness as a floor, so nothing the sim calls dark is drawn lit, nor lit drawn dark. `checkAgreement` looks at every tile centre on screen and `npm run shots` runs it; a change to the shaders or the view maths keeps it at zero mismatches.
- **A finer shape never contradicts a tile.** `rockField` and the mask's smooth line both blend a tile's own say with its neighbours' so that a tile's centre always stays on its own side; a change to either keeps that (tested).
- **A glow is a light.** What the game draws in the emissive canvas shows even in the dark, so the game also puts each glow in the sim's field as a weak source.
- **Bodies shade light only in the drawing,** partly and never to black; the sim's light passes them.
- **The package never imports from a game**; a game's numbers (a torch's power and radius, `see`, `exposure`, colours, the bounce) stay in the game.
- Written to the games' TypeScript rules: `.ts` imports, erasable syntax only, no runtime dependencies.

## Commands
- `npm test -w @html-games/light`, `npm run typecheck -w @html-games/light` (both in the root's).
- `npm run demo -w @html-games/light`: the demo page (a gallery, a flowstone bend, a chamber with columns, a pool, glow-worms, a crystal; torch, lantern, hood, bullseye, candles; F changes the chamber's air: clear, fog, smoke, gas; K checks agreement).
- `npm run shots -w @html-games/light`: screenshots of the demo into `renders/shots/` through `openBrowser` (SwiftShader WebGL2), each with the agreement check; exits non-zero on a page error, no WebGL2, or a mismatch.

## Task tracking
As in the games: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off; [docs/FEATURES.md](docs/FEATURES.md) what is built, with gotchas.
