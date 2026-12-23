import { ENEMIES, type EnemyId, type EnemyTurretDef, type Facing, type GunTarget } from '../content/enemies';
import { CONCEALMENT, ENEMY, FIRE, PURSUIT, RAM, TRAPDOOR } from '../content/tuning';
import { WEAPONS, type WeaponDef } from '../content/weapons';
import { behaviorBand } from '../content/behaviors';
import { behave } from './ai';
import { joinSiege } from './ai/besiege';
import { separation } from './ai/nav';
import { hiddenNow } from './concealment';
import { enemyCanSee, hoverScale } from './conditions';
import { allocId, aloft, type Enemy, type EnemyGun } from './entities';
import type { KillCause } from './events';
import { burnWreck, shootFlame, smoky } from './fire';
import { frameRight, inFrame } from './frame';
import { footprint, hitched, hullBox, revealRadius, trailerBox } from './behemoth';
import { angleDiff, boxBounds, circleIntersectsBox, circleIntersectsRect, clamp, distanceToBox, rotateToward, type Box, type Rect } from './math';
import { objectiveTaken } from './objective';
import { stepMask } from './mask';
import { legged } from './strider';
import { roundSpec, shotSpec } from './projectiles';
import { spawnProjectile } from './weapons';
import type { World } from './world';
import { paySalvage } from './salvage';
import { sapperCourse, stepSapper } from './sappers';
import { mayFire, pairUp, stepJump } from './jumpTroops';
import { served } from './radar';
import { trainSalvageShare, trainVehicleDestroyed } from './train';
import { stepLaserTower } from './laser';
import { apcDestroyed, stepApc } from './apc';
import { crowds, fanOut, fanning, lastOfRegiment, lineSpots, packSpots, spread } from './regiment';
import { commanders, reloadPace } from './command';

/** Shared enemy systems: spawning an instance, movement over terrain, turret, and firing. */

export function spawnEnemy(w: World, id: EnemyId, x: number, y: number): Enemy {
  // An infantry regiment comes as all its riflemen, sharing one `Regiment` (SPEC §7.12): packed in one
  // tile at (x, y), fanning out to their line across the field through it.
  if (ENEMIES[id].regiment) {
    const line = lineSpots(w, ENEMIES[id], x, y);
    const men = packSpots(w, ENEMIES[id], x, y, line.length).map((at) => makeEnemy(w, id, at.x, at.y));
    const regiment = { id: men[0]!.id, left: men.length };
    for (const m of men) m.ai.regiment = regiment;
    fanOut(w, men, line);
    return men[0]!;
  }
  const e = makeEnemy(w, id, x, y);
  // Jump troops come as a pair (SPEC §7.7): the second beside the first, on ground it can stand on.
  const jump = e.def.jump;
  if (jump) {
    const t = w.terrain;
    const r = e.def.radius;
    const dy = [jump.gap, -jump.gap].find((d) => y + d > r && y + d < t.height - r && t.speedAt(x, y + d, e.def.mobility) > 0) ?? 0;
    pairUp(e, makeEnemy(w, id, x, y + dy));
  }
  return e;
}

function makeEnemy(w: World, id: EnemyId, x: number, y: number): Enemy {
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
  if (def.masked) e.ai.masked = true;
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
  // An infantry regiment is one kill, the last of its riflemen's (SPEC §7.12): any before him is none,
  // counted nowhere and paid nothing; he falls as any troop does (`riflemanDown`).
  if (!lastOfRegiment(e)) {
    w.events.push({ type: 'riflemanDown', id: e.id, x: e.x, y: e.y, cause });
    return;
  }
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
  // A bomb goes up however its carrier dies (SPEC §7.4 bomb truck); `stepHazards` sets it off.
  const bomb = e.def.bomb;
  if (bomb) w.blasts.push({ x: e.x, y: e.y, radius: bomb.radius, damage: bomb.damage, fuse: 0, bomb: true });
  // A vehicle brews up where it died and its wreck burns (SPEC §6 "Fire"); one crushed flat or lost to the ground doesn't.
  if (e.def.mobility !== 'foot' && cause !== 'crushed' && cause !== 'hazard') burnWreck(w, e.x, e.y);
  if (credited) paySalvage(w, e.x, e.y, Math.round(e.def.salvage * (e.train ? trainSalvageShare(w, e, cause) : 1)), 'unit');
  if (e.objective) objectiveTaken(w, e);
  // A train's vehicle wrecks where it is and parts the chain (SPEC §7.3).
  if (e.train) trainVehicleDestroyed(w, e, cause);
  // An APC's riders are thrown off and its teams inside discharged (SPEC §7.10, sim/apc.ts).
  if (e.def.apc) apcDestroyed(w, e);
  // A command jeep's command ends with it (SPEC §7.13): called on the banner and the radio.
  if (e.def.command) w.events.push({ type: 'commandLost', id: e.id, x: e.x, y: e.y });
}

