import type { HardpointSize } from './chassis';

/** Weapon definitions (SPEC §6). Projectile behavior comes from reusable projectile kinds. */

export type WeaponRole = 'main' | 'secondary' | 'missile' | 'auto';
export type WeaponCategory = 'ballistic' | 'munitions' | 'energy';

/**
 * What kind of damage a hit on the hull is (SPEC §5.7 "Three kinds of damage"): a solid shot that
 * strikes (kinetic), an explosion at or on the hull (blast), a beam or a burn (heat), or what no armor
 * changes (none: ramming, plowing, a collision, a cook-off from inside, water, a bridge giving way).
 * Said on screen as kinetic, blast, heat, and other. For damage to the hull only: the enemy's units
 * have no armor kinds.
 */
export type DamageKind = 'kinetic' | 'blast' | 'heat' | 'none';
export const DAMAGE_KINDS: readonly DamageKind[] = ['kinetic', 'blast', 'heat', 'none'];

/** How a unit takes damage (SPEC §6 "best against"): rounds can be strong or weak per class. */
export type TargetClass = 'infantry' | 'light' | 'heavy';

/**
 * Part of a round's damage that skips the armor and strikes a component directly (SPEC §5.1):
 * infantry rockets go for the treads, enemy missiles for the hardpoints.
 */
export interface StrikeFocus {
  target: 'treads' | 'hardpoints';
  /** Fraction of the damage (0..1) that bypasses the armor; the rest hits the armor as usual. */
  bypass: number;
}

/** Fields every damaging shot shares, projectile or beam. */
interface HitBase {
  damage: number;
  /** Damage dealt to terrain tiles it hits. */
  tileDamage: number;
  /** Random aim error (radians, ±). */
  spread: number;
  /** Damage multiplier per target class (missing = 1). */
  vs?: Partial<Record<TargetClass, number>>;
  /**
   * Odds (0..1) that it sets alight each tile that burns where it strikes (SPEC §6 "Fire"); a burst
   * rolls for every such tile in its blast. Missing: its kind's odds (`FIRE.ignites`).
   */
  ignites?: number;
  /** Hits on a Behemoth: damage aimed past the armor. */
  strike?: StrikeFocus;
  /**
   * Armor-piercing (0..1): the share of a vehicle's front armor it ignores (SPEC §7, §6.2). A
   * front multiplier of 0.75 with penetration 0.5 becomes 0.875. Bonuses (flank, rear) are unchanged.
   */
  penetration?: number;
}

/** Fields every projectile round shares. */
interface RoundBase extends HitBase {
  speed: number;
}

/**
 * A burning patch a burst leaves on the ground (plasma, SPEC §6): for a few seconds it keeps
 * damaging every unit and terrain tile inside it, and the Behemoth's treads (and its trailer) if
 * it drives over it.
 */
export interface PoolSpec {
  radius: number;
  /** Seconds it burns. */
  duration: number;
  /** Damage per second to each unit inside (scaled by the round's `vs`). */
  dps: number;
  /** Damage per second to terrain tiles inside. */
  tileDps: number;
}

/** Lobbed/direct shell that bursts at the aim point (or on the first thing it hits). */
export interface ShellSpec extends RoundBase {
  kind: 'shell';
  /** Splash radius for units and terrain; 0 = direct hit only. */
  blastRadius: number;
  /** Shells detonate at the aim point, clamped to this range band. */
  minRange: number;
  maxRange: number;
  /**
   * Indirect fire: arcs over units, trees, and buildings and bursts only at the aim point, so it
   * reaches targets behind cover (SPEC §13.1 "lobbed").
   */
  lobbed?: boolean;
  /** Leaves a burning pool where it bursts (plasma). */
  pool?: PoolSpec;
  /**
   * Launched straight up (SPEC §6 ballistic missile): it heads for the aim point whatever way the
   * mount faces, from the mount itself, so it needs no barrel lined up.
   */
  vertical?: boolean;
  /** Each round of a salvo comes down somewhere within this of the aim point (SPEC §6 rocket artillery). */
  scatter?: number;
  /**
   * The burst is a fireball (SPEC §6 thermobaric, §6.2 incendiary shells): every unit in it is set
   * burning, whatever burns in it is set alight, and the ground in it burns for a few seconds.
   */
  incendiary?: BurnSpec;
  /** What it looks like in flight (render only): a rocket, a big missile, the BFR, a canister, the Monolith's heavy rocket; missing = a shell. */
  look?: 'rocket' | 'ballistic' | 'bfr' | 'canister' | 'heavyRocket';
  /** Too big to shoot down (SPEC §T7 railway gun, §6 BFR): point defense lets it be, the enemy's and the Behemoth's. */
  unstoppable?: boolean;
  /**
   * Seconds it burns on its mount before it leaves (SPEC §6 BFR): the trigger lights it, the point
   * it was aimed at is fixed then, and it's fired when the time is up. Missing = it fires at once.
   */
  ignition?: number;
  /** Seconds in the air whatever the range (SPEC §6 BFR): its speed is set to arrive on time. Missing = its `speed`. */
  flight?: number;
  /**
   * Its blast spares nothing of the Behemoth's own (SPEC §6 BFR): the hull and the trailer take it
   * like any blast that reaches them, and the drones in it are lost. Any other player round's
   * blast never touches them.
   */
  hitsOwn?: boolean;
}

/** Small direct-fire round: hits the first unit or cover in its path, or fizzles at max range. */
export interface BulletSpec extends RoundBase {
  kind: 'bullet';
  range: number;
  /** Fires this many at once, each with its own spread: a cone of pellets (canister). Missing = 1. */
  pellets?: number;
}

/** Homing missile: steers toward its locked target (or the aim point) and bursts on contact. */
export interface MissileSpec extends RoundBase {
  kind: 'missile';
  /** Max steering rate (rad/s). */
  turnRate: number;
  blastRadius: number;
  range: number;
  /** How close to the cursor a unit must be to get locked. */
  lockRadius: number;
  /**
   * Guided by its launcher's sight (SPEC §7 heavy weapons team): it needs a clear line to its
   * target to lock on and to launch, where an ordinary homing missile flies over cover.
   */
  sight?: boolean;
  /**
   * Swarm (SPEC §6 swarm pod): each missile of a salvo goes for a unit of its own, spread over
   * everything in view, nearest the lock first; with fewer units than missiles they're shared out
   * in turn. One whose target dies turns onto the nearest unit in view (`SWARM.retarget`).
   */
  swarm?: boolean;
}

/** Point defense: instant intercept of an incoming projectile, with a hit chance per kind. */
export interface InterceptSpec {
  kind: 'intercept';
  range: number;
  chance: { shell: number; missile: number };
  /**
   * The hull's point defense against a unit in the air (SPEC §7.7 jump troops), when it has no round
   * to take: its odds of a hit and the damage a hit does. Missing: it never shoots at a unit.
   */
  air?: { chance: number; damage: number };
}

/**
 * Laser (SPEC §6): an instant beam along the mount's facing that strikes the first unit or cover in
 * its path, out to its range. Nothing flies, so there's nothing to lead and nothing to shoot down.
 */
export interface BeamSpec extends HitBase {
  kind: 'beam';
  range: number;
}

/**
 * Burning (SPEC §6 flamethrower): a unit set alight takes `dps` (scaled by the round's `vs`) for
 * `duration` seconds, renewed by every fresh lick of flame.
 */
export interface BurnSpec {
  dps: number;
  duration: number;
}

/**
 * Flamethrower (SPEC §6): a short cone of burning fuel out of the nozzle, resolved at once like a
 * beam. It strikes every unit in the cone it has a clear line to (`damage` a shot), sets them
 * burning, and sets alight what burns in its path (forest, hedges, buildings: `FIRE`), stopping at
 * the first cover that blocks shots.
 */
export interface FlameSpec extends HitBase {
  kind: 'flame';
  range: number;
  /** Half-width of the cone (radians). */
  cone: number;
  burn: BurnSpec;
}

/**
 * EMP (SPEC §6): a pulse out from the emitter that knocks out every vehicle within `radius` for
 * `stun` seconds (dead in the water: no driving, no aiming, no firing) and fries enemy missiles in
 * flight. Troops on foot shrug it off. It does no damage.
 */
export interface PulseSpec {
  kind: 'pulse';
  radius: number;
  stun: number;
  /** Stun multiplier per target class (missing = 1): heavier machines come back sooner. */
  stunVs?: Partial<Record<TargetClass, number>>;
}

/**
 * Railgun (SPEC §6): a hypervelocity slug, resolved at once along the barrel out to its range. It
 * goes through every unit in its line, keeping `falloff` of its damage past each, and punches
 * through cover, keeping `wallLoss` past each tile that blocks shots (and leaving it damaged), until
 * it meets ground nothing breaks (rock) or has spent itself.
 */
