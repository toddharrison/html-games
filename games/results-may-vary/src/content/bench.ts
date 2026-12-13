// The bench (SPEC 10.1, 10.6, 10.7): what a device is built of and in, all fixed rules, known from the start (SPEC
// 11.4, Method). The four energies a core may take and the four things a fed one raises; the shapes a piece comes
// in; the six cases and their mounts; the brass and copper conduit; what screws on outside, the vials' shapes, and the
// tools that fill a source; the forms a device makes, what a feed adds, and the fever's time. Which energy a core kind takes, and what it raises, is the deal's (sim/laws.ts).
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

/**
 * The cases (SPEC 10.1): `w` by `h` is the bounding box; `rows`, where given, draws the cells inside it (`#` a cell,
 * `.` none), else every cell of the box is inside. The pistol's housing hangs under its back (west) end, the bulbed
 * case's bulb stands over the middle three columns of its run, and the yoke goes round a hole.
 */
export type CaseId = 'ray' | 'long' | 'box' | 'pistol' | 'bulbed' | 'yoke';
export const CASES: Readonly<Record<CaseId, { w: number; h: number; rows?: readonly string[] }>> = {
  ray: { w: 7, h: 3 },
  long: { w: 9, h: 2 },
  box: { w: 5, h: 4 },
  pistol: { w: 7, h: 4, rows: ['#######', '#######', '##.....', '##.....'] },
  bulbed: { w: 9, h: 4, rows: ['...###...', '#########', '#########', '...###...'] },
  yoke: { w: 6, h: 4, rows: ['######', '##..##', '##..##', '######'] },
};
export const CASE_IDS: readonly CaseId[] = ['ray', 'long', 'box', 'pistol', 'bulbed', 'yoke'];

/** Is the cell (x, y) inside the case? */
export function inCase(caseId: CaseId, x: number, y: number): boolean {
  const { w, h, rows } = CASES[caseId];
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  return !rows || rows[y]![x] === '#';
}

/** A case's cells, row by row. */
export function caseCells(caseId: CaseId): [number, number][] {
  const { w, h } = CASES[caseId];
  const out: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (inCase(caseId, x, y)) out.push([x, y]);
  return out;
}

/** A mount on a case's outside wall: the inside cell it sits against, and the wall. */
export interface Mount {
  side: Side;
  x: number;
  y: number;
}

const STEP: Readonly<Record<Side, readonly [number, number]>> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

/**
 * A case's mounts, in a fixed order (a mount's number is its index), on the walls that face the outside (never a wall
 * facing an enclosed hole, as the yoke's): on each odd column (x 1, 3, 5, ...) every top wall, then every bottom wall,
 * top to bottom; then every front (east) wall, a row at a time, top to bottom (left to right in a row); then the back:
 * the middle one of the westmost column's west walls. For the three rectangles: every other cell along the top and
 * the bottom (each top one, then the bottom one below it), every row of the front, the middle of the back.
 */
