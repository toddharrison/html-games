import type { BehaviorDef } from '../content/behaviors';
import type { EnemyDef, EnemyId, EnemyTurretDef } from '../content/enemies';
import type { PoolSpec, ProjectileKind, RoundSpec, ShellSpec, WeaponDef } from '../content/weapons';
import type { NavState } from './ai/nav';
import type { BoatState } from './boat';
import type { BombState } from './bomb';
import type { Owner } from './events';
import type { MaskState } from './mask';
import type { RadarState } from './radar';
import type { ScramblerState } from './scrambler';
import type { TrapdoorState } from './trapdoor';
// The one import here that is not a type. This file is in the battle's import ring by it: `kindsOf` is a
// `function` declaration, and it is called only inside `sealed` (see the head of sim/unitKinds.ts).
import { kindsOf } from './unitKinds';

/** Plain-data entities. Systems in other modules operate on them. */

/**
 * One of a unit's guns: its weapon, where its turret points, and its firing cycle. The unit itself
 * is its main gun (turning on its center); extra turrets (`EnemyDef.turrets`) are in `Enemy.guns`.
 */
export interface EnemyGun {
  /** Null: unarmed (convoy vehicles). */
  weapon: WeaponDef | null;
  /** Turret angle in world space. */
  turret: number;
  cooldown: number;
  /** Seconds left in the aim telegraph before a shot; 0 = not aiming. */
  windup: number;
  /** Salvo weapons: rounds left in the volley being fired, and time to the next one. */
  salvoLeft: number;
  salvoTimer: number;
  /** Area fire: the zone the volley being fired is laid on (SPEC §7 artillery): the mark in `World.barrages` itself. */
  zone?: Barrage;
}

/** An extra turret (SPEC §7 siege tank). */
export interface TurretGun extends EnemyGun {
  def: EnemyTurretDef;
}

export interface Enemy extends EnemyGun {
  id: number;
  def: EnemyDef;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Which way the hull faces (it backs up when falling back, so not always its course). */
  heading: number;
  /** Backing away from the Behemoth, front armor toward it (SPEC §7 "Facing armor"). */
  reversing: boolean;
  hp: number;
  /** Extra turrets, in `def.turrets` order; empty for most units. */
  guns: TurretGun[];
  alive: boolean;
  /** Concealed from the player (SPEC §4.5): not drawn, not auto-targeted, can't be locked on to. */
  hidden: boolean;
  /** Seconds it stays visible after firing or being hit, even in concealing terrain. */
  exposed: number;
  /** One of the battle mode's targets (SPEC §4.4: a fortress gun, a convoy hauler, a train's engine). */
  objective: boolean;
  /**
   * A vehicle of one of the battle's trains (SPEC §7.3), or troops riding one (`AiMemory.riding`):
   * the train puts it in its place each step (`sim/train.ts`), and drops it itself, so it isn't
   * despawned for falling behind the frame.
   */
  train?: true;
  /**
   * A behavior the battle gave it in place of its own (a convoy escort's screen); its own last-stand
   * ring and weave still apply. Dropped once the role has nothing left to do.
   */
  role?: BehaviorDef;
  /**
   * The tank the brake brought on (SPEC §7.14, `sim/chaser.ts`): outside the threat budget
   * (`liveThreat`), held to the hull's pace, and gone once left behind. Unset on every other unit.
   */
  chaser?: true;
  ai: AiMemory;
  /** On fire (SPEC §6 flamethrower): damage a second, seconds left, and the round whose `vs` scales it. */
  burn?: { dps: number; left: number; spec: RoundSpec };
  /** Knocked out by an EMP (SPEC §6): seconds until it can drive, aim, and fire again. */
  stunned?: number;
  /**
   * It came out of the Monolith's bays (SPEC §4.4, `sim/monolith.ts`): seconds it still has to get
   * clear of the prow before it counts as rolled over; 0 once it's out. Unset on every other unit.
   */
  bay?: number;
  /**
   * Off the ground (SPEC §7.7): its height on the way, 0 at take-off and landing, 1 at the top of a
   * leap. Unset on the ground. Read it through `aloft` and `altitude`: whatever leaves the ground
   * sets it, and every weapon, blast, and tread asks `aloft`.
   */
  air?: number;
}