export function stepEnemies(w: World, dt: number): void {
  // Nothing left to fight once the Behemoth is gone; survivors hold where they are (a soldier in the air comes down first).
  if (w.behemoth.destroyed) {
    for (const e of w.enemies) if (e.alive && aloft(e)) stepJump(w, e, dt);
    return;
  }
  // The command jeeps at work this step (SPEC §7.13): the units in their reach reload faster.
  const jeeps = commanders(w);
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
    if (e.ai.carrier !== undefined) {
      if (!e.ai.sighted && !e.hidden && e.x <= frameRight(w.frame) && e.x >= w.frame.left) sight(w, e);
      continue;
    }
    if (e.def.jump) stepJump(w, e, dt);
    else if (!(e.def.sappers && stepSapper(w, e, dt))) moveEnemy(w, e, dt);
    // A bomb truck that reaches the hull goes up against it (a moving hull runs it down first, in
    // collision.ts; this catches one driving into a stopped or slower hull, which it stops against
    // at its own radius, so a little slack).
    if (e.def.bomb && distanceToBox(hullBox(w.behemoth), e.x, e.y) <= e.def.radius + 1) {
      destroyEnemy(w, e, 'crushed');
      continue;
    }
    // A trapdoor team only shoots with its lid up, a masked unit with its cover off, a jump trooper on the ground off the bow.
    // An APC fires only once it has unloaded.
    // A rifleman holds his fire on a rush (SPEC §7.12; in the last stand he closes in as anyone, firing),
    // but not fanning out of the pack into the line: the regiment opens fire as it spreads.
    const ready = e.def.trapdoor ? stepLid(w, e, dt) : e.def.masked ? stepMask(w, e, dt) : e.def.jump ? mayFire(w, e) : e.def.apc ? stepApc(w, e, dt) : e.def.regiment ? !e.ai.rushing || fanning(w, e) || w.lastStand !== null : true;
    // A heavy laser tower lays its lanes and fires its beam by its own rules (SPEC §7.11, sim/laser.ts).
    if (ready) {
      const pace = reloadPace(jeeps, e);
      if (e.def.laser) stepLaserTower(w, e, dt, pace);
      else aimAndFire(w, e, dt, pace);
    }
    if (e.ai.ramIn) e.ai.ramIn = Math.max(0, e.ai.ramIn - dt);
    if (!e.ai.sighted && !e.hidden && e.x <= frameRight(w.frame) && e.x >= w.frame.left) sight(w, e);
  }
}

/**
 * A trapdoor team's lid (SPEC §7.4): shut until the hull comes level within range and in sight,
 * then it lifts (the telegraph), stays up while the team lines up and fires, lingers a moment, and
 * shuts for a few seconds. The sensors sweeping the hole, or the lid lifting, mark it for good.
 * Returns whether the team may aim and fire this step.
 */
