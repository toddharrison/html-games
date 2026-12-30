import type { AddonId } from './addons';
import { CARRIER } from './hulls/carrier';
import { CLASS2 } from './hulls/class2';
import { DREADNOUGHT } from './hulls/dreadnought';
import { LANCE } from './hulls/lance';
import { SKIMMER } from './hulls/skimmer';
import { STRIDER } from './hulls/strider';
import type { ObstacleClass } from './obstacles';
import type { ModuleId } from './trailer';
import type { Binding, WeaponId } from './weapons';

/**
 * Behemoth hulls (SPEC §5.5): the types here, one definition a file in `hulls/`. A hull file imports
 * only types from this file: a value import would make an import cycle (this file imports them all).
 */

export type ChassisId = 'class2' | 'lance' | 'strider' | 'skimmer' | 'dreadnought' | 'carrier';

/**
 * The armor zones (SPEC §5.1). Which one a hit strikes depends on where it came from; the front is
 * split at the hull's centerline, so a hit from ahead lands on the half on its side.
 */
export type ArmorArc = 'frontLeft' | 'frontRight' | 'rear' | 'left' | 'right';

export const ARMOR_ARCS: readonly ArmorArc[] = ['frontLeft', 'frontRight', 'rear', 'left', 'right'];

/** Display names (depot, readouts). */
export const ARC_NAMES: Record<ArmorArc, string> = { frontLeft: 'front-left', frontRight: 'front-right', rear: 'rear', left: 'left', right: 'right' };

/** Internal components every chassis has, besides its hardpoints. */
export type CoreComponent = 'treads' | 'sensors' | 'reactor' | 'fireControl' | 'magazine';

export type HardpointSize = 'S' | 'M' | 'L';
/** Every hardpoint size, biggest first (the order the depot lists weapons in). */
export const HARDPOINT_SIZES: readonly HardpointSize[] = ['L', 'M', 'S'];
/** Where a hardpoint sits on the hull; decides its firing arc (SPEC §5.2). */
export type MountPosition = 'turret' | 'front' | 'left' | 'right' | 'rear' | 'trailer' | 'deck';

export interface HardpointSlotDef {
  /** Unique within the chassis; also the component id in damage events. */
  id: string;
  name: string;
  size: HardpointSize;
  position: MountPosition;
  hp: number;
  /** Weight of being struck by damage that gets through each armor arc (missing = 0). */
  exposure: Partial<Record<ArmorArc, number>>;
  /**
   * Mount pivot in hull space (x forward, y to the right). A turret slot's is where it sits with its
   * ring facing forward; it turns with the ring.
   */
  mount: { x: number; y: number };
  /** Turret slots: the id of the ring (`TurretDef`) it turns with. */
  ring?: string;
  /** Firing arc relative to the hull's forward direction, in degrees (+ = to the right). */
  arc: { center: number; half: number };
  /** Multiplier on its own weapon's traverse (a `traverse` mod, SPEC §5.6); missing = 1. */
  traverse?: number;
  /**
   * A ring's main slot the player may put on Auto (SPEC §5.5 "The Dreadnought"): the fire-control
   * channels its gun takes there. On Auto the ring picks its own target and every gun on it fires
   * with it. Missing = never on Auto, as every other ring slot and L mount.
   */
  autoChannels?: number;
}

/**
 * A turret ring (SPEC §5.2): a pivot with its own traverse rate. Its slots (`HardpointSlotDef.ring`)
 * turn with it and fire along its facing.
 */
export interface TurretDef {
  /** Unique within the Behemoth. */
  id: string;
  /** Pivot in hull space (x forward, y to the right). */
  pivot: { x: number; y: number };
  traverseDegPerSec: number;
  /** The ring's main slot: its integrity is the ring's (damage slows the traverse; destroyed, it's stuck). */
  slot: string;
}

export interface ReactorDef {
  hp: number;
  /** Power generated per second at full integrity, and capacitor size (SPEC §5.4). */
  output: number;
  capacitor: number;
  /** Seconds from reactor destruction (or a confirmed self-destruct) to detonation. */
  fuse: number;
  /** Detonation reach (world units) and damage before scaling (SPEC §5.1). */
  blastRadius: number;
  blastDamage: number;
  /** Self-destruct is allowed once the reactor is at or below this integrity (or when Immobilized). */
  criticalAt: number;
}

/** Where an add-on sits on a chassis (SPEC §5.5). A chassis takes only the add-ons it lists. */
export interface AddonMount {
  /** Sponsons: the hardpoint it adds. */
  hardpoint?: HardpointSlotDef;
  /** The turret ring it adds (its slot comes in `hardpoint`). */
  turret?: TurretDef;
  /**
   * Slots already on the hull that it moves, by slot id, to a new mount point (the twin turret
   * shifts the main gun off the centerline to make room for the second).
   */
  moves?: Record<string, { x: number; y: number }>;
  /** Units it widens the footprint by on each side (outboard tread pods). */
  widen?: number;
  /** Trailer: the tow hitch in hull space (on the rear). */
  hitch?: { x: number; y: number };
  /** Where it sits in hull space (x forward, y to the right), for damage effects. */
  anchors: { x: number; y: number }[];
}

