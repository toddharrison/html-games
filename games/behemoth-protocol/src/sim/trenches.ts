import type { EnemyDef } from '../content/enemies';
import type { MaterialId } from '../content/terrain';
import { SPAWNER, TERRAIN_GEN, TRENCH } from '../content/tuning';
import { aloft, onHull, type Enemy } from './entities';
import type { SimEvent } from './events';
import { frameRight } from './frame';
import { clamp } from './math';
import { hashSeed } from './rng';
import type { Terrain } from './terrain';
import type { Tile } from './terrain/tile';
import type { World } from './world';

/**
 * Trenches (SPEC §4.5 "Trenches"): a line of dug ground a tile wide across the field, with a kink or
 * two in it. It is ground (the material `'trench'`): it stops nothing and costs nothing, and nothing
 * breaks it. What it does is for troops on foot standing in it (`inTrench`), asked where each rule
 * lives: hidden as in a wood (`concealed`, sim/concealment.ts), a quarter of direct fire, half of a
 * burst, and all of a shell from above or fire (`coverProtection`, sim/projectiles.ts), and never crushed by anything
 * of the player's (`crushUnder`, sim/collision.ts). Troops that take cover go to one and hold it
 * (`holdsTrench`; `bestCover` and `findCover`, sim/ai/ambusher.ts; `coverNear`, sim/regiment.ts).
 * Posts dig them for their troops (`planDefenders`, `digPost`), and a Breach's line has one behind its
 * wall (`holdLine`). The first ever to come into view puts up the banner (`stepTrenchCall`).
 */

/** The ground a trench is dug in: open ground that holds nothing. Never water, ice, a bridge, a line, rock, or anything standing. */
const DIGGABLE: ReadonlySet<MaterialId> = new Set(['ground', 'road', 'farmland', 'crater', 'snowdrift', 'dune']);

/** The trench's own salt for the hash its shape comes from. */
const SALT = 0x7e9c;

/**
 * The salt of the stream whether a post digs is rolled on (`planDefenders`, with the post's index), so a
 * battle in which no post digs draws exactly what it did before posts dug.
 */
export const DIG_SALT = 0x7e9d;

/** Whether a tile can be dug: open ground that holds nothing, with nothing under it. */
function diggable(tile: Tile): boolean {
  return DIGGABLE.has(tile.mat) && !tile.under;
}

/**
 * The tiles a trench dug near column `col` from row `fromRow` to row `toRow` would lie on, in order along
 * it, whatever they hold: one tile wide, each tile sharing a side with the next; at each kink (one up to
 * `TRENCH.kinks`, spread along its middle) it steps a column aside in the row, so the kink is two tiles
 * side by side. Its shape is a hash of the terrain's seed and its place, so the same place has the same shape.
 */
function trenchPath(seed: number, col: number, fromRow: number, toRow: number): [number, number][] {
  const dir = toRow >= fromRow ? 1 : -1;
  const n = Math.abs(toRow - fromRow) + 1;
  const h = hashSeed(seed, col, fromRow, toRow, SALT);
  const count = 1 + (h % TRENCH.kinks);
  // Each kink at a hashed place in its own stretch of the run, away from the ends, stepping a hashed way.
  const kinks = new Map<number, number>();
  for (let k = 0; k < count && n >= 3; k++) {
    const hk = hashSeed(h, k);
    const stretch = (n - 2) / count;
    kinks.set(1 + Math.floor(stretch * k + (hk % 1024) / 1024 * stretch), hk & 0x400 ? 1 : -1);
  }
  const out: [number, number][] = [];
  let c = col;
  for (let i = 0; i < n; i++) {
    const r = fromRow + i * dir;
    out.push([c, r]);
    const step = kinks.get(i);
    if (step === undefined) continue;
    c += step;
    out.push([c, r]);
  }
  return out;
}

/**
 * Digs a trench near column `col` from row `fromRow` to row `toRow` (either way), on its path
 * (`trenchPath`), and returns the tiles it is made of, in order along it. Digging one draws nothing. A
 * tile that can't be dug (`DIGGABLE`, or not generated yet: the caller ensures the chunks) is left as it
 * is and is a gap in it; a tile that is a trench already is part of it as it stands. Each tile dug is
 * turned to `'trench'` with no art and no links (the drawing works the run out from the tiles round it),
 * and with `events` pushes a `tileChanged` so a running battle redraws it.
 */
