import type { SapperTarget } from '../content/enemies';
import { SPAWNER } from '../content/tuning';
import { behave } from './ai';
import { bestCover } from './ai/ambusher';
import { navigate, type Velocity } from './ai/nav';
import { component, damageComponent, hullBox, hullToWorld, mobile, type BehemothState, type ComponentId } from './behemoth';
import { aboard, allocId, onHull, type Enemy, type GroundCharge, type Projectile, type SapperState } from './entities';
import { frameRight } from './frame';
import { clamp, closestInBox, pointInBox, toBox } from './math';
import type { World } from './world';

/**
 * Sappers (SPEC §7.5, `EnemyDef.sappers`): a team on foot with one heavy charge.
 *
 * - **Waiting** (`wait`): fielded ahead of the frame, it takes its post in the cover nearest the
 *   hull's line that its run can reach the hull from, a wood first (`takePost`); put down anywhere
 *   else it is an ambusher like any squad, at a walk, in a wood if one is in reach. It is hidden as
 *   troops in cover are, unarmed, and the hull's sensors don't find it there (`hideWaiting`): only
 *   coming out of the cover, a hit, or losing the cover over it gives it away. It breaks cover at the last
 *   moment its run still gets there (`wants`): for a hull slower than the boarding speed, once a
 *   sprint straight across to the hull's side would find the hull level with it; for a faster one,
 *   once the charge can be lying on the hull's line `ground.warn` s before the nose reaches it. A
 *   hull it can't reach in `dash` s of running it lets go by.
 * - **Boarding** (`board`, `climb`, `deck`, `set`): a sprint to the hull's side, a climb there (still
 *   on the ground for every weapon; if the hull passes the boarding speed it falls away), then aboard:
 *   carried by the hull, out of reach of everything but a hunter drone's round (`aboard`, `sealed`),
 *   across the deck to the component it picked, the charge set against it, and over the side. The
 *   charge (`World.hullCharges`) goes off when its fuse runs out, whatever became of the team.
 * - **Laying** (`lay`, `stand`): a sprint onto the hull's line, the charge laid there
 *   (`World.charges`), and back to fire it by hand while the hull is over it. A round of the
 *   player's sets it off where it lies; with its team dead it never goes off.
 *
 * The hull's speed here is its forward speed (`BehemothState.vx`), the number the HUD shows.
 */

/** A mark for the hull's schematic: a component a team aboard is working on (`setting`: how far the charge is set, 0 while they cross the deck), or one with a set charge on it (`fuse`: the share of its fuse left). */
export type SapperMark = { component: ComponentId; setting: number } | { component: ComponentId; fuse: number };

/** Every component being worked on or carrying a set charge (several teams can mark the same one). */
export function sapperMarks(w: World): SapperMark[] {
  const marks: SapperMark[] = [];
  for (const e of w.enemies) {
    const s = e.ai.sap;
    if (!e.alive || !s?.target || !aboard(e)) continue;
    marks.push({ component: s.target, setting: s.phase === 'set' ? clamp(1 - s.t / e.def.sappers!.set, 0, 1) : 0 });
  }
  for (const c of w.hullCharges) marks.push({ component: c.component, fuse: clamp(c.fuse / c.total, 0, 1) });
  return marks;
}

const KINDS: readonly SapperTarget[] = ['main', 'mount', 'sensors', 'reactor'];

/**
 * The hull's main gun for a sapper: the slot of its first turret ring (the Carrier's island), or on
 * a hull with no ring its first hardpoint (the Lance's casemate).
 */
function mainSlot(b: BehemothState): string | undefined {
  return b.turrets[0]?.def.slot ?? b.hardpoints[0]?.slot.id;
}

/**
 * What kind of target a component is to a sapper: the main gun, another weapon mount on the hull,
 * the sensors, or the reactor; null for anything else (a trailer part, a deck bay, an empty slot).
 */
export function sapperTargetKind(b: BehemothState, id: ComponentId): SapperTarget | null {
  if (id === 'sensors' || id === 'reactor') return id;
  const h = b.hardpoints.find((hp) => hp.slot.id === id);
  if (!h?.weapon || h.slot.position === 'trailer' || h.slot.position === 'deck') return null;
  return id === mainSlot(b) ? 'main' : 'mount';
}

