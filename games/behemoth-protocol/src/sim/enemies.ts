import { ENEMIES, type EnemyId, type EnemyTurretDef, type Facing, type GunTarget } from '../content/enemies';
import { enemyAt, enemyGenOf, enemyWeaponAt } from '../content/enemyGens';
import type { Gen } from '../content/upgrades';
import { CONCEALMENT, ENEMY, FIRE, PURSUIT, RAM } from '../content/tuning';
import { WEAPONS, type WeaponDef } from '../content/weapons';
import { behaviorBand } from '../content/behaviors';
import { behave } from './ai';
import { joinSiege } from './ai/besiege';
import { separation } from './ai/nav';
import { hiddenNow } from './concealment';
import { enemyCanSee, hoverScale } from './conditions';
import { allocId, type Enemy, type EnemyGun } from './entities';
import type { KillCause } from './events';
import { burnWreck, shootFlame, smoky } from './fire';
import { frameRight, inFrame } from './frame';
import { footprint, hitched, hullBox, trailerBox } from './behemoth';
import { angleDiff, boxBounds, circleIntersectsBox, circleIntersectsRect, clamp, distanceToBox, rotateToward, wrapAngle, type Box, type Rect } from './math';
import { objectiveTaken } from './objective';
import { legged } from './strider';
import { roundSpec, shotSpec } from './projectiles';
import { spawnProjectile } from './weapons';
import type { World } from './world';
import { paySalvage } from './salvage';
import { trainSalvageShare, trainVehicleDestroyed } from './train';
import { anyKind, firstHook, kindsOf, type KindHooks } from './unitKinds';

/**
 * Shared enemy systems: spawning an instance, movement over terrain, turret, and firing. What a
 * unit's kind has to say in any of them (sappers, jump troops, an APC, …) is asked through the kinds'
 * table (sim/unitKinds.ts): nothing in this file tests a kind's block.
 */

/**
 * One unit bought at (x, y), at generation `gen` (SPEC §8.2a; missing, Gen 1). What that puts on the
 * field is its kind's to say (`fields`: an infantry regiment is all its riflemen, jump troops a pair, the
 * first of them handed back, every one of them at `gen`); any other is the one unit.
 */
export function spawnEnemy(w: World, id: EnemyId, x: number, y: number, gen: Gen = 1): Enemy {
  const def = enemyAt(id, gen);
  const fields = firstHook(kindsOf(def), 'fields');
  return fields ? fields(w, def, x, y, (ax, ay) => makeEnemy(w, id, ax, ay, gen)) : makeEnemy(w, id, x, y, gen);
}

/**
 * A unit made at Gen 1 put at `gen` (SPEC §8.2a): its stepped definition (`enemyAt`), its hit points
 * full at that, and its gun and every turret's stepped (`enemyWeaponAt`). As each unit is made, and for
 * a post's gun truck guard, which `postGuard` (sim/objective.ts) makes.
 */
export function toGen(e: Enemy, gen: Gen): void {
  e.def = enemyAt(e.def.id, gen);
  e.hp = e.def.hp;
  e.weapon = e.def.weapon ? enemyWeaponAt(WEAPONS[e.def.weapon], gen) : null;
  for (const g of e.guns) g.weapon = enemyWeaponAt(WEAPONS[g.def.weapon], gen);
}

function makeEnemy(w: World, id: EnemyId, x: number, y: number, gen: Gen): Enemy {
  const def = ENEMIES[id];
  const b = w.behemoth;
  const e: Enemy = {
    id: allocId(w),
    def,
    weapon: def.weapon ? WEAPONS[def.weapon] : null,
    x,
    y,
    vx: Math.min(b.vx, def.maxSpeed),
    vy: 0,
    // A gun laid for crossfire faces across the field toward the Behemoth's line (SPEC §7.4).
    heading: def.crossfire ? (y < b.y ? Math.PI / 2 : -Math.PI / 2) : x < b.x ? 0 : Math.PI,
    reversing: false,
    turret: Math.atan2(b.y - y, b.x - x),
    hp: def.hp,
    cooldown: w.rng.range(...ENEMY.firstCooldown),
    windup: 0,
    salvoLeft: 0,
    salvoTimer: 0,
    guns: (def.turrets ?? []).map((t) => ({
      def: t,
      weapon: WEAPONS[t.weapon],
      turret: Math.atan2(b.y - y, b.x - x),
      cooldown: w.rng.range(...ENEMY.firstCooldown),
      windup: 0,
      salvoLeft: 0,
      salvoTimer: 0,
    })),
    alive: true,
    hidden: false,
    exposed: 0,
    objective: false,
    ai: {
      orbitAngle: Math.atan2(y - b.y, x - b.x),
      orbitDir: w.rng.sign(),
      orbitRange: w.rng.range(behaviorBand(def.behavior).minRange, behaviorBand(def.behavior).maxRange),
      retargetIn: w.rng.range(2, 5),
      anchor: null,
    },
  };
  if (gen > 1) toGen(e, gen);
  // What a unit of its kind starts with (a masked unit, its cover on).
  for (const k of kindsOf(def)) k.starts?.(w, e);
  // Under a live Monolith's prow: it's rolling out of a bay (SPEC §4.4), faster than the Monolith comes on.
  const m = w.monolith;
  if (m?.alive && x < m.x) {
    e.bay = PURSUIT.bays.grace;
    e.vx = Math.min(def.maxSpeed, m.pace * PURSUIT.bays.launch);
    e.heading = 0;
  }
  if (w.lastStand) joinSiege(e, w);
  e.hidden = hiddenNow(w, e);
  w.enemies.push(e);
  return e;
}

