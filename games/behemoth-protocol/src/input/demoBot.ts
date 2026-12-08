import { OBSTACLE_CLASSES } from '../content/obstacles';
import { MATERIALS } from '../content/terrain';
import { stopsShots } from '../sim/terrain';
import { MOVEMENT, TERRAIN_GEN } from '../content/tuning';
import { breaksRock, firingBinding, hitched, hullWidth, IDLE_COMMAND, loadMass, mountPosition, type BehemothState, type PlayerCommand } from '../sim/behemoth';
import type { Enemy } from '../sim/entities';
import { frameRight } from '../sim/frame';
import type { World } from '../sim/world';

/**
 * The autopilot: turns the battle into commands the way a player's input would, so the sim plays
 * itself. It drives the title's attract mode and headless playtests. It reads only what a player
 * could see: terrain in view, mines the sensors have swept, marked artillery zones, units not
 * hidden. Pure, no Phaser (its one bit of memory, the line it has picked, is kept per world).
 *
 * - Driving: it scores lines across the field by what the hull would hit over the next stretch
 *   (tread and armor cost of each obstacle, ford wear, swept mines, fuel tanks, thin ice, artillery
 *   zones, plasma pools, a flamethrower's reach), plus a pull toward the guaranteed lane and against swerving,
 *   and steers for the cheapest. It brakes into what it can't avoid and surges over open ground with nothing in sight.
 * - Fighting: a battle mode's targets first, then whatever is most dangerous and nearest, with a
 *   clear line of fire preferred. Leads moving targets. Missiles for the big ones.
 */

export const BOT = {
  /** How far ahead of the hull's nose it reads the ground, and how far up the lane it looks. */
  lookAhead: 208,
  /** Spacing of the candidate lines across the field. */
  lineStep: 6,
  /** Sim seconds between re-planning the line. */
  replan: 0.1,
  /** Cost per unit off the guaranteed lane (it's rock-free and crosses rivers where it can), and per unit of swerve. */
  lanePull: 0.012,
  swerve: 0.03,
  /**
   * An armored train's line (SPEC §7.3): what a line on the rails costs, fading to nothing `trainRoom`
   * units off them. Wrecks pile up there, abandoned cars blow up there, and the train runs down what's ahead of it.
   */
  onRails: 30,
  trainRoom: 64,
  /** Chasing a train, the pull toward the lane is this strong: its middle is the line's service road, clear the whole way. */
  roadPull: 0.1,
  /** A new line must beat the current one by this much, so the hull doesn't flap between two. */
  stickiness: 3,
  /** Close enough to the line not to steer. */
  deadband: 3,
  /** Ground costs. */
  immovable: 25,
  sweptMine: 40,
  explosive: 20,
  /** Over a tile that can't bear the hull (thin ice, a light bridge under a heavy load). */
  weakGround: 12,
  artilleryZone: 30,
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
  /** Brakes when the line's cost in the near stretch is at least this (a medium obstacle). */
  brakeAt: 2.5,
  nearStretch: 72,
  /** Surges when the line ahead costs less than this and nothing is in sight. */
  surgeBelow: 0.3,
  /** Secondary weapons (autocannon) only open up this close. */
  secondaryRange: 200,
  /** Assumed round speed for leading a moving target (world units/s). */
  leadSpeed: 400,
  /**
   * With guns that need a lead and weapons that don't (lasers) on the triggers together, the one
   * cursor leads only once a gun is this close (s) to ready; until then it stays on the target.
   */
  leadWindow: 0.35,
  /** Missiles only for units this threatening, or a battle mode's targets. */
  missileThreat: 3,
  /**
   * A BFR on the trigger: Space is held back while it would come down within its blast's reach of
   * the stretch of lane the hull and the trailer could be anywhere on when it lands (from the
   * trailer's tail now to the nose at top speed), widened by how far the hull might wander aside.
   */
  bfrDrift: 30,
} as const;

const TS = TERRAIN_GEN.tileSize;

interface Plan {
  y: number;
  /** Sim time of the last re-plan. */
  at: number;
  /** The plan's cost over the near stretch, for braking. */
  near: number;
  /** The plan's whole cost, for surging. */
  total: number;
  /** The nearest structure on the line worth shooting out of the way (a tile's center); null for none. */
  clear: { x: number; y: number } | null;
}

const plans = new WeakMap<World, Plan>();