export function mountsOf(caseId: CaseId): Mount[] {
  const { w, h } = CASES[caseId];
  // The outside: every cell off the case reachable from beyond its box. What is off the case and not reached is a hole.
  const outside: Record<string, true> = {};
  const queue: [number, number][] = [[-1, -1]];
  outside['-1,-1'] = true;
  for (let q = 0; q < queue.length; q++) {
    const [x, y] = queue[q]!;
    for (const side of SIDES) {
      const nx = x + STEP[side][0];
      const ny = y + STEP[side][1];
      const k = `${nx},${ny}`;
      if (nx < -1 || ny < -1 || nx > w || ny > h || outside[k] || inCase(caseId, nx, ny)) continue;
      outside[k] = true;
      queue.push([nx, ny]);
    }
  }
  const wall = (x: number, y: number, side: Side) => inCase(caseId, x, y) && outside[`${x + STEP[side][0]},${y + STEP[side][1]}`] === true;
  const out: Mount[] = [];
  for (let x = 1; x < w; x += 2) {
    for (let y = 0; y < h; y++) if (wall(x, y, 'N')) out.push({ side: 'N', x, y });
    for (let y = 0; y < h; y++) if (wall(x, y, 'S')) out.push({ side: 'S', x, y });
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (wall(x, y, 'E')) out.push({ side: 'E', x, y });
  const back: Mount[] = [];
  for (let x = 0; x < w && !back.length; x++) for (let y = 0; y < h; y++) if (wall(x, y, 'W')) back.push({ side: 'W', x, y });
  if (back.length) out.push(back[back.length >> 1]!);
  return out;
}

/**
 * Conduit: its openings at turn 0, the groups of them that connect (`channels`: what comes in at one opening of a
 * channel goes out at the others; brass has one channel, copper two kept apart), whether it is copper, and how many
 * lengths of it one case may hold. Each channel carries whatever reaches it.
 */
export interface Conduit {
  opens: readonly Side[];
  channels: readonly (readonly Side[])[];
  copper: boolean;
  most: number;
}
export const CONDUIT = {
  straight: { opens: ['W', 'E'], channels: [['W', 'E']], copper: false, most: 8 },
  elbow: { opens: ['W', 'S'], channels: [['W', 'S']], copper: false, most: 8 },
  tee: { opens: ['W', 'E', 'S'], channels: [['W', 'E', 'S']], copper: false, most: 4 },
  /** One line straight through, the other across it, bridged. */
  crossover: { opens: ['W', 'E', 'N', 'S'], channels: [['W', 'E'], ['N', 'S']], copper: true, most: 4 },
  /** Two elbows back to back. */
  double: { opens: ['W', 'S', 'N', 'E'], channels: [['W', 'S'], ['N', 'E']], copper: true, most: 4 },
} as const satisfies Record<string, Conduit>;
export type ConduitId = keyof typeof CONDUIT;
export const CONDUIT_IDS: readonly ConduitId[] = ['straight', 'elbow', 'tee', 'crossover', 'double'];

/** The front's mounts are a row apart: only slim things go there. */
const ALL: readonly Side[] = ['N', 'E', 'S', 'W'];
const WIDE: readonly Side[] = ['N', 'S', 'W'];

export interface Outside {
  /** The energy it gives in at its mount, or null (a vial gives whatever it holds). */
  gives: EnergyId | null;
  /** A source from the stores (sim/hook/types.ts `Source`), fitted with its id: a vial, a battery pack. */
  source: boolean;
  /** The measures it holds full: the grip's cell, a pack; 0 for what holds nothing; null for a vial (its shape's). */
  holds: number | null;
  /** The end the charge comes out of, or null. */
  end: 'ray' | 'emitter' | null;
  /** The walls it will go on. */
  walls: readonly Side[];
  /** How many one case may carry. */
  most: number;
}

/** What screws on outside (SPEC 10.1). The grip and its cell are the bench's stock, the cell flat as it comes. */
export const OUTSIDE = {
  grip: { gives: 'galvanic', source: false, holds: 4, end: null, walls: ['S'], most: 1 },
  pack: { gives: 'galvanic', source: true, holds: 8, end: null, walls: WIDE, most: 1 },
  trigger: { gives: null, source: false, holds: 0, end: null, walls: ['S'], most: 1 },
  barrel: { gives: null, source: false, holds: 0, end: 'ray', walls: ALL, most: 3 },
  dish: { gives: null, source: false, holds: 0, end: 'emitter', walls: ALL, most: 1 },
  vial: { gives: null, source: true, holds: null, end: null, walls: WIDE, most: 4 },
} as const satisfies Record<string, Outside>;
export type OutsideId = keyof typeof OUTSIDE;
export const OUTSIDE_IDS: readonly OutsideId[] = ['grip', 'pack', 'trigger', 'barrel', 'dish', 'vial'];

/**
 * A glass vial's shapes (SPEC 10.1): what each holds full, and what it lets through at one use, in measures. A battery
 * pack and the grip's cell let through whatever is asked of them.
 */
export interface VialShape {
  holds: number;
  lets: number;
}
export const VIAL_SHAPES = {
  /** Slender. */
  phial: { holds: 4, lets: 1 },
  /** Plain. */
  vial: { holds: 6, lets: 2 },
  /** A big belly on a narrow neck. */
  bulb: { holds: 9, lets: 1 },
  /** A wide mouth. */
  thistle: { holds: 6, lets: 3 },
} as const satisfies Record<string, VialShape>;
export type VialShapeId = keyof typeof VIAL_SHAPES;
export const VIAL_SHAPE_IDS: readonly VialShapeId[] = ['phial', 'vial', 'bulb', 'thistle'];

/** The tools on the bench that fill a source to the top with their energy (SPEC 10.1, 7.3). */
export const TOOLS = {
  /** Hand-cranked: a battery pack, or the grip's cell. */
  dynamo: { energy: 'galvanic' },
  bellows: { energy: 'pneuma' },
  burner: { energy: 'caloric' },
  lodestone: { energy: 'od' },
} as const satisfies Record<string, { energy: EnergyId }>;
export type ToolId = keyof typeof TOOLS;
export const TOOL_IDS: readonly ToolId[] = ['dynamo', 'bellows', 'burner', 'lodestone'];

/** The forms a case makes (SPEC 10.6): steps added to the dose, how far it reaches in cells, parts it costs. */
export const FORMS = {
  ray: { steps: 0, reach: 8, parts: 4 },
  /** Reach counted along rows and columns; it pulses every game hour while on. */
  emitter: { steps: -1, reach: 2, parts: 6, pulseTicks: 300 },
} as const;

/**
 * What each fed inlet adds, by the volume it is given at a use: 1, 2, or 3 (SPEC 10.7; a list is by volume, the first
 * entry volume 1's, which is what an inlet added before volumes).
 */
export const FEED = {
  /** Raising the amount: one step and its volume. */
  amountSteps: [2, 3, 4],
  /** Raising the reach: one cell and its volume to a ray's line; one cell to an emitter's field, two at volume 3. */
  rayReach: [2, 3, 4],
  emitterReach: [1, 1, 2],
  /** Raising how long it holds: its volume in game hours a step to a passing effect, `holdMost` hours a step at most in all. */
  holdTicks: 300,
  holdMost: 3,
} as const;

/** The bench's own numbers. */
export const BENCH = {
  /** The fever: 10 game minutes (50 ticks) for each piece, length of conduit, and thing screwed on (or moved, opened again). */
  thingTicks: 50,
  /** A source filled at a tool: 5 game minutes (25 ticks) for each measure put in. */
  fillTicks: 25,
  /** At most two cores in a case. */
  maxCores: 2,
  /** A device carries four flaws at most (SPEC 10.8): the work on one opened again, broken off, adds none past that. */
  maxFlaws: 4,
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
