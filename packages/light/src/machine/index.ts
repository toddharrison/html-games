// The light on other people's machines (docs/FEATURES.md 8), for a game that draws with either layer: the renderer's
// name and the software test, the light timed once, the light a page starts at, and the light's rate (every, late, or
// half) with its clock. The game hands in its limits, its qualities, and its one draw; every word shown is the game's.
// Imported as `@html-games/light/machine`. It imports nothing from the package's other entries: a page can take it in
// its first chunk, before its light's code is fetched.

export { type Cause, chooseStart, type Found, isSoftware, rendererFor, rendererOf, type Start, type StartRules, timeLight } from './start.ts';
export { chooseRate, type Corner, createRateClock, type Rate, type RateChoice, type RateClock, type RateStep } from './rate.ts';