/**
 * A burning tile (SPEC §6 "Fire"). A tile that burns itself (a wood, a house) burns until it's
 * down. Ground that doesn't (`fuel` set) has burning fuel lying on it, which burns out.
 */
export interface TileFire {
  col: number;
  row: number;
  /** Seconds it has burned. */
  age: number;
  /** Burning fuel on ground that doesn't burn itself: seconds until it's burnt out. */
  fuel?: number;
  /** Burning fuel that pours smoke (a wreck); a tile that burns itself always does. */
  smokes?: boolean;
}

/**
 * A unit's memory. First what any unit may have: behavior state, each behavior using the fields it
 * needs (content/behaviors.ts), and what the common rules keep. Then, at the end, a unit kind's own
 * memory, one block a kind (the kinds: sim/unitKinds.ts).
 */
export interface AiMemory {
  /** Bearing from the Behemoth to the unit's target point (radians). */
  orbitAngle: number;
  /** Which way the bearing drifts. */
  orbitDir: 1 | -1;
  /** Preferred distance from the Behemoth. */
  orbitRange: number;
  /** Seconds until the behavior rethinks its plan. */
  retargetIn: number;
  /** Its planned route (`sim/ai/nav.ts`); missing until its first step. */
  nav?: NavState;
  /** Ambusher: the cover spot it's heading for or holding; null = none chosen yet. */
  anchor: { x: number; y: number } | null;
  /** Convoy: its place across the lane (world units off the lane's center). */
  /** Seconds until its point-defense gun can fire again (`EnemyDef.pointDefense`). */
  pdReload?: number;
  /** Where its point-defense gun last laid (world angle; cosmetic, the view turns its mount there). */
  pdAim?: number;
  laneOffset?: number;
  /** A hauler's guard (`MODES.chase.convoy.guards`): the hauler's id, and which side of it the guard rides. */
  wardId?: number;
  guardSide?: -1 | 1;
  /** Mine layer: seconds until its next mine, and mines left. */
  mineIn?: number;
  minesLeft?: number;
  /** Too big to crush: seconds until it can be rammed again (`RAM.again`). */
  ramIn?: number;
  /** A weaving unit (ski troops, a behavior's `weave`): its sideways jink (±1) and seconds until it flips. */
  weave?: 1 | -1;
  weaveIn?: number;
  /** Seconds since its last jink (the fire control needs `EVASION.settle` to track it). */
  weaveAge?: number;
  /** Skirmisher with smarts: the bearing round the hull it's working toward, and seconds until it rethinks it. */
  aim?: number;
  aimIn?: number;
  /** Raider: the step of its cycle, seconds left in it, its HP when the run began, and the staging spot it rolled (ahead of the hull's middle, out beyond its side). */
  raid?: 'stage' | 'run' | 'break';
  /** A screening role's peel (`ScreenDef.peel`): seconds left in this spell, and whether it's off attacking. */
  peelT?: number;
  peeled?: boolean;
  /** Coming in to join a screen (`ScreenDef.join`): its pass up the hull's side, and seconds of it left. */
  joining?: boolean;
  joinT?: number;
  /** Dodging (`ScreenDef.dodge`): the sidestep (a unit vector), seconds of it left, seconds until it can flinch again, and the last round it rolled for. */
  dodgeX?: number;
  dodgeY?: number;
  dodgeT?: number;
  dodgeRest?: number;
  dodgeSeen?: number;
  /** The sidestep is out of a main gun's round: the hard skid (`DodgeDef.thrust`, `boost`). */
  dodgeBig?: boolean;
  /** When an automatic weapon of the hull's last picked it as its target (`DodgeDef.jink`). */
  targetedAt?: number;
  /** Jinking while aimed at (`DodgeDef.jink`): seconds of it left, which way, and seconds to the next flip. */
  jinkT?: number;
  jink?: -1 | 1;
  jinkFlip?: number;
  raidT?: number;
  raidHp?: number;
  raidAhead?: number;
  raidOut?: number;
  /** Bomb truck: its run has started (it's been in the frame), so the view strobes it (SPEC §7.4). A train's vehicle: abandoned, its scuttling charge set. Loose, since the two share it (the truck's last stretch is its own: `bomb.close`). */
  charging?: boolean;
  /** A train's vehicle in a crossover's tunnel (`Terrain.underground`): out of sight and out of reach, its guns quiet. */
  under?: boolean;
  /**
   * Under a standing overpass's deck (`Terrain.underDeck`, set by `stepConcealment`): as a train's vehicle
   * in a tunnel, out of sight, out of reach, and its guns quiet (a round fired there would hit the deck).
   * Loose, since any ground unit of any kind or none passes under one.
   */
  deck?: boolean;
  /** Troops on a train car's roof (`TrainCarDef.riders`): the train carries them, so they don't walk (`sim/trainCars.ts`). */
  riding?: boolean;
  /** Riding: the share of what's shot at it that its car's parapet keeps off (`TrainCarDef.riders.cover`). */
  parapet?: number;
  /** It's been on screen (and its kind counted in `World.sighted`, its callout made if it has one). */
  sighted?: boolean;
  /** Riding an APC's deck (`sim/apc.ts`): the APC's `Enemy.id`. It carries the unit, which neither moves nor fires of its own. Loose, since the APC sets it on its rider, a unit of another kind or of none. */
  carrier?: number;
  /** A rifleman (`SkirmishLineDef`): on a rush (or scattering) to `anchor`, not firing; else holding there and firing. Loose, with `fan`: each rifleman's own, where the regiment's block is one object all its riflemen share. */
  rushing?: boolean;
  /** A rifleman fanning out from his regiment's pack (`fanOut`, sim/regiment.ts): his place in its line, and when the fan-out ends (`World.time`). */
  fan?: { x: number; y: number; until: number };
  /** A spotter or a commander (`SpotterDef`, `CommanderDef`): running from the hull. Loose, since a mobile radar's behavior and a command jeep's share it. */
  fleeing?: boolean;
  /** A getaway (`GetawayDef`, the mobile command post): it has pulled out and is running (`stepObjective` sets it). */
  running?: boolean;

