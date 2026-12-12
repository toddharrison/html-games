// Harm's states (SPEC 7.7, 16.1): the harm, 0 to 100, at which a body is hurt, badly hurt, down, and dead; under
// `hurt` it is well. *(tuning)*. What each state does to a body is sim/harm.ts's.

export const HARM = {
  hurt: 30,
  badly: 60,
  down: 90,
  dead: 100,
} as const;

/**
 * Pace in percent of a body's own *(tuning)*: hurt walks at three-quarters; badly hurt walks and climbs at half
 * (SPEC 7.7's table); crawling, a quarter, on top of harm's (SPEC 8.3).
 */
export const PACE = {
  hurtWalk: 75,
  badlyWalk: 50,
  badlyClimb: 50,
  crawl: 25,
} as const;

/**
 * Mending and rising (SPEC 7.7, 16.1) *(tuning)*. The scientist's own body mends `scientistAsleep` a game hour asleep
 * in bed and `scientistAwake` awake; every other body `otherPerDay` a game day. A body down rises at `riseAt` once
 * `downTicks` (2 game hours) have passed with no harm taken; it mends nothing while down.
 */
export const MENDING = {
  scientistAsleep: 3,
  scientistAwake: 1,
  otherPerDay: 5,
  downTicks: 600,
  riseAt: 89,
} as const;

/**
 * Falls (SPEC 7.2, 8.3): a fall of `freeCells` or fewer does nothing; each cell beyond does `perCell` + mass ÷
 * `perMass` grams (rounded down) to a body over `minMass` grams: 3 a cell at 70 kg, 4 at 100 kg, none to a rat.
 */
export const FALLS = {
  freeCells: 2,
  perCell: 2,
  perMass: 50_000,
  minMass: 1000,
} as const;
