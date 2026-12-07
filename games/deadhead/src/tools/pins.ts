// The seeds the scenes, the tour, and the tests are pinned to (SPEC 17.6): each for a situation its sector
// offers, said by its rule in tools/pinRules.ts. A change to the history changes every seed's sector and may
// take a situation away: `npm run repin` checks each rule and finds a new seed where one no longer holds,
// writing this file. Name a seed here, never in a scene, the tour, or a test that needs what it offers.

export const PINS = {
  /** Every scene plays here, the card tables lawful at the start port: the scenes' and the tour's default. */
  scene: 'tour-361',
  /** Every scene plays here too, and gaming is against the law at the start port: the back room's game. */
  banned: 'tour-372',
  /** A band's waters within a lane of the start: the pirates at the lock. */
  pirates: 'pirate-77',
  /** A band has worked a lane until masters shun it. */
  raids: 'pirate-77',
  /** A region of the sky a cheap trip from the start. */
  sky: 'sky-20',
  /** A fixer or fence at the start port with the lift to offer. */
  lift: 'live-1',
  /** A fixer, a broker, and a lender among the people at the start port. */
  living: 'tour-12',
  /** No Bullock in a lender's hands. */
  noBullock: 'pirate-36',
  /** A Whippet and a Bullock both in lenders' hands. */
  bothClasses: 'tour-64',
};

export type Pin = keyof typeof PINS;