/**
 * A deck bay (SPEC §5.5 "Deck bays"): a module bay built into the hull. It takes any trailer module,
 * which works in it as it does on a trailer, but it sits behind the hull's armor: it's never cut
 * loose with a trailer, and its module's mass counts in full. Its component id is `deck<i>`.
 */
export interface DeckBayDef {
  /** Its pad in hull space (x forward, y to the right): where a pod fires from and drones launch and land. */
  at: { x: number; y: number };
  /** Weight of its module being struck by damage that gets through each armor arc (missing = 0), as a hardpoint's. */
  exposure: Partial<Record<ArmorArc, number>>;
  /** A hangar under it: a drone module here flies this many drones more than its own count. */
  hangar?: { extra: number };
  /** The module it holds at the start of a run; missing = empty. */
  start?: ModuleId;
}

/** What carries a hull (SPEC §5.1, §5.5): every kind runs on the tread rules under its own name. */
export type DriveKind = 'treads' | 'legs' | 'skirts';

/**
 * One of a hull's own drive sets (a tread set, a leg, a skirt section). Each is hit on its own; speed
 * falls with their integrity, capacity is summed over the working ones, and with all of them (and
 * any add-on sets) gone the Behemoth is Immobilized.
 */
export interface DriveSetDef {
  /**
   * Its component id. The first set's is always `treads`: it's the core component, and grades, mods,
   * `?wear=`, and older saves file under it. The others' must not clash with a slot or add-on id.
   */
  id: string;
  /** Display name ("Left fore leg"). */
  name: string;
  /** Integrity at Gen 1 (the treads' grade and Harden apply to every own set). */
  hp: number;
  /** Mass capacity (tons) it adds while it works (the treads' grade and Load apply to every own set). */
  capacity: number;
  /** Weight of its being the one struck by tread damage that gets through each armor arc, against the other sets'. */
  exposure: Record<ArmorArc, number>;
  /** Where it sits in hull space (x forward, y to the right), for damage effects and repair drones. */
  anchors: { x: number; y: number }[];
}

/** Own drive sets the depot repairs together, as one action (SPEC §8.2). */
export interface DriveAreaDef {
  /** What the screens call it ("Fore treads"): its depot button reads "Repair fore treads". */
  name: string;
  /** Its sets, by id. */
  sets: string[];
}

export interface DriveDef {
  kind: DriveKind;
  /** What the screens call the drive as a whole: "Treads", "Legs", "Skirts". */
  noun: string;
  /** The hull's own drive sets, the core `treads` set first. Add-on sets (outboard pods) come on top. */
  sets: DriveSetDef[];
  /**
   * The areas the depot repairs it by, an action an area; every own set is in exactly one (a test
   * checks). Missing = one area of every set, named by `noun`. Add-on sets repair on their own.
   */
  areas?: DriveAreaDef[];
}

