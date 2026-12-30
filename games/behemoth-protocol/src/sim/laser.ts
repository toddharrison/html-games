import { ENEMIES } from '../content/enemies';
import { isWet, MATERIALS } from '../content/terrain';
import { ENEMY, TERRAIN_GEN } from '../content/tuning';
import type { Gen } from '../content/upgrades';
import type { BeamSpec } from '../content/weapons';
import { applyHit, hitArc, hitched, hullBox } from './behemoth';
import { enemyCanSee } from './conditions';
import { damageDrone } from './drones';
import { holdsFire, spawnEnemy } from './enemies';
import { bankAt, keptAshore } from './banks';
import type { Enemy, LaserLane } from './entities';
import { fireKey, igniteTile } from './fire';
import { inFrame } from './frame';
import { angleDiff, clamp, orientedBox, rotateToward, toBox, type Box } from './math';
import { damageEnemy } from './projectiles';
import { Rng, hashSeed } from './rng';
import { generateChunk, stopsShots, type Tile } from './terrain';
import { hitTrailer } from './trailer';
import type { World } from './world';

/**
 * The heavy laser tower (SPEC §7.11; its numbers are `EnemyDef.laser` and its weapon's). It aims at
 * where the hull will be, led by its speed and heading, at the moment the rake passes the middle of
 * its run, and lays a harmless targeting laser (`World.lanes`) from its emitter to where the beam
 * will touch down, half the rake short of that place, and on outward through it to half the rake
 * past, fixed from then on. `aimTime` s later the beam touches down and rakes outward along the
 * lane, away from the tower, at the rake's length over `beam` s, so a hull holding its course is
 * crossed at the middle of the run; it hits what it crosses once each: the hull, its
 * trailer and drones, the enemy's own units, and the ground (woods set alight, standing structures
 * cut, open ground scorched, `rakeGround`). The tower is tall: nothing on the ground stops its
 * line or its beam. It lays and fires from anywhere on the field, on screen or off (the lane across
 * the screen is the warning); it is put down only once the hull is within its reach (`towerDue`).
 *
 * What the beam spares: a battle mode's targets (a Breach wall's guns, the command post, a convoy's
 * haulers, a train's engines), a train's other vehicles, and a Breach fortress's wall, so its lanes
 * never count toward or against an objective; and what nothing of the enemy's touches (a bomb truck,
 * a shut trapdoor, a team on the hull, a soldier in the air). A unit it kills is no kill of the
 * player's: uncounted and unpaid (`destroyEnemy`'s `laser` cause).
 *
 * A train's laser car (SPEC §T6) is the same weapon at a car's scale, on the same `laser` block, and
 * keeps the train's rules (`Enemy.train` tells it): it lays and fires only from inside the frame, and
 * holds its fire abandoned, in a tunnel, or under a deck, as the common aim does (`holdsFire`); its
 * emitter moves with the car, so the targeting laser and the beam come from where the car is now
 * (`follow`); and a lane it laid goes, with no beam, as soon as any of those stops it, as when the
 * car is destroyed or stunned (no lane outlives its car: "a lane once laid is fired" is the tower's).
 */

/**
 * One step of a tower's cycle (from `stepEnemies`, so not while it is stunned or the enemy is frozen).
 * Its reload counts down at `pace` (a command jeep's, SPEC §7.13); its targeting laser's warning doesn't.
 */
export function stepLaserTower(w: World, e: Enemy, dt: number, pace: number): void {
  const lane = w.lanes.find((l) => l.id === e.id && !l.done);
  if (e.train && holdsFire(e)) return dropLane(e, lane);
  const turn = ((e.def.turretDegPerSec * Math.PI) / 180) * dt;
  e.cooldown -= dt * pace;
  // A laser car, as every car but the railway gun, acts only from inside the frame (the common aim's rule, `aimGun`).
  if (e.train && !(inFrame(w.frame, e) && e.y >= 0 && e.y <= w.terrain.height)) return dropLane(e, lane);
  if (!lane) {
    e.windup = 0;
    if (w.extractedAt === null) layLane(w, e, turn);
    return;
  }
  if (lane.car) follow(e, lane);
  stepLane(w, e, lane, dt);
}

/** A laser car stopped from firing: the lane it laid goes with no beam (gone from the world's list at the step's end). */
function dropLane(e: Enemy, lane: LaserLane | undefined): void {
  if (lane) lane.done = true;
  e.windup = 0;
}

/**
 * A laser car's emitter rides with its car: the lane's emitter end is put where the car is now, turned
 * on the strike point while the targeting laser is up and on the rake's head once the beam burns, so
 * both are drawn from the car (and a hit comes from its side); the strike point and the rake stay put.
 */
