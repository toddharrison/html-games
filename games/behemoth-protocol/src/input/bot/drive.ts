import { BOT_STYLES, type BotDriving, type BotStyleId } from '../../content/botStyles';
import type { ChassisDef } from '../../content/chassis';
import { OBSTACLE_CLASSES, type ObstacleClass } from '../../content/obstacles';
import { MATERIALS } from '../../content/terrain';
import { MOVEMENT, TERRAIN_GEN } from '../../content/tuning';
import { breaksRock, courseAfter, hullWidth, lateralLimit, loadMass, ramRating, speedLimits, treadSets, type BehemothState } from '../../sim/behemoth';
import { frameRight } from '../../sim/frame';
import { laneDistance } from '../../sim/laser';
import { stepsOver } from '../../sim/strider';
import { SIM_DT } from '../../sim/loop';
import { clamp, easeToward } from '../../sim/math';
import { stopsShots } from '../../sim/terrain';
import type { World } from '../../sim/world';

/**
 * The autopilot's driving (`input/demoBot.ts` puts it together with the fighting): it picks a line
 * across the field by what the hull it drives would pay over the stretch ahead, holds that line, and
 * changes it only when another is clearly better, once, without swinging back. What a hull pays is
 * read from its data, never its id (`driveFacts`): its drive kind, what its legs step over, the class
 * its `classAs` makes each obstacle, its drive sets' and front plate's integrity, its ram gear, its
 * ground box, its mass, and how quickly it can move across (its lateral figures).
 */

export const DRIVE = {
  /**
   * It reads the ground as far ahead as the frame shows (what a player sees), at least `minSight`.
   * Within its turn-in (the forward distance it covers while it moves a hull's width across, from rest
   * to rest) and the near stretch, what's on a line counts in full; beyond, less and less, to `far` at
   * the edge of sight (there's time to re-plan). So a hull slow into and out of a turn (the Skimmer)
   * weighs what's ahead in full further out, and starts its line change earlier.
   */
  minSight: 64,
  far: 0.1,
  /** Where it measures the guaranteed lane, and (half this) an armored train's line, ahead of it. */
  lookAhead: 208,
  /** Spacing of the candidate lines across the field. */
  lineStep: 6,
  /** Sim seconds between re-planning the line. */
  replan: 0.1,
  /** Cost per unit off the guaranteed lane (it's rock-free and crosses rivers where it can), and per unit of swerve. */
  lanePull: 0.012,
  swerve: 0.03,
  /**
   * Holding a line: a new line must beat the one it holds by `stickiness` plus `stickRel` of what the
   * held line costs, and by `reverse` times that if it lies on the far side from where it last steered
   * (a swing back), unless something it would brake for, or deep water a tracked hull would ford, is on
   * the held line's near stretch.
   */
  stickiness: 3,
  stickRel: 0.2,
  reverse: 3,
  /** Close enough to the line not to steer. */
  deadband: 3,
  /** Under this sideways speed (units/s), once it has let go of the steering, it's on its line: where it is becomes the line. */
  settle: 1.5,
  /**
   * An armored train's line (SPEC §7.3): what a line on the rails costs, fading to nothing `trainRoom`
   * units off them. Wrecks pile up there, abandoned cars blow up there, and the train runs down what's ahead of it.
   */
  onRails: 30,
  trainRoom: 64,
  /** Chasing a train, the pull toward the lane is this strong: its middle is the line's service road, clear the whole way. */
  roadPull: 0.1,
  /**
   * What the hull pays for an obstacle, in about a Class II's tread damage (a Class II's 100 tread
   * integrity and 80 front plate): a class's tread damage over the hull's own drive integrity, plus
   * `plate` of its armor damage over the hull's front plate, less its ram gear.
   */
  refDrive: 100,
  refPlate: 80,
  plate: 0.3,
  /** An obstacle that costs the hull this much a tile or less is one it flattens cheaply (a car to a Class II, a house to the Dreadnought). */
  cheap: 1,
  /**
   * What it can't crush: an obstacle its hull pays a dearer class for (`classAs`), at the medium
   * class or worse (a car or a house to the Skimmer). Never driven into while there's a way round.
   */
  cantCrush: 40,
  /** Rock that turns it aside (it scrapes along, losing armor and drive). */
  immovable: 25,
  sweptMine: 40,
  explosive: 20,
  /** Over a tile that can't bear the hull (thin ice, a light bridge under a heavy load). */
  weakGround: 12,
  /**
   * A tile of deep water under a tracked hull's ground box, on top of what it wears off the treads: it
   * crawls through at its minimum speed, under every gun in reach. Priced so that clipping one row of
   * a river beside a ford is worth moving over for under every style, and (at the standard's and the
   * cautious's `brakeAt`) counts as something on its line it would rather brake for than hold through.
   * The user's playtest, Dec 12, 2026: "the bot doesn't avoid deep water that damage the treads"; at
   * the 0.5 it was, the bot held a line through the edge of a river a row off its ford.
   */
  ford: 2.5,
  /** A tile a hull on skirts crosses as if it were open ground where a tracked one would ford, wade, crack, or set off a mine: a road to it. */
  road: 0.2,
  artilleryZone: 30,
  /** A heavy laser tower's lane (SPEC §7.11) the hull would be in while its beam rakes it: priced as a marked artillery zone, at the middle of the lane (less toward its edge). */
  laserLane: 30,
  /** A plasma pool burning on the line (SPEC §6: it burns the treads too). */
  pool: 20,
  /**
   * A flamethrower in reach of the hull's line (a train engine's, SPEC §7.3): what a line inside
   * its reach costs, fading to nothing `flameRoom` units outside it. The user's call (Nov 2026):
   * "have the bot stay out of range of the fire"; an attack train rides abreast of the hull, and
   * the bot was holding the lane under its engine's flames the whole time.
   */
  flame: 30,
  flameRoom: 16,
  /** Fuel tanks and derricks within this of the hull's line, and what each costs. */
  blastRoom: 32,
  nearBlast: 8,
  /** With nothing to shoot, the main gun knocks down a structure on the line this costly, at least this far out. */
  clearAt: 2.5,
  clearFrom: 24,
  /** The near stretch, for braking: the next this many seconds of travel (72 units to a Class II at cruise). */
  nearTime: 2,
} as const;

