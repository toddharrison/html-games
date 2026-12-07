// The seeds the scenes, the tour, and the tests are pinned to (SPEC 17.6): each for a situation its sector
// offers, said by its rule in tools/pinRules.ts. A change to the history changes every seed's sector and may
// take a situation away: `npm run repin` checks each rule and finds a new seed where one no longer holds,
// writing this file. Name a seed here, never in a scene, the tour, or a test that needs what it offers.

export const PINS = {
  /** Every scene plays here, the card tables lawful at the start port: the scenes' and the tour's default. */
  scene: 'tour-23',
  /** Every scene plays here too, and gaming is against the law at the start port: the back room's game. */
  banned: 'tour-51',
  /** A band's waters within a lane of the start: the pirates at the lock. */
  pirates: 'pirate-207',
  /** A band has worked a lane until masters shun it. */
  raids: 'pirate-181',
  /** A hull of the fleet in trouble calls within her hearing in the first trips. */
  distress: 'tour-1',
  /** A band's false call comes off the printer in its waters, a lane from the start. */
  lure: 'pirate-207',
  /** A region of the sky a cheap trip from the start. */
  sky: 'sky-20',
  /** A fixer or fence at the start port with the lift to offer. */
  lift: 'live-20',
  /** A fixer, a broker, and a lender among the people at the start port. */
  living: 'tour-1',
  /** No Bullock in a lender's hands. */
  noBullock: 'pirate-2',
  /** One of every class a lender may offer (SPEC 8.9, 8.9.1) in lenders' hands. */
  everyClass: 'tour-64',
  /** Two bands or more, and a government's port in a band's waters (a cutter on that beat). */
  bands: 'pirate-4',
  /** Two post offices in reach of each other under different governments. */
  border: 'tour-2',
  /** A government's authority at the start port: an inspection at the berth. */
  customs: 'stand-1',
  /** The smuggler bot is offered a load too big for her compartments at the start, and takes none in 60 days. */
  smugglerLeaves: 'bot-4',
  /** The smuggler bot runs a load that fits, unseen, in 60 days. */
  smugglerRuns: 'bot-13',
};

export type Pin = keyof typeof PINS;
