// The mail's numbers (SPEC 7.6, M5+). Every number is (tuning) and provisional (Q56-Q58): small, steady money
// beside hauls, and the sector's ties deciding where the letters go.

export const MAIL = {
  /** Sacks to a ton of the hold: a part-ton of sacks takes the ton's room. */
  perTon: 4,
  /** A post office at ports of this size and up; mail is posted to ports within `reachDays` by route (the job board's reach: other systems are 14 days and more). */
  postSize: 2,
  reachDays: 20,
  /** Sacks posted a day to one port, in hundredths, per thousand people of the smaller of the two places. */
  perThousand: 30,
  /** The government between them, percent: the same, then the relation's word. At war none crosses. */
  ties: { same: 300, allied: 200, cordial: 100, cold: 50, hostile: 25, war: 0 } satisfies Record<'same' | 'allied' | 'cordial' | 'cold' | 'hostile' | 'war', number>,
  /** A front's soldiers' mail home to their own capital, and a charted lane between the systems, percent. */
  front: 200,
  lane: 150,
  /** What other ships carry: a share of each pigeonhole a day, percent, and anything older than its route's days times this. */
  trafficPercent: 15,
  staleTimes: 3,
  /** A letter with no route to where she is takes this many days by traffic (SPEC 7.6). */
  lostRouteDays: 30,
  /** Days of posting before the run begins, so the post offices aren't empty on day 1. */
  warmDays: 10,
  /** Pay on delivery: a sack a route-day; the deadline is the route's days by this percent, and slack. */
  perSackDay: 4,
  deadlinePercent: 150,
  slackDays: 2,
  /** Late mail pays this percent. */
  latePercent: 50,
  /** Her name with a post, -100 to 100: what moves it, and the lines under which it offers less. */
  name: { onTime: 2, late: -3, lost: -6, seized: -3, opened: -100, noContract: 0, noSacks: -50 },
  /**
   * A mail contract: offered at this size and up, the retainer for a month carried both ways, at most this many,
   * ended after this many missed; the postmaster offers this many pairs, and a contract's first month is waived
   * if it was signed fewer than `firstDays` before the 1st.
   */
  contract: { size: 3, retainer: 400, most: 2, endAfter: 2, offers: 2, firstDays: 20 },
  /** Contraband in the sacks (SPEC 7.6, 13): at most this many tons, the fence's fee off the price, and the charge's severity. */
  smuggle: { tons: 1, feePercent: 20, tampering: 4 },
} as const;
