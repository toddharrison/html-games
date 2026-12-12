// The hook's numbers (SPEC 7.3, 10.6, 10.7, 10.9, 11.1), all *(tuning)* unless the spec fixes them. Time in ticks:
// 300 a game hour, 5 a game minute (sim/clock.ts).

export const HOOK = {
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
  /** A device (SPEC 10.6): 6 charges; a use spends charges equal to the dose. Parts and the fever: content/bench.ts. */
  charges: 6,
  /** The old workbench sheet's ray: up to two modifiers. */
  maxMods: 2,
  /** The starting stock: 40 parts; three pieces of each kind stocked (18). */
  startParts: 40,
  piecesEach: 3,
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

  // The thing in hand (SPEC 7.4), in ticks (20 a real second at 1×).
  /** Picking up or setting down a device: 1 s. Swapping one for another where it lies: 2 s. */
  handTicks: 20,
  exchangeTicks: 40,
  /** Picking up or setting down a body: 5 s. Turning the dial: 1 s. Firing the ray from the hand: 1 s. */
  bodyTicks: 100,
  dialTicks: 20,
  fireTicks: 20,
  /** A body of this many grams or less can be the thing in hand. */
  carryMax: 10_000,
  /**
   * A ray reaches 8 cells along its line before any feed (SPEC 10.6; content/bench.ts `FORMS`): F finds a body that
   * near. A use is seen within 12 cells on a clear line (SPEC 11.6), and a cell that near may be pointed at: the
   * beam goes toward it as far as it reaches.
   */
  rayReach: 8,
  seeReach: 12,
  /** Switching an emitter on or off: 1 s (SPEC 7.4). */
  switchTicks: 20,
  /** Taking a device apart at the workbench: 1 hour. */
  dismantleTicks: 300,

  // What lands (SPEC 10.4, 10.8).
  /** Mend and wither: 15 harm a step. Spark: 5 harm a step. */
  harmStep: 15,
  sparkStep: 5,
  /** Heat and freeze: 10 harm at once for each 10 °C (100 tenths) past the body's range. */
  pastHarm: 10,
  pastStep: 100,
  /** Swap reaches the nearest other body within 3 cells (mm), through walls; the eye sees it when wits differ by 3. */
  swapReach: 3000,
  swapSeen: 3,
  /** The scald flaw: 10 harm to the hand that holds the device. */
  scaldHarm: 10,
  /** Cells a device changed are listed for the screens this long (an hour) *(provisional)*. */
  changedTicks: 300,
} as const;
