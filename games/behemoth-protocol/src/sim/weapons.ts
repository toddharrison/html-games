import { enemyGenOf, enemyWeaponAt } from '../content/enemyGens';
import { DEGRADE, ENEMY, EVASION, FIRE_CONTROL, LAY_DEG_PER_SEC, RIPPLE_GAP } from '../content/tuning';
import { WEAPONS, type BeamSpec, type InterceptSpec, type MissileSpec, type PulseSpec, type RoundSpec, type ShellSpec, type WeaponDef } from '../content/weapons';
import {
  autoGroupFor,
  autoReach,
  degraded,
  fireControlSpread,
  firingBinding,
  fraction,
  hitched,
  mountPosition,
  mountWorldAngle,
  reloadScale,
  ringOnAuto,
  ringRest,
  spreadScale,
  stepPower,
  turnRing,
  turretPivot,
  type BehemothState,
  type HardpointState,
  type PlayerCommand,
  type Trigger,
  type TurretState,
} from './behemoth';
import { allocId, aloft, sealed, type Enemy, type Projectile } from './entities';
import type { Owner } from './events';
import { frameRight } from './frame';
import { angleDiff, clamp, dist, rotateToward, wrapAngle } from './math';
import { damageEnemy, damageMultiplier, fireBeam, roundRange, roundSpec, shotSpec } from './projectiles';
import { legged } from './strider';
import type { World } from './world';
import { conditionSpread, markFlash } from './conditions';
import { firePulse, pulseWorth } from './emp';
import { shootFlame } from './fire';
import { shootRail } from './rail';
import { shootArc } from './arc';
import { TIMER_SLACK } from './loop';
import type { Rng } from './rng';

/**
 * Weapon firing (SPEC §5.2, §6): spawns projectiles from mounts. Projectile flight lives in
 * projectiles.ts. Each hardpoint fires by its binding: a trigger (LMB, RMB, Space: at the cursor)
 * or Auto (picks its own targets through fire control; groups toggled with 1–4). The weapon decides
 * how: shells and bullets from the barrel, lasers as instant beams, missiles in a homing salvo,
 * point defense at incoming rounds. Two or more L guns on one trigger ripple: they fire in turn rather than together.
 */

export interface SpawnOptions {
  /** Distance before the round bursts or fizzles (defaults to its max range). */
  fuse?: number;
  /** Aim error multiplier (damaged mounts scatter more). */
  spreadMul?: number;
  /** Missiles: locked target and destination. */
  targetId?: number | null;
  tx?: number;
  ty?: number;
  /** Player hardpoint slot that fired, for the renderer. */
  slot?: string;
  /** Fired from inside this tile (a garrisoned building), so its walls don't stop the round. */
  shelter?: { col: number; row: number };
  /** Muzzle speed in place of the round's own (area fire sets it so a round lands on time). */
  speed?: number;
  /** The stream its spread is drawn from (default the battle's own): a drone's gun has its own. */
  rng?: Rng;
  /** Fallen short of its target (`FIRE_CONTROL.short`): marked so a bullet kicks up the ground where it ends. */
  short?: boolean;
}

/**
 * Fire a round (or, for a canister, a cone of pellets: each one its own round with its own
 * spread) and push one `fire` event. Returns the first.
 */
export function spawnProjectile(w: World, owner: Owner, weapon: WeaponDef, x: number, y: number, angle: number, opts: SpawnOptions = {}): Projectile {
  const spec = roundSpec(weapon);
  const count = spec.kind === 'bullet' ? (spec.pellets ?? 1) : 1;
  const rounds: Projectile[] = [];
  // The battle's condition widens the spread (SPEC §4.6); a shot from the Behemoth gives it away at night.
  const spreadMul = (opts.spreadMul ?? 1) * conditionSpread(w);
  if (owner === 'player') markFlash(w);
  for (let i = 0; i < count; i++) rounds.push(spawnRound(w, owner, weapon, x, y, angle, { ...opts, spreadMul }));
  const first = rounds[0]!;
  const ev = { type: 'fire', owner, weapon: weapon.id, x, y, angle: Math.atan2(first.vy, first.vx) } as const;
  w.events.push(opts.slot ? { ...ev, slot: opts.slot } : ev);
  return first;
}

function spawnRound(w: World, owner: Owner, weapon: WeaponDef, x: number, y: number, angle: number, opts: SpawnOptions): Projectile {
  const spec = roundSpec(weapon);
  const spread = spec.spread * (opts.spreadMul ?? 1);
  const a = angle + (opts.rng ?? w.rng).range(-spread, spread);
  const speed = opts.speed ?? spec.speed;
  const p: Projectile = {
    id: allocId(w),
    owner,
    weapon,
    kind: spec.kind,
    x,
    y,
    vx: Math.cos(a) * speed,
    vy: Math.sin(a) * speed,
    traveled: 0,
    fuse: opts.fuse ?? roundRange(spec),
    targetId: opts.targetId ?? null,
    tx: opts.tx ?? x + Math.cos(angle) * roundRange(spec),
    ty: opts.ty ?? y + Math.sin(angle) * roundRange(spec),
    alive: true,
  };
  if (opts.shelter) p.shelter = opts.shelter;
  if (opts.short) p.short = true;
  w.projectiles.push(p);
  return p;
}