export function destroyEnemy(w: World, e: Enemy, cause: KillCause): void {
  if (!e.alive) return;
  e.alive = false;
  const kinds = kindsOf(e.def);
  // A death its kind says is no kill (a rifleman before the last of his regiment: `fallen`, sim/regiment.ts)
  // is counted nowhere and paid nothing. Asked first, and once: asking takes him off his regiment's count.
  if (kinds.some((k) => k.uncounted?.(w, e, cause))) return;
  // A heavy laser tower's beam is no kill of the player's (SPEC §7.11): it isn't counted, and pays nothing.
  const credited = cause !== 'laser';
  if (credited) w.stats.kills++;
  // Final-blast kills count toward progression like any other (SPEC §5.1).
  if (cause === 'blast') {
    w.stats.blastKills++;
    const best = w.stats.blastBest;
    if (!best || e.def.threat > ENEMIES[best].threat) w.stats.blastBest = e.def.id;
  }
  w.events.push(credited ? { type: 'enemyDestroyed', id: e.id, enemy: e.def.id, x: e.x, y: e.y, cause } : { type: 'enemyBurned', id: e.id, enemy: e.def.id, x: e.x, y: e.y, cause: 'laser' });
  // What its death sets off, before the wreck burns (a bomb goes up however its carrier dies: `goesUp`, sim/bomb.ts).
  for (const k of kinds) k.dies?.(w, e, cause);
  // A unit whose fuel goes up when it dies (the Scorcher), however it died: its blast is queued as explosive terrain's is.
  if (e.def.explodes) w.blasts.push({ x: e.x, y: e.y, ...e.def.explodes });
  // A vehicle brews up where it died and its wreck burns (SPEC §6 "Fire"); one crushed flat or lost to the ground doesn't,
  // nor one its kind says went down where it was (a boat in deep water: `goesDown`, sim/boat.ts).
  if (e.def.mobility !== 'foot' && cause !== 'crushed' && cause !== 'hazard' && !kinds.some((k) => k.sinks?.(w, e))) burnWreck(w, e.x, e.y);
  if (credited) paySalvage(w, e.x, e.y, Math.round(e.def.salvage * (e.train ? trainSalvageShare(w, e, cause) : 1)), 'unit');
  if (e.objective) objectiveTaken(w, e);
  // A train's vehicle wrecks where it is and parts the chain (SPEC §7.3).
  if (e.train) trainVehicleDestroyed(w, e, cause);
  // What it leaves behind, last, each kind in the table's order: an APC's riders are thrown off and its teams
  // inside discharged (`apcDestroyed`, sim/apc.ts); a command jeep's command ends with it (`commandEnds`, sim/command.ts).
  for (const k of kinds) k.leaves?.(w, e, cause);
}

/**
 * Every unit's step. What a unit's kinds have to say (sappers, jump troops, an APC, …) is asked
 * through their table, in its order (`kindsOf`, sim/unitKinds.ts, which says why the order of
 * asking must not move): neither this nor `moveEnemy` tests a kind's block. What a kind gives the
 * units round it, whatever their own kinds, is asked of the whole table (`anyKind`).
 */