export interface RailSpec extends HitBase {
  kind: 'rail';
  range: number;
  falloff: number;
  wallLoss: number;
}

/**
 * Arc projector (SPEC §6): a bolt along the barrel to the first unit or cover in its path, which
 * then leaps to the nearest unit not yet struck within `jumpRange` (with a clear line), up to `jumps`
 * times, keeping `falloff` of its damage each leap.
 */
export interface ArcSpec extends HitBase {
  kind: 'arc';
  range: number;
  jumps: number;
  jumpRange: number;
  falloff: number;
}

export type ProjectileSpec = ShellSpec | BulletSpec | MissileSpec;
export type ProjectileKind = ProjectileSpec['kind'];
/** Anything a weapon fires that does damage: a projectile, a beam, or a flame. */
export type RoundSpec = ProjectileSpec | BeamSpec | FlameSpec | RailSpec | ArcSpec;

export type WeaponId =
  | 'heavyCannon'
  | 'titanCannon'
  | 'siegeHowitzer'
  | 'autocannon'
  | 'rotaryGun'
  | 'flakCannon'
  | 'missileRack'
  | 'podMissiles'
  | 'bunkerBuster'
  | 'mortar'
  | 'apGuns'
  | 'pdLaser'
  | 'pdGuns'
  | 'pulseLaser'
  | 'beamLaser'
  | 'heavyLaser'
  | 'plasmaThrower'
  | 'swarmPod'
  | 'empEmitter'
  | 'flamethrower'
  | 'railgun'
  | 'ballisticMissile'
  | 'erectorMissile'
  | 'bfr'
  | 'arcProjector'
  | 'coilgun'
  | 'teslaCoil'
  | 'rocketArtillery'
  | 'thermobaric'
  | 'lightTankGun'
  | 'heavyTankGun'
  | 'infantryRockets'
  | 'rifle'
  | 'jumpRocket'
  | 'guidedMissile'
  | 'launcherMissiles'
  | 'emplacementGun'
  | 'bunkerRockets'
  | 'towerGuns'
  | 'towerLaser'
  | 'carLaser'
  | 'hoverGun'
  | 'truckGun'
  | 'convoyPd'
  | 'walkerPdLaser'
  | 'sentinelLaser'
  | 'hunterGun'
  | 'batteryShells'
  | 'monolithShells'
  | 'monolithRocket'
  | 'siegeCannon'
  | 'hedgeGunShot'
  | 'trapdoorRocket'
  | 'walkerGuns'
  | 'siegeAutocannon'
  | 'apcAutocannon'
  | 'twinSiegeCannon'
  | 'barragePod'
  | 'trainMissiles'
  | 'trainAutocannon'
  | 'trainFlamer'
  | 'scorcherFlamer'
  | 'trainHowitzer'
  | 'pitHowitzer'
  | 'trainRockets'
  | 'troopRockets'
  | 'railwayGunShell';

/**
 * Main-gun shells (SPEC §6.2), chosen per gun at the depot. The first one a gun lists is its
 * default (its `projectile`).
 */
export type ShellType = 'he' | 'ap' | 'canister' | 'incendiary';

export const SHELL_TYPES: Record<ShellType, { name: string; short: string; blurb: string }> = {
  he: { name: 'High-explosive', short: 'HE', blurb: 'Bursts where it is aimed; splash clears cover.' },
  ap: { name: 'Armor-piercing', short: 'AP', blurb: 'Fast and flat, no splash; cracks heavy armor.' },
  canister: { name: 'Canister', short: 'CAN', blurb: 'A short cone of pellets; shreds infantry.' },
  incendiary: { name: 'Incendiary', short: 'INC', blurb: 'A fireball; sets all it catches alight.' },
};

export interface WeaponDef {
  id: WeaponId;
  name: string;
  /** Short label for the HUD weapon strip (about 10 characters). */
  short: string;
  /** Player weapons: one line for the depot (about 50 characters). */
  blurb?: string;
  role: WeaponRole;
  category: WeaponCategory;
  /**
   * The kind of damage its rounds do to the hull (SPEC §5.7): one for the weapon, whatever shell it
   * fires. A shell that strikes and bursts is the kind of its larger share (a tank's shell kinetic, a
   * howitzer's blast). Every round carries it to the hull, and past the armor to a part.
   */
  damageKind: DamageKind;
  /**
   * A rocket or a missile whose round sends a share past the armor (`strike`): reactive armor catches
   * part of that share on the struck zone (SPEC §5.7, `ARMOR_KIND.catch`). Missing: nothing caught.
   */
  caughtByReactive?: true;
  /**
   * Player weapons: the hardpoint size it needs (SPEC §5.2). It fits only a slot of exactly that
   * size, so the turret always carries a main gun. Enemy weapons have none.
   */
  size?: HardpointSize;
  /** Player weapons: tons against the tread capacity (SPEC §5.3). Missing = 0. */
  mass?: number;
  /** Seconds between shots (between salvos, for salvo weapons). */
  reload: number;
  /** Barrel length from the mount pivot (where shots spawn). */
  muzzle: number;
  /** Mount traverse (deg/s) for weapons on their own mounts; turret weapons use the turret's. */
  traverseDegPerSec: number;
  projectile: RoundSpec | InterceptSpec | PulseSpec;
  /** Energy weapons: capacitor power per shot (SPEC §5.4). */
  power?: number;
  /**
   * Munitions weapons: shots carried (refilled only at depots). A salvo weapon's whole salvo is one
   * shot, so a missile rack's 24 is 24 salvos of four (user's call, Nov 2026).
   */
  ammo?: number;
  /** Fires several rounds per trigger. */
  salvo?: { count: number; interval: number };
  /**
   * Enemy guns with more than one barrel side by side (SPEC §7.1 twin siege tank): each barrel's
   * offset across the turret's line (+ to the right), the salvo's rounds leaving from them in turn,
   * the first from the first. Each round's telegraph is at its own barrel (`telegraph`, sim/enemies.ts):
   * the aim before the first, the salvo's interval before each one after. Missing = one barrel, on the line.
   */
  barrels?: readonly number[];
  /**
   * Main guns that take a choice of shell (SPEC §6.2): what each one fires. The first listed is
   * the default and must be `projectile` itself. Missing = no choice.
   */
  shells?: Partial<Record<ShellType, ShellSpec | BulletSpec>>;
  /**
   * Area fire (SPEC §7 artillery; a "area" targeting type, §13.1): the volley is laid on a target
   * zone instead of at the target. When the aim telegraph ends the zone is fixed where the Behemoth
   * will be if it holds its course, marked on the ground, and every round of the salvo comes down
   * somewhere inside it, each `flight` seconds after it's fired. Enemy weapons only, lobbed shells.
   * `spread`: how far from the zone's center a round may come down (default the zone's radius; 0
   * for one big shell aimed at the center, whose burst is the zone).
   */
  barrage?: { radius: number; flight: number; spread?: number };
  /** Fired only on a trigger the player holds: it can't be put on Auto (SPEC §6 BFR). */
  triggerOnly?: boolean;
}

/** The shells a gun can take, default first; empty for guns with no choice. */
export function shellsOf(weapon: WeaponDef): ShellType[] {
  return Object.keys(weapon.shells ?? {}) as ShellType[];
}

/** The loaded guns, by the gun they were loaded from (a weapon's generations are different guns) and shell. */
const loaded = new Map<WeaponDef, Map<ShellType, WeaponDef>>();

/**
 * The gun loaded with a shell: the same weapon firing that shell's projectile. Cached, so each
 * gun and shell pair is one object. The default shell (or a shell it can't take) is the weapon itself.
 */
export function withShell(weapon: WeaponDef, shell: ShellType | null): WeaponDef {
  const spec = shell === null ? undefined : weapon.shells?.[shell];
  if (!spec || spec === weapon.projectile) return weapon;
  let guns = loaded.get(weapon);
  if (!guns) loaded.set(weapon, (guns = new Map()));
  let w = guns.get(shell!);
  if (!w) {
    w = { ...weapon, projectile: spec };
    guns.set(shell!, w);
  }
  return w;
}

/** Dev tools only (the weapon lab): drops the loaded guns, so a change to a weapon's own fields shows in them. */
export function forgetLoadedShells(): void {
  loaded.clear();
}

/** The fire keys 1, 2, and 3 (SPEC §4.3, §5.6): held to fire, as Space is; a fire control offers them in this order. */
export type FireKey = 'key1' | 'key2' | 'key3';
export const FIRE_KEYS: readonly FireKey[] = ['key1', 'key2', 'key3'];

/** What fires a hardpoint (SPEC §5.2): one of the three triggers, a fire key, or Auto (picks its own targets). */
export type Binding = 'lmb' | 'rmb' | 'space' | FireKey | 'auto';
export const BINDINGS: readonly Binding[] = ['lmb', 'rmb', 'space', ...FIRE_KEYS, 'auto'];

