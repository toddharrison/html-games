import { ENEMIES, type EnemyId } from '../content/enemies';
import { MODES, type BattleModeId } from '../content/modes';
import { isWet } from '../content/terrain';
import { DIRECTIVE, GUARD, OBJECTIVE, PURSUIT, SPAWNER, TERRAIN_GEN } from '../content/tuning';
import type { BehemothState } from './behemoth';
import { spawnEnemy } from './enemies';
import { ashore, keptAshore, landNear } from './banks';
import type { Enemy } from './entities';
import { frameRight, inFrame } from './frame';
import { enemyCanSee } from './conditions';
import { legged } from './strider';
import { Rng, hashSeed } from './rng';
import type { Strength } from './sectorMap';
import { cutAlert } from './encounter';
import { gunOnHull } from './ai/guard';
import { drawUnit, edgeSpot } from './spawner';
import { chunkRiver, riverCenter, type FortressSpec, type Terrain, type TerrainRecipe } from './terrain';
import type { World } from './world';
import { bankSalvage } from './salvage';
import { towerDue } from './laser';
import { createTrain } from './train';
import { destroyMonolith, type MonolithSetup } from './monolith';
import { TRAIN_DOCTRINE, type TrainCarId } from '../content/trainCars';
import type { DoctrineId } from '../content/doctrines';

/**
 * Battle-mode objectives (SPEC §4.4). Every battle ends at the extraction line; Breach and Chase
 * also set targets:
 * - **Breach:** a fortress stands across the field (`TerrainRecipe.fortress`): a wall with gates and
 *   armed positions set into it. The guns are the targets, placed when the frame reaches the wall.
 *   Shoot them (their fronts are thick: angle in for the flanks) or plow through them.
 * - **Chase:** a convoy starts just ahead and drives up the lane for the far end, a little faster
 *   than the Behemoth cruises. Its haulers are the targets; damage slows them; mine layers at the
 *   tail drop mines in the Behemoth's path; light tanks screen it. A hauler past the extraction line
 *   has escaped.
 * - **Intercept:** an armored train runs the battle's rail line (`sim/train.ts`). Its engines are the
 *   targets; one that reaches the far end has escaped; one left stranded behind a wreck counts as
 *   destroyed (`objectiveStranded`); a train stopped any other way (derailed) pays the rest of the
 *   bonus at once (`objectiveStopped`).
 * - **Pursuit:** the Monolith comes on behind (`sim/monolith.ts`), and its command post waits late
 *   on the route, on the lane, with the nearest defenders' post for a garrison (`planPost`). It is
 *   the mobile command post (SPEC §4.4, §7.9; the static one only when asked for, practice): it pulls
 *   out when the hull comes and runs up the field. The post is the mode's one target and is tracked
 *   as a Decapitation post is (`ObjectiveState.command`): destroyed, it pays the mode's bonus, stops
 *   the alert clock, and the Monolith destroys itself; over the extraction line, left behind the
 *   frame, or under the Monolith, it's lost.
 * A target left behind the frame is lost. Each one destroyed pays its share of the mode's bonus
 * (`objectiveBonus`); missing some never stops the battle.
 *
 * A Decapitation objective (SPEC §3) adds a **command post** on a pad behind the fortress's bunkers.
 * It's tallied on its own (`ObjectiveState.command`), not with the guns; destroying it stops the
 * alert clock for the rest of the battle. In half of them (SPEC §7.9, `ObjectiveSpec.mobile`) it is
 * the **mobile command post**, waiting on the pad: it pulls out when the hull comes (`stepGetaway`)
 * and runs up the field. Destroyed, it is the post destroyed; over the extraction line, the post lost.
 */

/** What the battle's node asks for: its mode and strength (which sizes the objective). */
export interface ObjectiveSpec {
  mode: BattleModeId;
  strength: Strength;
  /** Breach only: a command post stands behind the wall (a Decapitation objective, SPEC §3). */
  command?: boolean;
  /**
   * The command post is the mobile one (SPEC §7.9), waiting to run. A Breach's (with `command`) only
   * when `true`; a Pursuit's always unless `false` (practice: the static post, `?post=static`).
   */
  mobile?: boolean;
  /** Intercept only: the train's vehicles, front to back (a practice layout); default built from the node's threat. */
  train?: readonly TrainCarId[];
  /** Intercept only: the defenders' doctrine, which shades what the train carries (SPEC §T6); default combined arms. */
  doctrine?: DoctrineId;
  /** Pursuit only (practice): the Monolith's own starting lead, pace, and clocks; default `PURSUIT`'s. */
  monolith?: MonolithSetup;
  /** Its targets pay no salvage: the run's last battle, with nowhere left to spend it (SPEC §3). */
  unpaid?: boolean;
  /** Practice: every field battery and Breach wall has a gun truck on guard ('on'), or none does ('off'); default the odds (`GUARD`, SPEC §7.6). */
  guard?: 'on' | 'off';
  /** Practice: every Breach wall has a heavy laser tower (SPEC §7.11); default the odds (`MODES.breach.fortress.laser`). */
  laser?: 'on';
}

