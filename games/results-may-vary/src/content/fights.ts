// The fight rule's numbers (SPEC 16.1), all *(tuning)*, and what a loose mind does by its temper (SPEC 8.5).
// The rule itself is sim/fight.ts; who goes for whom is sim/minds.ts.

export const FIGHTS = {
  /** Ticks between exchanges: 2 game minutes, half a real second at 1×. */
  exchangeTicks: 10,
  /** To hit, in percent: the base, each point of speed the striker has over the target, and the bounds. */
  toHit: 50,
  perSpeed: 5,
  /** Against a target down or unaware (asleep). */
  helpless: 20,
  minHit: 10,
  maxHit: 90,
  /** A blow's harm: `blow` × the striker's strength ÷ the target's mass, + weapon − armour. */
  blow: 20,
  /** Spread in percent: from `spreadLow` in `spreadSteps` steps of `spreadStep`, each even odds (50% to 150%). */
  spreadLow: 50,
  spreadStep: 10,
  spreadSteps: 11,
  /** A fighter breaks at harm `breakAt` × its nerve. */
  breakAt: 10,
  /** A fighter of this temper or more attacks a stranger it notices and strikes a down foe again (kills it). */
  killerTemper: 7,
  /** A loose body of this temper or less runs from a stranger it notices *(provisional)*. */
  fleeTemper: 3,
  /** Noticing *(provisional, SPEC 16.2 in part)*: by sight at sight × `sightCells`, by smell at smell, in cells. */
  sightCells: 2,
  /** Feet rows apart at most for two bodies to be on one floor *(provisional)*. */
  floorRows: 2,
  /**
   * Ticks a subject bolts after breaking out of the chamber (SPEC 11.8, provisional): 1 game hour of running from
   * whatever it notices and striking only back, whatever its temper.
   */
  boltTicks: 300,
} as const;
