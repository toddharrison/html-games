/**
 * The enemy's vehicles: how tall each part stands, in game pixels above the ground. Each group here
 * joins the one `HEIGHTS` (render/lit/heights.ts).
 *
 * Each is written at life (a pixel is about half a metre) and stood `scale` times as tall (SPEC
 * §11.5 "The look": small things a little taller than life, so the light has some form to work
 * on): a vehicle about the light tank's size or smaller half as tall again (`SMALL`), as the light
 * tank is (heights/enemies.ts); the heavy tank, the APC, the hauler, and the Hedgehog a quarter (`MID`); the
 * siege tank and the mobile command post, which are the Behemoth's size, at life (`LIFE`). `scale`
 * is kept in each group, for the tests.
 */

const SMALL = 1.5;
const MID = 1.25;
const LIFE = 1;

/** `life`'s heights stood `scale` times as tall, with `scale` beside them. */
function stood<const T extends Record<string, number>>(scale: number, life: T): { readonly [K in keyof T]: number } & { readonly scale: number } {
  const out: Record<string, number> = { scale };
  for (const [k, v] of Object.entries(life)) out[k] = v * scale;
  return out as { readonly [K in keyof T]: number } & { readonly scale: number };
}

/** A wreck is its body burnt out and slumped to `ruin` of its height, its turret gone. */
export const vehicleWreck = { ruin: 0.7 } as const;

/** The heavy tank: wide tracks under side skirts, a slab hull (its sloped front plate down to `glacis`, the engine deck's grille let in), a boxy cast turret, its cupola hatch, the long gun and its brake. */
export const heavyTank = stood(MID, { track: 2.2, skirt: 2.9, hull: 3.8, camber: 0.3, glacis: 2.8, grille: 0.4, turretFoot: 4.8, turretTop: 6.4, hatch: 6.6, gun: 5.4, brake: 5.6 });

/**
 * The APC: tracks, a high flat-topped box (its nose plate down to `nose`), grab rails, the rear door;
 * the ramp let down from `hinge` to the ground and the troop bay's floor seen through the open back;
 * the small autocannon turret. Riders stand on `deck` (render/views/unitViews.ts), and so does its
 * point-defense gun.
 */
export const apc = stood(MID, { track: 2.2, deck: 4.4, nose: 3.2, rail: 4.8, door: 3.9, hinge: 1, ramp: 0.2, bay: 1.2, turretFoot: 5, turretTop: 6.2, gun: 5.6 });

/** The missile launcher: a wheeled truck (tyre tops, the flatbed, the cab and its windscreen sloping to its front) and the launcher box on the bed, its tubes' mouths let in. */
export const missileLauncher = stood(SMALL, { wheel: 2.2, bed: 2.4, cab: 4.4, windscreen: 3.8, boxEdge: 4.8, box: 5.2, mouth: 4.7 });

/** The mobile radar: the truck as the launcher's, the mast's ring on the bed, the jammer's radome and whip aerial at the tail; the dish on its mast (the hub and feed arm, the dish's rise above it at its middle, the feed horn). */
export const mobileRadar = stood(SMALL, { wheel: 2.2, bed: 2.4, ring: 2.8, cab: 4.4, windscreen: 3.8, radome: 3.4, aerial: 5, hub: 5, dish: 1.6, horn: 5.2 });

/** The scrambler: the truck as the radar's, the emitter's cabinet on the bed behind the mast and the mast's foot amidships; on its short mast the two crossed bars (their lamps at the tips) and the hub they cross at. */
export const scrambler = stood(SMALL, { wheel: 2.2, bed: 2.4, foot: 2.8, cab: 4.4, windscreen: 3.8, cabinet: 3.4, bars: 5, hub: 5.3 });

/**
 * The siege tank, its twin, and the barrage tank (one hull): doubled tracks, a superheavy hull (the
 * glacis down to `glacis` at the nose, the engine deck and its grilles); the main turret (foot,
 * roof, mantlet, the hatches' cupolas), its barrel and the fume extractor and muzzle brake round it;
 * the twin's turret (its bustle) and barrels; the barrage tank's pod on its cradle (the box rising
 * from `podBack` to `podFront` toward its launch face, its ribs and the tubes' mouths); the rear gun.
 */
export const siegeTank = stood(LIFE, {
  track: 3,
  hull: 6,
  camber: 0.4,
  glacis: 4.6,
  deck: 5.6,
  grille: 0.3,
  turretFoot: 7.4,
  turretTop: 9.6,
  mantlet: 9,
  hatch: 9.9,
  barrel: 8.6,
  extractor: 9,
  brake: 8.8,
  bustle: 8.6,
  cradle: 7.4,
  podBack: 8.6,
  podFront: 9.6,
  rib: 0.3,
  face: 10,
  mouth: 9.2,
  auxFoot: 6.2,
  auxTop: 7.4,
  auxGun: 6.8,
});