/** A command post's fate: placed with the guns, then destroyed or left behind. */
export type CommandState = 'waiting' | 'standing' | 'destroyed' | 'lost';

/**
 * A mobile command post (SPEC §7.9) beside its `CommandState`: the wall's column it waits behind
 * (`wall`, world x; none in a Pursuit, which has no wall), and whether it is still parked, running,
 * or got away over the extraction line (`escaped`; a post left behind the frame or under the
 * Monolith is lost but not escaped).
 */
export interface MobileCommand {
  wall?: number;
  state: 'parked' | 'running' | 'escaped';
}

export interface ObjectiveState {
  mode: BattleModeId;
  /** Targets in all, destroyed, and lost (passed by, or escaped). */
  total: number;
  destroyed: number;
  lost: number;
  /**
   * Breach: the guns waiting to be placed when the frame reaches the wall (x), how many field
   * batteries dig in behind it, the odds a gun truck stands guard behind it (`GUARD.wall`,
   * rolled when it's placed), and the odds one of its guns is a heavy laser tower (SPEC §7.11,
   * rolled when that tower would be put down, then 0); a gun already put down is `placed`. Null once placed.
   */
  fortress: { x: number; guns: { id: EnemyId; x: number; y: number; placed?: true }[]; batteries: number; guard: number; laser: number } | null;
  /** Chase: the convoy's pace (world units/s). 0 outside a chase. */
  convoySpeed: number;
  /** Chase: seconds the convoy stays alarmed (> 0: the Behemoth is near, or was just now), and whether it has been yet. */
  alarm: number;
  alarmed: boolean;
  /**
   * Chase: escorts still to come (`MODES.chase.convoy.reinforce`), and seconds to the next; null
   * outside a chase.
   */
  reinforce: { left: number; next: number } | null;
  /**
   * The command post, where it stands and what became of it; null without one. Decapitation's
   * (behind a Breach's fortress, tallied apart from the guns) or Pursuit's (on the lane late on the
   * route, and the mode's one target: it's in `total`, `destroyed`, and `lost` too).
   */
  command: { x: number; y: number; state: CommandState; mobile?: MobileCommand } | null;
  /** The targets pay no salvage (`ObjectiveSpec.unpaid`). */
  unpaid: boolean;
  /** Practice: the gun trucks on guard forced on or off (`ObjectiveSpec.guard`). */
  guard?: 'on' | 'off';
}

/**
 * Where a Breach battle's fortress stands: about `MODES.breach.fortress.at` of the way to the
 * extraction line, at a column where no river's banks touch the wall, its trap belt, or its bunkers
 * (a river would cut them apart). Its own random stream, so a seed always puts its fortress in the
 * same place.
 */
export function planFortress(
  seed: number,
  terrainSeed: number,
  rows: number,
  recipe: TerrainRecipe,
  startX: number,
  exitX: number,
  strength: Strength,
  keep = false,
): FortressSpec {
  const f = MODES.breach.fortress!;
  const g = TERRAIN_GEN;
  const rng = new Rng(hashSeed(seed, 0xb7e4));
  // Columns the fortress reaches behind its wall: the bunkers, and the command post's pad.
  const behind = g.fortLine.bunkerBehind + (keep ? DIRECTIVE.keep.behind + DIRECTIVE.keep.cols - 1 : 0);
  const want = Math.floor((startX + (exitX - startX) * rng.range(f.at[0], f.at[1])) / g.tileSize / g.chunkCols);
  const lastChunk = Math.max(1, Math.floor((exitX / g.tileSize - behind - 2) / g.chunkCols));
  const lo = g.fortLine.trapsAhead + 2;
  const hi = g.chunkCols - g.fortLine.bunkerBehind - 1;
  const clear = (col: number) => {
    const ci = Math.floor(col / g.chunkCols);
    const a = col - g.fortLine.trapsAhead - 1;
    const b = col + behind + 1;
    for (let c = ci - 1; c <= ci + 1; c++) {
      const rv = chunkRiver(terrainSeed, c, rows, recipe);
      if (!rv) continue;
      const reach = rv.half + g.riverMargin + 0.5;
      for (let row = 0; row < rows; row++) {
        const center = riverCenter(rv, row + 0.5, rows);
        if (center + reach > a && center - reach < b + 1) return false;
      }
    }
    return true;
  };
  const first = Math.min(Math.max(1, want), lastChunk);
  for (const d of [0, 1, -1, 2, -2, 3, -3]) {
    const ci = want + d;
    if (ci < 1 || ci > lastChunk) continue;
    const cols = Array.from({ length: hi - lo + 1 }, (_, k) => ci * g.chunkCols + lo + k);
    const start = rng.int(0, cols.length - 1);
    for (let k = 0; k < cols.length; k++) {
      const col = cols[(start + k) % cols.length]!;
      if (clear(col)) return { col, guns: f.guns[strength], gates: f.gates, gateWidth: f.gateWidth, ...(keep ? { keep } : {}) };
    }
  }
  return { col: first * g.chunkCols + rng.int(lo, hi), guns: f.guns[strength], gates: f.gates, gateWidth: f.gateWidth, ...(keep ? { keep } : {}) };
}