export function digTrench(t: Terrain, col: number, fromRow: number, toRow: number, events?: SimEvent[]): [number, number][] {
  const out: [number, number][] = [];
  for (const [c, r] of trenchPath(t.seed, col, fromRow, toRow)) {
    const tile = t.tile(c, r);
    if (!tile) continue;
    if (tile.mat !== 'trench') {
      if (!diggable(tile)) continue;
      const was = tile.mat;
      tile.mat = 'trench';
      tile.state = 'intact';
      tile.hp = 0;
      delete tile.art;
      delete tile.links;
      delete tile.seen;
      events?.push({ type: 'tileChanged', col: c, row: r, state: 'intact', mat: was });
    }
    out.push([c, r]);
  }
  return out;
}

/** Whether a point is on a trench tile. */
export function trenchAt(t: Terrain, x: number, y: number): boolean {
  return t.tileAt(x, y)?.mat === 'trench';
}

/**
 * Whether the trench's rules apply to a unit (SPEC §4.5 "Trenches"): on foot, its middle on a trench
 * tile, and not aboard the hull, an APC's deck, or a train car, nor in the air. Every rule asks this.
 */
export function inTrench(w: World, e: Enemy): boolean {
  return e.def.mobility === 'foot' && !e.ai.riding && e.ai.carrier === undefined && !onHull(e) && !aloft(e) && trenchAt(w.terrain, e.x, e.y);
}

/**
 * Whether a unit goes to a trench and holds it when it takes cover: troops on foot, but for a sapper
 * team, which runs for the hull and waits only where it hides (SPEC §7.5).
 */
export function holdsTrench(e: Enemy): boolean {
  return holds(e.def);
}

function holds(def: EnemyDef): boolean {
  return def.mobility === 'foot' && !def.sappers;
}

/**
 * Whether troops of a kind start in their post's trench (SPEC §4.5 "Who uses it"): those that hold one
 * (`holdsTrench`) and are found in cover at a post: the squads, the heavy weapons team, and a regiment's
 * riflemen. Not jump troops (who come in from the edges), a trapdoor team (in its hole), or ski troops.
 * A post with none of them digs none.
 */
export function startsInTrench(def: EnemyDef): boolean {
  return def.spawn === 'cover' && holds(def);
}

/** The column a Breach line's trench is dug down: one behind the wall's bunker row, the wall standing at `wall` (world x). */
export function lineColumn(wall: number): number {
  return Math.floor(wall / TERRAIN_GEN.tileSize) + TERRAIN_GEN.fortLine.bunkerBehind + 1;
}

/** A trench dug for a post's troops (`digPost`): where its squads and teams stand, in turn, and the tile on the lane, where a regiment musters. */
export interface PostTrench {
  places: { x: number; y: number }[];
  lane: { x: number; y: number } | null;
}

/**
 * Digs the trench a post's troops start in (SPEC §4.5 "Where they are"), for `troops` (its units that
 * start in one, `startsInTrench`), before anything of the post is put down, and tells the banner of it.
 * Given `wall` (a Breach wall's x), it is the line's: the whole field across, one column behind the
 * wall's bunker row. Otherwise it is the post's own: `TRENCH.post.before` tiles on the hull's side of
 * the post's line `x` (never nearer the frame's leading edge than `SPAWNER.coverBand[0]`), across the
 * lane, as long as its squads and teams need at `TRENCH.spacing` or a regiment's line is wide, with
 * `TRENCH.post.spare` tiles more past each end (the whole field at most). Where its tile on the lane
 * can't be dug, the nearest column up to `TRENCH.post.search` either way (the hull's side first) where
 * it can is taken instead; with none, it is dug where it was wanted, with a gap on the lane.
 */