/**
 * Fire a laser from a muzzle (SPEC §6): the beam resolves at once (`fireBeam`). Pushes the usual
 * `fire` event (recoil, heat) and a `beam` event to draw it.
 */
export function shootBeam(w: World, weapon: WeaponDef, x: number, y: number, angle: number, opts: { spreadMul?: number; slot: string }): void {
  const spread = shotSpec(weapon).spread * (opts.spreadMul ?? 1) * conditionSpread(w);
  const a = angle + w.rng.range(-spread, spread);
  markFlash(w);
  const end = fireBeam(w, weapon, x, y, a);
  w.events.push({ type: 'fire', owner: 'player', weapon: weapon.id, x, y, angle: a, slot: opts.slot });
  w.events.push({ type: 'beam', weapon: weapon.id, x0: x, y0: y, x1: end.x, y1: end.y, hit: end.hit, slot: opts.slot });
}

/**
 * The unit a missile salvo locks on to: the one nearest the cursor, within the lock radius.
 * Hidden units can't be locked on to.
 */
export function missileLockTarget(w: World, x: number, y: number, radius: number): Enemy | null {
  let best: Enemy | null = null;
  let bestD = Infinity;
  for (const e of w.enemies) {
    if (!e.alive || e.hidden || sealed(e)) continue;
    const d = Math.hypot(e.x - x, e.y - y) - e.def.radius;
    if (d <= radius && d < bestD) {
      best = e;
      bestD = d;
    }
  }
  return best;
}

export function stepWeapons(w: World, cmd: PlayerCommand, dt: number): void {
  const b = w.behemoth;
  if (cmd.toggleAuto !== null && cmd.toggleAuto >= 1 && cmd.toggleAuto <= 4) {
    b.autoEnabled[cmd.toggleAuto - 1] = !b.autoEnabled[cmd.toggleAuto - 1];
  }
  stepPower(b, dt);
  for (const r of Object.values(b.ripple)) r.gap = Math.max(0, r.gap - dt);
  // Weapons keep firing while Immobilized (the last stand) but go dead once the reactor is going.
  const armed = b.reactorFuse === null && !b.destroyed;

  const live: HardpointState[] = [];
  for (const h of b.hardpoints) {
    h.cooldown = Math.max(0, h.cooldown - dt);
    // A pod works only while its trailer is still in tow.
    const attached = h.slot.position !== 'trailer' || hitched(b) !== null;
    if (!h.weapon || !armed || h.integrity.hp <= 0 || !attached) {
      // A salvo stops; a rocket burning on its cradle goes out, still aboard.
      h.salvo = null;
      h.ignition = null;
    } else live.push(h);
  }

  // A ring on Auto picks its own target and turns to it (SPEC §5.5 "The Dreadnought"); its guns fire with it below.
  const rings = new Map<string, RingAim>();
  for (const t of b.turrets) if (ringOnAuto(b, t)) rings.set(t.def.id, aimRing(w, t, armed, dt));

  // L guns sharing a trigger ripple instead of firing together (SPEC §5.2).
  const rippling = new Set<HardpointState>();
  for (const trigger of TRIGGERS) {
    const group = live.filter((h) => h.weapon!.size === 'L' && h.weapon!.projectile.kind !== 'missile' && firingBinding(b, h) === trigger);
    if (group.length < 2) continue;
    for (const h of group) rippling.add(h);
    stepRipple(w, group, trigger, cmd, dt);
  }

  for (const h of live) {
    const weapon = h.weapon!;
    if (rippling.has(h)) continue;
    const binding = firingBinding(b, h);
    const spec = weapon.projectile;
    if (binding === 'auto') {
      if (!b.autoEnabled[autoGroupFor(b, h) - 1]) continue;
      const ring = h.slot.ring !== undefined ? rings.get(h.slot.ring) : undefined;
      if (ring) stepRingGun(w, h, weapon, ring, dt);
      else if (spec.kind === 'intercept') stepPointDefense(w, h, weapon, spec, dt);
      else if (spec.kind === 'pulse') stepPulse(w, h, weapon, spec, 'auto');
      else if (salvoSpec(weapon)) stepSalvo(w, h, weapon, () => autoLock(w, h, salvoSpec(weapon)!), fireControlSpread(b), dt);
      else stepAutoGun(w, h, weapon, dt);
    } else if (salvoSpec(weapon)) {
      let fire = held(cmd, binding);
      // Steering is aiming: the launcher swings to the cursor inside its arc, and a shell salvo holds
      // while the cursor is outside it. A missile homes, so it goes wherever the cursor is.
      if (aimsByHull(b)) {
        aimMount(b, h, weapon, cmd.aimX, cmd.aimY, dt);
        fire &&= spec.kind === 'missile' || inArc(b, h, cmd.aimX, cmd.aimY);
      }
      stepSalvo(w, h, weapon, () => (fire ? cursorLock(w, cmd, salvoSpec(weapon)!) : null), 1, dt);
    } else if (spec.kind === 'pulse') {
      stepPulse(w, h, weapon, spec, held(cmd, binding));
    } else if (spec.kind !== 'intercept') {
      stepAimedWeapon(w, h, weapon, cmd, held(cmd, binding), dt);
    }
  }
}

const TRIGGERS: readonly Trigger[] = ['lmb', 'rmb', 'space'];

function held(cmd: PlayerCommand, trigger: Trigger): boolean {
  return trigger === 'lmb' ? cmd.fireMain : trigger === 'rmb' ? cmd.fireSecondary : cmd.fireMissile;
}

