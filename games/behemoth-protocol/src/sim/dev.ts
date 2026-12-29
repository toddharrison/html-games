import { stormy, type ConditionId } from '../content/conditions';
import { ENEMIES, type EnemyDef, type EnemyId, type WaveSide } from '../content/enemies';
import { enemyGenOf, enemyName } from '../content/enemyGens';
import { MATERIALS } from '../content/terrain';
import type { ArmorKind, Gen } from '../content/upgrades';
import { CHASER, CONDITION, FIRE, SPAWNER, TERRAIN_GEN, TRENCH } from '../content/tuning';
import { WEAPONS, type ShellSpec } from '../content/weapons';
import { firstGen, genOf, weaponName } from '../content/weaponGens';
import { baySites, hullBox, hullToWorld, mapArcs, mountPosition, mountWorldAngle, towedFootprint, type ComponentId, type Integrity } from './behemoth';
import { warn } from './chaser';
import { createCondition } from './conditions';
import { launchDrones } from './drones';
import { ashore, landNear } from './banks';
import { waterNear } from './boat';
import { arrival } from './encounter';
import { planStretch } from './endless';
import { destroyEnemy, spawnEnemy } from './enemies';
import { aloft, type Enemy } from './entities';
import { fireKey, splashFuel } from './fire';
import { frameRight, inFrame } from './frame';
import { holdJump, nearest } from './jumpTroops';
import { endLastStand } from './lastStand';
import { destroyMonolith } from './monolith';
import { componentAt, goAboard, layCharge, sapperTargetKind, setCharge, startClimb } from './sappers';
import { entryPoint, openSpot } from './spawner';
import { holds, lineToHull, parkSpots, placeRadar, radarGround, stepRadars } from './radar';
import { controlsSwitched, scramblerLocks } from './scrambler';
import { light, shootBeam, spawnProjectile } from './weapons';
import { firePulse } from './emp';
import { sidePoint } from './ai/carrier';
import { drawLoad, fieldApc, type ApcLoad } from './apc';
import { commandable, commanders, commandedBy, placeJeep } from './command';
import { pullOut, standPost } from './objective';
import { spawnPool } from './pools';
import { blast } from './trailer';
import { hashSeed, Rng } from './rng';
import { digTrench, trenchDug, trenchPlaces } from './trenches';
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

/**
 * Spawns a unit at a generation (SPEC §8.2a; missing, Gen 1: a regiment's riflemen and a jump pair all at
 * it); null if there was no ground to put it on (for a boat: no water it floats on in view).
 */
export function devSpawn(w: World, id: EnemyId, side: DevSide, gen?: Gen): Enemy | null {
  const def = ENEMIES[id];
  let at: { x: number; y: number } | null = null;
  if (side === 'auto') {
    // Objective units (fortress guns, convoys) have no way in of their own: they're found ahead.
    at = def.spawn === 'objective' ? openSpot(w, def, frameRight(w.frame) + SPAWNER.coverBand[0]) : arrival(w, id);
  } else if (side !== 'near') {
    at = entryPoint(w, def, side);
  }
  at ??= nearSpot(w, def);
  return at ? spawnEnemy(w, id, at.x, at.y, gen) : null;
}

/** Open ground on screen, well ahead of the hull; for a boat, the water it floats on nearest there, in view and not under the hull. */
function nearSpot(w: World, def: EnemyDef): { x: number; y: number } | null {
  const b = w.behemoth;
  const ahead = frameRight(w.frame) - b.x;
  if (def.spawn === 'water') return waterNear(w, def, b.x + ahead * 0.6, b.y, w.frame.config.width);
  for (const k of [0.6, 0.5, 0.7, 0.4, 0.8, 0.3, 0.9]) {
    const at = openSpot(w, def, b.x + ahead * k);
    if (at) return at;
  }
  return null;
}

/**
 * Whether a lever that puts a unit by the hull may put one of this definition at a point: anywhere it
 * otherwise would on a battle with no river; on a river battle only ashore on the land side (`ashore`,
 * sim/banks.ts), never on the water or the far bank, troops who could wade the river included.
 */