export function createObjective(spec: ObjectiveSpec | null, terrain: Terrain, b: BehemothState): ObjectiveState {
  const mode = spec?.mode ?? 'assault';
  const o: ObjectiveState = { mode, total: 0, destroyed: 0, lost: 0, fortress: null, convoySpeed: 0, alarm: 0, alarmed: false, reinforce: null, command: null, unpaid: spec?.unpaid ?? false, ...(spec?.guard ? { guard: spec.guard } : {}) };
  const def = MODES[mode];
  if (def.fortress) {
    const plan = terrain.fortress();
    if (plan) {
      const ts = terrain.tileSize;
      const x = (plan.col + 0.5) * ts;
      const f = def.fortress;
      // The end positions lob their shells (a wall of three or more); the rest take the units in turn.
      const ends = f.howitzer.ends && plan.embrasures.length >= 3;
      const last = plan.embrasures.length - 1;
      const guns = plan.embrasures.map(([a, z], i) => {
        const id = ends && (i === 0 || i === last) ? f.howitzer.unit : f.units[(ends ? i - 1 : i) % f.units.length]!;
        return { id, x, y: ((a + z) / 2) * ts };
      });
      const guard = spec?.guard ? (spec.guard === 'on' ? 1 : 0) : spec?.strength === 'objective' ? GUARD.wall.objective : GUARD.wall.chance;
      const laser = spec?.laser === 'on' ? 1 : spec ? f.laser.chance[spec.strength] : 0;
      o.fortress = { x, guns, batteries: spec ? def.fortress.batteries[spec.strength] : 0, guard, laser };
      o.total = guns.length;
      const k = plan.keep;
      if (k) o.command = { x: (k.col + DIRECTIVE.keep.cols / 2) * ts, y: ((k.rows[0] + k.rows[1]) / 2) * ts, state: 'waiting', ...(spec?.mobile ? { mobile: { wall: x, state: 'parked' as const } } : {}) };
    }
  }
  if (def.convoy && spec) {
    o.total = def.convoy.haulers[spec.strength];
    // Rated cruise, not the Behemoth's own: worn treads or an overload let the convoy get away.
    o.convoySpeed = def.convoy.speed * b.chassis.speed.cruise;
  }
  return o;
}

/** Sets the battle's objective going once the world exists: a Chase convoy starts just ahead, an Intercept's train pulls out, a Pursuit's command post is given its place. */
export function startObjective(w: World, { strength, train: layout, doctrine, mobile }: ObjectiveSpec): void {
  if (MODES[w.objective.mode].train) startTrain(w, strength, layout, doctrine);
  if (MODES[w.objective.mode].monolith) planPost(w, mobile !== false);
  const c = MODES[w.objective.mode].convoy;
  if (!c) return;
  // Haulers ahead, then the mine layers; each hauler with its own guards.
  const column: EnemyId[] = [...Array<EnemyId>(c.haulers[strength]).fill('hauler'), ...Array<EnemyId>(c.layers[strength]).fill('mineLayer')];
  // The head `lead` ahead of the frame; a long column goes further out, so its tail starts `tailClear` past the frame too.
  const lead = frameRight(w.frame) + Math.max(c.lead, c.tailClear + (column.length - 1) * c.spacing);
  // The ground out there is laid out before anything is put on it (ground not laid yet reads as open).
  w.terrain.ensure(frameRight(w.frame), lead + w.terrain.tileSize * 4);
  column.forEach((id, i) => {
    const offset = (i % 2 === 0 ? -1 : 1) * w.terrain.tileSize * 0.8;
    // Its place in the column, or a few tiles either way along it if that's a river or a block.
    let at: { x: number; y: number } | null = null;
    for (let k = 0; k <= 8 && !at; k++) {
      const x = lead - i * c.spacing + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * w.terrain.tileSize;
      at = laneSpot(w, id, x, w.terrain.laneY(x) + offset);
    }
    if (!at) return;
    const e = spawnEnemy(w, id, at.x, at.y);
    e.objective = id === 'hauler';
    e.ai.laneOffset = offset;
    e.ai.mineIn = c.mineEvery * (1 + i * 0.1);
    e.ai.minesLeft = c.mines;
    e.heading = 0;
    e.vx = w.objective.convoySpeed;
    if (e.objective) guard(w, e);
  });
  // A hauler with nowhere to start (rare: the lane walled in by buildings) doesn't count.
  w.objective.total = w.enemies.filter((e) => e.objective).length;
  // The screen it starts with, spread along the column on both sides of the lane, alternating.
  const ids = Object.entries(c.start).flatMap(([id, n]) => Array<EnemyId>(n).fill(id as EnemyId));
  const tail = lead - (column.length - 1) * c.spacing;
  ids.forEach((id, i) => {
    const side = i % 2 === 0 ? -1 : 1;
    const x = tail + ((i + 0.5) / ids.length) * (lead - tail);
    const at = laneSpot(w, id, x, w.terrain.laneY(x) + side * (c.escort.spread + w.terrain.tileSize));
    if (!at) return;
    const e = spawnEscort(w, id, at);
    e.vx = w.objective.convoySpeed;
  });
  // More fall in later (`stepReinforce`).
  w.objective.reinforce = { left: c.reinforce.count[strength], next: w.rng.range(...c.reinforce.first) };
}

