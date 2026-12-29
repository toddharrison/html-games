import { BARRAGE, CONCEALMENT, SWARM, TRENCH } from '../content/tuning';
import type { BeamSpec, DamageKind, ProjectileSpec, RoundSpec, ShellSpec, TargetClass, WeaponDef } from '../content/weapons';
import { applyHit, hitArc, hitched, hullBox, inTrailer } from './behemoth';
import { aloft, onHull, reachedBy, sealed, type Enemy, type Projectile, type Reach } from './entities';
import type { KillCause } from './events';
import { blastDrones, burstOnDrones, damageDrone, droneAt } from './drones';
import { breakLock, destroyEnemy, hitFacing } from './enemies';
import { frameRight } from './frame';
import { closestInBox, pointInBox, rotateToward } from './math';
import { fireBurst, igniteAt, igniteBlast, ignitesOf } from './fire';
import { spawnPool } from './pools';
import { legged } from './strider';
import { shieldShare, shootCharge } from './sappers';
import { hitTrailer, hullBlast, mineAt, trailerMineAt, triggerMine } from './trailer';
import { trialKill } from './trials';
import { inTrench } from './trenches';
import { hitDeck } from './apc';
import { anyKind, firstHook, kindsOf } from './unitKinds';
import type { World } from './world';

/**
 * Projectile flight and detonation. Kinds (SPEC §13.1 reusable pieces):
 * - shell: flies straight, bursts at the aim distance or on the first thing it hits; a lobbed
 *   shell arcs over everything and bursts only at the aim distance (indirect fire)
 * - bullet: flies straight, hits the first unit or cover in its path, fizzles at max range
 * - missile: homes on its locked target (or flies to the aim point) and bursts on contact
 * Beams (lasers) don't fly: `fireBeam` resolves them the moment they fire.
 */

/** Max distance moved per collision substep, so fast rounds can't tunnel past small targets. */
const SUBSTEP = 4;
/** A missile without a live target bursts this close to its destination. */
const MISSILE_ARRIVE = 5;
/** How big an enemy missile the ECM sent wide looks and sounds as it goes off (it has no blast). */
const ECM_BURST = 8;

/** The projectile a weapon fires. Point defense and lasers fire none, so this throws for them. */
export function roundSpec(weapon: WeaponDef): ProjectileSpec {
  const spec = weapon.projectile;
  if (spec.kind !== 'shell' && spec.kind !== 'bullet' && spec.kind !== 'missile') throw new Error(`${weapon.id} fires no projectiles`);
  return spec;
}

/** What a weapon fires that does damage: a projectile, a beam, or a flame. Throws for point defense and EMP. */
export function shotSpec(weapon: WeaponDef): RoundSpec {
  const spec = weapon.projectile;
  if (spec.kind === 'intercept' || spec.kind === 'pulse') throw new Error(`${weapon.id} fires no rounds`);
  return spec;
}

export function roundRange(spec: RoundSpec): number {
  return spec.kind === 'shell' ? spec.maxRange : spec.range;
}

/** How hard a round hits a target class (SPEC §6 "best against"; 1 = normal). */
export function damageMultiplier(spec: RoundSpec, cls: TargetClass): number {
  return spec.vs?.[cls] ?? 1;
}

/** How finely a beam is traced for cover and mines. */
const BEAM_STEP = 2;
/** A beam hits a unit whose body comes this close to its line. */
const BEAM_WIDTH = 1;

/**
 * A player laser (SPEC §6): hits the first unit, armed mine, or cover along its line, out to its
 * range, all at once (a tall hull's passes low cover, SPEC §5.5). Returns where the beam ended and
 * whether it struck something.
 */