export function demoCommand(w: World): PlayerCommand {
  const b = w.behemoth;
  const top = frameRight(w.frame);
  const seen = w.enemies.filter((e) => e.alive && !e.hidden && e.x > w.frame.left && e.x < top && e.y > 0 && e.y < w.terrain.height);
  const target = pickTarget(w, seen);

  const plan = planLine(w);
  const steer = steerFor(b, plan.y);

  // A convoy still ahead: run it down. Fortress guns ahead and in sight: slow down and shoot.
  const objectivesAhead = w.enemies.filter((e) => e.alive && e.objective && e.x > b.x);
  let throttle: -1 | 0 | 1 = 0;
  if (plan.near >= BOT.brakeAt) throttle = -1;
  else if (w.objective.mode === 'chase' && objectivesAhead.length > 0) throttle = 1;
  // An armored train outruns a cruise: surge the whole way up it, easing off only once level with the lead engine.
  else if (w.objective.mode === 'intercept' && objectivesAhead.length > 0) throttle = 1;
  else if (w.objective.mode === 'breach' && objectivesAhead.some((e) => e.x < top)) throttle = -1;
  // No surging up to a fortress: it would roll past the guns before it could knock them out.
  else if (seen.length === 0 && plan.total < BOT.surgeBelow && !(w.objective.mode === 'breach' && objectivesAhead.length + (w.objective.fortress ? 1 : 0) > 0)) throttle = 1;

  const fireSecondary = target !== null && dist(b, target) < BOT.secondaryRange;
  // Nothing to shoot: knock down what's in the way.
  const aim = target ? aimAt(b, target, fireSecondary) : (plan.clear ?? { x: b.x + 200, y: b.y });
  return {
    ...IDLE_COMMAND,
    throttle,
    steer,
    aimX: aim.x,
    aimY: aim.y,
    fireMain: target !== null || plan.clear !== null,
    fireSecondary,
    fireMissile: target !== null && (target.objective || target.def.threat >= BOT.missileThreat) && !bfrOnUs(b, aim),
  };
}

/**
 * Whether a BFR ready on Space, lit now at `aim`, could catch the hull or the trailer: where it
 * comes down (the aim, held to its range from the cradle) against the stretch of lane the machine
 * could be on when it lands, whatever it does with the throttle and the steering in between.
 */
function bfrOnUs(b: BehemothState, aim: { x: number; y: number }): boolean {
  const t = hitched(b);
  if (!t) return false;
  for (const h of b.hardpoints) {
    const spec = h.weapon?.projectile;
    if (spec?.kind !== 'shell' || !spec.hitsOwn || h.integrity.hp <= 0 || h.ammo === 0 || h.ignition || firingBinding(b, h) !== 'space') continue;
    const p = mountPosition(b, h);
    const d = Math.hypot(aim.x - p.x, aim.y - p.y);
    const k = Math.min(Math.max(d, spec.minRange), spec.maxRange) / Math.max(1e-6, d);
    const [x, y] = [p.x + (aim.x - p.x) * k, p.y + (aim.y - p.y) * k];
    const time = (spec.ignition ?? 0) + (spec.flight ?? 0);
    const reach = spec.blastRadius;
    const nose = b.x + b.chassis.length / 2 + b.chassis.speed.top * time;
    const tail = t.x - t.def.width / 2;
    if (x > tail - reach && x < nose + reach && Math.abs(y - b.y) < reach + hullWidth(b) / 2 + BOT.bfrDrift) return true;
  }
  return false;
}

/**
 * Steer for line `y` without overshooting it: steering eases in and out (SPEC §4.2), so it lets go
 * once the hull, easing its sideways speed to nothing from here, would come to rest on the line.
 */
function steerFor(b: BehemothState, y: number): -1 | 0 | 1 {
  const err = y - b.y;
  // On ice the treads grip less, so the hull eases off more slowly and drifts further.
  const grip = Math.max(MOVEMENT.minGrip, b.wading.grip);
  const accel = b.chassis.lateral.accel * grip;
  const jerk = b.chassis.lateral.jerk * grip;
  // How far the hull drifts sideways while it eases its sideways speed down to nothing.
  const v = Math.abs(b.vy);
  const drift = (v * v) / (2 * accel) + (v * accel) / (2 * jerk);
  const closing = Math.sign(b.vy) === Math.sign(err);
  if (Math.abs(err) <= BOT.deadband || (closing && Math.abs(err) <= drift)) return 0;
  return err > 0 ? 1 : -1;
}

/** A battle mode's targets first; then the most dangerous for its distance, a clear shot preferred. */
function pickTarget(w: World, seen: Enemy[]): Enemy | null {
  const b = w.behemoth;
  const objectives = seen.filter((e) => e.objective);
  const pool = objectives.length > 0 ? objectives : seen;
  let best: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of pool) {
    const blocked = w.terrain.lineBlocked(b.x, b.y, e.x, e.y) ? 1.6 : 1;
    const score = (dist(b, e) * blocked) / (1 + 0.35 * e.def.threat);
    if (score < bestScore) {
      best = e;
      bestScore = score;
    }
  }
  return best;
}

