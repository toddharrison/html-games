import { behemoth } from './behemoth';

/**
 * The enemy's troops: how tall each part stands, in game pixels above the ground. Each group here
 * joins the one `HEIGHTS` (render/lit/heights.ts). Soldiers and other small things stand half as
 * tall again as life, as stage 1's soldier of the infantry squad does (heights/enemies.ts
 * `infantry`: shoulders 3.9, helmet 5.4); the figures here stand as that one does.
 */

/** A soldier on foot as every team but the squad has him: shoulders round the edge (lower at the corners), the helmet in the middle. */
export const soldier = { shoulders: 3.9, corner: 3, helmet: 5.4 } as const;

/** The rifleman: shoulders, tunic and helmet, the rifle held out ahead of him at chest height, its stock at his shoulder. Fallen, he lies on his side. */
export const rifleman = { shoulders: 3.6, arm: 3.2, tunic: 4.5, helmet: 5.4, rifle: 4.6, stock: 4.4, fallen: 1.5, fallenTunic: 1.9, fallenHelmet: 2.4, fallenRifle: 1.1 } as const;

/** A skier in a smock: skis flat on the snow, the smock's edge and its top, the helmet, the pack behind, the rocket tube over a shoulder. */
export const skiTroops = { ski: 0.8, tip: 1.1, smockEdge: 3.2, smock: 3.9, helmet: 5.2, pack: 4.2, tube: 4.8 } as const;

/**
 * The heavy weapons team's launcher: a long pale tube on a tripod (the tube's two outer rows lower
 * than its crown, so it is round), the sight box on top, the lens at its muzzle, the mount under it.
 */
export const weaponsTeam = { legHigh: 3.4, legLow: 2.2, mount: 3.8, tubeEdge: 4.2, tube: 5.2, sight: 6, sightTop: 6.3, lens: 5.4 } as const;

/**
 * A sapper team: the charge's case (its edge, its stripes, its lamp), the shield's plate (a wall
 * standing on end), and a rope. `deck` and `side` are what a figure only ever seen on the hull
 * stands on, added to its own height (a part on a vehicle is given over the ground): the Class II's
 * deck, and the skirt and tracks a team climbing it stands against.
 */
export const sappers = { caseEdge: 3.4, case: 3.9, lamp: 4.2, plateEdge: 5, plate: 5.6, rope: 1.2, deck: behemoth.deck, side: behemoth.track, ruin: 0.7 } as const;

/**
 * A jump trooper in powered armor, bigger and heavier than a squad's soldier: the pack on his back,
 * the armor's edge and its top, the helmet and visor, the rocket tube along a shoulder. In the air
 * the whole figure stands `air` higher with open air under it (a leap's top, clear of a hull's
 * deck), and the flames out of its nozzles are a thin sheet just under the pack.
 */
export const jumpTrooper = { packEdge: 5.4, pack: 6.4, armorEdge: 5, armor: 6, camber: 0.15, helmet: 7.2, visor: 7, tubeEdge: 5.6, tube: 6.4, air: 10, flame: 1.2 } as const;

/** The trapdoor team: the sand-covered lid lying nearly flush, the rim of the pit, the lid propped open (tilted), the heads and the tube in the pit. */
export const trapdoor = { lidEdge: 0.8, lid: 1.3, pull: 1.8, rim: 1.1, floor: 0.3, propEdge: 2.6, prop: 3.2, heads: 2.6, helmet: 3.6, tubeEdge: 3.4, tube: 3.8, ruinRim: 0.8, ruinFloor: 0.3 } as const;
