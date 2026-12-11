import type { DriveKind } from './chassis';
import type { WeaponId } from './weapons';

/**
 * Trailer modules (SPEC §5.5): what goes in the trailer's bays (the frame is the `trailer` add-on,
 * content/addons.ts). Each works through a system that already exists:
 * - a **pod** is a hardpoint on the trailer with its weapon built in (its integrity is the
 *   hardpoint's); the missile pod fires with the rack on Space, and so does the missile erector's
 *   pair of ballistic missiles;
 * - a **bunker** holds spare loads of ammo and refills any munitions weapon that runs dry;
 * - a **generator** adds power output and capacitor;
 * - a **drone bay** launches repair drones that patch the treads from a per-battle pool, and once
 *   a battle can revive an Immobilized Behemoth; a **sentinel bay**'s drones shoot down incoming
 *   rounds, and a **hunter bay**'s hunt enemies near the hull (SPEC §5.5 "Drone bays");
 * - the **BFR cradle** is a pod with one very large rocket (SPEC §6 "BFR").
 * Everything a module carries feeds the trailer's cook-off when it blows.
 */

export type ModuleId = 'missilePod' | 'missileErector' | 'ammoBunker' | 'auxGenerator' | 'droneBay' | 'sentinelBay' | 'hunterBay' | 'bfrCradle';

interface ModuleBase {
  id: ModuleId;
  name: string;
  /** Short name for tight spots (HUD readout). */
  short: string;
  /** One line on what it's for (depot). It names no drone count: a hangar deck bay flies more than a trailer bay. */
  blurb: string;
  /** Its blurb on a hull with another drive, in that drive's words (`moduleBlurb`). */
  drives?: Partial<Record<DriveKind, string>>;
  /** Tons (towed, so the treads feel `MASS.towed` of it). */
  mass: number;
  hp: number;
  /** What it adds to the trailer's cook-off when full; scaled by what's left in it. */
  blast: { radius: number; damage: number };
}

export interface PodModule extends ModuleBase {
  kind: 'pod';
  /** The weapon built into it (not sold on its own). */
  weapon: WeaponId;
}

export interface BunkerModule extends ModuleBase {
  kind: 'bunker';
  /** Full loads it holds: each refills one empty munitions weapon completely. */
  loads: number;
  /** Seconds to pass a load forward to a weapon that ran dry. */
  reload: number;
}

export interface GeneratorModule extends ModuleBase {
  kind: 'generator';
  /** Power per second at full integrity (falls off with damage like the reactor's), and capacitor. */
  output: number;
  capacitor: number;
}

/**
 * What every drone bay shares (SPEC §5.5 "Drone bays"): the drones are the same small machine with a
 * different job. Each drone out of the bay drains power; a round or a blast that reaches one kills
 * it, and a lost drone stays lost until a depot replaces it (`DepotModule.loadPrice` each).
 */
interface DroneBase extends ModuleBase {
  /** Drones it holds when full. */
  drones: number;
  /** Power per second each drone out of the bay drains (SPEC §5.4). */
  power: number;
  /** Each drone's integrity, its flying speed (units/s), and its body (units) for hits. */
  droneHp: number;
  speed: number;
  radius: number;
}

/**
 * Repair drones (SPEC §5.1 tread recovery): they fly from the bay to the most-damaged tread set and
 * patch it from a repair pool that refills between battles. With the capacitor dry they hover
 * without working. Once a battle, if the Behemoth is Immobilized, every drone swarms the treads and
 * revives it.
 */
export interface DroneBayModule extends DroneBase {
  kind: 'drones';
  /** Tread HP the bay can patch per battle. */
  pool: number;
  /** Tread HP per second each working drone patches. */
  repairRate: number;
  /** Drones launch once the most-damaged tread set is below this share of its integrity. */
  launchBelow: number;
  /** Revive: drone-seconds of work at the treads, then the chassis' own set comes back at `fraction`. */
  revive: { work: number; fraction: number };
}

/**
 * Sentinels (SPEC §5.5 "Drone bays", §15 "Combat drones and ECM (Dec 7)"): point-defense drones that
 * circle the hull and its trailer and laser incoming rounds out of the air, missiles first
 * (`sim/drones.ts`). Their laser is a row in `WEAPONS` (its reach, shot interval, odds, and power a
 * shot), and its `autoGroup` is the key that sends them home.
 */
export interface SentinelBayModule extends DroneBase {
  kind: 'sentinels';
  gun: WeaponId;
  /** How far out from the machine's spine (hull to trailer) they circle. */
  orbit: number;
  /** Seconds out with nothing to shoot before they go home. */
  idle: number;
}

/**
 * Hunters (SPEC §5.5 "Drone bays", §15 "Combat drones and ECM (Dec 7)"): attack drones that circle
 * the nearest enemy near the hull and shoot it with a light gun, coming home to rearm from the
 * bay's store of magazines, which a depot refills (`sim/drones.ts`). Their gun is a row in
 * `WEAPONS` (a burst's interval, damage, and multipliers), and its `autoGroup` is the key that
 * sends them home.
 */
export interface HunterBayModule extends DroneBase {
  kind: 'hunters';
  gun: WeaponId;
  /** Magazines the bay holds when full (refilled at a depot), and bursts in each. */
  magazines: number;
  bursts: number;
  /** How far from the hull's middle they go for an enemy, and how far out they circle it. */
  reach: number;
  orbit: number;
  /** Seconds in the bay to take on a fresh magazine. */
  rearm: number;
}