/** Whether a binding is one of the fire keys. */
export function isFireKey(binding: Binding): binding is FireKey {
  return (FIRE_KEYS as readonly Binding[]).includes(binding);
}

/** A weapon's binding out of the box: main guns LMB, secondaries RMB, missiles Space, the rest Auto. */
export function defaultBinding(weapon: WeaponDef): Binding {
  return weapon.role === 'main' ? 'lmb' : weapon.role === 'secondary' ? 'rmb' : weapon.role === 'missile' ? 'space' : 'auto';
}

/** The heavy cannon's shells (SPEC §6.2). Numbers are provisional. */
const CANNON_HE: ShellSpec = {
  kind: 'shell',
  speed: 380,
  damage: 40,
  blastRadius: 18,
  tileDamage: 70,
  minRange: 30,
  maxRange: 320,
  spread: 0.01,
  // Overkill on a direct hit against infantry; the splash does the work there.
  vs: { infantry: 0.6 },
};
const CANNON_AP: BulletSpec = {
  kind: 'bullet',
  // Flies flat until it hits something: no burst at the cursor, no splash.
  speed: 720,
  damage: 55,
  tileDamage: 20,
  range: 420,
  spread: 0.004,
  vs: { infantry: 0.4, heavy: 1.5 },
  penetration: 0.5,
};
const CANNON_CANISTER: BulletSpec = {
  kind: 'bullet',
  // Weapon balance (Dec 2026): a tighter cone reaching farther (spread 0.2, range 120, 6 a pellet,
  // light ×0.6 before), so it out-shreds HE at close quarters instead of matching it.
  speed: 420,
  damage: 7,
  tileDamage: 5,
  range: 150,
  spread: 0.14,
  pellets: 10,
  vs: { infantry: 2, light: 0.8, heavy: 0.15 },
};

const CANNON_INCENDIARY: ShellSpec = {
  kind: 'shell',
  // Flies like the high-explosive shell, with half its punch: the fire does the rest.
  speed: 380,
  damage: 20,
  blastRadius: 20,
  tileDamage: 12,
  minRange: 30,
  maxRange: 320,
  spread: 0.01,
  incendiary: { dps: 6, duration: 3 },
  vs: { infantry: 1.4, heavy: 0.4 },
};

/**
 * The titan cannon's shells (SPEC §6.2): the heavy cannon's four, about half again as big, a little
 * slower out of the barrel (HE and incendiary) and reaching farther. Numbers are provisional.
 */
const TITAN_HE: ShellSpec = {
  kind: 'shell',
  speed: 360,
  damage: 60,
  blastRadius: 24,
  tileDamage: 110,
  minRange: 34,
  maxRange: 360,
  spread: 0.01,
  vs: { infantry: 0.6 },
};
const TITAN_AP: BulletSpec = {
  kind: 'bullet',
  speed: 760,
  damage: 85,
  tileDamage: 30,
  range: 470,
  spread: 0.004,
  vs: { infantry: 0.4, heavy: 1.5 },
  penetration: 0.6,
};
const TITAN_CANISTER: BulletSpec = {
  kind: 'bullet',
  // Tightened with the heavy cannon's (Dec 2026; spread 0.22, range 140, 7 a pellet before).
  speed: 420,
  damage: 8,
  tileDamage: 6,
  range: 170,
  spread: 0.16,
  pellets: 14,
  vs: { infantry: 2, light: 0.8, heavy: 0.15 },
};
const TITAN_INCENDIARY: ShellSpec = {
  kind: 'shell',
  speed: 360,
  damage: 30,
  blastRadius: 26,
  tileDamage: 18,
  minRange: 34,
  maxRange: 360,
  spread: 0.01,
  incendiary: { dps: 6, duration: 4 },
  vs: { infantry: 1.4, heavy: 0.4 },
};

/** The siege howitzer's shells (SPEC §6.2). Numbers are provisional. */
const HOWITZER_HE: ShellSpec = {
  kind: 'shell',
  // Slow and lobbed: it sails over cover and levels whatever is around the aim point. Weapon balance
  // (Dec 2026): quicker and harder (speed 210, 55 before), so it lands on what it was aimed at.
  speed: 240,
  damage: 62,
  blastRadius: 34,
  tileDamage: 150,
  minRange: 70,
  maxRange: 380,
  spread: 0.02,
  lobbed: true,
  vs: { infantry: 0.8 },
};
const HOWITZER_INCENDIARY: ShellSpec = {
  kind: 'shell',
  // A firestorm dropped over cover: little blast, and a whole block or stand of trees alight.
  speed: 240,
  damage: 24,
  blastRadius: 36,
  tileDamage: 15,
  minRange: 70,
  maxRange: 380,
  spread: 0.02,
  lobbed: true,
  incendiary: { dps: 6, duration: 4 },
  vs: { infantry: 1.4, heavy: 0.4 },
};

/**
 * The ballistic missile (SPEC §6): launched straight up, it comes down on the aim point a couple of
 * seconds later with a blast that craters the ground around it. Shared by the L launcher and the
 * trailer's missile erector.
 */
const BALLISTIC: ShellSpec = {
  kind: 'shell',
  speed: 170,
  damage: 110,
  blastRadius: 48,
  // Enough to crater all the open ground in the blast (`SCARS`, content/terrain.ts).
  tileDamage: 320,
  minRange: 110,
  maxRange: 440,
  spread: 0.01,
  lobbed: true,
  vertical: true,
  look: 'ballistic',
  ignites: 0.3,
  vs: { heavy: 1.2 },
};

/** The siege cannon's shell, and the twin siege cannon's: one object, so an edit to it changes both guns. */
const SIEGE_SHELL: ShellSpec = {
  kind: 'shell',
  speed: 250,
  damage: 26,
  blastRadius: 8,
  tileDamage: 60,
  minRange: 0,
  maxRange: 280,
  spread: 0.025,
};

/** The missile launcher's missile, and the barrage pod's (one object, as `SIEGE_SHELL` is). */
const LAUNCHER_MISSILE: MissileSpec = {
  kind: 'missile',
  // Slow, so point defense gets a few shots at each one.
  speed: 105,
  turnRate: 2.2,
  damage: 9,
  blastRadius: 0,
  tileDamage: 15,
  range: 340,
  spread: 0.35,
  lockRadius: 0,
  // Top-attack warheads seek the weapon mounts.
  strike: { target: 'hardpoints', bypass: 0.5 },
};

