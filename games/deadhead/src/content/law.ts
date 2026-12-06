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
  /** SPEC 13.3, M4: a failed bribe; a false declaration found out (SPEC 13.4). */
  bribe: 2,
  falseDeclaration: 2,
  /** SPEC 13.3: forged papers seen through; harbouring a wanted person (a hand she knew was wanted). */
  forgery: 3,
  harbouring: 3,
  /** SPEC 13.3, 13.5, M4b: running from an inspection (either way); unlicensed arms; assault on an officer; killing one. */
  ran: 3,
  arms: 2,
  assault: 4,
  killing: 5,
  /**
   * M5a (SPEC 7.1, 13.3): stripping a wreck that is a living government's; running a blockade; getting into a
   * counting house under false colours.
   */
  wrecking: 2,
  blockade: 3,
  trespass: 2,
  /** M5+ (SPEC 7.6): goods found in the mail's sacks. */
  tampering: 4,
  /** SPEC 7.7: taken at a card table where gaming is against the law. */
  gaming: 1,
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
   * The check at a berth (SPEC 13.4, sim/inspection.ts): the chance, percent, is `base` plus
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

/**
 * M4 (SPEC 13.1-13.7, 7.3, 11.5): the authorities, inspections, papers, compartments, impound, collectors.
 * Every number is *(tuning)*: the spec's where it gives one, the rest M4's starting values (SPEC 20, M4 block).
 */
export const AUTHORITY = {
  /** SPEC 13.3: a charge travels up from a port at this severity, from a system to its government at `toGovernment`, to allies at `toAllies`. */
  toSystem: 3,
  toGovernment: 4,
  toAllies: 4,
  /** The least days a charge takes to travel a tier (the government's reach is the rest). */
  leastDays: 1,
};

/**
 * SPEC 13.4: the search. Each compartment is found at `base` + `perPoint` a point of thoroughness over
 * concealment, kept to `least`-`most`. Thoroughness is strictness, plus the standing's step (flagged 1, wanted 2,
 * hunted 3), plus a tip-off, plus a failed answer, kept to 0-5. Concealment is the grade, +1 a hold of livestock,
 * +1 the smuggler's edge.
 */
export const SEARCH = { base: 30, perPoint: 15, least: 5, most: 95, tip: 1, failed: 1, livestock: 1, smuggler: 1 };

/** SPEC 13.5 (M4): a bluff is a Talking check, `base` + `perPoint` a level of Talking over strictness; the smuggler's edge adds `smuggler`. */
export const BLUFF = { base: 50, perPoint: 15, least: 5, most: 95, smuggler: 10 };

/**
 * SPEC 13.5 (M4): a bribe of `base` + `perStrict` a point of strictness, offered: taken at `chance` + `perCorrupt`
 * a point of corruption (the port's too) + `perTalking` a level of Talking − `perStrictLess` a point of strictness.
 */
export const BRIBE = { base: 150, perStrict: 100, chance: 10, perCorrupt: 15, perTalking: 10, perStrictLess: 10, least: 5, most: 95 };

/** SPEC 13.7 (M4): papers. A permit (a licensed good, one government) costs `permit` and runs `permitDays`. A forgery is seen through at `seen` + `perPoint` a point of strictness over its quality, kept to `least`-`most`. A forger (a contact since M5a, Q40) sells a forged permit at `forgedPermit` × quality, a forged registry at `forgedRegistry` × quality; a step better from one whose trust is `forgerBetter` or more. */
export const PAPERS = { permit: 300, permitDays: 180, seen: 10, perPoint: 15, least: 5, most: 90, forgedPermit: 150, forgedRegistry: 900, forgerBetter: 80 };

/** SPEC 13.7, 8.10 (M4): a hidden compartment fitted at a yard: `tons` in the hold, at `price` + `perGrade` a grade, `hours` of yard time; at most `most` aboard. */
export const COMPARTMENT = { tons: 6, price: 400, perGrade: 500, hours: 12, most: 2, edgeGrade: 1 };

/** Stowing cargo in or out of a compartment (SPEC 13.4): `minutes` a ton at the tie-downs, by the cargo gear's performance; the gear wears `wear` hundredths of a point a ton handled (SPEC 8.4). */
export const STOW = { minutes: 6, wear: 1 };

/**
 * The inspectors (SPEC 13.4): `party` figures; a `glance` of seconds at each good's stack in the open hold on the
 * way in, a look of `look` seconds at the last of it (the open hold's verdict) and at each compartment's panels.
 */
export const INSPECTORS = { party: 2, look: 20, glance: 6 };

/** Notices (SPEC 13.3, 18.6): hands in a system where she is on the board ask this much more, percent. */
export const NOTICES = { askPercent: 25 };

/** Collectors (SPEC 7.3.1, Q32): a fee of `feePercent` of what is due each visit; turned away, they take cash, then cargo, and hurt the captain `harm`; her name `name`. */
export const COLLECTORS = { feePercent: 10, harm: 35, name: -10 };

/** The run's notable moments (SPEC 14.4): at most `most` kept, the first `first` always. */
export const MOMENTS_KEEP = { most: 200, first: 20 };