export interface ChassisDef {
  id: ChassisId;
  name: string;
  /** The title screen's line or two: what it is and what it gives up. */
  blurb: string;
  /** What carries it: its kind, the screens' name for it, and its own drive sets. */
  drive: DriveDef;
  /** Add-ons fitted from the start that can't be taken off or sold (each needs its `addonMounts` entry). */
  builtIn?: AddonId[];
  /**
   * The hull shifts the obstacle table (SPEC §4.2): an obstacle of a listed class costs it what the
   * mapped class costs (speed dip and damage). Unlisted classes cost what they cost a Class II.
   */
  classAs?: Partial<Record<ObstacleClass, ObstacleClass>>;
  /** Module bays built into the hull (SPEC §5.5 "Deck bays"), `deck0` first; missing = none. */
  deckBays?: DeckBayDef[];
  /** Footprint in world units (length along the direction of travel, width across). */
  length: number;
  width: number;
  /**
   * Share of the footprint's length and width that meets the ground: rock contact and fording use
   * this smaller box (SPEC §4.2), so grazing a rock or the edge of a river is forgiving. Crushing,
   * ramming, and incoming fire use the full footprint.
   */
  ground: { length: number; width: number };
  /**
   * Ground speeds (units/s) at full tread integrity, carrying exactly its rated mass capacity.
   * Lighter loads go a little faster, heavier ones much slower (SPEC §5.3, `MASS`).
   */
  speed: { min: number; cruise: number; top: number };
  /** Forward acceleration (at rated load) and braking (units/s²) at full tread integrity. */
  accel: number;
  brake: number;
  /**
   * Lateral steering: max sideways speed, max sideways accel, how fast that accel builds and eases
   * off (jerk, units/s³: turns start and settle smoothly), and max sideways:forward ratio.
   */
  lateral: { maxSpeed: number; accel: number; jerk: number; maxRatio: number };
  /**
   * Drift (the Skimmer, SPEC §5.5): seconds its course takes to follow its heading. The steering
   * turns the nose as `lateral` says, and the sideways speed it moves at closes on the nose's by the
   * share 1 − e^(−dt/drift) each step, so it slides wide through a turn and settles. Missing or 0:
   * none, the course is the heading (every other hull).
   */
  drift?: number;
  /** Its own turret rings, main ring first. Add-ons can add more (`AddonMount.turret`). */
  turrets: TurretDef[];
  /** The first drive set's `hp`, kept equal to it (a test checks): read `drive.sets` for the rest. */
  treadHp: number;
  /**
   * The first drive set's `capacity`, kept equal to it (a test checks): the mass (tons) it's rated
   * to carry, installed weapons and add-ons (SPEC §5.3). The hull's own total is over `drive.sets`.
   */
  massCapacity: number;
  /**
   * Lift on reactor power (the Skimmer, SPEC §5.5): load over the working drive sets' rating is
   * carried on reactor output, a power a second for every `tonsPerPower` t, up to `ceiling` of that
   * rating over it. Carried load costs no speed; what it can't carry is overload. Missing = none.
   */
  lift?: { tonsPerPower: number; ceiling: number };
  sensorsHp: number;
  /** Distance (world units) at which full-integrity sensors reveal hidden units (SPEC §5.1). */
  revealRadius: number;
  /** Multiplier on every auto weapon's reach (higher-grade sensors, SPEC §5.6); missing = 1. */
  sensorReach?: number;
  /**
   * Fire control (SPEC §5.2): its integrity, how many weapons the player can put on Auto that
   * aren't Auto by default (each takes a channel), a multiplier on auto-fire spread (higher
   * grades, SPEC §5.6; missing = 1), and how many of the fire keys 1 to 3 it offers (its grade and
   * the Auto link, `fitChassis`; missing = none).
   */
  fireControl: { hp: number; channels: number; spread?: number; keys?: number };
  reactor: ReactorDef;
  /**
   * The ammo magazine (SPEC §5.1): its integrity, and how a cook-off's inside share is spread over
   * the parts next to it (weights by component: core ids, `treads` for every set, or hardpoint
   * slot ids; a missing or wrecked one is skipped). `cookOff` scales the blast, and `ammo` the rounds
   * of every weapon it feeds (`fullLoad`) (higher grades, SPEC §5.6; missing = 1).
   */
  magazine: { hp: number; neighbors: Record<string, number>; cookOff?: number; ammo?: number };
  armor: Record<ArmorArc, number>;
  /**
   * Weight of each core component being struck by damage that gets through each armor arc.
   * Hardpoints add their own `exposure` weights to the same draw.
   */
  internals: Record<ArmorArc, Record<CoreComponent, number>>;
  hardpoints: HardpointSlotDef[];
  /**
   * Where each core component sits in hull space (x forward, y to the right), for damage effects.
   * A component spread over the hull (the two tread pods) lists several points. `treads` is the
   * first drive set's `anchors`, kept equal to them (a test checks).
   */
  anchors: Record<CoreComponent, { x: number; y: number }[]>;
  /** Weapons installed at the start of a run, by slot id. */
  loadout: Record<string, WeaponId>;
  /**
   * Guns opening the hull authorizes besides those it starts with (SPEC §9.2 "A hull brings its
   * guns"): one it once started with, so no record loses it (the Skimmer's ballistic missile
   * launcher, its start until Dec 26, 2026). Missing = only its loadout.
   */
  authorizes?: readonly WeaponId[];
  /**
   * Bindings it comes with where they aren't the weapon's default, by slot id (the Dreadnought's aft
   * turret on Auto). Set wherever the hull is built, where the weapon there allows it and the
   * channels are free; a saved binding replaces it. Missing = every weapon on its default.
   */
  startBindings?: Record<string, Binding>;
  /** Built-in ram gear rating 0..1: cuts collision damage and speed dip (SPEC §4.2). */
  ram: number;
  /** The add-ons this chassis can take, and where they go. */
  addonMounts: Partial<Record<AddonId, AddonMount>>;
}

/** Every hull, in the order the title and the builder list them: the Class II first, and the default. */
export const CHASSIS: Record<ChassisId, ChassisDef> = {
  class2: CLASS2,
  lance: LANCE,
  strider: STRIDER,
  skimmer: SKIMMER,
  dreadnought: DREADNOUGHT,
  carrier: CARRIER,
};
