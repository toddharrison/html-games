import { alongside, ambusher, blocker, carrier, charge, commander, convoy, fixed, getaway, holdAhead, holdStretch, patrol, raider, skirmisher, skirmishLine, spotter, stalker, type BehaviorDef } from './behaviors';
import type { BiomeId } from './biomes';
import type { ObstacleClass } from './obstacles';
import type { UnitMobility } from './terrain';
import type { Gen } from './upgrades';
import type { TargetClass, WeaponId } from './weapons';

/**
 * Enemy unit definitions (SPEC §7). Where a unit drives is its behavior, a reusable piece with the
 * unit's own settings (content/behaviors.ts); weapons, armor, and the unit's special rules are here.
 */

export type EnemyId =
  | 'lightTank'
  | 'heavyTank'
  | 'missileLauncher'
  | 'infantry'
  | 'infantryRegiment'
  | 'sappers'
  | 'jumpTroops'
  | 'apc'
  | 'weaponsTeam'
  | 'gunEmplacement'
  | 'rocketBunker'
  | 'weaponTower'
  | 'howitzerPit'
  | 'laserTower'
  | 'hauler'
  | 'mineLayer'
  | 'gunTruck'
  | 'mobileRadar'
  | 'scrambler'
  | 'commandJeep'
  | 'hovercraft'
  | 'patrolBoat'
  | 'gunboat'
  | 'hedgehog'
  | 'scorcher'
  | 'commandPost'
  | 'mobilePost'
  | 'artillery'
  | 'siegeTank'
  | 'twinSiegeTank'
  | 'barrageTank'
  | 'hedgeGun'
  | 'bombTruck'
  | 'skiTroops'
  | 'trapdoorTeam'
  | 'spiderWalker'
  | 'trainEngine'
  | 'trainRailwayGun'
  | 'trainGunCar'
  | 'trainTwinGunCar'
  | 'trainAutocannonCar'
  | 'trainHowitzerCar'
  | 'trainRocketCar'
  | 'trainMissileCar'
  | 'trainLaserCar'
  | 'trainTroopCar'
  | 'trainMineCar'
  | 'trainAmmoCar'
  | 'trainBoxcar'
  | 'trainAmbushCar'
  | 'trainShieldCar'
  | 'trainCaboose';

/** Which side of a vehicle a hit lands on, relative to its hull heading (SPEC §7 "Facing armor"). */
export type Facing = 'front' | 'flank' | 'rear';

/** Damage multiplier for each facing. */
export type FacingArmor = Record<Facing, number>;

/**
 * Most vehicles: tougher from the front, soft from behind. Provisional (SPEC §16 Q13); the tank
 * destroyer (front ~×0.4) and fixed emplacements (front only) get their own.
 */
const VEHICLE_FACING: FacingArmor = { front: 0.75, flank: 1, rear: 1.5 };

/** Fixed emplacements: armored on the front only (SPEC §7), open behind. */
const EMPLACEMENT_FACING: FacingArmor = { front: 0.5, flank: 1, rear: 1.5 };

/** A superheavy: a glacis plate few guns get through, and the usual soft engine deck behind. */
const SUPERHEAVY_FACING: FacingArmor = { front: 0.5, flank: 1, rear: 1.6 };

/** An armored train's engine (SPEC §7.3): thick all round, no soft side. */
const ENGINE_FACING: FacingArmor = { front: 0.8, flank: 0.8, rear: 0.8 };

/** Rolling stock: the same plate on every side. */
const CAR_FACING: FacingArmor = { front: 1, flank: 1, rear: 1 };

/** An attack train's armored caboose: heavy plate all round. */
const CABOOSE_FACING: FacingArmor = { front: 0.6, flank: 0.6, rear: 0.6 };

/** A concrete bunker: thick all round, a little thinner at the back door. */
const BUNKER_FACING: FacingArmor = { front: 0.6, flank: 0.8, rear: 1 };

/**
 * The convoy hauler's jammer (SPEC §4.4), which the mobile radar carries too (§7.8, the user: "reuses
 * the ecm ability from the convoy"): one table, so an edit to it changes both.
 */
const CONVOY_ECM: NonNullable<EnemyDef['ecm']> = { range: 90, scatter: [20, 50] };

/**
 * Where a unit enters (`sim/spawner.ts`): ahead or behind the frame, ahead only, in cover ahead, or
 * dug in ahead near a side of the field ('edge': fixed units, which can't drive in from anywhere),
 * or dug into a hedgerow ahead, off the Behemoth's line ('hedge', SPEC §7.4 hedge gun; a wood if
 * there's no hedge), or dug into open sand beside the Behemoth's line ('burrow', SPEC §7.4
 * trapdoor team; a post's holes close together), or on a river battle's river ('water', SPEC §W4
 * boats: waiting on it at a post's line, or coming down it from ahead of the frame or up it from
 * astern, never across a bank; a deep draft waiting in a stretch of it ahead that the hull has not
 * reached; a battle with no such river fields none, whatever its mix says).
 * 'objective' units are placed by their battle mode (`sim/objective.ts`) and never drawn into a mix.
 */
export type SpawnPlacement = 'edges' | 'ahead' | 'cover' | 'edge' | 'hedge' | 'burrow' | 'water' | 'objective';

/**
 * What a unit's extra turret shoots at (SPEC §7 siege tank: each turret tracks its own target).
 * 'behemoth': the hull. 'support': the Behemoth's support first: a repair drone that's out, then
 * the trailer, then the hull. 'drone': the nearest drone of any kind within the gun's reach, else the
 * hull (SPEC §7.12 riflemen: a drone is what a rifle can really hurt). 'nearest': whichever of a
 * drone that's out, the trailer, and the hull is nearest, within the gun's reach (to the nearest
 * point of a hull or trailer, where the others measure to its middle) and inside its `arc` if it has
 * one; with none of them there it lays nothing, and rests on its arc's bearing (the Hedgehog's mounts).
 */
export type GunTarget = 'behemoth' | 'support' | 'drone' | 'nearest';

/** A turret beyond the unit's main one (which turns on the unit's center with `EnemyDef.weapon`). */
export interface EnemyTurretDef {
  weapon: WeaponId;
  /** Where it turns, in hull space (x forward, y to the right). */
  pivot: { x: number; y: number };
  turretDegPerSec: number;
  fireRange: number;
  /** It can't engage a target nearer than this (SPEC §7.1 barrage tank's pod); see `EnemyDef.minRange`. Missing = none. */
  minRange?: number;
  aimTime: number;
  target: GunTarget;
  /**
   * The part of the circle it covers (the Hedgehog's mounts): `half` degrees either side of `at`, a
   * bearing from the bow, clockwise (to the right). It turns only within it, holding at its edge, and
   * so fires only on what comes into it. Missing = it turns all the way round.
   */
  arc?: { at: number; half: number };
}

