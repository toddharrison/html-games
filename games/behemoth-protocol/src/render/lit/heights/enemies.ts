import { LASER_TOWER } from '../../oldPictures/placeholder';

/**
 * The light tank, the infantry squad, the command jeep, and the heavy laser tower: how tall each
 * part stands, in game pixels above the ground. Each group here joins the one `HEIGHTS`
 * (render/lit/heights.ts).
 */

/**
 * The three small things stand half as tall again as life (the user's call, Dec 20, 2026:
 * "slightly exaggerated"), so the light has some form to work on: a light tank at scale would be
 * 5 px to its turret roof, a soldier under 4.
 */
export const lightTank = {
  track: 2.4,
  /** The hull along its middle, and how far its deck falls away to either side. */
  hull: 4.5,
  camber: 0.7,
  /** The sloped front plate at its nose, and the engine deck's grille let into the back. */
  glacis: 3,
  grille: 0.6,
  turretFoot: 5.4,
  turretTop: 7.5,
  gun: 6.3,
} as const;

/** A soldier of the squad: shoulders round the edge (lower at the corners), the helmet in the middle, the rocket tube. */
export const infantry = { shoulders: 3.9, corner: 3, helmet: 5.4, tube: 5 } as const;

export const jeep = {
  wheel: 1.8,
  /** The tub's rim, its floor, and the bonnet at the windscreen and at its nose. */
  rim: 3.3,
  floor: 1.5,
  bonnet: 3.6,
  nose: 2.9,
  windscreen: 4.8,
  crew: 4.7,
  radio: 3.3,
  /** The whip aerial's tip (the lamp), leaning back from the radio. */
  aerial: 9.75,
} as const;

export const laserTower = {
  /** The concrete base's chamfered rim and its top. */
  rim: 1.2,
  base: 2,
  /** The mast's footing on the base. */
  foot: 2.6,
  /** The head's underside, which is where the mast's legs end: open air under the head from here down to whatever stands beneath. */
  under: LASER_TOWER.lift - 5,
  /** The emitter head's drum on top: about as high as the old drawing stood it up the screen. */
  head: LASER_TOWER.lift,
  /** What stands of the mast on a wreck, at most. */
  stump: 4,
} as const;
