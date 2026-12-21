// The picture desk: a page for judging a game's pictures under the open layer's light (docs/FEATURES.md 7). A game
// hands over its pictures by family and its look's numbers (`DeskContent`) and opens the page (`openPictureDesk`).
// Imported as `@html-games/light/desk`.

export { type DeskContent, type DeskEntry, type DeskFamily, type DeskLamp, type DeskPicture, type FamilyPage, layFamily, levelOf, type OldPicture, type Placed, sceneOf, sunOf } from './scene.ts';
export { type DeskState, openPictureDesk, type PictureDesk } from './ui.ts';