/**
 * Ripple fire: while the trigger is held, the next ready gun after the last one to fire goes, at
 * most one every `RIPPLE_GAP`. Holding ripples down the line; clicking alternates.
 */
function stepRipple(w: World, group: HardpointState[], trigger: Trigger, cmd: PlayerCommand, dt: number): void {
  const b = w.behemoth;
  const r = b.ripple[trigger];
  // Every gun keeps tracking whether or not it's its turn. Turret guns fire along the ring's facing.
  const able = new Set(group.filter((h) => aimMount(b, h, h.weapon!, cmd.aimX, cmd.aimY, dt) || h.slot.ring !== undefined));
  if (!held(cmd, trigger) || r.gap > 0) return;
  const start = group.findIndex((h) => h.slot.id === r.last) + 1;
  for (let i = 0; i < group.length; i++) {
    const h = group[(start + i) % group.length]!;
    if (!able.has(h) || !ready(b, h, h.weapon!)) continue;
    fireAimed(w, h, h.weapon!, cmd);
    r.last = h.slot.id;
    r.gap = RIPPLE_GAP;
    return;
  }
}

/** Ready to fire: reloaded, with ammo and power to spare. */
function ready(b: BehemothState, h: HardpointState, weapon: WeaponDef): boolean {
  return h.cooldown <= TIMER_SLACK && (h.ammo === null || h.ammo > 0) && b.power.stored >= (weapon.power ?? 0);
}

/** Spend what a shot costs and start the reload (`ready` has already checked there's enough). */
function spend(b: BehemothState, h: HardpointState, weapon: WeaponDef): void {
  b.power.stored -= weapon.power ?? 0;
  if (h.ammo !== null) h.ammo = Math.max(0, h.ammo - 1);
  h.cooldown = weapon.reload * reloadScale(h);
}

/** A damaged mount traverses more slowly; a destroyed one doesn't move. A traverse mod speeds it (SPEC §5.6). */
function mountTraverse(b: BehemothState, h: HardpointState, weapon: WeaponDef, dt: number): number {
  const i = fraction(h.integrity);
  const rate = weapon.traverseDegPerSec > 0 || !aimsByHull(b) ? weapon.traverseDegPerSec : LAY_DEG_PER_SEC;
  return ((rate * (h.slot.traverse ?? 1) * Math.PI) / 180) * (i > 0 ? degraded(DEGRADE.traverseFloor, i) : 0) * dt;
}

/**
 * A hull with no turret ring of its own (the Lance, SPEC §5.5) aims by steering: every mount holds
 * fire on what's outside its arc, a round lobbed or launched straight up included, and a missile
 * leaves along its launcher's facing before it turns for its lock.
 */
export function aimsByHull(b: BehemothState): boolean {
  return b.chassis.turrets.length === 0;
}

/** Whether a world point is inside a mount's firing arc. */
function inArc(b: BehemothState, h: HardpointState, x: number, y: number): boolean {
  if (h.slot.arc.half >= 180) return true;
  const p = mountPosition(b, h);
  const rel = wrapAngle(Math.atan2(y - p.y, x - p.x) - b.heading);
  return Math.abs(angleDiff((h.slot.arc.center * Math.PI) / 180, rel)) <= (h.slot.arc.half * Math.PI) / 180;
}

/**
 * Swing an own-mount weapon toward a world point, staying inside its arc. Returns whether it's
 * lined up to fire (target in arc and the barrel on it). Turret weapons follow the turret.
 */
function aimMount(b: BehemothState, h: HardpointState, weapon: WeaponDef, x: number, y: number, dt: number): boolean {
  const p = mountPosition(b, h);
  const want = Math.atan2(y - p.y, x - p.x);
  if (h.slot.ring !== undefined) return Math.abs(angleDiff(mountWorldAngle(b, h), want)) < 0.05;

  const rel = wrapAngle(want - b.heading);
  const center = (h.slot.arc.center * Math.PI) / 180;
  const half = (h.slot.arc.half * Math.PI) / 180;
  const off = angleDiff(center, rel);
  const goal = wrapAngle(center + clamp(off, -half, half));
  h.angle = rotateToward(h.angle, goal, mountTraverse(b, h, weapon, dt));
  return Math.abs(off) <= half && Math.abs(angleDiff(h.angle, rel)) < 0.06;
}

function muzzleOf(b: BehemothState, h: HardpointState, weapon: WeaponDef): { x: number; y: number; angle: number } {
  const p = mountPosition(b, h);
  const angle = mountWorldAngle(b, h);
  return { x: p.x + Math.cos(angle) * weapon.muzzle, y: p.y + Math.sin(angle) * weapon.muzzle, angle };
}

/**
 * Main and secondary weapons fire at the cursor while their trigger is held. Turret guns (main
 * guns and coax) fire along their ring's current facing even if it hasn't caught up with the
 * cursor (the heavy feel); shells burst at the aim distance.
 */
