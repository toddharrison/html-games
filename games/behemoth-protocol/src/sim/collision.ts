import { ENEMIES } from '../content/enemies';
import { OBSTACLE_CLASSES, type ObstacleClass } from '../content/obstacles';
import { DEFLECT, RAM, TRAIN } from '../content/tuning';
import {
  amphibious,
  breaksRock,
  damageArmor,
  damageTreads,
  frontHalf,
  footprint,
  groundFootprint,
  hitched,
  hullBox,
  hullSide,
  hullWidth,
  lateralLimit,
  mobile,
  placeTrailer,
  plowTreadShare,
  ramRating,
  trailerBox,
  type TrailerState,
  wearPlow,
  type ArmorArc,
  type BehemothState,
} from './behemoth';
import { destroyEnemy } from './enemies';
import { aloft, onHull, type Enemy } from './entities';
import type { SimEvent } from './events';
import { boxBounds, circleIntersectsBox, clamp, rectIntersectsBox, type Box, type Rect } from './math';
import { feet, footCrushes, legged, legGround, stepsOver } from './strider';
import type { Terrain, Underfoot } from './terrain';
import { wearTrailer } from './trailer';
import { inTrench } from './trenches';
import { plowVehicle, trainBodies, trainStrikes, type TrainBody } from './train';
import { kindsOf } from './unitKinds';
import type { World } from './world';

/**
 * Behemoth vs. the battlefield (SPEC §4.2). Nothing stops it: obstacles are crushed or plowed
 * through, and immovable rock deflects it into a glancing slide (or is broken, by a plow with the
 * Breaker upgrade). The class decides the speed dip and the damage, scaled by impact speed and
 * reduced by ram gear.
 *
 * @param steer the player's steering this tick, which picks the slide direction off a rock face.
 */
export function resolveBehemothCollisions(w: World, dt: number, steer: -1 | 0 | 1): void {
  const b = w.behemoth;
  // Legs step over rock: nothing turns them aside (SPEC §5.5).
  if (!legged(b)) deflectOffRock(w, dt, steer);
  meetTrain(w, dt, steer);

  // The turned hull (it follows the machine's shape as it steers): only tiles it really covers are
  // crushed. Skirts ride over a pressure mine without setting it off; legs step over most of it, and
  // only their feet come down on anything (SPEC §5.5).
  crushUnder(w, hullBox(b), dt, {
    gear: ramRating(b),
    skims: skimming(b),
    pay: (cls, x, y, building) => applyObstacle(b, cls, w.events, x, y, undefined, building),
    ...(legged(b) ? { feet: feet(b).map((f) => f.box) } : {}),
  });

  ford(w, dt);
}

/**
 * The trailer in tow meets the battlefield (SPEC §4.2, §5.5; user's call, Nov 25, 2026): buildings
 * and units it's dragged into, or that drive into it, are crushed just as under the hull, and the
 * trailer pays (`trailerObstacle`). Runs after the trailer has been placed for this step. What it
 * can't crush (rock; a train's engine, railway gun, and their wrecks) it swings clear of on its tow
 * bar, or is dragged across, scraping, when the bar won't swing that far (`swingClear`). A train's
 * other cars it plows like any heavy unit (`trailerMeetsTrain`).
 */
export function resolveTrailerCollisions(w: World, dt: number): void {
  const b = w.behemoth;
  const t = hitched(b);
  if (!t || b.destroyed) return;
  swingClear(w, t, dt);
  trailerMeetsTrain(w, t);
  crushUnder(w, trailerBox(t), dt, { gear: 0, skims: false, pay: (cls, x, y) => trailerObstacle(w, cls, x, y) });
}

/** Whether the trailer lies on something it can't crush: standing rock, or one of a train's massive vehicles (or its wreck). */
function trailerBlocked(w: World, t: TrailerState): boolean {
  const box = trailerBox(t);
  const ts = w.terrain.tileSize;
  for (const [c, r] of tilesUnder(w.terrain, boxBounds(box))) {
    if (w.terrain.obstacleAt(c, r) === 'immovable' && rectIntersectsBox(box, { x0: c * ts, y0: r * ts, x1: (c + 1) * ts, y1: (r + 1) * ts })) return true;
  }
  return !!w.train && trainBodies(w).some((body) => body.vehicle.car.massive && rectIntersectsBox(box, body.rect));
}