  // A unit kind's own memory, one block a kind, in the order of the kinds' table (sim/unitKinds.ts; the laser
  // tower, the command jeep, and the shield car keep none here; a boat's is made by its behavior, sim/ai/patrol.ts). A block is on units of its kind only, and
  // is not there until its kind's own code first writes to it: read it with `?.`, and make it where it is
  // first written (`(e.ai.radar ??= {}).track = …`), never by a seeded draw. A new kind's memory is a
  // block here, its type beside its rules in the kind's own file.
  /** A trapdoor team (`EnemyDef.trapdoor`, `sim/trapdoor.ts`): its lid, and whether its hole has been seen; missing until its first step. */
  trapdoor?: TrapdoorState;
  /** A masked unit (`EnemyDef.masked`, `sim/mask.ts`): its cover, and the moment after it comes off; set as the unit is made. */
  mask?: MaskState;
  /** A jump trooper's state (`EnemyDef.jump`, `sim/jumpTroops.ts`); set when it is fielded. */
  jump?: JumpState;
  /** A sapper team's state (`EnemyDef.sappers`, `sim/sappers.ts`); missing until its first step. */
  sap?: SapperState;
  /** An APC (`EnemyDef.apc`, `sim/apc.ts`): what it still carries, and where it is in its run. */
  apc?: ApcState;
  /** A rifleman of an infantry regiment (`EnemyDef.regiment`, `sim/regiment.ts`): the regiment he is one of, shared by all of it. */
  regiment?: Regiment;
  /** A bomb truck (`EnemyDef.bomb`, `sim/bomb.ts`): the last stretch of its run; missing until its first step. */
  bomb?: BombState;
  /** A mobile radar (`EnemyDef.radar`, `sim/radar.ts`): its track, and where it stands; missing until it is put down beside a gun, or its first step. */
  radar?: RadarState;
  /** A boat (`EnemyDef.boat`, `sim/boat.ts`): a patrol boat's place beside the hull, and how long for; missing until its first step, and on a boat that holds a stretch. */
  boat?: BoatState;
  /** A scrambler (`EnemyDef.scrambler`, `sim/scrambler.ts`): its lock on the hull; missing until its first look. (Where it stands is its behavior's, in the radar's block: `radar.spot`, written by the spotter it shares.) */
  scrambler?: ScramblerState;
}