function stepAimedWeapon(w: World, h: HardpointState, weapon: WeaponDef, cmd: PlayerCommand, trigger: boolean, dt: number): void {
  const b = w.behemoth;
  const onTarget = aimMount(b, h, weapon, cmd.aimX, cmd.aimY, dt);
  const turret = h.slot.ring !== undefined;
  const spec = shotSpec(weapon);
  const vertical = spec.kind === 'shell' && spec.vertical === true;
  if (spec.kind === 'shell' && spec.ignition !== undefined) {
    stepIgnition(w, h, weapon, spec, trigger ? cmd : null, dt);
    return;
  }
  // Launched straight up, it needs no barrel lined up; on a hull that aims by steering, it still needs the cursor in its arc.
  const clear = turret || onTarget || (vertical && (!aimsByHull(b) || inArc(b, h, cmd.aimX, cmd.aimY)));
  if (!trigger || !ready(b, h, weapon) || !clear) return;
  fireAimed(w, h, weapon, cmd);
}

/** Light a round that burns before it leaves (`stepIgnition`), aimed at (x, y), held to its range from the mount. */
export function light(w: World, h: HardpointState, weapon: WeaponDef, spec: ShellSpec, x: number, y: number): void {
  const p = mountPosition(w.behemoth, h);
  const d = dist(p.x, p.y, x, y);
  const k = clamp(d, spec.minRange, spec.maxRange) / Math.max(1e-6, d);
  h.ignition = { left: spec.ignition ?? 0, x: p.x + (x - p.x) * k, y: p.y + (y - p.y) * k };
  w.events.push({ type: 'ignition', weapon: weapon.id, slot: h.slot.id, x: p.x, y: p.y, time: spec.ignition ?? 0 });
}

/**
 * A round that burns on its mount before it leaves (SPEC §6 BFR, `ShellSpec.ignition`): the trigger
 * lights it and fixes where it's going (the cursor, its distance from the mount held to the round's
 * range); while it burns, the trigger does nothing more. When the time is up it's launched from
 * wherever the mount is then, at the speed that brings it down on that point `flight` s later, and
 * the round is spent.
 */
function stepIgnition(w: World, h: HardpointState, weapon: WeaponDef, spec: ShellSpec, cmd: PlayerCommand | null, dt: number): void {
  const b = w.behemoth;
  const p = mountPosition(b, h);
  if (!h.ignition) {
    if (cmd && ready(b, h, weapon)) light(w, h, weapon, spec, cmd.aimX, cmd.aimY);
    return;
  }
  h.ignition.left -= dt;
  if (h.ignition.left > TIMER_SLACK) return;
  const { x, y } = h.ignition;
  h.ignition = null;
  const fuse = Math.max(1, dist(p.x, p.y, x, y));
  const speed = spec.flight !== undefined ? fuse / spec.flight : spec.speed;
  spawnProjectile(w, 'player', weapon, p.x, p.y, Math.atan2(y - p.y, x - p.x), { fuse, speed, spreadMul: spreadScale(h), slot: h.slot.id });
  spend(b, h, weapon);
}

/**
 * Weapons resolved the moment they fire (lasers, flames, slugs, lightning): fire one from the
 * muzzle `m`. False for rounds that fly, which the caller spawns.
 */
function shootInstant(w: World, weapon: WeaponDef, spec: RoundSpec, m: { x: number; y: number; angle: number }, opts: { spreadMul: number; slot: string }): boolean {
  switch (spec.kind) {
    case 'beam':
      shootBeam(w, weapon, m.x, m.y, m.angle, opts);
      return true;
    case 'flame':
      shootFlame(w, weapon, m.x, m.y, m.angle, opts.slot);
      return true;
    case 'rail':
      shootRail(w, weapon, m.x, m.y, m.angle, opts);
      return true;
    case 'arc':
      shootArc(w, weapon, m.x, m.y, m.angle, opts);
      return true;
    default:
      return false;
  }
}

/** Fire an aimed weapon from its muzzle toward the cursor (`ready` has already been checked). */
function fireAimed(w: World, h: HardpointState, weapon: WeaponDef, cmd: PlayerCommand): void {
  const b = w.behemoth;
  const spec = shotSpec(weapon);
  const m = muzzleOf(b, h, weapon);
  if (shootInstant(w, weapon, spec, m, { spreadMul: spreadScale(h), slot: h.slot.id })) {
    spend(b, h, weapon);
    return;
  }
  const p = mountPosition(b, h);
  // Launched straight up from the deck: it comes down on the cursor, wherever the mount points.
  if (spec.kind === 'shell' && spec.vertical) {
    const fuse = clamp(dist(p.x, p.y, cmd.aimX, cmd.aimY), spec.minRange, spec.maxRange);
    spawnProjectile(w, 'player', weapon, p.x, p.y, Math.atan2(cmd.aimY - p.y, cmd.aimX - p.x), { fuse, spreadMul: spreadScale(h), slot: h.slot.id });
    spend(b, h, weapon);
    return;
  }
  const fuse =
    spec.kind === 'shell' ? clamp(dist(p.x, p.y, cmd.aimX, cmd.aimY) - weapon.muzzle, spec.minRange, spec.maxRange) : roundRange(spec);
  spawnProjectile(w, 'player', weapon, m.x, m.y, m.angle, { fuse, spreadMul: spreadScale(h), slot: h.slot.id });
  spend(b, h, weapon);
}

/** What a salvo is fired at: a locked unit (or none), and where to fly if there's none. */
interface Lock {
  targetId: number | null;
  x: number;
  y: number;
}

/**
 * What a weapon fires in salvos (SPEC §6): missiles, or shells with a `salvo` (rocket artillery).
 * Null for anything else, which fires a round per trigger.
 */
