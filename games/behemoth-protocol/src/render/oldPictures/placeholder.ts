import type Phaser from 'phaser';
import type { TrailerAddon } from '../../content/addons';
import type { EnemyId } from '../../content/enemies';
import { Rng } from '../../sim/rng';
import { canvasTexture, type Painter } from '../painter';
import { PAL } from '../palette';
import { makeMapIcons } from './mapArt';

export { CLUMP, TILE } from './tileArt';

/**
 * The tables of the game's pictures (SPEC §11.1): every unit's, part's, and mount's size, pivot, and
 * texture keys, which the views place them by and the lit pictures (render/lit/) are drawn to; and
 * the painters of the pictures that have no lit picture, called once at boot (`generatePlaceholderArt`).
 * Every other picture is a lit one, put in its texture by the light pilot (render/light/pilot.ts).
 */

/** Behemoth part geometry (texture sizes), shared with the hulls' art and views. */
export const BH = {
  tread: { w: 64, h: 11, frames: 4 },
  /** Outboard tread pods (add-on): a little shorter and narrower than the built-in ones. */
  outerTread: { w: 58, h: 8 },
  /** Ram plow (add-on): a chevron blade over the nose; `x` is its center, forward of hull center. */
  plow: { w: 14, h: 42, x: 27 },
  /** Sponson housing (add-on), under its weapon. */
  sponson: { w: 12, h: 8 },
  /** Blowout panels (add-on): one hinged deck plate either side of the spine, over the magazine. */
  panel: { w: 7, h: 5 },
  /** The ECM suite's radome (add-on): a dome on a collar on the front-left deck, the point defense's mirror. */
  radome: { w: 8, h: 8 },
  /**
   * The tow hitch (with a trailer in tow): a steel A-plate off the hull's rear, between the treads,
   * from under the rear plate back to the pin at the hitch (the hull is shorter than its treads).
   */
  hitch: { w: 7, h: 11 },
  hull: { w: 56, h: 26 },
  turret: { w: 22, h: 18 },
  /** The dorsal ring's turret (add-on): the same shape, smaller. */
  turretDorsal: { w: 18, h: 14 },
  /** The twin turret (add-on): the main turret rebuilt wide enough for two guns side by side. */
  turretTwin: { w: 24, h: 24 },
  barrel: { w: 26, h: 6 },
  /** Lateral offset of each tread's center from the hull centerline. */
  treadOffset: 14.5,
  /** Barrel root, forward of the turret pivot. */
  barrelRoot: 3,
  /** Chevron facet seams across the hull (texture x at the spine). The outer two bound the plates. */
  seams: [18, 28, 38] as const,
  /** Length of barrel left on a destroyed turret, and where its heat glow starts. */
  barrelStub: 13,
  barrelHeatFrom: 6,
};

/**
 * Trailer part geometry (texture sizes), shared with its view. The body's length runs along the
 * tow (+x forward, like the hull); the tread pods sit either side of it.
 */
export const TR = {
  /** How wide the bed and a tread pod are across the tow; their lengths follow the trailer's (`trailerArt`). */
  body: { h: 18 },
  tread: { h: 5 },
  /** Lateral offset of each tread pod's center from the trailer's centerline. */
  treadOffset: 10.5,
  /** Tow bar, from the trailer's front to the hitch. */
  bar: { w: 9, h: 3 },
  /** A module in its bay, seen from above. */
  module: { w: 11, h: 12 },
};

/** A trailer's own textures, sized to its length: the bed (with a `_stub` for its wreck) and a tread pod's sheet. */
export function trailerArt(def: TrailerAddon): { body: string; tread: string; bodyW: number; treadW: number } {
  return { body: `tr_body_${def.id}`, tread: `tr_tread_${def.id}`, bodyW: def.length - 4, treadW: def.length - 2 };
}

/** Drone texture size (square, per frame): repair drones, sentinels, hunters. */
export const DRONE = { size: 9 };

/**
 * Paints the pictures that have no lit picture, once at boot: two old pictures still drawn, the sector
 * map's icons (render/oldPictures/mapArt.ts) and the patrol boat and the gunboat, and the pictures a lit
 * battle leaves as they are on purpose (render/lit/exempt.ts, and each family's `exempt`): the effects,
 * rounds, marks, and stains (`makeFx`), the reactor's glow, the drones' painted shadow, and the missile's
 * empty heat mask. A hull's own are its art's (`HullArt.textures`); every other texture the boot makes
 * is made by the light pilot for its lit picture (render/light/pilot.ts `unmade`).
 */
export function generatePlaceholderArt(scene: Phaser.Scene): void {
  makeMapIcons(scene);
  // The reactor's glow: a light, drawn over the light.
  canvasTexture(scene, 'bh_glow', 9, 9, (p) => {
    p.disc(4.5, 4.5, 4.5, PAL.glowDim);
    p.disc(4.5, 4.5, 3.2, PAL.glow);
    p.disc(4.5, 4.5, 1.6, PAL.glowHot);
  });
  // A drone's painted shadow, drawn where the light is not worked (render/views/droneView.ts).
  canvasTexture(scene, 'drone_shadow', 5, 5, (p) => p.disc(2.5, 2.5, 2.2, PAL.outline));
  // A main gun that never glows with heat (the missile's: its heat starts past its barrel's end) has an empty heat mask, which its gun rig draws.
  for (const barrel of Object.values(TURRET_BARREL)) if (barrel && barrel.heatFrom >= barrel.w) canvasTexture(scene, `${barrel.key}_heat`, barrel.w, barrel.h, () => {});
  makePatrolBoat(scene);
  makeGunboat(scene);
  makeFx(scene);
}

// ---------------------------------------------------------------------------------------------
// The Behemoth's shared parts: independent component sprites (SPEC §11.2), all drawn facing +x.

/**
 * Thrown track (`bh_track_trail_a`/`_b`, `bh_track_curl_a`/`_b`: two shapes of each, so the sides
 * don't mirror each other): sizes, and where each meets its pod (texture pixel).
 */
export const THROWN = {
  /** The run that came off the back: trailing behind the pod and splaying out from the hull. */
  trail: { w: 28, h: 16, at: { x: 27, y: 12 } },
  /** The end sprung off the front idler, curling out to the side. */
  curl: { w: 10, h: 12, at: { x: 0, y: 9 } },
  /**
   * Shed while the hull drives on: the track runs off the wheels and is left lying on the ground
   * behind, `length` × the pod's length of it, a `bh_track_laid` section every `step` px, wandering
   * up to `wander` px either side of the way the sprocket went, broken apart at `breakAt` of the way.
   */
  shed: { length: 1.5, step: 3, wander: 1.5, breakAt: 0.45 },
};

/**
 * Weapon mount sprites, keyed `wpn_<weaponId>`, drawn facing +x. `pivotX` is the mount pivot
 * (fraction of the width) the sprite rotates around.
 */
export const MOUNT_ART: Record<string, MountArt> = {
  autocannon: { w: 12, h: 6, pivotX: 2.5 / 12, stubKeep: 8, heatFrom: 6 },
  apGuns: { w: 9, h: 5, pivotX: 2 / 9, stubKeep: 5, heatFrom: 4 },
  missileRack: { w: 9, h: 16, pivotX: 0.5, stubHoles: 0.12 },
  pdLaser: { w: 6, h: 6, pivotX: 0.5 },
  rotaryGun: { w: 13, h: 7, pivotX: 2.5 / 13, stubKeep: 7, heatFrom: 7 },
  flakCannon: { w: 12, h: 7, pivotX: 2.5 / 12, stubKeep: 7, heatFrom: 7 },
  mortar: { w: 10, h: 8, pivotX: 0.4, stubHoles: 0.15 },
  bunkerBuster: { w: 11, h: 14, pivotX: 0.5, stubHoles: 0.12 },
  pdGuns: { w: 7, h: 5, pivotX: 0.4 },
  pulseLaser: { w: 8, h: 5, pivotX: 2.5 / 8 },
  beamLaser: { w: 14, h: 6, pivotX: 2.5 / 14, stubKeep: 8, heatFrom: 8 },
  plasmaThrower: { w: 13, h: 8, pivotX: 3.5 / 13, stubKeep: 8, heatFrom: 8 },
  swarmPod: { w: 11, h: 12, pivotX: 0.5, stubHoles: 0.15 },
  empEmitter: { w: 10, h: 10, pivotX: 0.5, stubHoles: 0.1 },
  flamethrower: { w: 14, h: 7, pivotX: 3.5 / 14, stubKeep: 9, heatFrom: 9 },
  coilgun: { w: 15, h: 6, pivotX: 2.5 / 15, stubKeep: 8, heatFrom: 9 },
  teslaCoil: { w: 8, h: 7, pivotX: 0.4, stubHoles: 0.1 },
  rocketArtillery: { w: 12, h: 13, pivotX: 0.5, stubHoles: 0.15 },
  thermobaric: { w: 13, h: 8, pivotX: 3.5 / 13, stubKeep: 8, heatFrom: 9 },
};