export interface EnemyDef {
  id: EnemyId;
  name: string;
  hp: number;
  /** Which weapon damage modifiers apply (SPEC §6 "best against"). */
  targetClass: TargetClass;
  /**
   * Damage multipliers by the side a direct hit strikes (SPEC §7). Splash counts as a flank hit
   * and lobbed shells as a rear (top) hit. Omitted = no facing (infantry).
   */
  facing?: FacingArmor;
  /**
   * Top speed it will back up at, keeping its front toward the Behemoth while it falls back. A
   * faster retreat turns tail and shows its rear (SPEC §7). 0 = never backs up.
   */
  reverseSpeed: number;
  /** Collision/hit radius in world units. */
  radius: number;
  /** What the Behemoth meets when it drives over this unit. */
  obstacle: ObstacleClass;
  /** How terrain slows it (tracked vehicles, troops on foot, or a hovercraft over water). */
  mobility: UnitMobility;
  /** Hides in concealing terrain (forest) until revealed (SPEC §4.5). */
  canHide: boolean;
  maxSpeed: number;
  accel: number;
  /** Turret traverse (deg/s); for infantry, how fast the squad turns to face a target. */
  turretDegPerSec: number;
  /** Null: unarmed (convoy vehicles). */
  weapon: WeaponId | null;
  /** What the main gun shoots at (default the hull; 'support': a drone that's out, then the trailer, then the hull). */
  target?: GunTarget;
  /** Engagement range for opening fire. */
  fireRange: number;
  /**
   * The main gun can't engage a target nearer than this (SPEC §7.1 barrage tank: its pod can't
   * bring its missiles round that tight). Inside it the gun starts no aim, and one under way is
   * dropped and its volley cut off, the reload already counting (`aimGun`, sim/enemies.ts). Missing = none.
   */
  minRange?: number;
  /**
   * Aim telegraph: seconds the unit visibly lines up before each shot, so the player can react.
   * Big attacks get longer telegraphs. Units only open fire while inside the visible frame
   * (SPEC §7 fairness rules).
   */
  aimTime: number;
  /** Where it drives, and its last-stand ring (content/behaviors.ts). */
  behavior: BehaviorDef;
  spawn: SpawnPlacement;
  /** What it costs from a battle's threat budget (posts, alert waves, last-stand waves). */
  threat: number;
  salvage: number;
  /** More turrets, each with its own weapon, aim, and target (SPEC §7 siege tank). Missing = just the main one. */
  turrets?: readonly EnemyTurretDef[];
  /**
   * Too big to crush (SPEC §7 siege tank): a ram at cruise speed deals this much damage (ram gear
   * adds to it, `RAM.gearDamage`) and shoves it aside, and it only dies if that finishes it.
   * Missing = crushed outright, like everything else.
   */
  ramDamage?: number;
  /**
   * The banner called when it first comes into view: for each unit (`per: 'unit'`, a mini-boss), or
   * only the first one of its kind in a run (`per: 'run'`, SPEC §7.4 biome units), or the first one
   * ever met (`per: 'first'`, every other unit: a discovery, kept in its own save, SPEC §9).
   */
  callout?: { text: string; per: 'unit' | 'run' | 'first' };
  /**
   * Laid for crossfire (SPEC §7.4 hedge gun): dug in facing across the field toward the Behemoth's
   * line, the gun turns only `arc` degrees either side of that, so it fires on the hull as it goes
   * by, into its flank, and never at it head-on.
   */
  crossfire?: { arc: number };
  /**
   * Its gun is mounted facing back (SPEC §4.4 gun truck): it turns only `arc` degrees either side of
   * straight astern, so it fires at what's chasing it and never ahead.
   */
  tailGun?: { arc: number };
  /**
   * A point-defense gun (an `intercept` weapon, SPEC §4.4 Chase): it shoots down the Behemoth's
   * shells and missiles coming at it, as the hull's own point defense does enemy rounds.
   */
  pointDefense?: WeaponId;
  /**
   * ECM (SPEC §4.4 Chase, the haulers): a missile of the Behemoth's locked on anything within `range`
   * of it loses its lock and its aim is thrown off by `scatter` (world units, a range), so it flies
   * to the wrong spot and bursts there. Missiles fired at a spot, not a unit, it can't touch.
   */
  ecm?: { range: number; scatter: readonly [number, number] };
  /** A biome's own unit (SPEC §7.4): found only in that biome, whatever the doctrine's mix says. */
  biome?: BiomeId;
  /**
   * The same plate on every face (the Hedgehog): every hit, direct, splash, or a lobbed shell, lands
   * as a direct hit on its front, by `facing.front`, and none throws a flank or rear hit's spark.
   */
  allRound?: true;
  /**
   * Its whole hull turns, in degrees a second, while any of its mounts has something in its arc and
   * reach (the Hedgehog: the user, Dec 28, 2026, "should spin and fire when one weapon is cooling
   * down"): a steady turn one way, so as a mount that has fired is reloading the next comes round to
   * bear. The mounts ride it. With nothing in reach it rests, and turns to its course as any unit does.
   */
  spin?: number;
  /**
   * Its fuel goes up when it dies (the Scorcher), however it dies: a blast of this size where it
   * stood, set off as explosive terrain's is (`MaterialDef.explodes`, `stepHazards`), hurting
   * whatever is in it, its own side included. `hot`: drawn in the blue flame's colours.
   */
  explodes?: { radius: number; damage: number; fuse: number; fire?: boolean; hot?: boolean };
  /**
   * It carries a bomb (SPEC §7.4 bomb truck): however it dies (shot, rammed, caught in a blast, or
   * driving into the hull) it goes up in a blast of this size, and the hull takes far more from it
   * at contact (`BOMB`). Enemy fire never sets it off: friendly fire passes it by.
   */
  bomb?: { radius: number; damage: number };
  /**
   * A lidded hole (SPEC §7.4 trapdoor team): shut, nothing touches it but the treads (rounds pass
   * over, blasts and splash do nothing, the autos and missile locks ignore it). It stays unseen until
   * it first opens or the sensors sweep it, and is marked from then on. Once the hull comes level,
   * the lid lifts for `lift` s (the telegraph), the team lines up and fires (`aimTime`), lingers
   * `linger` s, and shuts for `shut` s; a lid that's had no shot after `maxOpen` s shuts anyway.
   */
  trapdoor?: { lift: number; linger: number; shut: readonly [number, number]; maxOpen: number };
  /**
   * The aim telegraph is a lock-on (SPEC §7 heavy weapons team): a designator beam on the hull for
   * the whole `aimTime`, with a lock tone. Breaking the line of sight, or a hit on the unit, breaks
   * the lock, and it starts over after `relock` seconds.
   */
  lockOn?: { relock: number };
  /**
   * Fires from beyond the frame (SPEC §T7 railway gun): the one exception to the
   * rule that nothing fires from off screen. Only for area fire, whose marked zone is the warning.
   */
  offscreen?: boolean;
  /**
   * Masked (a train's ambush car, `sim/mask.ts`): it looks like something harmless (its art's
   * `masked` body) and its guns stay hidden and silent until the Behemoth comes within `range` of
   * it on screen, or a hit on it gives the game away. Then the mask comes off: `drop` s later its
   * guns start to lay.
   */
  masked?: { range: number; drop: number };
  /**
   * A shield on an arm (a train's shield car, `sim/shield.ts`): an armor plate `width` long held
   * `reach` from the unit's center, square to the arm, which swings toward the Behemoth at
   * `degPerSec` once it's within `range` (and back along the hull when it isn't). The plate stops
   * the Behemoth's direct fire: bullets, shells and missiles that aren't lobbed, beams, and slugs.
   */
  shield?: { reach: number; width: number; degPerSec: number; range: number };
  /** A sapper team's charge and how it gets it to the hull (SPEC §7.5, `sim/sappers.ts`). */
  sappers?: SapperDef;
  /** Never fielded in a run's opening battle (`battleWorldOptions`): the first fight stays the plain one it was. */
  notFirst?: true;
  /**
   * Bought on a random stream of its own (`drawUnit`, sim/spawner.ts): at the odds its weight gives
   * it in the whole mix, but a draw that doesn't buy it takes the numbers it would have with the unit
   * left out, so putting it in a mix changes no battle that never buys one (SPEC §7.7).
   */
  rare?: true;
  /**
   * Bought on a random stream of its own, apart from the rare units' shared one (`drawUnit`'s `own`;
   * SPEC §7.12 the infantry regiment): at the odds its weight gives it in the whole mix, and a draw
   * that doesn't buy it, or one with no such stream (a laser tower's or an APC's refill), takes the
   * numbers it would have with the unit left out, so neither battles without one nor the rare units'
   * odds change.
   */
  ownStream?: true;
  /** An infantry regiment (SPEC §7.12, `sim/regiment.ts`): one bought is `size` riflemen on foot, each a unit, whom any hit kills. */
  regiment?: RegimentDef;
  /** Jump troops (SPEC §7.7, `sim/jumpTroops.ts`): one bought is a pair of soldiers who leap after the hull. */
  jump?: JumpDef;
  /** A mobile radar (SPEC §7.8, `sim/radar.ts`): while it holds a track on the hull, the guns it serves shoot straighter. */
  radar?: RadarDef;
  /** A scrambler (SPEC §7.15, `sim/scrambler.ts`): while it holds a lock on the hull, the hull's driving inputs are switched. */
  scrambler?: ScramblerDef;
  /** A heavy laser tower (SPEC §7.11, `sim/laser.ts`): it marks a fixed lane with a harmless targeting laser, then burns its beam down it. */
  laser?: LaserDef;
  /** An APC (SPEC §7.10, `sim/apc.ts`): troops inside and riders on its deck, run up to the hull's line and let out there. */
  apc?: ApcDef;
  /** A command jeep (SPEC §7.13, `sim/command.ts`): the armed units within its radius reload faster. */
  command?: CommandDef;
  /** A boat (SPEC §W4, `sim/boat.ts`): it moves on water only, by its draft, at a share of the hull's own speed. */
  boat?: BoatDef;
  /**
   * The kind whose theme the music plays for it (SPEC §11.4; `HeatGauge`): the twin siege tank and
   * the barrage tank are heard as the siege tank, its stinger, march, and fall. Missing = its own.
   */
  theme?: EnemyId;
  /**
   * Its generation (SPEC §8.2a): set only on a copy of a row stepped above Gen 1 (`enemyAt`,
   * content/enemyGens.ts), never in the table. Missing = Gen 1.
   */
  gen?: Gen;
}

/**
 * A boat (SPEC §W4, `sim/boat.ts`). Both drafts float anywhere there is water (the channel, the
 * shallows along a bank, a ford, a shoal); its `draft` says how fast: 'shallow' at its full speed
 * everywhere, 'deep' at its full speed on deep water and slowed on shallows (`BOATS.shallows`). Its
 * `EnemyDef.mobility` says the same to the terrain ('shallowDraft', 'deepDraft': the two must
 * agree). Its top speed is `pace` × the hull's own rated
 * top speed (`ChassisDef.speed.top`, undamaged), and never more than its `EnemyDef.maxSpeed`: over 1
 * it keeps up with whichever hull it meets, flat out too (the patrol boat); between about 0.57 and
 * 1 it keeps up with that hull at cruise and is outrun only on its surge (the gunboat's 0.6; every
 * hull's cruise is 0.55 to 0.57 of its top speed); under that it is passed at cruise. Sunk in deep
 * water it leaves no wreck (`goesDown`).
 */
export interface BoatDef {
  draft: 'shallow' | 'deep';
  pace: number;
  /**
   * It holds its fire, its gun kept on the hull, until it bears at least this many degrees off the
   * hull's bow, so its shells come in on a flank or the rear and not on the bow (the gunboat: its
   * target is the flank armor; the jump troops' rule, `JumpDef.abaft`). Not while the hull is in the
   * river or on a bridge over it, nor in the last stand: then it fires from where it is. Unset: it
   * fires from anywhere in its range.
   */
  abaft?: number;
}

/**
 * What a mobile radar does for the guns round it (SPEC §7.8). While it holds a track (a line to the
 * hull, by the sight rules units fire by, and itself on screen), a unit of a kind in `serves` within
 * `reach` of it fires as its entry there says, decided as each round, missile, or zone round leaves.
 * No warning changes: not a glint, a zone's mark, a lock, a flight time, or a reload. Several radars
 * don't add up. It is never drawn from a mix: a post (or an alert wave's unit) with a gun it serves
 * buys one at the radar's weight in the battle's mix (a chance, not a draw weight; a wave's unit at
 * `wave` × that), one to a post, paid from what the post or the wave would otherwise bring.
 */
export interface RadarDef {
  /** How far from the radar (to the gun's middle) the guns it serves are. */
  reach: number;
  /** The guns it serves, and what a track does for each. */
  serves: Partial<Record<EnemyId, Served>>;
  /** A wave's served gun buys one at this share of a post's chance. */
  wave: number;
}

/**
 * What a scrambler does to the hull (SPEC §7.15, `sim/scrambler.ts`). It takes a lock on the hull by
 * the mobile radar's rules for a track (alive, not stunned, it and the hull in the frame, a line to the
 * hull, in sight), and the lock takes hold once it has been taken for `warning` s without a break (a
 * break starts it again). While any scrambler holds a lock, the hull's driving command has surge and
 * brake switched and left and right switched; the moment none does, it is the player's own again. It
 * is never drawn from a mix: a post buys one at its weight in the battle's mix (a chance, as the mobile
 * radar's), one to a post, paid from what the post would otherwise bring; no wave buys one.
 */
export interface ScramblerDef {
  /** Seconds of lock-taking, unbroken, before the lock takes hold and the controls switch. */
  warning: number;
}

/**
 * What a command jeep does for the units round it (SPEC §7.13, `sim/command.ts`). While it lives, is
 * not stunned, and is on screen, every armed enemy unit within `radius` of it (but a train's and the
 * Monolith's guns, which are not units of the field) reloads faster: the reload between its shots is
 * cut by `cut` (its reload counts down at 1 / (1 − `cut`) the pace). Nothing else changes: not an aim,
 * a glint, a lock, a zone's warning, a salvo's gaps, or a laser tower's targeting laser. Two jeeps
 * don't add up. It is never drawn from a mix: a post with units for it to command buys one at its
 * weight in the battle's mix (a chance, as the mobile radar's), and an alert wave at `wave` × that,
 * one to a post or a wave, paid from what the post or the wave would otherwise bring.
 */
export interface CommandDef {
  radius: number;
  cut: number;
  wave: number;
}

/**
 * A heavy laser tower's beam (SPEC §7.11, `sim/laser.ts`). It aims at where the hull will be, on its
 * present course and speed, when the beam fires (the strike point), and lays its targeting laser
 * from the emitter through that point and on, away from the tower, for `rake` (or to the field's
 * edge): the lane, fixed from then on. `aimTime` seconds later the beam touches down at the strike
 * point and rakes outward to the lane's end over `beam` s, hitting once each what it crosses within
 * `half` of the line (the weapon's `damage`), cutting standing structures (its `tileDamage`), and
 * setting alight what burns. The tower is tall: nothing on the ground
 * stops its line or its beam. It lays with the hull within `fireRange`, from anywhere on the field,
 * on screen or off: the one exception beside the railway gun's to the rule that nothing fires from
 * off screen, since the lane across the screen is the warning. It is never drawn from a mix: a post
 * buys one at its weight in the battle's mix (a chance, as the mobile radar's), and it is put down
 * once the hull is within its reach.
 *
 * A train's laser car (SPEC §T6, `trainLaserCar`) carries the same block at a car's scale, and keeps
 * the train's rules: it lays and fires only from inside the frame, holds its fire abandoned or in a
 * tunnel, and a lane it laid goes with no beam if the car leaves the frame, is stunned, abandoned,
 * or destroyed first. Its beam comes from the car where the car is (`sim/laser.ts`).
 */