const TS = TERRAIN_GEN.tileSize;

/** What the planner knows of the hull it drives, all of it from the hull's data and state (never its id). */
export interface DriveFacts {
  kind: ChassisDef['drive']['kind'];
  /** What meeting each obstacle class costs it a tile (`DRIVE.refDrive`): drive and plate it loses, less ram gear. */
  classCost: Record<ObstacleClass, number>;
  /** Obstacle classes it can't crush (`DRIVE.cantCrush`). */
  walls: ReadonlySet<ObstacleClass>;
  /** Drive integrity per unit of tread damage, against a Class II's: ford wear is scaled by it. */
  wear: number;
  breaksRock: boolean;
  mass: number;
  /** Half its width (crushing, mines), and half its ground box's (rock, water, bearing). */
  half: number;
  groundHalf: number;
  /** Forward units it covers per second, and its sideways figures now (ice takes its grip), with the seconds its course lags its nose (`ChassisDef.drift`; 0 on a hull that doesn't drift). */
  speed: number;
  lateral: { accel: number; jerk: number; max: number; lag: number };
  /** Most it moves across a unit forward (its heading's limit). */
  maxRatio: number;
  /** How far ahead of its nose it reads (the frame), and its turn-in at the speed it's going. */
  reach: number;
  turn: number;
  /**
   * It has something it can't crush (`walls`) and its turn-in at top speed is longer than it can see:
   * surging, it couldn't get out of the way of what comes into view. (A hull that flattens what it
   * meets can surge blind.)
   */
  blind: boolean;
  /** Where it would come to rest across the field if it let go of the steering now (`letGo`). */
  rest: { drift: number; time: number };
  style: BotDriving;
}