/** How far the trailer's swing is tried at a time when it has to clear something (radians). */
const SWING_STEP = (3 * Math.PI) / 180;

/**
 * The trailer and what it can't crush (SPEC §4.2, §5.5): it swings on its tow bar to whichever side
 * clears it soonest, as far as the bar allows, and trails back in behind the hull once it's past
 * (`stepTrailer` heads it for the tow point each step). Where no swing clears it, it's dragged
 * across: its armor scrapes off as the hull's does along a rock face, then its frame and modules.
 * It rode straight over rock before (Dec 2026).
 */
function swingClear(w: World, t: TrailerState, dt: number): void {
  if (!trailerBlocked(w, t)) return;
  const b = w.behemoth;
  const was = t.heading;
  const max = (t.def.maxSwing * Math.PI) / 180;
  for (let a = SWING_STEP; a <= 2 * max; a += SWING_STEP) {
    for (const side of [1, -1]) {
      placeTrailer(b, was + side * a);
      if (!trailerBlocked(w, t)) return;
    }
  }
  placeTrailer(b, was);
  const speed = Math.max(b.vx, Math.abs(b.vy)) / b.chassis.speed.cruise;
  wearTrailer(b, t, DEFLECT.scrapePerSec * dt * speed, w.rng, w.events, 'none');
  if (w.tick % 6 === 0) w.events.push({ type: 'scrape', x: t.x, y: t.y });
}

/**
 * The trailer and an armored train's cars (SPEC §T10): one it's dragged into is plowed as the hull
 * plows it (a heavy obstacle, destroyed where it stands, parting the chain), and the trailer pays.
 * Its massive vehicles are `swingClear`'s. They passed through each other before (Dec 2026).
 */
function trailerMeetsTrain(w: World, t: TrailerState): void {
  if (!w.train) return;
  const box = trailerBox(t);
  for (const body of trainBodies(w)) {
    const v = body.vehicle;
    const def = ENEMIES[v.car.enemy];
    if (v.car.massive || !circleIntersectsBox(box, v.x, v.y, def.radius * RAM.crushRadius)) continue;
    if (body.unit) {
      trailerObstacle(w, body.unit.def.obstacle, v.x, v.y);
      destroyEnemy(w, body.unit, 'crushed');
    } else {
      trailerObstacle(w, def.obstacle, v.x, v.y);
      plowVehicle(w, body.index);
    }
  }
}

/**
 * Who meets an obstacle: what it costs them (`pay`), the ram gear behind a ram on a unit too big to
 * crush, whether it passes over pressure mines without setting them off (`skims`: skirts), and,
 * for a hull on legs, where its feet are (`feet`): it steps over what it can, and only a foot crushes.
 */
interface Rammer {
  gear: number;
  skims: boolean;
  /** `building`: the tile met is a building (`RAM.breaker.materials`), which the Breaker's blade takes whole. */
  pay: (cls: ObstacleClass, x: number, y: number, building?: boolean) => void;
  feet?: Box[];
}

/** A hull on skirts (SPEC §5.5): it rides a cushion of air over water, ice, soft ground, and mines. */
export function skimming(b: BehemothState): boolean {
  return b.chassis.drive.kind === 'skirts';
}

/**
 * Everything a turned box of the machine is over: tiles it covers are crushed flat, and so are units
 * (but for those too big, which are rammed). On legs (`by.feet`), what it steps over passes under it
 * untouched, both ways, unless a foot comes down on it and it's small enough to crush, which costs
 * nothing (a mine still goes off under the foot).
 */
