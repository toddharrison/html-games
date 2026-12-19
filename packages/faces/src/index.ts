// `@html-games/faces`: the root entry, pure and safe in a game's sim (held to `@html-games/core`'s determinism rules
// by tests/guard.test.ts; it imports only its neighbours here and the root entry of `@html-games/core`). Every `.ts`
// file directly in `src/` is part of it; any other entry is a folder under `src/` (`/relief`, which needs floats and
// a square root; `/sheets`, Node-only).

export { faceOf, type Head, headOf, LINE, NOTHING, pixelsOf, type Written } from './make.ts';
export type { FaceSet, Ink, Measure, Part, Piece, Recipe, RGB, Shape } from './parts.ts';
export { fits, refused } from './fit.ts';
export { pickPerson } from './pick.ts';