/** The component a team goes for: a kind by the table's odds among those the hull still has, then one of that kind. */
function pickTarget(w: World, e: Enemy): ComponentId | null {
  const b = w.behemoth;
  const odds = e.def.sappers!.targets;
  const ids: ComponentId[] = [...b.hardpoints.map((h) => h.slot.id), 'sensors', 'reactor'];
  const live = ids.filter((id) => (component(b, id)?.hp ?? 0) > 0);
  const kind = w.rng.weighted(KINDS.filter((k) => live.some((id) => sapperTargetKind(b, id) === k)), (k) => odds[k]);
  return kind ? w.rng.pick(live.filter((id) => sapperTargetKind(b, id) === kind)) : null;
}

/** Where a component sits on the deck, in hull space: a mount's pivot, or the nearest of a core component's anchors to (x, y). */
export function componentAt(b: BehemothState, id: ComponentId, x: number, y: number): { x: number; y: number } {
  if (id === 'sensors' || id === 'reactor') {
    return b.chassis.anchors[id].reduce((best, a) => (Math.hypot(a.x - x, a.y - y) < Math.hypot(best.x - x, best.y - y) ? a : best));
  }
  return b.hardpoints.find((h) => h.slot.id === id)?.slot.mount ?? { x: 0, y: 0 };
}

function stateOf(e: Enemy): SapperState {
  return (e.ai.sap ??= { phase: 'wait', charge: true, t: 0, hx: 0, hy: 0, target: null });
}

/**
 * Whether a team is making for the hull's side to climb it. By a hull at a stop in the last stand
 * (from `stoppedHull`, sim/enemies.ts, in the common move: the kind's row in sim/unitKinds.ts) such a
 * team walks up to the side, where any other unit is kept off the whole footprint.
 */
export function boarding(_w: World, e: Enemy): boolean {
  return e.ai.sap?.phase === 'board';
}

/**
 * A team whose charge is gone is no threat (SPEC §7.5). Whether a team counts in the live enemies'
 * threat (from `liveThreat`, sim/spawner.ts: the kind's row in sim/unitKinds.ts).
 */
export function unspent(e: Enemy): boolean {
  return e.ai.sap?.phase !== 'spent';
}

/** Whether the hull can be boarded now: Immobilized, or moving forward slower than the boarding speed. */
export function boardable(w: World, e: Enemy): boolean {
  const b = w.behemoth;
  return !b.destroyed && (b.immobilized || b.vx < e.def.sappers!.boardSpeed);
}

/** Which side of the hull a point `v` across its line is on (+1 its right); a team dead on the line takes its own side. */
function sideOf(e: Enemy, v: number): 1 | -1 {
  return v > 0 ? 1 : v < 0 ? -1 : e.ai.orbitDir;
}

/**
 * What a team with its charge should do about the hull now: board it, lay the charge on its line,
 * or neither (null). `committed`: it's already running, so only whether it can still be done counts;
 * a team still in cover also waits for the last moment.
 */
function wants(w: World, e: Enemy, committed: boolean): 'board' | 'lay' | null {
  const b = w.behemoth;
  const d = e.def.sappers!;
  if (b.destroyed || w.extractedAt !== null) return null;
  // It's going nowhere: whatever the distance, they come.
  if (b.immobilized) return 'board';
  const box = hullBox(b);
  const { u, v } = toBox(box, e.x, e.y);
  const sprint = e.def.maxSpeed;
  const speed = Math.hypot(b.vx, b.vy);
  if (boardable(w, e)) {
    // A sprint straight across to the lane beside the hull, and where along the hull that puts them.
    // In its path they step out of it with time in hand: planned at a walk, as getting clear of a laid charge is.
    const out = Math.abs(v) - box.hw - e.def.radius;
    const cross = out < 0 ? -out / d.walk : out / sprint;
    const at = u - speed * cross;
    // The hull isn't level yet: it is coming to them.
    if (at > box.hl) return committed ? 'board' : null;
    // It has gone by: only what the sprint gains on it brings them alongside.
    const chase = at >= -box.hl ? 0 : sprint > speed ? (-box.hl - at) / (sprint - speed) : Infinity;
    return cross + chase <= d.dash ? 'board' : null;
  }
  if (!mobile(b)) return null;
  // Too fast to board: out onto its line, the charge laid, and clear of the hull's width before it arrives.
  const run = Math.abs(v) / sprint + d.ground.lay;
  const nose = (u - box.hl) / speed;
  const clear = (box.hw + e.def.radius) / d.walk;
  if (run > d.dash || nose < run + clear) return null;
  return committed || nose <= run + d.ground.warn ? 'lay' : null;
}

