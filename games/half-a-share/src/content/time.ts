// Time (SPEC 5): how the Deep's turns map onto a player's clock. The sim never reads these; the screen and the bot
// do, to show and measure how long an expedition takes. Every number is tuning.

export const TIME = {
  /** Turns a second while running, at 1× (SPEC 5.2); 2× is twice it. */
  running: 3,
  /** Seconds of the Deep's time a turn (SPEC 5.1). */
  seconds: 2,
} as const;