function salvoSpec(weapon: WeaponDef): MissileSpec | ShellSpec | null {
  const spec = weapon.projectile;
  return spec.kind === 'missile' || (spec.kind === 'shell' && weapon.salvo) ? spec : null;
}

/**
 * A trigger-fired salvo locks on to the unit nearest the cursor, or flies to the cursor point.
 * A shell salvo is laid on the cursor point.
 */
function cursorLock(w: World, cmd: PlayerCommand, spec: MissileSpec | ShellSpec): Lock {
  if (spec.kind === 'shell') return { targetId: null, x: cmd.aimX, y: cmd.aimY };
  const t = missileLockTarget(w, cmd.aimX, cmd.aimY, spec.lockRadius);
  return { targetId: t?.id ?? null, x: t?.x ?? cmd.aimX, y: t?.y ?? cmd.aimY };
}

/**
 * A salvo on Auto locks on to the best target in reach, on screen only (it shouldn't spend its
 * ammo on what the player can't see). Missiles fly over cover, so no line of fire is needed.
 */
function autoLock(w: World, h: HardpointState, spec: MissileSpec | ShellSpec): Lock | null {
  const t = autoTarget(w, h, spec, { lineOfFire: false, minRange: spec.kind === 'shell' ? spec.minRange : 0, onScreen: true });
  return t && { targetId: t.id, x: t.x, y: t.y };
}

/**
 * The units a swarm salvo spreads over (SPEC §6 swarm pod): every one in view (on screen, not
 * hidden), nearest the point first, at most `n`. Empty when there's nothing to see.
 */
export function swarmTargets(w: World, x: number, y: number, n: number): Enemy[] {
  const seen = w.enemies.filter((e) => e.alive && !e.hidden && !sealed(e) && e.x >= w.frame.left && e.x <= frameRight(w.frame));
  seen.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y));
  return seen.slice(0, n);
}

/**
 * Salvos: once `start` gives a lock (the trigger is pulled, or an auto target turns up), launch
 * a salvo. Missiles leave the rack in a spread and home in; a swarm's each go for their own unit in
 * view, the locked one first. Shells (rocket artillery) are lobbed onto the lock point, each landing
 * somewhere within its `scatter`. The salvo is one shot of ammo.
 */
function stepSalvo(w: World, h: HardpointState, weapon: WeaponDef, start: () => Lock | null, spreadMul: number, dt: number): void {
  const b = w.behemoth;
  const count = weapon.salvo?.count ?? 1;
  const spec = roundSpec(weapon);
  if (!h.salvo) {
    if (!ready(b, h, weapon)) return;
    const lock = start();
    if (!lock) return;
    h.salvo = { left: count, timer: 0, ...lock };
    if (spec.kind === 'missile' && spec.swarm) h.salvo.targets = swarmTargets(w, lock.x, lock.y, count).map((e) => e.id);
    // Ammo counts shots (SPEC §6): a whole salvo is one round out of the rack.
    if (h.ammo !== null) h.ammo = Math.max(0, h.ammo - 1);
  }

  const s = h.salvo;
  s.timer -= dt;
  if (s.timer > TIMER_SLACK) return;
  if (spec.kind === 'shell') {
    lobScattered(w, h, weapon, spec, s.x, s.y, spreadMul);
    endSalvoRound(h, weapon);
    return;
  }
  const alive = (id: number | null | undefined) => (id == null ? undefined : w.enemies.find((e) => e.id === id && e.alive));
  const lead = alive(s.targetId);
  if (lead) {
    s.x = lead.x;
    s.y = lead.y;
    lead.ai.targetedAt = w.time;
  }
  // A swarm missile takes the next unit in turn; if that one's died, the lock's, else whatever is
  // nearest the lock point now.
  const t = s.targets ? (alive(s.targets[(count - s.left) % s.targets.length]) ?? lead ?? swarmTargets(w, s.x, s.y, 1)[0]) : lead;
  const tx = t?.x ?? s.x;
  const ty = t?.y ?? s.y;
  const p = mountPosition(b, h);
  const angle = aimsByHull(b) ? mountWorldAngle(b, h) : Math.atan2(ty - p.y, tx - p.x);
  spawnProjectile(w, 'player', weapon, p.x, p.y, angle, {
    spreadMul: spreadScale(h) * spreadMul,
    targetId: t ? t.id : null,
    tx,
    ty,
    slot: h.slot.id,
  });
  endSalvoRound(h, weapon);
}

/** One round of a salvo is away: count it, and start the reload after the last. */
function endSalvoRound(h: HardpointState, weapon: WeaponDef): void {
  const s = h.salvo!;
  s.left--;
  s.timer = weapon.salvo?.interval ?? 0;
  if (s.left <= 0) {
    h.salvo = null;
    h.cooldown = weapon.reload * reloadScale(h);
  }
}

/** A lobbed round of a shell salvo, from the mount onto a random point within `scatter` of (x, y). */
function lobScattered(w: World, h: HardpointState, weapon: WeaponDef, spec: ShellSpec, x: number, y: number, spreadMul: number): void {
  const p = mountPosition(w.behemoth, h);
  const r = (spec.scatter ?? 0) * Math.sqrt(w.rng.range(0, 1));
  const a = w.rng.range(0, Math.PI * 2);
  const tx = x + Math.cos(a) * r;
  const ty = y + Math.sin(a) * r;
  const fuse = clamp(dist(p.x, p.y, tx, ty), spec.minRange, spec.maxRange);
  spawnProjectile(w, 'player', weapon, p.x, p.y, Math.atan2(ty - p.y, tx - p.x), { fuse, spreadMul: spreadScale(h) * spreadMul, slot: h.slot.id });
}