/** Reads the hull's data into what its planner uses, under play style `style`. */
export function driveFacts(w: World, style: BotStyleId): DriveFacts {
  const b = w.behemoth;
  const c = b.chassis;
  const drive = treadSets(b).reduce((t, s) => t + s.integrity.max, 0);
  const plate = (b.armor.frontLeft.max + b.armor.frontRight.max) / 2;
  const wear = DRIVE.refDrive / Math.max(1, drive);
  const ram = 1 - ramRating(b);
  const classCost = {} as Record<ObstacleClass, number>;
  const walls = new Set<ObstacleClass>();
  for (const met of Object.keys(OBSTACLE_CLASSES) as ObstacleClass[]) {
    const paid = c.classAs?.[met] ?? met;
    const def = OBSTACLE_CLASSES[paid];
    classCost[met] = (def.treadDamage * wear + DRIVE.plate * def.armorDamage * (DRIVE.refPlate / Math.max(1, plate))) * ram;
    if (def.treadDamage > OBSTACLE_CLASSES[met].treadDamage && def.treadDamage >= OBSTACLE_CLASSES.medium.treadDamage) walls.add(met);
  }
  const grip = Math.max(MOVEMENT.minGrip, b.wading.grip);
  const speed = Math.max(b.vx, speedLimits(b).min);
  const lateralAt = (v: number) => ({ accel: c.lateral.accel * grip, jerk: c.lateral.jerk * grip, max: Math.max(1, Math.min(lateralLimit(b), v * c.lateral.maxRatio)), lag: c.drift ?? 0 });
  const lateral = lateralAt(speed);
  const half = hullWidth(b) / 2;
  const facts = { kind: c.drive.kind, classCost, walls, wear, breaksRock: breaksRock(b), mass: loadMass(b), half, groundHalf: half * c.ground.width, speed, lateral, maxRatio: c.lateral.maxRatio, reach: Math.max(DRIVE.minSight, frameRight(w.frame) - b.x - c.length / 2), turn: 0, blind: false, rest: letGo(b), style: BOT_STYLES[style].drive };
  facts.turn = turnIn(facts, 2 * half);
  const top = speedLimits(b).top;
  facts.blind = walls.size > 0 && turnIn({ speed: top, lateral: lateralAt(top) }, 2 * half) > facts.reach;
  return facts;
}

/**
 * Forward units the hull covers while it moves `across` units sideways from rest to rest: sideways
 * acceleration builds and eases at its jerk, up to its sideways speed limit (SPEC §4.2); a drifting
 * hull's course comes its lag behind its nose's.
 */
function turnIn(f: Pick<DriveFacts, 'lateral' | 'speed'>, across: number): number {
  const { accel: a, jerk: j, max: v, lag } = f.lateral;
  const d = Math.abs(across);
  // The time to reach sideways speed u from rest (and to ease back off it), and the distance a rest-to-rest move at peak u takes.
  const rise = (u: number) => (u <= (a * a) / j ? 2 * Math.sqrt(u / j) : u / a + a / j);
  let time: number;
  if (d >= v * rise(v)) time = 2 * rise(v) + (d - v * rise(v)) / v;
  else {
    // Peak u with u · rise(u) = d: under a²/j, 2u^1.5/√j = d; past it, u²/a + u·a/j = d.
    let u = Math.cbrt((d * d * j) / 4);
    if (u > (a * a) / j) u = ((-a / j + Math.sqrt((a / j) ** 2 + (4 * d) / a)) * a) / 2;
    time = 2 * rise(u);
  }
  return (time + lag) * f.speed;
}