function onLand(w: World, def: EnemyDef, x: number, y: number): boolean {
  return w.terrain.waterway() === null || ashore(w.terrain, def, x, y);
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

/**
 * The hull's armor made `kind` (null: composite) at the grade it has, for the rest of the battle and
 * after it (SPEC §5.7). A Gen 1 composite armor is no fit at all, as a hull starts.
 */
export function devArmorKind(w: World, kind: ArmorKind | null): void {
  const u = w.behemoth.upgrades;
  const gen = u.armorFit?.gen ?? 1;
  if (kind) u.armorFit = { gen, kind };
  else if (gen > 1) u.armorFit = { gen };
  else delete u.armorFit;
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

/** The extraction line moves to the hull: the battle is won on the next step (if it can still move). Nothing in an endless world, which has none. */
export function devExtract(w: World): void {
  if (w.endless) return;
  w.exitX = Math.min(w.exitX, w.behemoth.x);
}

/**
 * An endless run's next supply line moves to the hull: it is crossed on the next step (if the hull
 * can still move), and the lines after it are counted from there. The posts not yet met are laid
 * again as the stretches now run, so what lies ahead is the next stretch's fight. Nothing in any
 * other world.
 */
export function devSupplyLine(w: World): void {
  const e = w.endless;
  if (!e || e.nextX <= w.behemoth.x) return;
  e.nextX = w.behemoth.x;
  w.encounter.posts.length = 0;
  planStretch(w, e.line + 1, e.nextX);
}

/** Switches the battle's condition (SPEC §4.6) mid-battle; a new storm squalls soon. */
export function devCondition(w: World, id: ConditionId | null): void {
  w.condition = createCondition(id, w.seed, w.time + STORM_SOON);
}

/** Where *Strike ahead* marks its strike: this far before where the hull's middle will be when it lands, on its line. */
const DEV_STRIKE = { ahead: 120 };

/**
 * A lightning strike for looking at (SPEC §4.6, §11.5 "Storms"), in a thunderstorm only: a mark put
 * down as the sim's own lightning puts one (`sim/lightning.ts`), `ahead` `DEV_STRIKE.ahead` before
 * the hull on its line, or on the hull, each where the hull will be when it lands (its middle,
 * carried on by its velocity), so it shows its warning for `CONDITION.lightning.warn`
 * seconds and then lands as any strike does: on the nearest unit within reach of the mark, or the
 * ground, leaping on, with its flash. Its own schedule and stream are untouched, so the squall's own
 * strikes come as they would. Returns what it did, for the console to show.
 */
export function devStrike(w: World, where: 'ahead' | 'hull'): string {
  const lt = w.condition?.lightning;
  if (!lt) return 'No lightning: not a thunderstorm';
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const L = CONDITION.lightning;
  const [x, y] = [b.x + b.vx * L.warn + (where === 'ahead' ? DEV_STRIKE.ahead : 0), b.y + b.vy * L.warn];
  lt.marks.push({ x, y, lands: w.time + L.warn });
  w.events.push({ type: 'lightningMark', x, y, time: L.warn });
  return `Strike marked ${where === 'ahead' ? `${DEV_STRIKE.ahead} ahead` : 'on the hull'}: it lands in ${L.warn} s`;
}

const DEV_BLAST = { ahead: 100 };

/**
 * A blast for looking at (SPEC §11.5 "The lights" *Streetlights*: a lamp post a blast reaches is
 * knocked flat): the heavy cannon's HE shell's burst (its radius and damage), `DEV_BLAST.ahead`
 * before the hull's middle on its line, through the sim's own blast as a mine's is (`blast`,
 * sim/trailer.ts: its `explosion` event, the units and ground it reaches), on any hull and with no
 * shell fired. Returns what it did, for the console to show.
 */
export function devBlast(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const shell = WEAPONS.heavyCannon.projectile as ShellSpec;
  const [c, s] = [Math.cos(b.heading), Math.sin(b.heading)];
  const [x, y] = [b.x + DEV_BLAST.ahead * c, b.y + DEV_BLAST.ahead * s];
  const kills = blast(w, x, y, shell.blastRadius, shell.damage, 'blast');
  return `A shell's blast ${DEV_BLAST.ahead} ahead (radius ${shell.blastRadius})${kills ? `: ${kills} killed` : ''}`;
}

/** How long a squall the dev console blows in holds at full strength, in seconds (the middle of `CONDITION.storm.length`). */
const DEV_SQUALL_HOLD = (CONDITION.storm.length[0] + CONDITION.storm.length[1]) / 2;

/**
 * A storm's squall moved on its own schedule (SPEC §4.6 "Storm"; `ConditionState.gust`), in a storm
 * or a thunderstorm only: `in` blows one in now, building from where it stands on the squall's own
 * ramp (`CONDITION.storm.ramp`) to full and holding `DEV_SQUALL_HOLD` s; `out` has the one blowing
 * die away now from where it stands, on the same ramp; `now` (for `?squall=`, at a battle's start)
 * has one at full from this step. The sim's own stepping does the rest, so `squall` never steps
 * (but for `now`), and the next squall is drawn as usual once this one has died. Returns what it
 * did, for the console to show.
 */
export function devSquall(w: World, how: 'in' | 'out' | 'now'): string {
  const c = w.condition;
  if (!c || !stormy(c.id)) return 'No squalls: not a storm';
  const { ramp } = CONDITION.storm;
  const t = w.time;
  const blowing = c.gust !== null && t >= c.gust.start && t < c.gust.end;
  if (how === 'out') {
    if (!blowing || c.squall <= 0) return 'No squall blowing';
    // Dying away from where it stands: the die-away's start set so its ramp is at `squall` now.
    const ease = t - (1 - c.squall) * ramp;
    c.gust = { start: ease - ramp, full: ease, ease, end: ease + ramp };
    return 'The squall dies away';
  }
  if (how === 'in' && blowing && t < c.gust!.ease) return 'A squall is blowing already';
  // Building from where it stands (from nothing between squalls; from what is left of one dying away), or at full now.
  const start = how === 'now' ? t - ramp : t - c.squall * ramp;
  const full = start + ramp;
  c.gust = { start, full, ease: full + DEV_SQUALL_HOLD, end: full + DEV_SQUALL_HOLD + ramp };
  if (how === 'now') {
    // At full from this step, told as the sim tells a squall rising (its banner).
    c.squall = 1;
    w.events.push({ type: 'squall', rising: true });
  }
  return how === 'now' ? 'A squall at full' : 'A squall blows in';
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

/**
 * Destroys one of a Breach wall's armed positions as if it had been shot: the unit standing on it
 * goes through the sim's own `destroyEnemy` (counted and paid as a target destroyed, its wreck as
 * any), and every other position is left standing. Of the positions still standing at `at` (sim
 * places of positions' middles, within half a tile; none given: any position), the one nearest the
 * hull. Says what it did, or that no wall gun stands there.
 */
export function devBreakWall(w: World, at: readonly { x: number; y: number }[] = []): string {
  const plan = w.terrain.fortress();
  const ts = w.terrain.tileSize;
  const b = w.behemoth;
  const x = plan ? (plan.col + 0.5) * ts : NaN;
  const spots = plan ? plan.embrasures.map(([a, z]) => ((a + z) / 2) * ts) : [];
  const near = (e: Enemy) => (at.length === 0 || at.some((p) => Math.abs(p.x - e.x) < ts / 2 && Math.abs(p.y - e.y) < ts / 2));
  const standing = w.enemies.filter((e) => e.alive && Math.abs(e.x - x) < 0.5 && spots.some((y) => Math.abs(e.y - y) < 0.5) && near(e));
  const e = standing.sort((p, q) => Math.hypot(p.x - b.x, p.y - b.y) - Math.hypot(q.x - b.x, q.y - b.y))[0];
  if (!e) return plan ? 'No wall gun standing there (they are placed as the frame comes within 110 of the wall)' : 'No Breach wall';
  destroyEnemy(w, e, 'shot');
  const left = w.enemies.filter((o) => o.alive && Math.abs(o.x - x) < 0.5 && spots.some((y) => Math.abs(o.y - y) < 0.5)).length;
  const gen = enemyGenOf(e.def);
  return `Destroyed the ${gen > 1 ? enemyName(e.def.id, gen) : e.def.name.toLowerCase()} at ${Math.round(e.y)} across; ${left} standing`;
}

/** How far ahead of the hull's middle *Drop ahead* looks for a bridge (the ground is laid that far for it). */
const SPAN_AHEAD = 1200;

/**
 * Brings a road bridge down as if it had been shot out (SPEC §W4: its wreckage blocks the channel to
 * every boat while it is near the view, `wreckShut`): the nearest standing road bridge, girder or light, or a city's overpass, ahead of the hull's middle or
 * behind it, on the ground that is laid (ahead, `SPAN_AHEAD` is laid for it; behind, what the battle
 * still keeps). It falls through the terrain's own `damage`, so the whole span goes, its wreckage
 * lies in the river, and what stands on it or floats under it is lost as in play. A span the hull is
 * on is both ahead of its middle and behind it. Says what it did, or that there is none.
 */
export function devDropSpan(w: World, where: 'ahead' | 'behind'): string {
  const t = w.terrain;
  const ts = t.tileSize;
  const b = w.behemoth;
  if (where === 'ahead') t.ensure(frameRight(w.frame), b.x + SPAN_AHEAD);
  const cols = where === 'ahead' ? [Math.floor(b.x / ts), Math.floor((b.x + SPAN_AHEAD) / ts)] : [Math.floor(w.frame.left / ts) - 2 * TERRAIN_GEN.chunkCols, Math.floor(b.x / ts)];
  let best: { col: number; row: number } | null = null;
  for (let col = cols[0]!; col <= cols[1]!; col++) {
    for (let row = 0; row < t.rows; row++) {
      const tile = t.tile(col, row);
      if (!tile || (tile.mat !== 'bridge' && tile.mat !== 'lightBridge' && tile.mat !== 'overpass') || (tile.state !== 'intact' && tile.state !== 'damaged')) continue;
      const x = (col + 0.5) * ts;
      if (where === 'ahead' ? x > b.x && (!best || col < best.col) : x < b.x && (!best || col > best.col)) best = { col, row };
    }
  }
  if (!best) return `No standing road bridge ${where}`;
  const kind = { bridge: 'girder bridge', lightBridge: 'light bridge', overpass: 'overpass' }[t.tile(best.col, best.row)!.mat as 'bridge' | 'lightBridge' | 'overpass'];
  const at = w.events.length;
  t.damage(best.col, best.row, Infinity, w.events);
  const fell = w.events.slice(at).find((ev) => ev.type === 'bridgeCollapse');
  const far = Math.round(Math.abs((fell?.x ?? (best.col + 0.5) * ts) - b.x));
  // What is true of where it fell: water (its wreck blocks boats), a rail cutting's floor, the boulevard (an overpass), a dry bed, or ice.
  const onto = t.tile(best.col, best.row)!.mat;
  const lies =
    fell?.type === 'bridgeCollapse' && !fell.dry
      ? 'it blocks boats until well behind the view'
      : onto === 'cutting'
        ? "it lies on the cutting's floor"
        : onto === 'road'
          ? 'it lies on the boulevard'
          : onto === 'wadi'
            ? 'it lies on the dry bed'
            : 'it lies on the ice';
  return `Dropped the ${kind} ${far} ${where}: ${lies}`;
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

/**
 * A sapper team (SPEC §7.5) put straight into one of its states, on any hull, whatever its speed:
 * - `climb`: at the hull's side, climbing now (a hull at or over the boarding speed throws it off
 *   on the next step, as in play: brake first, or freeze the enemy);
 * - `aboard`: on the deck now, crossing to `component` (or its own pick);
 * - `set`: its charge set against `component` now, the fuse running, and the team jumping clear;
 * - `laid`: its charge laid on the hull's line ahead (the warning's worth of travel past the nose; on
 *   a river battle the first dry ground on the land side from there), and the team falling back to fire it.
 * `component`: the main gun's slot, another armed mount on the hull, `sensors`, or `reactor`.
 * Returns what it did, or why it did nothing, for the console to show.
 */
export function devSappers(w: World, state: 'climb' | 'aboard' | 'set' | 'laid', component?: ComponentId): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to board';
  if (component !== undefined && !sapperTargetKind(b, component)) return `Sappers don't go for ${component}`;
  const d = ENEMIES.sappers.sappers!;
  const box = hullBox(b);
  if (state === 'laid') {
    const warned = Math.max(b.vx, d.boardSpeed) * d.ground.warn;
    // On a river battle, the first dry ground on the land side along the hull's line from there, a tile at a time.
    for (let k = 0; k <= LAID_TILES; k++) {
      const ahead = warned + k * w.terrain.tileSize;
      const at = hullToWorld(b, { x: box.hl + ahead, y: 0 });
      if (!onLand(w, ENEMIES.sappers, at.x, at.y)) continue;
      layCharge(w, spawnEnemy(w, 'sappers', at.x, at.y));
      return `Charge laid ${Math.round(ahead)} ahead`;
    }
    return "No dry ground on the hull's line ahead for a charge";
  }
  // Amidships, on the right-hand side.
  const side = hullToWorld(b, { x: 0, y: box.hw });
  const e = spawnEnemy(w, 'sappers', side.x, side.y);
  if (state === 'climb') {
    startClimb(w, e, 0, box.hw);
    return 'Sappers climbing the hull';
  }
  e.ai.sap = { phase: 'deck', charge: true, t: 0, hx: 0, hy: box.hw, target: null };
  if (state === 'aboard') {
    if (!goAboard(w, e, component)) {
      e.alive = false;
      return 'Nothing left on the hull to go for';
    }
    return `Sappers aboard, going for ${e.ai.sap.target}`;
  }
  // At the component, the charge going down this moment.
  const target = component ?? b.hardpoints.find((h) => sapperTargetKind(b, h.slot.id) === 'main')?.slot.id ?? 'reactor';
  const at = componentAt(b, target, 0, box.hw);
  Object.assign(e.ai.sap, { hx: at.x, hy: at.y, target });
  setCharge(w, e);
  return `Charge set on ${w.hullCharges[w.hullCharges.length - 1]!.component}, ${d.fuse} s`;
}

/** How many tiles past the warning's worth of travel `devSappers` looks along the hull's line for dry ground to lay a charge on (a river battle only). */
const LAID_TILES = 8;

/**
 * Jump troops (SPEC §7.7) for looking at, on any hull, frozen or not. A pair is put beside the hull
 * (`out` from its right-hand side amidships, or its left, on the nearest ground a soldier stands on;
 * on a river battle, the pair on dry ground on the land side) only when none is alive; then:
 * - `leap`: every soldier let go, leapfrogging as in play;
 * - `air`: one soldier of each pair held at the top of a leap (the one already up, if any), the other
 *   on the ground; a lone survivor in the air;
 * - `ground`: every soldier held on the ground (it still turns and fires).
 * A hold lasts until another state is set. Returns what it did, for the console to show.
 */
export function devJumpTroops(w: World, state: 'leap' | 'air' | 'ground'): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to fight';
  const def = ENEMIES.jumpTroops;
  let added = '';
  if (!w.enemies.some((e) => e.alive && e.def.jump)) {
    const out = hullBox(b).hw + def.jump!.out;
    const { gap } = def.jump!;
    // Both of the pair on the land side: the first here, his partner `gap` across the field from him (whichever way is on it).
    const land = (x: number, y: number) => onLand(w, def, x, y) && [gap, -gap].every((dy) => y + dy <= def.radius || y + dy >= w.terrain.height - def.radius || onLand(w, def, x, y + dy));
    let at: { x: number; y: number } | null = null;
    for (const side of [out, -out]) {
      const p = hullToWorld(b, { x: 0, y: side });
      at ??= nearest(w, def, p.x, p.y, 0, land);
    }
    if (!at) return 'No ground beside the hull for jump troops';
    spawnEnemy(w, 'jumpTroops', at.x, at.y);
    added = 'Pair added; ';
  }
  const live = w.enemies.filter((e) => e.alive && e.def.jump);
  if (state !== 'air') {
    for (const e of live) holdJump(w, e, state === 'ground' ? 'ground' : null);
    return added + (state === 'ground' ? `${live.length} held on the ground` : `${live.length} leaping`);
  }
  const held = new Set<Enemy>();
  for (const e of live) {
    if (held.has(e)) continue;
    const partner = live.find((o) => o.id === e.ai.jump?.partner);
    const up = partner && aloft(partner) && !aloft(e) ? partner : e;
    holdJump(w, up, 'air');
    held.add(up);
    const down = up === e ? partner : e;
    if (down) {
      holdJump(w, down, 'ground');
      held.add(down);
    }
  }
  return added + `${live.filter(aloft).length} held in the air, ${live.filter((e) => !aloft(e)).length} on the ground`;
}

/**
 * A mobile radar (SPEC §7.8) for looking at, on any hull, frozen or not: in the frame ahead of the
 * hull, off its line on whichever side has ground (on a river battle, the land side's) and a clear view of it, beside a field battery or a
 * missile launcher put down with it (`beside`), or alone. It takes its track at once if it can (the
 * `radarTrack` event with it). Returns what it did, for the console to show.
 */
export function devRadar(w: World, beside: 'battery' | 'launcher' | 'none'): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to track';
  const radar = ENEMIES.mobileRadar;
  const gunId: EnemyId | null = beside === 'battery' ? 'artillery' : beside === 'launcher' ? 'missileLauncher' : null;
  const out = (radar.behavior.kind === 'spotter' ? radar.behavior.park : 0) + DEV_RADAR.out;
  let e: Enemy | null = null;
  for (const dx of DEV_RADAR.ahead) {
    for (const side of [1, -1]) {
      const x = b.x + dx;
      if (e || !inFrame(w.frame, { x, def: radar })) continue;
      if (!gunId) {
        const y = b.y + side * out;
        if (radarGround(w, radar, x, y) && onLand(w, radar, x, y) && lineToHull(w, x, y)) e = spawnEnemy(w, radar.id, x, y);
        continue;
      }
      const y = b.y + side * DEV_RADAR.out;
      const gun = ENEMIES[gunId];
      if (!radarGround(w, gun, x, y) || w.terrain.blocksShotAt(x, y) || !onLand(w, gun, x, y)) continue;
      // Only where the radar has a spot by the gun with a view of the hull.
      const spot = parkSpots(w, { x, y }, out - DEV_RADAR.out).find((s) => radarGround(w, radar, x + s.dx, y + s.dy) && onLand(w, radar, x + s.dx, y + s.dy) && lineToHull(w, x + s.dx, y + s.dy));
      if (spot) e = placeRadar(w, spawnEnemy(w, gunId, x, y));
    }
  }
  if (!e) return 'No ground in view of the hull for a radar';
  stepRadars(w);
  const what = gunId ? `Radar beside a ${ENEMIES[gunId].name.toLowerCase()}` : 'Radar alone';
  return `${what}, ${e.ai.radar?.track ? 'tracking' : 'no track yet'}`;
}

/**
 * A scrambler (SPEC §7.15) for looking at, on any hull, frozen or not: in the frame ahead of the hull, as
 * far off its line as it keeps (its spotter's `off`), on whichever side has ground (on a river battle, the
 * land side's) and a clear view of it, clear of a unit already there (so each call adds one). It starts
 * taking its lock at once if it can (the `scramblerLocking` event with it), and the battle's own steps take
 * it on from there, so the lock takes hold after its warning's steps; the other scramblers' locks are left
 * as they are. Returns what it did, for the console to show.
 */
export function devScrambler(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to lock on';
  const def = ENEMIES.scrambler;
  const off = def.behavior.kind === 'spotter' ? def.behavior.off : 0;
  let e: Enemy | null = null;
  for (const dx of DEV_RADAR.ahead) {
    for (const side of [1, -1]) {
      const x = b.x + dx;
      const y = b.y + side * off;
      if (e || !inFrame(w.frame, { x, def }) || w.enemies.some((o) => o.alive && Math.hypot(o.x - x, o.y - y) < 2 * def.radius)) continue;
      if (radarGround(w, def, x, y) && onLand(w, def, x, y) && lineToHull(w, x, y)) e = spawnEnemy(w, def.id, x, y);
    }
  }
  if (!e) return 'No ground in view of the hull for a scrambler';
  // Its own lock started as the battle's step starts one (`stepScramblers`, sim/scrambler.ts), and no other
  // scrambler's stepped: the battle's next step takes every lock on from here.
  const s = (e.ai.scrambler ??= { lock: null, held: false });
  if (holds(w, e)) {
    s.lock = 0;
    w.events.push({ type: 'scramblerLocking', id: e.id, x: e.x, y: e.y, ...(w.scramblerLocked ? {} : { first: true as const }) });
    w.scramblerLocked = true;
  }
  return `Scrambler, ${e.ai.scrambler?.lock != null ? 'taking its lock' : 'no lock yet'}`;
}

/** The console's line for the scramblers: each taking its lock and how far, how many hold one, and whether the controls are switched. */
export function scramblerStatus(w: World): string {
  const locks = scramblerLocks(w);
  const taking = locks.filter((l) => !l.held).map((l) => `${Math.round(l.progress * 100)}%`);
  const held = locks.filter((l) => l.held).length;
  const what = [...(held > 0 ? [`${held} holding a lock`] : []), ...(taking.length > 0 ? [`taking its lock ${taking.join(', ')}`] : [])];
  return `${what.length > 0 ? what.join(', ') : 'none locking'}; controls ${controlsSwitched(w) ? 'SWITCHED' : 'your own'}`;
}

/**
 * The console's word for the battle's command post: its state (`CommandState`), but a mobile post's
 * `running` once it has pulled out and `escaped` once it got away over the extraction line; `none`
 * with no post.
 */
export function postStatus(w: World): string {
  const c = w.objective.command;
  if (!c) return 'none';
  if (c.state === 'standing' && c.mobile?.state === 'running') return 'running';
  if (c.state === 'lost' && c.mobile?.state === 'escaped') return 'escaped';
  return c.state;
}

/** Where `devRadar` puts things: this far ahead of the hull's middle (the first that fits), and the gun this far off its line (a field battery's shortest range is 90). */
const DEV_RADAR = { ahead: [120, 90, 150, 60, 180], out: 100 };

/**
 * A heavy laser tower (SPEC §7.11) for looking at: in the frame ahead of the hull and off its line
 * (`near`), or several screens ahead (`far`), on open ground (on a river battle, the land side's); reloaded and its emitter on the hull,
 * so it lays its lane at once. Returns what it did, for the console to show.
 */
export function devLaser(w: World, where: 'near' | 'far'): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to aim at';
  const def = ENEMIES.laserTower;
  const { ahead, out } = DEV_LASER[where];
  w.terrain.ensure(frameRight(w.frame), b.x + ahead + 4 * w.terrain.tileSize);
  for (let k = 0; k < 24; k++) {
    const x = b.x + ahead + Math.floor(k / 4) * w.terrain.tileSize;
    const y = b.y + (k % 2 === 0 ? 1 : -1) * out * (1 + (k % 4 >> 1));
    if (!radarGround(w, def, x, y) || w.terrain.blocksShotAt(x, y) || !onLand(w, def, x, y)) continue;
    const e = spawnEnemy(w, def.id, x, y);
    e.cooldown = 0;
    e.turret = Math.atan2(b.y + b.vy * def.aimTime - y, b.x + b.vx * def.aimTime - x);
    return `Heavy laser tower ${where === 'near' ? 'ahead, in view' : `${Math.round(x - frameRight(w.frame))} past the frame`}`;
  }
  return 'No open ground for a laser tower';
}