/**
 * The enemy an auto weapon would engage: the nearest visible one in reach and arc (and in line of
 * fire, unless the round flies over cover; a tall hull's line passes low cover, SPEC §5.5), favoring
 * targets it's effective against (AP guns pick infantry over a closer tank). Reach shrinks with
 * sensor damage.
 */
function autoTarget(w: World, h: HardpointState, spec: RoundSpec, opts: { lineOfFire: boolean; minRange: number; onScreen?: boolean }): Enemy | null {
  const b = w.behemoth;
  const p = mountPosition(b, h);
  const reach = roundRange(spec) * autoReach(b);
  let target: Enemy | null = null;
  let bestScore = Infinity;
  for (const e of w.enemies) {
    // A shut trapdoor is no target: the autos wait for the lid.
    if (!e.alive || e.hidden || sealed(e)) continue;
    if (opts.onScreen && (e.x < w.frame.left || e.x > frameRight(w.frame))) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.def.radius;
    const score = Math.max(0, d) / Math.max(0.1, damageMultiplier(spec, e.def.targetClass));
    if (d > reach || d < opts.minRange || score >= bestScore || !inArc(b, h, e.x, e.y)) continue;
    if (opts.lineOfFire && w.terrain.lineBlocked(p.x, p.y, e.x, e.y, legged(b))) continue;
    target = e;
    bestScore = score;
  }
  return target;
}

/** The target an auto gun on this mount would engage (`autoTarget`): lobbed rounds need no line of fire but keep their minimum range. */
function autoGunTarget(w: World, h: HardpointState, spec: RoundSpec): Enemy | null {
  const lobbed = spec.kind === 'shell' && spec.lobbed === true;
  return autoTarget(w, h, spec, { lineOfFire: !lobbed, minRange: spec.kind === 'shell' ? spec.minRange : 0 });
}

/** Where to aim from a mount at `p` to hit a moving target: where it will be when the round gets there. */
function leadPoint(p: { x: number; y: number }, spec: RoundSpec, target: Enemy): { x: number; y: number } {
  // Beams, flames, slugs, and lightning arrive at once: nothing to lead.
  const lead = 'speed' in spec ? Math.hypot(target.x - p.x, target.y - p.y) / spec.speed : 0;
  return { x: target.x + target.vx * lead, y: target.y + target.vy * lead };
}

/**
 * Auto guns engage the target `autoTarget` picks, leading it. Fire control widens their spread
 * as it's damaged.
 */
function stepAutoGun(w: World, h: HardpointState, weapon: WeaponDef, dt: number): void {
  const b = w.behemoth;
  const spec = shotSpec(weapon);
  const p = mountPosition(b, h);
  const target = autoGunTarget(w, h, spec);
  if (!target) return;
  // It knows it's being tracked (`DodgeDef.jink`).
  target.ai.targetedAt = w.time;

  const { x: ax, y: ay } = leadPoint(p, spec, target);
  if (!aimMount(b, h, weapon, ax, ay, dt) || !ready(b, h, weapon) || !trackable(target)) return;
  shootAuto(w, h, weapon, spec, target, ax, ay);
}

/**
 * An auto gun's shot at a target, aimed at (ax, ay) and spread by fire control (`ready` has already
 * been checked). A bullet or shell falls short one time in (1 − `FIRE_CONTROL.accuracy`): it ends
 * `FIRE_CONTROL.short` of the way to the target's near edge (a shell no nearer than its minimum range).
 */
function shootAuto(w: World, h: HardpointState, weapon: WeaponDef, spec: RoundSpec, target: Enemy, ax: number, ay: number): void {
  const b = w.behemoth;
  const m = muzzleOf(b, h, weapon);
  const spreadMul = spreadScale(h) * fireControlSpread(b) * evasionSpread(target);
  if (shootInstant(w, weapon, spec, m, { spreadMul, slot: h.slot.id })) {
    spend(b, h, weapon);
    return;
  }
  const reach = dist(m.x, m.y, ax, ay);
  // Shells burst where the target will be, not at their maximum range.
  let fuse = spec.kind === 'shell' ? clamp(reach, spec.minRange, spec.maxRange) : undefined;
  const short = (spec.kind === 'bullet' || spec.kind === 'shell') && w.rng.chance(1 - FIRE_CONTROL.accuracy);
  if (short) {
    const to = Math.max(0, reach - target.def.radius) * w.rng.range(...FIRE_CONTROL.short);
    fuse = spec.kind === 'shell' ? clamp(to, spec.minRange, spec.maxRange) : Math.max(1, to);
  }
  spawnProjectile(w, 'player', weapon, m.x, m.y, m.angle, { spreadMul, slot: h.slot.id, ...(fuse !== undefined ? { fuse } : {}), ...(short ? { short } : {}) });
  spend(b, h, weapon);
}

/** A ring on Auto this step: its target, the point it aims at, and whether its main gun bears on it. */
interface RingAim {
  target: Enemy | null;
  x: number;
  y: number;
  bears: boolean;
}