export function stepEnemies(w: World, dt: number): void {
  // Nothing left to fight once the Behemoth is gone; survivors hold where they are (a soldier in the air comes down first).
  if (w.behemoth.destroyed) {
    for (const e of w.enemies) if (e.alive) for (const k of kindsOf(e.def)) k.hullGone?.(w, e, dt);
    return;
  }
  // The command jeeps at work this step (SPEC §7.13), gathered once, here: the units in their reach reload faster.
  const paceOf = anyKind('paces')?.(w);
  const carried = anyKind('carries');
  for (const e of w.enemies) {
    if (!e.alive) continue;
    // Knocked out by an EMP (SPEC §6): dead in the water, guns frozen, until it comes back.
    if (e.stunned) {
      e.stunned = Math.max(0, e.stunned - dt);
      if (e.stunned > 0) {
        e.vx = 0;
        e.vy = 0;
        if (!e.ai.sighted && !e.hidden && e.x <= frameRight(w.frame) && e.x >= w.frame.left) sight(w, e);
        continue;
      }
      delete e.stunned;
    }
    // A sapper team on the hull is carried by it (SPEC §7.5); on the ground it walks like anyone.
    // Jump troops leap instead of walking (SPEC §7.7).
    // Riders on an APC's deck are carried by it, and hold their fire (SPEC §7.10, `sim/apc.ts`).
    if (carried?.(w, e)) {
      if (!e.ai.sighted && !e.hidden && e.x <= frameRight(w.frame) && e.x >= w.frame.left) sight(w, e);
      continue;
    }
    const kinds = kindsOf(e.def);
    if (!kinds.some((k) => k.moves?.(w, e, dt))) moveEnemy(w, e, dt, kinds);
    // A bomb truck that reaches the hull goes up against it (`againstHull`, sim/bomb.ts).
    if (kinds.some((k) => k.ends?.(w, e))) continue;
    // A trapdoor team only shoots with its lid up, a masked unit with its cover off, a jump trooper on the ground off the bow,
    // a gunboat once the hull is nearly level with it (`bearsOn`, sim/boat.ts).
    // An APC fires only once it has unloaded. A rifleman holds his fire on a rush (`firing`, sim/regiment.ts).
    // The first of its kinds with a say decides; the ones after it are not asked (asking steps a lid, a mask, an APC's run).
    const ready = firstHook(kinds, 'mayFire')?.(w, e, dt) ?? true;
    // A heavy laser tower lays its lanes and fires its beam by its own rules (SPEC §7.11, sim/laser.ts).
    if (ready) {
      const pace = paceOf?.(e) ?? 1;
      (firstHook(kinds, 'fires') ?? aimAndFire)(w, e, dt, pace);
    }
    if (e.ai.ramIn) e.ai.ramIn = Math.max(0, e.ai.ramIn - dt);
    if (!e.ai.sighted && !e.hidden && e.x <= frameRight(w.frame) && e.x >= w.frame.left) sight(w, e);
  }
}

/**
 * A unit comes into view for the first time: its kind joins the run's sighted list, and a callout
 * is made for each mini-boss, for the first of a biome unit's kind in the run (SPEC §7.4), or for
 * the first of any other kind ever met (a discovery: `World.discovered`, SPEC §9). The first unit
 * ever met of a generation above Gen 1 puts up that generation's banner too (`World.genCall`, SPEC §8.2a).
 */
function sight(w: World, e: Enemy): void {
  e.ai.sighted = true;
  const gen = enemyGenOf(e.def);
  if (gen > 1 && w.discovered && !w.genCall?.includes(gen)) {
    (w.genCall ??= []).push(gen);
    w.events.push({ type: 'genSighted', gen });
  }
  const id = e.def.id;
  const first = !w.sighted.includes(id);
  if (first) w.sighted.push(id);
  const call = e.def.callout;
  if (!call) return;
  if (call.per === 'first') {
    if (!w.discovered || w.discovered.includes(id)) return;
    w.discovered.push(id);
  } else if (call.per === 'run' && !first) return;
  w.events.push({ type: 'sighted', enemy: id, x: e.x, y: e.y });
}

function moveEnemy(w: World, e: Enemy, dt: number, kinds: readonly KindHooks[]): void {
  // Fixed positions never move; only their turrets turn. Troops riding a train are carried (`sim/trainCars.ts`).
  if (e.def.maxSpeed <= 0 || e.ai.riding) return;
  const t = w.terrain;
  // In the last stand everyone with a siege ring drops their usual behavior and closes in (`behave`).
  // Units keep clear of each other on top of that.
  // A sapper team's own module says where it goes (its run for the hull, or its behavior at a walk).
  const want = firstHook(kinds, 'course')?.(w, e, dt) ?? behave(e, w, dt);
  // An APC keeps clear of everyone but the riders on its own deck.
  const apart = separation(e, firstHook(kinds, 'clearOf')?.(w, e) ?? w);
  want.vx += apart.vx;
  want.vy += apart.vy;
  // A rifleman keeps spread out from the rest of the line (SPEC §7.12).
  for (const k of kinds) {
    if (!k.push) continue;
    const out = k.push(w, e);
    want.vx += out.vx;
    want.vy += out.vy;
  }

  const mob = e.def.mobility;
  // A sidestep out of a main gun's round skids harder and faster (`DodgeDef.thrust`, `boost`).
  const dodge = (e.ai.dodgeT ?? 0) > 0 && e.ai.dodgeBig ? (e.def.behavior.dodge ?? null) : null;
  // Terrain slows small units (forest, rubble). Never fully zero, so a unit pushed into a
  // bad tile can still get out.
  // A storm's squalls knock hovercraft about (SPEC §4.6).
  // A boat's top speed is a share of the hull's own (`boatSpeed`, sim/boat.ts).
  const top = firstHook(kinds, 'topSpeed')?.(w, e) ?? e.def.maxSpeed;
  const cap = top * Math.max(ENEMY.minTerrainSpeed, t.speedAt(e.x, e.y, mob)) * (mob === 'hover' ? hoverScale(w) : 1) * (dodge ? dodge.boost : 1);
  let dvx = want.vx - e.vx;
  let dvy = want.vy - e.vy;
  const dm = Math.hypot(dvx, dvy);
  const maxDv = e.def.accel * (dodge ? dodge.thrust : 1) * dt;
  if (dm > maxDv) {
    dvx *= maxDv / dm;
    dvy *= maxDv / dm;
  }
  e.vx += dvx;
  e.vy += dvy;
  const m = Math.hypot(e.vx, e.vy);
  if (m > cap) {
    e.vx *= cap / m;
    e.vy *= cap / m;
  }

  // Impassable tiles (intact buildings): slide along whichever axis is free; if forward is
  // blocked, swerve sideways in the orbit direction to get around.
  const r = e.def.radius;
  const hull = stoppedHull(w, e);
  const nx = e.x + e.vx * dt;
  if (t.speedAt(nx + Math.sign(e.vx) * r, e.y, mob) === 0) {
    e.vx = 0;
    // Only a unit trying to go forward swerves; one that wants out sideways goes its own way. (A
    // swerve against it cancelled its way out of a gap between buildings, and a Chase convoy stood
    // stuck behind its lead for good: the user's playtest, Dec 6, 2026.)
    if (Math.abs(want.vy) < Math.abs(want.vx)) e.vy += e.ai.orbitDir * e.def.accel * dt;
  } else if (entersHull(hull, e, nx, e.y) || kinds.some((k) => k.crowds?.(w, e, nx, e.y))) {
    e.vx = 0;
  } else {
    e.x = nx;
  }
  const y0 = e.y;
  const ny = e.y + e.vy * dt;
  if (t.speedAt(e.x, ny + Math.sign(e.vy) * r, mob) === 0 || entersHull(hull, e, e.x, ny) || kinds.some((k) => k.crowds?.(w, e, e.x, ny))) {
    e.vy = 0;
  } else {
    e.y = ny;
  }
  // Units stay on the field. One arriving from beyond an edge (last-stand flanks) can only move in.
  e.y = clamp(e.y, Math.min(r, y0), Math.max(t.height - r, y0));

  steerHull(w, e, dt);
}

