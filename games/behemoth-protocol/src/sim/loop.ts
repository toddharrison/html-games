/**
 * The sim's fixed timestep. Turning a frame's real time into a whole number of steps is the shared
 * core package's `frameSteps` (`@html-games/core/platform`), called by the battle scene.
 */

export const SIM_HZ = 60;
export const SIM_DT = 1 / SIM_HZ;

/**
 * Slack for a timer counted down by `SIM_DT`: it's done once it's at or below this, not 0. Float
 * drift leaves 0.1 less six steps of 1/60 at 2e-17, which would fire a tick late.
 */
export const TIMER_SLACK = 1e-9;