function follow(e: Enemy, lane: LaserLane): void {
  const k = lane.d / (Math.hypot(lane.x1 - lane.sx, lane.y1 - lane.sy) || 1);
  const at = Math.atan2(lane.sy + (lane.y1 - lane.sy) * k - e.y, lane.sx + (lane.x1 - lane.sx) * k - e.x);
  const muzzle = e.weapon?.muzzle ?? 0;
  lane.x0 = e.x + Math.cos(at) * muzzle;
  lane.y0 = e.y + Math.sin(at) * muzzle;
  e.turret = at;
}

/**
 * The lanes whose towers were cleared off the field behind the hull (`LaserLane.left`, set as the
 * frame leaves them, `World`'s step) once laid: each is fired out as its tower would have (SPEC §7.11,
 * the user, Dec 19, 2026: "if a laser tower has marked the screen, it should complete the fire").
 * Stepped after the units, where its tower's step would have been; not while the enemy is frozen.
 */
export function stepLeftLanes(w: World, dt: number): void {
  for (const lane of w.lanes) if (lane.left && !lane.done) stepLane(w, lane.left, lane, dt);
}

/** A laid lane's step: its targeting laser running down to the beam, then the rake outward to the lane's end, and the tower's reload once it's done. */
function stepLane(w: World, e: Enemy, lane: LaserLane, dt: number): void {
  // The battle is over once the hull is out: the lane goes, as an artillery zone does.
  if (w.extractedAt !== null) {
    lane.done = true;
    e.windup = 0;
    return;
  }
  lane.t -= dt;
  if (lane.phase === 'aim') {
    // The emitter's glint grows as the beam nears (`telegraph`).
    e.windup = Math.max(0, lane.t);
    // (Within a rounding of 0, so a beam due in a whole number of steps fires on that step, not the next.)
    if (lane.t > DUE) return;
    lane.phase = 'beam';
    lane.t = lane.span = lane.beam;
    w.events.push({ type: 'laserBeam', id: e.id, x0: lane.x0, y0: lane.y0, sx: lane.sx, sy: lane.sy, x1: lane.x1, y1: lane.y1, time: lane.beam });
  }
  const length = Math.hypot(lane.x1 - lane.sx, lane.y1 - lane.sy);
  const from = lane.d;
  lane.d = length * clamp(1 - lane.t / lane.span, 0, 1);
  rake(w, e, lane, from, length);
  const k = lane.d / (length || 1);
  e.turret = Math.atan2(lane.sy + (lane.y1 - lane.sy) * k - lane.y0, lane.sx + (lane.x1 - lane.sx) * k - lane.x0);
  if (lane.t <= DUE) {
    lane.done = true;
    // A tower gone from the field has nothing to reload.
    if (!lane.left) e.cooldown = (e.weapon?.reload ?? 0) * w.rng.range(...ENEMY.reloadJitter);
  }
}

/** Seconds left that count as none: a step's time summed doesn't come out at exactly 0. */
const DUE = 1e-9;

/**
 * With no lane laid: the emitter turns toward where the hull will be when the rake passes the middle
 * of its run (its speed and heading carried on `aimTime` and half the rake's `beam` s), and lays a lane
 * once it's on, reloaded, the hull within `fireRange` and in its sight (the dark, a squall). The lane
 * runs along the line from the tower through that place, from half the rake short of it to half the
 * rake past, the rake moving at its length over `beam` s. Nothing on the ground blocks its line.
 * Where the run would start behind the emitter (the tower close to that place) it touches down at
 * the emitter, that much later, and where it would end past the field's edge it stops there: either
 * way the rake still passes the middle when the hull, holding course, is there.
 */
