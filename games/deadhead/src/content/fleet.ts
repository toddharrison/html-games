// The fleet's numbers (SPEC 6.9), all *(tuning)*: what a hull costs to run, how a master loads, when hulls are laid
// up and fitted out, and what is left of the old flow inside a system.

import type { TradeClass } from './ships/classes.ts';

type ByClass = Record<TradeClass, number>;

export const FLEET = {
  /** Running costs a day by class: wages, upkeep, the payment. A Mule is her yard's: she keeps no books. */
  cost: { whippet: 90, dray: 150, bullock: 260, sumpter: 200, hackney: 170, tun: 210, mule: 0 } as ByClass,
  /**
   * The classes fitted out as tramps where the trade pays (SPEC 6.9.3, 8.9.1). A Mule isn't the trade's: a port
   * with a yard and no tug keeps one as its tender (`tender`).
   */
  tramps: ['whippet', 'dray', 'bullock', 'sumpter', 'hackney', 'tun'] as readonly TradeClass[],
  tender: 'mule' as TradeClass,
  /**
   * A packet's fares (SPEC 6.9.1): the people going where the letters go. A week of the mail's rate between two
   * ports is that many travellers waiting (`fareDays`; one a sack), up to her cabins (her berths less `packetCrew`),
   * less those already on their way in another packet; each pays `fare` marks a day of the way, and she alone is
   * paid for the sacks (`MAIL.perSackDay`), so she goes where the mail is.
   */
  packets: ['hackney'] as readonly TradeClass[],
  packetCrew: 4,
  fareDays: 7,
  fare: 40,
  /** A shipper leaves a port this percent of its target of a good, and stops filling a buyer at `fill`. */
  leave: 50,
  /**
   * Freight (SPEC 6.9.2): marks a ton a day of the way at a Dray's cruise, as the board reckons it (6.7). The
   * trade's rate is half a consignment's; a port where the good is dear pays over it, by its price factor, up to `dearest`.
   */
  freight: 12,
  dearest: 250,
  fill: 120,
  /** Days at a berth between voyages. */
  turnaround: { whippet: 1, dray: 1, bullock: 2, sumpter: 2, hackney: 1, tun: 2, mule: 1 } as ByClass,
  /** Fees at each end of a voyage. */
  portFee: 60,
  /** A master with nothing worth loading weighs this many ports where cargo lies waiting. */
  looksAt: 12,
  /** Days with nothing that pays before she goes home in ballast. */
  ballastAfter: 3,
  /** One hull in this many is a runner: an embargo, a front, or a blockade doesn't stop her (SPEC 6.4's cut traffic). */
  runnerOneIn: 6,
  /** Months of a losing purse before she is laid up; months laid up before a tramp is sold out of the sector. */
  laidUpAfter: 3,
  soldAfter: 6,
  /** A tramp is fitted out where the best load out pays a Dray this many times her running costs. */
  fitOutTimes: 2,
  /** A port berths this many hulls for each of its sizes. */
  berthsPerSize: 2,
  /** The percent of 6.4's in-system flow left to lighters. Over lanes nothing moves but hulls. */
  local: 25,
  /** Way stations (SPEC 10.10): a bunker half way over each lane; fuel there at this percent of the base price; hours alongside. */
  wayStations: true,
  wayFuelPercent: 180,
  bunkerStop: 3,
  /** Before the run opens, hulls are fitted out every this many days, not monthly: the fleet finds its size in the warm-up. */
  openingFitOut: 5,
  /** The longest haul a shipper sends, days at a Dray's cruise. */
  longest: 30,
  /** Movements the harbours' boards keep, and the days a sailing stays chalked up. */
  boardKeeps: 400,
  chalkedFor: 14,
};

/**
 * Raiders and cutters (SPEC 6.9.7). A band works its haven's system and the lanes off it: each day, `perHull`%
 * for each laden hull there, up to `prey` of them (the form's many pirates: twice). She outruns them by her
 * class (`outruns`, percent, less by the cover she is in); a cutter comes up in time by the strictest
 * government with a port in that system (`cutterPerStrict`% a point; on a lane, either end's, halved), and
 * the band is `drivenOff` that much poorer. Else she is robbed of the dearest `takes` tons (landed at the
 * haven; the band richer by `wealthPerTenTons`), or one time in `takenOneIn` taken whole (`wealthTaken`).
 * Masters who aren't runners shun a lane or a system with `shunAt` robberies in `shunDays`; a haul on the
 * board over raided water pays `danger`% more for each, up to `dangerMost`. A hull taken is posted missing
 * `missingAfter` days overdue. The last `keeps` are kept (a blockade's work with them).
 */
/**
 * War on the lanes (SPEC 6.9.8). A hull crossing into or out of a blockaded system is met on the lane, once a
 * voyage: she slips through by her class (`runs`, percent); caught, one time in `prizeOneIn` she is a prize
 * (condemned and sold at the blockader's capital, to work from there),
 * else turned back the way she came. A government at war takes up a hull of its own ports one month in
 * `requisitionOneIn`, for `requisitionDays`, her running costs paid.
 */
export const WAR = {
  runs: { whippet: 65, dray: 50, bullock: 35, sumpter: 42, hackney: 55, tun: 30, mule: 50 } as ByClass,
  prizeOneIn: 6,
  /** A prize lies at the blockader's capital this long before she is sold back into trade there. */
  prizeCourtDays: 20,
  requisitionOneIn: 3,
  requisitionDays: 90,
};

export const RAIDS = {
  perHull: 3,
  prey: 3,
  outruns: { whippet: 60, dray: 35, bullock: 15, sumpter: 25, hackney: 45, tun: 12, mule: 35 } as ByClass,
  cutterPerStrict: 8,
  drivenOff: 10,
  takes: 20,
  wealthPerTenTons: 5,
  takenOneIn: 8,
  wealthTaken: 60,
  shunAt: 3,
  shunDays: 30,
  danger: 15,
  dangerMost: 60,
  missingAfter: 10,
  keeps: 240,
};
