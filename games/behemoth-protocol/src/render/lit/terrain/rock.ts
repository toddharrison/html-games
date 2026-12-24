import { BIOME_IDS, type BiomeId } from '../../../content/biomes';
import { Rng } from '../../../sim/rng';
import { LOOKS, lookPalette, type Pal } from '../../looks';
import { CLUMP, TILE } from '../../views/tileFrames';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { paint, rgbaOf, type LitPicture } from '../picture';

/**
 * Rock as lit pictures (SPEC §11.5): the outcrop's boulders, their rubble, and the gravel under
 * them, in every biome and look, coloured from the look's palette. A boulder is built as the old
 * one was (render/oldPictures/tileArt.ts `boulder`): a few big blocks lying over one another, seams where they
 * meet, a swirl, pale flecks, and moss (snow caps in the arctic). The old rock's lit and shaded
 * tones are not painted: each block's faces are tilted, so the light makes them, and they change
 * places when the sun does. What is painted is the stone's own pattern (SPEC §11.5 "The rule"):
 * each block in a tone of its own, the seams and the swirl dark.
 */

/**
 * A sheet no old picture stands behind: every boulder an outcrop is laid from, `OUTCROP` of them
 * for each biome and look, framed `rockFrame('<biome>_<look>', n)`. The old sheet has two rock
 * frames, and two pictures over many tiles show as a repeat; the light pilot gives each rock tile
 * one of its look's by where it stands (render/light/pilot.ts `vary`).
 */
export const LIT_ROCKS = 'lit_rocks';

/** How many boulders a look has for an outcrop: four places of a 2×2 block of tiles (the pilot's), two pictures to each. */
export const OUTCROP = 8;

/** A boulder's frame on `LIT_ROCKS`: `sheet` is the biome and look as the terrain sheets name them (`temperate_spring`). */
export const rockFrame = (sheet: string, n: number): string => `${sheet}.${n}`;

const R = HEIGHTS.rock;
const C = CLUMP / 2;
/** A face is never smaller than this many pixels (seams and cracks not counted), with at least `INSIDE` of them clear of its edge: no shards. */
export const SMALLEST_FACE = 10;
const INSIDE = 2;

/** One flat face: its height at a pixel's middle (x, y) of the picture is `a·x + b·y + c`. */
interface Plane {
  a: number;
  b: number;
  c: number;
}
const on = (p: Plane, x: number, y: number) => p.a * x + p.b * y + p.c;

/**
 * A block: the point its share of the rock is measured from and how far that share reaches past an
 * even split with its neighbours (`reach`), and its top (one tilted face, or two falling from a ridge).
 */
interface Block {
  x: number;
  y: number;
  reach: number;
  top: Plane[];
}

/**
 * A boulder's build: the sides of its outline, each rising from the foot all round (one face each,
 * whichever block it crosses); its blocks, sharing the rock out between them; how high the seams
 * lie where blocks meet; and how steeply each block falls to its seam with each other one.
 */
interface Build {
  sides: Plane[];
  blocks: Block[];
  seam: number;
  fall: number[][];
}

/** What each pixel of a boulder is, before it is coloured for a look. */
const NONE = 0;
const PALE = 1;
const MID = 2;
const DEEP = 3;
const SEAM = 4;
const FLECK = 5;

/** A boulder's build, the same in every look: its heights, what each pixel is, and where snow lies in the arctic and moss elsewhere. */
interface Shape {
  z: Float32Array;
  code: Uint8Array;
  cap: Uint8Array;
  moss: Uint8Array;
}

/**
 * The old rock's build with its blocks cut flat (render/oldPictures/tileArt.ts `boulder`: slabs lying over one
 * another round the middle). The outline is five or six sides, each rising from the foot at a
 * steepness of its own: a gentle side is broad and a steep one narrow, as the old rock's lit
 * crescent and dark rim were. Three blocks share the rock out round the middle, as the old one's
 * slabs at the corners, and mostly a fourth, higher one lies over them where they meet, as its
 * middle slab. Each block's top is its own height and tilt, and each falls to the seams it shares at
 * a steepness of its own.
 */
