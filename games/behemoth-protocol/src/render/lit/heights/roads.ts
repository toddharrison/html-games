/**
 * Roads, walls, bridges, and cars: how tall each part stands, in game pixels. A road lies on the
 * painted ground under it (its apron: open ground 1.2 and 0.3 more, render/lit/heights/ground.ts),
 * and these are over that; a wall and a car stand on the ground's level. A bridge's deck, a
 * footbridge, and a fallen bridge lie over the water painted under them, which is 0: their numbers
 * are over the water. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/**
 * A road: as good as flat, its surface just over the ground it lies on, every style alike, a dirt
 * track's worn lines and a street's markings in its colours alone. A town street's pavement and its
 * kerb stand a kerbstone over the carriageway (`pavement`). On a square, a planter: its concrete
 * rim, the soil in it, and the shrub's crown.
 */
export const road = { surface: 0.1, pavement: 0.45, planter: 1.2, soil: 0.9, shrub: 2.8 } as const;

/**
 * A fortification wall: its flat top, its expansion joints cut `joint` into it. Damaged: its top
 * broken down to `broken` where a chunk is gone, a hole through to `hole`, and chips lying on the
 * ground beside it at `chip`. Breached (`wall_destroyed`): slabs lying tipped, from `slab` at one
 * end to `slabTip` at the other. Crushed flat: chips at `crushed`.
 */
export const fortWall = { top: 6, joint: 0.3, broken: 3.6, hole: 1.4, chip: 0.3, slab: 0.5, slabTip: 1.6, crushed: 0.2 } as const;

/**
 * A bridge's deck over the water (0), with open air under it: its top and its underside. A road
 * bridge (`girder`): steel plates, and at a span's edge a girder standing over the deck and hanging
 * under it (`beam`, `beamUnder`), its stiffeners `stiffener` proud. A light bridge: planks, and at a
 * span's edge a kerb, and a handrail on posts with open air under the rail between the posts down
 * to the water (`railUnder`). A rail bridge is a road bridge's deck with the line's sleepers and
 * rails standing over it (`sleeper`, `rail`, over the deck's top).
 */
export const bridgeDeck = {
  girder: { top: 3.5, under: 2.5, beam: 5.5, beamUnder: 1.8, stiffener: 0.2 },
  light: { top: 3, under: 2.3, kerb: 3.5, rail: 5, railUnder: 4.2 },
  sleeper: 0.25,
  rail: 0.6,
} as const;

/** A footbridge over water or shallows: its planks and their underside, and a handrail either side, open under the rail but at its posts. */
export const footbridge = { top: 2.5, under: 1.8, rail: 4.5, railUnder: 3.7 } as const;

/**
 * A bridge fallen into the river, lying in the water with no air under it: a slab of deck tipped,
 * from `slabHigh` out of the water at one end to `slabLow` at the other; a bent girder half under,
 * `beam` at its broken end to `beamLow`; planks adrift at `plank`; a post stub; a length of a light
 * bridge's deck tipped from `raftHigh` to `raftLow`. The same wreck fallen onto dry or frozen ground
 * lies on it at the same heights over it, with no air under it, and chips broken off it (`chip`)
 * where foam would be on the water.
 */
export const sunkBridge = { slabHigh: 1.6, slabLow: 0.2, beam: 1.2, beamLow: 0.3, plank: 0.3, post: 1.4, raftHigh: 1.1, raftLow: 0.2, chip: 0.3 } as const;

/**
 * A parked car, a little taller than life (as the small vehicles are): its bonnet and boot (`body`,
 * rounded to `shoulder` at its edge), its windows sloping up to the roof. Damaged: dents `dent`
 * deep. Burnt out: lower and sagged (`burntBody`, `burntRoof`). Crushed: flat.
 */
export const parkedCar = { body: 2.6, shoulder: 2.2, glass: 3.4, roof: 4.2, dent: 0.5, burntBody: 1.8, burntRoof: 2.6, crushed: 0.8 } as const;