function layLane(w: World, e: Enemy, turn: number): void {
  const b = w.behemoth;
  const weapon = e.weapon;
  const def = e.def.laser;
  if (!weapon || !def || b.destroyed) return;
  const lead = e.def.aimTime + def.beam / 2;
  const cx = b.x + b.vx * lead;
  const cy = clamp(b.y + b.vy * lead, 0, w.terrain.height);
  const want = Math.atan2(cy - e.y, cx - e.x);
  e.turret = rotateToward(e.turret, want, turn);
  if (e.cooldown > 0 || Math.hypot(b.x - e.x, b.y - e.y) > e.def.fireRange) return;
  if (Math.abs(angleDiff(e.turret, want)) > ENEMY.aimTolerance || !enemyCanSee(w, e)) return;
  const ux = Math.cos(want);
  const uy = Math.sin(want);
  const speed = def.rake / def.beam;
  // Along the line from the tower: the middle, then where the run starts and ends.
  const mid = Math.hypot(cx - e.x, cy - e.y);
  const start = Math.max(weapon.muzzle, mid - def.rake / 2);
  const edge = uy > 0 ? (w.terrain.height - e.y) / uy : uy < 0 ? -e.y / uy : Infinity;
  const end = Math.max(start, Math.min(mid + def.rake / 2, edge));
  const aim = e.def.aimTime + (start - (mid - def.rake / 2)) / speed;
  const lane: LaserLane = {
    id: e.id,
    x0: e.x + ux * weapon.muzzle,
    y0: e.y + uy * weapon.muzzle,
    sx: e.x + ux * start,
    sy: e.y + uy * start,
    x1: e.x + ux * end,
    y1: e.y + uy * end,
    half: def.half,
    phase: 'aim',
    t: aim,
    span: aim,
    beam: (end - start) / speed,
    d: 0,
    struck: [],
    tile: -1,
    ...(e.train && { car: true as const }),
  };
  w.lanes.push(lane);
  e.windup = aim;
  w.events.push({ type: 'laserLane', id: e.id, x0: lane.x0, y0: lane.y0, sx: lane.sx, sy: lane.sy, x1: lane.x1, y1: lane.y1, time: aim });
}

/** The rake's step from `from` to `lane.d` past the strike point: what it crosses there is hit, each thing once a rake. */
function rake(w: World, tower: Enemy, lane: LaserLane, from: number, length: number): void {
  const spec = tower.weapon!.projectile as BeamSpec;
  const ux = (lane.x1 - lane.sx) / (length || 1);
  const uy = (lane.y1 - lane.sy) / (length || 1);
  const seg = { x0: lane.sx + ux * from, y0: lane.sy + uy * from, x1: lane.sx + ux * lane.d, y1: lane.sy + uy * lane.d };
  const b = w.behemoth;
  // The beam comes down from the tower's side.
  const fx = lane.x0 - lane.sx;
  const fy = lane.y0 - lane.sy;
  if (!b.destroyed && !lane.hull && laneMeetsBox(seg, hullBox(b), lane.half)) {
    lane.hull = true;
    const at = laneNearest(seg, b.x, b.y);
    applyHit(b, hitArc(b, fx, fy, at.x, at.y), spec.damage, w.rng, w.events, at.x, at.y, tower.weapon!.damageKind);
  }
  const t = hitched(b);
  if (!b.destroyed && t && !lane.trailer && laneMeetsBox(seg, orientedBox(t.x, t.y, t.def.length / 2, t.def.width / 2, t.heading), lane.half)) {
    lane.trailer = true;
    const at = laneNearest(seg, t.x, t.y);
    hitTrailer(b, t, spec.damage, w.rng, w.events, at.x, at.y, tower.weapon!.damageKind);
  }
  for (const d of w.drones) {
    if (!d.alive || lane.struck.includes(d.id) || laneDistance(seg, d.x, d.y) > lane.half + d.radius) continue;
    lane.struck.push(d.id);
    damageDrone(w, d, spec.damage);
  }
  for (const u of w.enemies) {
    if (u === tower || !u.alive || u.objective || u.train || lane.struck.includes(u.id) || laneDistance(seg, u.x, u.y) > lane.half + u.def.radius) continue;
    lane.struck.push(u.id);
    damageEnemy(w, u, spec, spec.damage, 'splash', 'laser');
  }
  rakeGround(w, lane, seg, spec.tileDamage);
}

/**
 * The furrow: each tile the rake crosses, once (only ground laid out: the rake starts near the hull),
 * but a Breach fortress's wall. A standing structure is cut (`cut` of damage: a house comes down, a
 * wall or bunker is holed; a bridge isn't touched), and what burns and still stands, a wood, a hedge,
 * a car, catches (`igniteTile`, the fire rules of SPEC §6.3). Open ground is only scorched, which is
 * the renderer's (`render/views/laserLanes.ts`): burning fuel there would set alight the units in the lane, and
 * fire is a kill of the player's. Nothing paid for what it knocks down.
 */
function rakeGround(w: World, lane: LaserLane, seg: Segment, cut: number): void {
  const t = w.terrain;
  const ts = t.tileSize;
  const wall = t.recipe.fortress?.col;
  const len = Math.hypot(seg.x1 - seg.x0, seg.y1 - seg.y0);
  const n = Math.ceil(len / (ts / 2));
  for (let i = 0; i <= n; i++) {
    const k = n > 0 ? i / n : 0;
    const col = Math.floor((seg.x0 + (seg.x1 - seg.x0) * k) / ts);
    const row = Math.floor((seg.y0 + (seg.y1 - seg.y0) * k) / ts);
    // A straight rake never comes back to a tile it has left, so the last one is all it must remember.
    const key = fireKey(col, row);
    if (key === lane.tile) continue;
    lane.tile = key;
    const tile = t.tile(col, row);
    if (!tile || col === wall) continue;
    const m = MATERIALS[tile.mat];
    if (m.maxHp > 0 && m.blocksShots[tile.state] && !m.bearing) t.damage(col, row, cut, w.events, false);
    igniteTile(w, col, row);
  }
}