/**
 * Swing the hull toward the unit's course. A vehicle falling back from the Behemoth slowly enough
 * backs up instead, so it keeps its front armor toward it (SPEC §7 "Facing armor").
 */
function steerHull(w: World, e: Enemy, dt: number): void {
  // A hull that spins while it fights (`EnemyDef.spin`) is turned by its aim then, not by its course.
  if (spinning(w, e)) return;
  const speed = Math.hypot(e.vx, e.vy);
  if (speed <= 4) return;
  const course = Math.atan2(e.vy, e.vx);
  if (!e.def.facing) {
    e.heading = course;
    return;
  }
  const b = w.behemoth;
  const r = ENEMY.reverse;
  const off = Math.abs(angleDiff(course, Math.atan2(e.y - b.y, e.x - b.x)));
  const slow = speed < e.def.reverseSpeed * (e.reversing ? r.speedSlack : 1);
  e.reversing = slow && off < (e.reversing ? r.stop : r.start);
  e.heading = rotateToward(e.heading, e.reversing ? course + Math.PI : course, ENEMY.hullTurnRate * dt);
}

/**
 * The side of a vehicle a round strikes, from the way it was traveling (dx, dy) and the hull's
 * heading: front or rear within 45° of the hull's axis, a flank between (SPEC §7). A unit the same
 * on every face (`EnemyDef.allRound`) is always struck on its front.
 */
export function hitFacing(e: Enemy, dx: number, dy: number): Facing {
  if (e.def.allRound) return 'front';
  const off = Math.abs(angleDiff(e.heading, Math.atan2(-dy, -dx)));
  return off <= Math.PI / 4 ? 'front' : off >= (3 * Math.PI) / 4 ? 'rear' : 'flank';
}

/**
 * The Behemoth's footprint once it has ground to a halt in the last stand, and its trailer's if
 * one is still in tow: solid obstacles units slide along. (While it's moving, anything either
 * touches is crushed instead.) A sapper team boarding it is kept only from under the turned hull
 * itself (`side`: where the hull would crush it, `RAM.crushRadius`), not the rect round it, so it
 * walks up to the side to climb; it goes round the hull's ends and the trailer like anyone. It
 * walked through them before, and was crushed there (Dec 15, 2026).
 */
function stoppedHull(w: World, e: Enemy): { rects: Rect[]; side: Box | null } {
  const b = w.behemoth;
  if (!w.lastStand || b.vx >= 0.5) return { rects: [], side: null };
  const t = b.destroyed ? null : hitched(b);
  const trailer = t ? [boxBounds(trailerBox(t))] : [];
  return kindsOf(e.def).some((k) => k.boards?.(w, e)) ? { rects: trailer, side: hullBox(b) } : { rects: [footprint(b), ...trailer], side: null };
}

/** Moving to (x, y) would put the unit against the hull (or its trailer) when it isn't already. */
function entersHull(hull: { rects: Rect[]; side: Box | null }, e: Enemy, x: number, y: number): boolean {
  const r = e.def.radius;
  const under = r * RAM.crushRadius;
  if (hull.side && circleIntersectsBox(hull.side, x, y, under) && !circleIntersectsBox(hull.side, e.x, e.y, under)) return true;
  return hull.rects.some((h) => circleIntersectsRect(x, y, r, h) && !circleIntersectsRect(e.x, e.y, r, h));
}