function design(rng: Rng): Build {
  const n = rng.int(5, 6);
  const gaps = Array.from({ length: n }, () => rng.range(0.7, 1.4));
  const round = gaps.reduce((a, g) => a + g, 0);
  let turn = rng.range(0, Math.PI * 2);
  const sides = gaps.map((gap): Plane => {
    turn += (gap / round) * Math.PI * 2;
    const [ux, uy, s, out] = [Math.cos(turn), Math.sin(turn), rng.range(R.slope[0], R.slope[1]), rng.range(9, 11)];
    return { a: -s * ux, b: -s * uy, c: R.foot + s * (out + C * ux + C * uy) };
  });
  fit(sides);
  const top = (x: number, y: number, h: number): Plane[] => {
    const lie = rng.range(0, Math.PI * 2);
    const [vx, vy] = [Math.cos(lie) * R.tilt, Math.sin(lie) * R.tilt];
    const c = h - vx * x - vy * y;
    if (!rng.chance(0.3)) return [{ a: vx, b: vy, c }];
    // A ridge through the block's point, its two faces falling away either side.
    return [
      { a: vx, b: vy, c },
      { a: -vx, b: -vy, c: h + vx * x + vy * y },
    ];
  };
  let a = rng.range(0, Math.PI * 2);
  const blocks = [0, 1, 2].map((): Block => {
    a += ((Math.PI * 2) / 3) * rng.range(0.6, 1.4);
    const d = rng.range(3, 6);
    const [x, y] = [C + Math.cos(a) * d, C + Math.sin(a) * d];
    return { x, y, reach: rng.range(-8, 8), top: top(x, y, rng.range(R.under[0], R.under[1])) };
  });
  if (rng.chance(0.8)) {
    const [x, y] = [C + rng.range(-2.5, 2.5), C + rng.range(-2.5, 2.5)];
    blocks.push({ x, y, reach: rng.range(-3, 3), top: top(x, y, rng.range(R.main[0], R.main[1])) });
  }
  const lowest = Math.min(...blocks.map((b) => on(b.top[0]!, b.x, b.y)));
  return { sides, blocks, seam: lowest - rng.range(0.8, 1.2), fall: blocks.map(() => blocks.map(() => rng.range(0.25, 0.45))) };
}

/** The outline drawn in until none of the rock lies on the picture's edge (so tiles join along the blocks' own edges, never the square's): each pass, the sides that stand lowest over the edge where it does. */
function fit(sides: Plane[]): void {
  const ring = Array.from({ length: CLUMP }, (_, k): [number, number][] => [
    [k, 0],
    [k, CLUMP - 1],
    [0, k],
    [CLUMP - 1, k],
  ]).flat();
  for (;;) {
    const over = new Set<Plane>();
    for (const [x, y] of ring) {
      const hs = sides.map((p) => on(p, x + 0.5, y + 0.5));
      if (Math.min(...hs) >= R.foot) over.add(sides[hs.indexOf(Math.min(...hs))]!);
    }
    if (!over.size) return;
    for (const p of over) p.c -= Math.hypot(p.a, p.b) * 0.25;
  }
}

/** Whether the outline's sides close round the rock: their facings leave no gap near half a turn (else it would run on to the picture's edge). */
function closed(sides: readonly Plane[]): boolean {
  const turns = sides.map((p) => Math.atan2(-p.b, -p.a)).sort((a, b) => a - b);
  return turns.every((t, j) => (j ? t - turns[j - 1]! : t + Math.PI * 2 - turns.at(-1)!) < Math.PI * 0.85);
}

/** A face's number: an outline side `OUTLINE + k` (one face, whatever blocks it crosses); block `i`'s top `i × 8 + t`, and its fall to its seam with block `j`, `i × 8 + 2 + j`. */
const OUTLINE = 64;

/**
 * Which block each pixel is in (the nearest by its point, less its reach), which face is the lowest
 * there (-1 for none), and how high. Where two blocks meet, both fall to one seam height, and the
 * outline's sides are the same for all of them, so the rock has no step anywhere but its foot.
 */