/**
 * An infantry regiment in the field (SPEC §7.12): one object, shared by every rifleman of it
 * (`AiMemory.regiment`). `id`: its first rifleman's `Enemy.id`. `left`: riflemen not yet dead; one
 * left behind by the frame is never dead, so a regiment with one so left is never killed.
 */
export interface Regiment {
  id: number;
  left: number;
}

/**
 * Where an APC is in its work (SPEC §7.10, `sim/apc.ts`):
 * - `run`: making for its drop point (`CarrierDef`), troops aboard;
 * - `halt`: there, braking to a stop;
 * - `drop`: stopped, its ramp down: `t` seconds since it stopped (the riders are down, and a team
 *   comes out every `ApcDef.each` s once the ramp is);
 * - `fight`: empty, at the hull's flank with its autocannon.
 */
export interface ApcState {
  phase: 'run' | 'halt' | 'drop' | 'fight';
  t: number;
  /** The teams still inside, by kind: not on the field, out of reach of everything. */
  inside: EnemyId[];
  /** Its riders' `Enemy.id`s, still on its deck (gone ones are dropped as it carries them). */
  riders: number[];
  /** The side of the hull's line it drops on (+1 the hull's right). */
  side: 1 | -1;
  /** Seconds on screen while on its run (`CarrierDef.late`). */
  seen: number;
}

/**
 * Where a jump trooper is in its rhythm (SPEC §7.7):
 * - `ground`: standing; it turns and fires (its rocket readied by the landing) and leaps again once
 *   `t` has run out and its partner is down;
 * - `air`: on a leap from (fromX, fromY) to (toX, toY), `t` seconds from coming down (`Enemy.air` is set).
 */
export interface JumpState {
  phase: 'ground' | 'air';
  t: number;
  /** Seconds since it last came down: its jets will take it clear of the hull once `JumpDef.ready` has passed. */
  down: number;
  /** The leap: where it took off and where it comes down (world). On the ground, its last leap. */
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  /** Its partner's `Enemy.id`; null once that one is dead or gone (it no longer holds this one back). */
  partner: number | null;
  /** The side of the hull it keeps to (+1 the hull's right, -1 its left); 0 until its first leap. */
  side: 1 | -1 | 0;
  /** Held by the dev lever (`devJumpTroops`): on the ground, or at the top of a leap, until let go. */
  hold?: 'ground' | 'air';
}

/**
 * Where a sapper team is in its work (SPEC §7.5):
 * - `wait`: in cover with the charge, watching for the hull to come into reach;
 * - `board`: sprinting for the side of a hull slow enough to board;
 * - `climb`: at the hull's side, climbing (it can still be shot);
 * - `deck`: aboard, crossing the deck to `target`; `set`: at it, setting the charge;
 * - `lay`: sprinting the charge out onto the line of a hull too fast to board, then laying it there;
 * - `stand`: the charge laid, falling back to fire it when the hull is over it;
 * - `spent`: no charge left (set, fired, or lost): troops making for cover.
 */