/** A hauler's own guards (`MODES.chase.convoy.guards`), behind it on either side. */
function guard(w: World, hauler: Enemy): void {
  const g = MODES[w.objective.mode].convoy!.guards;
  for (let i = 0; i < g.count; i++) {
    const side: -1 | 1 = i % 2 === 0 ? -1 : 1;
    const x = hauler.x - g.behind * (1 + Math.floor(i / 2));
    const at = laneSpot(w, g.unit, x, hauler.y + side * g.across);
    if (!at) continue;
    const e = spawnEnemy(w, g.unit, at.x, at.y);
    e.ai.wardId = hauler.id;
    e.ai.guardSide = side;
    e.ai.laneOffset = (hauler.ai.laneOffset ?? 0) + side * g.across;
    e.heading = 0;
    e.vx = w.objective.convoySpeed;
  }
}

/**
 * A gun truck on guard (SPEC §7.6) at a field battery or a Breach wall's gun (`post`): set down just
 * beyond it from the hull, standing still with its gun on the hull, the guard role given
 * (`GUARD.role`, sim/ai/guard.ts). Null with no open, dry ground there. On a river battle it cannot
 * cross the channel: a spot that is not on the land side gives way to the land nearest the gun
 * (`landNear`, sim/banks.ts).
 */
export function postGuard(w: World, post: { x: number; y: number }): Enemy | null {
  const b = w.behemoth;
  const d = Math.hypot(post.x - b.x, post.y - b.y) || 1;
  const behind = GUARD.role.behind;
  const def = ENEMIES[GUARD.unit];
  let at = laneSpot(w, GUARD.unit, post.x + ((post.x - b.x) / d) * behind, post.y + ((post.y - b.y) / d) * behind);
  if (at && keptAshore(w.terrain, def) && !ashore(w.terrain, def, at.x, at.y)) at = landNear(w.terrain, def, post.x, post.y);
  if (!at) return null;
  const e = spawnEnemy(w, GUARD.unit, at.x, at.y);
  e.role = GUARD.role;
  e.ai.anchor = { x: post.x, y: post.y };
  e.vx = 0;
  e.heading = gunOnHull(e, w);
  return e;
}

/** A Chase escort: the screen role, on its side of the lane, screening a while before its first raid. */
function spawnEscort(w: World, id: EnemyId, at: { x: number; y: number }): Enemy {
  const c = MODES[w.objective.mode].convoy!;
  const e = spawnEnemy(w, id, at.x, at.y);
  e.role = c.escort;
  e.ai.orbitDir = at.y < w.terrain.laneY(at.x) ? -1 : 1;
  e.heading = 0;
  const peel = c.escort.peel;
  if (peel) e.ai.peelT = w.rng.range(...peel.screen) + 4;
  return e;
}

/**
 * An escort falling in with the Chase convoy: in from off screen behind, toward a side of the field,
 * to zoom up past the hull (a pass up its side, `ScreenDef.join`) and race on up to join the screen
 * (user's playtest, Dec 6, 2026: "do not spawn enemies on the screen, should be off screen then zoom
 * up by the behemoth").
 */
