// The save's lines: what the player is told of saving and loading (SPEC 4.7, 18.7). Keys start `save.`.

export const SAVE_TEXT: Record<string, string> = {
  // A save that could not be stored, or a slot that could not be read (platform/saves.ts).
  'save.failed': 'The run was not saved. The browser would not keep it.',
  'save.notCleared': 'The finished run could not be cleared away. The browser would not let it go.',
  'save.unreadable': 'The saved run could not be read. The browser would not open its store.',
  // A save refused (sim/save.ts `readSave`). Before 1.0 another edition's save is not carried over.
  'save.refused.notSave': 'This is not a saved run.',
  'save.refused.otherGame': 'This is a saved run of another game ({game}).',
  'save.refused.older': 'This run was saved by an older edition ({version}) and cannot be carried on in this one.',
  'save.refused.newer': 'This run was saved by a newer edition ({version}) than this one.',
};
