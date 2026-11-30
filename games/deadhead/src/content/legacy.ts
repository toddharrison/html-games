// The legacy (SPEC 16, M5b): what a finished run leaves for the next. Unlocks are earned by what a run did, on a
// form no gentler than a preset, and appear as new lines on the form. Every number is *(tuning)*, the builder's
// provisional values (SPEC 20, "made while building M5").

/** At most this many runs are kept in the register, newest first (SPEC 16.1). */
export const KEPT_RUNS = 10;

/** The same sector, years later (SPEC 16.3): the history runs on this many years, the range inclusive. */
export const YEARS_LATER = [10, 30] as const;

/** A remembered contact's trust when she flies the old ship (SPEC 16.3): this more, or this less for one burned. */
export const REMEMBERED = { warm: 10, burned: -10, warmFrom: 50 } as const;

/** What a run must have done, read off its tally and its ending. */
export type UnlockTest =
  | { k: 'days'; min: number }
  | { k: 'arrested' }
  | { k: 'salvaged'; min: number }
  | { k: 'paidOff'; within?: number }
  | { k: 'won' };

/** SPEC 16.2: the unlocks, each with its condition and what it opens on the form. In this order. */
export const UNLOCKS: { id: string; test: UnlockTest }[] = [
  { id: 'bg.drifter', test: { k: 'days', min: 360 } },
  { id: 'bg.lawyer', test: { k: 'arrested' } },
  { id: 'bg.salvor', test: { k: 'salvaged', min: 3 } },
  { id: 'class.bullock', test: { k: 'paidOff' } },
  { id: 'terms.crushing', test: { k: 'paidOff', within: 540 } },
  { id: 'trouble.many', test: { k: 'won' } },
];
