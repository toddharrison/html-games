/**
 * The city's buildings and the works: how tall each part stands, in game pixels above the ground
 * (the art is about half a metre a pixel, so a tower's crown at 50 is twenty-five metres: well under
 * a real tower, as a field of 64 allows). Each group exported here joins the one `HEIGHTS`
 * (render/lit/heights.ts). The sim's tall kinds (`StructureDef.tall`: midrise, tower, capitol,
 * office, stadium, gasholder, warehouse, smokestack, cooling tower) all stand over 20 and its low
 * kinds (garage, shops, gas station) under 19, as the country buildings' do. Things taller than the
 * field (`LIGHT.top`, 64) are drawn at the most it holds and the record says which: the smokestack's
 * rim (62) is the one.
 */

/** The big blocks of the city's districts. A parapet's coping stands `parapet` over its roof. */
export const skyline = {
  parapet: 1,
  /** A midrise's roof, its setback penthouse, and the machine room on it; its roof garden's lawn and trees (over the roof). */
  midrise: { roof: 30, penthouse: 34, machine: 36.5, lawn: 0.2, tree: 4.5 },
  /** The glass tower's roof and its concrete crown; the stepped tower's three roofs and its spire's crown (a dome); the twin slabs and their core. */
  tower: { glass: 46, crown: 50, step1: 40, step2: 46, step3: 52, spire: 6, slabA: 44, slabB: 40, core: 47 },
  /** The seat of government: its wings, the great dome's base and rise, the portico over its steps, a pillar on a wing's roof. */
  capitol: { wing: 22, nave: 26, dome: 13, lantern: 1.4, portico: 12, step: 5, pillar: 2.5 },
  /** The glass office slab's roof and its core; the two-wing office's wings and the atrium sunk between them. */
  office: { slab: 34, core: 38, wing: 30, atrium: 24 },
} as const;

/** The low city: a parking deck, a row of shopfronts, a filling station. */
export const lowCity = {
  /** The deck's top, the aisle a little under it, the ramp's mouth (down to `ramp`), and the opening through. */
  garage: { deck: 9, aisle: 8.6, ramp: 4.5, opening: 3 },
  /** The shops' roof; their awnings stand solid to the pavement. */
  shops: { roof: 8, awning: 4, post: 0.4 },
  /** The kiosk's roof; the canopy's top and the open air under it (on its four posts); the price sign's board and its underside; the tank caps in the forecourt. */
  gasStation: { kiosk: 6, canopy: 6.5, canopyUnder: 5, sign: 12, signUnder: 9.5, cap: 0.4 },
} as const;

/** The works: the stadium's bowl, the gasholder, warehouse, smokestack, and cooling tower. */
export const works = {
  /** The stadium's rim, its upper, middle, and front tiers, the pitch (low inside), and a floodlight mast. */
  stadium: { rim: 20, upper: 17, middle: 13, front: 8, pitch: 3, mast: 40 },
  /** The gasholder's tank wall, its bell's edge and how far it rises to its crown, a guide column. */
  gasholder: { wall: 21, bell: 22, crown: 4, column: 28 },
  /** The warehouse's eaves, its ridge, the ridge vent standing over it, a skylight, a loading bay. */
  warehouse: { eaves: 21, ridge: 25, cap: 0.4, skylight: 0.3, bay: 0.6 },
  /** The smokestack's plinth and its rim (the field's top, for want of room: a real one is far taller), the lined flue inside. */
  smokestack: { plinth: 4, rim: 62, flue: 56 },
  /** The cooling tower's rim (open on top), the basin inside, its flared foot at the shell's outer edge. */
  coolingTower: { rim: 52, basin: 3, foot: 4 },
} as const;

/**
 * A factory hall's roof (a nine-slice, and the single `factory_*` tiles): its eaves, how far a
 * sawtooth's slope rises and a barrel vault's arch, its parapet, a vent, a skylight, and what a
 * hit hall is blown in to.
 */
export const hall = { roof: 14, tooth: 3, vault: 3.2, coping: 1, vent: 1.4, skylight: 0.4, floor: 1, girder: 2.2, twisted: 1.8 } as const;
