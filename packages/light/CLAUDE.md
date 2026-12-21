# @html-games/light

Light for the games, shared. For a tile game: **a deterministic light field** (sources, a quadratic falloff to a radius, shadows by symmetric shadowcasting, beams, and one bounce that glows round corners), **sight** (field of view and line of sight, symmetric), and **a WebGL2 layer** that draws a game's Canvas 2D scene lit by the same lights, with soft shadows from the rock's true outline, raked relief, colour, flicker, the coloured bounce, water that bends and gathers light, crystals that split it, dust, smoke, mist and gas that catch it, and what glows of itself. Made for Half a Share (its SPEC 9, 12.1, 13.7, 13.8), its first user. For an open scene with no grid and no field (outdoors, scrolling, seen from above): **the open layer**, a second WebGL2 layer that lights a picture of heights (with open air under a thing where it says so) by a sun or moon, lights placed anywhere (or spotlights thrown one way), and lights along a line, which may also lay their own colour over what they light; soft light a game pixel at a time (or stepped with hard pixel shadows, or finer than the art), and gives back the scene lit or the light alone and what the lights add, for a game to lay over its own colours; made for Behemoth Protocol (its SPEC 11.5). General by the root rule "make common libraries where needed, for future games". What the games had before is in [docs/REVIEW.md](docs/REVIEW.md).

This is a workspace in the html-games monorepo. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/light/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off and what is open.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch.

## Three entries
| Import | Holds | Where it may run |
|---|---|---|
| `@html-games/light` (`src/`) | The grid, `fieldOfView`, `visibleFrom`, `canSee`, `lightField`, `lightAt`, `bounceOf`, `inBeam`, `falloff` | Anywhere, a game's `sim/` included: pure, whole numbers, under core's determinism rules (`tests/light.test.ts` scans it) |
| `@html-games/light/webgl` (`src/webgl/`) | For a tile game: `createLightLayer`, `checkAgreement`, and what a game builds for it: `rockField` (the rock's outline), `makeRelief` (the ground's shape), `flickerOf`; and `lightSprite`, a small picture of something standing in the world lit by the same lights on the CPU. For an open scene: `createOpenLayer` (its frame `OpenFrame`: heights, a `Sun`, `OpenLight`s (a `Spot` for a spotlight), `OpenLine`s; looks `'stepped'`, `'soft'`, `'smooth'`), `shadowCasters`, `shadowLength`, `stepOf`, `encodeLight`/`decodeLight`, `addedOf`, `stackHeight` (one thing's heights stamped over another's), and `lightHeights`, its stepped and soft looks on the CPU. All but the two layers is tested in Node | A game's page (`lightSprite` and `lightHeights` run in Node too, but not in a sim) |
| `@html-games/light/desk` (`src/desk/`) | The picture desk: `openPictureDesk(parent, content)`, a page for judging a game's pictures (a colour and a height a pixel) under the open layer's light, one large or a whole family at the game's scale, by a sun swung by hand and a dragged lamp; `DeskContent` (what a game hands it: families of `DeskEntry`s, each a `DeskPicture` and its old picture, and the look's numbers); `sceneOf`, `layFamily`, `sunOf` (pure, tested in Node). Names no game; imports only the package's `src/` | A game's dev page |

## Rules
- **The root entry is held to core's determinism rules** (no `Math.random`, transcendental `Math`, `**`, `Date`, browser APIs, classes, `Set`, or `Map`), and imports nothing outside `src/`. Typed arrays inside, plain numbers out.
- **The drawing agrees with the field** (the light layer; the open layer has no field). The layer multiplies by the sim's lit mask (a tile at or over the game's `see` threshold) and keeps the sim's own brightness as a floor, so nothing the sim calls dark is drawn lit, nor lit drawn dark. `checkAgreement` looks at every tile centre on screen and `npm run shots` runs it; a change to the shaders or the view maths keeps it at zero mismatches.
- **The open layer's stepped and soft looks have a CPU twin** (`lightHeights`, open.ts): a change to the shader (open-shaders.ts) makes the same change there, and the shots check they agree within a byte (the light and the added light). With no light adding, no spotlight, and a picture that says nothing of open air, every look draws what it drew before the second pass: keep it so.
- **A finer shape never contradicts a tile.** `rockField` and the mask's smooth line both blend a tile's own say with its neighbours' so that a tile's centre always stays on its own side; a change to either keeps that (tested).
- **A glow is a light.** What the game draws in the emissive canvas shows even in the dark, so the game also puts each glow in the sim's field as a weak source.
- **Bodies shade light only in the drawing,** partly and never to black; the sim's light passes them.
- **The package never imports from a game**; a game's numbers (a torch's power and radius, `see`, `exposure`, colours, the bounce) stay in the game.
- Written to the games' TypeScript rules: `.ts` imports, erasable syntax only, no runtime dependencies.

## Commands
- `npm test -w @html-games/light`, `npm run typecheck -w @html-games/light` (both in the root's).
- `npm run demo -w @html-games/light`: the demo page (a gallery, a flowstone bend, a chamber with columns, a pool, glow-worms, a crystal; torch, lantern, hood, bullseye, candles; F changes the chamber's air: clear, fog, smoke, gas; K checks agreement), and `/open.html` beside it for the open layer (open country by morning, noon, evening, and moonlight, a blast, a beam, many lights, a vehicle's spotlights; the lights adding their colour; a head on legs, open under or solid; stepped, soft, or smooth; the light alone and the added light), and `/desk.html`, the picture desk on the open page's things in three families (FEATURES 7).
- `npm run shots -w @html-games/light`: screenshots of the demo into `renders/shots/` through `openBrowser` (SwiftShader WebGL2), each with the agreement check, then the open page's into `renders/shots/open/`, each checked against the least light, the CPU's `lightHeights`, and a game's way of laying the light and the added light over the colours, and moved frames checked pixel for pixel; then three of the desk's into `renders/shots/desk/` (one picture large, a family at its scale, the lamp dragged by the mouse); exits non-zero on a page error, no WebGL2, a mismatch, or a failed check.

## Task tracking
As in the games: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off; [docs/FEATURES.md](docs/FEATURES.md) what is built, with gotchas.