/**
 * Where to point the cursor to hit a target. A round with a flight time is led; a beam, a slug, an
 * arc, or flame arrives at once, and a lead would point it ahead of a moving target (the laser
 * that played along a tank's leading edge), so it's pointed at the target itself. One cursor
 * serves every trigger, so with both kinds firing (`secondary`: RMB is held too) it leads only
 * while a gun that needs it is about to fire (`BOT.leadWindow`) and stays on the target between
 * shots. The main trigger's guns come first: the secondary's get their lead only when the main
 * trigger has nothing to aim.
 */
function aimAt(b: BehemothState, e: Enemy, secondary: boolean): { x: number; y: number } {
  const main = aimNeeds(b, 'lmb');
  const sec = secondary ? aimNeeds(b, 'rmb') : NO_NEEDS;
  if (!main.instant && !sec.instant) return lead(b, e);
  const due = main.led ? main.due : !main.instant && sec.due;
  return due ? lead(b, e) : { x: e.x, y: e.y };
}

const NO_NEEDS = { instant: false, led: false, due: false };

/**
 * What a trigger's working weapons ask of the cursor: `instant` (something on it arrives at once),
 * `led` (something needs a lead), and `due` (one of those is about ready to fire).
 */
function aimNeeds(b: BehemothState, trigger: 'lmb' | 'rmb'): { instant: boolean; led: boolean; due: boolean } {
  const needs = { ...NO_NEEDS };
  for (const h of b.hardpoints) {
    if (!h.weapon || h.integrity.hp <= 0 || h.ammo === 0 || firingBinding(b, h) !== trigger) continue;
    const spec = h.weapon.projectile;
    // Point defense and the EMP aren't aimed with the cursor; a missile homes.
    if (spec.kind === 'intercept' || spec.kind === 'pulse' || spec.kind === 'missile') continue;
    if ('speed' in spec) {
      needs.led = true;
      needs.due ||= h.cooldown <= BOT.leadWindow;
    } else needs.instant = true;
  }
  return needs;
}

/** Where a round fired now would meet the target, if it holds its course. */
function lead(b: { x: number; y: number }, e: Enemy): { x: number; y: number } {
  const t = dist(b, e) / BOT.leadSpeed;
  return { x: e.x + e.vx * t, y: e.y + e.vy * t };
}

/** The line across the field to drive along: re-planned every `BOT.replan` s. */
function planLine(w: World): Plan {
  const prev = plans.get(w);
  if (prev && w.time - prev.at < BOT.replan) return prev;
  const b = w.behemoth;
  const half = (b.chassis.width * b.chassis.ground.width) / 2;
  const margin = b.chassis.width / 2 + 4;
  const lane = w.terrain.laneY(b.x + BOT.lookAhead);
  const mass = loadMass(b);
  const cost = (col: number, row: number) => tileCost(w, col, row, mass);
  // Flamethrowers the player can see (in the frame, not hidden), and how far each reaches.
  const flamers = w.enemies.flatMap((e) => {
    if (!e.alive || e.hidden || e.x < w.frame.left || e.x > frameRight(w.frame)) return [];
    const reach = Math.max(0, ...[e.weapon, ...e.guns.map((g) => g.weapon)].map((wp) => (wp && wp.projectile.kind === 'flame' ? wp.projectile.range : 0)));
    return reach > 0 ? [{ x: e.x, y: e.y, reach }] : [];
  });

  let best: Plan | null = null;
  const score = (y: number) => {
    const { near, total, clear } = lineCost(w, y, half, cost);
    const rails = w.train ? BOT.onRails * Math.max(0, 1 - Math.abs(y - w.terrain.lineY(b.x + BOT.lookAhead / 2)) / BOT.trainRoom) : 0;
    return { near, total, clear, s: total + rails + flameCost(b, flamers, y) + (w.train ? BOT.roadPull : BOT.lanePull) * Math.abs(y - lane) + BOT.swerve * Math.abs(y - b.y) };
  };
  let bestS = Infinity;
  for (let y = margin; y <= w.terrain.height - margin; y += BOT.lineStep) {
    const r = score(y);
    if (r.s < bestS) {
      bestS = r.s;
      best = { y, at: w.time, near: r.near, total: r.total, clear: r.clear };
    }
  }
  // Keep the current line unless the new one is clearly better.
  if (prev && best) {
    const keep = score(prev.y);
    if (keep.s <= bestS + BOT.stickiness) best = { y: prev.y, at: w.time, near: keep.near, total: keep.total, clear: keep.clear };
  }
  const plan = best ?? { y: lane, at: w.time, near: 0, total: 0, clear: null };
  plans.set(w, plan);
  return plan;
}

