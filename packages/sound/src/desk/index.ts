// The sound desk: a page for working on a game's music with it playing (docs/FEATURES.md §25). A game
// brings its content (`DeskContent`) and opens the page (`openDesk`); the session the desk saves is what
// the game reads to play a battle with the changes in (`storedSession`, `Settings.apply`, `revise`).
// Imported as `@html-games/sound/desk`.

export type { DeskContent, DeskControl, DeskPiece, DeskScript, DeskSection, DeskTable, Family, Range } from './content.ts';
export { Desk, HISTORY, SOUND_FILE, type Change, type Imported } from './desk.ts';
export { browserRecordings, memoryRecordings, recordingName, sha256, type RecordingStore } from './recordings.ts';
export {
  emptySession,
  filesOf,
  isEmpty,
  NEW_PART_GAIN,
  NEW_RECORDING_GAIN,
  placeOf,
  readSession,
  report,
  revise,
  sessionKey,
  settle,
  sizeText,
  storedSession,
  takeRead,
  type DeskSession,
  type FileFacts,
  type PartEdit,
  type PieceEdit,
  type RecordingEdit,
  type Taken,
} from './session.ts';
export { leaves, Settings, type Leaf, type Overrides, type SettingValue } from './settings.ts';
export { openDesk } from './ui.ts';
export { explain, outOf, partWords, preview, rangeFor, shown, words } from './view.ts';