export interface LaserDef {
  beam: number;
  rake: number;
  half: number;
}

/**
 * An APC's load and how it lets it out (SPEC §7.10, `sim/apc.ts`). A load is drawn when it is bought,
 * from the kinds here that the battle's mix fields, by these weights: one team inside, a second
 * `second` of the time (up to `seats`), and `ride` of the time a squad or a pair riding on the deck.
 * It costs the battle the APC's own threat and each one's. Those inside are not on the field until
 * they get out: nothing touches them, and they die with the APC. Riders are units on its deck,
 * carried there, holding their fire: what splashes on the deck catches them as it would anyone, and
 * a round without a blast that hits the APC (a bullet, solid shot, a beam) gives each `deckShare` of
 * its damage. Stopped to unload, the riders jump down at once and the ramp takes `ramp` s to come
 * down, then a team comes out every `each` s. Everyone let out stays in sight `show` s, wherever it
 * lands. A wave's troop of a kind it carries inside arrives in one at `wave` × its weight in the mix.
 * An infantry regiment (a kind with `EnemyDef.regiment`, SPEC §7.12) fills the hold alone, in place of
 * the teams: it is rolled for first, at its weight's share, on a stream of its own (`drawLoad`'s
 * `own`), so a load without one is drawn as it was; it comes down the ramp packed, then fans out.
 */
export interface ApcDef {
  inside: Partial<Record<EnemyId, number>>;
  seats: number;
  second: number;
  riders: Partial<Record<EnemyId, number>>;
  ride: number;
  /** Where riders sit on the deck (hull space): `x` along it, and `spacing` across between two soldiers of a pair. */
  deck: { x: number; spacing: number };
  ramp: number;
  /** How far behind its middle a team steps off the ramp (past the end of the drawn ramp), less the team's own radius. */
  back: number;
  each: number;
  deckShare: number;
  show: number;
  wave: number;
}

/** What a track does for a served gun: `zone` × the radius its rounds fall within (area fire), `spread` × its aim error, `turn` × a missile's turn rate. */
export interface Served {
  zone?: number;
  spread?: number;
  turn?: number;
}

/**
 * Jump troops (SPEC §7.7): two soldiers in powered armor. Each leaps (`air` s off the ground, up to
 * `leap` units), stands `ground` s, where it turns and fires its rocket (the unit's weapon; the
 * landing readies it), and leaps again; the two take turns, so one is down at every moment while
 * both live. It means to land beside the hull as the hull will be when it comes down: `ahead` of its
 * half-length forward of its middle (the hull drives past it while it stands) and `out` from its
 * side; never past the nose, and never nearer the frame's trailing edge than `inset`.
 */
export interface JumpDef {
  air: number;
  ground: number;
  leap: number;
  ahead: number;
  out: number;
  inset: number;
  /** Seconds after a landing until its jets will take it clear of the hull bearing down on it (any sooner, the treads take it). */
  ready: number;
  /** It leaps clear when the hull (or its trailer), driven on this many seconds, would be on it. */
  warn: number;
  /** Units it comes down clear of the hull's, the trailer's, and a train's footprint, as they will be then (beyond the crush distance). */
  clear: number;
  /** It fires only while it stands at least this far off the hull's bow (degrees, seen from the hull's middle), so its rocket strikes a flank or the rear. */
  abaft: number;
  /** How far apart the two are put down (units). */
  gap: number;
}

/**
 * An infantry regiment (SPEC §7.12): `size` riflemen, bought together at the unit's `threat`. They
 * arrive packed in one tile (`packSpots`, sim/regiment.ts) and fan out together, holding their fire,
 * into a wide skirmish line across the field (`lineSpots`, `fanOut`), taking `fan` seconds or as long
 * as the farthest needs at his top speed, whichever is more: `spacing` apart across it, in two ranks
 * (every other one `stagger` ahead of the line, the rest as far behind, each up to `jitter` off that),
 * each in cover within `cover` of its place if there is any. Each
 * rifleman is a unit of its own with no armor: any hit kills him (`damageEnemy`). Once he has fanned
 * out, no two living riflemen ever come nearer than `gap` (a move that would is refused), and each is
 * pushed off any nearer than `spacing` (at most `push` × his top speed). The regiment is one kill, and
 * pays its `salvage`, when the last of its riflemen dies; one dying before that counts nothing.
 */
export interface RegimentDef {
  size: number;
  spacing: number;
  stagger: number;
  jitter: number;
  cover: number;
  gap: number;
  push: number;
  fan: number;
}

/** The kinds of hull component a sapper team sets its charge against: the main gun, another weapon mount, the sensors, the reactor. */
export type SapperTarget = 'main' | 'mount' | 'sensors' | 'reactor';

/**
 * A sapper team (SPEC §7.5): troops with one heavy charge. Waiting in cover they hold still, hidden
 * as any troops are; going for the hull they sprint at the unit's `maxSpeed`. A hull slower than
 * `boardSpeed` they board: a run to its side, a climb, across the deck to a component, the charge
 * set against it, and over the side again before it goes off. A faster one gets the charge laid on
 * the line it is driving, fired by hand when the hull is over it.
 */
export interface SapperDef {
  /** A hull whose forward speed is under this can be boarded (units/s; one number for every hull). An Immobilized hull always can. */
  boardSpeed: number;
  /** Their pace waiting and falling back (units/s), as infantry's. */
  walk: number;
  /** The longest run they'll break cover for (s): a hull they can't reach in this is let go by. */
  dash: number;
  /** They start to climb once within this of the hull's side (units, to the team's middle). */
  reach: number;
  /** Seconds the climb takes, at the hull's side, where they can still be shot. */
  climb: number;
  /** Their pace across the deck (units/s), and how far short of the component's middle they stop to work. */
  deck: number;
  near: number;
  /** Seconds to set the charge once they're at the component, then seconds until it goes off. */
  set: number;
  fuse: number;
  /** Jumping or falling off, they land this far clear of the hull's side (units, edge to edge). */
  clear: number;
  /** Relative odds of the kind of component a team goes for, among those the hull still has. */
  targets: Record<SapperTarget, number>;
  /**
   * What the charge takes off the component, straight to it, past the armor: the share of a main
   * gun's full integrity (half of it, whatever its size), and integrity points off anything else.
   */
  mainShare: number;
  damage: Record<Exclude<SapperTarget, 'main'>, number>;
  /**
   * The charge laid on the ground: its blast (`radius`, `damage`: a mine's is 14 and 30, and the
   * hull takes it as it takes a mine's), the radius of its body for the player's rounds, the seconds
   * it takes to lay, how long before the hull's nose gets there they mean it to be lying (`warn`:
   * the time the player has to steer round it or shoot it), and how far back from it they fall to
   * fire it (`standOff`, clear of its blast).
   */
  ground: { radius: number; damage: number; body: number; lay: number; warn: number; standOff: number };
  /**
   * The shield bearer (SPEC §7.5): the share of a bullet's damage that gets through his shield when
   * it meets it (`shieldShare`, sim/sappers.ts): from an S gun or a drone's gun (`small`), and from an
   * M gun (`medium`). An L gun's rounds get past it.
   */
  shield: { small: number; medium: number };
}

/**
 * What every vehicle of a train starts from (SPEC §7.3, §T): it never drives itself (`sim/train.ts`
 * puts it on the line each step), it is thick, too big to crush, and unarmed, and it costs the alert
 * clock nothing (the train is the battle's set piece). A car's entry gives its name, hull points, and
 * salvage, and whatever it has that a boxcar hasn't: armor, a gun, turrets. A function, so no two
 * units share a behavior object (the dev console edits these tables in place).
 */
function trainVehicle() {
  return {
    targetClass: 'heavy',
    facing: CAR_FACING,
    reverseSpeed: 0,
    radius: 13,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    behavior: fixed(),
    spawn: 'objective',
    threat: 0,
  } satisfies Partial<EnemyDef>;
}

/** The siege tank's rear-deck autocannon, which the barrage tank keeps: for the drones and the trailer, then the hull. */
function rearAutocannon(): EnemyTurretDef {
  return { weapon: 'siegeAutocannon', pivot: { x: -9, y: 0 }, turretDegPerSec: 140, fireRange: 200, aimTime: 0.5, target: 'support' };
}

/**
 * One of a Hedgehog's eight small guns, standing at the edge of its hull (`x`, `y`) on the bearing
 * `at` from its middle: it covers the part of the circle 65° either side of that bearing (wider than
 * 60° so a neighbour still bears on the bearing between them from 25 out, its pivot being off the
 * middle), picks the nearest of a drone, the trailer, and the hull in that part and inside 130 of
 * it, and turns at its weapon's own rate. Its weapon's own range is longer (200, 220): the mount
 * holds it to 130.
 */
function spine(weapon: 'truckGun' | 'apcAutocannon', x: number, y: number, at: number): EnemyTurretDef {
  return weapon === 'truckGun'
    ? { weapon, pivot: { x, y }, turretDegPerSec: 160, fireRange: 130, aimTime: 0.45, target: 'nearest', arc: { at, half: 65 } }
    : { weapon, pivot: { x, y }, turretDegPerSec: 140, fireRange: 130, aimTime: 0.55, target: 'nearest', arc: { at, half: 65 } };
}

/**
 * What the three siege tanks share (SPEC §7.1): the superheavy hull, its armor and speed, how it
 * holds the line ahead and backs off glacis first, its price, and its ram rule. Each entry gives its
 * guns and its banner. A function, as `trainVehicle` is, so no two units share a behavior object.
 */
function siegeHull() {
  return {
    // A mini-boss: about 20 s under everything a stock Behemoth has, head-on.
    hp: 360,
    targetClass: 'heavy',
    facing: SUPERHEAVY_FACING,
    // Backs up at its full (slow) speed, so its glacis stays toward the Behemoth until it's passed.
    reverseSpeed: 30,
    radius: 13,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    // Slower than the Behemoth's cruise: it can't hold its distance for long.
    maxSpeed: 30,
    accel: 16,
    behavior: holdAhead({
      orbit: { minRange: 100, maxRange: 150, angularSpeed: 0.15 },
      arc: 20,
      rearInset: 0.2,
      siege: { minRange: 80, maxRange: 130, angularSpeed: 0.15, coverReach: 0 },
    }),
    spawn: 'ahead',
    threat: 4,
    salvage: 45,
    ramDamage: 90,
  } satisfies Partial<EnemyDef>;
}