/** Where `devLaser` puts its tower: this far ahead of the hull's middle, this far off its line (or twice that). */
const DEV_LASER = { near: { ahead: 170, out: 70 }, far: { ahead: 800, out: 40 } };

/**
 * An APC (SPEC §7.10) for looking at, on any hull, frozen or not, carrying `load` (or one drawn as a
 * post's is, from the battle's mix, or from every kind it carries if the mix fields none of those
 * that ride inside): `run`, put down in the frame near its leading edge, off the hull's line, to
 * make for its drop point as in play; `drop`, put down at its drop point, stopping there to unload
 * at once. On a river battle, only on the land side. Returns what it did, for the console to show.
 */
export function devApc(w: World, how: 'run' | 'drop', load: ApcLoad | null = null): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to fight';
  const def = ENEMIES.apc;
  const a = def.apc!;
  const rng = new Rng(hashSeed(w.seed, 0xa9c2, w.nextId));
  const cargo = load ?? drawLoad(rng, w.mix) ?? drawLoad(rng, { ...a.inside, ...a.riders })!;
  const d = def.behavior.kind === 'carrier' ? def.behavior : null;
  for (const side of [1, -1] as const) {
    // Where it drops, as its behavior has it; or near the frame's leading edge, farther out.
    const p = how === 'drop' && d ? sidePoint(w, def.radius, side, b.chassis.length / 2 + d.ahead, d.out) : sidePoint(w, def.radius, side, frameRight(w.frame) - b.x - def.radius - 12, (d?.out ?? 50) + 30);
    if (!radarGround(w, def, p.x, p.y) || !onLand(w, def, p.x, p.y)) continue;
    const e = fieldApc(w, cargo, p.x, p.y);
    e.ai.apc!.side = p.side;
    if (how === 'drop') {
      e.vx = 0;
      e.vy = 0;
      e.heading = 0;
      e.ai.apc!.phase = 'halt';
    }
    const what = `${cargo.inside.map((id) => ENEMIES[id].name).join(' + ')} inside, ${cargo.riders ? ENEMIES[cargo.riders].name : 'no one'} riding`;
    return `APC ${how === 'drop' ? 'unloading' : 'on its run'}: ${what}`;
  }
  return 'No open ground for an APC';
}