function crushUnder(w: World, box: Box, dt: number, by: Rammer): void {
  const ts = w.terrain.tileSize;
  const feet = by.feet;
  for (const [c, r] of tilesUnder(w.terrain, boxBounds(box))) {
    const rect = { x0: c * ts, y0: r * ts, x1: (c + 1) * ts, y1: (r + 1) * ts };
    if (!rectIntersectsBox(box, rect)) continue;
    const tile = w.terrain.tile(c, r);
    if (by.skims && tile?.mat === 'mine') continue;
    if (feet && tile && stepsOver(tile)) {
      if (footCrushes(w.terrain.obstacleAt(c, r)) && feet.some((f) => rectIntersectsBox(f, rect))) w.terrain.crush(c, r, w.events);
      continue;
    }
    const cls = w.terrain.crush(c, r, w.events);
    if (cls !== 'none') by.pay(cls, (c + 0.5) * ts, (r + 0.5) * ts, !!tile && RAM.breaker.materials.includes(tile.mat));
  }

  for (const e of w.enemies) {
    // An armored train's vehicles are `meetTrain`'s. A sapper team on the hull is out of the treads'
    // reach (SPEC §7.5), and so is a unit in the air (SPEC §7.7), and troops in a trench: the box, a
    // foot, skirts, and the trailer pass over them for nothing (SPEC §4.5 "Trenches").
    if (!e.alive || e.train || onHull(e) || aloft(e) || !circleIntersectsBox(box, e.x, e.y, e.def.radius * RAM.crushRadius) || inTrench(w, e)) continue;
    // Nor is a unit its kind says the box passes over (`passes`: a boat under a bridge, `underDeck`, sim/boat.ts).
    if (kindsOf(e.def).some((k) => k.passes?.(w, e, box))) continue;
    if (feet && e.def.obstacle !== 'heavy' && !e.def.ramDamage) {
      if (footCrushes(e.def.obstacle) && feet.some((f) => circleIntersectsBox(f, e.x, e.y, e.def.radius * RAM.crushRadius))) destroyEnemy(w, e, 'crushed');
      continue;
    }
    if (e.def.ramDamage) {
      ramBig(w, e, box, dt, by);
      continue;
    }
    // A unit its kind says costs nothing to run down (`spares`, asked through the kinds' table,
    // sim/unitKinds.ts: a bomb truck, whose bomb does the damage).
    if (kindsOf(e.def).some((k) => k.spares?.(w, e))) {
      destroyEnemy(w, e, 'crushed');
      continue;
    }
    by.pay(e.def.obstacle, e.x, e.y);
    destroyEnemy(w, e, 'crushed');
  }
}

/**
 * A unit too big to crush (SPEC §7 siege tank, `EnemyDef.ramDamage`): the first contact costs the
 * Behemoth a ram of the unit's class and deals the unit damage by impact speed, more with ram gear
 * (the gear "adds damage to whatever you hit", SPEC §4.2). A survivor slides off the prow, shoved
 * to the nearer side, and can't be rammed again until `RAM.again` has passed. The trailer rams the
 * same way, without the gear.
 */
function ramBig(w: World, e: Enemy, box: Box, dt: number, by: Rammer): void {
  const b = w.behemoth;
  if (!e.ai.ramIn) {
    const impact = b.vx / b.chassis.speed.cruise;
    const damage = e.def.ramDamage! * impact * (1 + RAM.gearDamage * by.gear);
    by.pay(e.def.obstacle, e.x, e.y);
    e.ai.ramIn = RAM.again;
    e.hp -= damage;
    if (e.hp <= 0) {
      destroyEnemy(w, e, 'crushed');
      return;
    }
  }
  const mid = box.y;
  // Off the nearer side, or (dead center) away from the field's nearer edge.
  const side = e.y !== mid ? Math.sign(e.y - mid) : mid < w.terrain.height / 2 ? 1 : -1;
  e.y = clamp(e.y + side * RAM.shove * dt, e.def.radius, w.terrain.height - e.def.radius);
  e.vy = side * RAM.shove * 0.25;
}

/**
 * The armored train (SPEC §T10), met before anything is crushed:
 * - a piece under way whose front reaches the hull on the track ahead of it (or the trailer in
 *   tow) runs into it (`trainStrikes`) and shoves it out of the way, toward the line's wide side;
 * - an engine and the railway gun are too big to crush, and so are their wrecks: the hull is
 *   deflected and slides along them as against rock, ramming one at first contact head-on
 *   (`ramDamage`, at the speed it closes; it's on rails, so it isn't shoved), scraping armor all
 *   the while; held at a wreck's face with nowhere to go, it grinds through after a while;
 * - every other car is a heavy obstacle, plowed through like any unit: destroyed, it wrecks where
 *   it is and parts the chain like any vehicle destroyed. A car's wreck is plowed the same way
 *   (`plowVehicle`).
 */