function stepLid(w: World, e: Enemy, dt: number): boolean {
  const td = e.def.trapdoor!;
  const b = w.behemoth;
  const ai = e.ai;
  const d = Math.hypot(b.x - e.x, b.y - e.y);
  if (!ai.marked && d - e.def.radius <= revealRadius(b) * CONCEALMENT.mineSweep) ai.marked = true;
  ai.lidT = (ai.lidT ?? 0) - dt;
  switch (ai.lid ?? 'shut') {
    case 'shut': {
      if (ai.lidT > 0 || w.extractedAt !== null) return false;
      const level = b.x >= e.x - TRAPDOOR.lead;
      if (!inFrame(w.frame, e) || !level || d > e.def.fireRange || !enemyCanSee(w, e) || w.terrain.lineBlocked(e.x, e.y, b.x, b.y, legged(b))) return false;
      ai.lid = 'lifting';
      ai.lidT = td.lift;
      ai.marked = true;
      e.turret = Math.atan2(b.y - e.y, b.x - e.x);
      w.events.push({ type: 'lidOpen', id: e.id, x: e.x, y: e.y });
      return false;
    }
    case 'lifting':
      if (ai.lidT > 0) return false;
      ai.lid = 'open';
      ai.lidT = td.maxOpen;
      e.cooldown = 0;
      return true;
    case 'open':
      if (incoming(w, e)) return duck(w, e);
      // Fired (the shot set the reload going) or waited long enough: hold a moment, then down.
      if ((e.cooldown > 0 && e.windup <= 0 && e.salvoLeft <= 0) || ai.lidT <= 0) {
        ai.lid = 'lingering';
        ai.lidT = td.linger;
      }
      return true;
    case 'lingering':
      if (incoming(w, e)) return duck(w, e);
      if (ai.lidT > 0) return true;
      ai.lid = 'shut';
      ai.lidT = w.rng.range(td.shut[0], td.shut[1]);
      e.windup = 0;
      e.salvoLeft = 0;
      return false;
  }
}

/**
 * Fire coming for a trapdoor team that it can see in time (`TRAPDOOR.duck`): a player round whose
 * course passes within reach of the hole, arriving no sooner than the team can react.
 */
function incoming(w: World, e: Enemy): boolean {
  const { react, look, margin } = TRAPDOOR.duck;
  const reach = e.def.radius + margin;
  for (const p of w.projectiles) {
    if (!p.alive || p.owner !== 'player') continue;
    const speed2 = p.vx * p.vx + p.vy * p.vy;
    if (speed2 <= 0) continue;
    // Closest approach along the round's course, and when.
    const t = ((e.x - p.x) * p.vx + (e.y - p.y) * p.vy) / speed2;
    if (t < react || t > look) continue;
    if (Math.hypot(p.x + p.vx * t - e.x, p.y + p.vy * t - e.y) <= reach) return true;
  }
  return false;
}

/** Down with the lid: sealed again at once, the shot it was lining up dropped, and a full wait before the next lift. */
function duck(w: World, e: Enemy): false {
  const td = e.def.trapdoor!;
  e.ai.lid = 'shut';
  e.ai.lidT = w.rng.range(td.shut[0], td.shut[1]);
  e.windup = 0;
  e.salvoLeft = 0;
  w.events.push({ type: 'lidDuck', id: e.id, x: e.x, y: e.y });
  return false;
}

/**
 * A unit comes into view for the first time: its kind joins the run's sighted list, and a callout
 * is made for each mini-boss, for the first of a biome unit's kind in the run (SPEC §7.4), or for
 * the first of any other kind ever met (a discovery: `World.discovered`, SPEC §9).
 */
