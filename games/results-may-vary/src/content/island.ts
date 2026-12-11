// The placeholder island's numbers (SPEC 5.1, 5.2): sizes, and the rolls of each process that lays it down, in
// cells. A pair is an inclusive range rolled on the island stream. All *(tuning)* except the sizes SPEC 5.1 fixes.

export type Range = readonly [number, number];

export const ISLAND = {
  /** The grid and the sea line (SPEC 5.1, provisional there). */
  w: 192,
  h: 108,
  seaRow: 52,

  // SPEC 5.1's sizes, which an island must meet (5.8's first check).
  /** Its width at the sea line. */
  width: [110, 150] as Range,
  /** Columns of open sea at each edge, at least. */
  seaEdge: 12,
  /** The summit (the crater rim), rows above the sea line. */
  summit: [30, 40] as Range,

  /** A try's aims, sizing its processes: the width at the sea line, and the west side's share of it (in
   * hundredths). */
  aimWidth: [116, 140] as Range,
  aimSplit: [42, 58] as Range,
  /** Each side's reach stops this many columns short of the grid's edge, so deep sea shows past the island. */
  deepEdge: 22,
  /** The shield the flows build under the cone: its height over the sea line at the summit vent, falling to the
   * sea line at each side's reach; past the shore a shelf this many columns wide falling a row in two, then the
   * submarine slope, an uneven talus slope falling a few rows a column. */
  shield: [12, 20] as Range,
  shelf: 10,
  talus: [1, 5] as Range,
  /** The flows build the shield this many columns past the aimed shore, for the waves and the settling to take back. */
  overbuild: 4,

  /** Tries before giving up: each failed one rolls on from where the last left the stream. */
  tries: 200,

  /** The island settles this far against the sea after it is built (step 6); everything before is laid down
   * against the sea line as it stood then, this many rows higher. */
  settle: [2, 6] as Range,

  // Step 1: the old seafloor, a pillow-basalt rise flat on top and falling away to the edges: its top row in the
  // middle (where it ends, after settling) and at the edges, and how far past each side's reach it still rises.
  floorCentre: [70, 76] as Range,
  floorEdge: [94, 100] as Range,
  floorBeyond: 16,
  /** The magma body's box: its centre column (inside the middle third), half-width, half-height, and its top in
   * rows under the final sea line. Its bottom stays at least this many rows inside the grid. */
  magmaX: [84, 108] as Range,
  magmaRx: [15, 24] as Range,
  magmaRy: [5, 7] as Range,
  magmaTop: [36, 44] as Range,
  magmaFloor: 3,
  /** How it was made: a feeder this wide from below the section; the lowest sill, the body's full width, this many
   * rows thinner than the box (in half-thickness); sills above it, each this wide (in hundredths of the box's
   * half-width) and this thick (half-thickness); domes on the roof, each rising this many rows over it and this
   * wide (half-width), the first over the vent to the box's top; and blocks of roof rock foundered into the melt. */
  feeder: [2, 3] as Range,
  sillThinner: [1, 2] as Range,
  sills: [1, 3] as Range,
  sillWidth: [40, 70] as Range,
  sillHalf: [1, 2] as Range,
  cupolas: [2, 3] as Range,
  cupolaRise: [2, 4] as Range,
  cupolaWidth: [2, 4] as Range,
  blocks: [1, 3] as Range,

  // Step 2: eruptions.
  eruptions: [8, 14] as Range,
  /** The flows' vent wanders up to this many columns between eruptions, held within half the magma body's
   * half-width. The ash falls all come from the summit vent, over the body's centre. */
  wander: 3,
  /** The share of ash falls, out of 60: a fifth for the first eruption, two thirds for the last. */
  ashFirst: 12,
  ashLast: 40,
  /** A flow, down both sides: how far it runs, in hundredths of each side's reach, from the first flow's
   * (long, building the shore) to the last's (short, building the slope), give or take the jitter; and the most it
   * lays on a column. Each lobe lays its share of what is left to build to the shield, tapers over the last fifth
   * of its run, and fills hollows level. */
  flowRun: [75, 175] as Range,
  flowRunJitter: 10,
  flowMost: 12,
  /** An ash fall: fine ash, its thickness at the vent and its reach upwind and downwind, over coarse scoria that
   * builds the cone in pulses of about `pulseRows` rows at the summit (at most `pulsesMost` a fall), each under a
   * row of ash. The cone is flat over the crater and its rims, and its flank falls `coneSlope` rows in a hundred
   * columns, so every pulse drapes it parallel to the slope. */
  ashThick: [1, 3] as Range,
  ashUpwind: [22, 36] as Range,
  ashDownwind: [45, 75] as Range,
  pulseRows: 6,
  pulsesMost: 4,
  coneSlope: 75,

  /** The long gentle flow that holds the lava tube: the tube's length and height, and the level stretch the flow
   * must run over (its ground falling at most `tubeDrop` rows and at most one in three, all at least `tubeFromVent`
   * from the vent). The flow inflates there into a flat-topped sheet from the tube's landward end to `sheetSea`
   * columns past its seaward end, its seaward end as near as the run allows to `sheetShore` columns inside the
   * side's reach, and the tube drains along its core. Past the sheet its edges fall away a row a column up the
   * slope and `sheetEdge` rows a column at the coast. */
  tubeLength: [20, 30] as Range,
  tubeHeight: [2, 3] as Range,
  tubeDrop: 10,
  tubeFromVent: 14,
  sheetSea: 24,
  sheetShore: 2,
  sheetEdge: 3,

  // Step 3: dikes.
  dikes: [3, 8] as Range,
  /** Rows under the surface a dike stops at, unless it is the vent's own and reaches the crater floor; and the
   * rows it rises for each column it leans. */
  dikeShort: [3, 30] as Range,
  dikeLean: [5, 12] as Range,

  // Step 4: the crater: its width (rolled with the aims, for the cone is built round it), and its depth, from the
  // least for the narrowest to the most for the widest.
  craterWidth: [10, 20] as Range,
  craterDepth: [4, 8] as Range,

  // Step 5: rain and waves. Loose ash and scoria slide while a column stands more than `repose` rows over its
  // neighbour.
  repose: 3,
  reposePasses: 30,
  gullies: [1, 3] as Range,
  gullyDepth: [2, 5] as Range,
  /** A gully this near the shore empties there: sand, and no reef off that shore. */
  gullyMouth: 14,
  /** Rows of soil on the windward side, where the loose rock at the surface weathers, from half way down the cone
   * to the shore. The lee stays bare. */
  soilWindward: [2, 3] as Range,
  /** How far the waves cut the shore back, on a high shore and a low one; a high shore stands this tall. */
  cutHigh: [3, 8] as Range,
  cutLow: [0, 2] as Range,
  cliff: 6,
  /** The sea cave: its height above the water, and its depth into the cliff (deeper in soft rock). */
  caveHeight: [3, 4] as Range,
  caveDepth: [5, 10] as Range,

  // Step 6: the reef.
  /** Coral grows where the water is at most this deep. */
  reefDepth: 6,
  lagoon: [2, 6] as Range,
  reefWidth: [4, 10] as Range,

  // Dressing (wildlife stream): birds over the coast, crabs on the beach. Drawn only.
  birds: [3, 6] as Range,
  crabs: [2, 4] as Range,
};