/**
 * What line `y` costs for the flamethrowers in sight: full while any part of the hull, where it is
 * along the field now, would be within one's reach on that line, fading to nothing
 * `BOT.flameRoom` beyond it. (A train's engine keeps pace with the hull, so where the hull is now
 * is where it will be.)
 */
function flameCost(b: BehemothState, flamers: readonly { x: number; y: number; reach: number }[], y: number): number {
  let c = 0;
  for (const f of flamers) {
    const along = Math.max(0, Math.abs(f.x - b.x) - b.chassis.length / 2);
    const across = Math.max(0, Math.abs(f.y - y) - b.chassis.width / 2);
    c += BOT.flame * Math.max(0, Math.min(1, 1 - (Math.hypot(along, across) - f.reach) / BOT.flameRoom));
  }
  return c;
}

/**
 * What driving to line `y` costs over the look-ahead: the hull eases over from where it is (about
 * 1.6 units forward per unit across), and every tile under its ground box is counted, the near
 * ones in full and the far ones less (there's time to re-plan).
 */
function lineCost(w: World, y: number, half: number, cost: (col: number, row: number) => number): { near: number; total: number; clear: { x: number; y: number } | null } {
  const b = w.behemoth;
  const nose = b.x + b.chassis.length / 2;
  const ramp = Math.max(40, Math.abs(y - b.y) * 1.6);
  let near = 0;
  let total = 0;
  let clear: { x: number; y: number } | null = null;
  for (let dx = 0; dx <= BOT.lookAhead; dx += TS) {
    const cy = b.y + (y - b.y) * Math.min(1, dx / ramp);
    const col = Math.floor((nose + dx) / TS);
    let c = 0;
    for (let row = Math.floor((cy - half) / TS); row <= Math.floor((cy + half) / TS); row++) {
      const k = cost(col, row);
      c += k;
      if (!clear && k >= BOT.clearAt && dx >= BOT.clearFrom && shootable(w, col, row)) clear = { x: (col + 0.5) * TS, y: (row + 0.5) * TS };
    }
    // Fuel tanks and derricks go up when hit: give them room.
    const reach = Math.ceil(BOT.blastRoom / TS);
    for (let row = Math.floor((cy - half) / TS) - reach; row <= Math.floor((cy + half) / TS) + reach; row++) if (explosive(w, col, row)) c += BOT.nearBlast;
    total += c * (1 - (0.5 * dx) / BOT.lookAhead);
    if (dx <= BOT.nearStretch) near += c;
  }
  // Marked artillery zones the hull would drive into before the rounds land.
  for (const z of w.barrages) {
    if (z.until < w.time) continue;
    const ahead = z.x - nose;
    if (ahead < -z.radius || ahead > BOT.lookAhead) continue;
    const cy = b.y + (y - b.y) * Math.min(1, Math.max(0, ahead) / ramp);
    if (Math.abs(cy - z.y) < z.radius + half) total += BOT.artilleryZone;
  }
  // Plasma pools still burning where the hull would drive over them.
  for (const p of w.pools) {
    const ahead = p.x - nose;
    if (ahead < -p.pool.radius - b.chassis.length || ahead > BOT.lookAhead) continue;
    const cy = b.y + (y - b.y) * Math.min(1, Math.max(0, ahead) / ramp);
    if (Math.abs(cy - p.y) < p.pool.radius + half) total += BOT.pool;
  }
  return { near, total, clear };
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

/** What crossing one tile costs the hull, in rough tread-damage terms; what the player can't see is free. */
function tileCost(w: World, col: number, row: number, mass: number): number {
  const t = w.terrain.tile(col, row);
  if (!t) return row < 0 || row >= w.terrain.rows ? BOT.immovable : 0;
  const m = MATERIALS[t.mat];
  if (m.hidden && !t.seen) return 0;
  const ob = m.obstacle[t.state];
  // Rock is a wall, unless the plow breaks it: then it's an obstacle with a price like any other.
  const cls = ob === 'immovable' && breaksRock(w.behemoth) ? 'rock' : ob;
  let c = cls === 'immovable' ? BOT.immovable : OBSTACLE_CLASSES[cls].treadDamage + 0.3 * OBSTACLE_CLASSES[cls].armorDamage;
  if (m.hidden && t.state === 'intact') c += BOT.sweptMine;
  else if (m.explodes && (t.state === 'intact' || t.state === 'damaged')) c += BOT.explosive;
  if (m.wading) c += (m.wading.wear * TS) / 100 + (m.wading.cap === 'min' ? 0.5 : 0);
  if (m.bearing && m.bearing.limit < mass && (t.state === 'intact' || t.state === 'damaged')) c += BOT.weakGround;
  return c;
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}