/** A straight line from (x0, y0) to (x1, y1): a lane, or the stretch a rake crossed in a step. */
export interface Segment {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The point of a segment nearest (x, y). */
export function laneNearest(l: Segment, x: number, y: number): { x: number; y: number } {
  const dx = l.x1 - l.x0;
  const dy = l.y1 - l.y0;
  const len2 = dx * dx + dy * dy;
  const k = len2 > 0 ? clamp(((x - l.x0) * dx + (y - l.y0) * dy) / len2, 0, 1) : 0;
  return { x: l.x0 + dx * k, y: l.y0 + dy * k };
}

/** How far (x, y) is from a lane's line. */
export function laneDistance(l: Segment, x: number, y: number): number {
  const p = laneNearest(l, x, y);
  return Math.hypot(x - p.x, y - p.y);
}

/** Whether a lane's line passes within `pad` of a box (the box grown by `pad` on every side, clipped against). */
export function laneMeetsBox(l: Segment, box: Box, pad: number): boolean {
  const a = toBox(box, l.x0, l.y0);
  const c = toBox(box, l.x1, l.y1);
  const du = c.u - a.u;
  const dv = c.v - a.v;
  const hu = box.hl + pad;
  const hv = box.hw + pad;
  let t0 = 0;
  let t1 = 1;
  for (const [p, q] of [
    [-du, a.u + hu],
    [du, hu - a.u],
    [-dv, a.v + hv],
    [dv, hv - a.v],
  ] as const) {
    if (p === 0) {
      if (q < 0) return false;
      continue;
    }
    const r = q / p;
    if (p < 0) t0 = Math.max(t0, r);
    else t1 = Math.min(t1, r);
    if (t0 > t1) return false;
  }
  return true;
}

/**
 * Whether a tower standing at x is put down yet: once the hull is within its reach (`fireRange`).
 * Whether it stands there was settled when its post or wall was planned, and where it stands is
 * rolled on a stream of its own (`postTower`, `wallTower`), so when it appears moves nothing else.
 */
export function towerDue(w: World, x: number): boolean {
  return x - ENEMIES.laserTower.fireRange <= w.behemoth.x;
}

/**
 * A post's tower (SPEC §7.11), put down at x: on open, dry ground somewhere across the field there
 * (on a river battle, on the land side), or a tile or two on, rolled on a stream of the post's own so the rest of the post is placed as it
 * would be anyway. It stands well beyond the ground laid out so far, so it reads the ground there as
 * it will be laid out (`generateChunk`, pure) without laying it out: the terrain the world keeps
 * stays what it would be. Null if there's nowhere. `gen`: its generation (SPEC §8.2a; missing, Gen 1).
 */
export function postTower(w: World, x: number, gen?: Gen): Enemy | null {
  const def = ENEMIES.laserTower;
  const t = w.terrain;
  const ts = t.tileSize;
  const cols = TERRAIN_GEN.chunkCols;
  const chunks = new Map<number, Tile[][]>();
  const ground = (px: number, py: number): Tile | undefined => {
    const col = Math.floor(px / ts);
    const ci = Math.floor(col / cols);
    if (!chunks.has(ci)) chunks.set(ci, generateChunk(t.seed, ci, t.rows, t.recipe));
    return t.tile(col, Math.floor(py / ts)) ?? chunks.get(ci)![col - ci * cols]?.[Math.floor(py / ts)];
  };
  const rng = new Rng(hashSeed(w.seed, 0x1a5f, Math.round(x)));
  const margin = def.radius + 8;
  // On a river battle it never moves, so cannot cross the channel: it stands on the land side (sim/banks.ts).
  const ashoreOnly = keptAshore(t, def);
  for (let k = 0; k < 16; k++) {
    const at = { x: x + Math.floor(k / 4) * ts, y: rng.range(margin, t.height - margin) };
    const tile = ground(at.x, at.y);
    if (tile && MATERIALS[tile.mat].speed.tracked[tile.state] > 0 && !isWet(tile.mat) && !stopsShots(tile) && (!ashoreOnly || bankAt(t, at.x, at.y) === 'land')) return spawnEnemy(w, def.id, at.x, at.y, gen);
  }
  return null;
}