/** The line it drives: kept per world, not per style, so a battle handed to another style keeps it. */
export interface Plan {
  y: number;
  /** Whether it's moving over to `y` (else it holds where it is). */
  moving: boolean;
  /** The last way it steered (-1, 1), 0 before it has. */
  steered: -1 | 0 | 1;
  /** Sim time of the last re-plan. */
  at: number;
  /** The costliest tile it would meet on its line in the near stretch, for braking. */
  hard: number;
  /** The costliest anywhere on it. */
  worst: number;
  /** An overpass's deck stands on it in the near stretch: it holds its speed into it, no surging (what it meets costs it more the faster it goes). */
  deck: boolean;
  /** The plan's whole cost, for surging. */
  total: number;
  /** It can't see as far ahead as it would need to get out of the way at top speed (`DriveFacts.blind`). */
  blind: boolean;
  /** The nearest structure on the line worth shooting out of the way (a tile's center); null for none. */
  clear: { x: number; y: number } | null;
}

const plans = new WeakMap<World, Plan>();

/**
 * What the fighting asks of the line (`input/demoBot.ts`): what each line costs it (the guns it would
 * pass in reach of, what it would run down, a target it steers onto or keeps its drones on), and
 * whether it follows a target's line as that moves (a hull aiming by steering).
 */
export interface LineFight {
  cost: (y: number, f: DriveFacts) => number;
  follows: boolean;
}

/**
 * The line to drive along, re-planned every `DRIVE.replan` s. Holding a line, where the hull is is its
 * line; it moves to another only when that one beats it by the margin (`DRIVE.stickiness`), and by
 * more for a swing back the other way. `fight`: what the fighting adds to each line's cost.
 */
export function planLine(w: World, style: BotStyleId, fight: LineFight): Plan {
  const prev = plans.get(w);
  if (prev && w.time - prev.at < DRIVE.replan) return prev;
  const b = w.behemoth;
  const f = driveFacts(w, style);
  const margin = f.half + 4;
  const lane = w.terrain.laneY(b.x + DRIVE.lookAhead);
  const flamers = flamersInSight(w);
  // Every candidate line crosses much the same tiles: each is priced once a re-plan.
  const priced = new Map<number, number>();
  const cost = (col: number, row: number, ground: boolean) => {
    const key = ((col * 1024 + row + 256) << 1) | (ground ? 1 : 0);
    let k = priced.get(key);
    if (k === undefined) priced.set(key, (k = groundCost(w, f, col, row, ground)));
    return k;
  };
  const score = (y: number) => {
    const line = lineCost(w, f, y, cost);
    const rails = w.train ? DRIVE.onRails * Math.max(0, 1 - Math.abs(y - w.terrain.lineY(b.x + DRIVE.lookAhead / 2)) / DRIVE.trainRoom) : 0;
    const pull = (w.train ? DRIVE.roadPull : DRIVE.lanePull) * Math.abs(y - lane);
    return { ...line, s: f.style.ground * line.total + rails + fight.cost(y, f) + flameCost(b, flamers, y) + pull + DRIVE.swerve * Math.abs(y - b.y) + line.ramps };
  };

  // Holding (or come to rest beside the line it moved to): the line is where the hull is.
  const settled = !!prev && Math.abs(b.vy) < DRIVE.settle && (!prev.moving || steerFor(b, prev.y) === 0);
  const held = !prev || settled ? clamp(b.y, margin, w.terrain.height - margin) : prev.y;
  const keep = score(held);
  let best = { y: held, ...keep };
  for (let y = margin; y <= w.terrain.height - margin; y += DRIVE.lineStep) {
    const r = score(y);
    if (r.s < best.s) best = { y, ...r };
  }
  if (best.y !== held) {
    const way = Math.sign(best.y - b.y);
    const back = !!prev && prev.steered !== 0 && way === -prev.steered && Math.abs(best.y - b.y) > DRIVE.deadband;
    const blocked = keep.soon >= f.style.brakeAt || keep.fords;
    // Aiming the hull at a target, it follows the target's line as it moves (the Lance's guns bear only ahead).
    const needed = fight.follows ? DRIVE.stickiness : (DRIVE.stickiness * f.style.hold + DRIVE.stickRel * Math.max(0, keep.s)) * (back && !blocked ? DRIVE.reverse : 1);
    if (keep.s - best.s <= needed) best = { y: held, ...keep };
  }
  const moving = Math.abs(best.y - b.y) > DRIVE.deadband && (best.y !== held || (!!prev && prev.moving && !settled));
  const plan: Plan = { y: best.y, moving, steered: prev?.steered ?? 0, at: w.time, hard: best.hard, worst: best.worst, deck: best.deck, total: best.total, blind: f.blind, clear: best.clear };
  plans.set(w, plan);
  return plan;
}

