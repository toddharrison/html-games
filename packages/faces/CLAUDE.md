# @html-games/faces

Faces put together from parts, shared: **a recipe** (plain data naming a part of each kind, the marks, and the colours) and **a game's parts** in, **a picture and its relief** out, in every state the game's parts can show; **the one dark line round the outside** worked out after the parts are on; **a seeded pick** of a person from the parts that fit their build; **a check that a made face is whole**; **contact sheets** to look people over by; and **the face desk**, a page to play with every option directly. Any size of face; pixel art written out a pixel a character, never scaled. Made for Half a Share (its SPEC 12.8), its first user; general by the root rule "make common libraries where needed, for future games". It knows nothing of any game: the parts, the colours, the recipes, which part fits which build, and every number are the game's.

This is a workspace in the html-games monorepo. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/faces/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off and what is open.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch ([docs/SHEETS.md](docs/SHEETS.md) for the sheets).

## Four entries
| Import | Holds | Where it may run |
|---|---|---|
| `@html-games/faces` (every `.ts` file directly in `src/`) | What a game writes down (`FaceSet`, `Part`, `Piece` and its layer, `Ink`, `Recipe`, `Shape`), the putting together (`headOf`, `faceOf`, `pixelsOf`), the fit rule and the pick (`fits`, `refused`, `pickPerson`; `Measure`) | Anywhere, a game's `sim/` and `content/` included: pure, whole numbers, under core's determinism rules (`tests/guard.test.ts` scans it) |
| `@html-games/faces/relief` (`src/relief/`) | `reliefOf`: a face's height, gloss, glint, and metal for `lightSprite` (`@html-games/light/webgl`) | A game's drawing, and Node; never a sim (floats, a square root) |
| `@html-games/faces/sheets` (`src/sheets/`) | `layOut`, `pngOf`, `listing`: pictures laid out and written as PNG files | Node only (`tsconfig.node.json`) |
| `@html-games/faces/desk` (`src/desk/`) | The face desk: `FaceDeskContent` (what a game hands it), `FaceDesk` (the page's model, no DOM), `openDesk` (the page); the address, recipe, and ramp texts | A game's page, and the model in Node; never a sim |

## Rules
- **The root entry is held to core's determinism rules** (no `Math.random`, transcendental `Math`, `**`, `Date`, browser APIs, classes, `Set`, or `Map`), and imports only its neighbours in `src/` and the root entry of `@html-games/core`. A recipe is plain JSON; the pick rolls only the stream its caller hands it.
- **Nothing is drawn here and nothing is scaled.** A part is its own rows, pixel for pixel, wherever it goes; a part that doesn't fit isn't used. The package never mirrors, stretches, smooths, or fills in.
- **No part brings a line.** The dark line is worked out once from the whole head: every empty pixel that touches a solid one by a side. A part may keep a pixel clear of it (`~`); it may not draw one.
- **Layers are a game's data.** A piece's `layer` is any whole number, 0 when it says none, lower further back; pieces are laid from the furthest back to the nearest, within a layer in the order of the kinds. The package names no layer, fixes no number of them, and knows no kind: which part lies behind a head or in front of it, what a face is whole without (`without`), and what is tinted from which colour (`Ink.tint`) are in the game's set. A part behind is painted whole; `!` cuts what was laid before it (in a piece that `pares`, only what its own layer laid); a piece laid `onto` lies only on what was laid before it. A piece that names a seam's values (`seams`) is laid only on a build with one of them; what a made ink does with a character shown onto it is the ink's (`takes`).
- **What a face shows never moves its outline.** A mouth, a lid, blood, or a binding is set onto the head's solid pixels only; what falls on the line or on nothing isn't drawn.
- **A recipe that can't be a whole face is drawn as it comes out, never thrown on:** `headOf` leaves out what isn't there and says what is wrong in `faults`. A game's tests ask that the faults of every person it picks are none.
- **The fit rule is the game's data, held here:** a build fits itself; any other part fits the builds it lists, or a build with one of the values it lists on every seam it names; a part never shares a face with what its `notWith` names, or what names it; a measure stays inside its build's range and inside what a part on the face says it may be (`within`). `refused` says what the rule refuses, in words; `pickPerson` takes only what it allows, each measure inside its `pick`. Don't widen it in the package to make more people: a game lists a build or a seam's value for a part when the part is whole there. A refusal isn't a fault: a refused face is still drawn.
- **The relief's arithmetic is held by a game's record** (Half a Share's `tests/three-faces.test.ts`: every height of its three faces within 1e-5 of the pictures as they were drawn whole). A change to the order or the shape of the sums in `src/relief/` must keep it.
- **The face desk is general.** Everything on it comes from a game's `FaceDeskContent`: its set (parts, colours, measures, the fit rule), people, pick, states, lights, and how it paints, lights, and shapes a face. Nothing in `src/desk/` names a game, a part, a kind, a colour, a state, a light, or a size, and it imports nothing from `@html-games/light` (a game lights its own faces). It changes a game's ramps in place, in the page only, and gives a fresh recipe object at every change; it never writes a game's files (a ramp or a recipe goes back by hand, as text). See docs/FEATURES.md §6.
- **The package never imports from a game**, in its tests either: the maker's and the desk's use a small made-up set of parts of their own (9 × 10 pixels, `tests/made-up.ts`), the sheets' small made-up pictures.
- Written to the games' TypeScript rules: `.ts` imports, erasable syntax only, no runtime dependencies.

## Commands
- `npm test -w @html-games/faces`, `npm run typecheck -w @html-games/faces` (both in the root's). There is nothing to build.
- The sheets of a game's faces are the game's command (Half a Share: `npm run faces -w half-a-share`), and so is its desk's page (Half a Share: `face-desk.html` on its dev server; pictures by `npm run desk -w half-a-share`).

## Task tracking
As in the games: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off; [docs/FEATURES.md](docs/FEATURES.md) what is built, with gotchas.