/** The mobile command post: wide tracks, the hull (glacis, engine deck, grilles) as the siege tank's, the concrete blockhouse on it (its outer edge, parapet, roof), the dish (rim, middle, feed), the two masts with their lamps. */
export const mobilePost = stood(LIFE, { track: 3, hull: 5.4, camber: 0.4, glacis: 4.4, deck: 5, grille: 0.3, edge: 7.6, parapet: 8.4, roof: 8, dishRim: 9.4, dish: 9, feed: 9.8, mast: 12 });

/** The convoy's hauler: tracks, the cargo box (its rim, roof, and corrugated ribs), the armored cab and its windscreen, the gap between them; the jammer's radome and whip aerial on the box. Its point-defense gun stands on `box`. */
export const hauler = stood(MID, { track: 2.2, rim: 5, box: 5.2, rib: 5.4, cab: 4.4, windscreen: 3.9, gap: 3.6, radome: 6.2, aerial: 7 });

/** The mine layer: tracks, the hull, the drum of mines on it, the chute at its tail. */
export const mineLayer = stood(SMALL, { track: 1.6, hull: 3, drum: 3.6, chute: 1.6 });

/** The gun truck: tyre tops, the bed's armored sides and its floor, the cab and windscreen; its gun on the bed, its ring mount on a pedestal and its twin barrels clear of the cab. Its point-defense gun stands on the cab. */
export const gunTruck = stood(SMALL, { wheel: 2.2, side: 2.6, floor: 1.6, cab: 4, windscreen: 3.6, ring: 4.4, guns: 4.2 });

/** The hovercraft: its rubber skirt, the deck (down to `bow` at its front), the stern fans' housings and their hubs; the small gun turret. */
export const hovercraft = stood(SMALL, { skirt: 1.2, deck: 2.2, bow: 1.6, fan: 2.8, hub: 2.4, turretFoot: 2.6, turretTop: 3.4, gun: 3 });

/** The bomb truck: tyre tops, the bed, the cab and windscreen, the bomb drum lying along the bed (its top along its middle), the fuse box on it. */
export const bombTruck = stood(SMALL, { wheel: 2.2, bed: 1.8, cab: 4.2, windscreen: 3.7, drum: 3.6, fuse: 3.8 });

/**
 * The Hedgehog: its tracks, the low deck (its rim bevelled down to `rim`, the front faces lower
 * still, to `glacis`), the squat cupola in its middle and its hatch, the eight sockets round the
 * rim; each mount on its socket (its ring's foot, its domed top), its barrels standing clear over the
 * deck and the cupola, and the autocannon's muzzle brake. Low as it is wide: its deck under the heavy
 * tank's hull, its guns under the heavy tank's turret.
 */
export const hedgehog = stood(MID, { track: 2.2, deck: 3, rim: 2.7, glacis: 2.5, cupola: 3.6, hatch: 3.8, socket: 3.1, mountFoot: 3.5, mountTop: 4.4, guns: 4, brake: 4.1 });

/** The Scorcher: tyre tops, the tub's armoured sides and its open floor, the bonnet and the windscreen, the fuel tank across its tail (round across, its top along its middle); the projector on its swivel (the swivel's foot and domed top, the nozzle clear of the windscreen). */
export const scorcher = stood(SMALL, { wheel: 2.2, side: 2.4, floor: 1.4, bonnet: 2.6, windscreen: 3, tank: 2.8, swivelFoot: 3.2, swivelTop: 3.8, nozzle: 3.5 });

/**
 * The spider walker: its carapace held up on six legs, open air under it down to `under`, its rim
 * and domed top; each leg from its root under the rim up to the knee and down to the foot; the
 * twin-gun turret on top. Its point-defense laser stands on the rim.
 */
export const spiderWalker = stood(SMALL, { under: 2.2, rim: 3, top: 4, root: 3, knee: 3.6, foot: 0.3, turretFoot: 4.4, turretTop: 5, guns: 4.6 });

/** A point-defense mount, standing on nothing (what carries it says how high it rides: render/views/unitViews.ts): its ring and dome, its barrels or lens housing. */
export const pointDefense = stood(SMALL, { ring: 1, dome: 1.6, barrel: 1.3 });

/** A unit's generation bars (render/views/unitViews.ts), standing on nothing (they ride at the unit's height): the dark edge, a bar. */
export const genBars = { edge: 0.4, bar: 0.8 } as const;

/** How high each carrier's point-defense mount rides (render/views/unitViews.ts), by enemy id: on the APC's deck at its front, the hauler's cargo box, the mine layer's hull, the gun truck's cab roof, the walker's rim. */
export const pdRide = { apc: apc.deck, hauler: hauler.box, mineLayer: mineLayer.hull, gunTruck: gunTruck.cab, spiderWalker: spiderWalker.rim } as const;
