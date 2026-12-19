// The face desk: a page for working on a game's faces, every option played with directly (docs/FEATURES.md §6). A
// game brings its content (`FaceDeskContent`) and opens the page (`openDesk`); the model (`FaceDesk`) has no DOM in
// it. Imported as `@html-games/faces/desk`.

export type { DeskLight, FaceDeskContent, Look, Named } from './content.ts';
export { type Choice, type Controls, DOZEN, type Edits, FaceDesk, fromAddress, nextSeeds, PAINT, rampText, readRamp, readRecipe, recipeText, RELIEF, reliefPicture, toAddress } from './desk.ts';
export { openDesk } from './ui.ts';
