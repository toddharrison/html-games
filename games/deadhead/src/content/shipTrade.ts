// The ship trade's numbers (SPEC 8.10), all *(tuning)* and provisional: what a hull fetches in part exchange
// or sold up, the papers on a new mortgage, the handover, and how far the board looks for hulls lying on lots.

export const SHIP_TRADE = {
  /** What a lender pays of a hull's worth, in percent, when it takes her in part exchange or sold up. *(tuning)* */
  dealerPercent: 80,
  /** The same when a yard or a lender takes her on its own account. *(tuning)* */
  ownPercent: 50,
  /** Marks for the mortgage's papers on a trade. *(tuning)* */
  papers: 300,
  /** Hours the handover holds her in port. *(tuning)* */
  handoverHours: 12,
  /** Lanes from here the board looks for hulls lying on lots. *(tuning)* */
  reach: 2,
};
