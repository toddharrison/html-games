/**
 * Houses and country buildings: how tall each part stands, in game pixels above the ground (the art
 * is about half a metre a pixel, so a house's eaves at 8 are four metres). Each group here joins
 * the one `HEIGHTS` (render/lit/heights.ts). A low building (rounds pass it: `StructureDef.open`)
 * stands under 19; a tall one (`StructureDef.tall`: church, silo, radome, domed hall) over 20.
 */

export const building = {
  /** A roof at its eaves and its ridge (and how far the ridge's capping course stands over it); a chimney's top. */
  eaves: 8,
  ridge: 11,
  cap: 0.3,
  chimney: 12.5,
  /** A porch's lean-to roof at the wall and at its edge. */
  porchHigh: 3.5,
  porchLow: 2.5,
  /** A fence or log pile in the yard. */
  fence: 0.8,
  /** Where a damaged roof is blown in: the floor inside, and debris lying on what is left. */
  floor: 1,
  debris: 0.3,
} as const;

/** Flat roofs behind a parapet: the roof, the parapet over it, and what stands on it. */
export const flats = {
  /** A flat's roof, and a block's (a few storeys). */
  roof: 13,
  blockRoof: 16,
  parapet: 1,
  /** Air-conditioning units, vents, a water tank's lid, a stair and lift housing's roof (over the roof). */
  ac: 1.6,
  vent: 1.4,
  tank: 2.6,
  housing: 2.6,
  /** A courtyard block's tree, over its lawn. */
  tree: 5,
  /** A terrace's back fence is `building.fence`. */
} as const;

/** The church: its nave and transept under steep roofs, its tower and spire. */
export const church = {
  naveEaves: 9,
  naveRidge: 14,
  transeptEaves: 9,
  transeptRidge: 13,
  /** The tower's walls stand to its eaves, the spire rises to its tip. */
  towerEaves: 17,
  spire: 27,
  finial: 0.8,
} as const;

/** The farm: the barn's roof by its gambrel's profile (ridge first, then each pixel out), its lean-to, the silo. */
export const farm = {
  barnProfile: [12.5, 12, 11.2, 9.4, 7.2, 6],
  barnLeanTo: 3.8,
  leanToEdge: 2.8,
  /** The silo's wall at its rim, and its roof's crown (a dome); the auger hopper beside it. */
  siloRim: 23,
  siloCrown: 26,
  hopper: 5,
} as const;

/** The arctic's: a snow-laden cabin, a quonset hut's arch, the radome on its plinth. */
export const cold = {
  cabinEaves: 5.5,
  cabinRidge: 8.5,
  cabinChimney: 10.5,
  cabinPorch: 2.5,
  /** The crown of a quonset's half-cylinder, and its door's porch. */
  quonset: 9,
  quonsetDoor: 2.5,
  /** The radome's plinth, the dome's radius is the picture's: its crown stands plinth + 12. */
  plinth: 8,
  mast: 14,
} as const;

/** The desert's: earth roofs behind thick parapets, a courtyard, a domed hall, a water tower on its legs. */
export const dry = {
  roof: 6,
  parapet: 1.2,
  /** A stair well, a water jar, a room on the roof (over the roof). */
  stair: 2.6,
  jar: 2,
  room: 5,
  /** A courtyard house's roof, its well's curb, its palm's crown. */
  courtRoof: 7,
  curb: 1.4,
  palm: 10,
  /** The domed hall's roof, its four corner turrets, and the dome's radius is the picture's. */
  hallRoof: 12,
  turret: 15,
  /** The water tower: the tank's underside, its rim, its crown; its legs stand to the underside. */
  tankUnder: 8,
  tankRim: 13,
  tankCrown: 15,
} as const;

/** What a ruined or flattened building leaves lying: stub walls, blocks of rubble, heaps. */
export const ruin = {
  stub: 2.5,
  block: 0.8,
  bigBlock: 1.2,
  heap: 0.4,
} as const;