/**
 * Turn a ring on Auto (SPEC §5.5 "The Dreadnought") at its own rate: to the target its main gun
 * would engage as an auto gun (`autoGunTarget`: in reach, in line of fire, not hidden, reach
 * shrunk by sensor damage), leading it. With nothing to shoot, its group toggled off, or the
 * weapons dead, back to face its own end of the hull.
 */
function aimRing(w: World, t: TurretState, armed: boolean, dt: number): RingAim {
  const b = w.behemoth;
  const main = b.hardpoints.find((h) => h.slot.id === t.def.slot)!;
  const weapon = main.weapon!;
  const spec = weapon.projectile;
  const on = armed && b.autoEnabled[autoGroupFor(b, main) - 1];
  const target = on && spec.kind !== 'intercept' && spec.kind !== 'pulse' ? autoGunTarget(w, main, spec) : null;
  if (!target) {
    turnRing(b, t, ringRest(t), dt);
    return { target: null, x: 0, y: 0, bears: false };
  }
  // It knows it's being tracked (`DodgeDef.jink`).
  target.ai.targetedAt = w.time;
  const aim = leadPoint(mountPosition(b, main), shotSpec(weapon), target);
  // Turned so the main gun's own line passes through the aim point: a gun off the ring's center
  // (the twin turret's) faces a little inside the line from the pivot.
  const p = turretPivot(b, t);
  const across = (main.slot.mount.y - t.def.pivot.y) / Math.max(1e-6, dist(p.x, p.y, aim.x, aim.y));
  turnRing(b, t, wrapAngle(Math.atan2(aim.y - p.y, aim.x - p.x) - Math.asin(clamp(across, -1, 1)) - b.heading), dt);
  return { target, x: aim.x, y: aim.y, bears: aimMount(b, main, weapon, aim.x, aim.y, dt) };
}

/**
 * A gun on a ring that's on Auto, the main gun or one sharing its ring: it fires along the ring's
 * facing at the ring's target once the ring bears on it, if the target is in its own reach. An EMP
 * keeps its own rule, all round.
 */
function stepRingGun(w: World, h: HardpointState, weapon: WeaponDef, ring: RingAim, dt: number): void {
  const b = w.behemoth;
  const spec = weapon.projectile;
  if (spec.kind === 'pulse') return stepPulse(w, h, weapon, spec, 'auto');
  if (spec.kind === 'intercept') return;
  const t = ring.target;
  const p = mountPosition(b, h);
  const d = t ? Math.hypot(t.x - p.x, t.y - p.y) - t.def.radius : Infinity;
  const fire = t !== null && ring.bears && trackable(t) && d <= roundRange(spec) * autoReach(b) && d >= (spec.kind === 'shell' ? spec.minRange : 0);
  if (salvoSpec(weapon)) stepSalvo(w, h, weapon, () => (fire ? { targetId: t!.id, x: t!.x, y: t!.y } : null), fireControlSpread(b), dt);
  else if (fire && ready(b, h, weapon)) shootAuto(w, h, weapon, spec, t!, ring.x, ring.y);
}

/**
 * EMP (SPEC §6): fires when its trigger is held, or on Auto when a pulse is worth it (`pulseWorth`),
 * from the emitter out all round.
 */
function stepPulse(w: World, h: HardpointState, weapon: WeaponDef, spec: PulseSpec, fire: boolean | 'auto'): void {
  const b = w.behemoth;
  if (!fire || !ready(b, h, weapon)) return;
  const p = mountPosition(b, h);
  if (fire === 'auto' && !pulseWorth(w, p.x, p.y, spec)) return;
  firePulse(w, weapon, p.x, p.y, h.slot.id);
  spend(b, h, weapon);
}

/**
 * The fire control can't track a weaving unit (SPEC §7.4 ski troops): automatic fire at one waits
 * for it to hold a line a moment (`trackable`), then spreads wider. The player's own aim takes no
 * penalty.
 */
export function evasionSpread(e: Enemy): number {
  return e.def.behavior.weave ? EVASION.autoSpread : 1;
}

/** Whether the fire control has a solution on a unit: always, unless it jinked within `EVASION.settle`. */
export function trackable(e: Enemy): boolean {
  return !e.def.behavior.weave || (e.ai.weaveAge ?? 0) >= EVASION.settle;
}

/**
 * Point defense: zaps the most dangerous incoming round in range (missiles first, then the
 * nearest shell). Each shot costs power; a damaged mount, or damaged fire control, hits less often.
 */
/**
 * Enemy point defense (`EnemyDef.pointDefense`): each gun takes on the player's shell or missile
 * nearest it that's still closing and whose path passes within its unit's radius + `ENEMY.pdMargin`,
 * missiles first; a hit chance by kind, less as the unit is hurt. Bullets and beams it can't stop.
 * A unit above Gen 1 fires it faster (`enemyWeaponAt`, SPEC §8.2a); its odds are its kind's.
 */
