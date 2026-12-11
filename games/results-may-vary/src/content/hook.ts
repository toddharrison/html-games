// The hook's numbers (SPEC 7.3, 10.6, 10.7, 10.9, 11.1), all *(tuning)* unless the spec fixes them. Time in ticks:
// 300 a game hour, 5 a game minute (sim/clock.ts).

export const HOOK = {
  /** The fever: a ray takes 2 game hours at the workbench. */
  feverTicks: 600,
  /** Recharging a ray at the workbench: 1 hour. */
  rechargeTicks: 300,
  /** Mounting a device, or loading a subject, at the console: 5 minutes each. */
  mountTicks: 25,
  loadTicks: 25,
  /** A trial: 20 minutes, the door sealed; the device fires at the end and the instruments read. */
  trialTicks: 100,
  /** A subject may be kept in after a trial up to 4 hours, then it goes back. */
  keepTicks: 1200,
  /** Delay: lands an hour later for each. Echo: lands again an hour after it landed. */
  delayTicks: 300,
  echoTicks: 300,
  /** Fade: a lasting effect passes after 2 hours a step. */
  fadeStepTicks: 600,
  /** The ray (SPEC 10.6): 6 charges; a trial spends charges equal to the dose. Parts: 4 a ray. */
  charges: 6,
  rayParts: 4,
  /** Up to two modifiers a ray. */
  maxMods: 2,
  /** The starting stock: 40 parts; at most 12 components (the cabinet's size). */
  startParts: 40,
  cabinet: 12,
  /** SPEC 10.7, step 3: a body principle loses a step over 100 kg and two over 1,000 kg (grams). */
  bigBody: 100_000,
  hugeBody: 1_000_000,
  /** ...and a mind principle loses one on a body of wits 2 or under. */
  simpleMind: 2,
  /** Spread (SPEC 10.9): on 1 use in 6 a step weaker, 1 in 6 a step stronger. */
  spreadIn: 6,
  /** Steps run 0 to 6. */
  maxSteps: 6,
  /** Kin reaches every other body of the subject's species within 10 cells (millimetres). */
  kinReach: 10_000,
  /** Per step: heat and freeze 10 °C (tenths), speed 1, temper 2. Speed and temper run 0 to 10. */
  heatStep: 100,
  temperStep: 2,
  statMax: 10,
  /** The scale reads grams under 10 kg, kilograms above. */
  scaleKg: 10_000,
} as const;
