import type { ConditionId } from '../content/conditions';
import { ENEMIES, type EnemyDef, type EnemyId, type WaveSide } from '../content/enemies';
import { SPAWNER } from '../content/tuning';
import { WEAPONS, type ShellSpec } from '../content/weapons';
import { baySites, mapArcs, towedFootprint, type Integrity } from './behemoth';
import { createCondition } from './conditions';
import { launchDrones } from './drones';
import { arrival } from './encounter';
import { destroyEnemy, spawnEnemy } from './enemies';
import type { Enemy } from './entities';
import { frameRight } from './frame';
import { endLastStand } from './lastStand';
import { destroyMonolith } from './monolith';
import { entryPoint, openSpot } from './spawner';
import { light, spawnProjectile } from './weapons';
import type { World } from './world';

/**
 * The dev console's levers on a battle (`src/dev/console.ts`). Playtest cheats, never reached in
 * normal play: each one reaches into the world the way the sim itself would, so the battle carries
 * on normally afterwards.
 */

/** Where a dev-spawned unit comes in: the way the alert clock would send it, from one side, or on screen just ahead. */
export type DevSide = 'auto' | 'near' | WaveSide;

/** Sim seconds from switching to a storm until its first squall starts building. */
const STORM_SOON = 2;

/** Spawns a unit; null if there was no ground to put it on. */
export function devSpawn(w: World, id: EnemyId, side: DevSide): Enemy | null {
  const def = ENEMIES[id];
  let at: { x: number; y: number } | null = null;
  if (side === 'auto') {
    // Objective units (fortress guns, convoys) have no way in of their own: they're found ahead.
    at = def.spawn === 'objective' ? openSpot(w, def, frameRight(w.frame) + SPAWNER.coverBand[0]) : arrival(w, id);
  } else if (side !== 'near') {
    at = entryPoint(w, def, side);
  }
  at ??= nearSpot(w, def);
  return at ? spawnEnemy(w, id, at.x, at.y) : null;
}

/** Open ground on screen, well ahead of the hull. */
function nearSpot(w: World, def: EnemyDef): { x: number; y: number } | null {
  const b = w.behemoth;
  const ahead = frameRight(w.frame) - b.x;
  for (const k of [0.6, 0.5, 0.7, 0.4, 0.8, 0.3, 0.9]) {
    const at = openSpot(w, def, b.x + ahead * k);
    if (at) return at;
  }
  return null;
}

/** Every component, add-on, armor zone, deck module, and trailer part back to full; a burning reactor put out; Immobilized ends. */
export function devRepair(w: World): void {
  const b = w.behemoth;
  const fill = (i: Integrity | null | undefined) => {
    if (i) i.hp = i.max;
  };
  for (const i of [b.treads, ...b.drive, b.sensors, b.fireControl, b.magazine, b.reactor]) fill(i);
  mapArcs((arc) => fill(b.armor[arc]));
  for (const h of b.hardpoints) fill(h.integrity);
  for (const a of b.addons) fill(a.integrity);
  for (const bay of b.deck) fill(bay?.integrity);
  if (b.trailer) {
    fill(b.trailer.armor);
    for (const bay of b.trailer.bays) fill(bay?.integrity);
  }
  if (b.destroyed) return;
  b.reactorFuse = null;
  if (b.immobilized) {
    b.immobilized = false;
    endLastStand(w);
  }
}

/** Every gun's ammo to a full load, and the capacitor charged. */
export function devRearm(w: World): void {
  const b = w.behemoth;
  for (const h of b.hardpoints) {
    const full = h.weapon?.ammo;
    if (h.ammo !== null && full !== undefined) h.ammo = Math.max(h.ammo, full);
  }
  b.power.stored = b.power.max;
}

/** God mode on or off (`BehemothState.invulnerable`). */
export function setInvulnerable(w: World, on: boolean): void {
  w.behemoth.invulnerable = on;
}

/** Destroys every live enemy (as if shot: they count as kills and pay salvage). Returns how many. */
export function devKillAll(w: World): number {
  const live = w.enemies.filter((e) => e.alive);
  for (const e of live) destroyEnemy(w, e, 'shot');
  return live.length;
}

/** The alert clock's next wave goes out on the next step. */
export function devWave(w: World): void {
  w.encounter.alert.next = 0;
}

/** The extraction line moves to the hull: the battle is won on the next step (if it can still move). */
export function devExtract(w: World): void {
  w.exitX = Math.min(w.exitX, w.behemoth.x);
}

