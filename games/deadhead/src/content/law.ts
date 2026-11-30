// The law's numbers (SPEC 13.3, 13.4, 13.6), and the back room's (SPEC 6, 20: 2026-11-30 "after M1b").
// Those the spec gives are *(tuning)* there and built as written; the rest are the M1b follow-up's starting
// values, also *(tuning)*, changed only when the user asks (SPEC 17.7).

/** SPEC 13.3: an offence's severity. A text key names each (`charge.<offence>`). */
export const OFFENCES = {
  /** A licensed good dealt without the duty (a licensed good without the permit). */
  duty: 1,
  /** Banned goods, small. */
  banned: 2,
  /** Banned goods, a load. */
  bannedLoad: 3,
} as const;
export type Offence = keyof typeof OFFENCES;

export const LAW = {
  /** Banned goods of this many tons or more are a load (severity 3); fewer are small (2). M1b follow-up. */
  loadTons: 5,
  /** SPEC 13.3: standing by the sum of open charges: flagged from 1, wanted from 4, hunted from 8. */
  flaggedAt: 1,
  wantedAt: 4,
  huntedAt: 8,
  /** SPEC 13.3 (tuning): a charge of severity 1-2 lapses after this many days, if the standing is below wanted. */
  lapseDays: 180,
  lapseMost: 2,
  /** SPEC 13.6 (tuning): a fine of this times severity squared, per charge. */
  finePerSeveritySquared: 200,
  /** SPEC 13.6 (tuning): a sum from here is days in a cell, this many a point; from `sentenceFrom` the run ends. */
  cellFrom: 6,
  cellDaysPerPoint: 10,
  sentenceFrom: 12,
  /**
   * The customs check on arrival (a stand-in for SPEC 13.4 until M4): the chance, percent, is `base` plus
   * `perStrict` a point of the government's strictness plus `perPoint` a point of her standing there, kept
   * between `least` and `most`. Wanted or worse, she is arrested on contact.
   */
  customs: { base: 5, perStrict: 10, perPoint: 10, least: 5, most: 95 },
  /**
   * The chance a back-room deal is an informer's, percent: `base` plus `perPoint` a point of strictness over
   * corruption (the government's, and the port's own far from the capital), kept between `least` and `most`.
   */
  informer: { base: 4, perPoint: 5, least: 2, most: 30 },
  /**
   * The back room (SPEC 6.7, 20): a banned good at a smuggler's price, `smugglerBase` percent of its legal
   * value plus `smugglerPerStrict` a point of strictness (200-400%: the stricter the port, the dearer the risk).
   * The fence's own spread is the market's (SPEC 6.3). Licensed goods go at the market's price with no duty.
   */
  smugglerBase: 200,
  smugglerPerStrict: 40,
};