function addEscort(w: World): boolean {
  const c = MODES[w.objective.mode].convoy!;
  const id = drawUnit(w.rng, c.escortMix, Infinity);
  if (!id) return false;
  const def = ENEMIES[id];
  const at = edgeSpot(w, def, w.frame.left - def.radius - c.reinforce.behind);
  if (!at) return false;
  const e = spawnEscort(w, id, at);
  if (c.escort.join && c.escort.nimble.includes(id)) {
    e.ai.joining = true;
    e.ai.joinT = c.escort.join.max;
  }
  return true;
}

/**
 * More escorts fall in while a hauler is still running (`MODES.chase.convoy.reinforce`). One with
 * nowhere to come in from tries again next time.
 */
function stepReinforce(w: World, dt: number): void {
  const r = w.objective.reinforce;
  if (!r || r.left <= 0) return;
  r.next -= dt;
  if (r.next > 0) return;
  const c = MODES[w.objective.mode].convoy!.reinforce;
  if (!w.enemies.some((e) => e.alive && e.objective && e.def.behavior.kind === 'convoy')) return;
  if (addEscort(w)) r.left--;
  r.next = w.rng.range(...c.every);
}

/** The battle's trains (`sim/train.ts`): an Intercept's armored train (its engines are the targets) and the hovercraft that ride with it on the wide side of the line, or a Gauntlet's attack trains to come. */
function startTrain(w: World, strength: Strength, layout?: readonly TrainCarId[], doctrine: DoctrineId = 'combined'): void {
  const m = MODES[w.objective.mode].train!;
  const tr = (w.train = createTrain(w, strength, layout, doctrine));
  // An armored train's engines, or (a Gauntlet) the attack trains to come.
  w.objective.total = tr.main ? tr.engines : tr.raid?.targets ? tr.raid.left : 0;
  const tail = tr.vehicles[tr.vehicles.length - 1];
  if (!tail) return;
  const wide = -w.terrain.lineSideAt(tail.x);
  // Raiders send one more (SPEC §T6).
  const escorts = m.escorts[strength] + (TRAIN_DOCTRINE[doctrine].escorts ?? 0);
  for (let i = 0; i < escorts; i++) {
    const x = tail.x + w.rng.range(0, 120);
    const at = laneSpot(w, m.escort, x, w.terrain.lineY(x) + wide * w.rng.range(50, 90));
    if (!at) continue;
    const e = spawnEnemy(w, m.escort, at.x, at.y);
    e.ai.orbitDir = wide < 0 ? -1 : 1;
  }
}

/**
 * A Pursuit's command post (SPEC §4.4): where it will stand, and who holds it. Its place is
 * `PURSUIT.post.at` of the way from the hull's start to the extraction line, on the guaranteed lane,
 * or the nearest open, dry ground a few tiles along it or rows off it; it's known from the start
 * (`ObjectiveState.command`, `waiting`) and the post is put there when the frame reaches it: the
 * mobile one, parked (`mobile`; the user, Dec 22, 2026), or the static one (practice). Its
 * garrison is the battle's own: the defenders' post planned nearest it moves up to stand just
 * before it, and comes in as any post does. No random draw: a seed always has the same post.
 */
function planPost(w: World, mobile: boolean): void {
  const p = PURSUIT.post;
  const t = w.terrain;
  const ts = t.tileSize;
  const want = w.behemoth.x + (w.exitX - w.behemoth.x) * p.at;
  // The ground out there is laid out before anything is put on it (ground not laid yet reads as open).
  t.ensure(want - p.search * ts, want + p.search * ts);
  let at: { x: number; y: number } | null = null;
  for (let k = 0; k <= p.search * 2 && !at; k++) {
    const x = want + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * ts;
    at = laneSpot(w, 'commandPost', x, t.laneY(x));
  }
  at ??= { x: want, y: t.laneY(want) };
  w.objective.command = { ...at, state: 'waiting', ...(mobile ? { mobile: { state: 'parked' as const } } : {}) };
  w.objective.total = 1;
  const posts = w.encounter.posts;
  const near = posts.reduce<(typeof posts)[number] | null>((best, q) => (!best || Math.abs(q.x - at.x) < Math.abs(best.x - at.x) ? q : best), null);
  if (!near) return;
  near.x = at.x - p.garrison;
  posts.sort((a, b) => a.x - b.x);
}

/** Puts a command post where it was planned, facing the way the Behemoth comes: the mobile one parked there. */
export function standPost(w: World, c: NonNullable<ObjectiveState['command']>): void {
  const e = spawnEnemy(w, c.mobile ? 'mobilePost' : 'commandPost', c.x, c.y);
  e.objective = true;
  e.heading = e.turret = Math.PI;
  e.vx = 0;
  c.state = 'standing';
}

/** Whether a unit is a command post of either kind (SPEC §3, §7.9). */
export function isCommandPost(id: EnemyId): boolean {
  return id === 'commandPost' || id === 'mobilePost';
}