/**
 * An infantry regiment (SPEC §7.12) for looking at, as in play: its line put down across the field
 * through the hull's line, `near` (in view, `DEV_REGIMENT.near` ahead of the hull's middle, coming
 * into reach) or at the post line (`post`: past the frame's leading edge, where a post's units come
 * on). On a river battle the pack it fans out from is on dry ground on the land side; its line still
 * fans out across the field as a post's does. Returns what it did, for the console to show.
 */
export function devRegiment(w: World, where: 'near' | 'post'): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to fight';
  const at = regimentSpot(w, where === 'near' ? b.x + DEV_REGIMENT.near : frameRight(w.frame) + SPAWNER.spawnDistance);
  if (!at) return "No ground ahead for a regiment on the hull's side";
  const e = spawnEnemy(w, 'infantryRegiment', at.x, at.y);
  return `Infantry regiment ${where === 'near' ? 'ahead, in view' : 'at the post line'}: ${e.ai.regiment?.left ?? 1} riflemen`;
}

/** Where `devRegiment`'s near line goes: this far ahead of the hull's middle, a little past a rifle's reach. */
const DEV_REGIMENT = { near: 150 };

/**
 * Where a lever's regiment is bought at world x: on the hull's line; on a river battle, if that is not
 * dry ground on the land side, the nearest place along x's column that is (`landNear`). Null with none.
 */
