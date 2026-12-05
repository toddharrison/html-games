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
  /** A pigeonhole's oldest postmark is never older than its route's days times this (the sacks wait for a hull: SPEC 6.9.6). */
  staleTimes: 3,
  /** A letter with no route to where she is takes this many days by traffic (SPEC 7.6). */
  lostRouteDays: 30,
  /** Days of posting before the run begins, so the post offices aren't empty on day 1. */
  warmDays: 10,
  /**
   * What the clerk hands a ship from a pigeonhole (SPEC 7.6, Q71): this percent of the pile to a stranger, more a
   * point of her name with the post (the whole pile at `name.good`), never fewer than `least` sacks if they are
   * there; a signed run between the two ports gets every sack.
   */
  hand: { stranger: 20, perPoint: 4, least: 4 },
  /** Pay on delivery: a sack a route-day; the deadline is the route's days by this percent, and slack. */
  perSackDay: 4,
  deadlinePercent: 150,
  slackDays: 2,
  /** Late mail pays this percent. */
  latePercent: 50,
  /** Her name with a post, -100 to 100: what moves it, and the lines under which it offers less. */
  /** `opened`: a sack opened with goods in it takes her name to the floor; `good`: the clerk saves the good sacks for her. */
  name: { onTime: 2, late: -3, lost: -6, seized: -3, opened: -200, noContract: 0, noSacks: -50, good: 20 },
  /**
   * A mail contract: offered at this size and up, the retainer for a month carried both ways, at most this many,
   * ended after this many missed; the postmaster offers this many pairs, and a contract's first month is waived
   * if it was signed fewer than `firstDays` before the 1st.
   */
  contract: { size: 3, retainer: 400, most: 2, endAfter: 2, offers: 2, firstDays: 20 },
  /** Contraband in the sacks (SPEC 7.6, 13): at most this many tons, the fence's fee (a share of what it cost, at least `feeLeast`), and what won't go in a sack. */
  smuggle: { tons: 1, feePercent: 20, feeLeast: 50, never: ['livestock'] },
  /**
   * The seal (SPEC 7.6, Q57): governments of these kinds at this strictness or under pass sealed mail at an
   * inspection; any other opens a sack at `openBase` + `openPerPoint` a point of thoroughness, held to `openLeast`..`openMost`.
   */
  seal: { kinds: ['federation', 'league', 'commune', 'congregation'], strictness: 3, openBase: 15, openPerPoint: 10, openLeast: 5, openMost: 75 },
} as const;