/** How a gun is laid: its traverse, reach, telegraph, pivot, and what it shoots at. */
type GunMount = Omit<EnemyTurretDef, 'weapon'>;

const CENTER = { x: 0, y: 0 };

/** Every gun on the unit: the main one (on its center), then any extra turrets; their reloads count down at `pace` (a command jeep's, `pacing` in sim/command.ts). */
function aimAndFire(w: World, e: Enemy, dt: number, pace: number): void {
  const d = e.def;
  if (holdsFire(e)) {
    for (const g of [e, ...e.guns]) {
      g.windup = 0;
      g.salvoLeft = 0;
    }
    return;
  }
  // A hull that spins (`EnemyDef.spin`, the Hedgehog) turns while anything is in reach of a mount, before they lay.
  if (spinning(w, e)) e.heading = wrapAngle(e.heading + ((d.spin! * Math.PI) / 180) * dt);
  // What the main gun goes for is its definition's, unless its kind says (a boat astern: `boatTarget`, sim/boat.ts).
  const target = firstHook(kindsOf(d), 'aims')?.(e) ?? d.target ?? 'behemoth';
  aimGun(w, e, e, { turretDegPerSec: d.turretDegPerSec, fireRange: d.fireRange, minRange: d.minRange, aimTime: d.aimTime, pivot: CENTER, target }, dt, pace);
  for (const g of e.guns) aimGun(w, e, g, g.def, dt, pace);
}

/**
 * A train's vehicle abandoned behind a wreck: its crew has left the guns (SPEC §7.3). One in a tunnel can't see to shoot,
 * nor can a unit under an overpass's deck (its round would hit the deck). Asked by the common aim and by a train's laser car (sim/laser.ts).
 */
export function holdsFire(e: Enemy): boolean {
  return !!(e.train && (e.ai.charging || e.ai.under)) || !!e.ai.deck;
}

/** Where a gun's turret turns, in the world, for a hull at (x, y) facing `heading`. */
export function gunPivot(e: { x: number; y: number; heading: number }, pivot: { x: number; y: number }): { x: number; y: number } {
  const c = Math.cos(e.heading);
  const s = Math.sin(e.heading);
  return { x: e.x + pivot.x * c - pivot.y * s, y: e.y + pivot.x * s + pivot.y * c };
}

/**
 * What a gun shoots at, and how it's moving. A 'support' gun goes for a repair drone that's out,
 * then the trailer, then the hull (SPEC §7 siege tank); a 'drone' gun for the nearest drone of any
 * kind within its `reach`, then the hull (SPEC §7.12 riflemen). A drone is led as the hull is.
 */
export function gunTarget(w: World, at: { x: number; y: number }, target: GunTarget, reach = Infinity): { x: number; y: number; vx: number; vy: number } {
  const b = w.behemoth;
  if (target === 'drone') {
    let best: { x: number; y: number } | null = null;
    let near = reach;
    for (const dr of w.drones) {
      const d = Math.hypot(dr.x - at.x, dr.y - at.y);
      if (dr.alive && d <= near) [best, near] = [dr, d];
    }
    if (best) return { x: best.x, y: best.y, vx: b.vx, vy: b.vy };
  }
  if (target === 'support') {
    let best: { x: number; y: number } | null = null;
    for (const dr of w.drones) {
      if (dr.alive && (!best || Math.hypot(dr.x - at.x, dr.y - at.y) < Math.hypot(best.x - at.x, best.y - at.y))) best = dr;
    }
    if (best) return { x: best.x, y: best.y, vx: b.vx, vy: b.vy };
    const t = hitched(b);
    if (t) return { x: t.x, y: t.y, vx: b.vx, vy: b.vy };
  }
  return { x: b.x, y: b.y, vx: b.vx, vy: b.vy };
}

/**
 * What a 'nearest' gun goes for (the Hedgehog's mounts): the nearest of a drone that's out, the
 * trailer, and the hull, by the distance from the gun's pivot to the nearest point of each (a
 * drone's middle), within its reach and, if it has an arc, with the middle inside it; `reach` is
 * that distance. Aimed at its middle, and led as the hull is. Null: nothing there.
 */
function nearestTarget(w: World, e: Enemy, at: { x: number; y: number }, m: GunMount): { x: number; y: number; vx: number; vy: number; reach: number } | null {
  const b = w.behemoth;
  let best: { x: number; y: number; vx: number; vy: number; reach: number } | null = null;
  const consider = (x: number, y: number, reach: number) => {
    if (reach > m.fireRange || (best && reach >= best.reach)) return;
    if (m.arc && Math.abs(angleDiff(e.heading + (m.arc.at * Math.PI) / 180, Math.atan2(y - at.y, x - at.x))) > (m.arc.half * Math.PI) / 180) return;
    best = { x, y, vx: b.vx, vy: b.vy, reach };
  };
  for (const dr of w.drones) if (dr.alive) consider(dr.x, dr.y, Math.hypot(dr.x - at.x, dr.y - at.y));
  const t = hitched(b);
  if (t) consider(t.x, t.y, distanceToBox(trailerBox(t), at.x, at.y));
  consider(b.x, b.y, distanceToBox(hullBox(b), at.x, at.y));
  return best;
}