function regimentSpot(w: World, x: number): { x: number; y: number } | null {
  const def = ENEMIES.infantryRegiment;
  const y = w.behemoth.y;
  return onLand(w, def, x, y) ? { x, y } : landNear(w.terrain, def, x, y);
}

/**
 * A trench for looking at (SPEC §4.5 "Trenches"), for the console's *Trench* lever and `?trench`: dug
 * across the field `TRENCH.ahead` past the frame's leading edge (so troops in it are past every hull's
 * sensor reach when it comes into view), with `squads` infantry squads in it, spread along it
 * `TRENCH.spacing` tiles apart either side of the tile nearest the lane (on a river battle, of its tiles
 * on the land side), each holding its spot. The
 * banner waits for it to come into view. Returns what it did, for the console to show.
 */
export function devTrench(w: World, squads: number): string {
  if (w.behemoth.destroyed) return 'No hull';
  const t = w.terrain;
  const ts = t.tileSize;
  const x = frameRight(w.frame) + TRENCH.ahead;
  t.ensure(x - 2 * ts, x + (TRENCH.kinks + 2) * ts);
  const col = Math.floor(x / ts);
  const tiles = digTrench(t, col, 0, t.rows - 1, w.events);
  if (tiles.length === 0) return 'No ground to dig ahead';
  trenchDug(w, tiles);
  // On a river battle, its squads only in the trench on the land side.
  const land = t.waterway() ? tiles.filter(([c, r]) => onLand(w, ENEMIES.infantry, (c + 0.5) * ts, (r + 0.5) * ts)) : tiles;
  const places = trenchPlaces(land, t.laneY((col + 0.5) * ts), ts, squads);
  for (const at of places) spawnEnemy(w, 'infantry', at.x, at.y).ai.anchor = at;
  const placed = places.length;
  return `Trench ahead: ${tiles.length} tiles, ${placed === 0 ? 'empty' : `${placed} ${placed === 1 ? 'squad' : 'squads'} in it`}`;
}

