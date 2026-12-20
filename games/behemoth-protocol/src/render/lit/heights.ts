import { LASER_TOWER } from '../placeholder';

/**
 * How tall everything in the lit pictures stands, in game pixels above the ground (one game pixel
 * is one unit of the world; the art's scale is about half a metre a pixel). First guesses, to be
 * judged under the light: every picture reads its heights from here, so changing one number here
 * changes that thing everywhere. A part on a vehicle is given as its height over the ground, not
 * over the part under it.
 */
export const HEIGHTS = {
  /** The Class II and its parts. */
  behemoth: {
    /** The track's top run along a pod's outer edge, and how far a link's grouser bar stands proud of it. */
    track: 5,
    link: 0.4,
    /** The armored skirt over the inner part of a pod. */
    skirt: 6,
    /** The hull deck at its edge, along the spine, and at the tip of the prow's wedge. */
    deck: 8,
    spine: 9.5,
    prow: 6.5,
    /** How far the reactor's housing sits below the deck, and a heat-sink fin above it. */
    reactorWell: 1,
    fin: 0.6,
    /** A sensor pod's dome over the deck. */
    pod: 1.4,
    /** How deep a chevron seam or a dent is. */
    seam: 0.3,
    dent: 0.8,
    /** The turret at its foot and on its roof (a chamfer between, `bevel` px wide). */
    turretFoot: 9,
    turretTop: 11.5,
    bevel: 3,
    /**
     * The main gun's barrel along its top, its rings and muzzle brake, and its underside: a tube
     * carried clear of the deck, with open air under it (over the spine a little, over the deck's
     * edge, the prow, and the pods more, and all its height past them).
     */
    barrel: 13,
    ring: 13.5,
    barrelUnder: 11.9,
    /** A weapon mount on the deck: its housing's top, and its gun. */
    mount: 10.5,
    gun: 9.8,
  },
  /**
   * The three small things stand half as tall again as life (the user's call, Dec 20, 2026:
   * "slightly exaggerated"), so the light has some form to work on: a light tank at scale would be
   * 5 px to its turret roof, a soldier under 4.
   */
  lightTank: {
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
  },
  /** A soldier of the squad: shoulders round the edge (lower at the corners), the helmet in the middle, the rocket tube. */
  infantry: { shoulders: 3.9, corner: 3, helmet: 5.4, tube: 5 },
  jeep: {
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
  },
  laserTower: {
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
  },
  trees: {
    /** A crown's top, by kind (a clump is broadleaf). Each crown in a picture varies by up to `vary` either way. */
    broadleaf: 14,
    conifer: 16,
    birch: 12,
    vary: 1.5,
    /** A round crown's edge, as a share of its top. A conifer is a cone, its edge at `coneEdge` of its top. */
    edge: 0.55,
    coneEdge: 0.3,
    /** The leafy roughness over a crown, either way, and how far a pale tuft stands over, and a dark gap between crowns lies under, the leaves round it. */
    leaf: 0.4,
    tuft: 0.5,
    gap: 1.2,
    /** A burnt wood's crowns, as a share of a whole one's. */
    burnt: 0.7,
    /** A tree run over: its crown crushed flat on the ground, and its trunk lying. */
    crushed: 1.4,
    log: 1.2,
  },
  rock: {
    /** A stone's foot, where its sides come down to. */
    edge: 1.5,
    /** How steeply a stone's sides slope in from the foot, the gentlest and the steepest (rise per pixel). */
    slope: [0.16, 0.3],
    /** How steeply a stone's top faces fall from their ridge. */
    tilt: 0.07,
    /** How deep a seam is cut. */
    seam: 0.3,
    /** A stone of a broken boulder's rubble, the tallest and the least. */
    stone: 1.4,
    pebble: 0.8,
  },
  building: {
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
  },
} as const;
