/**
 * The rail line, craters, mines, traps, wrecks, tanks, and derricks: how tall each part stands, in
 * game pixels over the ground it lies on (the painted ground's own height there, which for a rail
 * already includes its ballast bed, render/lit/heights/ground.ts `fringeRise`). A picture cannot go
 * below the ground, so a crater is a bowl by its rim: its floor lies at the ground's own level and
 * its rim stands over it. Each group exported here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/**
 * The line: the ballast's gravel, a concrete or wooden sleeper over it, and a rail over that, a hair
 * each (a rail bridge's sleepers stand 0.25 over its deck and its rails 0.6, render/lit/heights/roads.ts:
 * these are the same in kind). A torn line: a rail's bent end lies askew on its sleepers, lower
 * than the rail it was part of.
 */
export const railLine = { gravel: 0.1, sleeper: 0.3, rail: 0.7, bent: 0.5 } as const;

/**
 * A tunnel's mouth, solid: the headwall, its wings, and its lintel over the line stand `wall` high;
 * what shows of the way in (a cutting) lies at `floor`, with the line's rails `rail` over it. The
 * cap's joints are cut `joint` into it.
 */
export const tunnel = { wall: 5, floor: 0.3, rail: 0.7, joint: 0.3 } as const;

/**
 * A crater's rim of thrown earth, by its size in tiles (1, 2, 3): the crest stands this high over
 * the ground. The bowl falls from the crest, in over `wall` (a crater's wall is `1 + size / 2`
 * wider than its rim) to a floor level with the ground, and out over the rim's own width to the
 * ground beyond. A bigger crater is a deeper hole, so its rim is higher.
 */
export const crater = { crest: { 1: 0.6, 2: 0.9, 3: 1.2 } } as const;

/** A swept mine's lid: a low disc, rounded at its edge, with its firing button; a burnt-out one lies lower. */
export const mine = { lid: 0.9, edge: 0.4, button: 1.3, dud: 0.6 } as const;

/**
 * A concrete tooth of a tank trap, 5 px across, stepping up by square rings (`rings`, from the
 * outside in) to its peak: a low solid tooth, a little taller than life. A chipped one has its
 * flecks `chip` lower. One knocked down lies in pieces `rubble` high.
 */
export const tankTrap = { rings: [1.2, 2.3, 3], chip: 0.6, rubble: 0.7 } as const;

/**
 * The bunker: a thick low drum, `edge` high at its rim, rounded up to a flat roof `top` with a
 * hatch `hatch` over it, its firing slit cut `slit` into the front; a berm of dug earth `berm` round
 * it. Damaged: pits cut `pit` deep and a patch broken down to `broken`. Blown open: slabs tipped,
 * `slab` at the pit's edge to `slabTip` out. Crushed: chips at `chip`.
 */
export const bunker = { edge: 1.2, top: 4.5, hatch: 5.2, slit: 0.7, berm: 0.4, pit: 0.7, broken: 2.2, slab: 0.5, slabTip: 1.6, chip: 0.3 } as const;

/**
 * A burnt-out vehicle: its hull `hull` high, its tracks along two sides `track`, a turret ring
 * `ring` high round an empty well `well`, scorch lying level. Holed: a hole cut `holed`. Cut apart:
 * plates lying tipped from `plate` to `plateTip`, a track run `run`. Crushed: scrap at `crushed`.
 */
export const wreck = { hull: 2.2, track: 1.6, ring: 2.9, well: 1.2, holed: 1.0, plate: 0.8, plateTip: 1.5, run: 0.7, crushed: 0.3 } as const;

/** The poured pad a storage tank stands on, and the packed earth round a wellhead (its oil stain lower). */
export const pad = { tank: 0.4, derrick: 0.2, oil: 0.1 } as const;

/**
 * A storage tank: a wide drum, its lid `lid` high and a rolled rim `rim` round it, the edge itself
 * `edge`, the hatch `hatch` over the lid, the hazard band a hair proud. Holed: the lid open to `holed`.
 */
export const storageTank = { lid: 6, rim: 6.3, edge: 5, hatch: 6.6, band: 0.1, holed: 2.5 } as const;

/**
 * An oil derrick, a tall thin tower of open lattice: four legs rising on the diagonals from `foot`
 * at its corners to the crown at `top`, tied round at `tie`, the crown block `crown` over open air
 * (down to `under`, under the crown only, so light passes between the legs). Bent: its crown lower,
 * at `bentTop`. Beside it the pumpjack's walking beam `beam` and its head `head`.
 */
export const derrick = { foot: 1.5, top: 17, bentTop: 13, tie: 6, crown: 18, bentCrown: 14, under: 15, beam: 3, head: 4.2 } as const;
