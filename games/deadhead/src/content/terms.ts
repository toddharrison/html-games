// Jobs and the mortgage (SPEC 7.1, 7.3, 6.7). Numbers the spec gives are *(tuning)* there; the rest are
// M1b's starting values (SPEC 17.7).

/** SPEC 7.3 (tuning), Free and Clear. Interest in hundredths of a percent a month. */
export const MORTGAGE = {
  /**
   * M5b (SPEC 4.4, 7.3): Open Sky's mortgage, a share of the price, its interest and minimum; and the form's
   * crushing mortgage (unlocked, SPEC 16.2), a share more of the price and of the minimum.
   */
  openSky: { pricePercent: 50, interestBp: 50, minimum: 1000 },
  crushingPercent: 150,
  principal: 100000,
  interestBp: 100,
  minimum: 3000,
  /** M1b: the late fee on a missed payment. */
  lateFee: 250,
  /** M1b: wiring a payment from a port with no lender's desk: a share (per thousand) and a least fee. Any dock office wires (Q21). */
  wirePerThousand: 20,
  wireLeast: 50,
  /** Missed payments: a lien at the second, repossession at the third (SPEC 7.3). */
  lienAt: 2,
  repossessAt: 3,
};

/**
 * SPEC 6.7 (tuning): a contract's freight rate, marks per ton per day of distance at cruise. M1b's 12 was
 * doubled by the Q21 retune (2026-11-30, the user's one authorised change), couriers and fares with it:
 * bot v2's median run of 20 seeds now pays its way and pays the principal down (FEATURES §28).
 */
export const FREIGHT_PER_TON_DAY = 24;

/** M1b: the job board. */
export const JOBS = {
  /** Slips on a board: this many plus the port's size, at most `most`. */
  base: 2,
  most: 7,
  /** A slip stays up this many days. */
  lasts: [3, 7] as const,
  /** A haul: tons, and the shortage and surplus (stock / target, percent) that make one. */
  haulTons: [6, 40] as const,
  shortBelow: 70,
  surplusAbove: 110,
  /** Deadline: the trip at cruise times this (percent), plus slack days. */
  haulTime: 150,
  haulSlackDays: 2,
  /** SPEC 7.1: late up to 3 days pays half; later costs the penalty (a share of the pay, percent). */
  lateDays: 3,
  penaltyPercent: 50,
  /** A courier: a packet (no tons), pay a day of distance plus a fee, tight deadline. Q21: doubled with freight. */
  courierPerDay: 140,
  courierFee: 500,
  courierTime: 120,
  courierSlackDays: 1,
  /** A fare (SPEC 7.4, phase 1): a berth and rations, paid on arrival. Q21: doubled with freight. */
  farePerDay: 90,
  fareFee: 240,
  fareTime: 160,
  fareSlackDays: 3,
  /** Jobs go no further than this many days at cruise: about what a Dray's tank reaches on an economy burn. */
  maxDays: 20,
};
