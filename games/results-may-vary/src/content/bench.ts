// The bench (SPEC 10.1, 10.6, 10.7): what a device is built of and in, all fixed rules, known from the start (SPEC
// 11.4, Method). The four energies a core may take and the four things a fed one raises; the shapes a piece comes
// in; the three cases and their mounts; the brass conduit; what screws on outside; the forms a device makes, what a
// feed adds, and the fever's time. Which energy a core kind takes, and what it raises, is the deal's (sim/laws.ts).
// Every number here is *(tuning)* unless the spec fixes it.

/** The four energies, by the letter stamped on their fittings. Text: `bench.energy.<id>`. */
export const ENERGIES = ['galvanic', 'pneuma', 'caloric', 'od'] as const;
export type EnergyId = (typeof ENERGIES)[number];
export const LETTER: Readonly<Record<EnergyId, string>> = { galvanic: 'G', pneuma: 'P', caloric: 'C', od: 'O' };

/** What a fitting is made for: one of the energies, or a core's own charge. */
export type FittingType = EnergyId | 'charge';

/** What a fed inlet raises (SPEC 10.7): the amount, how long it holds, its reach, whether it lasts. */
export const QUALITIES = ['amount', 'holds', 'reach', 'lasts'] as const;
export type QualityId = (typeof QUALITIES)[number];

/** A side of a cell; a turn is quarter turns clockwise. */
export type Side = 'N' | 'E' | 'S' | 'W';
export type Turn = 0 | 1 | 2 | 3;
export const SIDES: readonly Side[] = ['N', 'E', 'S', 'W'];

/** The sizes a piece comes in, as its cells at turn 0 (x across, y down). */
export const SHAPES = {
  one: [[0, 0]],
  bar2: [
    [0, 0],
    [1, 0],
  ],
  square: [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ],
  bar3: [
    [0, 0],
    [1, 0],
    [2, 0],
  ],
} as const satisfies Record<string, readonly (readonly [number, number])[]>;
export type ShapeId = keyof typeof SHAPES;
export const SHAPE_IDS: readonly ShapeId[] = ['one', 'bar2', 'square', 'bar3'];

/** The cases (SPEC 10.1): the cells inside. */
export const CASES = {
  ray: { w: 7, h: 3 },
  long: { w: 9, h: 2 },
  box: { w: 5, h: 4 },
} as const;
export type CaseId = keyof typeof CASES;
export const CASE_IDS: readonly CaseId[] = ['ray', 'long', 'box'];

/** A mount on a case's outside wall: the inside cell it sits against, and the wall. */
export interface Mount {
  side: Side;
  x: number;
  y: number;
}

/**
 * A case's mounts, in a fixed order (a mount's number is its index): every other cell along the top and the bottom
 * (each top one, then the bottom one below it), every row of the front, the middle of the back.
 */
export function mountsOf(caseId: CaseId): Mount[] {
  const { w, h } = CASES[caseId];
  const out: Mount[] = [];
  for (let x = 1; x < w; x += 2) out.push({ side: 'N', x, y: 0 }, { side: 'S', x, y: h - 1 });
  for (let y = 0; y < h; y++) out.push({ side: 'E', x: w - 1, y });
  out.push({ side: 'W', x: 0, y: h >> 1 });
  return out;
}

/** Brass conduit: its openings at turn 0, and how many lengths one case may hold. It carries whatever reaches it. */
export const CONDUIT = {
  straight: { opens: ['W', 'E'], most: 8 },
  elbow: { opens: ['W', 'S'], most: 8 },
  tee: { opens: ['W', 'E', 'S'], most: 4 },
} as const satisfies Record<string, { opens: readonly Side[]; most: number }>;
export type ConduitId = keyof typeof CONDUIT;
export const CONDUIT_IDS: readonly ConduitId[] = ['straight', 'elbow', 'tee'];

/** The front's mounts are a row apart: only slim things go there. */
const ALL: readonly Side[] = ['N', 'E', 'S', 'W'];
const WIDE: readonly Side[] = ['N', 'S', 'W'];

export interface Outside {
  /** The energy it gives in at its mount, or null. */
  gives: EnergyId | null;
  /** The end the charge comes out of, or null. */
  end: 'ray' | 'emitter' | null;
  /** The walls it will go on. */
  walls: readonly Side[];
  /** How many one case may carry. */
  most: number;
}

/** What screws on outside (SPEC 10.1). */
export const OUTSIDE = {
  grip: { gives: 'galvanic', end: null, walls: ['S'], most: 1 },
  pack: { gives: 'galvanic', end: null, walls: WIDE, most: 1 },
  trigger: { gives: null, end: null, walls: ['S'], most: 1 },
  barrel: { gives: null, end: 'ray', walls: ALL, most: 3 },
  dish: { gives: null, end: 'emitter', walls: ALL, most: 1 },
  bottle: { gives: 'pneuma', end: null, walls: WIDE, most: 2 },
  flask: { gives: 'caloric', end: null, walls: WIDE, most: 2 },
  jar: { gives: 'od', end: null, walls: WIDE, most: 1 },
} as const satisfies Record<string, Outside>;
export type OutsideId = keyof typeof OUTSIDE;
export const OUTSIDE_IDS: readonly OutsideId[] = ['grip', 'pack', 'trigger', 'barrel', 'dish', 'bottle', 'flask', 'jar'];

/** The forms a case makes (SPEC 10.6): steps added to the dose, how far it reaches in cells, parts it costs. */
export const FORMS = {
  ray: { steps: 0, reach: 8, parts: 4 },
  /** Reach counted along rows and columns; it pulses every game hour while on. */
  emitter: { steps: -1, reach: 2, parts: 6, pulseTicks: 300 },
} as const;

/** What each fed inlet adds (SPEC 10.7). */
export const FEED = {
  /** Raising the amount: two steps an inlet. */
  amountSteps: 2,
  /** Raising the reach: two cells to a ray, one to an emitter's field. */
  rayReach: 2,
  emitterReach: 1,
  /** Raising how long it holds: one game hour a step to a passing effect, two such inlets at most. */
  holdTicks: 300,
  holdMost: 2,
} as const;

/** The bench's own numbers. */
export const BENCH = {
  /** The fever: 10 game minutes (50 ticks) for each piece, length of conduit, and thing screwed on. */
  thingTicks: 50,
  /** At most two cores in a case. */
  maxCores: 2,
  /** A piece's shape, by weight (rolled on the `pieces` stream as the component enters the stores). */
  shapeOdds: { one: 1, bar2: 1, square: 1, bar3: 1 } satisfies Record<ShapeId, number>,
  /** A core piece: 0 to this many more outlets, each as likely; a second inlet for each energy it takes, num in den. */
  extraOutlets: 2,
  secondInlet: { num: 2, den: 5 },
  /** A modifier piece: a second inlet, and a second outlet, each num in den. */
  modSecond: { num: 1, den: 2 },
  /** A core kind takes three energies num in den, else two (dealt). */
  threeEnergies: { num: 3, den: 5 },
} as const;