/** Turret texture per ring id (each has a `_stub` variant); rings not listed use the main one. */
export const TURRET_ART: Partial<Record<string, string>> = { main: 'bh_turret', dorsal: 'bh_turret_dorsal' };

/**
 * Turret barrels, keyed by the main gun on the turret (each has `_stub` and `_heat` variants).
 * The turret only takes L weapons, which are all main guns.
 */
export const TURRET_BARREL: Partial<Record<string, { key: string; w: number; h: number; stub: number; heatFrom: number }>> = {
  heavyCannon: { key: 'bh_barrel', w: BH.barrel.w, h: BH.barrel.h, stub: BH.barrelStub, heatFrom: BH.barrelHeatFrom },
  titanCannon: { key: 'bh_barrel_titan', w: 32, h: 8, stub: 14, heatFrom: 8 },
  siegeHowitzer: { key: 'bh_barrel_howitzer', w: 22, h: 8, stub: 10, heatFrom: 8 },
  heavyLaser: { key: 'bh_barrel_laser', w: 28, h: 6, stub: 12, heatFrom: 12 },
  railgun: { key: 'bh_barrel_rail', w: 30, h: 7, stub: 12, heatFrom: 14 },
  arcProjector: { key: 'bh_barrel_arc', w: 24, h: 8, stub: 10, heatFrom: 12 },
  ballisticMissile: { key: 'bh_barrel_ballistic', w: 22, h: 10, stub: 9, heatFrom: 22 },
};

interface MountArt {
  w: number;
  h: number;
  pivotX: number;
  /** A destroyed mount (`wpn_<id>_stub`) breaks off past this x; missing = charred whole. */
  stubKeep?: number;
  /** Share of a destroyed mount's pixels blown away. */
  stubHoles?: number;
  /** Barrel glows with heat (`wpn_<id>_heat`) from this x on; missing = doesn't glow. */
  heatFrom?: number;
}

// ---------------------------------------------------------------------------------------------
// Light tank

/** Light tank geometry (texture sizes), shared with the unit views. */
export const LT = {
  body: { w: 16, h: 11 },
  turret: { w: 13, h: 6 },
  /** Turret pivot within the turret texture. */
  pivotX: 3.5,
};

// ---------------------------------------------------------------------------------------------
// Siege tank (mini-boss): a superheavy hull on doubled tracks, a huge main turret on the center,
// and a small twin-gun turret on the rear deck.

export const SIEGE = {
  body: { w: 32, h: 24 },
  turret: { w: 32, h: 13 },
  pivotX: 10,
  aux: { w: 12, h: 7, pivotX: 4 },
  /** The twin siege tank's turret: its barrels' muzzles 20 ahead of the pivot, as the siege tank's is. */
  twin: { w: 32, h: 16, pivotX: 10 },
  /** The barrage tank's launch pod, in place of the main turret. */
  pod: { w: 18, h: 12, pivotX: 8 },
};

// ---------------------------------------------------------------------------------------------
// Heavy tank: wide tracks, side skirts, big turret with a long gun

export const HT = {
  body: { w: 20, h: 14 },
  turret: { w: 20, h: 9 },
  pivotX: 6.5,
};

// ---------------------------------------------------------------------------------------------
// Hedgehog (SPEC §7): a low, wide tracked hull with no main gun, an eight-sided deck as broad as it
// is long over short tracks, a squat cupola in its middle, and eight small gun mounts standing up
// round its rim like spines, each turning in its own socket: twin guns and autocannons by turns.

export const HEDGEHOG = {
  body: { w: 24, h: 24 },
  /** A twin gun's mount (`truckGun`): two short barrels, their muzzles 5 ahead of the pivot. */
  twin: { w: 8, h: 5, pivotX: 2.5 },
  /** An autocannon's mount (`apcAutocannon`): one longer barrel with a muzzle brake, its muzzle 7 ahead of the pivot. */
  auto: { w: 10, h: 5, pivotX: 2.5 },
  /** The mounts round its rim, in `EnemyDef.turrets` order (hull space: x forward, y to the right), from the front round to the right. */
  mounts: [
    { x: 9, y: 0, gun: 'twin' },
    { x: 6.5, y: 6.5, gun: 'auto' },
    { x: 0, y: 9, gun: 'twin' },
    { x: -6.5, y: 6.5, gun: 'auto' },
    { x: -9, y: 0, gun: 'twin' },
    { x: -6.5, y: -6.5, gun: 'auto' },
    { x: 0, y: -9, gun: 'twin' },
    { x: 6.5, y: -6.5, gun: 'auto' },
  ],
} as const;

/** The Hedgehog's deck: eight-sided, its corners cut back so the tracks show there (texture pixels). */
export function hedgehogDeck(x: number, y: number): boolean {
  const [dx, dy] = [Math.abs(x + 0.5 - HEDGEHOG.body.w / 2), Math.abs(y + 0.5 - HEDGEHOG.body.h / 2)];
  return dx <= 11 && dy <= 10 && dx + dy <= 16;
}

/** A pixel of the deck's outermost ring: a deck pixel with a neighbour off the deck. */
export function hedgehogEdge(x: number, y: number): boolean {
  return hedgehogDeck(x, y) && (!hedgehogDeck(x - 1, y) || !hedgehogDeck(x + 1, y) || !hedgehogDeck(x, y - 1) || !hedgehogDeck(x, y + 1));
}

/** A pixel of the deck's rim, just inside its outline: where the lit picture bevels its faces. */
export function hedgehogRim(x: number, y: number): boolean {
  return hedgehogDeck(x, y) && !hedgehogEdge(x, y) && (hedgehogEdge(x - 1, y) || hedgehogEdge(x + 1, y) || hedgehogEdge(x, y - 1) || hedgehogEdge(x, y + 1));
}

// ---------------------------------------------------------------------------------------------
// Mobile command post (SPEC §7.9): the command post on heavy treads. A superheavy hull a little
// smaller than the siege tank's, wide single tracks, a thick glacis forward (+x) and the engine deck
// at the back, which it shows as it runs; on top, where a turret would be, the post's concrete
// blockhouse with its dish and two masts with red lights. Unarmed: no turret.

export const MOBILE_POST = { body: { w: 30, h: 22 } };

// ---------------------------------------------------------------------------------------------
// APC (SPEC §7.10): a tracked box the heavy tank's size, a flat deck with grab rails for riders, a
// small autocannon turret forward, and a rear ramp that comes down to unload (`apc_open`). The
// texture is the hull with room behind it for the ramp lowered, and as much in front, so its middle
// is the hull's.

/** The texture (the hull `hull` wide from `x0`, the ramp's reach behind it), and the autocannon turret, its pivot at `pivotX`. */
export const APC_ART = { body: { w: 26, h: 14 }, hull: 20, x0: 3, turret: { w: 12, h: 6 }, pivotX: 3 };

// ---------------------------------------------------------------------------------------------
// Missile launcher: wheeled truck with a traversing launcher box

export const ML = {
  body: { w: 18, h: 10 },
  turret: { w: 11, h: 8 },
  pivotX: 4,
};

// ---------------------------------------------------------------------------------------------
// Mobile radar (SPEC §7.8): a light two-axle truck, unarmed, with a dish on a mast amidships that
// turns on its own (drawn as its turret, `render/views/radarView.ts` turns it), and the convoy hauler's
// jammer at the tail: the same little radome and whip aerial.