/**
 * The tank the brake brings (SPEC §7.14, `sim/chaser.ts`) sent now, warning and all: the warning
 * naming `kind` goes up this step and the tank drives on `CHASER.warning` s later, as when the count
 * fills. One at a time, never in a Pursuit or the last stand, and not with it switched off. Returns
 * what it did, for the console to show.
 */
export function devChaser(w: World, kind: EnemyId): string {
  const c = w.chaser;
  if (c.off || !CHASER.on) return 'Switched off (?chaser=off)';
  if (w.monolith) return 'None in a Pursuit';
  if (w.lastStand) return 'None in the last stand';
  if (c.tank) return 'One is on the field already';
  warn(w, kind);
  return `${ENEMIES[kind].name} closing: on in ${CHASER.warning} s`;
}

/**
 * `?chaser=` (SPEC §7.14): `off`, none this battle; `now`, the count full at the start (the warning
 * at once, the tank `CHASER.warning` s in); `short`, the count fills in `CHASER.devShort` s.
 */
export function devChaserSetup(w: World, how: 'off' | 'now' | 'short'): void {
  if (how === 'off') w.chaser.off = true;
  else if (how === 'short') w.chaser.base = CHASER.devShort;
  else if (!w.monolith) warn(w);
}

/**
 * A command jeep (SPEC §7.13) for looking at, in view ahead of the hull: behind units for it to
 * command (`guns`: a gun emplacement, a light tank, and an infantry squad ahead and off the hull's
 * line, on ground they stand on; `regiment`: an infantry regiment's line, `devRegiment`'s near), or
 * alone off the hull's line. On a river battle, each on dry ground on the land side (a regiment's pack;
 * its line fans out as a post's does). Each call adds one. Returns what it did, for the console to show.
 */
