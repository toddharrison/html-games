// Numbers. Those the spec marks *(tuning)* are as written there (SPEC 17.7: build as written, report the
// bot's numbers, change only when the user asks). Those marked "M0" are starting values M0 had to choose;
// they are listed in docs/FEATURES.md and change the same way.
//
// Time is counted in deciseconds (ds), the action pace's step, so every step is a whole number of them.

const DS_PER_SECOND = 10;
export const MINUTE = 60 * DS_PER_SECOND;
export const HOUR = 60 * MINUTE;
export const DAY = 24 * HOUR;
export const DAYS_PER_MONTH = 30;
export const MONTHS_PER_YEAR = 12;

/** SPEC 4.3: the step at each pace, in ds. */
export const STEP_DS = { action: 1, lapse: MINUTE } as const;

/** SPEC 4.3: steps per real second at each speed. Action: 1x, 2x, 4x. Lapse: 15 min, 30 min, 1 h a second. */
export const STEPS_PER_SECOND = { action: [10, 20, 40], lapse: [15, 30, 60] } as const;

/** M0: the most steps the frame loop runs in one frame before it lets the frame go (lapse at 1 h/s is 1). */
export const MAX_STEPS_PER_FRAME = 8;

/** SPEC 9.1 (tuning): walking pace, 1.5 m/s, as millimetres per ds. */
export const WALK_MM_PER_DS = 150;
/** SPEC 9.1: how far (tiles) someone sent to a taken tile looks for a free one to stand on instead. */
export const STAND = { reach: 6 };
/** Path costs in millimetres: a tile across, and a tile diagonally (1414 = 1000 x root 2, rounded). */
export const STEP_MM = 1000;
export const DIAGONAL_MM = 1414;
/** SPEC 8.1 (tuning): climbing one deck by ladder takes 3 s; a lift takes 6 s. */
export const LADDER_DS = 30;
export const LIFT_DS = 60;

/** SPEC 9.2: a person's work rate in tenths, 0.6x at skill 0 rising evenly to 1.6x at skill 5. */
export const RATE_TENTHS_AT_ZERO = 6;
export const RATE_TENTHS_PER_SKILL = 2;

/**
 * Condition (SPEC 8.4) is 0-100, held in units of 1/360000 of a point, so that a wear rate in tenths of a
 * point an hour is a whole number of units per ds.
 */
export const CONDITION_POINT = 360000;

/** SPEC 8.4: the bands, lowest condition first. */
export const BANDS = [
  { band: 'dead', from: 0 },
  { band: 'failing', from: 1 },
  { band: 'rough', from: 25 },
  { band: 'worn', from: 50 },
  { band: 'good', from: 75 },
] as const;
export type Band = (typeof BANDS)[number]['band'];

/** SPEC 9.3: unmanned, the autopilot adds 10% to the trip. */
export const AUTOPILOT_EXTRA_PERCENT = 10;

/**
 * M1b: wear on the drive while it runs at cruise, in units of condition an hour (1,500 is 0.1 point a day).
 * M0's 0.2 point an hour suited a 6 h flight; lane crossings of weeks would kill a drive with it, and
 * maintenance waits for M3. SPEC 8.4 sets the shape, not the number.
 */
export const DRIVE_WEAR_PER_HOUR = 1500;

/** M0: the drive fault of the first flight (SPEC 8.5, 9.5). */
export const FAULT = {
  /** Where on the trip it comes, as a percentage of the way, rolled on the `faults` stream. */
  atPercent: [30, 60] as const,
  /** Thrust while it runs unfixed, percent. */
  thrust: 50,
  /** Extra wear while unfixed, tenths of a point an hour (1 point every 5 minutes). */
  wearTenthsPerHour: 120,
  /** Unfixed this long, the drive shuts down. */
  shutdownDs: 5 * MINUTE,
  /** The repair, in work at an ordinary pace (rate 1.0). SPEC 4.3 (tuning): a field fix is 30-90 s; this is 60 s. */
  repairDs: 60 * DS_PER_SECOND,
} as const;

/** M0: the log keeps this many lines in GameState. */
export const LOG_KEEP = 60;