/** Whether a unit that spins (`EnemyDef.spin`) is spinning now: one of its mounts that goes for the nearest has something in its arc and reach. */
function spinning(w: World, e: Enemy): boolean {
  return !!e.def.spin && e.guns.some((g) => g.def.target === 'nearest' && nearestTarget(w, e, gunPivot(e, g.def.pivot), g.def) !== null);
}

function aimGun(w: World, e: Enemy, g: EnemyGun, m: GunMount, dt: number, pace: number): void {
  if (!g.weapon) return;
  const weapon = g.weapon;
  const spec = shotSpec(weapon);
  const at = gunPivot(e, m.pivot);
  const near = m.target === 'nearest' ? nearestTarget(w, e, at, m) : undefined;
  // Nothing of the player's in its arc and reach: it rests on its arc's bearing and lays nothing, an
  // aim or a volley under way dropped (the reload counts on).
  if (near === null) {
    g.turret = rotateToward(g.turret, m.arc ? e.heading + (m.arc.at * Math.PI) / 180 : g.turret, ((m.turretDegPerSec * Math.PI) / 180) * dt);
    g.cooldown -= dt * pace;
    g.windup = 0;
    g.salvoLeft = 0;
    return;
  }
  const tgt = near ?? gunTarget(w, at, m.target, m.fireRange);
  const d = Math.hypot(tgt.x - at.x, tgt.y - at.y);
  // How far it is for the gun's reach: to the middle, or for a 'nearest' gun to its nearest point.
  const range = near ? near.reach : d;
  // Lead the target by the round's flight time (missiles home, so they just point at it; a
  // battery lays its guns on the zone it will mark; a flame is there at once).
  const lead = weapon.barrage ? barrageLead(weapon) : spec.kind === 'shell' || spec.kind === 'bullet' ? d / spec.speed : 0;
  const want = Math.atan2(tgt.y + tgt.vy * lead - at.y, tgt.x + tgt.vx * lead - at.x);
  // A gun laid for crossfire turns only so far either side of its hull (SPEC §7.4 hedge gun), and a
  // gun truck's only so far either side of astern (SPEC §4.4), and an extra turret with an arc only
  // within it (the Hedgehog's mounts): it holds at the edge of its arc, and can't fire until the
  // target comes into it.
  const mount = g === e ? (e.def.crossfire ? { arc: e.def.crossfire.arc, at: e.heading } : e.def.tailGun ? { arc: e.def.tailGun.arc, at: e.heading + Math.PI } : null) : m.arc ? { arc: m.arc.half, at: e.heading + (m.arc.at * Math.PI) / 180 } : null;
  const arc = mount ? (mount.arc * Math.PI) / 180 : 0;
  const lay = mount ? mount.at + Math.max(-arc, Math.min(arc, angleDiff(mount.at, want))) : want;
  g.turret = rotateToward(g.turret, lay, ((m.turretDegPerSec * Math.PI) / 180) * dt);

  // The reload counts down, faster under a command jeep (SPEC §7.13); the aim, a salvo's gaps, and every warning don't.
  g.cooldown -= dt * pace;
  // The Behemoth has extracted: the battle is over, and so is any shot being lined up.
  if (w.extractedAt !== null) {
    g.windup = 0;
    g.salvoLeft = 0;
    return;
  }
  // Fairness: never fire from off-screen. Leaving the frame mid-aim cancels the shot (and the
  // rest of a volley). Two exceptions: a railway gun's area fire (`EnemyDef.offscreen`), whose
  // marked zone is the warning; and the tank the brake brought (`Enemy.chaser`, SPEC §7.14), every
  // gun of it, from below the frame's foot: the brake's warning and the edge arrow are its warning.
  const below = e.chaser && e.x < frameRight(w.frame);
  const onScreen = (below || inFrame(w.frame, e)) && e.y >= 0 && e.y <= w.terrain.height;
  if (!onScreen && !(e.def.offscreen && weapon.barrage)) {
    g.windup = 0;
    g.salvoLeft = 0;
    return;
  }
  // A gun that can't engage up close (SPEC §7.1 barrage tank's pod): with its target inside the
  // mount's minimum range it lays nothing, drops an aim under way, and cuts off its volley. The
  // reload counts on, so it lays again (a whole aim) once the target is back outside.
  if (m.minRange !== undefined && range < m.minRange) {
    g.windup = 0;
    g.salvoLeft = 0;
    return;
  }

  if (g.salvoLeft > 0) {
    g.salvoTimer -= dt;
    if (g.salvoTimer <= 0) fireRound(w, e, g, at);
    return;
  }

  if (g.windup > 0) {
    // A lock-on needs its line of sight the whole way (SPEC §7 heavy weapons team).
    if (e.def.lockOn && g === e && blocked(w, weapon, at, tgt)) {
      breakLock(w, e);
      return;
    }
    // Telegraph in progress: the turret keeps tracking, then the shot (or volley) goes off.
    g.windup -= dt;
    if (g.windup > 0) return;
    g.windup = 0;
    g.cooldown = weapon.reload * w.rng.range(...ENEMY.reloadJitter);
    if (blocked(w, weapon, at, tgt)) return;
    if (weapon.barrage && !markBarrage(w, g, at)) return;
    g.salvoLeft = weapon.salvo?.count ?? 1;
    fireRound(w, e, g, at);
    return;
  }

  if (g.cooldown > 0 || range > m.fireRange) return;
  // Lobbed fire can't be laid on anything inside its minimum range.
  if (spec.kind === 'shell' && spec.lobbed && d < spec.minRange) return;
  if (Math.abs(angleDiff(g.turret, want)) > ENEMY.aimTolerance) return;
  if (blocked(w, weapon, at, tgt)) return;
  // In the dark or a squall the enemy can't line up on what it can't see (SPEC §4.6).
  if (!enemyCanSee(w, e)) return;
  g.windup = m.aimTime;
  if (e.def.lockOn && g === e) w.events.push({ type: 'lockOn', id: e.id, x: e.x, y: e.y, time: m.aimTime });
}