export function devJeep(w: World, beside: 'guns' | 'regiment' | 'alone'): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull to fight';
  const start = w.enemies.length;
  if (beside === 'regiment') {
    const at = regimentSpot(w, b.x + DEV_REGIMENT.near);
    if (!at) return "No ground ahead for a regiment on the hull's side";
    spawnEnemy(w, 'infantryRegiment', at.x, at.y);
  } else if (beside === 'guns') {
    for (const [id, dx, dy] of DEV_JEEP.guns) {
      for (const side of [1, -1]) {
        const x = b.x + dx;
        const y = b.y + side * dy;
        if (radarGround(w, ENEMIES[id], x, y) && !w.terrain.blocksShotAt(x, y) && onLand(w, ENEMIES[id], x, y)) {
          spawnEnemy(w, id, x, y);
          break;
        }
      }
    }
  }
  const units = w.enemies.slice(start).filter(commandable);
  const jeep = placeJeep(w, units.length > 0 ? units : [{ x: b.x + DEV_JEEP.alone.ahead, y: b.y + DEV_JEEP.alone.off }]);
  // With no land near enough, `placeJeep` puts it where the first of its units stands, or the spot asked for alone: not on a river's far side.
  if (!onLand(w, jeep.def, jeep.x, jeep.y)) {
    jeep.alive = false;
    return "No ground for a command jeep on the hull's side";
  }
  const by = commanders(w);
  const led = units.filter((u) => commandedBy(by, u) === jeep).length;
  return units.length > 0 ? `Command jeep behind ${units.length} units, commanding ${led}` : 'Command jeep alone';
}

/** Where `devJeep` puts things: its units (kind, ahead of the hull's middle, off its line either side), or the jeep alone (ahead and off its line). */
const DEV_JEEP = {
  guns: [
    ['gunEmplacement', 150, 70],
    ['lightTank', 130, 100],
    ['infantry', 170, 40],
  ] as const satisfies readonly (readonly [EnemyId, number, number])[],
  alone: { ahead: 150, off: 100 },
};

/**
 * A mobile command post (SPEC §7.9) for looking at: `here` brings the battle's own, still to be
 * placed behind its wall, up to open ground on screen ahead, parked as it would be on its pad (a
 * bare one, no objective, in a battle without one); `run` sets every parked one running, as the hull
 * coming would. Returns what it did, for the console to show.
 */
export function devMobilePost(w: World, order: 'here' | 'run'): string {
  if (order === 'run') {
    const parked = w.enemies.filter((e) => e.alive && e.def.behavior.kind === 'getaway' && !e.ai.running);
    for (const e of parked) pullOut(w, e);
    return parked.length > 0 ? 'Mobile command post pulling out' : 'No mobile command post parked';
  }
  const at = nearSpot(w, ENEMIES.mobilePost);
  if (!at) return 'No open ground for a mobile command post';
  const c = w.objective.command;
  if (c?.mobile && c.state === 'waiting') {
    c.x = at.x;
    c.y = at.y;
    standPost(w, c);
    return "Mobile command post: the battle's own, parked ahead";
  }
  const e = spawnEnemy(w, 'mobilePost', at.x, at.y);
  e.heading = Math.PI;
  e.vx = 0;
  return 'Mobile command post, parked ahead (not an objective)';
}

/** Where the fire levers put what they set: this far ahead of the hull's middle, and how far round there the fire catches. */
const DEV_FIRE = { ahead: 150, reach: 48, wreck: { ahead: 110, out: 40 }, pool: { ahead: 80 } };

/**
 * A fire for looking at (SPEC §6 "Fire"): what burns round the burning thing nearest a point
 * `DEV_FIRE.ahead` before the hull, in the frame (a house, a wood, a hedge), or round the point
 * itself on open ground, is set alight as burning fuel lands (`splashFuel`): what burns catches and
 * burns as it would, and other ground (a field, a road) burns for `FIRE.fuel.burst` seconds. The
 * sim's own fire from then on (it spreads, smokes, and burns out); `FIRE.maxTiles` still holds.
 * Returns what it did, for the console to show.
 */
export function devFire(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const ts = w.terrain.tileSize;
  const ahead = b.x + DEV_FIRE.ahead;
  w.terrain.ensure(frameRight(w.frame), ahead + DEV_FIRE.ahead);
  // The nearest thing that burns, standing, between the hull's nose and the frame's leading edge.
  let at = { x: ahead, y: b.y };
  let best = Infinity;
  const last = Math.min(Math.floor(frameRight(w.frame) / ts), Math.floor((ahead + DEV_FIRE.ahead) / ts));
  for (let c = Math.floor((b.x + b.chassis.length) / ts); c <= last; c++) {
    for (let r = 0; r < w.terrain.rows; r++) {
      const t = w.terrain.tile(c, r);
      if (!t || !MATERIALS[t.mat].burns || (t.state !== 'intact' && t.state !== 'damaged')) continue;
      const [x, y] = [(c + 0.5) * ts, (r + 0.5) * ts];
      const d = Math.hypot(x - ahead, y - b.y);
      if (d < best) [best, at] = [d, { x, y }];
    }
  }
  const counts = { buildings: 0, woods: 0, other: 0, ground: 0 };
  for (let c = Math.floor((at.x - DEV_FIRE.reach) / ts); c <= Math.floor((at.x + DEV_FIRE.reach) / ts); c++) {
    for (let r = Math.max(0, Math.floor((at.y - DEV_FIRE.reach) / ts)); r <= Math.min(w.terrain.rows - 1, Math.floor((at.y + DEV_FIRE.reach) / ts)); r++) {
      if (Math.hypot((c + 0.5) * ts - at.x, (r + 0.5) * ts - at.y) > DEV_FIRE.reach) continue;
      splashFuel(w, c, r, FIRE.fuel.burst);
      const f = w.fires.get(fireKey(c, r));
      const mat = w.terrain.tile(c, r)?.mat;
      if (!f) continue;
      if (f.fuel !== undefined) counts.ground++;
      else if (mat === 'building') counts.buildings++;
      else if (mat === 'forest' || mat === 'hedgerow') counts.woods++;
      else counts.other++;
    }
  }
  const n = counts.buildings + counts.woods + counts.other + counts.ground;
  if (n === 0) return 'Nothing ahead would burn';
  const where = Number.isFinite(best) ? '' : ' (nothing standing burns there: the ground)';
  return `Alight ahead${where}: ${counts.buildings} buildings, ${counts.woods} woods and hedges, ${counts.other} other, ${counts.ground} ground`;
}

