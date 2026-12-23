import { APPROACHES } from '../content/approaches';
import { MODES } from '../content/modes';
import { TRAIN_CARS } from '../content/trainCars';
import { TERRAIN_GEN } from '../content/tuning';
import type { WeaponDef } from '../content/weapons';
import { cutVolley, spawnEnemy } from './enemies';
import type { Enemy } from './entities';
import { frameRight } from './frame';
import { hashSeed } from './rng';
import type { World } from './world';

/**
 * The armored train's cars standing on a city's rail lines (SPEC §4.6 "The city", "Rail"; user's
 * call, Nov 2026: "some rail lines might have cars (gun cars) that aren't moving"; Dec 22: "do a mix
 * of howitzer cars and gun cars"). The terrain says where they stand and what each is
 * (`Terrain.parkedCars`, a district's `sidings`); each is put on the field a chunk before its
 * district comes into view, and fights from where it is. They're over and above the battle's
 * threat, and there are none in a battle with no defenders.
 *
 * Now and then a city has the train's railway gun standing alone on a line about two thirds of the
 * way through (§15 "A railway gun in the city (Dec 22)", §16 Q91): `planCityGun` finds its place as
 * the battle is made, and `stepSidings` puts it on the field at the first step, keeps it silent
 * once the hull is past it, and sets off its magazine when it is destroyed.
 */
export function stepSidings(w: World): void {
  stepCityGun(w);
  if (w.encounter.off || w.lastStand) return;
  const chunk = TERRAIN_GEN.chunkCols * TERRAIN_GEN.tileSize;
  const upTo = Math.floor(frameRight(w.frame) / chunk) + 1;
  while (w.sidingsTo < upTo) {
    w.sidingsTo++;
    for (const s of w.terrain.parkedCars(w.sidingsTo)) {
      // Not where a river, a works, or a crater has taken the line.
      const t = w.terrain.tileAt(s.x, s.y);
      if (t && (t.mat !== 'rail' || t.state !== 'intact')) continue;
      const e = spawnEnemy(w, s.unit, s.x, s.y);
      e.heading = s.heading;
      e.vx = 0;
    }
  }
}

/** A railway gun standing on a city's line (`planCityGun`): where it stands, and how it has fared. */
export interface CityGun {
  x: number;
  y: number;
  heading: number;
  /** Its unit, from the battle's first step; null before. */
  unit: Enemy | null;
  /** What it fires: the train gun's shell with the city gun's reach. Its shells, known by this, spare bridges (`Terrain.damage`). */
  weapon: WeaponDef | null;
  /** The hull's middle has passed it: it lays its gun no more. */
  passed: boolean;
  /** Destroyed, and its magazine gone up. */
  blown: boolean;
}

/** Salt of the battle's draw of a railway gun: a hash of its seed, so no stream moves. */
const CITY_GUN_SALT = 0xc17a;

/** The train's car the city's gun is (its length, its first shot, its magazine). */
const gunCar = () => Object.values(TRAIN_CARS).find((c) => c.enemy === TERRAIN_GEN.city.railwayGun.unit);

/**
 * Whether this battle has a railway gun standing in its city, and where (SPEC §4.6 "Rail"). Only a
 * city battle (an approach with districts) with an extraction line and no train in its mode, in
 * `TERRAIN_GEN.city.railwayGun.share` of them by a hash of the battle's seed (`choice`, practice:
 * one for certain, or none). One that draws a gun looks for whole rail (`rail`, intact) long enough
 * for the car, lying along a line along the field or across one across it (clear of the boulevard),
 * not where a standing car is planned, nearest `at` of the way from `startX` to the extraction line
 * within `span` of the battle's length either side; the terrain there is made now for it. None
 * found: no gun.
 */