/**
 * A getaway still parked (SPEC §7.9, the mobile command post) pulls out once the hull comes: it has
 * the hull in sight within its `sight` (on screen, with a line to it, by the rules units fire by),
 * it is hit, or (the battle's post) the hull's nose is through the wall it waits behind, or, in a
 * Pursuit, which has no wall, level with the post itself (one that never saw it: night, smoke, a
 * squall, or the hull wide of it). From then it runs (`AiMemory.running`, read by its behavior);
 * the battle's post is called.
 */
function stepGetaway(w: World): void {
  const b = w.behemoth;
  const c = w.objective.command;
  for (const e of w.enemies) {
    const d = e.def.behavior;
    if (!e.alive || d.kind !== 'getaway' || e.ai.running || e.stunned) continue;
    const post = e.objective && c?.mobile && c.state === 'standing' ? c.mobile : null;
    const through = !!post && b.x + b.chassis.length / 2 >= (post.wall ?? e.x);
    const seen = inFrame(w.frame, e) && Math.hypot(b.x - e.x, b.y - e.y) <= d.sight && enemyCanSee(w, e) && !w.terrain.lineBlocked(e.x, e.y, b.x, b.y, legged(b));
    if (through || seen || e.hp < e.def.hp) pullOut(w, e);
  }
}

/** A parked getaway pulls out and runs (`stepGetaway`, and the dev console's lever); the battle's post is called. */
export function pullOut(w: World, e: Enemy): void {
  const c = w.objective.command;
  const post = e.objective && c?.mobile && c.state === 'standing' ? c.mobile : null;
  e.ai.running = true;
  if (post) post.state = 'running';
  w.events.push({ type: 'postRunning', id: e.id, x: e.x, y: e.y, objective: !!post });
}

/** Open, dry ground for a unit near (x, y): the nearest row that will do, a few rows either way. */
function laneSpot(w: World, id: EnemyId, x: number, y: number): { x: number; y: number } | null {
  const t = w.terrain;
  const def = ENEMIES[id];
  const ts = t.tileSize;
  for (let i = 0; i <= OBJECTIVE.spawnSearch * 2; i++) {
    const dy = (i % 2 === 0 ? 1 : -1) * Math.ceil(i / 2) * ts;
    const yy = Math.min(t.height - def.radius, Math.max(def.radius, y + dy));
    const tile = t.tileAt(x, yy);
    if (t.speedAt(x, yy, def.mobility) > 0 && !(tile && isWet(tile.mat))) return { x, y: yy };
  }
  return null;
}

/**
 * Whether rock shuts a wall position in: any standing on its rows within `cols` columns in front of
 * it (toward the approach). The position's own tiles are never rock (`inEmbrasure`, sim/terrain/fortress.ts).
 */
function shutIn(w: World, x: number, y: number, cols: number): boolean {
  const t = w.terrain;
  const ts = t.tileSize;
  t.ensure(x - (cols + 1) * ts, x);
  const col = Math.floor(x / ts);
  // A position is two rows deep, its gun on the line between them.
  const row = Math.round(y / ts);
  for (let c = col - cols; c < col; c++) for (const r of [row - 1, row]) if (t.obstacleAt(c, r) === 'immovable') return true;
  return false;
}