/** Puts a team on the hull where its state says (hull space), moving as the hull does. */
function ride(w: World, e: Enemy): void {
  const b = w.behemoth;
  const s = e.ai.sap!;
  const at = hullToWorld(b, { x: s.hx, y: s.hy });
  e.x = at.x;
  e.y = at.y;
  e.vx = b.vx;
  e.vy = b.vy;
}

/** Every team on the hull moves with it (each step, after the hull has moved; a frozen battle's hull still drives). */
export function carryBoarders(w: World): void {
  for (const e of w.enemies) if (e.alive && onHull(e)) ride(w, e);
}

/** Off the hull onto the ground beside it, `clear` out from the side it's nearer (the other, if that's ground troops can't stand on). */
function dropOff(w: World, e: Enemy): void {
  const b = w.behemoth;
  const s = e.ai.sap!;
  const out = hullBox(b).hw + e.def.radius + e.def.sappers!.clear;
  const side = sideOf(e, s.hy);
  let at = hullToWorld(b, { x: s.hx, y: side * out });
  if (w.terrain.speedAt(at.x, at.y, e.def.mobility) === 0) at = hullToWorld(b, { x: s.hx, y: -side * out });
  e.x = at.x;
  e.y = at.y;
  e.vx = 0;
  e.vy = 0;
  s.target = null;
  e.ai.anchor = null;
}

/** A team at the hull's side starts up it, at (hx, hy) in hull space. */
export function startClimb(w: World, e: Enemy, hx: number, hy: number): void {
  const s = stateOf(e);
  Object.assign(s, { phase: 'climb', t: e.def.sappers!.climb, hx, hy });
  e.heading = w.behemoth.heading;
  ride(w, e);
  w.events.push({ type: 'sapperClimb', id: e.id, x: e.x, y: e.y });
}

/** Over the rail: aboard where it climbed, crossing to `target` (its own pick if none is given). False if the hull has nothing left to go for. */
export function goAboard(w: World, e: Enemy, target: ComponentId | null = pickTarget(w, e)): boolean {
  if (!target) return false;
  const s = stateOf(e);
  Object.assign(s, { phase: 'deck', t: 0, target });
  ride(w, e);
  w.events.push({ type: 'boarded', id: e.id, component: target, x: e.x, y: e.y });
  return true;
}

/** The charge is set against the team's component where they stand, its fuse running, and they jump clear. */
export function setCharge(w: World, e: Enemy): void {
  const b = w.behemoth;
  const d = e.def.sappers!;
  const s = e.ai.sap!;
  const target = s.target!;
  const at = hullToWorld(b, { x: s.hx, y: s.hy });
  const kind = sapperTargetKind(b, target) ?? 'mount';
  const damage = kind === 'main' ? d.mainShare * (component(b, target)?.max ?? 0) : d.damage[kind];
  w.hullCharges.push({ component: target, hx: s.hx, hy: s.hy, fuse: d.fuse, total: d.fuse, damage });
  w.events.push({ type: 'chargeSet', id: e.id, component: target, x: at.x, y: at.y, fuse: d.fuse });
  Object.assign(s, { phase: 'spent', charge: false, t: 0 });
  dropOff(w, e);
  w.events.push({ type: 'sapperClear', id: e.id, x: e.x, y: e.y });
}

/** The charge goes down where the team stands, and they fall back across the hull's line the way they came, to fire it. */
export function layCharge(w: World, e: Enemy): void {
  const g = e.def.sappers!.ground;
  const s = stateOf(e);
  const charge: GroundCharge = { id: allocId(w), team: e.id, x: e.x, y: e.y, body: g.body, radius: g.radius, damage: g.damage, dead: false, off: null, alive: true };
  w.charges.push(charge);
  const box = hullBox(w.behemoth);
  const back = (side: number) => ({ x: e.x - box.s * side * g.standOff, y: e.y + box.c * side * g.standOff });
  const side = sideOf(e, toBox(box, e.x, e.y).v);
  let to = back(side);
  if (to.y < e.def.radius || to.y > w.terrain.height - e.def.radius) to = back(-side);
  Object.assign(s, { phase: 'stand', charge: false, t: 0, laid: charge.id, backX: to.x, backY: to.y });
  // The battle's first is called (SPEC §7.5, the user, Dec 19, 2026: "only the first time"); the rest show by their mark.
  w.events.push({ type: 'chargeLaid', id: e.id, charge: charge.id, x: charge.x, y: charge.y, ...(w.chargeCalled ? {} : { first: true as const }) });
  w.chargeCalled = true;
}