function meetTrain(w: World, dt: number, steer: -1 | 0 | 1): void {
  const tr = w.train;
  if (!tr) return;
  const b = w.behemoth;
  const wide = -w.terrain.lineSideAt(b.x);
  let contact = false;
  let shoved = false;
  for (const body of trainBodies(w)) {
    const v = body.vehicle;
    const was = !!v.touching;
    v.touching = false;
    const r = body.rect;
    const cx = (r.x0 + r.x1) / 2;
    const cy = (r.y0 + r.y1) / 2;
    // Struck, or still being shoved clear of the train's path after it. Only a hull ahead of its
    // nose is run into: the train outruns a cruise, and a hull it's merely passing scrapes along it.
    if (body.leading && r.x1 < b.x && body.speed >= b.vx && (strikes(w, body, 0) || (tr.shoving && strikes(w, body, TRAIN.collide.strike.clear)))) {
      if (tr.struck <= 0 && strikes(w, body, 0)) trainStrikes(w, body.index);
      tr.shoving = true;
      // Shoved ahead of its nose and off to the side, until it's clear.
      const fp = footprint(b);
      if (r.x1 > fp.x0 && r.y1 > fp.y0 && r.y0 < fp.y1) b.x += r.x1 - fp.x0;
      b.vy = wide * TRAIN.collide.strike.shove;
      shoved = true;
      contact = true;
      continue;
    }
    if (v.car.massive) {
      if (deflectOffBody(w, body, cx, cy, was, steer, wide, dt)) contact = true;
      continue;
    }
    if (!circleIntersectsBox(hullBox(b), v.x, v.y, ENEMIES[v.car.enemy].radius * RAM.crushRadius)) continue;
    if (body.unit) {
      applyObstacle(b, body.unit.def.obstacle, w.events, v.x, v.y);
      destroyEnemy(w, body.unit, 'crushed');
    } else {
      applyObstacle(b, ENEMIES[v.car.enemy].obstacle, w.events, v.x, v.y);
      plowVehicle(w, body.index);
    }
  }
  tr.shoving = shoved;
  // Clear of the train: drift on with the shove, but no faster than steering allows (as off rock).
  if (tr.contact && !contact) {
    const maxLat = lateralLimit(b);
    b.vy = clamp(b.vy, -maxLat, maxLat);
    b.ay = 0;
    // A drifting hull's nose comes round with the shove, so its course doesn't pull it back.
    if (b.nose !== undefined) b.nose = b.vy;
  }
  tr.contact = contact;
}

/**
 * A piece's front vehicle is into the hull, or into the trailer in tow. Its nose counts a little
 * ahead of it (`STRIKE_REACH`), so the hull it's shoving along ahead of it stays in contact, and
 * `pad` wider either side (to shove the hull well clear of its path).
 */
function strikes(w: World, body: TrainBody, pad: number): boolean {
  const b = w.behemoth;
  const r = { x0: body.rect.x0, x1: body.rect.x1 + STRIKE_REACH, y0: body.rect.y0 - pad, y1: body.rect.y1 + pad };
  if (rectIntersectsBox(hullBox(b), r)) return true;
  const t = hitched(b);
  return !!t && t.x + t.def.length / 2 > r.x0 && t.x - t.def.length / 2 < r.x1 && t.y + t.def.width / 2 > r.y0 && t.y - t.def.width / 2 < r.y1;
}

/**
 * Pushes the hull out of something on the train too big to crush, like rock (`deflectOffRock`),
 * along the shallower axis of their overlap under the ground box. Returns whether they touch.
 */