function sight(w: World, e: Enemy): void {
  e.ai.sighted = true;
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

function moveEnemy(w: World, e: Enemy, dt: number): void {
  // Fixed positions never move; only their turrets turn. Troops riding a train are carried (`sim/trainCars.ts`).
  if (e.def.maxSpeed <= 0 || e.ai.riding) return;
  const t = w.terrain;
  // In the last stand everyone with a siege ring drops their usual behavior and closes in (`behave`).
  // Units keep clear of each other on top of that.
  // A sapper team's own module says where it goes (its run for the hull, or its behavior at a walk).
  const want = e.def.sappers ? sapperCourse(w, e, dt) : behave(e, w, dt);
  // An APC keeps clear of everyone but the riders on its own deck.
  const apart = separation(e, e.def.apc ? { ...w, enemies: w.enemies.filter((o) => o.ai.carrier !== e.id) } : w);
  want.vx += apart.vx;
  want.vy += apart.vy;
  // A rifleman keeps spread out from the rest of the line (SPEC §7.12).
  if (e.def.regiment) {
    const out = spread(w, e);
    want.vx += out.vx;
    want.vy += out.vy;
  }

  const mob = e.def.mobility;
  // A sidestep out of a main gun's round skids harder and faster (`DodgeDef.thrust`, `boost`).
  const dodge = (e.ai.dodgeT ?? 0) > 0 && e.ai.dodgeBig ? (e.def.behavior.dodge ?? null) : null;
  // Terrain slows small units (forest, rubble). Never fully zero, so a unit pushed into a
  // bad tile can still get out.
  // A storm's squalls knock hovercraft about (SPEC §4.6).
  const cap = e.def.maxSpeed * Math.max(ENEMY.minTerrainSpeed, t.speedAt(e.x, e.y, mob)) * (mob === 'hover' ? hoverScale(w) : 1) * (dodge ? dodge.boost : 1);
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
  } else if (entersHull(hull, e, nx, e.y) || (e.def.regiment && crowds(w, e, nx, e.y))) {
    e.vx = 0;
  } else {
    e.x = nx;
  }
  const y0 = e.y;
  const ny = e.y + e.vy * dt;
  if (t.speedAt(e.x, ny + Math.sign(e.vy) * r, mob) === 0 || entersHull(hull, e, e.x, ny) || (e.def.regiment && crowds(w, e, e.x, ny))) {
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
 * heading: front or rear within 45° of the hull's axis, a flank between (SPEC §7).
 */
export function hitFacing(e: Enemy, dx: number, dy: number): Facing {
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
  return e.ai.sap?.phase === 'board' ? { rects: trailer, side: hullBox(b) } : { rects: [footprint(b), ...trailer], side: null };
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

/** Every gun on the unit: the main one (on its center), then any extra turrets; their reloads count down at `pace` (a command jeep's, `reloadPace`). */
function aimAndFire(w: World, e: Enemy, dt: number, pace: number): void {
  const d = e.def;
  // A train's vehicle abandoned behind a wreck: its crew has left the guns (SPEC §7.3). One in a tunnel can't see to shoot.
  if (e.train && (e.ai.charging || e.ai.under)) {
    for (const g of [e, ...e.guns]) {
      g.windup = 0;
      g.salvoLeft = 0;
    }
    return;
  }
  aimGun(w, e, e, { turretDegPerSec: d.turretDegPerSec, fireRange: d.fireRange, minRange: d.minRange, aimTime: d.aimTime, pivot: CENTER, target: d.target ?? 'behemoth' }, dt, pace);
  for (const g of e.guns) aimGun(w, e, g, g.def, dt, pace);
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

function aimGun(w: World, e: Enemy, g: EnemyGun, m: GunMount, dt: number, pace: number): void {
  if (!g.weapon) return;
  const weapon = g.weapon;
  const spec = shotSpec(weapon);
  const at = gunPivot(e, m.pivot);
  const tgt = gunTarget(w, at, m.target, m.fireRange);
  const d = Math.hypot(tgt.x - at.x, tgt.y - at.y);
  // Lead the target by the round's flight time (missiles home, so they just point at it; a
  // battery lays its guns on the zone it will mark; a flame is there at once).
  const lead = weapon.barrage ? barrageLead(weapon) : spec.kind === 'shell' || spec.kind === 'bullet' ? d / spec.speed : 0;
  const want = Math.atan2(tgt.y + tgt.vy * lead - at.y, tgt.x + tgt.vx * lead - at.x);
  // A gun laid for crossfire turns only so far either side of its hull (SPEC §7.4 hedge gun), and a
  // gun truck's only so far either side of astern (SPEC §4.4): it holds at the edge of its arc, and
  // can't fire until the target comes into it.
  const mount = g === e ? (e.def.crossfire ? { arc: e.def.crossfire.arc, at: e.heading } : e.def.tailGun ? { arc: e.def.tailGun.arc, at: e.heading + Math.PI } : null) : null;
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
  if (m.minRange !== undefined && d < m.minRange) {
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

  if (g.cooldown > 0 || d > m.fireRange) return;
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
  const aid = served(w, e);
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