/** The steering for the plan, remembered as the last way it steered. */
export function steerPlan(w: World, plan: Plan): -1 | 0 | 1 {
  const steer = plan.moving ? steerFor(w.behemoth, plan.y) : 0;
  if (steer !== 0) plan.steered = steer;
  return steer;
}

/**
 * Steer for line `y` without overshooting it: steering eases in and out (SPEC §4.2), so it lets go
 * once the hull, easing its sideways speed to nothing from here, would come to rest on the line.
 */
function steerFor(b: BehemothState, y: number): -1 | 0 | 1 {
  const err = y - b.y;
  const closing = Math.sign(b.vy) === Math.sign(err);
  if (Math.abs(err) <= DRIVE.deadband || (closing && Math.abs(err) <= Math.abs(letGo(b).drift))) return 0;
  return err > 0 ? 1 : -1;
}

/**
 * Where the hull comes to rest across the field if it lets go of the steering now: how far it drifts
 * on (signed) and in how long, as the sim eases its sideways speed and push to nothing (on ice, with
 * less grip, it drifts further; a drifting hull's course follows its nose as the sim has it).
 */
function letGo(b: BehemothState): { drift: number; time: number } {
  const grip = Math.max(MOVEMENT.minGrip, b.wading.grip);
  const lag = b.chassis.drift ?? 0;
  if (lag > 0) {
    // At rest once its nose is straight and its course down to the settled speed; the course's tail (its speed
    // times the lag) is added to how far it goes, not to how long.
    let [nose, a, vy, drift, time] = [b.nose ?? b.vy, b.ay, b.vy, 0, 0];
    while ((nose !== 0 || Math.abs(vy) >= DRIVE.settle) && time < 10) {
      ({ v: nose, a } = easeToward(nose, a, 0, b.chassis.lateral.accel * grip, b.chassis.lateral.jerk * grip, SIM_DT));
      vy = courseAfter(vy, nose, lag, SIM_DT);
      drift += vy * SIM_DT;
      time += SIM_DT;
    }
    return { drift: drift + vy * lag, time };
  }
  let [v, a, drift, time] = [b.vy, b.ay, 0, 0];
  while (v !== 0 && time < 10) {
    ({ v, a } = easeToward(v, a, 0, b.chassis.lateral.accel * grip, b.chassis.lateral.jerk * grip, SIM_DT));
    drift += v * SIM_DT;
    time += SIM_DT;
  }
  return { drift, time };
}

/** Flamethrowers the player can see (in the frame, not hidden), and how far each reaches. */
function flamersInSight(w: World): { x: number; y: number; reach: number }[] {
  return w.enemies.flatMap((e) => {
    if (!e.alive || e.hidden || e.x < w.frame.left || e.x > frameRight(w.frame)) return [];
    const reach = Math.max(0, ...[e.weapon, ...e.guns.map((g) => g.weapon)].map((wp) => (wp && wp.projectile.kind === 'flame' ? wp.projectile.range : 0)));
    return reach > 0 ? [{ x: e.x, y: e.y, reach }] : [];
  });
}

/**
 * What line `y` costs for the flamethrowers in sight: full while any part of the hull, where it is
 * along the field now, would be within one's reach on that line, fading to nothing
 * `DRIVE.flameRoom` beyond it. (A train's engine keeps pace with the hull, so where the hull is now
 * is where it will be.)
 */
function flameCost(b: BehemothState, flamers: readonly { x: number; y: number; reach: number }[], y: number): number {
  let c = 0;
  for (const f of flamers) {
    const along = Math.max(0, Math.abs(f.x - b.x) - b.chassis.length / 2);
    const across = Math.max(0, Math.abs(f.y - y) - b.chassis.width / 2);
    c += DRIVE.flame * Math.max(0, Math.min(1, 1 - (Math.hypot(along, across) - f.reach) / DRIVE.flameRoom));
  }
  return c;
}