/**
 * Where a gun's round leaves: the muzzle of the barrel that fires it, `WeaponDef.barrels`' offset
 * across the turret's line (one barrel: on the line).
 */
export function muzzleAt(at: { x: number; y: number }, turret: number, weapon: WeaponDef, barrel: number): { x: number; y: number } {
  const side = weapon.barrels?.[barrel] ?? 0;
  const c = Math.cos(turret);
  const s = Math.sin(turret);
  return { x: at.x + c * weapon.muzzle - s * side, y: at.y + s * weapon.muzzle + c * side };
}

/** The barrel a gun's next round leaves from: a volley's rounds go from its barrels in turn, the first from the first. */
function nextBarrel(g: EnemyGun): number {
  const round = g.salvoLeft > 0 ? (g.weapon?.salvo?.count ?? 1) - g.salvoLeft : 0;
  return round % (g.weapon?.barrels?.length ?? 1);
}

/**
 * A gun's telegraph, for the view's glint: the barrel its next round leaves from, and how far along
 * (0 to 1) the wait for that round is. The aim before a volley's first round; on a gun of several
 * barrels (`WeaponDef.barrels`, SPEC §7.1 twin siege tank) also the salvo's interval before each
 * round after it, at that round's own barrel. Null when it isn't laying a round.
 */
export function telegraph(g: EnemyGun, aimTime: number): { barrel: number; progress: number } | null {
  if (!g.weapon) return null;
  if (g.windup > 0) return { barrel: 0, progress: aimTime > 0 ? clamp(1 - g.windup / aimTime, 0, 1) : 1 };
  const interval = g.weapon.salvo?.interval ?? 0;
  if (g.weapon.barrels && g.salvoLeft > 0 && interval > 0) return { barrel: nextBarrel(g), progress: clamp(1 - g.salvoTimer / interval, 0, 1) };
  return null;
}

/** Whether a weapon's missile finds the hull by itself (a guided one is steered in by its team: that's the red lock). */
function homing(weapon: WeaponDef | null): boolean {
  return weapon?.projectile.kind === 'missile' && !weapon.projectile.sight;
}

/**
 * How far along a unit's missile lock is (0 to 1): the furthest of its mounts laying homing missiles
 * on the hull; null if none is.
 */
export function missileLock(e: Enemy): number | null {
  let best: number | null = null;
  const mounts: { gun: EnemyGun; aimTime: number }[] = [{ gun: e, aimTime: e.def.aimTime }, ...e.guns.map((g) => ({ gun: g, aimTime: g.def.aimTime }))];
  for (const { gun, aimTime } of mounts) {
    if (gun.windup <= 0 || !homing(gun.weapon) || (gun === e && e.def.lockOn)) continue;
    const progress = aimTime > 0 ? Math.min(1, Math.max(0, 1 - gun.windup / aimTime)) : 1;
    if (best === null || progress > best) best = progress;
  }
  return best;
}

/**
 * A lock-on thrown off (SPEC §7 heavy weapons team): the unit was hit, or lost sight of the hull,
 * while painting it. Nothing fires; it tries again after `relock`.
 */
export function breakLock(w: World, e: Enemy): void {
  if (!e.def.lockOn || e.windup <= 0) return;
  e.windup = 0;
  e.cooldown = Math.max(e.cooldown, e.def.lockOn.relock);
  w.events.push({ type: 'lockBroken', id: e.id, x: e.x, y: e.y });
}

/**
 * Direct fire needs a clear line to its target; homing missiles fly around cover and lobbed shells
 * over it. A guided missile (`sight`) needs the line too: its launcher steers it in. Against a hull
 * that stands tall, low cover doesn't block the line (SPEC §5.5): its rounds go over it.
 */
function blocked(w: World, weapon: WeaponDef, from: { x: number; y: number }, to: { x: number; y: number }): boolean {
  const spec = weapon.projectile;
  if ((spec.kind === 'missile' && !spec.sight) || (spec.kind === 'shell' && spec.lobbed)) return false;
  return w.terrain.lineBlocked(from.x, from.y, to.x, to.y, legged(w.behemoth));
}