/** Advances the objective: places the fortress guns, loses targets left behind or escaped, lays mines. */
export function stepObjective(w: World, dt: number): void {
  const o = w.objective;
  if (o.fortress && o.fortress.laser > 0 && towerDue(w, o.fortress.x)) wallTower(w, o.fortress);
  if (o.fortress && o.fortress.x <= frameRight(w.frame) + SPAWNER.spawnDistance) {
    const how = MODES.breach.fortress?.howitzer;
    for (const g of o.fortress.guns) {
      if (g.placed) continue;
      // A gun that fires straight can't fire out of rock: a position rock shuts in lobs instead.
      const e = spawnEnemy(w, how && shutIn(w, g.x, g.y, how.shutIn) ? how.unit : g.id, g.x, g.y);
      e.objective = true;
      // Set into the wall facing the way the Behemoth comes: the thick front toward it.
      e.heading = Math.PI;
      e.turret = Math.PI;
    }
    if (o.command?.state === 'waiting') standPost(w, o.command);
    // The fortress's own artillery, behind the wall near the sides, facing the approach.
    const depth = MODES.breach.fortress?.batteryDepth ?? 0;
    for (let i = 0; i < o.fortress.batteries; i++) {
      const at = edgeSpot(w, ENEMIES.artillery, o.fortress.x + depth + i * 2 * w.terrain.tileSize);
      if (!at) continue;
      const e = spawnEnemy(w, 'artillery', at.x, at.y);
      e.heading = e.turret = Math.PI;
    }
    // A gun truck on guard behind the gun nearest the wall's middle (SPEC §7.6), rolled on the battle
    // seed's own stream and paid off the alert clock's waves; last, so the rest stands as it would without it.
    const ys = o.fortress.guns.map((g) => g.y);
    const mid = (Math.min(...ys) + Math.max(...ys)) / 2;
    const middle = o.fortress.guns.reduce<{ x: number; y: number } | null>((m, g) => (!m || Math.abs(g.y - mid) < Math.abs(m.y - mid) ? g : m), null);
    if (middle && new Rng(hashSeed(w.seed, 0x6a2e)).chance(o.fortress.guard) && postGuard(w, middle)) w.encounter.alert.queue -= ENEMIES[GUARD.unit].threat;
    o.fortress = null;
  }
  // A Pursuit's post stands alone on the lane: placed when the frame reaches it, as a fortress's is.
  const c = o.command;
  if (c?.state === 'waiting' && w.monolith && c.x <= frameRight(w.frame) + SPAWNER.spawnDistance) standPost(w, c);
  stepGetaway(w);
  stepAlarm(w, dt);
  stepReinforce(w, dt);
  for (const e of w.enemies) {
    // A train's vehicles are the train's to lose (`sim/train.ts`): they fall behind and come back.
    if (!e.alive || e.train) continue;
    const d = e.def.behavior;
    if (e.objective && (e.x >= w.exitX + OBJECTIVE.escapeBeyond || e.x < w.frame.left - OBJECTIVE.lostBehind)) objectiveLost(w, e);
    else if (d.kind === 'convoy' && d.mines) layMines(w, e, d.mines.range, dt);
  }
}

/**
 * Whether a Breach wall has a heavy laser tower (SPEC §7.11), rolled on the battle seed's own stream
 * once the hull is within its reach: if so it takes the place of one of the wall's guns (not an end's
 * howitzer), picked on that stream, and is put down now, a target like the gun it replaces, the rest
 * of the wall to follow when the frame reaches it.
 */
function wallTower(w: World, f: NonNullable<ObjectiveState['fortress']>): void {
  const rng = new Rng(hashSeed(w.seed, 0x1a64));
  const odds = f.laser;
  f.laser = 0;
  if (!rng.chance(odds)) return;
  const how = MODES.breach.fortress!.howitzer;
  const unit = MODES.breach.fortress!.laser.unit;
  // Any gun but an end's howitzer: rock that would shut a straight-firing gun in is nothing to a tower that fires over it.
  const open = f.guns.filter((g) => g.id !== how.unit);
  if (open.length === 0) return;
  const g = rng.pick(open);
  g.id = unit;
  g.placed = true;
  const e = spawnEnemy(w, unit, g.x, g.y);
  e.objective = true;
  e.heading = Math.PI;
  e.turret = Math.PI;
}

/** The Chase convoy's alarm (`MODES.chase.convoy.alarm`): the Behemoth within range of any of its vehicles. */
function stepAlarm(w: World, dt: number): void {
  const o = w.objective;
  const a = MODES[o.mode].convoy?.alarm;
  if (!a) return;
  const b = w.behemoth;
  const near = w.enemies.find((e) => e.alive && e.def.behavior.kind === 'convoy' && Math.hypot(e.x - b.x, e.y - b.y) <= a.range);
  if (!near) {
    o.alarm = Math.max(0, o.alarm - dt);
    return;
  }
  o.alarm = a.hold;
  if (o.alarmed) return;
  o.alarmed = true;
  w.events.push({ type: 'convoyAlarm', x: near.x, y: near.y });
}

/**
 * A mine layer drops a mine behind it every so often, on bare ground, until it runs out (SPEC §4.4
 * Chase), but only while the hull is within `range` behind it: there's no point mining an empty road.
 */
function layMines(w: World, e: Enemy, range: number, dt: number): void {
  const every = MODES.chase.convoy?.mineEvery ?? 0;
  if (every <= 0 || (e.ai.minesLeft ?? 0) <= 0) return;
  const behind = e.x - w.behemoth.x;
  if (behind <= 0 || behind > range) return;
  e.ai.mineIn = (e.ai.mineIn ?? every) - dt;
  if (e.ai.mineIn > 0) return;
  e.ai.mineIn = every;
  const ts = w.terrain.tileSize;
  const x = e.x - Math.cos(e.heading) * (e.def.radius + ts / 2);
  const y = e.y - Math.sin(e.heading) * (e.def.radius + ts / 2);
  const col = Math.floor(x / ts);
  const row = Math.floor(y / ts);
  if (!w.terrain.layMine(col, row, w.events)) return;
  e.ai.minesLeft = (e.ai.minesLeft ?? 1) - 1;
  w.events.push({ type: 'mineLaid', x: (col + 0.5) * ts, y: (row + 0.5) * ts });
}