function lay({ sides, blocks, seam, fall }: Build): { z: Float32Array; face: Int16Array; block: Int8Array } {
  const z = new Float32Array(CLUMP * CLUMP);
  const face = new Int16Array(CLUMP * CLUMP).fill(-1);
  const block = new Int8Array(CLUMP * CLUMP).fill(-1);
  const power = (b: Block, x: number, y: number) => (x - b.x) ** 2 + (y - b.y) ** 2 - b.reach;
  for (let p = 0; p < CLUMP * CLUMP; p++) {
    const [x, y] = [(p % CLUMP) + 0.5, Math.floor(p / CLUMP) + 0.5];
    const near = blocks.map((b) => power(b, x, y));
    const i = near.indexOf(Math.min(...near));
    let [low, which] = [Infinity, -1];
    const offer = (h: number, f: number) => {
      if (h < low) [low, which] = [h, f];
    };
    sides.forEach((s, k) => offer(on(s, x, y), OUTLINE + k));
    blocks[i]!.top.forEach((t, k) => offer(on(t, x, y), i * 8 + k));
    // How far inside block i from its line with block j: the difference of the two, which is level along the line.
    blocks.forEach((b, j) => j !== i && offer(seam + (fall[i]![j]! * (near[j]! - near[i]!)) / (2 * Math.hypot(b.x - blocks[i]!.x, b.y - blocks[i]!.y)), i * 8 + 2 + j));
    if (low < R.foot) continue;
    z[p] = low;
    face[p] = which;
    block[p] = i;
  }
  return { z, face, block };
}

const at = (x: number, y: number) => (x >= 0 && y >= 0 && x < CLUMP && y < CLUMP ? y * CLUMP + x : -1);
const around = (i: number) => {
  const [x, y] = [i % CLUMP, Math.floor(i / CLUMP)];
  return [at(x + 1, y), at(x - 1, y), at(x, y + 1), at(x, y - 1)];
};

/**
 * The faces too small to read (`SMALLEST_FACE`, `INSIDE`), counting only the pixels `open` holds
 * (not cut by a seam). A face's few pixels at its point, cut off from the rest where faces meet, are
 * counted with it: the light, which reads a slope over four pixels, makes nothing of them.
 */
function shards(face: Int16Array, open: (i: number) => boolean): number[] {
  const size = new Map<number, number>();
  const inside = new Map<number, number>();
  for (let i = 0; i < face.length; i++) {
    const f = face[i]!;
    if (f < 0 || !open(i)) continue;
    size.set(f, (size.get(f) ?? 0) + 1);
    if (around(i).every((j) => j >= 0 && face[j] === f && open(j))) inside.set(f, (inside.get(f) ?? 0) + 1);
  }
  return [...size].filter(([f, n]) => n < SMALLEST_FACE || (inside.get(f) ?? 0) < INSIDE).map(([f]) => f);
}

/**
 * Each boulder's seed: one whose first design is fit (`build`), so a boulder is made at once, picked
 * by eye from the first fit ones of the seeds under 6,000 (those whose seams met in a Y at the middle
 * were passed over: they read as a cube). A design that is not fit is tried again from the seed's
 * stream (slowly: about one in three hundred is fit), so a change to the numbers above still makes a
 * boulder, only later and another one.
 */
const SEEDS = [695, 730, 770, 1329, 1783, 1947, 3817, 5643];

/** Boulder `n`'s build: its seed's first fit design. */
function shapeOf(n: number): Shape {
  const rng = new Rng(SEEDS[n]!);
  for (let tries = 0; tries < 5000; tries++) {
    const shape = build(rng, design(rng));
    if (shape) return shape;
  }
  throw new Error(`rock ${n}: no boulder without a shard`);
}