export function fireBeam(w: World, weapon: WeaponDef, x: number, y: number, angle: number): { x: number; y: number; hit: boolean } {
  const spec = weapon.projectile as BeamSpec;
  const dx = Math.cos(angle);
  const dy = Math.sin(angle);

  // A shield car's plate stops it short (asked of the kinds' table: `stops`, sim/unitKinds.ts).
  const plate = anyKind('stops')?.(w, x, y, x + dx * spec.range, y + dy * spec.range) ?? null;
  // The nearest unit the line passes through.
  let reach = plate === null ? spec.range : plate * spec.range;
  let target: Enemy | null = null;
  for (const e of w.enemies) {
    if (!e.alive || sealed(e)) continue;
    const along = (e.x - x) * dx + (e.y - y) * dy;
    const across = Math.abs(-(e.x - x) * dy + (e.y - y) * dx);
    const r = e.def.radius + BEAM_WIDTH;
    if (across > r) continue;
    const t = Math.max(0, along - Math.sqrt(r * r - across * across));
    if (t < reach && along > 0) {
      reach = t;
      target = e;
    }
  }

  // Cover or a mine before it stops the beam.
  const over = legged(w.behemoth);
  for (let d = 0; d < reach; d += BEAM_STEP) {
    const px = x + dx * d;
    const py = y + dy * d;
    if (py < -8 || py > w.terrain.height + 8) return { x: px, y: py, hit: false };
    const mine = mineAt(w, px, py);
    if (mine) {
      triggerMine(mine);
      return { x: px, y: py, hit: true };
    }
    if (w.terrain.blocksShotAt(px, py, over)) {
      const ts = w.terrain.tileSize;
      w.terrain.damage(Math.floor(px / ts), Math.floor(py / ts), spec.tileDamage, w.events);
      igniteAt(w, px, py, ignitesOf(spec));
      return { x: px, y: py, hit: true };
    }
  }
  const end = { x: x + dx * reach, y: y + dy * reach };
  if (!target) {
    if (plate !== null) w.events.push({ type: 'shieldBlock', x: end.x, y: end.y });
    return { ...end, hit: plate !== null };
  }
  // On an APC its riders take their share (SPEC §7.10).
  hitDeck(w, target, spec, spec.damage);
  damageEnemy(w, target, spec, spec.damage, { dx, dy, ...end });
  // It can light what burns where it strikes (a unit among the trees).
  igniteAt(w, target.x, target.y, ignitesOf(spec));
  return { ...end, hit: true };
}

export function stepProjectiles(w: World, dt: number): void {
  for (const p of w.projectiles) {
    if (!p.alive) continue;
    if (p.kind === 'missile') steerMissile(w, p, dt);
    const speed = Math.hypot(p.vx, p.vy);
    const n = Math.max(1, Math.ceil((speed * dt) / SUBSTEP));
    const sdt = dt / n;
    for (let i = 0; i < n && p.alive; i++) {
      p.x += p.vx * sdt;
      p.y += p.vy * sdt;
      p.traveled += speed * sdt;
      if (p.owner === 'player') stepPlayerRound(w, p, sdt);
      else stepEnemyRound(w, p);
    }
  }
}

function steerMissile(w: World, p: Projectile, dt: number): void {
  const spec = roundSpec(p.weapon);
  if (spec.kind !== 'missile') return;
  if (p.owner === 'player') {
    // A team that has got onto the hull, climbing or aboard, is out of a missile's reach (SPEC §7.5),
    // and so is a unit that has gone up into the air (SPEC §7.7): the lock is lost.
    let t = p.targetId === null ? undefined : w.enemies.find((e) => e.id === p.targetId && e.alive && !onHull(e) && !aloft(e));
    // A swarm missile whose target is gone turns onto the nearest unit in view, if one's close.
    if (!t && p.targetId !== null && spec.swarm) t = swarmRetarget(w, p) ?? undefined;
    if (t && jam(w, p, t)) t = undefined;
    if (t) {
      p.targetId = t.id;
      p.tx = t.x;
      p.ty = t.y;
    } else {
      p.targetId = null;
    }
  } else if (!w.behemoth.destroyed && p.ecm !== 'fooled') {
    // Enemy missiles home on the hull, unless the ECM suite has talked one out of it (`sim/ecm.ts`).
    p.tx = w.behemoth.x;
    p.ty = w.behemoth.y;
  }
  const heading = rotateToward(Math.atan2(p.vy, p.vx), Math.atan2(p.ty - p.y, p.tx - p.x), spec.turnRate * (p.turn ?? 1) * dt);
  p.vx = Math.cos(heading) * spec.speed;
  p.vy = Math.sin(heading) * spec.speed;
}

