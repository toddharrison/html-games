import { ENEMIES, type EnemyDef } from '../content/enemies';
import type { Gen } from '../content/upgrades';
import { floats, hoverable, isWet, MATERIALS, walkerSpeed } from '../content/terrain';
import { FAR_BANK, WALKER } from '../content/tuning';
import { spawnEnemy } from './enemies';
import type { Enemy } from './entities';
import { frameRight } from './frame';
import { hashSeed } from './rng';
import type { Terrain } from './terrain';
import type { World } from './world';

/**
 * A river battle's two banks (SPEC §W4, "From the water's side of the field"; section 4 of §W7). A unit
 * that cannot cross the river's channel is made on the land on the side the lane runs on where it is
 * made (the other side beyond a crossover's middle), never across the river or on its water, by every
 * way a unit comes into the battle; and the defenders dig field batteries in on the far bank. Nothing
 * here is asked on a battle with no such river. No random draws: the far bank's guns are sited by rule,
 * and how many a battle buys is a hash of its seed.
 */

/**
 * Whether a unit of this definition can cross a river battle's deep channel: it moves (a fixed gun, a
 * trapdoor team, never does), and its way of moving takes it over deep water by the river's rules as
 * they stand (`Terrain.speedAt` on `water`: troops on foot and on skis wade it, a hovercraft skims it, a
 * boat floats on it; jump troops are on foot and come down from the air). Every ground vehicle
 * (`tracked`) and the spider walker cannot. A test holds this to `Terrain.speedAt` on the river's channel.
 */
export function crossesChannel(def: EnemyDef): boolean {
  if (def.maxSpeed <= 0) return false;
  const m = def.mobility;
  if (m === 'shallowDraft' || m === 'deepDraft') return floats('water');
  if (m === 'hover') return hoverable('water');
  if (m === 'walker') return walkerSpeed('water', 'intact', WALKER.climb) > 0;
  return MATERIALS.water.speed[m === 'ski' ? 'foot' : m].intact > 0;
}

/** Whether a unit of this definition is kept to the land side here: a river battle, and it cannot cross the channel. */
export function keptAshore(t: Terrain, def: EnemyDef): boolean {
  return t.waterway() !== null && !crossesChannel(def);
}

/**
 * The rows of a river battle's land on the side the lane runs on at world x, first and last: every row
 * beyond the river's on the side away from it (`Terrain.waterwaySideAt`, which changes at each
 * crossover's middle). In a crossover's run across the field, the rows on that side of the run: before
 * its middle the land the hull comes from, after it the land it goes on to.
 */
export function landRows(t: Terrain, x: number): [number, number] {
  const river = t.waterwayColumn(Math.floor(x / t.tileSize))!;
  const wet = [...river.keys()].filter((r) => river[r] !== 0);
  if (wet.length === 0) return [0, t.rows - 1];
  return t.waterwaySideAt(x) < 0 ? [wet[wet.length - 1]! + 1, t.rows - 1] : [0, wet[0]! - 1];
}

/**
 * Which of a river battle's grounds a point is on: the land on the side the lane runs on there (`landRows`),
 * the river's water (any of its tiles, the bank strip and a ford included), or the far bank beyond it.
 * A point off the field counts as the row at that edge. Null on any other battle.
 */
export function bankAt(t: Terrain, x: number, y: number): 'land' | 'water' | 'far' | null {
  const river = t.waterwayColumn(Math.floor(x / t.tileSize));
  if (!river) return null;
  const row = Math.max(0, Math.min(t.rows - 1, Math.floor(y / t.tileSize)));
  if (river[row] !== 0) return 'water';
  const [lo, hi] = landRows(t, x);
  return row >= lo && row <= hi ? 'land' : 'far';
}

/** Whether a unit of this definition may stand at a point on a river battle's land side: on the land (`bankAt`), dry, and ground it moves on. */
export function ashore(t: Terrain, def: EnemyDef, x: number, y: number): boolean {
  const tile = t.tileAt(x, y);
  return bankAt(t, x, y) === 'land' && !(tile && isWet(tile.mat)) && t.speedAt(x, y, def.mobility) > 0;
}