export function stepEnemyPointDefense(w: World, dt: number): void {
  for (const e of w.enemies) {
    const id = e.def.pointDefense;
    if (!id || !e.alive) continue;
    e.ai.pdReload = Math.max(0, (e.ai.pdReload ?? 0) - dt);
    if (e.ai.pdReload > 0) continue;
    const weapon = enemyWeaponAt(WEAPONS[id], enemyGenOf(e.def));
    const spec = weapon.projectile;
    if (spec.kind !== 'intercept') continue;
    let target: Projectile | null = null;
    let best = Infinity;
    for (const q of w.projectiles) {
      // A round too big to stop (the BFR) it lets be.
      if (!q.alive || q.owner !== 'player' || (q.kind !== 'shell' && q.kind !== 'missile') || unstoppable(q)) continue;
      const dx = e.x - q.x;
      const dy = e.y - q.y;
      const d = Math.hypot(dx, dy);
      const v = Math.hypot(q.vx, q.vy);
      if (d > spec.range || v < 1e-6) continue;
      const along = (dx * q.vx + dy * q.vy) / v;
      if (along <= 0) continue;
      // How near its path comes to the unit.
      if (Math.abs(dx * q.vy - dy * q.vx) / v > e.def.radius + ENEMY.pdMargin) continue;
      const score = d - (q.kind === 'missile' ? 1000 : 0);
      if (score < best) {
        target = q;
        best = score;
      }
    }
    if (!target) continue;
    e.ai.pdReload = weapon.reload;
    e.ai.pdAim = Math.atan2(target.y - e.y, target.x - e.x);
    const hit = w.rng.chance(spec.chance[target.kind === 'missile' ? 'missile' : 'shell'] * (0.5 + 0.5 * Math.max(0, e.hp / e.def.hp)));
    if (hit) target.alive = false;
    w.events.push({ type: 'intercept', weapon: id, x0: e.x, y0: e.y, x: target.x, y: target.y, hit });
  }
}

/**
 * An enemy round the Behemoth's point defense (its mounts and its sentinels) can take on: a shell or
 * a missile in flight. Bullets are too small and quick; a railway gun's shell is too big to stop
 * (SPEC §T7).
 */
export function stoppable(q: Projectile): boolean {
  return q.alive && q.owner === 'enemy' && q.kind !== 'bullet' && !unstoppable(q);
}

/** Too big for any point defense to stop (`ShellSpec.unstoppable`: a railway gun's shell, the BFR). */
function unstoppable(q: Projectile): boolean {
  return q.weapon.projectile.kind === 'shell' && q.weapon.projectile.unstoppable === true;
}

function stepPointDefense(w: World, h: HardpointState, weapon: WeaponDef, spec: InterceptSpec, dt: number): void {
  const b = w.behemoth;
  const p = mountPosition(b, h);
  const reach = spec.range * autoReach(b);

  let target: Projectile | null = null;
  let bestScore = Infinity;
  for (const q of w.projectiles) {
    if (!stoppable(q)) continue;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    // Only rounds still closing on the Behemoth.
    if (d > reach || (b.x - q.x) * q.vx + (b.y - q.y) * q.vy <= 0) continue;
    const score = d - (q.kind === 'missile' ? 1000 : 0);
    if (score < bestScore) {
      target = q;
      bestScore = score;
    }
  }
  // Incoming fire first (SPEC §7.7): a unit in the air only when there's no round to take.
  if (!target) return stepAirDefense(w, h, weapon, spec, p, reach, dt);
  if (!aimMount(b, h, weapon, target.x, target.y, dt) || !ready(b, h, weapon)) return;

  spend(b, h, weapon);
  const chance = (spec.chance[target.kind === 'missile' ? 'missile' : 'shell'] * (0.5 + 0.5 * fraction(h.integrity))) / fireControlSpread(b);
  const hit = w.rng.chance(chance);
  if (hit) target.alive = false;
  w.events.push({ type: 'intercept', weapon: weapon.id, x0: p.x, y0: p.y, x: target.x, y: target.y, hit });
}

/** What the point defense's shot at a unit in the air is, for `damageEnemy` (its damage is `InterceptSpec.air`'s). */
export const POINT_DEFENSE_SHOT: BeamSpec = { kind: 'beam', damage: 0, tileDamage: 0, range: 0, spread: 0 };

/**
 * The hull's point defense with no round to take (SPEC §7.7): the nearest unit in the air within its
 * reach, at the weapon's own odds against one (`InterceptSpec.air`), with the mount's traverse, its
 * integrity, the fire control, and the power a shot costs as against a round. Never a unit on the ground.
 */
function stepAirDefense(w: World, h: HardpointState, weapon: WeaponDef, spec: InterceptSpec, p: { x: number; y: number }, reach: number, dt: number): void {
  const air = spec.air;
  if (!air) return;
  const b = w.behemoth;
  let target: Enemy | null = null;
  let best = reach;
  for (const e of w.enemies) {
    if (!e.alive || !aloft(e)) continue;
    const d = Math.hypot(e.x - p.x, e.y - p.y) - e.def.radius;
    if (d <= best) {
      target = e;
      best = d;
    }
  }
  if (!target || !aimMount(b, h, weapon, target.x, target.y, dt) || !ready(b, h, weapon)) return;
  spend(b, h, weapon);
  const hit = w.rng.chance((air.chance * (0.5 + 0.5 * fraction(h.integrity))) / fireControlSpread(b));
  w.events.push({ type: 'intercept', weapon: weapon.id, x0: p.x, y0: p.y, x: target.x, y: target.y, hit, unit: target.id });
  if (hit) damageEnemy(w, target, POINT_DEFENSE_SHOT, air.damage, { dx: target.x - p.x, dy: target.y - p.y, x: target.x, y: target.y }, 'shot', 'pointDefense');
}