export interface SapperState {
  phase: 'wait' | 'board' | 'climb' | 'deck' | 'set' | 'lay' | 'stand' | 'spent';
  /** It still carries its charge (every phase up to setting or laying it). */
  charge: boolean;
  /** Seconds left of the climb, the setting, or the laying (0 while running). */
  t: number;
  /** On the hull (`climb`, `deck`, `set`): where, in hull space (x forward, y to the right). */
  hx: number;
  hy: number;
  /** The component it is going for or working on (`deck`, `set`); null before it's aboard. */
  target: string | null;
  /** `stand`: the charge it laid (`GroundCharge.id`), and where it falls back to. */
  laid?: number;
  backX?: number;
  backY?: number;
}

/**
 * A sapper team's charge lying on the hull's line (SPEC §7.5): its team fires it by hand while the
 * hull is over it; a round of the player's sets it off where it lies; with its team dead it's dead
 * weight (`dead`), and nothing sets it off.
 */
export interface GroundCharge {
  id: number;
  /** The team that laid it (`Enemy.id`). */
  team: number;
  x: number;
  y: number;
  /** Its body, for the player's rounds: a circle round its middle. */
  body: number;
  /** Its blast. */
  radius: number;
  damage: number;
  /** Its team is dead: nobody is left to fire it, and it never goes off. */
  dead: boolean;
  /** Set off this step, and how: fired by its team's hand, or shot; null while it lies there. */
  off: 'hand' | 'shot' | null;
  alive: boolean;
}

/** A sapper team's charge set against a component of the hull (SPEC §7.5), its fuse running: it goes off whatever becomes of the team. */
export interface HullCharge {
  component: string;
  /** Where it sits, in hull space (x forward, y to the right). */
  hx: number;
  hy: number;
  /** Seconds left, of `total`. */
  fuse: number;
  total: number;
  /** What it takes off the component (integrity points). */
  damage: number;
}

/**
 * A target zone marked on the ground (SPEC §7 artillery): a battery's volley is on its way into
 * it. Drawn from the moment the shells go up until the last one lands.
 */
export interface Barrage {
  x: number;
  y: number;
  radius: number;
  /** Sim time it was marked, when the first round lands, and when the last one does. */
  from: number;
  lands: number;
  until: number;
  /** One big round's mark (the Monolith's heavy rocket, SPEC §4.4): drawn as its own, larger sign. */
  heavy?: boolean;
  /** A gun's volley: when the last round fired so far lands. A volley cut short ends its mark then (`cutVolley`). */
  last?: number;
}

/**
 * A heavy laser tower's lane (SPEC §7.11, `sim/laser.ts`), fixed once laid: its targeting laser runs
 * from the emitter (x0, y0) through the strike point (sx, sy), where the beam touches down, half the
 * rake short of where the hull will be when the rake crosses it, to the end of the rake (x1, y1). First the harmless targeting laser (`aim`); then the beam
 * (`beam`) touches down at the strike point and rakes outward to the end, hitting what it crosses
 * within `half` of the line. A train's laser car lays them too (SPEC §T6, `car`): its emitter moves
 * with the car, so (x0, y0) follows it; the rest of the lane stays fixed.
 */