/**
 * A burning wreck for looking at (SPEC §6 "Fire"): a light tank put down on open ground ahead of the
 * hull, off its line (on a river battle, on the land side), and destroyed there as by a shot, so it brews up as in play (`destroyEnemy`,
 * `burnWreck`: its wreck burns `FIRE.fuel.wreck` seconds; the kill is counted and its salvage paid,
 * as *Kill all*'s are). Returns what it did, for the console to show.
 */
export function devWreck(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const def = ENEMIES.lightTank;
  const { ahead, out } = DEV_FIRE.wreck;
  w.terrain.ensure(frameRight(w.frame), b.x + ahead + 4 * w.terrain.tileSize);
  for (let k = 0; k < 24; k++) {
    const x = b.x + ahead + Math.floor(k / 4) * w.terrain.tileSize;
    const y = b.y + (k % 2 === 0 ? 1 : -1) * out * (1 + (k % 4 >> 1));
    if (!radarGround(w, def, x, y) || w.terrain.blocksShotAt(x, y) || !onLand(w, def, x, y)) continue;
    const e = spawnEnemy(w, def.id, x, y);
    destroyEnemy(w, e, 'shot');
    return w.fires.has(fireKey(Math.floor(x / w.terrain.tileSize), Math.floor(y / w.terrain.tileSize))) ? `Burning wreck ahead (${FIRE.fuel.wreck} s)` : 'Wreck ahead, but its ground would not burn';
  }
  return 'No open ground for a wreck';
}

/** Where *Smoke ahead* lays its smoke: a square `half` tiles either side of the tile this far before the hull's middle, on its line, hanging `seconds`. */
const DEV_SMOKE = { ahead: 150, half: 2, seconds: 12 };

/**
 * Thick smoke for looking at (SPEC §6 "Fire", §11.5 "Smoke"), with no fire under it: the tiles of
 * `DEV_SMOKE`'s square ahead of the hull are filled with the sim's own smoke (`w.smoke`) for
 * `DEV_SMOKE.seconds` (more where some already hangs), so it hides what stands in it as smoke does
 * in play, and thins out and goes as the sim's smoke does. Returns what it did, for the console.
 */
export function devSmoke(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const ts = w.terrain.tileSize;
  const { ahead, half, seconds } = DEV_SMOKE;
  const [col, row] = [Math.floor((b.x + ahead) / ts), Math.floor(b.y / ts)];
  let tiles = 0;
  for (let c = col - half; c <= col + half; c++) {
    for (let r = Math.max(0, row - half); r <= Math.min(w.terrain.rows - 1, row + half); r++) {
      const key = fireKey(c, r);
      w.smoke.set(key, Math.max(seconds, w.smoke.get(key) ?? 0));
      tiles++;
    }
  }
  return `Smoke ahead: ${tiles} tiles for ${seconds} s, nothing burning`;
}

/**
 * A plasma pool for looking at (SPEC §6): the plasma thrower's own (`WEAPONS.plasmaThrower`: 13 px,
 * burning 3 s) laid on dry ground `DEV_FIRE.pool.ahead` before the hull, on its line, so the hull
 * drives into it as it burns out. Returns what it did, for the console to show.
 */
export function devPlasma(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const spec = WEAPONS.plasmaThrower.projectile;
  if (spec.kind !== 'shell' || !spec.pool) return 'No plasma pool in the plasma thrower';
  const ts = w.terrain.tileSize;
  w.terrain.ensure(frameRight(w.frame), b.x + DEV_FIRE.pool.ahead + 8 * ts);
  for (let k = 0; k < 8; k++) {
    const before = w.pools.length;
    spawnPool(w, b.x + DEV_FIRE.pool.ahead + k * ts, b.y, spec, spec.pool);
    if (w.pools.length > before) return `Plasma pool ahead (${spec.pool.duration} s)`;
  }
  return 'No dry ground ahead for a plasma pool';
}

/**
 * The hull's lasers fired once, for looking at their light (SPEC §6, §11.5): every working laser
 * fitted (a pulse laser, a beam laser, a heavy laser) fires one shot from its muzzle along the way
 * its mount points now, through the sim's own `shootBeam` (the beam hits what it hits, as in play),
 * with no power spent and no reload (`spend` is not called), so the loadout's own fire goes on as
 * before. Returns what it did, for the console to show.
 */
export function devLasers(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const fired: string[] = [];
  for (const h of b.hardpoints) {
    const weapon = h.weapon;
    if (!weapon || weapon.projectile.kind !== 'beam' || h.integrity.hp <= 0) continue;
    const p = mountPosition(b, h);
    const angle = mountWorldAngle(b, h);
    shootBeam(w, weapon, p.x + Math.cos(angle) * weapon.muzzle, p.y + Math.sin(angle) * weapon.muzzle, angle, { slot: h.slot.id });
    fired.push(genOf(weapon) > firstGen(weapon.id) ? weaponName(weapon.id, genOf(weapon)) : weapon.name.toLowerCase());
  }
  return fired.length ? `Fired: ${fired.join(', ')}` : 'No working laser fitted';
}

/**
 * An EMP pulse for looking at (SPEC §6 "EMP emitter"), whatever the loadout: the emitter's own
 * (`WEAPONS.empEmitter`), fired through the sim's `firePulse` from the emitter's mount if one is
 * fitted and working, else from the hull's middle. It stuns, kills mines, and frees the hull as in
 * play; the emitter's own reload and power are untouched. Returns what it did.
 */
export function devEmp(w: World): string {
  const b = w.behemoth;
  if (b.destroyed) return 'No hull';
  const h = b.hardpoints.find((hp) => hp.weapon?.id === 'empEmitter' && hp.integrity.hp > 0);
  const p = h ? mountPosition(b, h) : { x: b.x, y: b.y };
  const from = w.events.length;
  firePulse(w, WEAPONS.empEmitter, p.x, p.y, h?.slot.id ?? '');
  const ev = w.events.slice(from).find((e) => e.type === 'emp');
  const caught = ev?.type === 'emp' ? `${ev.caught} vehicles, ${ev.mines} mines` : '';
  return `EMP pulse from ${h ? 'the emitter' : "the hull's middle"}: ${caught}`;
}