/**
 * A team fielded ahead of the frame takes its post before it can be seen (SPEC §7.5): the cover
 * nearest the hull's line, beside it rather than in its path, that a run can still get the charge
 * to the hull from (`dash`); a wood first, then any cover that hides troops. It looks where troops'
 * cover is looked for, `SPAWNER.coverBand` ahead of the frame. With no such cover, or put down on
 * screen, it stays where it is and waits as an ambusher does.
 */
function takePost(w: World, e: Enemy): void {
  const d = e.def.behavior;
  const edge = frameRight(w.frame);
  if (d.kind !== 'ambusher' || e.x <= edge) return;
  const b = w.behemoth;
  const t = w.terrain;
  const s = e.def.sappers!;
  const [near, far] = SPAWNER.coverBand;
  const min = hullBox(b).hw + d.laneClear;
  const max = (s.dash - s.ground.lay) * e.def.maxSpeed;
  const reach = far + t.height;
  const spot = (woods: boolean) =>
    bestCover(e, w, reach, (x, y, dist) => {
      const lat = Math.abs(y - b.y);
      if (x < edge + near || x > edge + far || lat > max || !t.concealsAt(x, y) || (woods && t.blocksShotAt(x, y))) return null;
      // How far it is from the edge of the hull's path (in the path counts for more); of equals, the nearest to where it was put.
      return (lat < min ? (min - lat) * d.score.inPath : lat - min) + dist / reach;
    });
  const at = spot(true) ?? spot(false);
  if (!at) return;
  e.x = at.x;
  e.y = at.y;
  e.ai.anchor = at;
}

/**
 * After `stepConcealment`: the hull's sensors don't find a team with its charge in cover (SPEC
 * §7.5). It stays hidden however near the hull comes, waiting or running through the trees, until
 * it breaks cover (it is out of the trees, or at the hull's side), is hit or lit up
 * (`Enemy.exposed`), or the cover is gone from over it. With the charge gone they are troops like any.
 */
export function hideWaiting(w: World): void {
  for (const e of w.enemies) {
    if (e.alive && e.def.sappers && e.def.canHide && (e.ai.sap?.charge ?? true) && !onHull(e) && e.exposed <= 0 && w.terrain.concealsAt(e.x, e.y)) e.hidden = true;
  }
}

/**
 * A team's step (from `stepEnemies`, before it would walk): what it decides and does this tick.
 * Returns whether the hull is carrying it (it doesn't walk then).
 */