export interface LaserLane {
  /** The tower's (or the laser car's) `Enemy.id`. */
  id: number;
  x0: number;
  y0: number;
  sx: number;
  sy: number;
  x1: number;
  y1: number;
  half: number;
  phase: 'aim' | 'beam';
  /** Seconds left in the phase, and the phase's whole length. */
  t: number;
  span: number;
  /** Seconds the rake takes (known while the targeting laser is still up). */
  beam: number;
  /** How far past the strike point the beam has raked so far. */
  d: number;
  /** What the rake has hit already, each once: the hull, its trailer, and drones' and units' ids. */
  hull?: true;
  trailer?: true;
  struck: number[];
  /** The last tile the rake crossed (`fireKey`), so each is cut and set burning once. */
  tile: number;
  /** Raked out or dropped (the tower destroyed or stunned, or the battle over): gone next step. */
  done?: true;
  /**
   * Laid by a train's laser car (SPEC §T6): drawn at the car's scale (render/views/laserLanes.ts),
   * its emitter end following the car, and dropped with no beam if the car leaves the frame, is
   * abandoned, or goes into a tunnel; never `left` to fire on its own.
   */
  car?: true;
  /**
   * Its tower, once the frame has left it behind and it is cleared off the field with this lane laid
   * (SPEC §7.11: a lane once laid is fired): the lane is stepped through it from then on (`stepLeftLanes`).
   */
  left?: Enemy;
}

export interface Projectile {
  id: number;
  owner: Owner;
  weapon: WeaponDef;
  /** Flight behavior, from the weapon's projectile spec. */
  kind: ProjectileKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  traveled: number;
  /** Distance after which it detonates (aim point) or fizzles. */
  fuse: number;
  /** Missiles: the unit they're locked on to (null = dumb-fired at a point). */
  targetId: number | null;
  /** Missiles: where they're heading (the target's last known position, or the aim point). */
  tx: number;
  ty: number;
  alive: boolean;
  /** The tile it was fired from inside (a garrisoned building): its walls don't stop it. */
  shelter?: { col: number; row: number };
  /** An auto shot fire control let fall short of its target (`FIRE_CONTROL.short`): a bullet kicks up the ground where it ends (`groundHit`). */
  short?: true;
  /**
   * An enemy missile the Behemoth's ECM suite has tested (`sim/ecm.ts`, once each): `fooled` lost its
   * lock and flies on to (tx, ty), where it bursts; `held` kept it.
   */
  ecm?: 'fooled' | 'held';
  /** A hunter drone's round: the one thing that hits a sapper team aboard the hull (SPEC §7.5). */
  hunter?: true;
  /** An enemy missile fired by a gun a mobile radar serves (SPEC §7.8): × its turn rate, for the whole flight. */
  turn?: number;
}

/**
 * A burning patch on the ground (plasma, SPEC §6): it damages every unit and terrain tile inside it
 * for a few seconds, and the Behemoth too if it drives over it.
 */
export interface Pool {
  id: number;
  x: number;
  y: number;
  /** The round that left it (its `vs` scales the damage to units) and its pool tuning. */
  spec: ShellSpec;
  pool: PoolSpec;
  /** Seconds it has burned. */
  age: number;
  /** Seconds until its next damage tick. */
  tick: number;
  /** Damage ticks left; it's gone after the last. */
  ticks: number;
}

/** An oil slick on the ground (`sim/spills.ts`): harmless until fire reaches it, then it all burns. */
export interface OilSpill {
  id: number;
  x: number;
  y: number;
  radius: number;
  /** Seconds it has lain there. */
  age: number;
}

/**
 * A jettisoned trailer lying in the track (SPEC §5.5): it coasts to a stop, then blows when an
 * enemy comes close or a round hits it once it's armed, or on its own when its time runs out.
 */
export interface Mine {
  id: number;
  x: number;
  y: number;
  heading: number;
  vx: number;
  vy: number;
  /** Seconds until an enemy or a hit can set it off. */
  arm: number;
  /** Seconds until it blows on its own. */
  life: number;
  /** Seconds to the blast once set off; null = not set off. */
  fuse: number | null;
  /** Its body, for hits: a circle around its center. */
  radius: number;
  /** Its blast, fixed by what it carried when it was cut loose. */
  blastRadius: number;
  blastDamage: number;
  alive: boolean;
}

