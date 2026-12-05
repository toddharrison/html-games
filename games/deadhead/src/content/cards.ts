// The card table (SPEC 7.7): Short Haul, the three-card game played in the sector's bars. Its numbers; the
// rules are in sim/cards.ts. Every number here is tuning (SPEC 17.7).

export const CARDS = {
  /** Four suits of nine: 36 cards. Suits are for the look; no hand uses them. */
  ranks: 9,
  suits: 4,
  /** The stakes a bar keeps, by the port's size at least: the ante a hand. The top table needs a back room too. */
  tables: [
    { stake: 10, size: 1, backRoom: false },
    { stake: 50, size: 2, backRoom: false },
    { stake: 250, size: 3, backRoom: true },
  ],
  /**
   * Gaming against the law (SPEC 7.7; the user, 2026-12-04: "some governments should ban gambling. maybe you play
   * in a backroom"; 2026-12-05: "raids are bribable, and there might be warning of an informant when carefully
   * examining the other players"). Which governments is their law on the card tables, which has a history (SPEC
   * 5.3, `POLITICS.gaming`). Where it is banned the game is in the back room, and a raid comes of an informer:
   *
   * `informer`: the chance, percent, that one of the chairs at a port's game is the harbour office's on a given
   * day: `base` and `perPoint` for each point of the government's strictness over the corruption there, held
   * between `least` and `most`. With one there, the watch comes when she asks for the hand numbered `raidFrom`
   * to `raidFrom + raidSpan - 1` of her day at that port (by the port and the day); with none, nobody comes.
   */
  informer: { base: 15, perPoint: 6, least: 5, most: 60 },
  raidFrom: 4,
  raidSpan: 16,
  /**
   * Looking the table over, once a day at a port, before a hand or between hands: `minutes` of the sitting, and
   * a chance of `base` percent and `perTalking` a point of her Talking, held between. Passed, she knows: which
   * chair it is, or that there is none. Failed, she knows nothing either way. It teaches as a read does.
   */
  look: { base: 10, perTalking: 10, least: 5, most: 90, minutes: 15, teaches: 1 },
  /** The sergeant's price to have seen nothing, in antes of the table raided. Whether it is taken is as a bribe at customs (content/law.ts `BRIBE`). */
  raidBribe: 6,
  /** She sits with this many antes in hand at least: an ante, the chair, and a raise. */
  sitWith: 14,
  /** Others at the table: the house's dealer always, people of note and masters in port, and locals in the chairs nobody else fills. */
  seats: 3,
  /** How many kinds of local there are words for (`cards.local.N`). */
  locals: 8,
  /** A bet is this many antes; a raise makes it this many. Big against the ante, so a pot can be worth a night's losses. */
  bet: 4,
  raise: 12,
  /**
   * The house's edge (the user, 2026-12-04: "the house should always win eventually"; "big potential payouts"):
   * its dealer antes nothing and takes a dead heat, and every other chair pays the house `chair` percent of
   * an ante a hand. The pot itself is the winner's: `rake` is a cut of it, percent, rounded up, never more than
   * `rakeMost` antes, and is nothing as built. Measured in SPEC 7.7: no way of playing found comes out ahead
   * in the long run.
   */
  houseAntes: false,
  houseTies: true,
  chair: 100,
  rake: 0,
  rakeMost: 1000,
  /** A hand takes this many minutes; she gets up and the time has gone (passed as a wait, to the hour). */
  minutes: 15,
  /** What the others come with, in antes: by their own number, between these; the dealer's is the house's. */
  purse: [25, 60],
  house: 150,
  /** A table plays this many hands in a day, then breaks up for the night. */
  evening: 24,
  /**
   * How the others play, by a hand's strength (0-100, about its chance against one other hand): they open the
   * betting at `open` or better, stay with a bet at `stay`, with a raise at `stayRaise`; `loose` (by character)
   * comes off each. They bluff an opening `bluff` percent of the time, more by character.
   */
  open: 78,
  stay: 66,
  stayRaise: 88,
  bluff: 12,
  bluffMost: 40,
  /** The house's dealer gives little away. */
  dealerGuard: 2,
  /** Character (SPEC 5.3's traits): what each adds to `loose` and to the bluff, and to their guard against being read. */
  traits: {
    reckless: { loose: 14, bluff: 10, guard: -1 },
    brave: { loose: 6, bluff: 4, guard: 0 },
    proud: { loose: 8, bluff: 2, guard: 0 },
    vain: { loose: 6, bluff: 6, guard: -1 },
    stubborn: { loose: 10, bluff: 0, guard: 0 },
    ambitious: { loose: 4, bluff: 6, guard: 0 },
    greedy: { loose: 4, bluff: 4, guard: 0 },
    cruel: { loose: 0, bluff: 6, guard: 1 },
    shrewd: { loose: -4, bluff: 4, guard: 2 },
    cautious: { loose: -12, bluff: -6, guard: 1 },
    peaceable: { loose: -6, bluff: -4, guard: 0 },
    honest: { loose: 0, bluff: -8, guard: -2 },
    pious: { loose: -4, bluff: -6, guard: 0 },
    generous: { loose: 4, bluff: 0, guard: -1 },
    warlike: { loose: 8, bluff: 4, guard: 0 },
  } as Record<string, { loose: number; bluff: number; guard: number }>,
  /** Reading someone who has bet: this percent, more a point of her talking, less a point of their guard; held between. */
  read: { base: 25, perTalking: 12, perGuard: 10, least: 5, most: 90 },
  /** What a read teaches her talking, hours of practice (a tenth of what a check that matters does: there is one a hand). */
  readTeaches: 1,
  /** A person of note she takes this many antes off in a sitting thinks the less of her; one who takes as many off her, the better. */
  trustAt: 6,
  /** A sitting of this many hands with someone she didn't know, and she knows them (as from an hour at their table). */
  meetAt: 4,
  trustLost: 1,
  trustWon: 1,
};
