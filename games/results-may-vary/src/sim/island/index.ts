// The island (SPEC 5.1, 5.2): made from the seed, rolling only `rng.island` and `rng.wildlife` and the position
// hash, and never the deal's streams. A placeholder for SPEC 5's geology, which M1 replaces: build.ts lays it down
// in SPEC 5.2's order, steps 1 to 6; this file takes the start (step 11), checks the island (step 12: SPEC 5.1's
// sizes and the site's guarantees, site.ts), and tries again until one passes. Each try rolls on from where the
// last left the island stream, so the reference number alone decides the island. Then the dressing animals, on
// the wildlife stream.

import { nextRange, type RngState } from '@html-games/core';
import { CELL, solidKind } from '../../content/cells.ts';
import { ISLAND } from '../../content/island.ts';
import type { Streams } from '../rng.ts';
import type { World } from '../world.ts';
import { buildIsland, type Built } from './build.ts';
import type { CellRect, Dressing, Site } from './site.ts';

const W = ISLAND.w;
const H = ISLAND.h;
const SEA = ISLAND.seaRow;

/** Each column's top solid cell (under open sea, the seafloor). */
function surfaceOf(cells: number[]): number[] {
  const out: number[] = [];
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H - 1 && !solidKind(cells[y * W + x]!)) y++;
    out.push(y);
  }
  return out;
}

/** The cave whose landward end lies nearest an end of the tube, and that distance. */
function nearestCave(tube: CellRect, caves: CellRect[], cells: number[]): { cave: CellRect; gap: number } | null {
  let best: { cave: CellRect; gap: number } | null = null;
  for (const cave of caves) {
    const opensEast = cells[SEA * W + cave.x + cave.w] === CELL.sea;
    const landward = opensEast ? cave.x : cave.x + cave.w - 1;
    const gap = Math.min(Math.abs(landward - tube.x), Math.abs(landward - (tube.x + tube.w - 1)));
    if (best === null || gap < best.gap) best = { cave, gap };
  }
  return best;
}

/** What is wrong with a try, against SPEC 5.1's sizes and the site's guarantees; empty if nothing. */
export function islandProblems(b: Built): string[] {
  const out: string[] = [];
  const cells = b.cells;
  const kind = (x: number, y: number) => (x < 0 || x >= W || y < 0 || y >= H ? CELL.basalt : cells[y * W + x]!);
  const rock = (x: number, y: number) => solidKind(kind(x, y)) && kind(x, y) !== CELL.magma;
  const surface = surfaceOf(cells);

  // SPEC 5.1: the island at the sea line, open sea at each edge, the summit.
  let west = -1;
  let east = -1;
  for (let x = 0; x < W; x++) {
    if (surface[x]! <= SEA) {
      if (west < 0) west = x;
      east = x;
    }
  }
  if (west < ISLAND.seaEdge || east > W - 1 - ISLAND.seaEdge) out.push(`open sea at the edges (${west}..${east})`);
  const width = east - west + 1;
  if (width < ISLAND.width[0] || width > ISLAND.width[1]) out.push(`width ${width}`);
  let summit = H;
  for (const y of surface) summit = Math.min(summit, y);
  if (SEA - summit < ISLAND.summit[0] || SEA - summit > ISLAND.summit[1]) out.push(`summit ${SEA - summit}`);
  // The cutaway shows a beach (SPEC 19.1): sand on top within 10 columns of one shore or the other.
  let beach = false;
  for (let i = 0; i < 10; i++) for (const x of [west + i, east - i]) if (x >= 0 && x < W && kind(x, surface[x]!) === CELL.sand) beach = true;
  if (!beach) out.push('no beach');

  // The site.
  const tube = b.tube;
  if (tube === null) return [...out, 'no tube'];
  const floor = tube.y + tube.h;
  if (SEA - floor < 4) out.push('tube too low');
  for (let x = tube.x; x < tube.x + tube.w; x++) {
    for (let y = tube.y; y < floor; y++) if (kind(x, y) !== CELL.air) out.push(`tube not open at ${x},${y}`);
    if (!rock(x, floor) || !rock(x, tube.y - 1) || !rock(x, tube.y - 2)) out.push(`tube not walled at ${x}`);
    const cover = tube.y - surface[x]!;
    if (cover < 3 || cover > 25) out.push(`cover ${cover} at ${x}`);
  }
  for (let x = tube.x - 10; x < tube.x + tube.w + 10; x++) for (let y = floor; y < floor + 8; y++) if (!rock(x, y)) out.push(`under the tube at ${x},${y}`);
  const near = nearestCave(tube, b.caves, cells);
  if (near === null) return [...out, 'no cave'];
  if (near.gap > 30) out.push(`cave ${near.gap} from the tube`);
  return out;
}

/** Birds over the coast and crabs on dry beach sand, on the wildlife stream. */
function dressing(r: RngState, cells: number[], surface: number[]): Dressing[] {
  const out: Dressing[] = [];
  const birds = nextRange(r, ISLAND.birds[0], ISLAND.birds[1]);
  for (let i = 0; i < birds; i++) {
    const x = nextRange(r, 6, W - 7);
    const y = nextRange(r, 4, Math.max(5, Math.min(SEA, surface[x]!) - 8));
    out.push({ kind: 'bird', x, y });
  }
  const beach: number[] = [];
  for (let x = 0; x < W; x++) if (surface[x]! < SEA && cells[surface[x]! * W + x] === CELL.sand) beach.push(x);
  const crabs = nextRange(r, ISLAND.crabs[0], ISLAND.crabs[1]);
  for (let i = 0; i < crabs && beach.length > 0; i++) {
    const x = beach[nextRange(r, 0, beach.length - 1)]!;
    out.push({ kind: 'crab', x, y: surface[x]! - 1 });
  }
  return out;
}

export function makeIsland(seed: string, rng: Streams): World {
  for (let i = 0; i < ISLAND.tries; i++) {
    const b = buildIsland(rng.island);
    if (islandProblems(b).length > 0) continue;
    const surface = surfaceOf(b.cells);
    const site: Site = {
      tube: b.tube!,
      cave: nearestCave(b.tube!, b.caves, b.cells)!.cave,
      surface,
      vent: b.vent,
      magma: b.magma,
      wind: b.wind,
      fumaroles: b.fumaroles,
      animals: dressing(rng.wildlife, b.cells, surface),
    };
    return { w: W, h: H, seaRow: SEA, cells: b.cells, rev: 0, site };
  }
  throw new Error(`no island for ${seed} in ${ISLAND.tries} tries`);
}