/**
 * A drone out of its bay (SPEC §5.5 "Drone bays"): a repair drone flying to its work spot over a
 * tread pod (SPEC §5.1), a sentinel on its circle round the machine, a hunter circling its prey, or
 * any of them flying home; what kind it is is its bay's. Docked drones aren't entities; the bay
 * just counts them.
 */
export interface Drone {
  id: number;
  /** Index of the trailer bay it belongs to. */
  bay: number;
  x: number;
  y: number;
  heading: number;
  hp: number;
  /** Its body (units), for hits. */
  radius: number;
  /**
   * Patching a tread set from its bay's pool, reviving the treads, guarding (a sentinel on its
   * circle), hunting (a hunter after `targetId`), or going home to dock.
   */
  task: 'repair' | 'revive' | 'guard' | 'hunt' | 'return';
  /** The tread set it's working on (repair, revive). */
  target: string | null;
  /** Which of the set's anchor points it works at; a combat drone's place on its circle. */
  spot: number;
  /** At its spot, powered, and working this step (for the renderer's sparks). */
  working: boolean;
  alive: boolean;
  /** Combat drones: seconds until its gun can fire again. */
  cooldown?: number;
  /** Sentinels: seconds out with nothing to shoot. */
  idle?: number;
  /** Hunters: the unit it's after. */
  targetId?: number | null;
}

/** A sapper team on the hull (SPEC §7.5): climbing its side or on its deck. The hull carries it, and nothing touches it (`sealed`) but, aboard, a hunter drone's round. */
export function onHull(e: Enemy): boolean {
  const phase = e.ai.sap?.phase;
  return phase === 'climb' || phase === 'deck' || phase === 'set';
}

/** A sapper team on the hull's deck (SPEC §7.5): out of reach of everything but a hunter drone's round. */
export function aboard(e: Enemy): boolean {
  const phase = e.ai.sap?.phase;
  return phase === 'deck' || phase === 'set';
}

/** Off the ground (SPEC §7.7: a jump trooper on a leap): only the hull's point defense, a hunter drone's round, and the reactor's detonation reach it (`sealed`, `reachedBy`). */
export function aloft(e: Enemy): boolean {
  return e.air !== undefined;
}

/** How high it is: 0 on the ground, rising to 1 at the top of a leap (for the art: shadow, scale, jets). */
export function altitude(e: Enemy): number {
  return e.air ?? 0;
}

/** Allocate a unique entity id from the world's counter. */
export function allocId(w: { nextId: number }): number {
  return w.nextId++;
}

/**
 * Out of reach: nothing touches it but the treads. Rounds pass over it, blasts and splash do
 * nothing, and the autos and missile locks pass it by. A unit its kind has sealed off is (a trapdoor
 * team under its lid, SPEC §7.4: asked through the kinds' table, `seals`, sim/unitKinds.ts).
 */
export function sealed(e: Enemy): boolean {
  // A train's vehicle in a tunnel is as far out of reach, and so is a sapper team on the hull,
  // climbing or aboard (SPEC §7.5), and a unit in the air (SPEC §7.7).
  // So is a unit under an overpass's deck.
  if (e.ai.under || e.ai.deck || onHull(e) || aloft(e)) return true;
  return kindsOf(e.def).some((k) => k.seals?.(e));
}

/** The two things that reach past `sealed`: a hunter drone's round, and the hull's point defense. */
export type Reach = 'hunter' | 'pointDefense';

/**
 * Whether `by` gets through to a unit `sealed` keeps everything else off, decided here alone: a
 * hunter drone's round reaches a sapper team aboard the hull (SPEC §7.5) and a unit in the air
 * (§7.7); the hull's point defense, a unit in the air. The reactor's detonation takes everything in
 * its reach, sealed or not (`detonate` never asks).
 */
export function reachedBy(e: Enemy, by: Reach): boolean {
  return aloft(e) || (by === 'hunter' && aboard(e));
}