/** A boulder from its design: null if it is unfit (`shapeOf`). */
function build(rng: Rng, made: Build): Shape | null {
  const W = CLUMP;
  // A face too small to read is closed over: an outline side is taken away (if the rest still close
  // round the rock), one of a ridge's two faces too; a block's fall to a seam is made gentler, and a
  // top lowered, so each spreads; then the rock is laid again. Last, it must cover most of its tile.
  let { z, face, block } = lay(made);
  for (let pass = 0; ; pass++) {
    const small = shards(face, () => true).sort((a, b) => b - a);
    if (!small.length) break;
    if (pass === 40) return null;
    for (const f of small) {
      if (f >= OUTLINE) {
        // Taken away; or, where the rest would leave the rock open, drawn in half a pixel, so it spreads.
        const rest = made.sides.filter((_, k) => k !== f - OUTLINE);
        const side = made.sides[f - OUTLINE]!;
        if (closed(rest)) {
          made.sides = rest;
          fit(made.sides);
        } else side.c -= Math.hypot(side.a, side.b) * 0.5;
        break;
      }
      const [i, k] = [f >> 3, f & 7];
      const b = made.blocks[i]!;
      if (k < 2 && b.top.length === 2) {
        b.top.splice(k, 1);
        continue;
      }
      if (k >= 2) made.fall[i]![k - 2]! *= 0.85;
      else b.top[0]!.c -= 0.15;
      if (k >= 2 ? made.fall[i]![k - 2]! >= 0.15 : on(b.top[0]!, b.x, b.y) - made.seam >= 0.4) continue;
      // A block that will not spread so far goes, and the blocks beside it share its place; a rock keeps three.
      if (made.blocks.length === 3) return null;
      made.blocks.splice(i, 1);
      made.fall.splice(i, 1);
      for (const row of made.fall) row.splice(i, 1);
      break;
    }
    ({ z, face, block } = lay(made));
  }
  const rock = (j: number) => j >= 0 && face[j]! >= 0;
  // Over most of the tile it stands on, and past the tile's square on every side, so tiles lie over one another.
  const t0 = (CLUMP - TILE) / 2;
  let covered = 0;
  const past = [false, false, false, false];
  for (let i = 0; i < W * W; i++) {
    if (!rock(i)) continue;
    const [x, y] = [i % W, Math.floor(i / W)];
    if (x >= t0 && y >= t0 && x < t0 + TILE && y < t0 + TILE) covered++;
    [x < t0, x >= t0 + TILE, y < t0, y >= t0 + TILE].forEach((out, k) => (past[k] ||= out));
  }
  if (covered < TILE * TILE * 0.72 || past.includes(false)) return null;
  // Each block in one of the stone's three tones, round them in turn: three blocks are three tones, and a fourth shares the first's, a seam between them.
  const code = new Uint8Array(W * W);
  const cap = new Uint8Array(W * W);
  const moss = new Uint8Array(W * W);
  for (let i = 0; i < W * W; i++) if (rock(i)) code[i] = PALE + (block[i]! % 3);

  const cut = (i: number) => {
    code[i] = SEAM;
    // At the foot the seam is only colour: a cut there would be a notch in the outline.
    if (around(i).every(rock)) z[i] = z[i]! - R.seam;
  };
  // Seams where block meets block.
  for (let y = 0; y < W; y++) {
    for (let x = 0; x < W; x++) {
      const i = at(x, y);
      if (rock(i) && [at(x + 1, y), at(x, y + 1)].some((j) => rock(j) && block[j] !== block[i])) cut(i);
    }
  }
  // The swirl, as the old rock's lit crescents and dark rims curled round each other: a crack curling out round the middle, wider as it goes.
  const [sx, sy] = [C + rng.range(-2, 2), C + rng.range(-2, 2)];
  const [from, way, turns] = [rng.range(0, Math.PI * 2), rng.chance(0.5) ? 1 : -1, rng.range(3.6, 4.6)];
  for (let t = 0; t < turns; t += 0.06) {
    const r = 2 + t * 0.4;
    const i = at(Math.floor(sx + Math.cos(from + way * t) * r), Math.floor(sy + Math.sin(from + way * t) * r * 0.85));
    if (rock(i) && code[i] !== SEAM) cut(i);
  }
  // And no shard once the seams and the swirl have cut the faces.
  if (shards(face, (i) => code[i] !== SEAM).length) return null;

  // Pale flecks; moss in the crevices beside the seams; and where snow lies in the arctic: the blocks' tops, ragged at their edges.
  const stone = [...Array(W * W).keys()].filter((i) => rock(i) && code[i] !== SEAM);
  for (let k = 0; k < 5; k++) code[rng.pick(stone)] = FLECK;
  const crevice = stone.filter((i) => around(i).some((j) => code[j] === SEAM));
  for (let k = 0; k < 4; k++) moss[rng.pick(crevice)] = 1;
  for (const i of stone) {
    const top = face[i]! < OUTLINE && (face[i]! & 7) < 2;
    const rim = around(i).some((j) => j < 0 || face[j] !== face[i]);
    if (top && (!rim || rng.chance(0.5))) cap[i] = 1;
  }
  for (let k = 0; k < 10; k++) cap[rng.pick(stone)] = 1;
  return { z, code, cap, moss };
}