export const WEAPONS: Record<WeaponId, WeaponDef> = {
  heavyCannon: {
    id: 'heavyCannon',
    size: 'L',
    mass: 110,
    name: 'Heavy cannon',
    short: 'Cannon',
    blurb: 'Slow, heavy shells: HE, AP, canister, or incendiary.',
    role: 'main',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 1.5,
    muzzle: 28,
    traverseDegPerSec: 0,
    projectile: CANNON_HE,
    shells: { he: CANNON_HE, ap: CANNON_AP, canister: CANNON_CANISTER, incendiary: CANNON_INCENDIARY },
  },
  // The heavy cannon's big brother (user's request, Nov 2026): the same gun and shells, bigger. It
  // hits about half again as hard, a little less often, and weighs as much as the howitzer.
  titanCannon: {
    id: 'titanCannon',
    size: 'L',
    mass: 150,
    name: 'Titan cannon',
    short: 'Titan',
    blurb: 'The heavy cannon, bigger: the same four shells, half again the punch.',
    role: 'main',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 2,
    muzzle: 34,
    traverseDegPerSec: 0,
    projectile: TITAN_HE,
    shells: { he: TITAN_HE, ap: TITAN_AP, canister: TITAN_CANISTER, incendiary: TITAN_INCENDIARY },
  },
  autocannon: {
    id: 'autocannon',
    size: 'M',
    mass: 40,
    name: 'Autocannon',
    short: 'Autocannon',
    blurb: 'A steady stream of rounds; good on light vehicles.',
    role: 'secondary',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.2,
    muzzle: 8,
    traverseDegPerSec: 220,
    projectile: { kind: 'bullet', speed: 360, damage: 6, tileDamage: 4, range: 230, spread: 0.035, vs: { infantry: 0.7, heavy: 0.4 } },
  },
  missileRack: {
    id: 'missileRack',
    size: 'M',
    mass: 55,
    name: 'Missile rack',
    short: 'Missiles',
    blurb: 'Lock-on salvos of four; hits anything hard.',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    reload: 5,
    muzzle: 2,
    traverseDegPerSec: 0,
    ammo: 24,
    salvo: { count: 4, interval: 0.12 },
    projectile: {
      kind: 'missile',
      speed: 170,
      turnRate: 4.5,
      damage: 26,
      blastRadius: 14,
      tileDamage: 40,
      range: 440,
      spread: 0.5,
      lockRadius: 40,
    },
  },
  // Built into the trailer's missile pod (content/trailer.ts), not sold on its own. Its mass is the module's.
  podMissiles: {
    id: 'podMissiles',
    name: 'Pod missiles',
    short: 'Pod msl',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    reload: 5,
    muzzle: 2,
    traverseDegPerSec: 0,
    ammo: 12,
    salvo: { count: 3, interval: 0.14 },
    projectile: {
      kind: 'missile',
      speed: 170,
      turnRate: 4.5,
      damage: 26,
      blastRadius: 14,
      tileDamage: 40,
      range: 440,
      spread: 0.6,
      lockRadius: 40,
    },
  },
  // Weapon balance (Dec 2026): it ran dry and overloaded the stock hull (150 t, 16 shells, 3.8 s).
  siegeHowitzer: {
    id: 'siegeHowitzer',
    size: 'L',
    mass: 140,
    name: 'Siege howitzer',
    short: 'Howitzer',
    blurb: 'Lobbed over cover; levels everything at the cursor.',
    role: 'main',
    category: 'munitions',
    damageKind: 'blast',
    reload: 3.4,
    muzzle: 24,
    traverseDegPerSec: 0,
    ammo: 22,
    projectile: HOWITZER_HE,
    shells: { he: HOWITZER_HE, incendiary: HOWITZER_INCENDIARY },
  },
  rotaryGun: {
    id: 'rotaryGun',
    size: 'M',
    mass: 45,
    name: 'Rotary gun',
    short: 'Rotary',
    blurb: 'A hail of bullets; shreds infantry, short reach.',
    role: 'secondary',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.07,
    muzzle: 9,
    traverseDegPerSec: 260,
    // Weapon balance (Dec 2026): reach 170 and ×0.2 on heavy armor before. It shares the cursor with
    // the main gun, which is mostly on something armored, and did nothing there.
    projectile: { kind: 'bullet', speed: 380, damage: 2.4, tileDamage: 2, range: 190, spread: 0.06, vs: { infantry: 1.6, heavy: 0.3 } },
  },
  flakCannon: {
    id: 'flakCannon',
    size: 'M',
    mass: 50,
    name: 'Flak cannon',
    short: 'Flak',
    blurb: 'Airburst shells at the cursor; scatters infantry.',
    role: 'secondary',
    category: 'ballistic',
    damageKind: 'blast',
    reload: 0.55,
    muzzle: 8,
    traverseDegPerSec: 200,
    projectile: {
      kind: 'shell',
      // Airburst at the cursor: a spray of fragments that shreds troops and soft vehicles. Weapon
      // balance (Dec 2026): a wider burst reaching farther (7 over 14 to 220 before), so it isn't
      // the rotary gun's weaker twin: the rotary hoses what's close, the flak bursts over groups.
      speed: 320,
      damage: 9,
      blastRadius: 18,
      tileDamage: 6,
      minRange: 25,
      maxRange: 240,
      spread: 0.03,
      vs: { infantry: 1.5, heavy: 0.3 },
    },
  },
  bunkerBuster: {
    id: 'bunkerBuster',
    size: 'M',
    mass: 70,
    name: 'Bunker-buster missiles',
    short: 'Busters',
    blurb: 'Slow heavy pairs; crack heavy armor and buildings.',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    reload: 7,
    muzzle: 2,
    traverseDegPerSec: 0,
    ammo: 10,
    salvo: { count: 2, interval: 0.3 },
    projectile: {
      kind: 'missile',
      speed: 125,
      turnRate: 2.5,
      damage: 60,
      blastRadius: 10,
      tileDamage: 180,
      range: 440,
      spread: 0.25,
      lockRadius: 40,
      vs: { heavy: 1.4, infantry: 0.5 },
    },
  },
  mortar: {
    id: 'mortar',
    size: 'M',
    mass: 60,
    name: 'Mortar',
    short: 'Mortar',
    blurb: 'Lobs shells onto units behind cover.',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // Weapon balance (Dec 2026): it was the weakest M weapon, worse than an empty slot (2.2 s, 30
    // rounds, 14 over 16 before).
    reload: 2,
    muzzle: 6,
    traverseDegPerSec: 120,
    ammo: 40,
    projectile: {
      kind: 'shell',
      // Lobbed: drops on units the direct-fire guns can't see past cover.
      speed: 170,
      damage: 20,
      blastRadius: 20,
      tileDamage: 30,
      minRange: 60,
      maxRange: 260,
      spread: 0.03,
      lobbed: true,
      vs: { infantry: 1.3, heavy: 0.5 },
    },
  },
  apGuns: {
    id: 'apGuns',
    size: 'S',
    mass: 12,
    name: 'Anti-personnel guns',
    short: 'AP guns',
    blurb: 'Short-range bullets that cut down infantry.',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.14,
    muzzle: 4,
    traverseDegPerSec: 300,
    projectile: {
      kind: 'bullet',
      speed: 300,
      damage: 2,
      tileDamage: 1,
      // Weapon balance (Dec 2026): 75 before, inside the infantry's rocket range (130), so the
      // squads that go for the treads fired from where the guns couldn't answer.
      range: 110,
      spread: 0.09,
      vs: { infantry: 2.5, light: 0.5, heavy: 0.1 },
    },
  },
  pdLaser: {
    id: 'pdLaser',
    size: 'S',
    mass: 16,
    name: 'Point-defense laser',
    short: 'PD laser',
    blurb: 'Zaps incoming missiles and shells; uses power.',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.3,
    muzzle: 2,
    traverseDegPerSec: 720,
    power: 4.4,
    // A soldier in the air (SPEC §7.7): its missile odds, 5 a hit (about 14 a second).
    projectile: { kind: 'intercept', range: 85, chance: { shell: 0.4, missile: 0.85 }, air: { chance: 0.85, damage: 5 } },
  },
  pdGuns: {
    id: 'pdGuns',
    size: 'S',
    mass: 14,
    name: 'Point-defense guns',
    short: 'PD guns',
    blurb: 'Shoots down missiles; no power, less reliable.',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.2,
    muzzle: 4,
    traverseDegPerSec: 540,
    // No power cost, but less reliable than the laser (SPEC §6). A soldier in the air: its missile odds, 3 a hit (about 9 a second).
    projectile: { kind: 'intercept', range: 70, chance: { shell: 0.25, missile: 0.6 }, air: { chance: 0.6, damage: 3 } },
  },
  // Lasers (SPEC §6): one per hardpoint size. Instant, precise, no ammo; every shot costs power.
  pulseLaser: {
    id: 'pulseLaser',
    size: 'S',
    mass: 14,
    name: 'Pulse laser',
    short: 'Pulse lsr',
    blurb: 'Auto laser; picks off infantry. Uses power.',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.4,
    muzzle: 4,
    traverseDegPerSec: 360,
    power: 1.65,
    projectile: { kind: 'beam', damage: 4, tileDamage: 2, range: 110, spread: 0.01, ignites: 0.02, vs: { infantry: 1.4, heavy: 0.3 } },
  },
  beamLaser: {
    id: 'beamLaser',
    size: 'M',
    mass: 45,
    name: 'Beam laser',
    short: 'Beam lsr',
    blurb: 'A precise beam on anything; drains power fast.',
    role: 'secondary',
    category: 'energy',
    damageKind: 'heat',
    // Pulses fast enough to read as one continuous beam: 17.6 power/s against the reactor's 10.
    reload: 0.1,
    muzzle: 9,
    traverseDegPerSec: 240,
    power: 1.76,
    projectile: { kind: 'beam', damage: 2.4, tileDamage: 1.5, range: 260, spread: 0.004, ignites: 0.04 },
  },
  heavyLaser: {
    id: 'heavyLaser',
    size: 'L',
    mass: 120,
    name: 'Heavy laser',
    short: 'Hvy laser',
    blurb: 'Instant long-range strikes; no splash, big power.',
    role: 'main',
    category: 'energy',
    damageKind: 'heat',
    reload: 1.3,
    muzzle: 28,
    traverseDegPerSec: 0,
    // 16.5 a shot since the user's +10% on laser power (Nov 22, 2026). Weapon balance (Dec 2026):
    // 50 damage (42 before), when this Gen 2 gun fell short of the heavy cannon.
    power: 16.5,
    projectile: { kind: 'beam', damage: 50, tileDamage: 45, range: 420, spread: 0.002, ignites: 0.6, vs: { infantry: 0.6, heavy: 1.15 } },
  },
  plasmaThrower: {
    id: 'plasmaThrower',
    size: 'M',
    mass: 55,
    name: 'Plasma thrower',
    short: 'Plasma',
    blurb: 'Globs that burn on the ground. Never drive over it.',
    role: 'secondary',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.9,
    muzzle: 9,
    traverseDegPerSec: 180,
    power: 9,
    projectile: {
      kind: 'shell',
      // A slow glob that splashes at the cursor and leaves a pool burning for a few seconds.
      speed: 200,
      damage: 10,
      blastRadius: 14,
      tileDamage: 30,
      minRange: 40,
      maxRange: 170,
      spread: 0.03,
      pool: { radius: 13, duration: 3, dps: 8, tileDps: 20 },
    },
  },
  swarmPod: {
    id: 'swarmPod',
    size: 'M',
    mass: 50,
    name: 'Swarm missile pod',
    short: 'Swarm',
    blurb: 'Eight small missiles, each to its own target.',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    // Next to no wait between salvos (user's call, Nov 2026; it was 6 s): the pod is ready again as
    // soon as the last missile is away, so its ammo is what holds it back.
    reload: 0.4,
    muzzle: 2,
    traverseDegPerSec: 0,
    // Weapon balance (Dec 2026): 12 before. With next to no reload the pod empties fast, and twelve
    // salvos ran dry early in a battle: a big burst, then nothing.
    ammo: 18,
    // A quick ripple: the pod empties in about half a second, missiles fanning out to their targets.
    salvo: { count: 8, interval: 0.06 },
    projectile: {
      kind: 'missile',
      // Small, quick, and agile: light warheads that shred troops and soft vehicles, not tanks.
      speed: 200,
      turnRate: 6.5,
      // The user, Dec 19, 2026: "increase the damage caused by swarm missiles 10%" (9 before).
      damage: 9.9,
      blastRadius: 8,
      tileDamage: 10,
      range: 400,
      spread: 0.9,
      lockRadius: 40,
      swarm: true,
      vs: { infantry: 1.3, heavy: 0.45 },
    },
  },
  empEmitter: {
    id: 'empEmitter',
    size: 'M',
    mass: 40,
    name: 'EMP emitter',
    short: 'EMP',
    blurb: 'A pulse that stops vehicles dead for a few seconds and kills mines.',
    // On Auto it waits for a crowd (`EMP.autoMin` vehicles in reach), a bomb truck, a missile, or a
    // swept mine in the hull's path (`EMP.mineAhead`).
    role: 'auto',
    category: 'energy',
    damageKind: 'none',
    // Weapon balance (Dec 2026): 9 s before. A quicker cycle kills more mines in the hull's path and
    // catches more vehicles; a longer stun (5 s) was tried and measured no better.
    reload: 7,
    muzzle: 0,
    traverseDegPerSec: 0,
    // Half a stock capacitor: firing it leaves little for the lasers.
    power: 30,
    projectile: { kind: 'pulse', radius: 130, stun: 3.5, stunVs: { heavy: 0.6 } },
  },
  flamethrower: {
    id: 'flamethrower',
    size: 'M',
    mass: 45,
    name: 'Flamethrower',
    short: 'Flamer',
    blurb: 'Sets troops, trees, and buildings burning. Short reach.',
    role: 'auto',
    category: 'munitions',
    damageKind: 'heat',
    // A steady gout: ten licks a second, fuel counted per lick (250 is about 25 s of flame).
    reload: 0.1,
    muzzle: 11,
    traverseDegPerSec: 200,
    ammo: 250,
    // Weapon balance (Dec 2026): reach 90 and 1.6 a lick before. It rarely reached anything:
    // troops with rockets stand off at 130.
    projectile: {
      kind: 'flame',
      damage: 1.8,
      tileDamage: 1,
      range: 115,
      cone: 0.2,
      spread: 0,
      burn: { dps: 5, duration: 3 },
      vs: { infantry: 1.6, light: 0.8, heavy: 0.3 },
    },
  },
  railgun: {
    id: 'railgun',
    size: 'L',
    mass: 125,
    name: 'Railgun',
    short: 'Railgun',
    blurb: 'A slug through every unit in a line; ignores armor.',
    role: 'main',
    category: 'energy',
    damageKind: 'kinetic',
    reload: 2.3,
    muzzle: 30,
    traverseDegPerSec: 0,
    power: 24,
    // Through the front armor as if it weren't there; best on heavy armor, wasted on troops. Weapon
    // balance (Dec 2026): 70 a slug every 2.6 s before, when the heavy cannon's AP out-hit it on armor.
    projectile: { kind: 'rail', damage: 90, tileDamage: 60, range: 440, spread: 0.002, falloff: 0.8, wallLoss: 0.55, penetration: 1, vs: { infantry: 0.5, heavy: 1.3 } },
  },
  ballisticMissile: {
    id: 'ballisticMissile',
    size: 'L',
    mass: 130,
    name: 'Ballistic missile launcher',
    short: 'Ballistic',
    blurb: 'One huge missile, arcing in: a crater and a blast.',
    role: 'main',
    category: 'munitions',
    damageKind: 'blast',
    reload: 6,
    muzzle: 4,
    traverseDegPerSec: 0,
    // Weapon balance (Dec 2026): 6 before; the turret sat idle for most of a battle once they were gone.
    ammo: 9,
    projectile: BALLISTIC,
  },
  // Built into the trailer's missile erector (content/trailer.ts), not sold on its own. Its mass is the module's.
  erectorMissile: {
    id: 'erectorMissile',
    name: 'Erector missile',
    short: 'Erector',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    reload: 8,
    muzzle: 4,
    traverseDegPerSec: 0,
    ammo: 2,
    projectile: BALLISTIC,
  },
  // Built into the trailer's BFR cradle (content/trailer.ts), not sold on its own; a depot sells the
  // next rocket (SPEC §6 "BFR", §15 "The BFR and the railgun's wake (Dec 7)"). The ballistic
  // missile's big brother: half a second lighting on the cradle, then 2.5 s in the air wherever it's
  // going, and a blast that catches the Behemoth too.
  bfr: {
    id: 'bfr',
    name: 'BFR',
    short: 'BFR',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    reload: 8,
    muzzle: 4,
    traverseDegPerSec: 0,
    ammo: 1,
    triggerOnly: true,
    projectile: {
      ...BALLISTIC,
      // Full damage at the middle, half at the edge, like every blast. Point defense can't stop it.
      damage: 320,
      blastRadius: 90,
      // Half of it at the edge still craters open ground and brings down the stoutest cover a battle
      // has (a bunker, 360), so everything in the ring is levelled; rock stands.
      tileDamage: 720,
      minRange: 150,
      maxRange: 520,
      unstoppable: true,
      look: 'bfr',
      ignition: 0.5,
      flight: 2.5,
      hitsOwn: true,
    },
  },
  arcProjector: {
    id: 'arcProjector',
    size: 'L',
    mass: 115,
    name: 'Arc projector',
    short: 'Arc proj',
    blurb: 'Lightning that leaps from unit to unit. Big power.',
    role: 'main',
    category: 'energy',
    damageKind: 'heat',
    reload: 1.5,
    muzzle: 26,
    traverseDegPerSec: 0,
    power: 18,
    // Weapon balance (Dec 2026): 28 a bolt before.
    projectile: { kind: 'arc', damage: 32, tileDamage: 10, range: 240, spread: 0.01, jumps: 4, jumpRange: 70, falloff: 0.75, vs: { infantry: 1.3, heavy: 0.7 } },
  },
  // The railgun's smaller sibling: quicker, cheaper on power, through a unit or two rather than a column.
  coilgun: {
    id: 'coilgun',
    size: 'M',
    mass: 50,
    name: 'Coilgun',
    short: 'Coilgun',
    blurb: 'Fast flat slugs that go through a unit or two.',
    role: 'secondary',
    category: 'energy',
    damageKind: 'kinetic',
    reload: 0.8,
    muzzle: 11,
    traverseDegPerSec: 200,
    // 12 a shot and a reach of 289 since Nov 2026 (the user's cut: 6 and 340 before).
    power: 12,
    // Weapon balance (Dec 2026): 22 a slug and ×1 on light vehicles before, when it was the best M
    // weapon against everything but troops; now it's the M slot's armor-breaker.
    projectile: { kind: 'rail', damage: 20, tileDamage: 15, range: 289, spread: 0.006, falloff: 0.6, wallLoss: 0.3, penetration: 0.6, vs: { infantry: 0.6, light: 0.75, heavy: 1.1 } },
  },
  // The arc projector's small, automatic cousin: short leaps through troops close to the hull.
  teslaCoil: {
    id: 'teslaCoil',
    size: 'S',
    mass: 16,
    name: 'Tesla coil',
    short: 'Tesla',
    blurb: 'Auto lightning that leaps through nearby troops.',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.7,
    muzzle: 3,
    traverseDegPerSec: 360,
    power: 3,
    // Weapon balance (Dec 2026): reach 90 before, inside the infantry's rockets.
    projectile: { kind: 'arc', damage: 6, tileDamage: 2, range: 115, spread: 0.01, jumps: 2, jumpRange: 45, falloff: 0.7, vs: { infantry: 1.4, heavy: 0.3 } },
  },
  rocketArtillery: {
    id: 'rocketArtillery',
    size: 'M',
    mass: 55,
    name: 'Rocket artillery',
    short: 'Rkt arty',
    blurb: 'Ten rockets carpet the ground around the cursor.',
    role: 'missile',
    category: 'munitions',
    damageKind: 'blast',
    // Weapon balance (Dec 2026): twelve rockets of 9 over 12, scattered 32, every 8 s, 10 salvos,
    // ×0.4 on heavy armor before: it hardly killed anything. Now fewer, bigger rockets on a tighter
    // carpet that breaks up dug-in positions; still poor on anything quick.
    reload: 6,
    muzzle: 4,
    traverseDegPerSec: 0,
    ammo: 12,
    // A ripple under a second long; a salvo is one shot of ammo.
    salvo: { count: 10, interval: 0.07 },
    projectile: {
      kind: 'shell',
      // Unguided, over cover, each landing somewhere in the zone: a carpet, not a precise strike.
      speed: 260,
      damage: 18,
      blastRadius: 15,
      tileDamage: 25,
      minRange: 80,
      maxRange: 360,
      spread: 0,
      lobbed: true,
      scatter: 22,
      look: 'rocket',
      vs: { infantry: 1.3, heavy: 0.7 },
    },
  },
  thermobaric: {
    id: 'thermobaric',
    size: 'M',
    mass: 50,
    name: 'Thermobaric launcher',
    short: 'Thermo',
    blurb: 'Lobbed canisters burst into fireballs that set all alight.',
    role: 'secondary',
    category: 'munitions',
    damageKind: 'blast',
    reload: 2.4,
    muzzle: 9,
    traverseDegPerSec: 160,
    // Weapon balance (Dec 2026): 18 before; it ran dry in nearly every battle.
    ammo: 22,
    projectile: {
      kind: 'shell',
      speed: 190,
      damage: 18,
      blastRadius: 22,
      tileDamage: 40,
      minRange: 50,
      maxRange: 230,
      spread: 0.03,
      lobbed: true,
      incendiary: { dps: 6, duration: 3 },
      look: 'canister',
      vs: { infantry: 1.6, heavy: 0.5 },
    },
  },
  lightTankGun: {
    id: 'lightTankGun',
    name: 'Light tank gun',
    short: 'Tank gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 2.4,
    muzzle: 8,
    traverseDegPerSec: 180,
    projectile: {
      kind: 'shell',
      speed: 200,
      damage: 5,
      blastRadius: 0,
      tileDamage: 6,
      minRange: 0,
      maxRange: 220,
      spread: 0.07,
    },
  },
  heavyTankGun: {
    id: 'heavyTankGun',
    name: 'Heavy tank gun',
    short: 'Heavy gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 3.6,
    muzzle: 13,
    traverseDegPerSec: 70,
    projectile: {
      kind: 'shell',
      speed: 230,
      damage: 12,
      blastRadius: 0,
      tileDamage: 20,
      minRange: 0,
      maxRange: 240,
      spread: 0.035,
    },
  },
  infantryRockets: {
    id: 'infantryRockets',
    name: 'Anti-tank rockets',
    short: 'Rockets',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    reload: 3.4,
    muzzle: 3,
    traverseDegPerSec: 360,
    projectile: {
      kind: 'shell',
      speed: 150,
      damage: 5,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 130,
      spread: 0.06,
      // Aimed low at the running gear: ignores the armor (SPEC §5.1).
      strike: { target: 'treads', bypass: 1 },
    },
  },
  rifle: {
    // An infantry regiment's rifleman's rifle (SPEC §7.12): a bullet, so the hull's point defense lets
    // it be, at the hull's armor by arc and at a drone in reach. Each round does very little (the gun
    // truck's shell is 3); sixteen of them keep the hits coming. Reach a little past the squad's 115
    // (`EnemyDef.fireRange` 130; the round flies on to 150, so it reaches the hull's far side).
    id: 'rifle',
    name: 'Rifle',
    short: 'Rifle',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 1.6,
    muzzle: 3,
    traverseDegPerSec: 360,
    projectile: { kind: 'bullet', speed: 330, damage: 0.35, tileDamage: 0.5, range: 150, spread: 0.05 },
  },
  jumpRocket: {
    // A jump trooper's anti-armor rocket (SPEC §7.7): one a landing, from the ground, at the hull's
    // flank or rear armor. Short and direct; a shell, so the hull's point defense takes it as any rocket.
    id: 'jumpRocket',
    name: 'Jump-troop rocket',
    short: 'Rocket',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // Longer than a stand on the ground, so one a landing: the landing readies it.
    reload: 3,
    muzzle: 3,
    traverseDegPerSec: 360,
    projectile: { kind: 'shell', speed: 160, damage: 8, blastRadius: 0, tileDamage: 4, minRange: 0, maxRange: 90, spread: 0.04, look: 'rocket' },
  },
  guidedMissile: {
    id: 'guidedMissile',
    name: 'Guided missile',
    short: 'Guided',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    reload: 8,
    muzzle: 6,
    traverseDegPerSec: 120,
    projectile: {
      kind: 'missile',
      // One heavy warhead, flown in on the designator: point defense can still catch it.
      speed: 150,
      turnRate: 3.2,
      damage: 22,
      blastRadius: 0,
      tileDamage: 30,
      range: 320,
      spread: 0.03,
      lockRadius: 0,
      sight: true,
    },
  },
  launcherMissiles: {
    id: 'launcherMissiles',
    name: 'Missile launcher',
    short: 'Launcher',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    reload: 6.5,
    muzzle: 5,
    traverseDegPerSec: 90,
    salvo: { count: 3, interval: 0.28 },
    projectile: LAUNCHER_MISSILE,
  },
  trapdoorRocket: {
    id: 'trapdoorRocket',
    name: 'Anti-tank rocket',
    short: 'AT rocket',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // One rocket a lift of the lid (the lid's cycle paces it, not the reload).
    reload: 1,
    muzzle: 4,
    traverseDegPerSec: 360,
    projectile: {
      kind: 'shell',
      speed: 170,
      damage: 12,
      blastRadius: 0,
      tileDamage: 10,
      minRange: 0,
      maxRange: 210,
      spread: 0.04,
    },
  },
  hedgeGunShot: {
    id: 'hedgeGunShot',
    name: 'Anti-tank gun',
    short: 'AT gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // A high-velocity round: flat and fast, one hard hit, then a long reload.
    reload: 4.5,
    muzzle: 9,
    traverseDegPerSec: 50,
    projectile: {
      kind: 'shell',
      speed: 400,
      damage: 16,
      blastRadius: 0,
      tileDamage: 20,
      minRange: 0,
      maxRange: 260,
      spread: 0.02,
    },
  },
  emplacementGun: {
    id: 'emplacementGun',
    name: 'Fortress gun',
    short: 'Fort gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // A heavy-tank gun on a fixed mount: slower to load, harder hitting, longer reach.
    reload: 4.2,
    muzzle: 14,
    traverseDegPerSec: 40,
    projectile: {
      kind: 'shell',
      speed: 250,
      damage: 18,
      blastRadius: 0,
      tileDamage: 30,
      minRange: 0,
      maxRange: 280,
      spread: 0.03,
    },
  },
  bunkerRockets: {
    id: 'bunkerRockets',
    name: 'Bunker rockets',
    short: 'Bunker AT',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    reload: 5.5,
    muzzle: 6,
    traverseDegPerSec: 120,
    salvo: { count: 2, interval: 0.22 },
    projectile: {
      kind: 'shell',
      speed: 170,
      damage: 4,
      blastRadius: 0,
      tileDamage: 6,
      minRange: 0,
      maxRange: 200,
      spread: 0.07,
      // Like the infantry's rockets: aimed low at the running gear.
      strike: { target: 'treads', bypass: 1 },
    },
  },
  towerGuns: {
    id: 'towerGuns',
    name: 'Tower autocannon',
    short: 'Tower guns',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 3,
    muzzle: 8,
    traverseDegPerSec: 90,
    // Bursts from up high: plunging fire into the weapon mounts.
    salvo: { count: 4, interval: 0.12 },
    projectile: {
      kind: 'shell',
      speed: 260,
      damage: 3,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 250,
      spread: 0.06,
      strike: { target: 'hardpoints', bypass: 0.3 },
    },
  },
  towerLaser: {
    // A heavy laser tower's beam projector (SPEC §7.11; `EnemyDef.laser` says how it lays and
    // fires): a heavy beam raking out along a fixed lane, everything it crosses hit once.
    id: 'towerLaser',
    name: 'Heavy laser tower',
    short: 'Lsr tower',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    // From the beam's end to the next lane: the user's "about 9 s".
    reload: 9,
    // The emitter head's tip (`LASER_TOWER` in render/oldPictures/placeholder.ts).
    muzzle: 17,
    traverseDegPerSec: 45,
    // `damage` on each thing the rake crosses, once (a railway gun shell is 45, a field battery's
    // volley four of 12); `tileDamage` on each standing structure it crosses: a house's 120, so it
    // cuts one down, and holes a wall (200) or a bunker (360). `range`: the tower's `fireRange`.
    projectile: { kind: 'beam', damage: 40, tileDamage: 120, range: 900, spread: 0 },
  },
  carLaser: {
    // A train's laser car's beam projector (SPEC §T6; `EnemyDef.laser` on `trainLaserCar` says how it
    // lays and fires): the tower's beam at a car's scale, raking out along a fixed lane.
    id: 'carLaser',
    name: 'Laser car',
    short: 'Lsr car',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    // From the beam's end to the next lane (the usual jitter on it).
    reload: 7,
    // The emitter's lens (`TRAIN_ART.laserEmitter` in render/oldPictures/placeholder.ts).
    muzzle: 13,
    traverseDegPerSec: 45,
    // `damage` on each thing the rake crosses, once (the tower's is 40); `tileDamage` on each
    // standing structure: the tower's, so it cuts a house down as the tower does. `range`: the car's `fireRange`.
    projectile: { kind: 'beam', damage: 22, tileDamage: 120, range: 300, spread: 0 },
  },
  hoverGun: {
    id: 'hoverGun',
    name: 'Hovercraft gun',
    short: 'Hover gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 1.8,
    muzzle: 6,
    traverseDegPerSec: 220,
    salvo: { count: 2, interval: 0.15 },
    projectile: {
      kind: 'shell',
      speed: 220,
      damage: 3,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 170,
      spread: 0.08,
    },
  },
  truckGun: {
    // A gun truck's twin gun on the bed, laid back over the tailgate (SPEC §4.4 Chase): short
    // bursts at a hull that's closing on the convoy.
    id: 'truckGun',
    name: 'Gun truck gun',
    short: 'Truck gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 2.2,
    muzzle: 5,
    traverseDegPerSec: 160,
    salvo: { count: 3, interval: 0.14 },
    projectile: {
      kind: 'shell',
      speed: 230,
      damage: 3,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 200,
      spread: 0.08,
    },
  },
  convoyPd: {
    // A convoy vehicle's point-defense gun (the user, Dec 6, 2026: "some convoy units should have a
    // point defense gun to shoot down behemoth shots at it", then "on all convoy for now"): a
    // quick-firing gun on a ring that knocks down shells and missiles coming at the vehicle.
    // `EnemyDef.pointDefense`; stepped by `stepEnemyPointDefense`.
    id: 'convoyPd',
    name: 'Convoy point defense',
    short: 'Convoy PD',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.9,
    muzzle: 3,
    traverseDegPerSec: 540,
    projectile: { kind: 'intercept', range: 70, chance: { shell: 0.3, missile: 0.5 } },
  },
  walkerPdLaser: {
    // A spider walker's point-defense laser (the user, Dec 6, 2026: "give spider walkers laser point
    // defense"): a small emitter on its back that burns down shells and missiles coming at it; a
    // beam, so a little surer than the convoy's gun. `EnemyDef.pointDefense`.
    id: 'walkerPdLaser',
    name: 'Walker point-defense laser',
    short: 'Walker PD',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.8,
    muzzle: 2,
    traverseDegPerSec: 720,
    projectile: { kind: 'intercept', range: 70, chance: { shell: 0.35, missile: 0.6 } },
  },
  // The combat drones' guns (SPEC §5.5 "Drone bays", §15 "Combat drones and ECM (Dec 7)"): fired by
  // the drones (`sim/drones.ts`), not from a hardpoint, so they have no size and are never sold. The
  // drone bay names its gun (`SentinelBayModule.gun`, `HunterBayModule.gun`).
  sentinelLaser: {
    // A sentinel's point-defense laser: the spider walker's odds, a shot every 0.8 s, 1 power a shot.
    id: 'sentinelLaser',
    name: 'Sentinel laser',
    short: 'Sentinel',
    role: 'auto',
    category: 'energy',
    damageKind: 'heat',
    reload: 0.8,
    muzzle: 0,
    traverseDegPerSec: 720,
    power: 1,
    projectile: { kind: 'intercept', range: 60, chance: { shell: 0.35, missile: 0.6 } },
  },
  hunterGun: {
    // A hunter's light gun: a burst every 0.5 s, one tracer round of 4 (×1.3 vs troops, ×0.5 vs heavy
    // armor), fired from its circle round the target.
    id: 'hunterGun',
    name: 'Hunter gun',
    short: 'Hunter',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 0.5,
    muzzle: 3,
    traverseDegPerSec: 720,
    projectile: {
      kind: 'bullet',
      speed: 320,
      damage: 4,
      tileDamage: 1,
      range: 70,
      spread: 0.05,
      vs: { infantry: 1.3, heavy: 0.5 },
    },
  },
  batteryShells: {
    id: 'batteryShells',
    name: 'Field battery',
    short: 'Battery',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // Between volleys: long enough to get clear and find the battery before the next one.
    reload: 7.5,
    muzzle: 12,
    traverseDegPerSec: 30,
    // Four guns in turn: the rounds land one after another across the zone.
    salvo: { count: 4, interval: 0.3 },
    barrage: { radius: 30, flight: 2.4 },
    projectile: {
      kind: 'shell',
      // Speed is set per round so each lands `barrage.flight` after it's fired.
      speed: 150,
      damage: 12,
      blastRadius: 14,
      tileDamage: 40,
      // It can't lay its guns on anything close: drive at the battery and the shells fall behind.
      minRange: 90,
      maxRange: 330,
      spread: 0,
      lobbed: true,
      // Plunging fire: some of it finds the deck mounts.
      strike: { target: 'hardpoints', bypass: 0.25 },
    },
  },
  monolithShells: {
    id: 'monolithShells',
    name: 'Monolith battery',
    short: 'Monolith',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // The Monolith's deck guns (SPEC §4.4): no unit carries them. `sim/monolith.ts` lays their zones
    // and times their rounds (`PURSUIT.battery`), so `reload`, the ranges, and the speed aren't read.
    reload: 9,
    muzzle: 0,
    traverseDegPerSec: 0,
    projectile: {
      kind: 'shell',
      speed: 150,
      // A field battery's shell, a little heavier: four to a mark.
      damage: 14,
      blastRadius: 16,
      tileDamage: 40,
      minRange: 0,
      maxRange: 1200,
      spread: 0,
      lobbed: true,
      // Plunging fire: some of it finds the deck mounts.
      strike: { target: 'hardpoints', bypass: 0.25 },
    },
  },
  monolithRocket: {
    id: 'monolithRocket',
    name: 'Monolith heavy rocket',
    short: 'Hvy rocket',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    // The Monolith's heavy rocket (SPEC §4.4): no unit carries it. `sim/monolith.ts` marks its zone
    // and times it (`PURSUIT.rocket`), so `reload`, the ranges, and the speed aren't read.
    reload: 24,
    muzzle: 0,
    traverseDegPerSec: 0,
    projectile: {
      kind: 'shell',
      speed: 150,
      // The railway gun's one huge round (§T7), from behind: a blast the size of its mark.
      damage: 45,
      blastRadius: 40,
      tileDamage: 200,
      minRange: 0,
      maxRange: 1200,
      spread: 0,
      lobbed: true,
      look: 'heavyRocket',
      strike: { target: 'hardpoints', bypass: 0.25 },
      unstoppable: true,
    },
  },
  siegeCannon: {
    id: 'siegeCannon',
    name: 'Siege cannon',
    short: 'Siege gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // The biggest gun an enemy vehicle carries: slow to load, and every round a real hit.
    reload: 5,
    muzzle: 20,
    traverseDegPerSec: 35,
    projectile: SIEGE_SHELL,
  },
  trainMissiles: {
    id: 'trainMissiles',
    name: 'Missile car rack',
    short: 'Rack',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    // The missile launcher's homing missiles, a pair at a time off an armored train (SPEC §T6).
    reload: 6.5,
    muzzle: 6,
    traverseDegPerSec: 90,
    salvo: { count: 2, interval: 0.3 },
    projectile: {
      kind: 'missile',
      speed: 105,
      turnRate: 2.2,
      damage: 9,
      blastRadius: 0,
      tileDamage: 15,
      range: 340,
      spread: 0.35,
      lockRadius: 0,
      strike: { target: 'hardpoints', bypass: 0.5 },
    },
  },
  trainAutocannon: {
    id: 'trainAutocannon',
    name: 'Train autocannon',
    short: 'Autocannon',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // An autocannon car's mount (SPEC §T6): bursts of light shells, shorter in reach than the train's guns.
    reload: 2.6,
    muzzle: 8,
    traverseDegPerSec: 150,
    salvo: { count: 4, interval: 0.11 },
    projectile: {
      kind: 'shell',
      speed: 280,
      damage: 2.5,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 230,
      spread: 0.06,
    },
  },
  trainFlamer: {
    id: 'trainFlamer',
    name: 'Engine flamethrower',
    short: 'Flamer',
    role: 'auto',
    category: 'munitions',
    damageKind: 'heat',
    // A train engine's flame projector (SPEC §T21): a two-second gout at whatever
    // comes close, then a pause while the pressure builds. Its licks scorch the hull's armor where
    // they land (`shootFlame`); the fuel it leaves burning on the ground is no worse than any other fire.
    reload: 3,
    muzzle: 5,
    traverseDegPerSec: 120,
    salvo: { count: 20, interval: 0.1 },
    projectile: {
      kind: 'flame',
      damage: 0.8,
      tileDamage: 1,
      range: 112.5,
      cone: 0.2,
      spread: 0,
      burn: { dps: 4, duration: 2 },
    },
  },
  scorcherFlamer: {
    id: 'scorcherFlamer',
    name: 'Scorcher flamethrower',
    short: 'Flamer',
    role: 'auto',
    category: 'munitions',
    damageKind: 'heat',
    // A Scorcher's flame projector (SPEC §7): the engines' fire on a car, with half their reach and
    // half their burst (a second of licks, about 8 on the hull against their 16), and their recovery.
    reload: 3,
    muzzle: 5,
    traverseDegPerSec: 240,
    salvo: { count: 10, interval: 0.1 },
    projectile: {
      kind: 'flame',
      damage: 0.8,
      tileDamage: 1,
      range: 58,
      cone: 0.2,
      spread: 0,
      burn: { dps: 4, duration: 2 },
    },
  },
  pitHowitzer: {
    id: 'pitHowitzer',
    name: 'Fortress howitzer',
    short: 'Howitzer',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // A howitzer pit's gun (SPEC §4.4 Breach): the howitzer car's fire from a hole in the wall. It
    // lobs over the wall, the rock, and anything else in front of it, so it needs no line to the hull.
    reload: 8,
    muzzle: 12,
    traverseDegPerSec: 40,
    salvo: { count: 2, interval: 0.4 },
    barrage: { radius: 26, flight: 2.6 },
    projectile: {
      kind: 'shell',
      // Speed is set per round so each lands `barrage.flight` after it's fired.
      speed: 150,
      damage: 14,
      blastRadius: 14,
      tileDamage: 40,
      // It can't lay its gun on anything close: get under it and its shells fall beyond the hull.
      minRange: 90,
      maxRange: 330,
      spread: 0,
      lobbed: true,
      strike: { target: 'hardpoints', bypass: 0.25 },
    },
  },
  trainHowitzer: {
    id: 'trainHowitzer',
    name: 'Train howitzer',
    short: 'Howitzer',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // A howitzer car's gun (SPEC §T6): the field battery's area fire, two rounds
    // on a smaller zone, from a car in view.
    reload: 8,
    muzzle: 12,
    traverseDegPerSec: 40,
    salvo: { count: 2, interval: 0.4 },
    barrage: { radius: 26, flight: 2.6 },
    projectile: {
      kind: 'shell',
      // Speed is set per round so each lands `barrage.flight` after it's fired.
      speed: 150,
      damage: 14,
      blastRadius: 14,
      tileDamage: 40,
      // It can't lay its gun on anything close: hug the train and its shells fall beyond the hull.
      minRange: 90,
      maxRange: 330,
      spread: 0,
      lobbed: true,
      strike: { target: 'hardpoints', bypass: 0.25 },
    },
  },
  trainRockets: {
    id: 'trainRockets',
    name: 'Rocket car rack',
    short: 'Rockets',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // A rocket car's ripple (SPEC §T6): six unguided rockets, wide of the mark as often as not.
    reload: 6,
    muzzle: 6,
    traverseDegPerSec: 70,
    salvo: { count: 6, interval: 0.14 },
    projectile: {
      kind: 'shell',
      speed: 190,
      damage: 4,
      blastRadius: 5,
      tileDamage: 12,
      minRange: 0,
      maxRange: 260,
      spread: 0.1,
    },
  },
  troopRockets: {
    id: 'troopRockets',
    name: 'Troop car rockets',
    short: 'Slits',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    // Riflemen with anti-tank rockets at a troop car's firing slits (SPEC §T6):
    // the infantry's rockets, two at a time, short range, at the running gear.
    reload: 3.4,
    muzzle: 6,
    traverseDegPerSec: 360,
    salvo: { count: 2, interval: 0.35 },
    projectile: {
      kind: 'shell',
      speed: 150,
      damage: 5,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 125,
      spread: 0.06,
      strike: { target: 'treads', bypass: 1 },
    },
  },
  railwayGunShell: {
    id: 'railwayGunShell',
    name: 'Railway gun',
    short: 'Rail gun',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    // One huge shell (SPEC §T7), laid on where the Behemoth will be when it lands.
    // Slower than it might be: the hull is at full speed the whole fight, with only its steering to get clear.
    reload: 11,
    muzzle: 30,
    traverseDegPerSec: 30,
    barrage: { radius: 40, flight: 3.5, spread: 0 },
    projectile: {
      kind: 'shell',
      // Speed is set per round so it lands `barrage.flight` after it's fired.
      speed: 150,
      damage: 45,
      blastRadius: 40,
      // Enough to crater all the open ground in its burst (`SCARS` in content/terrain.ts, at the
      // burst's half-strength edge); as enemy fire, it never breaks the line.
      tileDamage: 200,
      // It can't lay its gun on what's close: by then the car is in view and the shelling is over.
      minRange: 300,
      maxRange: 1200,
      spread: 0,
      lobbed: true,
      strike: { target: 'hardpoints', bypass: 0.25 },
      unstoppable: true,
    },
  },
  walkerGuns: {
    id: 'walkerGuns',
    name: 'Walker cannons',
    short: 'Twin cannon',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // Twin guns under the carapace: short bursts into the trailer or the rear plate.
    reload: 2.2,
    muzzle: 7,
    traverseDegPerSec: 160,
    salvo: { count: 4, interval: 0.1 },
    projectile: {
      kind: 'shell',
      speed: 280,
      damage: 3.5,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 210,
      spread: 0.05,
    },
  },
  siegeAutocannon: {
    id: 'siegeAutocannon',
    name: 'Siege tank autocannon',
    short: 'Rear gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 2.6,
    muzzle: 8,
    traverseDegPerSec: 140,
    salvo: { count: 3, interval: 0.12 },
    projectile: {
      kind: 'shell',
      speed: 280,
      damage: 3,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 220,
      spread: 0.05,
    },
  },
  apcAutocannon: {
    // The APC's light autocannon (SPEC §7.10: "a light autocannon", a medium gun of the rotary's
    // class): the siege tank's rear gun's numbers on a turret of its own, a weapon of its own so the
    // bench can tell whose rounds are whose.
    id: 'apcAutocannon',
    name: 'APC autocannon',
    short: 'Autocannon',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    reload: 2.6,
    muzzle: 7,
    traverseDegPerSec: 140,
    salvo: { count: 3, interval: 0.12 },
    projectile: {
      kind: 'shell',
      speed: 280,
      damage: 3,
      blastRadius: 0,
      tileDamage: 4,
      minRange: 0,
      maxRange: 220,
      spread: 0.05,
    },
  },
  twinSiegeCannon: {
    id: 'twinSiegeCannon',
    name: 'Twin siege cannon',
    short: 'Twin gun',
    role: 'auto',
    category: 'ballistic',
    damageKind: 'kinetic',
    // Two siege cannons on one turret (SPEC §7.1 twin siege tank): the pair a little slower to load
    // than the one (5 s), so with the aim a cycle is 7 s against the siege tank's 6: the twin's 52 a
    // cycle on the hull is about what the siege tank's two guns put on it together (26 a 6 s cycle,
    // and the rear autocannon's 9 a 3.1 s one).
    reload: 6,
    muzzle: 20,
    traverseDegPerSec: 35,
    // One barrel after the other at the same target.
    salvo: { count: 2, interval: 0.4 },
    barrels: [-3, 3],
    projectile: SIEGE_SHELL,
  },
  barragePod: {
    id: 'barragePod',
    name: 'Barrage pod',
    short: 'Pod',
    role: 'auto',
    category: 'munitions',
    damageKind: 'blast',
    caughtByReactive: true,
    // Six of the missile launcher's missiles rippled off a boxed pod (SPEC §7.1 barrage tank), at the
    // launcher's pace between them, then about twice the siege cannon's reload.
    reload: 10,
    muzzle: 6,
    traverseDegPerSec: 90,
    salvo: { count: 6, interval: 0.28 },
    projectile: LAUNCHER_MISSILE,
  },
};