/**
 * What driving to line `y` costs over the look-ahead: the hull eases over from where it is (at its
 * own turn-in), and every tile it would cover is counted, the near ones in full and the far ones
 * less (there's time to re-plan): what it crushes across its whole width, rock, water, and weak
 * ground under its ground box. `hard` is the costliest tile in the near stretch, `soon` within its turn-in
 * past that (what it must start moving off now to miss), `worst` anywhere on it; `fords`: deep water
 * lies under a tracked hull's ground box within that same stretch.
 *
 * An overpass is taken as a player who rams it takes it, holding the line down the road under it
 * (`overpassPart`). Its deck, which the prow brings down whole at its first touch, costs nothing here,
 * and a standing ramp the hull would pay for under its width costs `DRIVE.cantCrush` a tile in `ramps`
 * alone, so the line keeps to the deck between its ramps and never turns onto one (its width, without
 * the margin for its corners turning out, so a hull nearly as wide as the deck still finds its middle).
 * Neither counts toward `total`, `hard`, `soon`, or `worst`, or is a thing to shoot out of the way, so
 * the hull never brakes for either; `deck` says a deck is in the near stretch, where it holds its speed
 * into it as into anything it pays for (no surging), and pays the hit when it meets it, once.
 */
function lineCost(w: World, f: DriveFacts, y: number, cost: (col: number, row: number, ground: boolean) => number): { hard: number; soon: number; worst: number; total: number; ramps: number; deck: boolean; fords: boolean; clear: { x: number; y: number } | null } {
  const b = w.behemoth;
  const length = b.chassis.length;
  const nose = b.x + length / 2;
  // It drifts on as it's going (`rest`, `y0` units across `s0` on), then eases over to the line at its turn-in.
  const [y0, s0] = [b.y + f.rest.drift, Math.max(TS, f.rest.time * f.speed)];
  const ramp = s0 + Math.max(TS, turnIn(f, y - y0));
  // Where its middle is `s` units on, and how fast it's moving across there (units across a unit on).
  const at = (s: number) => (s < s0 ? b.y + (y0 - b.y) * (Math.max(0, s) / s0) : y0 + (y - y0) * Math.min(1, (s - s0) / (ramp - s0)));
  const slopeAt = (s: number) => (s < s0 ? (y0 - b.y) / s0 : s < ramp ? (y - y0) / (ramp - s0) : 0);
  // An S-curve's steepest is about twice its mean, held to the hull's steering ratio.
  const across = Math.hypot(1, Math.min(f.maxRatio, 2 * Math.max(Math.abs(slopeAt(0)), Math.abs(slopeAt(ramp - 1))))) * f.half;
  // Its ground box (unturned in the sim) reaches this far either way along.
  const reachG = (length * b.chassis.ground.length) / 2;
  let hard = 0;
  let soon = 0;
  let worst = 0;
  const near = DRIVE.nearTime * f.speed;
  let total = 0;
  let fords = false;
  let clear: { x: number; y: number } | null = null;
  let ramps = 0;
  let deck = false;
  const blast = Math.ceil(DRIVE.blastRoom / TS);
  for (let col = Math.floor(nose / TS); (col + 0.5) * TS - nose <= f.reach; col++) {
    const dx = Math.max(0, (col + 0.5) * TS - nose);
    // The column is under the hull while its middle passes from half a length short of it to half a length
    // past: the turned hull's corners reach across with its heading as it eases over, and its whole width
    // turned is wider across the field.
    const u = (col + 0.5) * TS - b.x;
    const turned = (s: number) => at(s) + (u - Math.max(0, s)) * slopeAt(s);
    const [e0, e1, e2] = [turned(u - length / 2), turned(u), turned(u + length / 2)];
    const [r0, r1] = [Math.floor((Math.min(e0, e1, e2) - across) / TS), Math.floor((Math.max(e0, e1, e2) + across - 0.001) / TS)];
    const [g0, g1] = [Math.floor((Math.min(at(u - reachG), at(u + reachG)) - f.groundHalf) / TS), Math.floor((Math.max(at(u - reachG), at(u + reachG)) + f.groundHalf - 0.001) / TS)];
    // Its own width there, without the margin for its corners turning out (an overpass's ramps are priced over this).
    const [h0, h1] = [Math.floor((Math.min(e0, e1, e2) - f.half) / TS), Math.floor((Math.max(e0, e1, e2) + f.half - 0.001) / TS)];
    let c = 0;
    for (let row = Math.min(r0, g0); row <= Math.max(r1, g1); row++) {
      const ground = row >= g0 && row <= g1;
      const part = overpassPart(w, col, row);
      if (part === 'deck') {
        deck ||= dx <= near;
        continue;
      }
      const k = cost(col, row, ground);
      if (part === 'ramp') {
        if (row >= h0 && row <= h1 && k > 0) ramps += DRIVE.cantCrush;
        continue;
      }
      c += k;
      worst = Math.max(worst, k);
      if (dx <= near + f.turn) {
        soon = Math.max(soon, k);
        fords ||= ground && k >= DRIVE.ford && deep(w, f, col, row);
      }
      if (dx <= near) hard = Math.max(hard, k);
      if (!clear && k >= DRIVE.clearAt && dx >= DRIVE.clearFrom && shootable(w, col, row)) clear = { x: (col + 0.5) * TS, y: (row + 0.5) * TS };
    }
    // Fuel tanks and derricks go up when hit: give them room.
    for (let row = r0 - blast; row <= r1 + blast; row++) if (explosive(w, col, row)) c += DRIVE.nearBlast;
    total += c * (dx <= near + f.turn ? 1 : 1 - ((1 - DRIVE.far) * (dx - near - f.turn)) / Math.max(1, f.reach - near - f.turn));
  }
  // Marked artillery zones the hull would drive into before the rounds land.
  for (const z of w.barrages) {
    if (z.until < w.time) continue;
    const ahead = z.x - nose;
    if (ahead < -z.radius || ahead > f.reach) continue;
    if (Math.abs(at(z.x - b.x) - z.y) < z.radius + f.half) total += DRIVE.artilleryZone;
  }
  // Heavy laser towers' lanes: where the beam will rake while the hull would be in reach of it (a
  // few moments of the rake's second, the hull where this line would have it then), costing more the
  // deeper in it the hull would be, so a line that gets further out is the better one even if no line
  // gets clear.
  for (const l of w.lanes) {
    if (l.done) continue;
    const from = l.phase === 'aim' ? l.t : 0;
    const to = l.phase === 'aim' ? l.t + l.beam : l.t;
    const rake = { x0: l.sx, y0: l.sy, x1: l.x1, y1: l.y1 };
    let deepest = 0;
    for (let k = 0; k <= 4; k++) {
      const s = f.speed * (from + ((to - from) * k) / 4);
      deepest = Math.max(deepest, 1 - laneDistance(rake, b.x + s, at(s)) / (l.half + f.half));
    }
    total += DRIVE.laserLane * deepest;
  }
  // Plasma pools still burning where the hull would drive over them.
  for (const p of w.pools) {
    const ahead = p.x - nose;
    if (ahead < -p.pool.radius - b.chassis.length || ahead > f.reach) continue;
    if (Math.abs(at(p.x - b.x) - p.y) < p.pool.radius + f.groundHalf) total += DRIVE.pool;
  }
  return { hard, soon, worst, total, ramps, deck, fords, clear };
}