function deflectOffBody(w: World, body: TrainBody, cx: number, cy: number, was: boolean, steer: -1 | 0 | 1, wide: number, dt: number): boolean {
  const b = w.behemoth;
  const v = body.vehicle;
  const r = body.rect;
  const fp = groundFootprint(b);
  const ox = Math.min(fp.x1, r.x1) - Math.max(fp.x0, r.x0);
  const oy = Math.min(fp.y1, r.y1) - Math.max(fp.y0, r.y0);
  if (ox <= 0 || oy <= 0) {
    v.held = 0;
    return false;
  }
  v.touching = true;
  const cruise = b.chassis.speed.cruise;
  // It's moving: what counts is how fast the hull closes on it, or slides along it.
  const closing = Math.max(0, b.vx - body.speed) / cruise;
  const along = Math.max(Math.abs(b.vx - body.speed), Math.abs(b.vy)) / cruise;
  const scrape = DEFLECT.scrapePerSec * dt * along * (1 - ramRating(b));
  if (cx > b.x && (ox < oy || ox <= FACE_DEPTH)) {
    // Head-on into its end: held there, and slid off to one side (the way the player steers, or
    // the side the hull is already on).
    b.x -= ox;
    const at = { x: r.x0, y: clamp(b.y, r.y0, r.y1) };
    if (!was) {
      applyObstacle(b, 'heavy', w.events, at.x, at.y, closing);
      const e = body.unit;
      if (e?.def.ramDamage) {
        e.hp -= e.def.ramDamage * closing * (1 + RAM.gearDamage * ramRating(b));
        if (e.hp <= 0) destroyEnemy(w, e, 'crushed');
      }
    }
    const dir = steer !== 0 ? steer : Math.sign(b.y - cy) || wide;
    if (mobile(b)) b.vy = dir * Math.max(DEFLECT.minSlideSpeed, b.vx * DEFLECT.slideSpeedScale);
    damageTreads(b, damageFront(b, at.x, at.y, scrape, w.events), w.events, 'none');
    // A wreck that won't let the hull by: after a while it grinds through.
    v.held = (v.held ?? 0) + dt;
    if (!body.unit && body.speed === 0 && v.held >= TRAIN.collide.grind) plowVehicle(w, body.index);
    if (w.tick % 6 === 0) w.events.push({ type: 'scrape', x: at.x, y: at.y });
    return true;
  }
  v.held = 0;
  if (cx < b.x && ox < oy) {
    // Its end is against the hull's tail (it's catching up): it pushes the hull on ahead.
    b.x += ox;
    return true;
  }
  // Alongside: slide along it, losing any sideways speed into it.
  const away = cy < b.y ? 1 : -1;
  b.y += away * oy;
  if (b.vy * away < 0) b.vy = 0;
  const arc: ArmorArc = away > 0 ? 'left' : 'right';
  damageTreads(b, damageArmor(b, arc, scrape, 'none'), w.events, 'none');
  if (w.tick % 6 === 0) w.events.push({ type: 'scrape', x: clamp(b.x, r.x0, r.x1), y: away > 0 ? r.y1 : r.y0 });
  return true;
}

/**
 * Water (SPEC §4.5), measured under the ground box: the treads wear for every unit driven through
 * deep water (by distance, so a slow, crippled hull isn't worn down faster), and what the hull is
 * in (water, drifts, ice) is refreshed for the next step's speed cap and traction. Skirts skim it
 * all (SPEC §5.5): no cap, no wear, and full traction, wherever they are. Legs wade any water at
 * cruise with no wear, and step over drifts and dunes (`legGround`). Treads with the amphibious kit
 * take no wear from a river's water (its cap is `wadingCap`'s).
 */
function ford(w: World, dt: number): void {
  const b = w.behemoth;
  const wear = ((amphibious(b) ? b.wading.wear - b.wading.waterWear : b.wading.wear) / 100) * Math.hypot(b.vx, b.vy) * dt;
  if (wear > 0) damageTreads(b, wear, w.events, 'none');
  b.wading = skimming(b) ? SKIMMED : legged(b) ? legGround(w.terrain, groundFootprint(b)) : w.terrain.groundAt(groundFootprint(b));
}

/** What a skimming hull has under it, whatever the ground: nothing that holds it back. */
const SKIMMED: Underfoot = { cruise: 0, min: 0, wear: 0, shallows: 0, waterWear: 0, grip: 1, label: null };

