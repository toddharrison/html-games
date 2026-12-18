// The screen's own words (SPEC 12.7, M0's screen): the clock's buttons, Escape's, the hook's caption under the
// bearer, and settings. Everything else the strips say is the old foot's words (`hands.*`, `party.foot.*`). A
// button's label starts with its key. Plain words: this is the hireling's own kit, not the Companion's. Keys start
// `screen.`.

export const SCREEN_TEXT: Record<string, string> = {
  // The clock: the switch names what it switches to; running's pace (SPEC 5.2), keys 1 and 2.
  'screen.key.running': 'Tab running',
  'screen.key.turns': 'Tab turns',
  'screen.key.pace.1': '1 ×1',
  'screen.key.pace.2': '2 ×2',
  // Escape, while an order of the hireling's own is under way (a walk, a follow, getting a light going).
  'screen.key.stop': 'Esc stop',

  // Under the right hand, what hangs on the hook, when anything does.
  'screen.hook': 'on the hook: {what}',

  // Settings: a button by the clock, no key; Escape shuts it.
  'screen.settings': 'Settings',
  'screen.settings.shut': 'Esc shut',
  'screen.settings.drops': 'Running drops to turns when',
  'screen.settings.drop.seen': 'something new is seen',
  'screen.settings.drop.order': 'one of them gives an order',
  'screen.settings.drop.hurt': 'you are hurt',
  'screen.settings.yes': 'yes',
  'screen.settings.no': 'no',
  'screen.settings.overhead': 'What hangs overhead, over someone beneath it',
  'screen.settings.overhead.thin': 'see-through',
  'screen.settings.overhead.solid': 'solid',
  'screen.settings.motion': 'Less motion',
  'screen.settings.motion.system': 'as this machine asks',
  'screen.settings.motion.less': 'on',
  'screen.settings.motion.full': 'off',
};