/**
 * A standing overpass's tile (sim/terrain/overpasses.ts): its deck, a span the prow brings down whole
 * at its first touch (a span that is an obstacle to the hull, as `Terrain.crush` has it; a bridge the
 * hull drives over is none), or one of its ramps. Null for anything else, and once it is down.
 */
function overpassPart(w: World, col: number, row: number): 'deck' | 'ramp' | null {
  const t = w.terrain.tile(col, row);
  if (!t || (t.state !== 'intact' && t.state !== 'damaged')) return null;
  const m = MATERIALS[t.mat];
  if (m.bearing?.give === 'span' && m.obstacle[t.state] !== 'none') return 'deck';
  return t.mat === 'overpassRamp' ? 'ramp' : null;
}

/** Deep water to a tracked hull: it wears the treads and holds the hull to its minimum speed. */
function deep(w: World, f: DriveFacts, col: number, row: number): boolean {
  const t = w.terrain.tile(col, row);
  return f.kind === 'treads' && !!t && MATERIALS[t.mat].wading?.cap === 'min';
}

/** A standing tile that stops rounds (so the main gun can knock it down) and isn't explosive. */
function shootable(w: World, col: number, row: number): boolean {
  const t = w.terrain.tile(col, row);
  if (!t || (t.state !== 'intact' && t.state !== 'damaged')) return false;
  const m = MATERIALS[t.mat];
  return stopsShots(t) && m.maxHp > 0 && !m.explodes;
}

