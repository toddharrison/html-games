// The seeds the bot, the scenes, and the tests are pinned to (SPEC 18.10): each for something its deal offers, said
// by its rule in tools/pinRules.ts. A change to the deal or to what a new game makes may take that away: `npm run
// repin` asks each rule and finds a new seed where one no longer holds, writing this file. Name a seed here, never
// in a scene, a script, or a test that needs what it offers.

export const PINS = {
  /** The cabinet's three cores are all ones the scale reads (growth, shrink, lighten, weigh): the plainest deal. */
  scaleCores: 'scale-13',
  /** A core the eye sees only at three steps (haste, slow, heat, freeze): low doses show nothing. */
  eyeCore: 'eye-4',
  /** A core that moves a temper (enrage, pacify): the boar enraged, or a rat. */
  temperCore: 'temper-1',
  /** A swap core: a trial may put the applicant in the subject's body. */
  swapCore: 'swap-3',
  /** A core that harms (wither, spark): rats spent. */
  harmCore: 'harm-1',
  /** A mend core: nothing to see on a subject that isn't hurt. */
  mendCore: 'mend-12',
  /** A core that stills or hides (set, drain, hide). */
  stillCore: 'still-4',
  /** Amplify in the cabinet: growth amplified takes the boar out of the chamber. */
  amplify: 'amplify-1',
  /** Damp in the cabinet: two steps weaker, read on the scale. */
  damp: 'damp-1',
  /** A modifier seen only by watching (delay, fix, fade). */
  watchedMod: 'watched-2',
  // The scenes' (tools/scenes.ts): each rule is that its scenes play there.
  /** The notebook scene: Device 1's flaw is burnout and shows, with a growth core and a modifier left for Device 2. */
  notebookScene: 'notebook-1',
  /** The cells scene: a set core in the cabinet, and a use from the hand that lands. */
  cellsScene: 'cells-5',
  /** The fight, down, and ending scenes: the loose animal comes back for the applicant, downs them, and kills them. */
  boarReturns: 'boar-2',
  /** The rat scene: a swap core, and a swap from the hand that puts the applicant in a rat. */
  ratScene: 'rat-4',
  /** The stoop scene: rock over the workbench a cell above the applicant's head, so grown a cell they stoop there. */
  stoopScene: 'stoop-3',
  /** The emitter scene: the growth core takes an energy that raises how long it holds or whether it lasts, and the first pulse leaves the applicant as they were. */
  emitterScene: 'emitter-1',
  /** The reopened scene: the growth core takes two energies the router can feed, and its device runs one source dry and drains another. */
  reopenedScene: 'reopened-1',
  /** The copper scene: a core piece of one cell that can take the copper lines, and two pieces of one modifier kind. */
  copperScene: 'copper-1',
};

export type Pin = keyof typeof PINS;