/**
 * ECM (`EnemyDef.ecm`): a locked player missile within a jammer's `range` loses its lock, its aim
 * thrown `scatter` off where its target was; it flies on to that spot. Returns whether it was jammed.
 */
function jam(w: World, p: Projectile, t: Enemy): boolean {
  const e = jammerAt(w, p.x, p.y);
  if (!e) return false;
  const ecm = e.def.ecm!;
  const a = w.rng.range(0, Math.PI * 2);
  const r = w.rng.range(ecm.scatter[0], ecm.scatter[1]);
  p.targetId = null;
  p.tx = t.x + Math.cos(a) * r;
  p.ty = t.y + Math.sin(a) * r;
  w.events.push({ type: 'jammed', x0: e.x, y0: e.y, x: p.x, y: p.y });
  return true;
}

/**
 * The jammer that turns a locked missile at (x, y) (`jam`): the first live unit with `ecm` within its
 * `range`, stunned or not, on screen or not; else null. A pure read, so the art can ask which units
 * a missile would be turned away from (render/views/radarView.ts, the jammer's mark).
 */
export function jammerAt(w: World, x: number, y: number): Enemy | null {
  return w.enemies.find((e) => !!e.def.ecm && e.alive && Math.hypot(e.x - x, e.y - y) <= e.def.ecm.range) ?? null;
}