/** `a` blended toward `b` by `t`, as `#rrggbb`. */
function mix(a: string, b: string, t: number): string {
  const [p, q] = [rgbaOf(a), rgbaOf(b)];
  const hex = (c: number) =>
    Math.round(p[c]! + (q[c]! - p[c]!) * t)
      .toString(16)
      .padStart(2, '0');
  return `#${hex(0)}${hex(1)}${hex(2)}`;
}

/** The stone's tones in a look: a pale block, the stone's own, a deep block, the seams, the flecks. */
const tonesOf = (pal: Pal): string[] => ['', mix(pal.stone, pal.stoneHi, 0.7), pal.stone, mix(pal.stone, pal.stoneDark, 0.55), pal.stoneDark, pal.stoneHi];

/** A boulder coloured for a look: snow on its tops in the arctic, moss in its crevices elsewhere (the old art's `grassLight` and `grassDark`). */
function boulder(shape: Shape, pal: Pal, biome: BiomeId): LitPicture {
  const tones = tonesOf(pal);
  const arctic = biome === 'arctic';
  return paint(CLUMP, CLUMP, (p) => {
    for (let i = 0; i < CLUMP * CLUMP; i++) {
      const c = shape.code[i]!;
      if (c === NONE) continue;
      const colour = arctic && shape.cap[i] && c !== SEAM ? pal.grassLight : !arctic && shape.moss[i] ? pal.grassDark : tones[c]!;
      p.px(i % CLUMP, Math.floor(i / CLUMP), colour, shape.z[i]!);
    }
  });
}

/**
 * A boulder blown apart (`rock_rubble`): chunks of the blocks' stone over dark earth, each a low
 * three-sided point in one of the blocks' tones, so the light gives each a lit side and a dark one.
 */
function rubble(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  const tones = tonesOf(pal);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.dirtDark, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 10, pal.gravel);
    for (let k = 0; k < 8; k++) {
      const [cx, cy, peak, tone] = [rng.range(2, 14), rng.range(2, 14), rng.range(R.chunk[0], R.chunk[1]), rng.pick([PALE, MID, DEEP])];
      const turn = rng.range(0, Math.PI * 2);
      const sides = [0, 1, 2].map((f) => {
        const a = turn + (f * Math.PI * 2) / 3 + rng.range(-0.3, 0.3);
        return [Math.cos(a), Math.sin(a), R.chunkSlope * rng.range(0.8, 1.3)] as const;
      });
      for (let y = Math.floor(cy - 3); y <= cy + 3; y++) {
        for (let x = Math.floor(cx - 3); x <= cx + 3; x++) {
          const [dx, dy] = [x + 0.5 - cx, y + 0.5 - cy];
          const h = peak - Math.max(...sides.map(([ux, uy, s]) => s * (dx * ux + dy * uy)));
          if (h >= R.chunk[0] / 2 && h > p.z(x, y)) p.px(x, y, tones[tone]!, h);
        }
      }
    }
  });
}

/** The gravel a boulder lies on (`rock_base`), seen between the boulders: the old tile's flecks, and level, so a tile's square never shows as an edge. */
function base(pal: Pal, seed: number): LitPicture {
  const rng = new Rng(seed);
  return paint(TILE, TILE, (p) => {
    p.rect(0, 0, TILE, TILE, pal.gravel, 0);
    p.speckle(rng, 0, 0, TILE, TILE, 20, pal.stoneDark);
    p.speckle(rng, 0, 0, TILE, TILE, 6, pal.dirtDark);
  });
}

export const FAMILY: LitFamily = {
  id: 'rock',
  title: 'Rock',
  pictures() {
    const shapes = Array.from({ length: OUTCROP }, (_, n) => shapeOf(n));
    const frames = new Map<string, LitPicture>();
    for (const biome of BIOME_IDS) {
      for (const look of LOOKS[biome]) shapes.forEach((shape, n) => frames.set(rockFrame(`${biome}_${look.id}`, n), boulder(shape, lookPalette(biome, look), biome)));
    }
    return [[LIT_ROCKS, frames]];
  },
  sheets(biome, _look, pal) {
    return {
      tiles: new Map([
        ['rock_base', base(pal, 1690)],
        ['rock_rubble', rubble(pal, 1700)],
      ]),
      // The old sheet's two frames are the look's first two boulders.
      clumps: new Map([
        ['boulder0', boulder(shapeOf(0), pal, biome)],
        ['boulder1', boulder(shapeOf(1), pal, biome)],
      ]),
    };
  },
  pending: [],
  exempt: {},
};