export function planCityGun(w: World, startX: number, choice?: 'on' | 'off'): CityGun | null {
  const g = TERRAIN_GEN.city.railwayGun;
  const t = w.terrain;
  const approach = t.recipe.approach;
  if (choice === 'off' || !Number.isFinite(w.exitX) || MODES[w.objective.mode].train || !approach || !APPROACHES[approach].district) return null;
  if (choice !== 'on' && hashSeed(w.seed, CITY_GUN_SALT) / 4294967296 >= g.share) return null;
  const car = gunCar();
  if (!car) return null;
  const ts = t.tileSize;
  const n = Math.ceil(car.length / ts);
  const length = w.exitX - startX;
  const want = startX + length * g.at;
  const span = length * g.span;
  const c0 = Math.floor((want - span) / ts) - n;
  const c1 = Math.floor((want + span) / ts) + n;
  t.ensure(c0 * ts, (c1 + 1) * ts);
  // The tiles the standing cars will take (three to a car).
  const taken = new Set<number>();
  const key = (c: number, r: number) => c * t.rows + r;
  const chunk = TERRAIN_GEN.chunkCols;
  for (let ci = Math.floor(c0 / chunk); ci <= Math.floor(c1 / chunk); ci++) {
    for (const s of t.parkedCars(ci)) {
      const c = Math.floor(s.x / ts);
      const r = Math.floor(s.y / ts);
      for (let k = -1; k <= 1; k++) taken.add(s.heading === 0 ? key(c + k, r) : key(c, r + k));
    }
  }
  const whole = (c: number, r: number) => {
    const tile = t.tile(c, r);
    return !!tile && tile.mat === 'rail' && tile.state === 'intact' && !taken.has(key(c, r));
  };
  /** Whether n tiles from (c, r) on, a step of (dc, dr) apart, are all whole rail. */
  const run = (c: number, r: number, dc: number, dr: number) => {
    for (let k = 0; k < n; k++) if (!whole(c + k * dc, r + k * dr)) return false;
    return true;
  };
  let best: { x: number; y: number; heading: number } | null = null;
  let near = span;
  for (let c = c0; c <= c1; c++) {
    for (let r = 0; r < t.rows; r++) {
      const spots: { x: number; y: number; heading: number }[] = [];
      // Along a line along the field: n tiles of it in a row.
      if (run(c, r, 1, 0)) spots.push({ x: (c + n / 2) * ts, y: (r + 0.5) * ts, heading: 0 });
      // Across a line across the field: n tiles of it down a column, a tile clear of the boulevard.
      if (run(c, r, 0, 1)) {
        const road = t.mainRoad((c + 0.5) * ts);
        if (!road || (r + n) * ts <= road[0] - ts || r * ts >= road[1] + ts) spots.push({ x: (c + 0.5) * ts, y: (r + n / 2) * ts, heading: Math.PI / 2 });
      }
      for (const s of spots) {
        const d = Math.abs(s.x - want);
        if (d <= near && (!best || d < near)) [best, near] = [s, d];
      }
    }
  }
  return best && { ...best, unit: null, weapon: null, passed: false, blown: false };
}

/**
 * The city's railway gun at work: on the field at the battle's first step (none at all if the
 * battle has no defenders then), laid on the hull from the start and firing its first shell when
 * the train's would (`TrainCarDef.firstShot`), with the city gun's reach; silent for good once the
 * hull's middle is past it (an aim under way is dropped, a shell in the air lands); its magazine
 * goes up when it is destroyed (`TrainCarDef.volatile`), as on the train.
 */
function stepCityGun(w: World): void {
  const gun = w.cityGun;
  if (!gun || gun.blown) return;
  const g = TERRAIN_GEN.city.railwayGun;
  const car = gunCar();
  const b = w.behemoth;
  if (!gun.unit) {
    if (w.encounter.off || w.lastStand) {
      w.cityGun = null;
      return;
    }
    const e = spawnEnemy(w, g.unit, gun.x, gun.y);
    e.heading = gun.heading;
    e.vx = 0;
    e.turret = Math.atan2(b.y - gun.y, b.x - gun.x);
    // Its own reach: the whole battle (the train's gun keeps its own).
    e.def = { ...e.def, fireRange: g.reach };
    const p = e.weapon?.projectile;
    if (e.weapon && p?.kind === 'shell') e.weapon = { ...e.weapon, projectile: { ...p, maxRange: g.reach } };
    if (car?.firstShot !== undefined) e.cooldown = Math.max(0, car.firstShot - e.def.aimTime);
    gun.unit = e;
    gun.weapon = e.weapon;
    w.events.push({ type: 'cityGun', x: gun.x, y: gun.y });
    return;
  }
  const e = gun.unit;
  if (!e.alive) {
    gun.blown = true;
    const boom = car?.volatile;
    if (boom) w.blasts.push({ x: e.x, y: e.y, radius: boom.radius, damage: boom.damage, fuse: 0 });
    return;
  }
  if (b.x > gun.x) gun.passed = true;
  if (gun.passed) {
    e.windup = 0;
    e.salvoLeft = 0;
    e.cooldown = Math.max(e.cooldown, 1);
    cutVolley(e);
  }
}