/**
 * `impact`: how hard it's met, as a share of cruise speed (default the hull's own speed: the obstacle
 * stands still). The hull pays for the class its chassis treats it as (`classAs`, SPEC §4.2).
 */
export function applyObstacle(
  b: BehemothState,
  met: ObstacleClass,
  events: SimEvent[],
  x: number,
  y: number,
  impact = b.vx / b.chassis.speed.cruise,
  building = false,
): void {
  const cls = b.chassis.classAs?.[met] ?? met;
  if (cls === 'none') return;
  const def = OBSTACLE_CLASSES[cls];
  const ram = ramRating(b);
  b.vx *= 1 - def.speedDip * (1 - RAM.speedDipCut * ram);
  // A building met with the Breaker's blade: cheaper, and all of it the blade's (SPEC §4.2).
  const broken = building && breaksRock(b);
  const dmg = impact * (1 - ram) * (broken ? 1 - RAM.breaker.buildingCut : 1);
  // Ramming wears the plow, then the front plate on the side that struck; once they're gone, the
  // hull takes it as tread strain. A blade that still holds takes its share of the tread strain
  // too, and what it can't hold falls to the treads.
  const through = damageFront(b, x, y, def.armorDamage * dmg, events);
  const strain = def.treadDamage * dmg;
  const blade = strain * (broken ? 1 : plowTreadShare(b));
  damageTreads(b, strain - blade + wearPlow(b, blade, events, 'none') + through, events, 'none');
  if (cls !== 'trivial' && cls !== 'soft') events.push({ type: 'collision', obstacle: cls, x, y });
}

/**
 * What an obstacle costs when it's the trailer that meets it (SPEC §5.5): the same class, at the
 * same impact speed, with no ram gear back there. The trailer takes the class's armor and tread
 * wear together (its armor first, then the frame or a module), and the tow drags the hull's speed
 * down by the full dip.
 */
function trailerObstacle(w: World, cls: ObstacleClass, x: number, y: number): void {
  const b = w.behemoth;
  const t = hitched(b);
  if (!t || cls === 'none') return;
  const def = OBSTACLE_CLASSES[cls];
  const impact = b.vx / b.chassis.speed.cruise;
  b.vx *= 1 - def.speedDip;
  wearTrailer(b, t, (def.armorDamage + def.treadDamage) * impact, w.rng, w.events, 'none');
  if (cls !== 'trivial' && cls !== 'soft') w.events.push({ type: 'collision', obstacle: cls, x, y, trailer: true });
}

/** Off-center distance (hull units) within which a nose contact counts as dead center. */
const DEAD_CENTER = 0.5;

/**
 * Damage from a contact at the nose (x, y): a plow takes it first, and what it can't take goes to
 * the front armor half on the side of the centerline it struck (both evenly when it's dead
 * center). Returns what gets through. Ramming and scraping are no kind of damage an armor changes (none).
 */
function damageFront(b: BehemothState, x: number, y: number, amount: number, events: SimEvent[]): number {
  const left = wearPlow(b, amount, events, 'none');
  const side = hullSide(b, x, y);
  if (Math.abs(side) > DEAD_CENTER) return damageArmor(b, frontHalf(side), left, 'none');
  return damageArmor(b, 'frontLeft', left / 2, 'none') + damageArmor(b, 'frontRight', left / 2, 'none');
}

/** How far ahead of a train's nose (units) a hull it's shoving still counts as struck. */
const STRIKE_REACH = 2;

/** Forward overlap (units) up to which a rock tile at the nose counts as the face: over a tick of travel. */
const FACE_DEPTH = 2;

/** Grid cells overlapped by a rect, clipped to the field. */
function tilesUnder(t: Terrain, fp: Rect): [number, number][] {
  const ts = t.tileSize;
  const out: [number, number][] = [];
  const c0 = Math.floor(fp.x0 / ts);
  const c1 = Math.floor((fp.x1 - 0.001) / ts);
  const r0 = Math.max(0, Math.floor(fp.y0 / ts));
  const r1 = Math.min(t.rows - 1, Math.floor((fp.y1 - 0.001) / ts));
  for (let c = c0; c <= c1; c++) for (let r = r0; r <= r1; r++) out.push([c, r]);
  return out;
}