export function stepSapper(w: World, e: Enemy, dt: number): boolean {
  const b = w.behemoth;
  const d = e.def.sappers!;
  if (!e.ai.sap) takePost(w, e);
  const s = stateOf(e);
  switch (s.phase) {
    case 'wait':
    case 'board':
    case 'lay': {
      // Laying it: a moment standing on the line.
      if (s.phase === 'lay' && s.t > 0) {
        s.t -= dt;
        if (s.t <= 0) layCharge(w, e);
        return false;
      }
      s.phase = wants(w, e, s.phase !== 'wait') ?? 'wait';
      const box = hullBox(b);
      const { u, v } = toBox(box, e.x, e.y);
      if (s.phase === 'board' && boardable(w, e) && Math.abs(u) <= box.hl && Math.abs(v) - box.hw <= d.reach) {
        startClimb(w, e, u, sideOf(e, v) * box.hw);
        return true;
      }
      if (s.phase === 'lay' && Math.abs(v) <= e.def.radius) s.t = d.ground.lay;
      return false;
    }
    case 'climb':
      // The hull has passed the boarding speed: they fall away, alive, with the charge.
      if (!boardable(w, e)) {
        Object.assign(s, { phase: 'wait', t: 0 });
        dropOff(w, e);
        w.events.push({ type: 'sapperFell', id: e.id, x: e.x, y: e.y });
        return false;
      }
      s.t -= dt;
      // Nothing left on the hull to go for: back down.
      if (s.t <= 0 && w.extractedAt === null && !goAboard(w, e)) {
        Object.assign(s, { phase: 'spent', charge: false });
        dropOff(w, e);
        return false;
      }
      ride(w, e);
      return true;
    case 'deck':
    case 'set': {
      // Their component was wrecked under them: another.
      if ((component(b, s.target!)?.hp ?? 0) <= 0) Object.assign(s, { phase: 'deck', target: pickTarget(w, e) ?? s.target });
      const at = componentAt(b, s.target!, s.hx, s.hy);
      const dx = at.x - s.hx;
      const dy = at.y - s.hy;
      const left = Math.hypot(dx, dy) - d.near;
      if (w.extractedAt !== null) {
        // The battle is won: nothing more is set.
      } else if (s.phase === 'deck') {
        if (left > 0) {
          const step = Math.min(left, d.deck * dt);
          s.hx += (dx / (left + d.near)) * step;
          s.hy += (dy / (left + d.near)) * step;
          e.heading = b.heading + Math.atan2(dy, dx);
        } else Object.assign(s, { phase: 'set', t: d.set });
      } else {
        s.t -= dt;
        if (s.t <= 0) {
          setCharge(w, e);
          return false;
        }
      }
      ride(w, e);
      return true;
    }
    case 'stand': {
      const charge = w.charges.find((c) => c.id === s.laid && c.alive);
      // Gone, or dead (an EMP killed it): nothing left to fire.
      if (!charge || charge.dead) s.phase = 'spent';
      // Fired by hand, while the hull is over it.
      else if (!b.destroyed && w.extractedAt === null && pointInBox(hullBox(b), charge.x, charge.y)) charge.off ??= 'hand';
      return false;
    }
    case 'spent':
      return false;
  }
}

/** A wood within the team's reach to wait in, beside the hull's line (the ambusher's lane and scoring, over concealing ground that isn't a building); null if there's none. */
function woodSpot(w: World, e: Enemy): { x: number; y: number } | null {
  const d = e.def.behavior;
  if (d.kind !== 'ambusher') return null;
  const b = w.behemoth;
  const t = w.terrain;
  const min = hullBox(b).hw + d.laneClear;
  const max = e.def.fireRange * d.laneReach;
  return bestCover(e, w, d.reach, (x, y, dist) => {
    if (!t.concealsAt(x, y) || t.blocksShotAt(x, y)) return null;
    const lat = Math.abs(y - b.y);
    const off = lat < min ? (min - lat) * d.score.inPath : lat > max ? (lat - max) * d.score.farOff : 0;
    return dist + off + (x < b.x ? (b.x - x) * d.score.behind : 0);
  });
}

/**
 * Where a team on the ground means to go this tick (from `moveEnemy`, in place of its behavior's
 * own step): at a sprint for the hull's side or onto its line; at a walk back from a laid charge;
 * otherwise its ambusher's cover, a wood first, at a walk.
 */
export function sapperCourse(w: World, e: Enemy, dt: number): Velocity {
  const b = w.behemoth;
  const d = e.def.sappers!;
  const s = stateOf(e);
  const box = hullBox(b);
  const { u, v } = toBox(box, e.x, e.y);
  let want: Velocity;
  if (s.phase === 'board') {
    // The nearest point of the lane along the side it's on, keeping the hull's pace as it closes.
    const reach = Math.max(0, box.hl - e.def.radius);
    const at = hullToWorld(b, { x: clamp(u, -reach, reach), y: sideOf(e, v) * (box.hw + e.def.radius) });
    return navigate(e, w, { x: at.x, y: at.y, mode: 'pace', contact: true }, dt);
  }
  if (s.phase === 'lay') {
    if (s.t > 0) return { vx: 0, vy: 0 };
    // Straight onto the line the hull is driving.
    const at = hullToWorld(b, { x: u, y: 0 });
    return navigate(e, w, { x: at.x, y: at.y, mode: 'speed', speed: e.def.maxSpeed, contact: true }, dt);
  }
  if (s.phase === 'stand') want = navigate(e, w, { x: s.backX!, y: s.backY!, mode: 'arrive', contact: true }, dt);
  else {
    e.ai.anchor ??= woodSpot(w, e);
    want = behave(e, w, dt);
  }
  const m = Math.hypot(want.vx, want.vy);
  return m > d.walk ? { vx: (want.vx * d.walk) / m, vy: (want.vy * d.walk) / m } : want;
}