export const ENEMIES: Record<EnemyId, EnemyDef> = {
  lightTank: {
    id: 'lightTank',
    name: 'Light tank',
    hp: 30,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    // Circles too fast to back up: ahead of the Behemoth it shows its tail.
    reverseSpeed: 20,
    radius: 7,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 72,
    accel: 90,
    turretDegPerSec: 180,
    weapon: 'lightTankGun',
    fireRange: 160,
    aimTime: 0.45,
    behavior: skirmisher({
      orbit: { minRange: 70, maxRange: 120, angularSpeed: 0.35 },
      rearInset: 0.15,
      fallBack: 50,
      siege: { minRange: 60, maxRange: 100, angularSpeed: 0.35, coverReach: 0 },
    }),
    spawn: 'edges',
    threat: 1,
    salvage: 5,
    callout: { text: 'Light tanks\nFast: they circle for your flanks', per: 'first' },
  },
  heavyTank: {
    id: 'heavyTank',
    name: 'Heavy tank',
    hp: 90,
    targetClass: 'heavy',
    facing: VEHICLE_FACING,
    // The line: backs up at full speed, so it only shows its rear once it's been passed.
    reverseSpeed: 45,
    radius: 9,
    obstacle: 'medium',
    mobility: 'tracked',
    canHide: false,
    // Barely faster than the Behemoth's cruise: it can hold the line ahead, but a surge runs it down.
    maxSpeed: 42,
    accel: 30,
    turretDegPerSec: 70,
    weapon: 'heavyTankGun',
    fireRange: 210,
    aimTime: 0.7,
    behavior: holdAhead({
      orbit: { minRange: 85, maxRange: 135, angularSpeed: 0.25 },
      arc: 25,
      rearInset: 0.2,
      fallBack: 40,
      siege: { minRange: 70, maxRange: 115, angularSpeed: 0.25, coverReach: 0 },
    }),
    spawn: 'ahead',
    threat: 2,
    salvage: 12,
    callout: { text: 'Heavy tanks\nSlow and thick: they meet you head on', per: 'first' },
  },
  missileLauncher: {
    id: 'missileLauncher',
    name: 'Missile launcher',
    hp: 18,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    // Turns and runs when the Behemoth comes on at cruise.
    reverseSpeed: 30,
    radius: 7,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 56,
    accel: 60,
    turretDegPerSec: 90,
    weapon: 'launcherMissiles',
    fireRange: 300,
    // A missile lock: the longest telegraph so far.
    aimTime: 1.1,
    behavior: holdAhead({
      orbit: { minRange: 150, maxRange: 210, angularSpeed: 0.2 },
      arc: 65,
      rearInset: 0.2,
      fallBack: 40,
      siege: { minRange: 140, maxRange: 200, angularSpeed: 0.2, coverReach: 0 },
    }),
    spawn: 'ahead',
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Missile launchers\nLong range but fragile: hit them first', per: 'first' },
  },
  weaponsTeam: {
    // Two soldiers and a guided missile on a tripod: they dig into cover well off the Behemoth's
    // path, out-range the squads, and paint the hull for a long lock before the missile goes.
    id: 'weaponsTeam',
    name: 'Heavy weapons team',
    hp: 12,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'foot',
    canHide: true,
    maxSpeed: 14,
    accel: 50,
    turretDegPerSec: 120,
    weapon: 'guidedMissile',
    fireRange: 240,
    // The lock: long enough to see it coming and do something about it.
    aimTime: 2.2,
    behavior: ambusher({ reach: 100, siege: { minRange: 110, maxRange: 170, angularSpeed: 0, coverReach: 100 } }),
    spawn: 'cover',
    threat: 1.5,
    salvage: 6,
    lockOn: { relock: 1.5 },
    callout: { text: 'Heavy weapons teams\nA lock-on line: any hit breaks it', per: 'first' },
  },
  infantry: {
    id: 'infantry',
    name: 'Infantry squad',
    hp: 14,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'foot',
    canHide: true,
    maxSpeed: 18,
    accel: 60,
    turretDegPerSec: 360,
    weapon: 'infantryRockets',
    fireRange: 115,
    aimTime: 0.6,
    behavior: ambusher({ reach: 80, siege: { minRange: 45, maxRange: 90, angularSpeed: 0, coverReach: 80 } }),
    spawn: 'cover',
    threat: 1,
    salvage: 3,
    callout: { text: 'Infantry squads\nRockets at your treads from cover', per: 'first' },
  },
  infantryRegiment: {
    // Sixteen riflemen on foot without powered armor (SPEC §7.12; the user, Dec 19, 2026: "a
    // conventional troop regiment... 16 troops, that don't have power armor. lots of small arms fire,
    // but no durability"; "they should only count as one kill, and provide very minimal scrap"). One
    // bought is the whole line (`spawnEnemy`); each rifleman is a unit with the numbers here; any hit
    // kills one. Their own module lays out the line and keeps its spacing (`sim/regiment.ts`), their
    // behavior moves it (`skirmishLine`).
    id: 'infantryRegiment',
    name: 'Infantry regiment',
    // Any hit kills one, whatever its size (`damageEnemy`): this is only what a hit takes off.
    hp: 1,
    targetClass: 'infantry',
    reverseSpeed: 0,
    // One soldier, small (the user, Dec 20: "make the regiment units smaller"; was 3): a squad is 5.
    radius: 2,
    obstacle: 'trivial',
    mobility: 'foot',
    canHide: true,
    // A rush: a little quicker than a squad's walk (18), short of a hull's cruise.
    maxSpeed: 22,
    accel: 70,
    turretDegPerSec: 360,
    weapon: 'rifle',
    // At a drone in reach before the hull.
    target: 'drone',
    // A squad's reach (115) or a little more.
    fireRange: 130,
    aimTime: 0.3,
    // A line ahead and beside the hull, 34 to 110 off its path, never more than 100 ahead of its
    // middle; firing 2.5 to 5 s from where it stands, then a rush of up to 30 if it is out of place.
    // In the hull's path, within 2 s of the treads, a rifleman scatters out of it.
    behavior: skirmishLine({ siege: { minRange: 50, maxRange: 110, angularSpeed: 0, coverReach: 60 } }),
    spawn: 'cover',
    // The whole line's price: a heavy tank's, or a jump pair's. Very minimal pay (the user): a squad's is 3.
    threat: 2,
    salvage: 2,
    callout: { text: 'Infantry regiment\nMany rifles, no armor: sweep them', per: 'first' },
    ownStream: true,
    // 12 apart across the field (a line of 16 is 180 across a 336 field), in two ranks 8 apart (±4, and up to 1.5 off):
    // closer than they were (the user, Dec 20: "they shouldn't fan out so far, they can stay closer to each other";
    // was 20 apart, ±6, a gap of 12, cover within 14), so a heavy cannon's burst (18) on one man takes him and a
    // neighbor or two. Packed on arrival a burst takes them all; the fan-out from one tile to the line takes about
    // 4 s (the end men's 90 at 22, over the regiment's 3 s).
    regiment: { size: 16, spacing: 12, stagger: 4, jitter: 1.5, cover: 10, gap: 8, push: 0.6, fan: 3 },
  },
  sappers: {
    // A few soldiers and one heavy charge (SPEC §7.5): unarmed, hidden in cover until the hull is in
    // reach, then a sprint for its side (slow enough, they board it) or for its line (too fast, they
    // lay the charge in its way), one of them with a shield between the team and the hull.
    // Their own module drives all of that (`sim/sappers.ts`).
    id: 'sappers',
    name: 'Sappers',
    hp: 14,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'foot',
    canHide: true,
    // The sprint: faster than `boardSpeed`, so a hull slow enough to board is one they can catch.
    maxSpeed: 26,
    accel: 60,
    turretDegPerSec: 360,
    weapon: null,
    // Unarmed: the range is only how far off the hull's line they wait (the ambusher's lane, × `laneReach`).
    fireRange: 60,
    aimTime: 0,
    // No last-stand ring: an Immobilized hull is one they board (as a bomb truck keeps its charge).
    behavior: ambusher({ reach: 80, laneClear: 10, siege: null }),
    spawn: 'cover',
    threat: 1.25,
    salvage: 4,
    callout: { text: 'Sappers\nSlow down and they climb aboard', per: 'first' },
    notFirst: true,
    sappers: {
      // The user's number (Dec 15; 22 at first, then 24.2): a healthy Skimmer at its minimum (23.1) can be boarded, a healthy Dreadnought at cruise (25.4) not.
      boardSpeed: 25,
      walk: 18,
      dash: 6,
      reach: 6,
      climb: 1.5,
      deck: 12,
      near: 5,
      set: 4,
      fuse: 4,
      clear: 6,
      targets: { main: 5, mount: 2, sensors: 2, reactor: 1 },
      mainShare: 0.5,
      damage: { mount: 30, sensors: 20, reactor: 30 },
      ground: { radius: 24, damage: 60, body: 4, lay: 0.6, warn: 2.5, standOff: 40 },
      shield: { small: 0.1, medium: 0.25 },
    },
  },
  jumpTroops: {
    // Two soldiers in powered armor with jump jets (SPEC §7.7): they keep up with the hull in leaps
    // that clear what stops other units, and fire a rocket at its flank or rear from the ground between
    // them; in the air only the hull's point defense and its hunter drones reach them. One bought is a
    // pair (`spawnEnemy`): `threat` is the pair's price, `hp` and `salvage` a soldier's. Their own
    // module moves them (`sim/jumpTroops.ts`).
    id: 'jumpTroops',
    name: 'Jump troops',
    // Armored enough that a landing in reach of the hull's light guns is not an instant kill (a squad is 14).
    hp: 40,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'foot',
    canHide: false,
    // Their pace in a leap (`leap` / `air`); on the ground they stand.
    maxSpeed: 125,
    accel: 60,
    turretDegPerSec: 360,
    weapon: 'jumpRocket',
    fireRange: 90,
    // The rocket goes about half a second after a landing.
    aimTime: 0.5,
    behavior: fixed(),
    spawn: 'edges',
    // Rare: a pair is a heavy tank's price (2).
    threat: 2,
    salvage: 6,
    callout: { text: 'Jump troops\nShoot them landing. Aloft: PD, hunters', per: 'first' },
    notFirst: true,
    rare: true,
    jump: { air: 1.2, ground: 1.2, leap: 150, ahead: 0.8, out: 40, inset: 40, ready: 0.6, warn: 0.5, clear: 6, abaft: 55, gap: 12 },
  },
  apc: {
    // An armored troop carrier (SPEC §7.10; the user, Dec 19, 2026: "an armored APC, that carries
    // troops of different kinds internally and externally and carries a light autocannon and point
    // defense"): a tracked hull the heavy tank's size, two teams inside (or an infantry regiment,
    // filling the hold) and a squad or a jump pair riding on its deck (`apc`). It runs them up to the
    // hull's line ahead and off to a side, stops, and lets them out (`carrier`), then fights the
    // hull's flank. Its point defense is the gun truck's. It is bought with its load, never drawn
    // from a mix (`spawn: 'objective'`; its weight in a doctrine's mix is a post's chance of buying
    // one, `sim/apc.ts`).
    id: 'apc',
    name: 'APC',
    // Between the light tank (30) and the heavy (90): the convoy hauler's armored hull.
    hp: 70,
    targetClass: 'heavy',
    facing: VEHICLE_FACING,
    reverseSpeed: 30,
    // The heavy tank's size.
    radius: 9,
    obstacle: 'medium',
    mobility: 'tracked',
    canHide: false,
    // Between the heavy tank (42) and the light (72): quicker than any hull at cruise.
    maxSpeed: 55,
    accel: 50,
    turretDegPerSec: 140,
    weapon: 'apcAutocannon',
    fireRange: 200,
    aimTime: 0.5,
    pointDefense: 'convoyPd',
    // Its drop point 80 beyond the hull's nose and 50 beyond its side (a Class II's: 110 ahead of its
    // middle and 70 off its line; a squad's rockets reach 115); unloaded, it keeps pace 70 beyond the
    // hull's side, level with its middle.
    behavior: carrier({ ahead: 80, out: 50, arrive: 20, late: 10, flank: 70, abeam: 0 }),
    spawn: 'objective',
    // Its own price; its load is paid on top (`apcPrice`). The heavy tank's price and pay.
    threat: 2,
    salvage: 12,
    callout: { text: 'APC\nKill it before it unloads', per: 'first' },
    notFirst: true,
    apc: {
      inside: { infantry: 2, weaponsTeam: 1, sappers: 1, infantryRegiment: 1 },
      seats: 2,
      second: 0.6,
      riders: { infantry: 3, jumpTroops: 1 },
      ride: 0.8,
      deck: { x: -4, spacing: 7 },
      ramp: 0.6,
      back: 20,
      each: 0.5,
      deckShare: 0.5,
      show: 2,
      wave: 0.5,
    },
  },
  gunEmplacement: {
    id: 'gunEmplacement',
    name: 'Gun emplacement',
    hp: 110,
    targetClass: 'heavy',
    facing: EMPLACEMENT_FACING,
    reverseSpeed: 0,
    radius: 10,
    // Plowing through one is like plowing through a bunker.
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 40,
    weapon: 'emplacementGun',
    fireRange: 270,
    aimTime: 0.9,
    behavior: fixed(),
    spawn: 'objective',
    threat: 3,
    salvage: 20,
    callout: { text: 'Gun emplacements\nArmored guns set in the line', per: 'first' },
  },
  rocketBunker: {
    id: 'rocketBunker',
    name: 'Rocket bunker',
    hp: 120,
    targetClass: 'heavy',
    facing: BUNKER_FACING,
    reverseSpeed: 0,
    radius: 10,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 120,
    weapon: 'bunkerRockets',
    fireRange: 190,
    aimTime: 0.7,
    behavior: fixed(),
    spawn: 'objective',
    threat: 3,
    salvage: 20,
    callout: { text: 'Rocket bunkers\nDug in: heavy guns crack them', per: 'first' },
  },
  weaponTower: {
    id: 'weaponTower',
    name: 'Weapon tower',
    hp: 90,
    targetClass: 'heavy',
    // A tall, slim tower: thick plate on the face toward the approach.
    facing: EMPLACEMENT_FACING,
    reverseSpeed: 0,
    radius: 9,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 90,
    weapon: 'towerGuns',
    fireRange: 240,
    aimTime: 0.6,
    behavior: fixed(),
    spawn: 'objective',
    threat: 3,
    salvage: 20,
    callout: { text: 'Weapon towers\nTheir bursts plunge onto the deck', per: 'first' },
  },
  howitzerPit: {
    // A howitzer in an open pit behind the wall's line (SPEC §4.4 Breach): it marks a zone where the
    // hull will be and drops a pair of rounds on it, over the wall and over rock. It stands at each
    // end of a fortress's wall, and wherever rock shuts a position in (`MODES.breach.fortress`).
    id: 'howitzerPit',
    name: 'Howitzer pit',
    hp: 100,
    targetClass: 'heavy',
    // A pit, not a casemate: its parapet is as thick behind as in front.
    facing: BUNKER_FACING,
    reverseSpeed: 0,
    radius: 10,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 40,
    weapon: 'pitHowitzer',
    fireRange: 320,
    aimTime: 0.9,
    behavior: fixed(),
    spawn: 'objective',
    threat: 3,
    salvage: 20,
    callout: { text: 'Howitzer pits\nThey shell a marked zone: get clear', per: 'first' },
  },
  laserTower: {
    // A heavy laser tower (SPEC §7.11; the user's, Dec 19, 2026: "it telegraphs its fire lane ahead
    // of time so the player can dodge"): a tall emplacement with one beam projector. It marks a
    // straight lane through where the hull will be with a harmless targeting laser, and 2 s later
    // its beam strikes there and rakes outward down the lane (`laser`, sim/laser.ts), from up to
    // about three screens off, like the railway gun, and over anything on the ground. It stands at
    // posts (bought from threat) and in some Breach walls in place of one of the wall's guns
    // (`MODES.breach.fortress.laser`).
    id: 'laserTower',
    name: 'Heavy laser tower',
    // Between the weapon tower (90) and the gun emplacement (110).
    hp: 100,
    targetClass: 'heavy',
    // An emplacement: thick plate on the face toward the approach, open behind.
    facing: EMPLACEMENT_FACING,
    reverseSpeed: 0,
    radius: 9,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    // The emitter turns slowly: a sharp turn by the hull gets it out of the lane being lined up.
    turretDegPerSec: 45,
    weapon: 'towerLaser',
    // It lays a lane on a hull up to this far off: 2.8 frames of 324 (the railway gun's reach is 1200).
    fireRange: 900,
    // The targeting laser's warning: the user's "about 2 s".
    aimTime: 2,
    behavior: fixed(),
    // Put down by its post or its wall (`sim/laser.ts`), never drawn from a mix.
    spawn: 'objective',
    // A fortress gun's price and pay.
    threat: 3,
    salvage: 20,
    callout: { text: 'Heavy laser towers\nWatch for the targeting laser: leave the lane', per: 'first' },
    notFirst: true,
    // The rake: 300 out from the strike point (about a screen, 324) in a second; its lane 10 wide,
    // a quarter of a Class II's 40.
    laser: { beam: 1, rake: 300, half: 5 },
  },
  commandPost: {
    // Decapitation's target (SPEC §3): unarmed, but while it stands the fortress keeps calling in
    // reinforcements; destroying it stops the alert clock (`sim/objective.ts`).
    id: 'commandPost',
    name: 'Command post',
    hp: 220,
    targetClass: 'heavy',
    facing: BUNKER_FACING,
    reverseSpeed: 0,
    radius: 12,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    behavior: fixed(),
    spawn: 'objective',
    threat: 4,
    salvage: 40,
    callout: { text: 'Command post\nUnarmed: shoot it or plow through', per: 'first' },
  },
  mobilePost: {
    // Decapitation's command post on heavy treads (SPEC §7.9; the user, Dec 19, 2026: "make a mobile
    // version of the enemy command base that moves on heavy treads"): in half of its objective
    // battles it waits behind the Breach wall where the pad would be, pulls out when the hull comes,
    // and runs up the field (`getaway`). Killing it is killing the post (`sim/objective.ts`); if it
    // gets over the extraction line first, the objective is missed. Unarmed, as the post is.
    id: 'mobilePost',
    name: 'Mobile command post',
    // As tough again as the siege tank (360): twice its hull points, behind its armor.
    hp: 720,
    targetClass: 'heavy',
    // A superheavy's plate: its glacis toward a hull it waits for, its soft engine deck to the hull chasing it.
    facing: SUPERHEAVY_FACING,
    // It never backs away: it turns and runs, showing its rear.
    reverseSpeed: 0,
    // A little smaller than the siege tank's hull (13), the static post's size.
    radius: 12,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    // Its pace is the behavior's share of the hull's rated cruise; this only caps it (a Skimmer's
    // cruise, 49, × 0.8 is 39).
    maxSpeed: 40,
    // Slower to get going than the siege tank (16).
    accel: 12,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    // Four fifths of the hull's rated cruise: a Class II at cruise (36) closes at 7 a second.
    behavior: getaway({ pace: 0.8, lookAhead: 80, sight: 220 }),
    spawn: 'objective',
    // The static post's price and pay.
    threat: 4,
    salvage: 40,
    // Too big to crush: the siege tank's ram rule and number.
    ramDamage: 90,
    callout: { text: 'Mobile command post\nCatch it before it gets away', per: 'first' },
    // Heard as the static post is.
    theme: 'commandPost',
  },
  hauler: {
    id: 'hauler',
    name: 'Armored hauler',
    hp: 70,
    targetClass: 'heavy',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 9,
    // Big enough to feel when it's run down.
    obstacle: 'medium',
    mobility: 'tracked',
    canHide: false,
    // The convoy sets the pace (`MODES.chase.convoy.speed`); this is only the ceiling.
    maxSpeed: 60,
    accel: 40,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    pointDefense: 'convoyPd',
    // The user, Dec 6, 2026: "give the convoy cargo trucks ECM, which scatters tracking missiles in a certain range".
    ecm: CONVOY_ECM,
    behavior: convoy(),
    spawn: 'objective',
    threat: 2,
    // A hold full of supplies.
    salvage: 25,
    callout: { text: 'Armored haulers\nThey shoot down shells: ram them', per: 'first' },
  },
  mineLayer: {
    id: 'mineLayer',
    name: 'Mine layer',
    hp: 40,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 7,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 60,
    accel: 40,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    pointDefense: 'convoyPd',
    // Saves its mines while nothing is following, and drops them on the hull's line.
    behavior: convoy({ mines: { range: 400, lead: 1.5 } }),
    spawn: 'objective',
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Mine layers\nThey drop mines on your line', per: 'first' },
  },
  gunTruck: {
    // A Chase convoy's rearguard (SPEC §4.4; user's playtest, Dec 6, 2026: "a rear-firing truck
    // that can keep up with the convoy while shooting at the behemoth"): a wheeled truck at the tail
    // of the column with a twin gun on its bed laid back over the tailgate. It keeps the convoy's
    // pace and fires back at the hull closing on it; it never turns to fight. Small and quick (the
    // user, Dec 6, 2026: "make the gun trucks smaller and faster").
    id: 'gunTruck',
    name: 'Gun truck',
    hp: 45,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    // Well more in hand than a hauler: it holds the tail however the convoy sprints and closes up.
    maxSpeed: 95,
    accel: 80,
    turretDegPerSec: 160,
    weapon: 'truckGun',
    fireRange: 190,
    aimTime: 0.5,
    tailGun: { arc: 75 },
    pointDefense: 'convoyPd',
    behavior: convoy(),
    spawn: 'objective',
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Gun trucks\nThey shoot back as they run', per: 'first' },
  },
  mobileRadar: {
    // An unarmed truck with a turning dish (SPEC §7.8): the first unit whose danger is what it does
    // for the others. It holds a track on the hull while it has a line to it, and the guns it serves
    // shoot straighter (`radar`); it carries the convoy hauler's jammer. It parks by those guns, keeps
    // its line, and runs from the hull (`spotter`). It is bought beside them, never drawn from a mix
    // (`spawn: 'objective'`; its weight in a doctrine's mix is a post's chance of buying one).
    id: 'mobileRadar',
    name: 'Mobile radar',
    // A light truck: a few rounds from anything.
    hp: 40,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 20,
    radius: 8,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    // Quicker than any hull at cruise but the Skimmer; a light tank is 72.
    maxSpeed: 50,
    accel: 50,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    ecm: CONVOY_ECM,
    // It parks within 30 of the gun it serves (on the side away from the hull's line); alone, 130 off
    // the hull's line and 60 ahead of its middle; it runs once the hull is within the AP guns' reach.
    behavior: spotter({ park: 30, leftBehind: 40, off: 130, ahead: 60, run: 110, safe: 170, lean: 0.5, recheck: 1 }),
    spawn: 'objective',
    // A missile launcher's price.
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Mobile radar\nAims guns, jams missiles: hit it first', per: 'first' },
    notFirst: true,
    radar: {
      // Most of the frame's length (324); the jammer reaches 90.
      reach: 220,
      serves: {
        artillery: { zone: 0.6 },
        howitzerPit: { zone: 0.6 },
        missileLauncher: { spread: 0.5, turn: 1.35 },
        weaponsTeam: { turn: 1.25 },
        rocketBunker: { spread: 0.5 },
      },
      wave: 0.5,
    },
  },
  scrambler: {
    // An unarmed truck with a turning emitter (SPEC §7.15; the user, Dec 27, 2026: "a new enemy unit,
    // the scrambler, that switches the forward/back and left/right inputs of the behemoth. like a radar
    // truck, has to target the behemoth"). While it holds a lock on the hull, taken by the mobile radar's
    // rules for a track after a warning (`scrambler`), the hull drives the wrong way round. The radar's
    // truck in every number, with no jammer. It moves as a radar with no gun to park by (`spotter`). It
    // is bought by a post, never drawn from a mix (`spawn: 'objective'`; its weight in a doctrine's mix
    // is a post's chance of buying one).
    id: 'scrambler',
    name: 'Scrambler',
    // The mobile radar's numbers, all of them.
    hp: 40,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 20,
    radius: 8,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 50,
    accel: 50,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    // As the radar alone: 130 off the hull's line and 60 ahead of its middle; it runs once the hull is
    // within 110 (it has no gun to park by, so `park` and `leftBehind` are the radar's and unused).
    behavior: spotter({ park: 30, leftBehind: 40, off: 130, ahead: 60, run: 110, safe: 170, lean: 0.5, recheck: 1 }),
    spawn: 'objective',
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Scrambler\nSwitches your controls: kill it first', per: 'first' },
    notFirst: true,
    scrambler: {
      // The telegraph (SPEC §7.15 "The warning"): the line fills toward the hull over it.
      warning: 1.5,
    },
  },
  commandJeep: {
    // A light wheeled jeep with officers and a radio mast (SPEC §7.13; the user, Dec 19, 2026: "a
    // command unit in a jeep, within a specific range it enhances enemy units. maybe it reduces their
    // cooldown on firing"). Unarmed: its danger is what it does for the others (`command`). It hangs
    // back behind its units at the edge of the hull's reach and runs from the hull (`commander`). It is
    // bought beside them, never drawn from a mix (`spawn: 'objective'`; its weight in a doctrine's mix
    // is a post's chance of buying one).
    id: 'commandJeep',
    name: 'Command jeep',
    // Lighter than a light tank (30) or a gun truck (45): an AP burst or one shell.
    hp: 24,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 30,
    // A gun truck's size.
    radius: 5,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    // Fast: past a light tank (72), short of a gun truck (95).
    maxSpeed: 85,
    accel: 90,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    // Behind its units, 170 from the hull if it can (past the AP guns' reach), keeping them within half
    // its radius; inside the frame's leading edge; it runs once the hull is within 110, until 170.
    behavior: commander({ stand: 170, back: 40, within: 0.5, gather: 400, leftBehind: 20, inset: 20, run: 110, safe: 170, lean: 0.5, recheck: 0.5, off: 120, ahead: 120 }),
    spawn: 'objective',
    // A missile launcher's price, as the radar's; a modest salvage (the radar's 8, a light tank's 5).
    threat: 1.5,
    salvage: 6,
    callout: { text: 'Command jeep\nIts units fire faster: kill it first', per: 'first' },
    notFirst: true,
    // About half the frame's length (324); a quarter off the reload; a wave's armed unit buys one at half a post's chance.
    command: { radius: 160, cut: 0.25, wave: 0.5 },
  },
  artillery: {
    // Area denial (SPEC §7): dug in near a side of the field, it lays a volley on the ground the
    // Behemoth is about to cross. The zone is marked as the shells go up, so a change of speed or
    // course gets clear; driving straight at the battery gets under its minimum range.
    id: 'artillery',
    name: 'Field battery',
    // Tough enough to get a second volley off while the Behemoth closes on it.
    hp: 75,
    targetClass: 'light',
    // Guns behind an earth berm toward the front; open behind.
    facing: EMPLACEMENT_FACING,
    reverseSpeed: 0,
    radius: 10,
    // Guns and limbers: they go under the treads with a crunch.
    obstacle: 'medium',
    mobility: 'tracked',
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 30,
    weapon: 'batteryShells',
    fireRange: 330,
    // Laying the guns: a long glint before the volley goes up.
    aimTime: 1.2,
    behavior: fixed(),
    spawn: 'edge',
    threat: 2,
    salvage: 14,
    callout: { text: 'Field batteries\nRed rings mark where shells land', per: 'first' },
  },
  siegeTank: {
    // Mini-boss (SPEC §7): a superheavy that holds the line ahead with two turrets, each tracking
    // its own target. Its front is nearly proof against the guns, so it pays to angle in for a
    // flank, or drive it down: it's too big to crush, but a ram hurts it badly.
    id: 'siegeTank',
    name: 'Siege tank',
    ...siegeHull(),
    turretDegPerSec: 35,
    weapon: 'siegeCannon',
    fireRange: 260,
    aimTime: 1,
    // The rear deck's autocannon: for the drones and the trailer while the main gun works the hull.
    turrets: [rearAutocannon()],
    callout: { text: 'Siege tank sighted\nGo for its flanks', per: 'unit' },
  },
  twinSiegeTank: {
    // The siege tank's hull with one turret carrying two siege cannons (SPEC §7.1; the user's, Dec 18,
    // 2026): the pair fires one barrel after the other at the hull, then a long reload. No second
    // turret: a repair drone and the trailer are safe from it, and nothing guards its rear deck.
    id: 'twinSiegeTank',
    name: 'Twin siege tank',
    ...siegeHull(),
    turretDegPerSec: 35,
    weapon: 'twinSiegeCannon',
    fireRange: 260,
    aimTime: 1,
    callout: { text: 'Twin siege tank sighted\nIts rear deck is unguarded', per: 'unit' },
    rare: true,
    theme: 'siegeTank',
  },
  barrageTank: {
    // The siege tank's hull with a boxed launch pod where the main turret was (SPEC §7.1; the user's,
    // Dec 18, 2026): it ripples six of the missile launcher's missiles from the launcher's range, with
    // the launcher's lock, and can't engage up close. It keeps the siege tank's rear autocannon.
    id: 'barrageTank',
    name: 'Barrage tank',
    ...siegeHull(),
    // It stands off past the pod's minimum range, where the siege tank closes to 100-150.
    behavior: holdAhead({
      orbit: { minRange: 150, maxRange: 200, angularSpeed: 0.15 },
      arc: 20,
      rearInset: 0.2,
      siege: { minRange: 130, maxRange: 180, angularSpeed: 0.15, coverReach: 0 },
    }),
    // The pod is laid as a missile launcher's is: its traverse, range, and lock.
    turretDegPerSec: 90,
    weapon: 'barragePod',
    fireRange: 300,
    // About where the hull's AP guns start to reach (the mobile radar runs from 110).
    minRange: 110,
    aimTime: 1.1,
    turrets: [rearAutocannon()],
    callout: { text: 'Barrage tank sighted\nClose in, or shoot its missiles down', per: 'unit' },
    rare: true,
    theme: 'siegeTank',
  },
  hedgeGun: {
    // Temperate's own unit (SPEC §7.4): a towed anti-tank gun dug into a hedgerow beside the path,
    // facing across it. Unseen until it fires or the sensors sweep it; it waits for the hull to come
    // level and puts a fast shot into its flank. Tear through the hedge and it goes under the treads.
    id: 'hedgeGun',
    name: 'Hedge gun',
    // Small and light once found: two or three autocannon bursts at its shield, one main-gun shell.
    hp: 24,
    targetClass: 'light',
    // The gun shield faces the path; the trail and crew behind it are open.
    facing: EMPLACEMENT_FACING,
    reverseSpeed: 0,
    radius: 6,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: true,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 50,
    weapon: 'hedgeGunShot',
    fireRange: 240,
    // A short glint: the ambush is that it's hidden, not that the shot is quick to come.
    aimTime: 0.8,
    behavior: fixed(),
    spawn: 'hedge',
    threat: 1.5,
    salvage: 8,
    callout: { text: 'Hedge guns\nThey hide in the hedgerows', per: 'run' },
    // Within 45° of square on: from there its shots meet the hull's flank (SPEC §5.1 arcs).
    crossfire: { arc: 45 },
    biome: 'temperate',
  },
  spiderWalker: {
    // The wasteland's own unit (SPEC §7.4): a six-legged walker that strides over the rubble,
    // wrecks, craters, and rock that slow or stop everything else, works round behind the Behemoth,
    // and goes for what's back there: a repair drone that's out, the trailer, the rear armor.
    id: 'spiderWalker',
    name: 'Spider walker',
    // Tougher than a light tank, short of a heavy: it has to be dealt with, not brushed off.
    hp: 55,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    // It turns to keep its guns on the hull rather than backing off.
    reverseSpeed: 0,
    radius: 8,
    obstacle: 'medium',
    mobility: 'walker',
    canHide: false,
    // Faster than the Behemoth's cruise (it catches up from behind), slower than its surge.
    maxSpeed: 50,
    accel: 60,
    turretDegPerSec: 160,
    weapon: 'walkerGuns',
    pointDefense: 'walkerPdLaser',
    target: 'support',
    fireRange: 190,
    aimTime: 0.6,
    // How far behind the hull's tail (or the trailer's) it holds, and how far inside the frame.
    behavior: stalker({
      hold: { minRange: 45, maxRange: 85 },
      rearInset: 0.12,
      fallBack: 30,
      siege: { minRange: 60, maxRange: 110, angularSpeed: 0, coverReach: 0 },
    }),
    spawn: 'edges',
    threat: 2.5,
    salvage: 18,
    callout: { text: 'Spider walkers\nThey hunt your rear', per: 'run' },
    biome: 'wasteland',
  },
  trapdoorTeam: {
    // Desert's own unit (SPEC §7.4, the user's idea): troops in a lidded hole in the sand, like a
    // trapdoor spider. They let the hull come level, lift the lid, put a rocket into its flank or
    // rear, and shut it again; shut, they can't be hurt (user's call: not even by a heavy blast).
    // Shoot them while the lid is up, or drive over the hole.
    id: 'trapdoorTeam',
    name: 'Trapdoor team',
    hp: 12,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'foot',
    // Hidden by the lid, not by cover (`trapdoor`).
    canHide: false,
    maxSpeed: 0,
    accel: 0,
    turretDegPerSec: 360,
    weapon: 'trapdoorRocket',
    // Long enough for a second lift as the hull draws away (user request: longer range).
    fireRange: 200,
    // A quick pop-up shot: the lid lifting is the telegraph, and they stay up a moment after.
    aimTime: 0.35,
    behavior: fixed(),
    spawn: 'burrow',
    threat: 1.25,
    salvage: 5,
    callout: { text: 'Trapdoor teams\nShoot while the lid is up', per: 'run' },
    biome: 'desert',
    trapdoor: { lift: 0.4, linger: 0.5, shut: [3, 4], maxOpen: 2 },
  },
  skiTroops: {
    // Arctic's own unit (SPEC §7.4): the only fast troops. They sweep round the Behemoth over the
    // snow, weaving so the automatic weapons can't track them, and fire rockets into the treads
    // from the flanks and rear without stopping (user's calls). Aim at them yourself.
    id: 'skiTroops',
    name: 'Ski troops',
    // Three skiers, a little lighter than a squad.
    hp: 10,
    targetClass: 'infantry',
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'trivial',
    mobility: 'ski',
    canHide: false,
    // On snow, nearly a light tank's pace; off it (rock, rubble, towns), a squad's (`SKI.offSnow`).
    maxSpeed: 62,
    // Quick on their edges: the weave snaps from side to side.
    accel: 140,
    turretDegPerSec: 360,
    weapon: 'infantryRockets',
    fireRange: 125,
    aimTime: 0.6,
    // Wider than a light tank's circle: mostly out past the AP guns' reach (75), dipping into it.
    // The weave throws off a lead, and the autos can't track it (`EVASION`).
    behavior: skirmisher({
      orbit: { minRange: 85, maxRange: 120, angularSpeed: 0.55 },
      rearInset: 0.15,
      fallBack: 40,
      siege: { minRange: 45, maxRange: 90, angularSpeed: 0.55, coverReach: 0 },
      weave: { speed: 34, flip: [0.35, 0.8], clearance: 20 },
    }),
    spawn: 'edges',
    threat: 1.25,
    salvage: 4,
    callout: { text: 'Ski troops\nToo quick for the autos', per: 'run' },
    biome: 'arctic',
  },
  bombTruck: {
    // Industrial's own unit (SPEC §7.4): a truck with a bomb on its bed that drives flat out at the
    // Behemoth and goes up on contact. It strobes like a self-destructing Behemoth from the moment it
    // starts its run (user's call), so the answer is to shoot it first, ideally beside its friends or
    // a tank farm.
    id: 'bombTruck',
    name: 'Bomb truck',
    // Fragile: one autocannon burst or a main-gun shell.
    hp: 14,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 6,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    // Faster than the Behemoth's cruise, slower than its surge: it closes about 2.5 s after it shows.
    maxSpeed: 55,
    accel: 70,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    behavior: charge(),
    // Never from behind the frame: a truck you can't see coming isn't fair.
    spawn: 'ahead',
    threat: 1.25,
    salvage: 4,
    callout: { text: 'Bomb trucks\nShoot them before they reach you', per: 'run' },
    biome: 'industrial',
    // A fuel tank's blast and then some (40 / 50).
    bomb: { radius: 36, damage: 100 },
  },
  hovercraft: {
    id: 'hovercraft',
    name: 'Hovercraft',
    hp: 22,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    // Skids around rather than backing off.
    reverseSpeed: 0,
    radius: 7,
    obstacle: 'light',
    mobility: 'hover',
    canHide: false,
    // The fastest thing on the field: raids and gets away.
    maxSpeed: 90,
    accel: 110,
    turretDegPerSec: 220,
    weapon: 'hoverGun',
    // What a raid from behind finds first: a drone that's out, the trailer, then the hull.
    target: 'support',
    fireRange: 150,
    aimTime: 0.4,
    // Hit-and-run from the rear: waits wide on a flank (on the water if it can), sweeps in over the
    // rear quarter, and breaks off fast (`raider`).
    behavior: raider({
      rearInset: 0.12,
      siege: { minRange: 60, maxRange: 100, angularSpeed: 0.6, coverReach: 0 },
      // It dodges the hull's fire wherever it is (`DodgeDef`; the user's playtest, Dec 6, 2026:
      // first the Chase escorts, then "all hovercraft should use the dodge mechanics").
      dodge: {
        look: 0.6,
        margin: 6,
        chance: 0.5,
        speed: 110,
        hold: [0.3, 0.5],
        rest: 0.6,
        bigChance: 0.6,
        keep: 0.7,
        thrust: 3.5,
        boost: 1,
        jink: { aim: 24, speed: 35, flip: [0.5, 1], linger: 0.5 },
      },
    }),
    spawn: 'edges',
    threat: 1.25,
    salvage: 6,
    callout: { text: 'Hovercraft\nFast raiders: they hit your rear', per: 'first' },
  },
  patrolBoat: {
    // The first boat (SPEC §W4; the river's section 2, Dec 25, 2026): the hovercraft's cousin on the
    // water. It keeps pace abeam of the hull on its river side, firing into that flank, and drops
    // astern in turn to work the rear quarter (`patrol`). About a hovercraft's strength, a little
    // tougher, and it does not dodge: the river is narrow, and a turret should be able to hit it.
    // Every number provisional (the bench prices it in the river's section 5).
    id: 'patrolBoat',
    name: 'Patrol boat',
    hp: 28,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 7,
    obstacle: 'light',
    mobility: 'shallowDraft',
    canHide: false,
    // The most it ever does: its speed is a share of the hull's own top speed (`boat.pace`), which
    // this is above beside every hull there is (the Skimmer's 86 gives it 107.5).
    maxSpeed: 110,
    accel: 100,
    turretDegPerSec: 200,
    // A twin gun in short bursts: the gun truck's, which reaches the lane from mid-river (about 130).
    weapon: 'truckGun',
    fireRange: 190,
    aimTime: 0.45,
    behavior: patrol({
      rearInset: 0.06,
      abeam: { ahead: 12, spell: [7, 11] },
      astern: { behind: 34, spell: [4, 6] },
      reach: 0.85,
      arrive: 16,
      adrift: 0.25,
      far: 64,
      spacing: 30,
    }),
    spawn: 'water',
    threat: 1.25,
    salvage: 6,
    callout: { text: 'Patrol boats\nThey pace your flank from the river', per: 'first' },
    // Faster than any hull flat out, so a surge only draws ahead of it for a while.
    boat: { draft: 'shallow', pace: 1.25 },
  },
  gunboat: {
    // The second boat (SPEC §W4, the roster's own; the river's section 3, Dec 25, 2026): a bunker on
    // the water. It waits in a stretch of the deep channel ahead, is met there, fires into the flank
    // that faces the river as the hull comes on, and follows it down the river, slowed over the fords
    // and shoals (the user, Dec 26, 2026), until it is left behind (`holdStretch`): a hull at cruise
    // keeps it beside it on deep water and draws away over a bar or on its surge.
    // About a heavy tank's strength, with the heavy tank's armor, gun, price, and salvage, a little
    // tougher; a medium obstacle to a hull that wades out to it, as a heavy tank is. It does not dodge and does not move off. Every number provisional (the
    // bench prices it in the river's section 5).
    id: 'gunboat',
    name: 'Gunboat',
    hp: 100,
    targetClass: 'heavy',
    facing: VEHICLE_FACING,
    // It never backs: waiting, it lies still with its bow to the hull coming on (`holdStretch`); under way
    // its bow is down the river, its side to a hull abeam.
    reverseSpeed: 0,
    radius: 10,
    obstacle: 'medium',
    mobility: 'deepDraft',
    canHide: false,
    // The most it ever does: its speed is a share of the hull's own top speed (`boat.pace`), which
    // this is above beside every hull there is (the Skimmer's 86 gives it 51.6).
    maxSpeed: 54,
    accel: 20,
    turretDegPerSec: 70,
    // The heavy tank's gun: it reaches the lane from mid-channel (120 to 150 off) with room to spare.
    weapon: 'heavyTankGun',
    fireRange: 230,
    aimTime: 0.7,
    // Its place is level with the hull's forward half, so beside it, and as it drops back, its fire stays on the flank.
    behavior: holdStretch({ rearInset: 0, lead: 60 }),
    spawn: 'water',
    threat: 2,
    salvage: 12,
    callout: { text: 'Gunboats\nSlow in the shallows. Outrun them or sink them.', per: 'first' },
    // Six tenths of the hull's top speed (the user, Dec 28, 2026: "gunboat: increase base speed by
    // 50%", from four tenths), a little over its cruise: on deep water a hull at cruise does not draw
    // away from it, one on its surge does; over shallows it goes at half that (`BOATS.shallows`), under
    // the hull's cruise. It opens fire once it bears 50° off the hull's bow (the flank's arc begins at
    // 45°): for a hull on its lane that is the hull's middle within about 100 of level with it.
    boat: { draft: 'deep', pace: 0.6, abaft: 50 },
  },
  hedgehog: {
    // A low, wide, slow hull ringed with small guns (the user, Dec 25, 2026: "slow, tough and bristling
    // with small weapons in all directions"): no main gun and no soft side, so there is no back to get
    // round. It makes for the ground ahead of the hull and sits in the way; passed, it plods after the
    // hull and is left behind. Go round it, pay to cross it, or kill it from beyond its short reach.
    id: 'hedgehog',
    name: 'Hedgehog',
    // Between a heavy tank (90) and the siege tank (360).
    hp: 220,
    targetClass: 'heavy',
    // Every face takes what a vehicle's front takes.
    facing: VEHICLE_FACING,
    allRound: true,
    reverseSpeed: 0,
    radius: 12,
    obstacle: 'heavy',
    mobility: 'tracked',
    canHide: false,
    // Under every hull's undamaged minimum (the Dreadnought's 13): nothing it chases is caught.
    maxSpeed: 10,
    accel: 10,
    turretDegPerSec: 0,
    weapon: null,
    fireRange: 0,
    aimTime: 0,
    behavior: blocker({ lead: 4, siege: { minRange: 60, maxRange: 90, angularSpeed: 0.05, coverReach: 0 } }),
    // A turn every 4 s while anything is in reach: a mount bears on a still target for 1.4 s of each turn, about
    // its aim and one volley, and comes round again after its reload (2.2 s, 2.6 s) is done. Provisional (Dec 28, 2026).
    spin: 90,
    spawn: 'ahead',
    threat: 3,
    salvage: 28,
    // Eight mounts round the edge, one every 45° from the bow, clockwise: twin guns on the four faces,
    // light autocannons on the four corners. Each bearing is covered by two or three of them.
    turrets: [
      spine('truckGun', 9, 0, 0),
      spine('apcAutocannon', 6.5, 6.5, 45),
      spine('truckGun', 0, 9, 90),
      spine('apcAutocannon', -6.5, 6.5, 135),
      spine('truckGun', -9, 0, 180),
      spine('apcAutocannon', -6.5, -6.5, -135),
      spine('truckGun', 0, -9, -90),
      spine('apcAutocannon', 6.5, -6.5, -45),
    ],
    callout: { text: 'Hedgehogs\nGuns on every side. Stay out of their reach.', per: 'first' },
  },
  scorcher: {
    // A small open car with a fuel tank and a flame projector (the user, Dec 25, 2026: "a small ground
    // vehicle with a short ranged flame thrower (blue flame)"): the engines' fire on the open field.
    // It runs in alongside, burns the hull for a burst, sheers off while the projector recovers, and
    // comes again. However it dies, its fuel goes up (the user, Dec 25, 2026: "have the scorcher
    // explode when destroyed").
    id: 'scorcher',
    name: 'Scorcher',
    // Lower than a gun truck's 45, so its own blast sets off an unhurt one beside it.
    hp: 30,
    targetClass: 'light',
    facing: VEHICLE_FACING,
    reverseSpeed: 0,
    radius: 5,
    obstacle: 'light',
    mobility: 'tracked',
    canHide: false,
    // The gun truck's: it overhauls any hull at cruise.
    maxSpeed: 95,
    accel: 90,
    turretDegPerSec: 240,
    weapon: 'scorcherFlamer',
    // To the hull's middle: from inside this its flame (58 from a nozzle 5 ahead) always reaches the hull's side.
    fireRange: 50,
    aimTime: 0.35,
    // Alongside 9 beyond the side, abeam the middle (inside its blast's reach, 12, of the side); between
    // bursts 60 out and 20 back; it turns in again with 0.9 s of its reload left.
    behavior: alongside({ gap: 9, abeam: 0, out: 60, back: 20, ready: 0.9 }),
    spawn: 'edges',
    threat: 1.25,
    salvage: 6,
    notFirst: true,
    // A third of the bomb truck's reach (36), two fifths of its damage (100); fuel going up.
    explodes: { radius: 12, damage: 40, fuse: 0, fire: true, hot: true },
    callout: { text: "Scorchers\nBlue flame burns armor. Don't let them alongside.", per: 'first' },
  },
  trainEngine: {
    // An armored train's engine (SPEC §4.4 Intercept, §7.3): it pulls its section, and it's the
    // mode's target. It never drives itself: the train puts it on the line each step
    // (`sim/train.ts`). Thick all round, and too big to crush. Its only weapons are two flame
    // projectors, one behind the plow and one on the cab roof, for whatever comes alongside: they
    // reach a hull in the lane where the lane runs close to the line.
    ...trainVehicle(),
    id: 'trainEngine',
    name: 'Engine',
    hp: 260,
    facing: ENGINE_FACING,
    radius: 15,
    salvage: 30,
    ramDamage: 60,
    turrets: [
      { weapon: 'trainFlamer', pivot: { x: 15, y: 0 }, turretDegPerSec: 120, fireRange: 105, aimTime: 0.6, target: 'behemoth' },
      { weapon: 'trainFlamer', pivot: { x: -19, y: 0 }, turretDegPerSec: 120, fireRange: 105, aimTime: 0.6, target: 'behemoth' },
    ],
  },
  trainRailwayGun: {
    // The lead section's railway gun (SPEC §T7): a huge gun on a long car behind
    // the lead engine. It shells the Behemoth from anywhere on the train, on screen or off, and
    // can't lay its gun on anything closer than its minimum range. Too big to crush.
    ...trainVehicle(),
    id: 'trainRailwayGun',
    name: 'Railway gun',
    hp: 320,
    facing: ENGINE_FACING,
    // One hit circle for a 68-long car: its ends are a little harder to hit than its middle.
    radius: 18,
    turretDegPerSec: 30,
    weapon: 'railwayGunShell',
    fireRange: 1200,
    aimTime: 1,
    salvage: 45,
    ramDamage: 60,
    offscreen: true,
  },
  trainGunCar: {
    // A turret on a flatcar with the fortress gun in it: the train's hardest shots (§T6).
    ...trainVehicle(),
    id: 'trainGunCar',
    name: 'Gun car',
    hp: 150,
    turretDegPerSec: 40,
    weapon: 'emplacementGun',
    fireRange: 270,
    aimTime: 0.9,
    salvage: 20,
  },
  trainTwinGunCar: {
    // Two of the gun car's turrets on one long mount, fore and aft, each laid on its own (§T6).
    ...trainVehicle(),
    id: 'trainTwinGunCar',
    name: 'Twin gun car',
    hp: 190,
    salvage: 28,
    turrets: [
      { weapon: 'emplacementGun', pivot: { x: 9, y: 0 }, turretDegPerSec: 40, fireRange: 270, aimTime: 0.9, target: 'behemoth' },
      { weapon: 'emplacementGun', pivot: { x: -9, y: 0 }, turretDegPerSec: 40, fireRange: 270, aimTime: 0.9, target: 'behemoth' },
    ],
  },
  trainAutocannonCar: {
    // A quick-firing mount: short bursts at anything that comes inside its reach (§T6).
    ...trainVehicle(),
    id: 'trainAutocannonCar',
    name: 'Autocannon car',
    hp: 130,
    turretDegPerSec: 150,
    weapon: 'trainAutocannon',
    fireRange: 220,
    aimTime: 0.5,
    salvage: 16,
  },
  trainHowitzerCar: {
    // A howitzer on a turntable: it marks a zone where the hull will be and drops a pair of rounds
    // on it (the field battery's fire; it can't lay its gun on what's close, §T6).
    ...trainVehicle(),
    id: 'trainHowitzerCar',
    name: 'Howitzer car',
    hp: 130,
    turretDegPerSec: 40,
    weapon: 'trainHowitzer',
    fireRange: 320,
    aimTime: 0.9,
    salvage: 20,
  },
  trainRocketCar: {
    // A rack of unguided rockets, rippled off at the hull: wild, but a lot of them (§T6).
    ...trainVehicle(),
    id: 'trainRocketCar',
    name: 'Rocket car',
    hp: 120,
    turretDegPerSec: 70,
    weapon: 'trainRockets',
    fireRange: 250,
    aimTime: 1,
    salvage: 18,
  },
  trainShieldCar: {
    // A loader's arm holding an armor plate out between the Behemoth and the train (`shield`):
    // direct fire stops on it, lobbed shells go over. Unarmed; its `turret` is the arm.
    ...trainVehicle(),
    id: 'trainShieldCar',
    name: 'Shield car',
    hp: 140,
    salvage: 18,
    shield: { reach: 22, width: 46, degPerSec: 40, range: 340 },
  },
  trainCaboose: {
    // An attack train's tail: thick plate, a rocket rack amidships, a gun turret forward and an
    // autocannon aft.
    ...trainVehicle(),
    id: 'trainCaboose',
    name: 'Armored caboose',
    hp: 240,
    facing: CABOOSE_FACING,
    radius: 14,
    turretDegPerSec: 70,
    weapon: 'trainRockets',
    fireRange: 250,
    aimTime: 1,
    salvage: 40,
    turrets: [
      { weapon: 'emplacementGun', pivot: { x: 12, y: 0 }, turretDegPerSec: 40, fireRange: 270, aimTime: 0.9, target: 'behemoth' },
      { weapon: 'trainAutocannon', pivot: { x: -12, y: 0 }, turretDegPerSec: 150, fireRange: 220, aimTime: 0.5, target: 'behemoth' },
    ],
  },
  trainLaserCar: {
    // A beam turret on a flatcar (§T6, Dec 29, 2026): the heavy laser tower's weapon at a car's
    // scale (`laser`, sim/laser.ts). It lays a harmless targeting laser through where the hull will
    // be, and 2 s later its beam strikes the ground and rakes outward along the lane. Only from
    // inside the frame, as every car but the railway gun.
    ...trainVehicle(),
    id: 'trainLaserCar',
    name: 'Laser car',
    // As thin as the howitzer car.
    hp: 130,
    turretDegPerSec: 45,
    weapon: 'carLaser',
    fireRange: 300,
    // The targeting laser's warning before the beam: the tower's 2 s (the director, Dec 29, 2026: at
    // 1.5 s a lane from a car beside the hull could not be got out of).
    aimTime: 2,
    salvage: 20,
    // The rake: 150 out from the strike point in half a second (the tower's pace, 300 a second, over
    // half its run); its lane 8 wide, narrower than the tower's 10 and a fifth of a Class II's 40.
    laser: { beam: 0.5, rake: 150, half: 4 },
  },
  trainMissileCar: {
    // A rack of the missile launcher's homing missiles, fired in pairs (§T6).
    ...trainVehicle(),
    id: 'trainMissileCar',
    name: 'Missile car',
    hp: 130,
    turretDegPerSec: 90,
    weapon: 'trainMissiles',
    fireRange: 300,
    aimTime: 1.1,
    salvage: 20,
  },
  trainTroopCar: {
    // Riflemen with rockets at firing slits down both sides, aimed low at the treads: short range,
    // so it punishes hugging the train (§T6). Its squads jump out when it's destroyed or cut loose.
    ...trainVehicle(),
    id: 'trainTroopCar',
    name: 'Troop car',
    hp: 140,
    turretDegPerSec: 360,
    weapon: 'troopRockets',
    fireRange: 110,
    aimTime: 0.6,
    salvage: 15,
  },
  trainMineCar: {
    // A mine flinger: it lobs mines onto the Behemoth's line ahead of it (its throw is
    // `TrainCarDef.fling`, worked by the train, sim/train.ts). No gun.
    ...trainVehicle(),
    id: 'trainMineCar',
    name: 'Mine flinger',
    hp: 120,
    salvage: 15,
  },
  trainAmmoCar: {
    // Unarmed and thin-skinned: destroyed, it goes up (`TrainCarDef.volatile`) on its neighbors.
    ...trainVehicle(),
    id: 'trainAmmoCar',
    name: 'Ammo car',
    hp: 70,
    salvage: 8,
  },
  trainBoxcar: {
    // Unarmed cargo: it fills the places in a train the node's threat doesn't arm.
    ...trainVehicle(),
    id: 'trainBoxcar',
    name: 'Boxcar',
    hp: 90,
    // A hold full of supplies.
    salvage: 12,
  },
  trainAmbushCar: {
    // A boxcar to look at (`masked`): when the hull comes alongside its side panels are blown off
    // and it's a gun deck, a turret amidships and an autocannon mount at each end (§T21).
    ...trainVehicle(),
    id: 'trainAmbushCar',
    name: 'Ambush car',
    hp: 150,
    turretDegPerSec: 40,
    weapon: 'emplacementGun',
    fireRange: 270,
    aimTime: 0.9,
    salvage: 26,
    masked: { range: 170, drop: 0.7 },
    turrets: [
      { weapon: 'trainAutocannon', pivot: { x: 12, y: 0 }, turretDegPerSec: 150, fireRange: 220, aimTime: 0.5, target: 'behemoth' },
      { weapon: 'trainAutocannon', pivot: { x: -12, y: 0 }, turretDegPerSec: 150, fireRange: 220, aimTime: 0.5, target: 'behemoth' },
    ],
  },
};

/** The sides of the battlefield a last-stand wave can come in from. */
export type WaveSide = 'ahead' | 'behind' | 'left' | 'right';