/**
 * Immovable terrain (SPEC §4.2): the Behemoth is pushed out of any rock it overlaps along the
 * shallower axis. A side contact slides it along the rock. A head-on contact holds it against the
 * face and shoves it sideways (its forward momentum turned into a slide) until it clears, scraping
 * armor the whole time. It never stops for good: boxed in both ways, it grinds through the face.
 *
 * A plow with the Breaker upgrade (`breaksRock`) changes the head-on case: each rock tile the nose
 * reaches is broken and flattened at a price (`OBSTACLE_CLASSES.rock`, the blade first), and the
 * hull drives on through the gap it cuts. Rock met from the side still slides it along, and once
 * the blade is spent the next tile deflects it as before.
 */
function deflectOffRock(w: World, dt: number, steer: -1 | 0 | 1): void {
  const b = w.behemoth;
  const t = w.terrain;
  const ts = t.tileSize;
  const d = b.deflect;
  let breaker = breaksRock(b);
  const faceCols = new Set<number>();
  // Where the nose is held at the face (its x), if it is.
  let faceX: number | null = null;
  let side: { arc: ArmorArc; x: number; y: number } | null = null;

  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const [c, r] of tilesUnder(t, groundFootprint(b))) {
      if (t.obstacleAt(c, r) !== 'immovable') continue;
      const fp = groundFootprint(b);
      const tx = c * ts;
      const ty = r * ts;
      const ox = Math.min(fp.x1, tx + ts) - Math.max(fp.x0, tx);
      const oy = Math.min(fp.y1, ty + ts) - Math.max(fp.y0, ty);
      if (ox <= 0 || oy <= 0) continue;
      // A tile at the nose that the hull has only just reached is part of the face, even if it came
      // in from the side while sliding along the face.
      const head = tx + ts / 2 > b.x && (ox < oy || ox <= FACE_DEPTH);
      if (head && breaker && t.smash(c, r, w.events)) {
        // Broken, at the middle of what the nose covers of it (which picks the front armor half).
        applyObstacle(b, 'rock', w.events, tx, (Math.max(fp.y0, ty) + Math.min(fp.y1, ty + ts)) / 2);
        // The blade may have spent itself on that one: the next tile turns the hull aside.
        breaker = breaksRock(b);
        continue;
      }
      pushed = true;
      if (head) {
        // Head-on: held at the face. This only undoes this tick's advance; it never reverses.
        b.x -= ox;
        faceCols.add(c);
        faceX = fp.x1 - ox;
      } else {
        // Alongside: slide along it, losing any sideways speed into it.
        const away = ty + ts / 2 < b.y ? 1 : -1;
        b.y += away * oy;
        if (b.vy * away < 0) b.vy = 0;
        side = { arc: away > 0 ? 'left' : 'right', x: clamp(tx + ts / 2, fp.x0, fp.x1), y: away > 0 ? fp.y0 + oy : fp.y1 - oy };
      }
    }
    if (!pushed) break;
  }

  const facePoint = faceX === null ? null : faceContact(t, faceCols, groundFootprint(b), faceX);
  if (facePoint) {
    if (d.dir === 0) {
      applyObstacle(b, 'immovable', w.events, facePoint.x, facePoint.y);
      d.flips = 0;
      d.dir = slideDirection(w, faceCols, steer);
    }
    // Blocked the way it's sliding (rock alongside on that side, or the field edge): go the other way.
    const halfW = hullWidth(b) / 2;
    const blocked =
      d.dir < 0 ? side?.arc === 'left' || b.y <= halfW + 0.5 : side?.arc === 'right' || b.y >= t.height - halfW - 0.5;
    if (blocked) {
      d.dir = d.dir < 0 ? 1 : -1;
      d.flips++;
    }
    if (d.dir === 0 || d.flips >= 2) {
      // Boxed in both ways: grind through the face instead (nothing stops the Behemoth for good).
      const fp = groundFootprint(b);
      for (const [c, r] of tilesUnder(t, { ...fp, x1: fp.x1 + 1 })) if (faceCols.has(c)) t.crumble(c, r, w.events);
      d.flips = 0;
    } else if (mobile(b)) {
      b.vy = d.dir * Math.max(DEFLECT.minSlideSpeed, b.vx * DEFLECT.slideSpeedScale);
    }
  } else if (d.dir !== 0) {
    // Clear of the face: keep drifting with the shove, but no faster than steering allows, and with
    // no sideways pull left over from easing out of the shove (it would carry it back onto the face).
    d.dir = 0;
    const maxLat = lateralLimit(b);
    b.vy = clamp(b.vy, -maxLat, maxLat);
    b.ay = 0;
    // A drifting hull's nose comes round with the shove, so its course doesn't pull it back onto the face.
    if (b.nose !== undefined) b.nose = b.vy;
  }

  const contact = facePoint ?? side;
  d.spark = Math.max(0, d.spark - dt);
  if (!contact) return;
  // Scraping: armor ground off the contact side (at the face, the half it's on); once it's gone,
  // the tread pods take it.
  const speed = Math.max(b.vx, Math.abs(b.vy)) / b.chassis.speed.cruise;
  const scrape = DEFLECT.scrapePerSec * dt * speed * (1 - ramRating(b));
  const through = facePoint ? damageFront(b, facePoint.x, facePoint.y, scrape, w.events) : damageArmor(b, side!.arc, scrape, 'none');
  damageTreads(b, through, w.events, 'none');
  if (d.spark === 0) {
    d.spark = DEFLECT.sparkInterval;
    w.events.push({ type: 'scrape', x: contact.x, y: contact.y });
  }
}