export type ModuleDef = PodModule | BunkerModule | GeneratorModule | DroneBayModule | SentinelBayModule | HunterBayModule;

/** A module's blurb on a hull whose drive is `drive`: in the words of its legs or skirts where it speaks of the treads. */
export function moduleBlurb(def: ModuleDef, drive: DriveKind): string {
  return def.drives?.[drive] ?? def.blurb;
}

/** A bay of drones of any kind: repair drones, sentinels, or hunters. */
export function isDroneBay(def: ModuleDef): def is DroneBayModule | SentinelBayModule | HunterBayModule {
  return def.kind === 'drones' || def.kind === 'sentinels' || def.kind === 'hunters';
}

/** What a module stocks and a depot refills: a bunker's loads, a drone bay's drones; null for others. */
export function moduleLoads(def: ModuleDef): number | null {
  return def.kind === 'bunker' ? def.loads : isDroneBay(def) ? def.drones : null;
}

/** The magazines a hunter bay holds when full (a depot refills them with its drones); null for others. */
export function moduleMagazines(def: ModuleDef): number | null {
  return def.kind === 'hunters' ? def.magazines : null;
}

export const TRAILER_MODULES: Record<ModuleId, ModuleDef> = {
  missilePod: {
    id: 'missilePod',
    kind: 'pod',
    name: 'Missile pod',
    short: 'Msl pod',
    blurb: 'A second launcher: salvos of three with the rack.',
    mass: 25,
    hp: 35,
    weapon: 'podMissiles',
    blast: { radius: 24, damage: 50 },
  },
  // A towed launcher for the ballistic missile (SPEC §6): no main gun given up, but it goes if the trailer does.
  missileErector: {
    id: 'missileErector',
    kind: 'pod',
    name: 'Missile erector',
    short: 'Erector',
    blurb: 'Two heavy ballistic missiles, fired on Space.',
    mass: 45,
    hp: 40,
    weapon: 'erectorMissile',
    // Two big warheads: a trailer that blows with them aboard goes up hard.
    blast: { radius: 50, damage: 160 },
  },
  ammoBunker: {
    id: 'ammoBunker',
    kind: 'bunker',
    name: 'Ammo bunker',
    short: 'Bunker',
    blurb: 'Two spare loads: refills a weapon that runs dry.',
    mass: 30,
    hp: 40,
    loads: 2,
    reload: 4,
    blast: { radius: 40, damage: 100 },
  },
  auxGenerator: {
    id: 'auxGenerator',
    kind: 'generator',
    name: 'Auxiliary generator',
    short: 'Aux gen',
    blurb: 'More power for energy weapons and point defense.',
    mass: 25,
    hp: 35,
    output: 5,
    capacitor: 30,
    blast: { radius: 12, damage: 30 },
  },
  droneBay: {
    id: 'droneBay',
    kind: 'drones',
    name: 'Repair drone bay',
    short: 'Drones',
    blurb: 'Drones patch the treads, and revive you once a battle.',
    drives: { legs: 'Drones patch the legs, and revive you once a battle.', skirts: 'Drones patch the skirts, and revive you once a battle.' },
    mass: 25,
    hp: 35,
    drones: 2,
    pool: 45,
    repairRate: 1.5,
    launchBelow: 0.9,
    power: 1,
    droneHp: 10,
    speed: 110,
    radius: 5,
    revive: { work: 12, fraction: 0.3 },
    blast: { radius: 14, damage: 30 },
  },
  // The combat drone bays (SPEC §5.5 "Drone bays"): the repair bay's frame, mass, and drones, a
  // different job each. Their cook-off share is the repair bay's, by drones left.
  sentinelBay: {
    id: 'sentinelBay',
    kind: 'sentinels',
    name: 'Sentinel bay',
    short: 'Sentinels',
    blurb: 'Laser drones that shoot down what flies at you.',
    mass: 25,
    hp: 35,
    drones: 2,
    power: 1,
    droneHp: 10,
    speed: 110,
    radius: 5,
    gun: 'sentinelLaser',
    orbit: 45,
    idle: 6,
    blast: { radius: 14, damage: 30 },
  },
  hunterBay: {
    id: 'hunterBay',
    kind: 'hunters',
    name: 'Hunter bay',
    short: 'Hunters',
    blurb: 'Gun drones that go and worry the nearest enemy.',
    mass: 25,
    hp: 35,
    drones: 2,
    power: 1,
    droneHp: 10,
    speed: 130,
    radius: 5,
    gun: 'hunterGun',
    // 10 until Dec 10, 2026 (the user's call from play: the bay ran dry too soon); a full store costs
    // what it did (`DEPOT_MODULES.hunterBay.roundPrice`).
    magazines: 40,
    bursts: 12,
    reach: 220,
    orbit: 30,
    rearm: 3,
    blast: { radius: 14, damage: 30 },
  },
  // One very large rocket (SPEC §6 "BFR"), a pod like the missile erector. Wrecked with it aboard,
  // the cradle adds the rocket's damage to the trailer's cook-off at the erector's radius (§15 "The
  // BFR and the railgun's wake (Dec 7)": at its own radius a trailer would outdo the reactor); fired,
  // nothing (a pod's share goes with its rounds).
  bfrCradle: {
    id: 'bfrCradle',
    kind: 'pod',
    name: 'BFR cradle',
    short: 'Cradle',
    blurb: 'One very large rocket, fired on Space. Mind the blast.',
    mass: 60,
    hp: 40,
    weapon: 'bfr',
    blast: { radius: 50, damage: 320 },
  },
};