/** Whether a unit's shield is up (SPEC §7.5): a sapper team on its feet in the open, not hidden, not on the hull's side or aboard. */
export function shieldUp(e: Enemy): boolean {
  return !!e.def.sappers && !e.hidden && !onHull(e);
}

/** The way a team's shield faces (SPEC §7.5): at the hull, wherever the team runs (toward the nearest point of its footprint). */
export function shieldFacing(w: World, e: Enemy): number {
  const at = closestInBox(hullBox(w.behemoth), e.x, e.y);
  return Math.atan2(at.y - e.y, at.x - e.x);
}

/**
 * The shield bearer (SPEC §7.5): the share of a player's round's damage that gets through to a unit:
 * for a bullet meeting the shield, `SapperDef.shield.small` from an S gun or a drone's gun (which has
 * no size) and `.medium` from an M gun; 1 otherwise. A main gun's armor-piercing or canister round,
 * and everything that isn't a bullet, get past it. The shield is between the team
 * and the hull, so a round meets it when it comes from the hull's side: from the side of the line
 * through where it struck, square to the way from there to the nearest point of the hull. Every
 * round whose line runs back through the hull's footprint comes from that side (the footprint is
 * convex), so all the hull's own fire meets it, from whichever mount, however long the hull and
 * however close the team; a drone's meets it only from between the team and the hull.
 */
export function shieldShare(w: World, e: Enemy, p: Projectile): number {
  const shield = e.def.sappers?.shield;
  if (!shield || !shieldUp(e) || p.kind !== 'bullet' || p.weapon.size === 'L') return 1;
  const share = p.weapon.size === 'M' ? shield.medium : shield.small;
  const box = hullBox(w.behemoth);
  // Struck right against the hull: it came from there.
  if (pointInBox(box, p.x, p.y)) return share;
  const at = closestInBox(box, p.x, p.y);
  return -p.vx * (at.x - p.x) - p.vy * (at.y - p.y) > 0 ? share : 1;
}

/** The live charge on the ground a point is on, if any (for the player's fire). */
export function chargeAt(w: World, x: number, y: number): GroundCharge | undefined {
  return w.charges.find((c) => c.alive && !c.dead && Math.hypot(x - c.x, y - c.y) <= c.body);
}

/** A round or a burst of the player's reached a charge on the ground: it goes off where it lies (this step). A dead one doesn't. */
export function shootCharge(c: GroundCharge): void {
  if (c.alive && !c.dead) c.off ??= 'shot';
}

/**
 * The charges, each step (after the units and the rounds, before `stepHazards`): a set one's fuse
 * runs down and it strikes its component directly, past the armor; one on the ground that was fired
 * or shot this step goes up as a blast of the terrain's does (`stepHazards`: units, tiles, drones,
 * and the hull as from a mine under it or a blast beside it); one whose team is dead goes dead.
 */
export function stepCharges(w: World, dt: number): void {
  const b = w.behemoth;
  // Gone with the hull; and with the battle won nothing more goes off.
  if (b.destroyed || w.extractedAt !== null) w.hullCharges.length = 0;
  for (const c of w.hullCharges) {
    c.fuse -= dt;
    if (c.fuse > 0) continue;
    const part = component(b, c.component);
    const before = part?.hp ?? 0;
    damageComponent(b, c.component, c.damage, w.events, 'blast');
    const at = hullToWorld(b, { x: c.hx, y: c.hy });
    w.events.push({ type: 'chargeBlast', component: c.component, x: at.x, y: at.y, destroyed: before > 0 && (part?.hp ?? 0) <= 0 });
  }
  if (w.hullCharges.length > 0) w.hullCharges = w.hullCharges.filter((c) => c.fuse > 0);

  for (const c of w.charges) {
    if (!c.alive) continue;
    if (c.off && !c.dead) {
      c.alive = false;
      w.blasts.push({ x: c.x, y: c.y, radius: c.radius, damage: c.damage, fuse: 0 });
      w.events.push({ type: 'chargeFired', charge: c.id, x: c.x, y: c.y, radius: c.radius, by: c.off });
    } else if (!c.dead && !w.enemies.some((e) => e.id === c.team && e.alive)) {
      c.dead = true;
      w.events.push({ type: 'chargeDead', charge: c.id, x: c.x, y: c.y });
    }
  }
}
