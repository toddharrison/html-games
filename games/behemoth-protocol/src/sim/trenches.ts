import type { MaterialId } from '../content/terrain';
import { TRENCH } from '../content/tuning';
import { aloft, onHull, type Enemy } from './entities';
import type { SimEvent } from './events';
import { frameRight } from './frame';
import { hashSeed } from './rng';
import type { Terrain } from './terrain';
import type { World } from './world';

/**
 * Trenches (SPEC §4.5 "Trenches"): a line of dug ground a tile wide across the field, with a kink or
 * two in it. It is ground (the material `'trench'`): it stops nothing and costs nothing, and nothing
 * breaks it. What it does is for troops on foot standing in it (`inTrench`), asked where each rule
 * lives: hidden as in a wood (`concealed`, sim/concealment.ts), half of direct fire and all of a burst,
 * a shell from above, or fire (`coverProtection`, sim/projectiles.ts), and never crushed by anything
 * of the player's (`crushUnder`, sim/collision.ts). Troops that take cover go to one and hold it
 * (`holdsTrench`; `bestCover` and `findCover`, sim/ai/ambusher.ts; `coverNear`, sim/regiment.ts).
 * The first to come into view in a battle puts up the banner (`stepTrenchCall`).
 */

/** The ground a trench is dug in: open ground that holds nothing. Never water, ice, a bridge, a line, rock, or anything standing. */
const DIGGABLE: ReadonlySet<MaterialId> = new Set(['ground', 'road', 'farmland', 'crater', 'snowdrift', 'dune']);

/** The trench's own salt for the hash its shape comes from. */
const SALT = 0x7e9c;

/**
 * Digs a trench near column `col` from row `fromRow` to row `toRow` (either way), and returns the tiles
 * it is made of, in order along it. One tile wide, each tile sharing a side with the next: at each
 * kink (one up to `TRENCH.kinks`, spread along its middle) it steps a column aside in the row, so the
 * kink is two tiles side by side. Its shape is a hash of the terrain's seed and its place, so digging
 * one draws nothing and the same place digs the same trench. A tile that can't be dug (`DIGGABLE`, or
 * not generated yet: the caller ensures the chunks) is left as it is and is a gap in it; a tile that is
 * a trench already is part of it as it stands. Each tile dug is turned to `'trench'` with no art and no
 * links (the drawing works the run out from the tiles round it), and with `events` pushes a
 * `tileChanged` so a running battle redraws it.
 */
export function digTrench(t: Terrain, col: number, fromRow: number, toRow: number, events?: SimEvent[]): [number, number][] {
  const dir = toRow >= fromRow ? 1 : -1;
  const n = Math.abs(toRow - fromRow) + 1;
  const h = hashSeed(t.seed, col, fromRow, toRow, SALT);
  const count = 1 + (h % TRENCH.kinks);
  // Each kink at a hashed place in its own stretch of the run, away from the ends, stepping a hashed way.
  const kinks = new Map<number, number>();
  for (let k = 0; k < count && n >= 3; k++) {
    const hk = hashSeed(h, k);
    const stretch = (n - 2) / count;
    kinks.set(1 + Math.floor(stretch * k + (hk % 1024) / 1024 * stretch), hk & 0x400 ? 1 : -1);
  }
  const out: [number, number][] = [];
  const lay = (c: number, r: number) => {
    const tile = t.tile(c, r);
    if (!tile) return;
    if (tile.mat !== 'trench') {
      if (!DIGGABLE.has(tile.mat) || tile.under) return;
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
  };
  let c = col;
  for (let i = 0; i < n; i++) {
    const r = fromRow + i * dir;
    lay(c, r);
    const step = kinks.get(i);
    if (step === undefined) continue;
    c += step;
    lay(c, r);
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
  return e.def.mobility === 'foot' && !e.def.sappers;
}

/**
 * A trench dug in a battle (`digTrench`'s tiles): the banner waits for the frame to reach the nearest
 * dug and not yet seen (`World.trenchCall`). Nothing once the battle's banner has gone up.
 */
export function trenchDug(w: World, tiles: readonly [number, number][]): void {
  if (w.trenchCall === 'called' || tiles.length === 0) return;
  const x = Math.min(...tiles.map(([c]) => c)) * w.terrain.tileSize;
  w.trenchCall = Math.min(w.trenchCall ?? Infinity, x);
}

/**
 * Each step, after the frame has moved: the first trench to come into view in a battle (the frame's
 * leading edge reaching its nearest tile) puts up the banner, once. With no trench dug, nothing.
 */
export function stepTrenchCall(w: World): void {
  const at = w.trenchCall;
  if (typeof at !== 'number' || frameRight(w.frame) < at) return;
  w.trenchCall = 'called';
  w.events.push({ type: 'trenchSighted' });
}
