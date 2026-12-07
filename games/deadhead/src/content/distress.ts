// Distress (SPEC 6.9.10): the hulls of the fleet that come to trouble on their way, who hears them, the tug that
// puts out, and what the captain can do alongside. Every number *(tuning)*: starting values taken while building
// (SPEC 20, 2026-12-07), changed only when the user asks (SPEC 17.7).

export const DISTRESS = {
  /** A hull under way breaks down: chances in 10,000 a day, for a class of upkeep 100 in her first year. */
  breakdown: 40,
  /** More for each year since a ship of note was built, percent, up to `yearsMost` percent more (a tramp has no years on record). */
  perYear: 3,
  yearsMost: 150,
  /** One breakdown in this many is a fire. */
  fireOneIn: 20,
  /** Crossing a system whose star is flaring (SPEC 5.11.2): chances in 10,000 a day her drive shuts down. */
  flare: 300,
  /** Out of a port whose fuel stands under this percent of its target: chances in 10,000 a day she runs dry. */
  shortFuel: 25,
  dry: 20,
  /** Robbed by a band (SPEC 6.9.7): one hull in this many is left without a drive. */
  robbedOneIn: 4,
  /** The radio's reach: hours of the way at a Dray's cruise to a system with a living port. A field or a flare kills it (SPEC 5.10, 5.11.2). */
  radioHours: 96,
  /** Days she lasts stopped before she is posted missing; a fire, before she is gone. */
  lasts: 12,
  fireLasts: 2,
  /** A passing hull stands by: percent a day for each hull making way on that water, up to `passingMost` of them. */
  standsBy: 6,
  passingMost: 3,
  /** Hours a hull that stood by loses. */
  stoodHours: 12,
  /** A tug's way under tow, percent of the way's own hours; the fee (as the captain's own tow, SPEC 8.8); days in the yard's hands after. */
  towSpeed: 60,
  towFee: 800,
  towPerHour: 40,
  yardDays: 3,
  /** A tug is never alongside sooner than this many hours, and doesn't put out for a hull more than this many hours of the way off. */
  tugLeast: 6,
  tugReach: 240,
  /** The captain hears a call within this many hours of the way on her lane, ahead or astern; anywhere in a system she is crossing. */
  hearHours: 36,
  /** Hours to come alongside and away; to find a hull in a system; a hand's hours on a fault. */
  alongside: 2,
  inSystem: 3,
  repairHours: 4,
  /** What she gives: fuel for this many days of the hull's burn; rations for this many days for her people. */
  fuelDays: 3,
  rationDays: 6,
  /** What a master pays: fuel at this percent of its base price; a spare; a day's rations a head; a hand's hours on the fault; a head taken off. */
  fuelPercent: 300,
  spare: 400,
  ration: 12,
  hand: 300,
  head: 250,
  /** Days a fare taken off is given to be landed. */
  landDays: 30,
  /** Trust with a master of note: stood by and it answered; stood by and it didn't; passed by, and she lived to say so. */
  thanks: 15,
  tried: 5,
  passedBy: -10,
  /** A band's false call (SPEC 6.9.10): of the days its raiders would have come for her, this percent they call instead. */
  lure: 30,
  /** How close the raiders lie when she stands to a false call, km. */
  lureRange: 60,
};