/** Switches the battle's condition (SPEC §4.6) mid-battle; a new storm squalls soon. */
export function devCondition(w: World, id: ConditionId | null): void {
  w.condition = createCondition(id, w.seed, w.time + STORM_SOON);
}

/**
 * A Pursuit's Monolith (`sim/monolith.ts`) moved, set off, or killed: `up` brings its prow onto the
 * machine (caught, from the next step), `back` puts it out at the lead's ceiling, `volley` has its
 * batteries fire now (once it's off the machine), `rocket` launches its heavy rocket now (the
 * same), `bays` opens its bays now, `kill` makes it
 * destroy itself as if its command post had fallen (the post, if it still stands, is left; the
 * alert clock runs on). False where there's no live Monolith.
 */
export function devMonolith(w: World, order: 'up' | 'back' | 'volley' | 'rocket' | 'bays' | 'kill'): boolean {
  const m = w.monolith;
  if (!m?.alive) return false;
  if (order === 'kill') destroyMonolith(w);
  else if (order === 'volley') m.volleyIn = 0;
  else if (order === 'rocket') m.rocketIn = 0;
  else if (order === 'bays') m.bayIn = 0;
  else m.x = towedFootprint(w.behemoth).x0 - (order === 'up' ? 0 : m.ceiling);
  return true;
}

/** How far from the hull's middle a dev missile salvo starts, and how far apart its missiles are. */
const SALVO = { range: 170, gap: 10 };

/**
 * An enemy missile salvo at the hull: `count` of the missile launcher's missiles, fired from
 * `SALVO.range` off on one side (ahead, behind, left, or right of the hull), homing on it as every
 * enemy missile does. For testing point defense, sentinels, and ECM. Returns how many flew.
 */
export function devMissileSalvo(w: World, count: number, side: WaveSide = 'ahead'): number {
  const b = w.behemoth;
  if (b.destroyed) return 0;
  const a = b.heading + { ahead: 0, behind: Math.PI, left: -Math.PI / 2, right: Math.PI / 2 }[side];
  const cx = b.x + Math.cos(a) * SALVO.range;
  const cy = b.y + Math.sin(a) * SALVO.range;
  for (let i = 0; i < count; i++) {
    const off = (i - (count - 1) / 2) * SALVO.gap;
    const x = cx - Math.sin(a) * off;
    const y = cy + Math.cos(a) * off;
    spawnProjectile(w, 'enemy', WEAPONS.launcherMissiles, x, y, Math.atan2(b.y - y, b.x - x));
  }
  return count;
}

/**
 * A combat drone bay's key (its gun's auto group) on with every docked drone put out now (from every
 * bay of the kind, in a deck bay or the trailer in tow), or off, which sends them home and keeps
 * them there. Returns how many went out (0 for a recall).
 */
export function devDrones(w: World, kind: 'sentinels' | 'hunters', order: 'launch' | 'recall'): number {
  const bay = baySites(w.behemoth).find((x) => x.live && x.bay?.def.kind === kind)?.bay;
  if (!bay || (bay.def.kind !== 'sentinels' && bay.def.kind !== 'hunters')) return 0;
  w.behemoth.autoEnabled[(WEAPONS[bay.def.gun].autoGroup ?? 1) - 1] = order === 'launch';
  return order === 'launch' ? launchDrones(w, kind) : 0;
}

/**
 * A BFR reloaded and lit (a deck bay's, or the trailer's in tow), aimed `ahead` past the hull's nose
 * straight down its line (held to the rocket's range from the cradle). False if no cradle is
 * aboard and working, or one is already burning.
 */
export function devBfr(w: World, ahead: number): boolean {
  const b = w.behemoth;
  const aboard = new Set(baySites(b).flatMap((site) => (site.live ? [site.id] : [])));
  const h = b.hardpoints.find((x) => aboard.has(x.slot.id) && x.weapon?.projectile.kind === 'shell' && x.weapon.projectile.ignition !== undefined && x.integrity.hp > 0);
  if (!h || !h.weapon || h.ignition || b.destroyed || b.reactorFuse !== null) return false;
  const spec = h.weapon.projectile as ShellSpec;
  h.ammo = h.weapon.ammo ?? null;
  h.cooldown = 0;
  const reach = b.chassis.length / 2 + ahead;
  light(w, h, h.weapon, spec, b.x + Math.cos(b.heading) * reach, b.y + Math.sin(b.heading) * reach);
  return true;
}