function explosive(w: World, col: number, row: number): boolean {
  const t = w.terrain.tile(col, row);
  return !!t && !!MATERIALS[t.mat].explodes && !MATERIALS[t.mat].hidden && (t.state === 'intact' || t.state === 'damaged');
}

/**
 * What one tile costs the hull to drive over (SPEC §5.5), by what this hull pays: the obstacle
 * class its chassis treats the tile as (`classAs`), or `DRIVE.cantCrush` if it can't crush it; on
 * skirts, nothing for water, soft ground, swept mines, or thin ice (a road: a little under nothing);
 * on legs, nothing for what they step over (`stepsOver`, the sim's own rule: a standing tall building
 * isn't stepped over) or wade. `ground`: the tile is under the ground box, so rock, water, and what
 * bears the hull count too. What the player can't see is free.
 */
export function groundCost(w: World, f: DriveFacts, col: number, row: number, ground: boolean): number {
  const t = w.terrain.tile(col, row);
  if (!t) return row < 0 || row >= w.terrain.rows ? DRIVE.immovable : 0;
  const m = MATERIALS[t.mat];
  if (m.hidden && !t.seen) return 0;
  const standing = t.state === 'intact' || t.state === 'damaged';
  const ob = m.obstacle[t.state];
  const stepped = f.kind === 'legs' && stepsOver(t);
  let c = 0;
  if (!stepped) {
    // Rock is a wall under the ground box, unless the plow breaks it: then it's an obstacle with a price like any other.
    if (ob === 'immovable' && !f.breaksRock) c += ground ? DRIVE.immovable : 0;
    else {
      const met = ob === 'immovable' ? 'rock' : ob;
      const k = f.walls.has(met) ? DRIVE.cantCrush : f.classCost[met];
      c += k <= DRIVE.cheap ? k * f.style.crush : k;
    }
  }
  const skims = f.kind === 'skirts';
  // A mine goes off under a foot or a tread, never under skirts.
  if (m.hidden && t.state === 'intact') c += skims ? (ground ? -DRIVE.road : 0) : DRIVE.sweptMine;
  else if (m.explodes && !stepped && standing) c += DRIVE.explosive;
  if (!ground) return c;
  // Skirts skim what holds treads back; legs wade it at cruise with no wear.
  if (m.wading && f.kind === 'treads') c += ((m.wading.wear * TS) / 100) * f.wear + (m.wading.cap === 'min' ? DRIVE.ford : 0);
  // Thin ice never cracks under skirts, and ice doesn't slide them; a bridge bears every hull.
  const cracks = m.bearing?.give === 'crack';
  if (skims && (m.wading || cracks || (m.grip ?? 1) < 1)) c -= DRIVE.road;
  else if (m.bearing && !(cracks && skims) && m.bearing.limit < f.mass && standing) c += DRIVE.weakGround;
  return c;
}