/** The truck (its middle is the dish's mast) and the dish, drawn facing +x, its hub at `pivotX`. */
export const RADAR = { body: { w: 18, h: 10 }, dish: { w: 8, h: 13 }, pivotX: 3 };

// ---------------------------------------------------------------------------------------------
// Command jeep (SPEC §7.13): a small open jeep, four wheels at its corners, a flat bonnet forward of a
// windscreen, two officers in its seats, a radio set at the back and its whip aerial leaning back off
// it, a lamp at the tip that blinks (`jeep_lit`, `EnemyArt.blink`). Smaller than a gun truck (13 by 8,
// a gun on its bed) and the radar's truck (18 by 10, its dish wider than the truck), and no gun.

/** The jeep (its body from x 2, the aerial's tip in the corner behind it), facing +x. */
export const JEEP = { w: 14, h: 9 };

// ---------------------------------------------------------------------------------------------
// Scorcher (SPEC §7): a small open car, four wheels at its corners, a fuel tank across its tail in
// the warning yellow, the open fighting space amidships, a windscreen and a bonnet forward; its flame
// projector on a swivel in the middle (drawn as its turret), a blue pilot light at the nozzle's tip.

/** The car, and its projector (the swivel at `pivotX`, the pilot light 5 ahead of it, at `scorcherFlamer`'s muzzle). */
export const SCORCHER = { body: { w: 12, h: 8 }, gun: { w: 8, h: 5, pivotX: 2.5 } };

// ---------------------------------------------------------------------------------------------
// Infantry: a loose squad of soldiers; frames for 1–4 still standing

/** A squad's texture (square), and how many soldiers: a frame for each count still standing (`inf_1` … `inf_4`). */
export const INFANTRY = { size: 14, soldiers: 4 };

/**
 * An infantry regiment's rifleman (SPEC §7.12): one soldier a sprite, in ordinary kit, so a line of
 * sixteen reads as many small figures where a squad is a knot of four: a dark tunic across his
 * shoulders and a plain steel helmet (a squad's figures are bright, their helmets lit), a long rifle
 * held out forward (+x), its stock at his shoulder. `rifle_1` standing (the squad frame for one man
 * left), `rifle_down` fallen, left on the ground where he dies (`EnemyArt.fallen`).
 */
export const RIFLEMAN = { w: 6, h: 4 };

/**
 * Ski troops (SPEC §7.4): three skiers in snow smocks, rust-red helmets and packs so they still read
 * as the enemy on the snow, each on a pair of long skis pointing along the course (+x), a rocket
 * tube over the shoulder. Frames for 1–3 still standing.
 */
export const SKI_TROOPS = { w: 15, h: 14, soldiers: 3 };

/**
 * Heavy weapons team (SPEC §7): a gunner and a loader behind a guided missile launcher on a tripod.
 * The long tube with its lit seeker lens, the sight box, and the splayed legs set it apart from a
 * rifle squad at a glance. Frames for 1–2 still standing (the gunner is the last to fall).
 */
export const WEAPONS_TEAM = { w: 18, h: 14, soldiers: 2 };

/**
 * Sappers (SPEC §7.5): four soldiers. One hauls the heavy charge on his back, a case in warning
 * yellow with a black band, its arming lamp on top: no squad carries anything like it, and it is
 * gone once they have set or laid it. One carries a shield, a pale plate at the texture's front; on
 * the ground the team is turned to the hull while the shield is up (`shieldFacing`), so the plate is
 * between them and it. The two riflemen fall first, then the shield bearer, the carrier last. Drawn
 * facing +x, frames for 1–4 still standing: `sap_N` with the charge, `sapx_N` without it, `sap_set_N`
 * kneeling at a component with the case set down in front of them and its lamp lit, the shield
 * propped beside them, and `sap_climb_N_a`/`_b` climbing a hull's side, in a file along it facing
 * in (+x is the hull), on ropes up to the rail, the two frames a scramble.
 * The charge alone: `sap_charge`, `sap_charge_lit` (its lamp), `sap_charge_dead` (its team gone).
 * How they're used: render/views/sapperView.ts.
 */
const SAPPERS = 4;

/**
 * Jump troops (SPEC §7.7): one soldier in powered armor a sprite, plainly bigger and heavier than a
 * squad's 4×4 figures: broad rust-red armor, a steel helmet with a lit red visor, a jet pack on his
 * back with two nozzles, a pale rocket tube along his right shoulder. Drawn facing +x, the body's
 * middle at `JUMP_TROOPER.cx`, with room behind the pack for the jets' flames: `jt_ground` (jets
 * off), `jt_air_a`/`_b` (flaring, two frames a flicker). His shadow is `jt_ground` filled dark.
 * How they're used: render/views/jumpView.ts.
 */
export const JUMP_TROOPER = { w: 16, h: 9, cx: 9 };

// ---------------------------------------------------------------------------------------------
// Fortress guns (Breach), the convoy (Chase), and hovercraft. Drawn facing +x like the rest.

export const EMP = { body: 22, turret: { w: 22, h: 9 }, pivotX: 7 };
export const TOWER = { body: 18, turret: { w: 15, h: 9 }, pivotX: 5 };
/**
 * The heavy laser tower (SPEC §7.11): an eight-sided concrete base, and the emitter head on a lattice
 * mast `lift` px tall (the head's height under the light, render/lit/heights/enemies.ts), so it stands
 * far above everything round it; drawn from straight above, the head on its base. The head's tip is
 * the weapon's muzzle.
 */
export const LASER_TOWER = { body: 22, turret: { w: 24, h: 11 }, pivotX: 7, lift: 26 };
/** Its emitter's lens and its laser's magenta, and the hot core (`render/views/laserLanes.ts`). */
export const LASER_LIGHT = '#ff4fd8';
export const LASER_HOT = '#ffe0f6';
/** The harmless targeting laser's own red, and its pulses' and strike mark's hot red, so it can't be taken for the beam. */
export const SIGHT_LIGHT = '#ff3434';
export const SIGHT_HOT = '#ffb4a8';
export const BUNKER = { body: 22, turret: { w: 11, h: 9 }, pivotX: 4 };
export const PIT = { body: 22 };
export const HAUL = { body: { w: 24, h: 14 } };
/** Armored train vehicles (SPEC §7.3), drawn nose to +x: sized to `TRAIN_CARS` lengths. */
export const TRAIN_ART = {
  /** `stack`: its smokestack, this far ahead of its middle. */
  engine: { w: 52, h: 22, stack: 10 },
  boxcar: { w: 38, h: 18 },
  railwayGun: { w: 68, h: 20 },
  /** Turrets on the cars, drawn barrel to +x from `pivotX`. */
  gunTurret: { w: 22, h: 10, pivotX: 6 },
  rack: { w: 14, h: 9, pivotX: 5 },
  bigGun: { w: 44, h: 12, pivotX: 9 },
  autoMount: { w: 15, h: 8, pivotX: 5 },
  howitzer: { w: 19, h: 10, pivotX: 7 },
  rocketRack: { w: 15, h: 11, pivotX: 6 },
  caboose: { w: 40, h: 20 },
  /** A shield car's arm and plate (`ENEMIES.trainShieldCar.shield`: reach 22, width 46), drawn as its turret. */
  shieldArm: { w: 29, h: 48, pivotX: 4 },
  /** A laser car's emitter, lens to +x from `pivotX`: the lens is the beam's muzzle (`WEAPONS.carLaser.muzzle`, `w - pivotX`). */
  laserEmitter: { w: 19, h: 10, pivotX: 6 },
  /** An engine's flame projectors (`ENEMIES.trainEngine.turrets`). */
  flamer: { w: 10, h: 7, pivotX: 3 },
  /** A sandbagged nest for a squad on a car's roof: square, this many pixels a side. */
  nest: 14,
};
export const LAYER = { body: { w: 16, h: 11 } };
export const HOVER = { body: { w: 15, h: 11 }, turret: { w: 10, h: 5 }, pivotX: 3 };
export const POST = { body: 26 };
export const BATTERY = { body: 22, turret: { w: 20, h: 9 }, pivotX: 6 };
export const HEDGE_GUN = { body: { w: 14, h: 12 }, turret: { w: 17, h: 7 }, pivotX: 4 };
export const BOMB_TRUCK = { body: { w: 16, h: 10 } };
export const GUN_TRUCK = { body: { w: 13, h: 8 }, turret: { w: 8, h: 4 }, pivotX: 2 };
/** A convoy vehicle's point-defense mount (`pd_mount`): size and pivot. */
export const PD_MOUNT = { w: 7, h: 5, pivotX: 2 };
/** A unit's generation bars (`gen_bars_2`, `gen_bars_3`, SPEC §8.2a): how wide, and how tall with one bar and with two. */
export const GEN_BARS = { w: 6, h: { 2: 3, 3: 5 } } as const;
export const TRAPDOOR = { size: 14 };
/** `gait`: the body frames a stride cycles through, and the world units walked per frame. */
export const WALKER = { body: 20, turret: { w: 13, h: 7 }, pivotX: 4, gait: { frames: ['walker_step_a', 'walker_body', 'walker_step_b', 'walker_body'], stride: 6 } };

