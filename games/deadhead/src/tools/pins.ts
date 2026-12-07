// The seeds the scenes, the tour, and the tests are pinned to (SPEC 17.6): each for a situation its sector
// offers, said by its rule in tools/pinRules.ts. A change to the history changes every seed's sector and may
// take a situation away: `npm run repin` checks each rule and finds a new seed where one no longer holds,
// writing this file. Name a seed here, never in a scene, the tour, or a test that needs what it offers.

export const PINS = {
  /** Every scene plays here, the card tables lawful at the start port: the scenes' and the tour's default. */
  scene: 'tour-463',
  /** Every scene plays here too, and gaming is against the law at the start port: the back room's game. */
  banned: 'tour-101',
  /** A band's waters within a lane of the start: the pirates at the lock. */
  pirates: 'pirate-57',
  /** A band has worked a lane until masters shun it. */
  raids: 'pirate-57',
  /** A hull of the fleet in trouble calls within her hearing in the first trips. */
  distress: 'tour-1',
  /** A band's false call comes off the printer in its waters, a lane from the start. */
  lure: 'pirate-62',
  /** A region of the sky a cheap trip from the start. */
  sky: 'sky-20',
  /** The first flight with nothing else in it: no call, no cloud, no slip of the wrench (tests/flight.test.ts). */
  firstFlight: 'flight-20',
  /** A post office at the start with a pile of 20 sacks, of which the clerk hands a stranger 6, and another system's post in reach. */
  post: 'tour-19',
  /** The way station's scene, and she comes in from it without running dry. */
  wayCall: 'tour-23',
  /** In ninety days of the fleet a Tun loads, a Hackney sails with fares, and a Sumpter works. */
  fleetByClass: 'tour-64',
  /** A fixer or fence at the start port with the lift to offer. */
  lift: 'live-12',
  /** A fixer, a broker, and a lender among the people at the start port. */
  living: 'tour-4',
  /** No Bullock in a lender's hands. */
  noBullock: 'pirate-5',
  /** One of every class a lender may offer (SPEC 8.9, 8.9.1) in lenders' hands. */
  everyClass: 'tour-9',
  /** A cutter, a Mastiff, and a Palfrey in lenders' hands, each struck off by a government as surplus (SPEC 8.9.1). */
  surplus: 'tour-40',
  /** Two bands or more, and a government's port in a band's waters (a cutter on that beat). */
  bands: 'pirate-57',
  /** Two post offices in reach of each other under different governments. */
  border: 'tour-2',
  /** A government's authority at the start port: an inspection at the berth. */
  customs: 'stand-1',
  /** On Open Sky's form, a hull of another class lying at the start port whose bill she can sign, and hulls on lots in reach: the board, a survey, the bill, the trade signed. */
  trade: 'tour-2',
  /** On the preset form, a hull lying at the start port whose bill stands in red on two lines or more. */
  tradeRed: 'tour-1',
  /** On Open Sky's form, the first job handed over, a buyer for her where the board is read, there or in reach: selling up. */
  sellUp: 'tour-2',
  /** The smuggler bot is offered a load too big for her compartments at the start, and takes none in 60 days. */
  smugglerLeaves: 'bot-4',
  /** On Open Sky in a Mastiff, the keeper trading down clears her mortgage by a trade and refits, in 8 days. */
  yardBot: 'bot-4',
  /** The smuggler bot runs a load that fits, unseen, in 60 days. */
  smugglerRuns: 'bot-13',
};

export type Pin = keyof typeof PINS;