/**
 * How far ahead a battery lays its zone (s): where the Behemoth will be, on its present course and
 * speed, when the middle of the volley lands.
 */
export function barrageLead(weapon: WeaponDef): number {
  const salvo = weapon.salvo ?? { count: 1, interval: 0 };
  return (weapon.barrage?.flight ?? 0) + ((salvo.count - 1) * salvo.interval) / 2;
}

/**
 * Area fire (SPEC §7 artillery): fixes the target zone where the Behemoth is headed and marks it on
 * the ground for as long as the volley is on its way. The zone stays inside the guns' range band.
 * False if there's nowhere in range to lay it (the Behemoth has closed inside the minimum range).
 */
function markBarrage(w: World, g: EnemyGun, at: { x: number; y: number }): boolean {
  const weapon = g.weapon!;
  const bar = weapon.barrage!;
  const spec = roundSpec(weapon);
  if (spec.kind !== 'shell') return false;
  const b = w.behemoth;
  const lead = barrageLead(weapon);
  let x = b.x + b.vx * lead;
  let y = clamp(b.y + b.vy * lead, 0, w.terrain.height);
  const d = Math.hypot(x - at.x, y - at.y);
  if (d < spec.minRange) return false;
  if (d > spec.maxRange) {
    x = at.x + ((x - at.x) * spec.maxRange) / d;
    y = at.y + ((y - at.y) * spec.maxRange) / d;
  }
  const salvo = weapon.salvo ?? { count: 1, interval: 0 };
  const now = w.time;
  g.zone = { x, y, radius: bar.radius, from: now, lands: now + bar.flight, until: now + bar.flight + (salvo.count - 1) * salvo.interval };
  w.barrages.push(g.zone);
  w.events.push({ type: 'barrage', x, y, radius: bar.radius, flight: bar.flight });
  return true;
}

/**
 * A gun lets go of the zone its volley was laid on. If the volley was cut short (the gun killed,
 * stunned, or out of the frame), the mark on the ground lasts only until the last round already in
 * the air lands: it promised the whole volley, and stood there empty (Dec 2026).
 */
export function cutVolley(g: EnemyGun): void {
  const z = g.zone;
  if (!z) return;
  if (z.last !== undefined) z.until = Math.min(z.until, z.last);
  delete g.zone;
}

/** Zones whose volley is over, one way or another: fired out, cut off, or its gun gone. */
export function endVolleys(w: World, gone: (e: Enemy) => boolean): void {
  for (const e of w.enemies) {
    const out = gone(e);
    if (e.zone && (out || e.salvoLeft <= 0)) cutVolley(e);
    for (const g of e.guns) if (g.zone && (out || g.salvoLeft <= 0)) cutVolley(g);
  }
}

function fireRound(w: World, e: Enemy, g: EnemyGun, at: { x: number; y: number }): void {
  if (!g.weapon) return;
  const { x: mx, y: my } = muzzleAt(at, g.turret, g.weapon, nextBarrel(g));
  const zone = g.weapon.barrage ? g.zone : undefined;
  // A mobile radar's track on the hull steadies the guns it serves (SPEC §7.8), as each round leaves.
  const aid = anyKind('aids')?.(w, e);
  if (g.weapon.projectile.kind === 'flame') {
    // A lick of a flamethrower's gout, drawn as a stream of its own from this gun.
    shootFlame(w, g.weapon, mx, my, g.turret, `enemy${e.id}.${g === e ? 'main' : e.guns.indexOf(g as (typeof e.guns)[number])}`, 'enemy');
  } else if (zone) {
    // Somewhere in the zone, landing `flight` seconds from now.
    const a = w.rng.range(0, Math.PI * 2);
    const r = (g.weapon.barrage!.spread ?? zone.radius) * (aid?.zone ?? 1) * Math.sqrt(w.rng.next());
    const tx = zone.x + Math.cos(a) * r;
    const ty = zone.y + Math.sin(a) * r;
    const reach = Math.max(1, Math.hypot(tx - mx, ty - my));
    spawnProjectile(w, 'enemy', g.weapon, mx, my, Math.atan2(ty - my, tx - mx), { fuse: reach, speed: reach / g.weapon.barrage!.flight, tx, ty });
    zone.last = w.time + g.weapon.barrage!.flight;
  } else {
    // Out of a building's windows: the round ignores the walls of the tile the unit stands in.
    const ts = w.terrain.tileSize;
    const col = Math.floor(e.x / ts);
    const row = Math.floor(e.y / ts);
    // Out of smoke it shoots half blind (SPEC §6 "Fire").
    const spreadMul = (smoky(w, e.x, e.y) ? FIRE.smoke.spread : 1) * (aid?.spread ?? 1);
    const p = spawnProjectile(w, 'enemy', g.weapon, mx, my, g.turret, w.terrain.blocksShot(col, row) ? { shelter: { col, row }, spreadMul } : { spreadMul });
    if (aid?.turn) p.turn = aid.turn;
  }
  g.salvoLeft--;
  e.exposed = CONCEALMENT.afterFire;
  g.salvoTimer = g.weapon.salvo?.interval ?? 0;
}