/**
 * An Intercept's train is stopped for good with engines still standing (derailed, or stuck behind
 * the pile): they count as taken, and the rest of the bonus is banked at once (SPEC §4.4).
 */
export function objectiveStopped(w: World, x: number, y: number): void {
  const o = w.objective;
  const before = objectiveBonus(o, w.salvageScale);
  o.destroyed = Math.max(o.destroyed, o.total - o.lost);
  for (const e of w.enemies) if (e.train) e.objective = false;
  bankSalvage(w, x, y, objectiveBonus(o, w.salvageScale) - before, 'objective');
}

/**
 * A train's engines left stranded behind a wreck (SPEC §7.3): out of the fight, so each counts as
 * destroyed and pays its share of the bonus, though not its own salvage.
 */
export function objectiveStranded(w: World, engines: readonly Enemy[]): void {
  const targets = engines.filter((e) => e.objective);
  const at = targets[0];
  if (!at) return;
  const o = w.objective;
  const before = objectiveBonus(o, w.salvageScale);
  for (const e of targets) e.objective = false;
  o.destroyed = Math.min(o.total - o.lost, o.destroyed + targets.length);
  w.events.push({ type: 'objective', what: 'destroyed', enemy: at.def.id, x: at.x, y: at.y, done: objectiveSettled(o), stranded: targets.length });
  bankSalvage(w, at.x, at.y, objectiveBonus(o, w.salvageScale) - before, 'objective');
}

/** A target that's gone without being destroyed: it drops out of the battle. */
export function objectiveLost(w: World, e: Enemy): void {
  e.alive = false;
  const c = w.objective.command;
  if (isCommandPost(e.def.id) && c) {
    c.state = 'lost';
    // A mobile post over the extraction line got away; one left behind the frame is only lost.
    if (c.mobile && e.x >= w.exitX) c.mobile.state = 'escaped';
    // A Pursuit's post is the mode's one target too.
    if (w.monolith) w.objective.lost++;
    w.events.push({ type: 'objective', what: 'lost', enemy: e.def.id, x: e.x, y: e.y, done: objectiveSettled(w.objective) });
    return;
  }
  w.objective.lost++;
  w.events.push({ type: 'objective', what: 'lost', enemy: e.def.id, x: e.x, y: e.y, done: objectiveSettled(w.objective) });
}

/** Called by `destroyEnemy` for a target. */
export function objectiveTaken(w: World, e: Enemy): void {
  const post = isCommandPost(e.def.id) ? w.objective.command : null;
  if (post) {
    // Its orders die with it: no more reinforcements this battle.
    post.state = 'destroyed';
    cutAlert(w.encounter.alert);
    // Decapitation's post is tallied on its own; a Pursuit's is the mode's target, and pays as one.
    if (!w.monolith) {
      w.events.push({ type: 'objective', what: 'destroyed', enemy: e.def.id, x: e.x, y: e.y, done: objectiveSettled(w.objective) });
      return;
    }
  }
  // Each target pays its share of the bonus as it falls (SPEC §4.4), so more destroyed is more salvage.
  const before = objectiveBonus(w.objective, w.salvageScale);
  w.objective.destroyed++;
  w.events.push({ type: 'objective', what: 'destroyed', enemy: e.def.id, x: e.x, y: e.y, done: objectiveSettled(w.objective) });
  bankSalvage(w, e.x, e.y, objectiveBonus(w.objective, w.salvageScale) - before, 'objective');
  // The Monolith was run from it (SPEC §4.4): it destroys itself.
  if (post) destroyMonolith(w);
}

/** Every target is accounted for, destroyed or lost. */
export function objectiveSettled(o: ObjectiveState): boolean {
  return o.total > 0 && o.destroyed + o.lost >= o.total;
}

/** All of them destroyed. */
export function objectiveComplete(o: ObjectiveState): boolean {
  return o.total > 0 && o.destroyed >= o.total;
}

/**
 * Salvage the objective has paid so far: the mode's bonus times the share of targets destroyed. It's
 * banked as each target falls (`objectiveTaken`), not at extraction. `scale`: the battle's
 * difficulty bonus on salvage (`World.salvageScale`); the default is its worth on Hard. Nothing when
 * the objective is unpaid (the run's last battle).
 */
export function objectiveBonus(o: ObjectiveState, scale = 1): number {
  return o.total > 0 && !o.unpaid ? Math.round((MODES[o.mode].bonus * scale * o.destroyed) / o.total) : 0;
}

/** The share of the targets destroyed, as a whole percentage (0 with no targets). */
export function objectivePercent(o: { destroyed: number; total: number }): number {
  return o.total > 0 ? Math.round((100 * o.destroyed) / o.total) : 0;
}