export function digPost(w: World, x: number, troops: readonly EnemyDef[], wall?: number): PostTrench {
  const t = w.terrain;
  const ts = t.tileSize;
  const squads = troops.filter((d) => !d.regiment).length;
  let col: number;
  let from = 0;
  let to = t.rows - 1;
  if (wall !== undefined) {
    col = lineColumn(wall);
    t.ensure((col - 2) * ts, (col + TRENCH.kinks + 2) * ts);
  } else {
    const lines = troops.flatMap((d) => (d.regiment ? [Math.ceil(((d.regiment.size - 1) * d.regiment.spacing) / ts) + 1] : []));
    const n = Math.min(t.rows, Math.max((squads - 1) * TRENCH.spacing + 1, ...lines) + 2 * TRENCH.post.spare);
    const near = Math.floor((frameRight(w.frame) + SPAWNER.coverBand[0]) / ts);
    const want = Math.max(Math.floor((x - TRENCH.post.before * ts) / ts), near);
    const s = TRENCH.post.search;
    t.ensure((want - s - 2) * ts, (want + s + TRENCH.kinks + 2) * ts);
    const lane = clamp(Math.floor(t.laneY((want + 0.5) * ts) / ts), 0, t.rows - 1);
    from = clamp(lane - Math.floor((n - 1) / 2), 0, t.rows - n);
    to = from + n - 1;
    const onLane = (c: number) =>
      trenchPath(t.seed, c, from, to).some(([pc, r]) => {
        const tile = r === lane ? t.tile(pc, r) : undefined;
        return tile !== undefined && (tile.mat === 'trench' || diggable(tile));
      });
    const tries = Array.from({ length: 2 * s + 1 }, (_, k) => want + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2)).filter((c) => c >= near);
    col = tries.find(onLane) ?? want;
  }
  const tiles = digTrench(t, col, from, to, w.events);
  trenchDug(w, tiles);
  const lane = t.laneY((col + 0.5) * ts);
  const mid = nearestTile(tiles, lane, ts);
  return { places: trenchPlaces(tiles, lane, ts, squads), lane: mid === undefined ? null : centre(tiles[mid]!, ts) };
}

function centre([c, r]: [number, number], ts: number): { x: number; y: number } {
  return { x: (c + 0.5) * ts, y: (r + 0.5) * ts };
}

/** The index of the trench tile nearest the lane (`lane`, a world y), or undefined for none. */
function nearestTile(tiles: readonly [number, number][], lane: number, ts: number): number | undefined {
  if (tiles.length === 0) return undefined;
  return tiles.reduce((best, [, r], i) => (Math.abs((r + 0.5) * ts - lane) < Math.abs((tiles[best]![1] + 0.5) * ts - lane) ? i : best), 0);
}

/**
 * Where `n` squads stand in a trench (`tiles`, in order along it): the first on the tile nearest the
 * lane (`lane`, a world y), the rest `TRENCH.spacing` tiles apart along it, either side in turn; a place
 * that falls in a gap or past an end is skipped, so a short trench may hold fewer.
 */
export function trenchPlaces(tiles: readonly [number, number][], lane: number, ts: number, n: number): { x: number; y: number }[] {
  const mid = nearestTile(tiles, lane, ts);
  const out: { x: number; y: number }[] = [];
  if (mid === undefined) return out;
  for (let k = 0; out.length < n && k <= 2 * tiles.length; k++) {
    const tile = tiles[mid + (k % 2 === 0 ? 1 : -1) * Math.ceil(k / 2) * TRENCH.spacing];
    if (tile) out.push(centre(tile, ts));
  }
  return out;
}

/**
 * A trench dug in a battle (`digTrench`'s tiles): the banner waits for the frame to reach the nearest
 * dug and not yet seen (`World.trenchCall`). Its banner is a first sighting (SPEC §4.5 "Told once"), so
 * nothing with the first sightings off (`World.discovered` null: the tests, the attract mode,
 * `?discoveries=all`), nor once one has been seen (ever: `WorldOptions.trenchSeen`, or this battle).
 */
export function trenchDug(w: World, tiles: readonly [number, number][]): void {
  if (w.discovered === null || w.trenchCall === 'called' || tiles.length === 0) return;
  const x = Math.min(...tiles.map(([c]) => c)) * w.terrain.tileSize;
  w.trenchCall = Math.min(w.trenchCall ?? Infinity, x);
}

/**
 * Each step, after the frame has moved: the first trench ever to come into view (the frame's leading
 * edge reaching its nearest tile) puts up the banner, once. With no trench dug, nothing.
 */
export function stepTrenchCall(w: World): void {
  const at = w.trenchCall;
  if (typeof at !== 'number' || frameRight(w.frame) < at) return;
  w.trenchCall = 'called';
  w.events.push({ type: 'trenchSighted' });
}