/** The nearest unit in view within `SWARM.retarget` of a swarm missile, or null. */
function swarmRetarget(w: World, p: Projectile): Enemy | null {
  let best: Enemy | null = null;
  let bestD = SWARM.retarget;
  for (const e of w.enemies) {
    if (!e.alive || e.hidden || sealed(e) || e.x < w.frame.left || e.x > frameRight(w.frame)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y);
    if (d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

/** True if the round has gone its full distance (or, for a missile, reached an empty destination). */
function spent(p: Projectile): boolean {
  if (p.traveled >= p.fuse) return true;
  return p.kind === 'missile' && p.targetId === null && Math.hypot(p.tx - p.x, p.ty - p.y) <= MISSILE_ARRIVE;
}

function stepPlayerRound(w: World, p: Projectile, dt: number): void {
  const spec = roundSpec(p.weapon);
  if (spec.kind === 'shell' && spec.lobbed) {
    if (spent(p) || outOfField(w, p)) detonate(w, p);
    return;
  }
  // A shield car's plate in its way (`sim/shield.ts`, asked of the kinds' table: `stops`): it stops there. Lobbed shells went over.
  const stop = anyKind('stops')?.(w, p.x - p.vx * dt, p.y - p.vy * dt, p.x, p.y) ?? null;
  if (stop !== null) {
    p.x -= p.vx * dt * (1 - stop);
    p.y -= p.vy * dt * (1 - stop);
    w.events.push({ type: 'shieldBlock', x: p.x, y: p.y });
    if (spec.kind === 'bullet') p.alive = false;
    else detonate(w, p);
    return;
  }
  for (const e of w.enemies) {
    // Rounds pass over a shut trapdoor, a sapper team on the hull, and a unit in the air; a hunter
    // drone's hits one aboard and one in the air (SPEC §7.5, §7.7).
    if (e.alive && (!sealed(e) || (p.hunter && reachedBy(e, 'hunter'))) && Math.hypot(e.x - p.x, e.y - p.y) <= e.def.radius + 1.5) {
      if (spec.kind === 'bullet') {
        p.alive = false;
        const armor = e.def.facing ? hitFacing(e, p.vx, p.vy) : undefined;
        // A sapper team's shield bearer, between it and the hull, takes small arms from the hull's side (SPEC §7.5): they ring off him.
        const shield = shieldShare(w, e, p);
        hitDeck(w, e, spec, spec.damage);
        damageEnemy(w, e, spec, spec.damage * shield, direct(p), 'shot', p.hunter ? 'hunter' : undefined);
        w.events.push(shield < 1 ? { type: 'shieldBlock', x: p.x, y: p.y } : { type: 'impact', x: p.x, y: p.y, armor });
      } else {
        detonate(w, p, e);
      }
      return;
    }
  }
  // An armed mine (a jettisoned trailer) goes up when a round hits it.
  const mine = mineAt(w, p.x, p.y);
  if (mine) {
    triggerMine(mine);
    if (spec.kind === 'bullet') {
      p.alive = false;
      w.events.push({ type: 'impact', x: p.x, y: p.y });
    } else {
      detonate(w, p);
    }
    return;
  }
  // A tall hull's rounds fly over low cover (SPEC §5.5).
  if (w.terrain.blocksShotAt(p.x, p.y, legged(w.behemoth))) {
    if (spec.kind === 'bullet') hitCover(w, p, spec.tileDamage);
    else detonate(w, p);
    return;
  }
  if (spent(p) || outOfField(w, p)) {
    if (spec.kind === 'bullet') {
      p.alive = false;
      // An auto shot fallen short (`FIRE_CONTROL.short`) kicks up the ground where it ends, so the miss shows.
      if (p.short && spent(p)) w.events.push({ type: 'groundHit', x: p.x, y: p.y });
    } else detonate(w, p);
  }
}

function stepEnemyRound(w: World, p: Projectile): void {
  const b = w.behemoth;
  const spec = roundSpec(p.weapon);
  // Artillery arcs over everything and comes down where it was laid.
  if (spec.kind === 'shell' && spec.lobbed) {
    if (spent(p)) shellBurst(w, p, spec);
    else if (outOfField(w, p)) p.alive = false;
    return;
  }
  // A repair drone in the way takes the round (they hover over the tread pods).
  const drone = droneAt(w, p.x, p.y);
  if (drone) {
    damageDrone(w, drone, spec.damage);
    p.alive = false;
    w.events.push({ type: 'impact', x: p.x, y: p.y });
    return;
  }
  // The trailer is a target of its own: a round that reaches it first (fire from behind) hits it.
  const t = b.destroyed ? null : hitched(b);
  if (t && inTrailer(t, p.x, p.y)) {
    hitTrailer(b, t, spec.damage, w.rng, w.events, p.x, p.y, p.weapon.damageKind);
    p.alive = false;
    burstOn(w, p, spec);
    return;
  }
  if (!b.destroyed && pointInBox(hullBox(b), p.x, p.y)) {
    applyHit(b, hitArc(b, -p.vx, -p.vy, p.x, p.y), spec.damage, w.rng, w.events, p.x, p.y, p.weapon.damageKind, spec.strike, p.weapon.caughtByReactive);
    p.alive = false;
    burstOn(w, p, spec);
    return;
  }
  // Enemy fire sets off a jettisoned trailer, never a sapper team's own charge.
  const mine = trailerMineAt(w, p.x, p.y);
  if (mine) {
    triggerMine(mine);
    w.events.push({ type: 'impact', x: p.x, y: p.y });
    p.alive = false;
    return;
  }
  // Fired at a hull that stands tall, it goes over low cover (SPEC §5.5).
  if (w.terrain.blocksShotAt(p.x, p.y, legged(b)) && !inShelter(w, p)) {
    hitCover(w, p, spec.tileDamage, false);
    return;
  }
  if (spent(p) || outOfField(w, p)) {
    // One the ECM sent wide goes off where it was sent: a burst to see and hear, with no blast to it.
    w.events.push(p.ecm === 'fooled' && spent(p) ? { type: 'explosion', x: p.x, y: p.y, radius: ECM_BURST } : { type: 'impact', x: p.x, y: p.y });
    p.alive = false;
  }
}

/** An enemy round with a blast, going off on the hull or the trailer: the burst shows, and catches the combat drones near it. */
function burstOn(w: World, p: Projectile, spec: ProjectileSpec): void {
  if (spec.kind === 'bullet' || spec.blastRadius <= 0) return;
  w.events.push({ type: 'explosion', x: p.x, y: p.y, radius: spec.blastRadius });
  burstOnDrones(w, p.x, p.y, spec.blastRadius, spec.damage);
}

/**
 * An enemy shell coming down (SPEC §7 artillery): the burst catches the Behemoth (on the armor
 * facing the way the shell came, falling off over its radius), the trailer, the enemy's own units
 * (at `BARRAGE.friendlyFire`), mines, and the ground.
 */
function shellBurst(w: World, p: Projectile, spec: ShellSpec): void {
  p.alive = false;
  const r = spec.blastRadius;
  const b = w.behemoth;
  w.events.push({ type: 'explosion', x: p.x, y: p.y, radius: r });
  if (!b.destroyed) {
    const at = closestInBox(hullBox(b), p.x, p.y);
    const d = Math.hypot(p.x - at.x, p.y - at.y);
    if (d <= r) {
      applyHit(b, hitArc(b, -p.vx, -p.vy, at.x, at.y), spec.damage * (1 - (0.5 * d) / r), w.rng, w.events, at.x, at.y, p.weapon.damageKind, spec.strike, p.weapon.caughtByReactive);
    }
    const t = hitched(b);
    const dt = t ? Math.max(0, Math.hypot(p.x - t.x, p.y - t.y) - t.def.width / 2) : Infinity;
    if (t && dt <= r) hitTrailer(b, t, spec.damage * (1 - (0.5 * dt) / r), w.rng, w.events, p.x, p.y, p.weapon.damageKind);
  }
  burstOnDrones(w, p.x, p.y, r, spec.damage);
  for (const m of w.mines) if (Math.hypot(m.x - p.x, m.y - p.y) <= r + m.radius) triggerMine(m);
  for (const e of w.enemies) {
    if (!e.alive) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.def.radius;
    if (d < r) damageEnemy(w, e, spec, spec.damage * BARRAGE.friendlyFire * (1 - (0.5 * Math.max(0, d)) / r), 'top', 'friendly');
  }
  // A city's railway gun's shell (its own weapon, `CityGun.weapon`) spares the bridges.
  burstTerrain(w, p.x, p.y, r, spec.tileDamage, false, p.weapon === w.cityGun?.weapon);
}

/** A burst's damage to the tiles around it, falling off to half at its edge. `credit`: knocked-down tiles pay salvage. `spareSpans`: bridges take none. */
function burstTerrain(w: World, x: number, y: number, r: number, tileDamage: number, credit: boolean, spareSpans = false): void {
  const ts = w.terrain.tileSize;
  const reach = r + ts * 0.5;
  for (let c = Math.floor((x - r) / ts); c <= Math.floor((x + r) / ts); c++) {
    for (let row = Math.floor((y - r) / ts); row <= Math.floor((y + r) / ts); row++) {
      const d = Math.hypot((c + 0.5) * ts - x, (row + 0.5) * ts - y);
      if (d < reach) w.terrain.damage(c, row, tileDamage * (1 - 0.5 * (d / reach)), w.events, credit, spareSpans);
    }
  }
}

/** A round fired out of a building passes through that building's own walls. */
function inShelter(w: World, p: Projectile): boolean {
  if (!p.shelter) return false;
  const ts = w.terrain.tileSize;
  return Math.floor(p.x / ts) === p.shelter.col && Math.floor(p.y / ts) === p.shelter.row;
}

/** `credit`: knocking the tile down pays salvage (the player's rounds, not the enemy's). */
function hitCover(w: World, p: Projectile, tileDamage: number, credit = true): void {
  const ts = w.terrain.tileSize;
  w.terrain.damage(Math.floor(p.x / ts), Math.floor(p.y / ts), tileDamage, w.events, credit);
  igniteAt(w, p.x, p.y, ignitesOf(roundSpec(p.weapon)));
  w.events.push({ type: 'impact', x: p.x, y: p.y });
  p.alive = false;
}

function outOfField(w: World, p: Projectile): boolean {
  return p.y < -8 || p.y > w.terrain.height + 8;
}

/** Burst: full damage to a direct-hit target, falling-off splash to units and terrain. */
function detonate(w: World, p: Projectile, target?: Enemy): void {
  p.alive = false;
  const spec = roundSpec(p.weapon);
  if (spec.kind === 'bullet') return;
  const r = spec.blastRadius;
  // A round with no blast on an APC: its riders take their share (one with a blast catches them in it, below).
  if (target && r <= 0) hitDeck(w, target, spec, spec.damage);
  if (target) damageEnemy(w, target, spec, spec.damage, direct(p));

  if (r <= 0) {
    w.events.push({ type: 'impact', x: p.x, y: p.y });
    return;
  }
  const pool = spec.kind === 'shell' ? spec.pool : undefined;
  const fire = spec.kind === 'shell' ? spec.incendiary : undefined;
  const own = spec.kind === 'shell' && spec.hitsOwn === true;
  const ev = { type: 'explosion', x: p.x, y: p.y, radius: r } as const;
  w.events.push(pool ? { ...ev, plasma: true } : fire ? { ...ev, fire: true } : own ? { ...ev, huge: true } : ev);
  if (spec.kind === 'shell' && spec.pool) spawnPool(w, p.x, p.y, spec, spec.pool);
  if (fire) fireBurst(w, p.x, p.y, r, fire, undefined, spec);
  for (const m of w.mines) if (Math.hypot(m.x - p.x, m.y - p.y) <= r + m.radius) triggerMine(m);
  for (const c of w.charges) if (Math.hypot(c.x - p.x, c.y - p.y) <= r + c.body) shootCharge(c);

  // A lobbed shell comes down on top of whatever it catches.
  const from = spec.kind === 'shell' && spec.lobbed ? 'top' : 'blast';
  for (const e of w.enemies) {
    if (!e.alive || e === target) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.def.radius;
    if (d < r) damageEnemy(w, e, spec, spec.damage * (1 - (0.5 * Math.max(0, d)) / r), from);
  }

  burstTerrain(w, p.x, p.y, r, spec.tileDamage, true);
  // An explosive round can start a fire in what's left standing (SPEC §6 "Fire"); a fireball already has.
  if (!fire) igniteBlast(w, p.x, p.y, r, ignitesOf(spec));
  if (own) ownBlast(w, p.x, p.y, r, spec.damage, p.weapon.damageKind);
}

/**
 * A blast that spares nothing of the Behemoth's own (`ShellSpec.hitsOwn`, the BFR): the hull and the
 * trailer take it as from any blast that reaches them (full at the middle, half at the edge, by the
 * distance to their footprint), and every drone in it is lost.
 */
function ownBlast(w: World, x: number, y: number, r: number, damage: number, kind: DamageKind): void {
  const b = w.behemoth;
  if (!b.destroyed) {
    hullBlast(w, x, y, r, damage, kind, 0.5);
    const t = hitched(b);
    const d = t ? Math.max(0, Math.hypot(x - t.x, y - t.y) - t.def.width / 2) : Infinity;
    if (t && d < r) hitTrailer(b, t, damage * (1 - (0.5 * d) / r), w.rng, w.events, x, y, kind);
  }
  blastDrones(w, x, y, r, damage);
}

/**
 * Share of the damage a unit avoids where it stands: troops on foot use cover (SPEC §4.5). Troops
 * riding a train car have its parapet, whatever ground the train is passing over; troops riding an APC, nothing.
 * In a trench (`inTrench`, SPEC §4.5 "Trenches") a direct hit (`from` a direction, or not given) loses
 * `TRENCH.protection` and a burst's `TRENCH.blast`; a shell from above, fire, and the rest of what
 * comes as splash lose nothing: they are the answer to one.
 */
export function coverProtection(w: World, e: Enemy, from?: HitFrom): number {
  if (inTrench(w, e)) return from === 'blast' ? TRENCH.blast : typeof from === 'string' ? 0 : TRENCH.protection;
  if (e.ai.riding) return e.ai.parapet ?? 0;
  // On an APC's deck there is none (SPEC §7.10).
  if (e.ai.carrier !== undefined) return 0;
  // On the hull's side or its deck there is no cover, whatever ground it is passing over; nor in the air.
  if (onHull(e) || aloft(e)) return 0;
  return e.def.mobility === 'foot' ? w.terrain.protectionAt(e.x, e.y) : 0;
}

/**
 * How a hit reached a unit: a direct hit by a round traveling (dx, dy), striking at (x, y); a burst
 * that is not a lobbed shell's (`'blast'`: a shell, a rocket, a missile going off near it); splash
 * that is no blast (`'splash'`: fire, a burning pool, the laser tower's rake, an arc's leap, a hit
 * through an APC's deck); or from above (`'top'`: a lobbed shell, a bolt). Only a trench tells a
 * blast from splash (`coverProtection`); everything else takes them alike.
 */
export type HitFrom = { dx: number; dy: number; x: number; y: number } | 'blast' | 'splash' | 'top';

/** A projectile's direct hit, from the way it's flying. */
function direct(p: Projectile): HitFrom {
  return { dx: p.vx, dy: p.vy, x: p.x, y: p.y };
}

/**
 * Facing armor (SPEC §7): a vehicle's multiplier for the side the hit lands on. Splash and a blast count as
 * a flank hit and a top hit as a rear one. A direct hit on a flank or the rear throws its own
 * spark (`facingHit`), so players learn to go for them. A unit the same on every face
 * (`EnemyDef.allRound`, the Hedgehog) takes every hit, splash and top too, as a direct hit on its front.
 */
export function facingMultiplier(w: World, e: Enemy, spec: RoundSpec, from: HitFrom): number {
  const armor = e.def.facing;
  if (!armor) return 1;
  if ((from === 'splash' || from === 'blast') && !e.def.allRound) return armor.flank;
  if (from === 'top' && !e.def.allRound) return armor.rear;
  const facing = typeof from === 'string' ? 'front' : hitFacing(e, from.dx, from.dy);
  if (facing !== 'front' && typeof from !== 'string') w.events.push({ type: 'facingHit', facing, x: from.x, y: from.y });
  const m = armor[facing];
  // Armor-piercing rounds ignore part of the armor, never part of a weak spot's bonus.
  return m < 1 ? m + (1 - m) * (spec.penetration ?? 0) : m;
}

export function damageEnemy(w: World, e: Enemy, spec: RoundSpec, amount: number, from: HitFrom, cause: KillCause = 'shot', by?: Reach): void {
  // What the unit's kinds say of a hit is asked through their table (sim/unitKinds.ts), in this order.
  const kinds = kindsOf(e.def);
  // A cause its kind says does it nothing (`ignores`: enemy fire never sets off a bomb truck). A
  // trapdoor team's shut lid keeps everything out, and so does being aboard the hull or in the air,
  // but for what `by` reaches past that with (a hunter drone's round, point defense: `reachedBy`).
  if (kinds.some((k) => k.ignores?.(w, e, cause)) || (sealed(e) && !(by && reachedBy(e, by)))) return;
  // What its kind says a hit deals it (`takes`: any hit at all kills a rifleman), in place of the common figure.
  const takes = firstHook(kinds, 'takes');
  const dealt = takes ? takes(w, e, amount) : amount * damageMultiplier(spec, e.def.targetClass) * facingMultiplier(w, e, spec, from) * (1 - coverProtection(w, e, from));
  w.probe?.(e, spec, Math.min(Math.max(0, e.hp), dealt));
  e.hp -= dealt;
  e.exposed = Math.max(e.exposed, CONCEALMENT.afterHit);
  if (e.hp <= 0) {
    // Whether a field trial may count the kill is its kind's to say (`scores`, of the first kind with
    // one: of a regiment's riflemen only the last).
    if (e.alive && (firstHook(kinds, 'scores')?.(w, e) ?? true)) trialKill(w, e, spec);
    destroyEnemy(w, e, cause);
  }
  // A hit throws a lock-on off its target (SPEC §7 heavy weapons team).
  else if (amount > 0) breakLock(w, e);
}