/**
 * The nearest point to (x, y) along its tile column where a unit of this definition may stand on a river
 * battle's land side (`ashore`), a row at a time either way, its circle inside the field; null if there
 * is none there.
 */
export function landNear(t: Terrain, def: EnemyDef, x: number, y: number): { x: number; y: number } | null {
  const ts = t.tileSize;
  const row = Math.floor(y / ts);
  for (let k = 0; k < 2 * t.rows; k++) {
    const r = row + (k % 2 ? -1 : 1) * Math.ceil(k / 2);
    const at = { x, y: (r + 0.5) * ts };
    if (at.y >= def.radius && at.y <= t.height - def.radius && ashore(t, def, at.x, at.y)) return at;
  }
  return null;
}

/**
 * How many guns a river battle's defenders dig in on the far bank (`FAR_BANK.share`): the battle's threat ×
 * that, rounded down, or up by a draw of the seed's own at the odds of the part left over. No stream is
 * drawn on.
 */
export function farBankMost(seed: number, threat: number): number {
  return Math.floor(threat * FAR_BANK.share + hashSeed(seed, 0xfa2b) / 0x100000000);
}

/**
 * Where a far-bank gun bought by a post met at world x digs in (`FAR_BANK`): opposite the post, on the
 * first tile column from x on, within `search`, that has a place: the far bank's dry open ground (ground
 * the gun's mobility stands on, not water, not stopping shots, so never a building), the row nearest the
 * river, its circle inside the field, `clear` columns or more from a crossover's middle, and `apart` or
 * more from every field battery on the field. x is beyond the view, so it is made out of view. The ground
 * is laid as far as that. Null with none.
 */
function farBankSpot(w: World, def: EnemyDef, x: number): { x: number; y: number } | null {
  const t = w.terrain;
  const ts = t.tileSize;
  const plan = t.waterway()!;
  const col = Math.floor(x / ts);
  const guns = w.enemies.filter((e) => e.alive && e.def.id === def.id);
  t.ensure(frameRight(w.frame), (col + FAR_BANK.search + 1) * ts);
  for (let c = col; c <= col + FAR_BANK.search; c++) {
    const cx = (c + 0.5) * ts;
    if (plan.crossovers.some((k) => Math.abs(c + 0.5 - k.col) < FAR_BANK.clear)) continue;
    const [lo, hi] = landRows(t, cx);
    const river = t.waterwayColumn(c)!;
    // The far bank's rows, the one nearest the river first.
    const rows = lo === 0 ? Array.from({ length: t.rows - hi - 1 }, (_, i) => hi + 1 + i) : Array.from({ length: lo }, (_, i) => lo - 1 - i);
    for (const r of rows) {
      const cy = (r + 0.5) * ts;
      const tile = t.tile(c, r);
      if (river[r] !== 0 || !tile || isWet(tile.mat) || t.blocksShot(c, r) || t.speedAt(cx, cy, def.mobility) <= 0) continue;
      if (cy < def.radius || cy > t.height - def.radius) continue;
      if (guns.some((g) => Math.hypot(g.x - cx, g.y - cy) < FAR_BANK.apart)) continue;
      return { x: cx, y: cy };
    }
  }
  return null;
}

/**
 * A far-bank gun (SPEC §W4) bought by a post met at world x, dug in where `farBankSpot` finds it, facing
 * the river (its front toward the land side across the water). No guard and no radar: neither could reach
 * it. Null with no place, and the threat it cost is not spent on anything else. `gen`: its generation (SPEC §8.2a; missing, Gen 1).
 */
export function placeFarBank(w: World, x: number, gen?: Gen): Enemy | null {
  const def = ENEMIES[FAR_BANK.unit];
  const at = farBankSpot(w, def, x);
  if (!at) return null;
  const e = spawnEnemy(w, def.id, at.x, at.y, gen);
  e.heading = (-w.terrain.waterwaySideAt(at.x) * Math.PI) / 2;
  return e;
}