/**
 * The patrol boat (SPEC §W4): a slender hull 15 long and 7 across in a frame the hovercraft's size,
 * its middle the frame's middle. `wake`: the foam behind its stern while under way, its own picture
 * (`stride` world units a frame), drawn with its right edge at the stern.
 */
export const BOAT = { body: { w: 15, h: 11 }, turret: { w: 8, h: 5 }, pivotX: 2, wake: { w: 8, h: 11, frames: ['boat_wake_a', 'boat_wake_b'], stride: 5 } };

function makePatrolBoat(scene: Phaser.Scene): void {
  const { w, h } = BOAT.body;
  const mid = (h - 1) / 2;
  /** The hull's rows at each column from the stern (0) to the bow (14): a rounded transom, a long straight run, a pointed bow. */
  const beam = (x: number): [number, number] | null => {
    const half = x === 0 ? 2 : x <= 10 ? 3 : x <= 12 ? 2 : x === 13 ? 1 : x === 14 ? 0 : -1;
    return half < 0 ? null : [mid - half, mid + half];
  };
  const inHull = (x: number, y: number) => {
    const b = beam(x);
    return !!b && y >= b[0] && y <= b[1];
  };
  // `way`: under way, with a bow wave either side of the stem. `dead`: the wreck, burnt, its stern awash (only a broken gunwale shows there).
  const hull = (p: Painter, way: boolean, dead: boolean) => {
    const awash = (x: number) => dead && x <= 3;
    for (let x = 0; x < w; x++) {
      const b = beam(x);
      if (!b) continue;
      for (let y = b[0]; y <= b[1]; y++) {
        const edge = !inHull(x - 1, y) || !inHull(x + 1, y) || !inHull(x, y - 1) || !inHull(x, y + 1);
        if (awash(x)) {
          if (edge && (x + y) % 2 === 0) p.px(x, y, PAL.outline);
          continue;
        }
        const c = edge ? PAL.outline : y === b[0] + 1 ? (dead ? PAL.ashLight : PAL.enemyHi) : y === b[1] - 1 ? (dead ? PAL.hole : PAL.enemyDark) : dead ? PAL.ash : PAL.enemy;
        p.px(x, y, c);
      }
    }
    // The bow's flare, lighter.
    p.rect(12, mid - 1, 1, 3, dead ? PAL.ashLight : PAL.enemyHi);
    if (dead) {
      // The wheelhouse gone; a hole in the foredeck, embers.
      p.rect(4, mid - 1, 2, 3, PAL.hole);
      p.px(10, mid - 1, PAL.hole);
      p.px(5, mid, PAL.ember);
      p.px(9, mid + 1, PAL.ember);
      return;
    }
    // The wheelhouse aft of the gun: a dark roof, its windscreen facing the bow.
    p.rect(1, mid - 2, 5, 5, PAL.outline);
    p.rect(2, mid - 1, 2, 3, PAL.enemyDark);
    p.rect(4, mid - 1, 1, 3, PAL.glassHi);
    if (way) {
      // The bow wave: two lines of foam running back from the stem.
      for (const [x, d] of [[13, 2], [12, 3], [10, 4], [8, 5]] as const) {
        p.px(x, mid - d, PAL.foam);
        p.px(x, mid + d, PAL.foam);
      }
    }
  };
  canvasTexture(scene, 'boat_body', w, h, (p) => hull(p, false, false));
  canvasTexture(scene, 'boat_way', w, h, (p) => hull(p, true, false));
  canvasTexture(scene, 'boat_wreck', w, h, (p) => hull(p, false, true));
  // The wake: the screws' wash churning straight back from the transom, and the two arms of foam
  // spreading from its quarters, broken, the breaks a step further back in the second frame.
  const { w: ww, h: wh } = BOAT.wake;
  BOAT.wake.frames.forEach((key, f) => {
    canvasTexture(scene, key, ww, wh, (p) => {
      const c = (wh - 1) / 2;
      for (let d = 0; d < ww; d++) {
        const x = ww - 1 - d;
        const spread = 2 + Math.floor(d * 0.45);
        if ((d + f) % 3 !== 2) {
          p.px(x, c - spread, PAL.foam);
          p.px(x, c + spread, PAL.foam);
        }
        if (d < 2) {
          p.rect(x, c - 1, 1, 3, PAL.foam);
          p.px(x, c, PAL.steelGlint);
        } else if (d < ww - 1 && (d + f) % 2 === 0) p.px(x, c, PAL.foam);
      }
    });
  });
  // Its gun: a small ring mount on the deck amidships, one barrel along +x over the foredeck.
  canvasTexture(scene, 'boat_turret', BOAT.turret.w, BOAT.turret.h, (p) => {
    const c = BOAT.turret.h / 2;
    p.rect(BOAT.pivotX + 1, Math.floor(c), BOAT.turret.w - BOAT.pivotX - 1, 1, PAL.outline);
    p.px(BOAT.turret.w - 1, Math.floor(c), PAL.steelMid);
    p.disc(BOAT.pivotX, c, 2.2, PAL.outline);
    p.disc(BOAT.pivotX, c, 1.5, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
  });
}

/**
 * The gunboat (SPEC §W4, the river's section 3): a broad armored hull 27 long and 13 across, its
 * middle the frame's middle, a heavy gun's turret on it there. `wake`: as the patrol boat's, broader
 * and churned heavier, a frame for more of the way (it is slow). `sink`: its going down, bigger and
 * slower than the patrol boat's (`EnemyArt.afloat.sink`).
 */
export const GUNBOAT = {
  body: { w: 27, h: 17 },
  turret: { w: 20, h: 11 },
  pivotX: 5.5,
  wake: { w: 12, h: 17, frames: ['gunboat_wake_a', 'gunboat_wake_b'], stride: 8 },
  sink: 1.5,
};

function makeGunboat(scene: Phaser.Scene): void {
  const { w, h } = GUNBOAT.body;
  const mid = (h - 1) / 2;
  /** Half the hull's beam at each column from the stern (0) to the bow (26): a square transom, a long straight run, a long pointed bow. */
  const HALF = [5, ...Array<number>(16).fill(6), 5, 5, 4, 4, 3, 3, 2, 2, 1, 0];
  const inHull = (x: number, y: number) => x >= 0 && x < w && Math.abs(y - mid) <= HALF[x]!;
  // `way`: under way, a heavy bow wave rolling back down both sides. `dead`: the wreck, burnt, its stern awash.
  const hull = (p: Painter, way: boolean, dead: boolean) => {
    const [main, hi, dark] = dead ? [PAL.ash, PAL.ashLight, PAL.hole] : [PAL.enemy, PAL.enemyHi, PAL.enemyDark];
    const awash = (x: number) => dead && x <= 6;
    for (let x = 0; x < w; x++) {
      for (let y = mid - HALF[x]!; y <= mid + HALF[x]!; y++) {
        const edge = !inHull(x - 1, y) || !inHull(x + 1, y) || !inHull(x, y - 1) || !inHull(x, y + 1);
        if (awash(x)) {
          if (edge && (x + y) % 2 === 0) p.px(x, y, PAL.outline);
          continue;
        }
        // The armor belt along each side, a row inboard of the outline; the deck inside it.
        const side = Math.abs(y - mid) === HALF[x]! - 1;
        p.px(x, y, edge ? PAL.outline : side ? (y < mid ? hi : dark) : main);
      }
    }
    // The deck's edge inside the belt: a dark seam from the superstructure to the bow's flare.
    p.rect(10, mid - 4, 7, 1, PAL.outline);
    p.rect(10, mid + 4, 7, 1, PAL.outline);
    // The breakwater on the foredeck: a V of plate pointing at the bow, lit on its forward face.
    for (const [x, d] of [[20, 0], [19, 1], [18, 2], [17, 3]] as const) {
      p.px(x, mid - d, PAL.outline);
      p.px(x, mid + d, PAL.outline);
      p.px(x + 1, mid - d, hi);
      p.px(x + 1, mid + d, hi);
    }
    p.rect(22, mid - 1, 2, 3, hi); // the bow's flare
    // The barbette under the turret, at the middle.
    p.disc(13.5, mid + 0.5, 4.5, PAL.outline);
    if (dead) {
      // The turret blown off its ring: the barbette open, its gun lying across the foredeck. The superstructure burnt out.
      p.disc(13.5, mid + 0.5, 3.3, PAL.hole);
      for (let i = 0; i < 9; i++) p.px(15 + i, mid + 3 - Math.round(i * 0.5), i < 7 ? PAL.outline : PAL.ashLight);
      p.rect(7, mid - 2, 3, 5, PAL.hole);
      for (const [x, y] of [[13, mid], [8, mid + 1], [19, mid - 2], [11, mid + 3]] as const) p.px(x, y, PAL.ember);
      return;
    }
    p.disc(13.5, mid + 0.5, 3.5, dark);
    // The superstructure aft of the gun: an armored bridge, its windows facing the bow, a funnel behind it.
    p.rect(2, mid - 3, 8, 7, PAL.outline);
    p.rect(3, mid - 2, 6, 5, main);
    p.rect(3, mid - 2, 6, 1, hi);
    p.rect(3, mid + 2, 6, 1, dark);
    p.rect(8, mid - 2, 1, 5, PAL.glassHi);
    p.disc(4.5, mid + 0.5, 1.6, PAL.outline);
    p.px(4, mid, PAL.hole);
    p.px(1, mid, PAL.outline); // the ensign staff at the transom
    if (way) {
      // The bow wave: a curl of foam at the stem, and two lines of it rolling back and out down the sides.
      for (const [x, d] of [[26, 1], [25, 2], [24, 3], [23, 4], [22, 5], [21, 6], [19, 7], [17, 8], [15, 8], [12, 8]] as const) {
        p.px(x, mid - d, PAL.foam);
        p.px(x, mid + d, PAL.foam);
      }
      for (const [x, d] of [[20, 6], [18, 7]] as const) {
        p.px(x, mid - d, PAL.steelGlint);
        p.px(x, mid + d, PAL.steelGlint);
      }
    }
  };
  canvasTexture(scene, 'gunboat_body', w, h, (p) => hull(p, false, false));
  canvasTexture(scene, 'gunboat_way', w, h, (p) => hull(p, true, false));
  canvasTexture(scene, 'gunboat_wreck', w, h, (p) => hull(p, false, true));
  // The wake: the twin screws' wash, broad and churning straight back from the transom, and the two
  // arms of foam from its quarters, spreading less than the patrol boat's (it is slow), two pixels thick near the stern.
  const { w: ww, h: wh } = GUNBOAT.wake;
  GUNBOAT.wake.frames.forEach((key, f) => {
    canvasTexture(scene, key, ww, wh, (p) => {
      const c = (wh - 1) / 2;
      for (let d = 0; d < ww; d++) {
        const x = ww - 1 - d;
        const spread = 5 + Math.floor(d * 0.3);
        if ((d + f) % 4 !== 3) {
          for (const s of [-1, 1]) {
            p.px(x, c + s * spread, PAL.foam);
            if (d < 6) p.px(x, c + s * (spread - 1), (d + f) % 2 ? PAL.foam : PAL.steelGlint);
          }
        }
        if (d < 3) {
          p.rect(x, c - 2, 1, 5, PAL.foam);
          p.rect(x, c - 1, 1, 3, PAL.steelGlint);
        } else {
          // The wash breaking up and narrowing as it falls behind, mottled, the mottle moved on a step in the second frame.
          const reach = 2 - Math.floor(d / 5);
          for (let o = -reach; o <= reach; o++) if ((d * 7 + o * 3 + f * 5) % 5 < 2) p.px(x, c + o, PAL.foam);
        }
      }
    });
  });
  // Its gun: a heavy gun in an armored gunhouse, round at the back and squared at its face, the
  // barrel long and thick over the foredeck with a muzzle brake.
  canvasTexture(scene, 'gunboat_turret', GUNBOAT.turret.w, GUNBOAT.turret.h, (p) => {
    const { w: tw, h: th } = GUNBOAT.turret;
    const c = th / 2;
    p.rect(10, c - 1.5, tw - 12, 3, PAL.outline);
    p.rect(10, c - 0.5, tw - 13, 1, PAL.enemyDark);
    p.rect(tw - 3, c - 2.5, 3, 5, PAL.outline);
    p.px(tw - 2, Math.floor(c), PAL.enemyDark);
    p.disc(GUNBOAT.pivotX, c, 5, PAL.outline);
    p.rect(GUNBOAT.pivotX, c - 4.5, 5, 9, PAL.outline);
    p.disc(GUNBOAT.pivotX, c, 4, PAL.enemy, PAL.enemyHi, PAL.enemyDark);
    p.rect(GUNBOAT.pivotX, c - 3.5, 4, 7, PAL.enemy);
    p.rect(GUNBOAT.pivotX, c - 3.5, 4, 1, PAL.enemyHi);
    p.rect(GUNBOAT.pivotX, c + 2.5, 4, 1, PAL.enemyDark);
    p.rect(8.5, c - 2.5, 1, 5, PAL.enemyHi); // the mantlet
    p.disc(GUNBOAT.pivotX - 1, c - 1.5, 1.3, PAL.enemyDark); // the rangefinder's hood and a hatch
    p.px(Math.floor(GUNBOAT.pivotX - 1), Math.floor(c + 2), PAL.enemyDark);
  });
}

/** Texture keys and turret pivots per enemy unit, for the unit views. */
export interface EnemyArt {
  body: string;
  /** Null for units without a separate turret (infantry turn to face their target). */
  turret: { key: string; pivotX: number; w: number } | null;
  /** Ground decal left behind; null = none. */
  wreck: string | null;
  /** A train vehicle (SPEC §7.3): its burnt-out wreck, which the train view draws where it lies (no decal). */
  hulk?: string;
  /** Extra turrets, in `EnemyDef.turrets` order (SPEC §7 siege tank). */
  extra?: { key: string; pivotX: number; w: number }[];
  /**
   * Troops on foot: one frame per soldier still standing (`<prefix>1` … `<prefix><soldiers>`).
   * `faceCourse`: drawn along the way they're moving (skis), not turned toward their target.
   */
  squad?: { prefix: string; soldiers: number; faceCourse?: boolean };
  /** A trapdoor team (SPEC §7.4): its texture with the lid shut, and open (turned to its target). */
  lid?: { shut: string; open: string };
  /** A masked unit (`EnemyDef.masked`): the body it's drawn with while its cover is on, its turrets hidden. */
  masked?: string;
  /** Its point-defense mount (`EnemyDef.pointDefense`), this far forward of the hull's middle; `key` its texture (`pd_mount` if none), `PD_MOUNT`'s size. */
  pd?: { x: number; key?: string };
  /** Legs (SPEC §7.4 spider walker): body frames stepped through as it moves, one per `stride` world units walked. */
  gait?: { frames: readonly string[]; stride: number };
  /** An APC (SPEC §7.10): its body with the rear ramp down, drawn while it unloads. */
  ramp?: string;
  /** Troops who leave a body where they fall (SPEC §7.12 riflemen): its decal. Missing: none (a squad's death is a puff). */
  fallen?: string;
  /** A lamp that blinks (SPEC §7.13 the command jeep's mast): the body with it lit, shown `on` of every `period` s (dark while stunned). */
  blink?: { lit: string; period: number; on: number };
  /**
   * Afloat (SPEC §W4 boats): while under way, its body `way` (a bow wave) and a wake behind it, its
   * frames stepped through one per `stride` world units, drawn from `stern` px behind its middle
   * (render/views/unitViews.ts); dimmed under a bridge's deck; destroyed in deep water it goes down
   * and leaves no wreck (render/effects/eventEffects.ts `unitDown`), its going down `sink` times the
   * patrol boat's (the splash's size, the time it takes, the bubbles; 1 when missing).
   */
  afloat?: { way: string; wake: readonly string[]; stride: number; stern: number; sink?: number };
}

export const ENEMY_ART: Record<EnemyId, EnemyArt> = {
  lightTank: { body: 'lt_body', turret: { key: 'lt_turret', pivotX: LT.pivotX, w: LT.turret.w }, wreck: 'lt_wreck' },
  heavyTank: { body: 'ht_body', turret: { key: 'ht_turret', pivotX: HT.pivotX, w: HT.turret.w }, wreck: 'ht_wreck' },
  // Its ramp-down body while it unloads (`ramp`); riders are drawn on its deck as units (render/views/unitViews.ts).
  apc: { body: 'apc_body', turret: { key: 'apc_turret', pivotX: APC_ART.pivotX, w: APC_ART.turret.w }, wreck: 'apc_wreck', pd: { x: 6 }, ramp: 'apc_open' },
  missileLauncher: { body: 'ml_body', turret: { key: 'ml_turret', pivotX: ML.pivotX, w: ML.turret.w }, wreck: 'ml_wreck' },
  infantry: { body: `inf_${INFANTRY.soldiers}`, turret: null, wreck: null, squad: { prefix: 'inf_', soldiers: INFANTRY.soldiers } },
  // One rifleman a unit: a squad of one, always the one frame; a body where he falls.
  infantryRegiment: { body: 'rifle_1', turret: null, wreck: null, squad: { prefix: 'rifle_', soldiers: 1 }, fallen: 'rifle_down' },
  // Drawn by its state (render/views/sapperView.ts `sapperLook`): its frames are the `sap_` ones.
  sappers: { body: `sap_${SAPPERS}`, turret: null, wreck: null, squad: { prefix: 'sap_', soldiers: SAPPERS, faceCourse: true } },
  // One soldier a sprite, drawn by its height (render/views/jumpView.ts `jumpLook`): its frames are the `jt_` ones.
  jumpTroops: { body: 'jt_ground', turret: null, wreck: null },
  weaponsTeam: { body: `hwt_${WEAPONS_TEAM.soldiers}`, turret: null, wreck: null, squad: { prefix: 'hwt_', soldiers: WEAPONS_TEAM.soldiers } },
  gunEmplacement: { body: 'emp_body', turret: { key: 'emp_turret', pivotX: EMP.pivotX, w: EMP.turret.w }, wreck: 'emp_wreck' },
  howitzerPit: { body: 'pit_body', turret: { key: 'train_howitzer_gun', pivotX: TRAIN_ART.howitzer.pivotX, w: TRAIN_ART.howitzer.w }, wreck: 'pit_wreck' },
  weaponTower: { body: 'tower_body', turret: { key: 'tower_turret', pivotX: TOWER.pivotX, w: TOWER.turret.w }, wreck: 'tower_wreck' },
  laserTower: {
    body: 'laser_body',
    turret: { key: 'laser_turret', pivotX: LASER_TOWER.pivotX, w: LASER_TOWER.turret.w },
    wreck: 'laser_wreck',
  },
  rocketBunker: { body: 'bunker_body', turret: { key: 'bunker_turret', pivotX: BUNKER.pivotX, w: BUNKER.turret.w }, wreck: 'bunker_wreck' },
  hauler: { body: 'haul_body', turret: null, wreck: 'haul_wreck', pd: { x: -2 } },
  // Its dish is drawn as a turret, turned by render/views/radarView.ts `dishTurn` (the sim has no aim for it).
  // Its mast's lamp blinks (`blink`).
  commandJeep: { body: 'jeep_body', turret: null, wreck: 'jeep_wreck', blink: { lit: 'jeep_lit', period: 0.8, on: 0.3 } },
  mobileRadar: { body: 'radar_body', turret: { key: 'radar_dish', pivotX: RADAR.pivotX, w: RADAR.dish.w }, wreck: 'radar_wreck' },
  // Lit pictures only, no old picture behind them (SPEC §7.15; render/lit/vehicles.ts `scramblerBody`, `scramblerMast`):
  // the mast's crossed bars are its turret, 9 px square and turned about their middle by render/views/scramblerView.ts `mastTurn`.
  scrambler: { body: 'scrambler_body', turret: { key: 'scrambler_mast', pivotX: 4.5, w: 9 }, wreck: 'scrambler_wreck' },
  mineLayer: { body: 'layer_body', turret: null, wreck: 'layer_wreck', pd: { x: 1 } },
  gunTruck: { body: 'guntruck_body', turret: { key: 'guntruck_turret', pivotX: GUN_TRUCK.pivotX, w: GUN_TRUCK.turret.w }, wreck: 'guntruck_wreck', pd: { x: 4.5 } },
  hovercraft: { body: 'hover_body', turret: { key: 'hover_turret', pivotX: HOVER.pivotX, w: HOVER.turret.w }, wreck: 'hover_wreck' },
  commandPost: { body: 'post_body', turret: null, wreck: 'post_wreck' },
  mobilePost: { body: 'mpost_body', turret: null, wreck: 'mpost_wreck' },
  siegeTank: {
    body: 'siege_body',
    turret: { key: 'siege_turret', pivotX: SIEGE.pivotX, w: SIEGE.turret.w },
    wreck: 'siege_wreck',
    extra: [{ key: 'siege_aux', pivotX: SIEGE.aux.pivotX, w: SIEGE.aux.w }],
  },
  // The siege tank's hull under each: the twin's one wide turret, its rear deck bare; the barrage
  // tank's launch pod, with the siege tank's rear gun.
  twinSiegeTank: { body: 'siege_body', turret: { key: 'siege_twin_turret', pivotX: SIEGE.twin.pivotX, w: SIEGE.twin.w }, wreck: 'siege_wreck' },
  barrageTank: {
    body: 'siege_body',
    turret: { key: 'siege_pod', pivotX: SIEGE.pod.pivotX, w: SIEGE.pod.w },
    wreck: 'siege_wreck',
    extra: [{ key: 'siege_aux', pivotX: SIEGE.aux.pivotX, w: SIEGE.aux.w }],
  },
  artillery: { body: 'battery_body', turret: { key: 'battery_turret', pivotX: BATTERY.pivotX, w: BATTERY.turret.w }, wreck: 'battery_wreck' },
  bombTruck: { body: 'bombtruck_body', turret: null, wreck: 'bombtruck_wreck' },
  spiderWalker: { body: 'walker_body', turret: { key: 'walker_turret', pivotX: WALKER.pivotX, w: WALKER.turret.w }, wreck: 'walker_wreck', gait: WALKER.gait, pd: { x: -6, key: 'pd_laser_mount' } },
  trapdoorTeam: { body: 'trap_shut', turret: null, wreck: 'trap_wreck', lid: { shut: 'trap_shut', open: 'trap_open' } },
  skiTroops: { body: `ski_${SKI_TROOPS.soldiers}`, turret: null, wreck: null, squad: { prefix: 'ski_', soldiers: SKI_TROOPS.soldiers, faceCourse: true } },
  trainEngine: {
    body: 'train_engine',
    turret: null,
    wreck: null,
    hulk: 'train_engine_hulk',
    extra: [
      { key: 'train_flamer', pivotX: TRAIN_ART.flamer.pivotX, w: TRAIN_ART.flamer.w },
      { key: 'train_flamer', pivotX: TRAIN_ART.flamer.pivotX, w: TRAIN_ART.flamer.w },
    ],
  },
  trainAmbushCar: {
    body: 'train_ambush',
    turret: { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
    wreck: null,
    hulk: 'train_ambush_hulk',
    masked: 'train_boxcar',
    extra: [
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
    ],
  },
  trainBoxcar: { body: 'train_boxcar', turret: null, wreck: null, hulk: 'train_boxcar_hulk' },
  trainRailwayGun: {
    body: 'train_railgun',
    turret: { key: 'train_biggun', pivotX: TRAIN_ART.bigGun.pivotX, w: TRAIN_ART.bigGun.w },
    wreck: null,
    hulk: 'train_railgun_hulk',
  },
  trainGunCar: { body: 'train_gun', turret: { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w }, wreck: null, hulk: 'train_gun_hulk' },
  trainTwinGunCar: {
    body: 'train_twin',
    turret: null,
    wreck: null,
    hulk: 'train_twin_hulk',
    extra: [
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
    ],
  },
  trainAutocannonCar: { body: 'train_auto', turret: { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w }, wreck: null, hulk: 'train_auto_hulk' },
  trainHowitzerCar: { body: 'train_howitzer', turret: { key: 'train_howitzer_gun', pivotX: TRAIN_ART.howitzer.pivotX, w: TRAIN_ART.howitzer.w }, wreck: null, hulk: 'train_howitzer_hulk' },
  trainRocketCar: { body: 'train_rockets', turret: { key: 'train_rocket_rack', pivotX: TRAIN_ART.rocketRack.pivotX, w: TRAIN_ART.rocketRack.w }, wreck: null, hulk: 'train_rockets_hulk' },
  trainShieldCar: { body: 'train_shield', turret: { key: 'train_shield_arm', pivotX: TRAIN_ART.shieldArm.pivotX, w: TRAIN_ART.shieldArm.w }, wreck: null, hulk: 'train_shield_hulk' },
  trainCaboose: {
    body: 'train_caboose',
    turret: { key: 'train_rocket_rack', pivotX: TRAIN_ART.rocketRack.pivotX, w: TRAIN_ART.rocketRack.w },
    wreck: null,
    hulk: 'train_caboose_hulk',
    extra: [
      { key: 'train_gun_turret', pivotX: TRAIN_ART.gunTurret.pivotX, w: TRAIN_ART.gunTurret.w },
      { key: 'train_auto_mount', pivotX: TRAIN_ART.autoMount.pivotX, w: TRAIN_ART.autoMount.w },
    ],
  },
  trainMissileCar: { body: 'train_missile', turret: { key: 'train_rack', pivotX: TRAIN_ART.rack.pivotX, w: TRAIN_ART.rack.w }, wreck: null, hulk: 'train_missile_hulk' },
  trainLaserCar: { body: 'train_laser', turret: { key: 'train_laser_emitter', pivotX: TRAIN_ART.laserEmitter.pivotX, w: TRAIN_ART.laserEmitter.w }, wreck: null, hulk: 'train_laser_hulk' },
  trainTroopCar: { body: 'train_troop', turret: null, wreck: null, hulk: 'train_troop_hulk' },
  trainMineCar: { body: 'train_mines', turret: null, wreck: null, hulk: 'train_mines_hulk' },
  trainAmmoCar: { body: 'train_ammo', turret: null, wreck: null, hulk: 'train_ammo_hulk' },
  hedgeGun: { body: 'hedgegun_body', turret: { key: 'hedgegun_turret', pivotX: HEDGE_GUN.pivotX, w: HEDGE_GUN.turret.w }, wreck: 'hedgegun_wreck' },
  patrolBoat: {
    body: 'boat_body',
    turret: { key: 'boat_turret', pivotX: BOAT.pivotX, w: BOAT.turret.w },
    wreck: 'boat_wreck',
    afloat: { way: 'boat_way', wake: BOAT.wake.frames, stride: BOAT.wake.stride, stern: BOAT.body.w / 2 },
  },
  gunboat: {
    body: 'gunboat_body',
    turret: { key: 'gunboat_turret', pivotX: GUNBOAT.pivotX, w: GUNBOAT.turret.w },
    wreck: 'gunboat_wreck',
    afloat: { way: 'gunboat_way', wake: GUNBOAT.wake.frames, stride: GUNBOAT.wake.stride, stern: GUNBOAT.body.w / 2, sink: GUNBOAT.sink },
  },
  // No main gun: its eight mounts are its extra turrets, a twin gun's or an autocannon's at each.
  hedgehog: {
    body: 'hedgehog_body',
    turret: null,
    wreck: 'hedgehog_wreck',
    extra: HEDGEHOG.mounts.map((m) => ({ key: `hedgehog_${m.gun}`, pivotX: HEDGEHOG[m.gun].pivotX, w: HEDGEHOG[m.gun].w })),
  },
  scorcher: { body: 'scorcher_body', turret: { key: 'scorcher_gun', pivotX: SCORCHER.gun.pivotX, w: SCORCHER.gun.w }, wreck: 'scorcher_wreck' },
};

// ---------------------------------------------------------------------------------------------
// Effects, projectiles, UI bits

function makeFx(scene: Phaser.Scene): void {
  canvasTexture(scene, 'px', 1, 1, (p) => p.rect(0, 0, 1, 1, PAL.white));
  canvasTexture(scene, 'px2', 2, 2, (p) => p.rect(0, 0, 2, 2, PAL.white));
  canvasTexture(scene, 'px3', 3, 3, (p) => p.rect(0, 0, 3, 3, PAL.white));
  canvasTexture(scene, 'puff', 5, 5, (p) => {
    p.rect(1, 0, 3, 5, PAL.white);
    p.rect(0, 1, 5, 3, PAL.white);
  });
  canvasTexture(scene, 'shell', 5, 2, (p) => {
    p.rect(0, 0, 5, 2, PAL.shellPlayer);
    p.rect(3, 0, 2, 2, PAL.white);
  });
  canvasTexture(scene, 'eshell', 3, 3, (p) => {
    p.rect(1, 0, 1, 3, PAL.shellEnemy);
    p.rect(0, 1, 3, 1, PAL.shellEnemy);
    p.px(1, 1, PAL.amberHot);
  });
  // Plasma glob: a hot violet blob.
  canvasTexture(scene, 'plasma', 5, 5, (p) => {
    p.disc(2.5, 2.5, 2.5, PAL.plasma);
    p.disc(2.5, 2.5, 1.4, PAL.plasmaHot);
  });
  // Plasma pools: ragged violet puddles, two frames to flicker between (drawn 24 px across).
  for (let f = 0; f < 2; f++) {
    const rng = new Rng(70 + f);
    const edge = Array.from({ length: 16 }, () => rng.range(0.78, 1));
    canvasTexture(scene, `plasma_pool${f}`, 24, 24, (p) => {
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          const dx = x + 0.5 - 12;
          const dy = y + 0.5 - 12;
          const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
          const r = Math.hypot(dx, dy) / (12 * edge[Math.floor(a * 16)]!);
          if (r > 1) continue;
          const speck = rng.chance(0.12);
          p.px(x, y, r < 0.4 ? (speck ? PAL.plasma : PAL.plasmaHot) : r < 0.75 ? (speck ? PAL.plasmaHot : PAL.plasma) : PAL.plasmaDim);
        }
      }
    });
  }
  // Oil slicks (`sim/spills.ts`): ragged black puddles with a sheen on them (drawn 24 px across).
  for (let f = 0; f < 2; f++) {
    const rng = new Rng(90 + f);
    const edge = Array.from({ length: 12 }, () => rng.range(0.7, 1));
    canvasTexture(scene, `oil_spill${f}`, 24, 24, (p) => {
      for (let y = 0; y < 24; y++) {
        for (let x = 0; x < 24; x++) {
          const dx = x + 0.5 - 12;
          const dy = y + 0.5 - 12;
          const a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
          const r = Math.hypot(dx, dy) / (12 * edge[Math.floor(a * 12)]!);
          if (r > 1) continue;
          const sheen = r > 0.35 && r < 0.8 && rng.chance(0.14);
          p.px(x, y, sheen ? rng.pick([PAL.plasmaDim, PAL.glowDim, PAL.steel]) : r < 0.85 ? PAL.outline : PAL.hole);
        }
      }
    });
  }
  canvasTexture(scene, 'bullet', 3, 1, (p) => {
    p.rect(0, 0, 3, 1, PAL.shellPlayer);
    p.px(2, 0, PAL.white);
  });
  // A rifleman's round (SPEC §7.12): a tracer, longer and hotter than the pale bullet, so a line's fire reads over the ground.
  canvasTexture(scene, 'rifleRound', 4, 1, (p) => {
    p.rect(0, 0, 2, 1, PAL.amber);
    p.px(2, 0, PAL.amberHot);
    p.px(3, 0, PAL.white);
  });
  canvasTexture(scene, 'missile', 6, 3, (p) => {
    p.rect(1, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 4, 1, PAL.steelGlint);
    p.px(5, 1, PAL.amber);
    p.px(0, 1, PAL.amberHot);
  });
  // An artillery rocket: a thin dart with a hot motor.
  canvasTexture(scene, 'rocket', 5, 2, (p) => {
    p.rect(1, 0, 4, 2, PAL.outline);
    p.rect(1, 0, 3, 1, PAL.steelHi);
    p.px(4, 1, PAL.enemy);
    p.px(0, 0, PAL.amberHot);
  });
  // A ballistic missile: big, white, red-nosed.
  canvasTexture(scene, 'ballistic', 10, 4, (p) => {
    p.rect(1, 0, 8, 4, PAL.outline);
    p.rect(2, 1, 6, 2, PAL.tankWhite);
    p.rect(2, 1, 6, 1, PAL.white);
    p.rect(8, 1, 2, 2, PAL.enemy);
    p.px(0, 1, PAL.amberHot);
    p.px(0, 2, PAL.amber);
  });
  // The Monolith's heavy rocket: half as long again as the BFR, dark and blunt, red-banded, fins at the tail.
  canvasTexture(scene, 'heavyRocket', 20, 8, (p) => {
    p.rect(1, 1, 18, 6, PAL.outline);
    p.rect(1, 0, 4, 8, PAL.outline);
    p.rect(2, 2, 15, 4, PAL.steelDark);
    p.rect(2, 2, 15, 2, PAL.steel);
    p.rect(8, 2, 3, 4, PAL.enemy);
    p.rect(16, 2, 3, 4, PAL.enemyHi);
    p.rect(18, 3, 2, 2, PAL.enemy);
    p.rect(0, 3, 2, 2, PAL.amberHot);
    p.px(0, 2, PAL.amber);
    p.px(0, 5, PAL.amber);
  });
  // The BFR in flight: the ballistic missile's shape, longer and fatter, with fins at the tail.
  canvasTexture(scene, 'bfr', 14, 6, (p) => {
    p.rect(1, 1, 12, 4, PAL.outline);
    p.rect(1, 0, 3, 6, PAL.outline);
    p.rect(2, 2, 9, 2, PAL.tankWhite);
    p.rect(2, 2, 9, 1, PAL.white);
    p.px(2, 1, PAL.steelHi);
    p.px(2, 4, PAL.steelHi);
    p.rect(11, 2, 2, 2, PAL.enemy);
    p.px(6, 3, PAL.enemy);
    p.px(0, 2, PAL.amberHot);
    p.px(0, 3, PAL.amber);
  });
  // A thermobaric canister: a stubby can with a hazard band.
  canvasTexture(scene, 'canister', 4, 3, (p) => {
    p.rect(0, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 2, 1, PAL.amber);
    p.px(3, 1, PAL.ember);
  });
  // A swarm missile: a dart half the size of the rack's.
  canvasTexture(scene, 'swarmMissile', 4, 2, (p) => {
    p.rect(1, 0, 3, 2, PAL.outline);
    p.px(2, 0, PAL.steelGlint);
    p.px(3, 1, PAL.amber);
    p.px(0, 0, PAL.amberHot);
  });
  canvasTexture(scene, 'emissile', 6, 3, (p) => {
    p.rect(1, 0, 4, 3, PAL.outline);
    p.rect(1, 1, 4, 1, PAL.enemyHi);
    p.px(0, 1, PAL.amberHot);
  });
  // Missile lock: corner brackets around the locked unit.
  canvasTexture(scene, 'lock', 15, 15, (p) => {
    for (const [x, y] of [[0, 0], [11, 0], [0, 11], [11, 11]] as const) {
      p.rect(x + (x ? 3 : 0), y, 1, 4, PAL.amber);
      p.rect(x, y + (y ? 3 : 0), 4, 1, PAL.amber);
    }
  });
  canvasTexture(scene, 'flash', 9, 9, (p) => {
    p.rect(4, 0, 1, 9, PAL.amber);
    p.rect(0, 4, 9, 1, PAL.amber);
    p.rect(2, 2, 5, 5, PAL.amber);
    p.rect(3, 3, 3, 3, PAL.amberHot);
    p.px(4, 4, PAL.white);
  });
  // A burn mark where fire has lain on the ground (burning fuel): a flat, ragged patch of char with a
  // little pale ash in it. No dark middle and no rim, so it doesn't read as a hole (`scorch` is a blast's mark).
  canvasTexture(scene, 'char', 22, 22, (p) => {
    const rng = new Rng(4343);
    const [a2, a3] = [rng.range(0, 6.28), rng.range(0, 6.28)];
    for (let y = 0; y < 22; y++) {
      for (let x = 0; x < 22; x++) {
        const angle = Math.atan2(y - 10.5, x - 10.5);
        const d = Math.hypot(x - 10.5, y - 10.5) / (10.5 * (0.78 + 0.14 * Math.sin(2 * angle + a2) + 0.08 * Math.sin(3 * angle + a3)));
        if (d >= 1 || rng.next() < d * d * d) continue;
        p.px(x, y, rng.next() < 0.07 ? 'rgba(150,144,132,0.3)' : 'rgba(26,21,15,0.3)');
      }
    }
  });
  canvasTexture(scene, 'scorch', 18, 18, (p) => {
    const rng = new Rng(4242);
    for (let y = 0; y < 18; y++) {
      for (let x = 0; x < 18; x++) {
        const d = Math.hypot(x - 8.5, y - 8.5) / 9;
        if (d < 1 && rng.next() > d * d) p.px(x, y, d < 0.5 ? 'rgba(18,16,12,0.6)' : 'rgba(24,20,14,0.4)');
      }
    }
  });
  canvasTexture(scene, 'trackmark', 2, 8, (p) => {
    p.rect(0, 0, 2, 8, 'rgba(30,26,16,0.28)');
  });
  // Aim telegraph glint at an enemy muzzle.
  canvasTexture(scene, 'glint', 7, 7, (p) => {
    p.rect(3, 0, 1, 7, PAL.shellEnemy);
    p.rect(0, 3, 7, 1, PAL.shellEnemy);
    p.rect(2, 2, 3, 3, PAL.amberHot);
    p.px(3, 3, PAL.white);
  });
  // Off-screen threat arrow, pointing up (flipped for threats behind).
  canvasTexture(scene, 'threat', 9, 6, (p) => {
    for (let row = 0; row < 5; row++) p.rect(4 - row, row, row * 2 + 1, 1, PAL.outline);
    p.rect(0, 5, 9, 1, PAL.outline);
    for (let row = 1; row < 5; row++) p.rect(5 - row, row, row * 2 - 1, 1, PAL.shellEnemy);
    p.px(4, 1, PAL.amberHot);
  });
  canvasTexture(scene, 'reticle', 11, 11, (p) => {
    const ticks = [
      [5, 0, 1, 3],
      [5, 8, 1, 3],
      [0, 5, 3, 1],
      [8, 5, 3, 1],
    ] as const;
    for (const [x, y, w, h] of ticks) p.rect(x - (w > 1 ? 0 : 1), y - (h > 1 ? 0 : 1), w + (w > 1 ? 0 : 2), h + (h > 1 ? 0 : 2), PAL.outline);
    for (const [x, y, w, h] of ticks) p.rect(x, y, w, h, PAL.white);
    p.px(5, 5, PAL.amber);
  });
  // The pad's cursor on mouse screens (the depot): an arrow, tip at the top-left pixel.
  canvasTexture(scene, 'padCursor', 7, 10, (p) => {
    const rows = [1, 2, 3, 4, 5, 6, 7, 4, 2, 1];
    rows.forEach((w, y) => p.rect(0, y, w, 1, PAL.outline));
    rows.forEach((w, y) => y > 0 && y < 8 && w > 2 && p.rect(1, y, Math.min(w, 6) - 2, 1, PAL.amber));
  });
}