/**
 * Where the nose meets a rock face: at `x`, across the middle of the rock it covers (which picks
 * the front armor half). Measured over every rock tile at the nose, since the first one pushed back
 * stops the rest from overlapping.
 */
function faceContact(t: Terrain, faceCols: Set<number>, fp: Rect, x: number): { x: number; y: number } {
  const ts = t.tileSize;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const [c, r] of tilesUnder(t, { ...fp, x1: fp.x1 + 1 })) {
    if (!faceCols.has(c) || t.obstacleAt(c, r) !== 'immovable') continue;
    y0 = Math.min(y0, Math.max(fp.y0, r * ts));
    y1 = Math.max(y1, Math.min(fp.y1, (r + 1) * ts));
  }
  return { x, y: y0 <= y1 ? (y0 + y1) / 2 : (fp.y0 + fp.y1) / 2 };
}

/**
 * Which way to slide off a rock face, chosen once at contact: the way the player is steering, or
 * else toward the nearer end of the face, as long as there's room for the hull between that end
 * and the field edge; 0 if there's no room either way. (Steering can't flip it mid-slide:
 * steering into rock alongside would make it flip-flop in place.)
 */
function slideDirection(w: World, faceCols: Set<number>, steer: -1 | 0 | 1): -1 | 0 | 1 {
  const b = w.behemoth;
  const t = w.terrain;
  const ts = t.tileSize;
  const fp = groundFootprint(b);
  const rock = (c: number, r: number) => t.obstacleAt(c, r) === 'immovable';
  let top = Infinity;
  let bottom = -Infinity;
  for (const [c, r] of tilesUnder(t, { ...fp, x1: fp.x1 + 1 })) {
    if (!faceCols.has(c) || !rock(c, r)) continue;
    let a = r;
    while (a > 0 && rock(c, a - 1)) a--;
    let z = r;
    while (z < t.rows - 1 && rock(c, z + 1)) z++;
    top = Math.min(top, a * ts);
    bottom = Math.max(bottom, (z + 1) * ts);
  }
  // Room for the hull: it keeps its full half-width off the field edge, but only its ground box
  // has to clear the rock.
  const width = (hullWidth(b) * (1 + b.chassis.ground.width)) / 2;
  const up = top >= width ? fp.y1 - top : Infinity;
  const down = t.height - bottom >= width ? bottom - fp.y0 : Infinity;
  if (up === Infinity && down === Infinity) return 0;
  if (steer !== 0 && (steer < 0 ? up : down) < Infinity) return steer;
  if (up === down) return b.y < t.height / 2 ? 1 : -1;
  return up < down ? -1 : 1;
}
