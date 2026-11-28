// The ground (SPEC 6.8, 12.1, the beauty pass): every pixel of terrain drawn from the world, in chunks of
// 16×16 tiles that are built when first seen and cached. Ground types overlap each other along ragged
// edges, water darkens with depth and has a foam line at the shore, colour drifts across the map with
// smooth noise fields, and small things that are only drawn (grass clumps, flowers, ferns, pebbles,
// rocks of several sizes) are scattered by position hash and noise. All of it is the renderer's own: the
// same for a seed and a tile every time, and never read by the simulation.

import { BAND, F, FLAG, T, TERRAIN, WATER } from '../content/terrain.ts';
import type { Season } from '../sim/seasons.ts';
import { perlin } from '../sim/worldgen/noise.ts';
import { idx, type World } from '../sim/world.ts';
import { PALETTE, TERRAIN_COLOR, rgb } from './palette.ts';
import { findFalls } from './falls.ts';
import { rh } from './tiles.ts';

const TILE = 16;
const CHUNK = 16;
const CPX = CHUNK * TILE;
const SIZE = 256;
const MAX_CHUNKS = 28;

type RGB = [number, number, number];

/** Grounds whose tiles keep their exact squares: the overhang's floor. */
const HARD = new Set<number>([T.shelter]);

const C = (hex: string): RGB => rgb(hex);
const BASE: RGB[] = TERRAIN_COLOR.map((k) => C(PALETTE[k]));
// Each ground's two moods, which the large noise field moves between (lush/dry, mossy/needled, ...).
const MOOD: Partial<Record<number, [RGB, RGB]>> = {
  [T.meadow]: [C('#6f9049'), C('#8c9152')],
  [T.highMeadow]: [C('#879f57'), C('#a3a067')],
  [T.forest]: [C('#34502f'), C('#3d4331')],
  [T.scrub]: [C('#66724a'), C('#7a7656')],
  [T.reeds]: [C('#46583a'), C('#535838')],
  [T.marsh]: [C('#58733f'), C('#667145')],
  [T.sand]: [C('#c9b98b'), C('#b9a77a')],
  [T.talus]: [C('#6a675f'), C('#5e5d57')],
  [T.scree]: [C('#8a877e'), C('#7b7870')],
  [T.rock]: [C('#7a776d'), C('#6c6e6a')],
  [T.boulders]: [C('#78776c'), C('#6e6c62')],
  [T.cliff]: [C('#6e716c'), C('#646660')],
  [T.headwall]: [C('#6a6d69'), C('#5f625e')],
};
const SHALLOW = C('#55888c');
const DEEP = C('#2b5163');
const STREAM = C('#3a6a74');
const FOAM = C('#a9c6bf');
/** Ankle-deep water over a gravel bar (gravel shallows). */
const GRAVEL_WATER = C('#8aa79c');
const SNOW = C('#eef1ee');
/** Snow in shade: a little blue. */
const SNOW_SHADE = C('#c9d5e0');
/** Grass cured in the autumn, and reeds gone over. */
const CURED = C('#ad9e62');
const CURED_REEDS = C('#9c8656');
/** Ice on still water, and its cracks. */
const LAKE_ICE = C('#b7cad1');
const ICE_CRACK = C('#8ea6b1');
/** Ground that cures in the autumn. */
const GRASSY = new Set<number>([T.meadow, T.highMeadow, T.scrub, T.marsh, T.reeds]);
const PATH = C('#7d6c52');
const ICE = C('#b4ccd6');
const ICE_BAND = C('#8fadbb');
const ICE_DIRT = C('#8a877d');
const ICE_FACE = C('#6f8f9e');
const FIRN = C('#e6ecec');
/** Falling water's colour between its white streaks, and the wet rock of its ledges and banks. */
const FALL_WATER = C('#4c8890');
const FALL_ROCK = C('#3a4244');
const WET: RGB = [52, 50, 40];

function lerp(a: RGB, b: RGB, t: number): RGB {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

const isWater = (t: number) => TERRAIN[t]!.water;
/** Heath mats on scrub are scattered one to a cell this many pixels across (some cells bare). */
const HEATH_CELL = 7;

export class Ground {
  private readonly w: World;
  private readonly seed: number;
  private readonly chunks = new Map<string, HTMLCanvasElement>();
  /** Per tile: distance to land (water depth), hill shade, the large mood field, the small brightness field. */
  private readonly depth: Float32Array;
  private readonly shade: Float32Array;
  private readonly mood: Float32Array;
  private readonly bright: Float32Array;
  /** Per tile, 1 on glacier ice; and the way the ice flows (downhill), smoothed. */
  private readonly ice: Float32Array;
  private readonly flowX: Float32Array;
  private readonly flowY: Float32Array;
  /**
   * Glacier ice per tile: how many tiles in from its edge (`iceIn`, 1 at the edge, up to 8); how far up
   * its own glacier it lies (`iceUp`, 0 at the snout, 1 at the top); how steep it is there (`iceSteep`,
   * relative to that glacier's typical slope).
   */
  private readonly iceIn: Float32Array;
  private readonly iceUp: Float32Array;
  private readonly iceSteep: Float32Array;
  /** Meltwater runnels on the bare ice: per tile, the pixels (x, y within the tile) they cross. */
  private readonly runnels = new Map<number, number[]>();
  /** Game trails as lines: per tile, the smoothed segments (world pixels x0, y0, x1, y1) near it. */
  private readonly trailSegs = new Map<number, number[]>();
  /** Per tile, 1 where the worn path shows (FLAG.trail); read smoothly, it thins the line out at the ends. */
  private readonly tread: Float32Array;
  /** Per tile, 1 on gravel shallows (FLAG.ford); read smoothly, so a bar or a fan has a soft, rounded edge. */
  private readonly ford: Float32Array;
  /** The way the water runs on each tile of a waterfall. */
  private readonly fallDir: Map<number, [number, number]>;
  /** Ice caves where meltwater comes out: per ice tile, the side (0 south, 1 east, 2 west, 3 north). */
  private readonly portals = new Map<number, number>();
  /**
   * The seasons (sim/seasons.ts): per tile, how much of its band's snow lies there (`lie`: more on
   * shaded north-facing slopes and in hollows, less on sunny slopes, under conifers, and on cliffs, and a
   * drift field), and how high in its band it is (`frac`: the top takes snow before the foot); then, for
   * the season now, the snow on each tile (`snow`, about 1 a full cover).
   */
  private readonly lie: Float32Array;
  private readonly frac: Float32Array;
  private readonly snow: Float32Array;
  private season: Season = { day: 1, depth: [0, 0, 0, 0], cure: [0, 0, 0, 0], lakeIce: 0, low: 0, key: '' };
  /**
   * Per running-water tile: how much it drops in the autumn (`dryness`: a small high creek fed only by
   * melt nearly dries; a big stream low in the valley only shrinks), and how fast it runs (`fast`, from
   * the drop to the water beside it: fast water ices last).
   */
  private readonly dryness: Float32Array;
  /** Heath mats per pixel (`heathMat`) for the chunk being painted, a pixel's margin round it; null between. */
  private heathCache: { x: number; y: number; w: number; v: Float32Array } | null = null;
  /** Per cell of the chunk being painted (and two cells round it): mat centre x, y, radius, and whether it's filled in. */
  private heathCells: Float32Array | null = null;
  /** The first cell of `heathCells` (x, y) and how many cells a row holds. */
  private heathOrigin: [number, number, number] = [0, 0, 0];
  private readonly fast: Float32Array;
  /** Per rim (headwall) tile, how many tiles in from the valley it lies, up to 10: how far up the wall. */
  private readonly rimIn: Float32Array;

  constructor(world: World, seed: number) {
    this.w = world;
    this.seed = seed;
    const n = SIZE * SIZE;
    this.depth = new Float32Array(n);
    this.shade = new Float32Array(n);
    this.mood = new Float32Array(n);
    this.bright = new Float32Array(n);
    this.ice = new Float32Array(n);
    this.flowX = new Float32Array(n);
    this.flowY = new Float32Array(n);
    this.iceIn = new Float32Array(n);
    this.iceUp = new Float32Array(n);
    this.iceSteep = new Float32Array(n);
    this.fallDir = findFalls(world).dir;
    this.tread = new Float32Array(n);
    for (let i = 0; i < n; i++) this.tread[i] = world.flags[i]! & FLAG.trail ? 1 : 0;
    this.ford = new Float32Array(n);
    for (let i = 0; i < n; i++) this.ford[i] = world.flags[i]! & FLAG.ford ? 1 : 0;
    for (const line of world.trailLines ?? []) this.indexTrail(line);
    for (let i = 0; i < n; i++) {
      this.ice[i] = world.flags[i]! & FLAG.glacier ? 1 : 0;
    }
    const slope = new Float32Array(n);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        // Downhill over a few tiles, so the crevasses don't jump at each tile's edge.
        const e = (dx: number, dy: number) => world.elev[idx(Math.max(0, Math.min(SIZE - 1, x + dx)), Math.max(0, Math.min(SIZE - 1, y + dy)))]!;
        const gx = e(-3, 0) - e(3, 0) + (e(-3, -2) - e(3, -2) + e(-3, 2) - e(3, 2)) * 0.5;
        const gy = e(0, -3) - e(0, 3) + (e(-2, -3) - e(-2, 3) + e(2, -3) - e(2, 3)) * 0.5;
        const len = Math.hypot(gx, gy);
        this.flowX[idx(x, y)] = len ? gx / len : 0;
        this.flowY[idx(x, y)] = len ? gy / len : 1;
        slope[idx(x, y)] = len;
      }
    }
    this.measureIce(slope);
    // Water depth: steps from the nearest dry tile, by a breadth-first walk.
    const q: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!isWater(world.terrain[i]!)) {
        this.depth[i] = 0;
        q.push(i);
      } else this.depth[i] = 99;
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h]!;
      const x = i % SIZE;
      const y = (i - x) / SIZE;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const j = idx(nx, ny);
        if (this.depth[j]! > this.depth[i]! + 1) {
          this.depth[j] = this.depth[i]! + 1;
          q.push(j);
        }
      }
    }
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = idx(x, y);
        const d = x > 0 && y > 0 ? world.elev[i]! - world.elev[idx(x - 1, y - 1)]! : 0;
        this.shade[i] = Math.max(-0.18, Math.min(0.18, d * 0.045));
        this.mood[i] = Math.max(0, Math.min(1, 0.5 + perlin(seed + 11, x / 11, y / 11) * 0.9 + perlin(seed + 12, x / 4, y / 4) * 0.35));
        this.bright[i] = perlin(seed + 13, x / 5, y / 5) * 0.09 + perlin(seed + 14, x / 2.2, y / 2.2) * 0.03;
      }
    }
    // Where snow lies, and how high in its band each tile is.
    this.lie = new Float32Array(n);
    this.frac = new Float32Array(n);
    this.snow = new Float32Array(n);
    const lo = [255, 255, 255, 255];
    const hi = [0, 0, 0, 0];
    for (let i = 0; i < n; i++) {
      if (isWater(world.terrain[i]!)) continue;
      const b = world.band[i]!;
      lo[b] = Math.min(lo[b]!, world.elev[i]!);
      hi[b] = Math.max(hi[b]!, world.elev[i]!);
    }
    const e = (x: number, y: number) => world.elev[idx(Math.max(0, Math.min(SIZE - 1, x)), Math.max(0, Math.min(SIZE - 1, y)))]!;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = idx(x, y);
        const b = world.band[i]!;
        this.frac[i] = hi[b]! > lo[b]! ? Math.max(0, Math.min(1, (world.elev[i]! - lo[b]!) / (hi[b]! - lo[b]!))) : 0.5;
        // Facing north (higher ground to the south): in shade, it keeps its snow. Facing south, it melts.
        const north = Math.max(-1, Math.min(1, (e(x, y + 2) - e(x, y - 2)) / 10));
        let around = 0;
        let canopy = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            around += e(x + dx, y + dy);
            const f = world.feature[idx(Math.max(0, Math.min(SIZE - 1, x + dx)), Math.max(0, Math.min(SIZE - 1, y + dy)))];
            if (f === F.conifer || f === F.thicket) canopy++;
          }
        }
        const hollow = Math.max(-1, Math.min(1, (around / 9 - world.elev[i]!) / 3));
        const drift = perlin(seed + 38, x / 6, y / 6);
        const t = world.terrain[i]!;
        let lie = 1 + north * 0.4 - canopy * 0.07 + hollow * 0.25 + drift * 0.35;
        if (t === T.cliff || t === T.headwall) lie *= 0.45;
        this.lie[i] = Math.max(0.15, Math.min(1.8, lie));
      }
    }
    this.dryness = new Float32Array(n);
    this.fast = new Float32Array(n);
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const i = idx(x, y);
        if (!Ground.running(world.terrain[i]!)) continue;
        let wide = 0;
        let drop = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = Math.max(0, Math.min(SIZE - 1, x + dx));
            const ny = Math.max(0, Math.min(SIZE - 1, y + dy));
            const j = idx(nx, ny);
            if (!isWater(world.terrain[j]!)) continue;
            wide++;
            drop = Math.max(drop, Math.abs(world.elev[j]! - world.elev[i]!));
          }
        }
        const b = world.band[i]!;
        const narrow = wide <= 3;
        this.dryness[i] = (b >= BAND.subalpine ? 1 : b === BAND.montane ? 0.55 : 0.25) * (narrow ? 1 : 0.45);
        this.fast[i] = world.terrain[i] === T.waterfall ? 1 : Math.min(1, drop / 5);
      }
    }
    // How far up the rim each of its tiles is: steps in from the nearest ground that isn't wall.
    this.rimIn = new Float32Array(n);
    const rq: number[] = [];
    for (let i = 0; i < n; i++) {
      const t = world.terrain[i]!;
      if (t === T.headwall) this.rimIn[i] = 10;
      else if (t !== T.cliff) rq.push(i);
    }
    for (let h = 0; h < rq.length; h++) {
      const i = rq[h]!;
      const x = i % SIZE;
      const y = (i - x) / SIZE;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        if (x + dx < 0 || y + dy < 0 || x + dx >= SIZE || y + dy >= SIZE) continue;
        const j = idx(x + dx, y + dy);
        if (world.terrain[j] === T.headwall && this.rimIn[j]! > this.rimIn[i]! + 1) {
          this.rimIn[j] = this.rimIn[i]! + 1;
          rq.push(j);
        }
      }
    }
  }

  /** The water body at a pixel drawn as water: its tile's, or, on a land tile at a curving shore, the one beside it. */
  private bodyNear(wx: number, wy: number, tile: number): number {
    const own = this.w.water[tile]!;
    if (own) return own;
    for (const [dx, dy] of [[-8, 0], [8, 0], [0, -8], [0, 8], [-8, -8], [8, 8], [-8, 8], [8, -8]] as const) {
      const x = Math.floor((wx + dx) / TILE);
      const y = Math.floor((wy + dy) / TILE);
      if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) continue;
      const b = this.w.water[idx(x, y)]!;
      if (b) return b;
    }
    return 0;
  }

  /** Running water: a stream, gravel shallows, or falling water. */
  private static running(t: number): boolean {
    return t === T.stream || t === T.gravel || t === T.waterfall;
  }

  /** The season to draw (sim/seasons.ts): the snow on each tile, worked out again when it changes. */
  setSeason(season: Season): void {
    if (season.key === this.season.key) return;
    this.season = season;
    const d = season.depth;
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (isWater(this.w.terrain[i]!)) {
        this.snow[i] = 0;
        continue;
      }
      const b = this.w.band[i]!;
      // The top of a band gets the snow of the band above, some of it, before its foot does.
      const up = b < 3 ? Math.max(0, (this.frac[i]! - 0.55) / 0.45) : 0;
      const depth = d[b]! + (b < 3 ? Math.max(0, d[b + 1]! - d[b]!) * up * up * 0.6 : 0);
      this.snow[i] = depth * this.lie[i]!;
    }
  }

  /** How snowed over a tile is now: 0 bare, 1 buried. For the renderer's snow on things standing there. */
  coverAt(tile: number): number {
    return Math.max(0, Math.min(1, (this.snow[tile]! - 0.2) / 0.8));
  }

  /** How cured the grass is on a tile now, 0–1. */
  cureAt(tile: number): number {
    return this.season.cure[this.w.band[tile]!]!;
  }

  /** Each glacier's shape for drawing: depth in from its edge, height up it, and where it steepens. */
  private measureIce(slope: Float32Array): void {
    const n = SIZE * SIZE;
    const ice = this.ice;
    // Depth in from the edge: a breadth-first walk in from every ice tile that touches open ground.
    const q: number[] = [];
    for (let i = 0; i < n; i++) {
      if (!ice[i]) continue;
      const x = i % SIZE;
      const y = (i - x) / SIZE;
      let edge = false;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < SIZE && ny < SIZE && !ice[idx(nx, ny)]) edge = true;
      }
      this.iceIn[i] = edge ? 1 : 99;
      if (edge) q.push(i);
    }
    for (let h = 0; h < q.length; h++) {
      const i = q[h]!;
      const x = i % SIZE;
      const y = (i - x) / SIZE;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
        const j = idx(nx, ny);
        if (ice[j] && this.iceIn[j]! > this.iceIn[i]! + 1) {
          this.iceIn[j] = this.iceIn[i]! + 1;
          q.push(j);
        }
      }
    }
    for (let i = 0; i < n; i++) if (ice[i]) this.iceIn[i] = Math.min(8, this.iceIn[i]!);
    // Each glacier on its own: how far up it a tile lies, and its slope against the glacier's median.
    const seen = new Uint8Array(n);
    for (let s = 0; s < n; s++) {
      if (!ice[s] || seen[s]) continue;
      const part = [s];
      seen[s] = 1;
      for (let h = 0; h < part.length; h++) {
        const i = part[h]!;
        const x = i % SIZE;
        const y = (i - x) / SIZE;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
          const j = idx(nx, ny);
          if (ice[j] && !seen[j]) {
            seen[j] = 1;
            part.push(j);
          }
        }
      }
      let lo = Infinity;
      let hi = -Infinity;
      for (const i of part) {
        lo = Math.min(lo, this.w.elev[i]!);
        hi = Math.max(hi, this.w.elev[i]!);
      }
      const slopes = part.map((i) => slope[i]!).sort((a, b) => a - b);
      const median = Math.max(1, slopes[Math.floor(slopes.length / 2)]!);
      for (const i of part) {
        this.iceUp[i] = hi > lo ? (this.w.elev[i]! - lo) / (hi - lo) : 0.5;
        this.iceSteep[i] = slope[i]! / median;
      }
      // The way the ice flows: down the slope of the ice round about (a plane fitted to the ice within
      // five tiles), not off its sides, where the ground falls away to the rock.
      for (const i of part) {
        const x = i % SIZE;
        const y = (i - x) / SIZE;
        let gx = 0;
        let gy = 0;
        for (let dy = -5; dy <= 5; dy++) {
          for (let dx = -5; dx <= 5; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if ((!dx && !dy) || nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE || !ice[idx(nx, ny)]) continue;
            const de = this.w.elev[idx(nx, ny)]! - this.w.elev[i]!;
            gx -= de * dx;
            gy -= de * dy;
          }
        }
        const len = Math.hypot(gx, gy);
        if (len) {
          this.flowX[i] = gx / len;
          this.flowY[i] = gy / len;
        }
      }
    }
    this.traceRunnels();
    // A stream's head beside the ice (no stream above it) comes out of the ice in a cave: in the
    // highest ice tile beside it.
    const SIDES = [[0, 1], [1, 0], [-1, 0], [0, -1]] as const;
    const stream = (t: number) => t === T.stream || t === T.gravel;
    for (let i = 0; i < n; i++) {
      if (!stream(this.w.terrain[i]!)) continue;
      const x = i % SIZE;
      const y = (i - x) / SIZE;
      let head = true;
      let best = -1;
      let side = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) continue;
          const j = idx(nx, ny);
          if (stream(this.w.terrain[j]!) && this.w.elev[j]! > this.w.elev[i]!) head = false;
        }
      }
      if (!head) continue;
      SIDES.forEach(([dx, dy], k) => {
        const nx = x - dx;
        const ny = y - dy;
        if (nx < 0 || ny < 0 || nx >= SIZE || ny >= SIZE) return;
        const j = idx(nx, ny);
        if (ice[j] && (best < 0 || this.w.elev[j]! > this.w.elev[best]!)) [best, side] = [j, k];
      });
      if (best >= 0) this.portals.set(best, side);
    }
  }

  /**
   * Meltwater runnels: from scattered heads on the bare ice, each runs downhill (the smoothed flow),
   * meandering a little, until it reaches the ice's dirty edge or joins another.
   */
  private traceRunnels(): void {
    const taken = new Set<number>();
    for (let i = 0; i < SIZE * SIZE; i++) {
      if (!this.ice[i] || this.iceIn[i]! < 3) continue;
      const tx = i % SIZE;
      const ty = (i - tx) / SIZE;
      if (rh(tx, ty, 140) > 0.022 || this.firn(tx * TILE + 8, ty * TILE + 8) > 0.2) continue;
      let x = tx * TILE + 2 + rh(tx, ty, 141) * 12;
      let y = ty * TILE + 2 + rh(tx, ty, 142) * 12;
      let last = -1;
      for (let step = 0; step < 220; step++) {
        const fx = this.field(this.flowX, x, y);
        const fy = this.field(this.flowY, x, y);
        const turn = perlin(this.seed + 143, x / 11, y / 11) * 1.1;
        const ct = Math.cos(turn);
        const st = Math.sin(turn);
        const len = Math.hypot(fx, fy) || 1;
        x += (fx * ct - fy * st) / len;
        y += (fx * st + fy * ct) / len;
        if (this.field(this.ice, x, y) < 0.92 || this.field(this.iceIn, x, y) < 1.5) break;
        const px = Math.floor(x);
        const py = Math.floor(y);
        const key = py * SIZE * TILE + px;
        if (key === last) continue;
        if (taken.has(key) && step > 3) break;
        taken.add(key);
        last = key;
        const tile = idx(Math.floor(px / TILE), Math.floor(py / TILE));
        let list = this.runnels.get(tile);
        if (!list) this.runnels.set(tile, (list = []));
        list.push(px % TILE, py % TILE);
      }
    }
  }

  /**
   * A trail's line: its bend points' tile centres, the corners rounded (twice cut, never by more than a
   * tile and a bit, so the line stays on the tiles the trail was laid on), each segment listed on every
   * tile within a tile of it.
   */
  private indexTrail(bends: number[]): void {
    let pts = bends.map((i) => [(i % SIZE) * TILE + 8, Math.floor(i / SIZE) * TILE + 8] as [number, number]);
    for (let pass = 0; pass < 2 && pts.length > 2; pass++) {
      const next: [number, number][] = [pts[0]!];
      for (let k = 0; k + 1 < pts.length; k++) {
        const [ax, ay] = pts[k]!;
        const [bx, by] = pts[k + 1]!;
        const len = Math.hypot(bx - ax, by - ay) || 1;
        const c = Math.min(0.25, 20 / len);
        if (k > 0) next.push([ax + (bx - ax) * c, ay + (by - ay) * c]);
        if (k + 2 < pts.length) next.push([ax + (bx - ax) * (1 - c), ay + (by - ay) * (1 - c)]);
      }
      next.push(pts[pts.length - 1]!);
      pts = next;
    }
    for (let k = 0; k + 1 < pts.length; k++) {
      const [ax, ay] = pts[k]!;
      const [bx, by] = pts[k + 1]!;
      const tx0 = Math.max(0, Math.floor((Math.min(ax, bx) - TILE) / TILE));
      const ty0 = Math.max(0, Math.floor((Math.min(ay, by) - TILE) / TILE));
      const tx1 = Math.min(SIZE - 1, Math.floor((Math.max(ax, bx) + TILE) / TILE));
      const ty1 = Math.min(SIZE - 1, Math.floor((Math.max(ay, by) + TILE) / TILE));
      for (let ty = ty0; ty <= ty1; ty++) {
        for (let tx = tx0; tx <= tx1; tx++) {
          if (segDist(tx * TILE + 8, ty * TILE + 8, ax, ay, bx, by) > TILE * 1.25) continue;
          const t = idx(tx, ty);
          let list = this.trailSegs.get(t);
          if (!list) this.trailSegs.set(t, (list = []));
          list.push(ax, ay, bx, by);
        }
      }
    }
  }

  /** Draw the ground under a view whose top-left is (camX, camY) in world pixels. */
  draw(g: CanvasRenderingContext2D, camX: number, camY: number, width: number, height: number): void {
    const cx0 = Math.floor(camX / CPX);
    const cy0 = Math.floor(camY / CPX);
    const cx1 = Math.floor((camX + width - 1) / CPX);
    const cy1 = Math.floor((camY + height - 1) / CPX);
    for (let cy = cy0; cy <= cy1; cy++) {
      for (let cx = cx0; cx <= cx1; cx++) {
        const c = this.chunk(cx, cy);
        g.drawImage(c, cx * CPX - camX, cy * CPX - camY);
      }
    }
  }

  /**
   * The tips of the meadows' grass clumps, drawn each frame over the ground (2026-11-28, the user: "grass
   * should slightly move in heavier wind"). Still in a breeze; from a fresh wind on they bend downwind (the
   * valley's westerly, to the east) a pixel, two at a gale's height, in gusts that roll across the meadow.
   * `phase` is the renderer's sway (the trees' clock).
   */
  tips(g: CanvasRenderingContext2D, camX: number, camY: number, width: number, height: number, phase: number, wind: number): void {
    const tx0 = Math.max(0, Math.floor(camX / TILE));
    const ty0 = Math.max(0, Math.floor(camY / TILE));
    const tx1 = Math.min(SIZE - 1, Math.floor((camX + width) / TILE));
    const ty1 = Math.min(SIZE - 1, Math.floor((camY + height) / TILE));
    const strong = Math.max(0, Math.min(1.3, (wind - 0.35) / 0.65));
    const rects = new Map<string, number[]>();
    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const tile = idx(tx, ty);
        const t = this.w.terrain[tile];
        if ((t !== T.meadow && t !== T.highMeadow) || this.coverAt(tile) > 0.55) continue;
        let shift = 0;
        if (strong > 0) {
          const gust = Math.sin(phase * 1.6 - tx * 0.55 - ty * 0.2 + perlin(this.seed + 91, tx / 7, ty / 7) * 2.5);
          shift = Math.round(strong * (0.25 + 0.95 * (0.5 + 0.5 * gust)));
        }
        for (const b of grassBlades(tx, ty, this.mood[tile]!, this.cureAt(tile))) {
          let list = rects.get(b.col);
          if (!list) rects.set(b.col, (list = []));
          list.push(tx * TILE - camX + b.x + Math.min(2, b.lean + shift), ty * TILE - camY + b.y - b.h);
        }
      }
    }
    for (const [col, list] of rects) {
      g.fillStyle = col;
      g.beginPath();
      for (let k = 0; k < list.length; k += 2) g.rect(list[k]!, list[k + 1]!, 1, 1);
      g.fill();
    }
  }

  /** Build the chunks around a point ahead of time (a spare moment), so walking never waits on one. */
  warm(camX: number, camY: number, width: number, height: number): void {
    const cx = Math.floor((camX + width / 2) / CPX);
    const cy = Math.floor((camY + height / 2) / CPX);
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]] as const) {
      const key = `${cx + dx},${cy + dy},${this.season.key}`;
      if (!this.chunks.has(key) && cx + dx >= 0 && cy + dy >= 0 && cx + dx < SIZE / CHUNK && cy + dy < SIZE / CHUNK) {
        this.chunk(cx + dx, cy + dy);
        return;
      }
    }
  }

  private chunk(cx: number, cy: number): HTMLCanvasElement {
    const key = `${cx},${cy},${this.season.key}`;
    let c = this.chunks.get(key);
    if (c) {
      this.chunks.delete(key);
      this.chunks.set(key, c);
      return c;
    }
    c = document.createElement('canvas');
    c.width = CPX;
    c.height = CPX;
    const g = c.getContext('2d')!;
    this.paint(g, cx * CHUNK, cy * CHUNK);
    this.chunks.set(key, c);
    if (this.chunks.size > MAX_CHUNKS) this.chunks.delete(this.chunks.keys().next().value!);
    return c;
  }

  private terrainAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return T.headwall;
    return this.w.terrain[idx(x, y)]!;
  }

  /**
   * Which ground owns world pixel (wx, wy). The four tiles whose centres surround the pixel each vote
   * for their ground with its bilinear weight; votes for the same ground add up, each ground's total is
   * stirred by its own noise, and the most wins. So outlines run in smooth, wandering curves through
   * the tiles, never along the grid: a staircase of tiles reads as a slope, a lone tile as a rounded
   * patch. Water is stirred less, so a stream a tile wide stays whole. The overhang's floor (`HARD`)
   * keeps its own tiles exactly and never reaches into others.
   */
  private owner(wx: number, wy: number): number {
    const own = this.terrainAt(Math.floor(wx / TILE), Math.floor(wy / TILE));
    if (HARD.has(own)) return own;
    const fx = wx / TILE - 0.5;
    const fy = wy / TILE - 0.5;
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const u = fx - x0;
    const v = fy - y0;
    const ts = [this.terrainAt(x0, y0), this.terrainAt(x0 + 1, y0), this.terrainAt(x0, y0 + 1), this.terrainAt(x0 + 1, y0 + 1)];
    const ws = [(1 - u) * (1 - v), u * (1 - v), (1 - u) * v, u * v];
    for (let k = 0; k < 4; k++) if (HARD.has(ts[k]!)) ts[k] = own;
    if (ts[0] === ts[1] && ts[1] === ts[2] && ts[2] === ts[3]) return ts[0]!;
    let best = own;
    let top = -Infinity;
    for (let k = 0; k < 4; k++) {
      const t = ts[k]!;
      if (ts.indexOf(t) !== k) continue;
      let share = 0;
      for (let j = 0; j < 4; j++) if (ts[j] === t) share += ws[j]!;
      const stir = perlin(this.seed + 300 + t * 5, wx / 7, wy / 7) * 0.3 + perlin(this.seed + 301 + t * 5, wx / 2.5, wy / 2.5) * 0.1;
      const score = share + stir * (isWater(t) ? 0.35 : 1);
      if (score > top) [top, best] = [score, t];
    }
    return best;
  }

  /** A per-tile field read smoothly at a pixel (bilinear between tile centres). */
  private field(f: Float32Array, wx: number, wy: number): number {
    const fx = wx / TILE - 0.5;
    const fy = wy / TILE - 0.5;
    const x0 = Math.max(0, Math.min(SIZE - 1, Math.floor(fx)));
    const y0 = Math.max(0, Math.min(SIZE - 1, Math.floor(fy)));
    const x1 = Math.min(SIZE - 1, x0 + 1);
    const y1 = Math.min(SIZE - 1, y0 + 1);
    const u = Math.max(0, Math.min(1, fx - x0));
    const v = Math.max(0, Math.min(1, fy - y0));
    const a = f[idx(x0, y0)]! + (f[idx(x1, y0)]! - f[idx(x0, y0)]!) * u;
    const b = f[idx(x0, y1)]! + (f[idx(x1, y1)]! - f[idx(x0, y1)]!) * u;
    return a + (b - a) * v;
  }

  private paint(g: CanvasRenderingContext2D, tx0: number, ty0: number): void {
    {
      const g0x = Math.floor((tx0 * TILE - 1) / HEATH_CELL) - 1;
      const g0y = Math.floor((ty0 * TILE - 1) / HEATH_CELL) - 1;
      const across = Math.floor((tx0 * TILE + CPX) / HEATH_CELL) + 1 - g0x + 1;
      this.heathOrigin = [g0x, g0y, across];
      this.heathCells = new Float32Array(across * across * 4);
    }
    this.heathCache = { x: tx0 * TILE - 1, y: ty0 * TILE - 1, w: CPX + 2, v: new Float32Array((CPX + 2) * (CPX + 2)).fill(Number.NaN) };
    // Who owns each pixel, with a margin so the shore (2 px) and a river's banks (10 px) can be seen
    // across a chunk's edge.
    const M = 10;
    const W = CPX + 2 * M;
    const own = new Uint8Array(W * W);
    const px0 = tx0 * TILE - M;
    const py0 = ty0 * TILE - M;
    for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) own[y * W + x] = this.owner(px0 + x, py0 + y);
    const img = g.createImageData(CPX, CPX);
    const d = img.data;
    const seed = this.seed;
    for (let y = 0; y < CPX; y++) {
      for (let x = 0; x < CPX; x++) {
        const wx = tx0 * TILE + x;
        const wy = ty0 * TILE + y;
        const k = (y + M) * W + (x + M);
        const t = own[k]!;
        const tile = idx(Math.floor(wx / TILE), Math.floor(wy / TILE));
        const water = isWater(t);
        // How close the nearest pixel of the other kind (water or land) is, up to 2.
        let near = 99;
        for (let r = 1; r <= 2 && near === 99; r++) {
          if (isWater(own[k - r]!) !== water || isWater(own[k + r]!) !== water || isWater(own[k - r * W]!) !== water || isWater(own[k + r * W]!) !== water) near = r;
        }
        let c = this.colour(t, wx, wy, tile, seed);
        const season = this.season;
        // Autumn: the grass cures, from the top of the valley down.
        if (GRASSY.has(t)) {
          const cure = season.cure[this.w.band[tile]!]!;
          if (cure > 0) c = lerp(c, t === T.reeds || t === T.marsh ? CURED_REEDS : CURED, cure * (0.45 + this.mood[tile]! * 0.2));
        }
        // Running water through the autumn: the river drops as the melt stops, its bed showing at the
        // edges (a small high creek nearly dry), then ice grows in from the banks, fast water last; a
        // small creek high up freezes over.
        let dryBed = false;
        let riverIce = false;
        if (Ground.running(t) && (season.low > 0 || season.depth[this.w.band[tile]!]! > 1)) {
          let bank = 10;
          for (let r = 1; r <= 10 && bank === 10; r++) {
            if (!isWater(own[k - r]!) || !isWater(own[k + r]!) || !isWater(own[k - r * W]!) || !isWater(own[k + r * W]!)) bank = r;
          }
          const dry = this.field(this.dryness, wx, wy);
          const wob = perlin(seed + 73, wx / 4, wy / 4) * 1.5;
          const expose = season.low * ((t === T.waterfall ? 4 : 3) + 6 * dry);
          const snowed = season.depth[this.w.band[tile]!]!;
          const iceW = snowed > 1 ? Math.min(12, (snowed - 1) * 3) * (1 - this.field(this.fast, wx, wy) * 0.85) + (dry > 0.7 && snowed > 2 ? 12 : 0) : 0;
          if (bank + wob <= expose) {
            dryBed = true;
            // The bed showing: stones, wet and dark next to the water, paler and drier further back.
            const stone = rh(wx >> 1, wy >> 1, 74);
            const wet = bank + wob > expose - 1.5;
            c = C(stone < 0.3 ? '#8f897a' : stone < 0.6 ? '#a69e88' : stone < 0.85 ? '#7a776d' : '#c2b998');
            if (wet) c = lerp(c, C('#4a4f4c'), 0.5);
          } else if (bank + wob <= Math.max(expose, 0) + iceW) {
            riverIce = true;
            c = lerp(LAKE_ICE, SNOW, Math.min(0.8, Math.max(0, snowed - 1.5) * 0.3) + perlin(seed + 75, wx / 6, wy / 6) * 0.1);
            if (bank + wob > Math.max(expose, 0) + iceW - 1) c = lerp(c, SNOW, 0.5);
          } else if (t !== T.waterfall) {
            // Lower and clearer: the glacial milk gone, the colour of the stones showing through.
            c = lerp(c, C('#3f7d79'), season.low * 0.35);
            if (bank + wob <= expose + iceW + 1.2) c = lerp(c, FOAM, 0.35);
          }
        }
        // Ice on still water: a tarn once its band is snowed in, the lake in from its shores late on.
        // (A pixel of water on a land tile, where a shore curves through it, takes the water beside it.)
        const body = water ? this.bodyNear(wx, wy, tile) : 0;
        const frozen =
          (t === T.shallows || t === T.deep) &&
          ((body === WATER.tarn && season.depth[this.w.band[tile]!]! > 1.2) ||
            // The lake from its shores; a stream's slow, wide water (its mouth, its pools) like the lake's edge, or once its band is snowed in.
            ((body === WATER.lake || body === WATER.streamA || body === WATER.streamB) && this.field(this.depth, wx, wy) + perlin(seed + 66, wx / 14, wy / 14) * 0.9 < season.lakeIce + (body !== WATER.lake && season.depth[this.w.band[tile]!]! > 1.5 ? 3 : 0)));
        if (dryBed || riverIce) {
          // Drawn above.
        } else if (frozen) {
          // Smooth grey-blue ice with a sheen across it and a few long thin cracks.
          c = lerp(LAKE_ICE, SNOW, 0.12 + perlin(seed + 69, wx / 20, wy / 9) * 0.12);
          if (Math.abs(perlin(seed + 67, wx / 11, wy / 11)) < 0.012) c = lerp(c, ICE_CRACK, 0.7);
          const dust = season.depth[this.w.band[tile]!]!;
          if (dust > 0.5) c = lerp(c, SNOW, Math.min(0.85, (dust - 0.5) * 0.4 + perlin(seed + 68, wx / 4, wy / 4) * 0.2));
        } else if (water && near === 1) c = lerp(c, FOAM, 0.75);
        else if (water && near === 2) c = lerp(c, FOAM, 0.25);
        else if (!water && near <= 2 && t !== T.cliff && t !== T.headwall) c = lerp(c, WET, near === 1 ? 0.28 : 0.14);
        // Beside falling water the banks are wet dark rock: a little gorge.
        if (!water) {
          for (let r = 1; r <= 2; r++) {
            if (own[k - r] === T.waterfall || own[k + r] === T.waterfall || own[k - r * W] === T.waterfall || own[k + r * W] === T.waterfall) {
              c = lerp(c, FALL_ROCK, r === 1 ? 0.85 : 0.55);
              break;
            }
          }
        }
        // A glacier stands up off the ground: its snout and sides facing the viewer are a low wall of ice
        // in shade, and its far edge catches the light.
        if (t === T.snow && this.field(this.ice, wx, wy) > 0.5) {
          if (own[k + W] !== T.snow || own[k + 2 * W] !== T.snow) c = lerp(c, ICE_FACE, own[k + W] !== T.snow ? 0.8 : 0.55);
          else if (own[k - W] !== T.snow) c = lerp(c, SNOW, 0.6);
        }
        // Trails: each one a worn line along its route, wherever the ground holds a tread, thinning out
        // where it doesn't. Two trails side by side are two paths, braided, never joined by rungs.
        const segs = water ? undefined : this.trailSegs.get(tile);
        if (segs) {
          const tread = this.field(this.tread, wx, wy);
          if (tread > 0.3) {
            let dist = Infinity;
            for (let q = 0; q < segs.length; q += 4) dist = Math.min(dist, segDist(wx + 0.5, wy + 0.5, segs[q]!, segs[q + 1]!, segs[q + 2]!, segs[q + 3]!));
            const width = 1.1 + Math.min(1, (tread - 0.3) / 0.4) * 1.1;
            const wob = perlin(seed + 31, wx / 3, wy / 3) * 1.2;
            if (dist + wob < width) c = lerp(c, PATH, 0.45 + rh(wx, wy, 33) * 0.15);
          }
        }
        // Snow: a dusting of specks at first, then patches, then a full cover, with soft, wandering edges.
        if (!water || dryBed) {
          const v = this.field(this.snow, wx, wy) + perlin(seed + 36, wx / 5, wy / 5) * 0.3 + perlin(seed + 37, wx / 1.7, wy / 1.7) * 0.1;
          const cover = Math.max(0, Math.min(1, (v - 0.2) / 0.8));
          if (cover > 0) {
            // Blue in the shade of a slope, blending smoothly; a soft texture of drifts and wind-scoured
            // patches; never quite flat white.
            const shadeAmt = Math.max(0, Math.min(1, -this.field(this.shade, wx, wy) / 0.12));
            const tex = perlin(seed + 70, wx / 9, wy / 5) * 0.05 + perlin(seed + 71, wx / 3, wy / 3) * 0.025;
            let snowCol = lerp(SNOW, SNOW_SHADE, 0.15 + shadeAmt * 0.55 - tex * 3);
            snowCol = [snowCol[0] * (1 + tex), snowCol[1] * (1 + tex), snowCol[2] * (1 + tex)];
            // The first dusting gathers in little clumps (in the grass, behind stones), not as single specks.
            if (cover < 0.6 && perlin(seed + 40, wx / 3.2, wy / 3.2) * 0.9 + perlin(seed + 41, wx / 1.4, wy / 1.4) * 0.25 + rh(wx, wy, 39) * 0.08 > 0.5 - cover * 1.2) c = lerp(c, snowCol, 0.85);
            const full = Math.max(0, Math.min(1, (cover - 0.35) / 0.5));
            if (full > 0) {
              // Where it's thin, the tops of the grass and the dark of the ground show through here and there.
              const through = (1 - cover) * 0.9 * (perlin(seed + 72, wx / 2.2, wy / 2.2) > 0.15 ? 1 : 0);
              c = lerp(c, snowCol, full * full * (3 - 2 * full) * (t === T.cliff || t === T.headwall ? 0.7 : 0.97) * (1 - through));
            }
          }
        }
        const s = 1 + this.field(this.shade, wx, wy);
        const o = (y * CPX + x) * 4;
        d[o] = Math.max(0, Math.min(255, c[0] * s));
        d[o + 1] = Math.max(0, Math.min(255, c[1] * s));
        d[o + 2] = Math.max(0, Math.min(255, c[2] * s));
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    this.heathCache = null;
    this.heathCells = null;
    for (let ty = ty0; ty < ty0 + CHUNK; ty++) {
      for (let tx = tx0; tx < tx0 + CHUNK; tx++) {
        const tile = idx(tx, ty);
        // Under the snow, the grass and flowers and stones are gone; in the autumn, the flowers are over.
        if (this.coverAt(tile) > 0.55) continue;
        decorate(g, this.w, tx, ty, (tx - tx0) * TILE, (ty - ty0) * TILE, this.mood[tile]!, seed, this.cureAt(tile));
      }
    }
    // Broken rock spills over its tile's edges, so it's laid in its own pass with a tile's margin round
    // the chunk, always in the same order: a block across a chunk's edge is drawn the same on both sides.
    for (let ty = Math.max(0, ty0 - 1); ty <= Math.min(this.w.size - 1, ty0 + CHUNK); ty++) {
      for (let tx = Math.max(0, tx0 - 1); tx <= Math.min(this.w.size - 1, tx0 + CHUNK); tx++) {
        const tile = idx(tx, ty);
        if (this.coverAt(tile) > 0.75) continue;
        rubble(g, this.w, tx, ty, (tx - tx0) * TILE, (ty - ty0) * TILE, seed);
        this.crevasses(g, tx, ty, (tx - tx0) * TILE, (ty - ty0) * TILE);
      }
    }
  }

  /** How snowed-over glacier ice is at a pixel: 0 bare ice (low on the glacier), 1 firn (high up), with a ragged line between. */
  private firn(wx: number, wy: number): number {
    const up = this.field(this.iceUp, wx, wy) + perlin(this.seed + 75, wx / 30, wy / 30) * 0.3 + perlin(this.seed + 78, wx / 7, wy / 7) * 0.035;
    return Math.max(0, Math.min(1, (up - 0.55) * 6));
  }

  /**
   * Glacier ice at a world pixel. Low on the glacier it's bare: blue-grey, crossed by faint bands where
   * each year's ice comes down (along the contours, so they bow downstream), with a sparkle here and
   * there. High up it's under old snow (`firn`). Toward its edges it's dirty with the rock it carries, in
   * blotches with stones in them. Crevasses and the raised edge are drawn over it (`crevasses`, `paint`).
   */
  private glacier(wx: number, wy: number, seed: number): RGB {
    // Bare ice: blue-grey, a little bluer here and there, with a sparkle now and then.
    let c = lerp(ICE, ICE_BAND, Math.max(0, perlin(seed + 76, wx / 24, wy / 24)) * 0.5);
    if (rh(wx, wy, 20) < 0.005) c = SNOW;
    // Old snow high up, its lower edge ragged and crisp, with wind ripples.
    const firn = this.firn(wx, wy);
    if (firn > 0.5) {
      c = firn < 0.6 ? lerp(FIRN, ICE, 0.35) : FIRN;
      if (rh(Math.floor(wx / 4), wy, 21) < 0.06) c = lerp(c, C('#c9d6dc'), 0.7);
    }
    // Rock carried along the sides: dirty ice in blotches, stones lying in it.
    const inside = this.field(this.iceIn, wx, wy);
    const dirt = 1.2 - inside / 1.4 + perlin(seed + 77, wx / 5, wy / 5) * 0.7;
    if (dirt > 0.45) {
      c = lerp(c, ICE_DIRT, firn > 0.5 ? 0.3 : 0.5);
      const st = rh(Math.floor(wx / 2), Math.floor(wy / 2), 19);
      if (st < (dirt - 0.45) * 0.12) c = C(st < 0.02 ? '#4e4b44' : '#77746b');
    }
    return c;
  }

  /**
   * A glacier tile's crevasses: where the ice steepens and near its sides (where it drags past the rock),
   * low on the glacier where it's bare, sets of long cracks across the way the ice flows, bowed down it;
   * each a dark blue slot with its far wall lit. Where meltwater leaves the ice, a dark cave mouth.
   */
  private crevasses(g: CanvasRenderingContext2D, tx: number, ty: number, ox: number, oy: number): void {
    const i = idx(tx, ty);
    if (!this.ice[i]) return;
    const ww = tx * TILE - ox;
    const wh = ty * TILE - oy;
    const run = this.runnels.get(i);
    if (run) {
      for (let k = 0; k < run.length; k += 2) dot(g, ox + run[k]!, oy + run[k + 1]!, '#7fa8bb');
    }
    // The meltwater's cave, where a stream comes out from under the ice.
    const side = this.portals.get(i);
    if (side !== undefined) {
      const [dx, dy] = ([[0, 1], [1, 0], [-1, 0], [0, -1]] as const)[side]!;
      const cx = ox + 8 + dx * 5;
      const cy = oy + 8 + dy * 5;
      for (let a = -3; a <= 3; a++) {
        const r = 3.5 - (a * a) / 5;
        for (let b = 0; b < r; b++) {
          const x = Math.round(cx + (dy ? a : -dx * b));
          const y = Math.round(cy + (dy ? -dy * b : a));
          dot(g, x, y, b > r - 1.2 ? '#6d93a6' : '#24394a');
        }
      }
      return;
    }
    const steep = this.iceSteep[i]!;
    const inside = this.iceIn[i]!;
    const chance = (steep - 1.15) * 1.6 + (inside === 2 || inside === 3 ? 0.4 : 0) + perlin(this.seed + 72, tx / 5, ty / 5) * 0.6;
    if (inside < 2 || this.firn(ww + 8, wh + 8) > 0.6 || rh(tx, ty, 70) > chance) return;
    const fx = this.flowX[i]!;
    const fy = this.flowY[i]!;
    // Near the sides the cracks lean up-glacier toward the middle; elsewhere they run straight across.
    const lean = inside <= 3 ? (rh(tx, ty, 74) - 0.5) * 1.2 : (rh(tx, ty, 74) - 0.5) * 0.35;
    const ax = -fy + fx * lean;
    const ay = fx + fy * lean;
    const al = Math.hypot(ax, ay) || 1;
    const sets = rh(tx, ty, 76) < 0.55 ? 2 : 1;
    for (let k = 0; k < sets; k++) {
      const cx = ox + 8 + (rh(tx, ty, 71 + k) - 0.5) * 5 + fx * (k ? 5 : -1);
      const cy = oy + 8 + (rh(tx, ty, 73 + k) - 0.5) * 5 + fy * (k ? 5 : -1);
      const half = 4 + rh(tx, ty, 75 + k) * 4;
      for (let s = -half; s <= half; s += 0.5) {
        const bow = (1 - (s * s) / (half * half)) * 0.9;
        const x = Math.round(cx + (ax / al) * s + fx * bow);
        const y = Math.round(cy + (ay / al) * s + fy * bow);
        if (this.field(this.ice, x + ww, y + wh) < 0.9 || this.field(this.iceIn, x + ww, y + wh) < 1.6) continue;
        const end = Math.abs(s) > half - 1.5;
        dot(g, x, y, end ? '#7ea3b5' : '#2e5770');
        // The far wall, lit: one pixel down the flow from the slot.
        if (!end) dot(g, Math.round(x + fx), Math.round(y + fy), '#a9c8d4');
      }
    }
  }

  /** Gravel shallows (FLAG.ford): the bed showing through, pale and stony, with riffles where the water runs thin. */
  private gravelBar(c: RGB, wx: number, wy: number, seed: number): RGB {
    // Read smoothly across the neighbouring water too, with a ragged edge, so a bar has no tile corners.
    const near = this.field(this.ford, wx, wy);
    if (near <= 0) return c;
    const bar = Math.min(1, Math.max(0, (near + perlin(seed + 88, wx / 5, wy / 5) * 0.3 - 0.3) * 3));
    if (bar <= 0) return c;
    c = lerp(c, GRAVEL_WATER, 0.8 * bar);
    // Pebbles in clumps (a coarse hash, so they're stones, not noise), and thin riffles of white.
    const stone = rh(wx >> 1, wy >> 1, 7);
    if (stone < 0.42 * bar) return lerp(c, C(stone < 0.12 ? '#b3a57e' : stone < 0.26 ? '#8a8b82' : '#cfc4a0'), 0.7);
    if (rh(wx, Math.floor(wy / 2), 6) < 0.1 * bar) return lerp(c, FOAM, 0.6);
    return c;
  }

  /**
   * Heath mats on scrub: clumps scattered one to a 7-pixel cell (some cells bare), each an ellipse a little
   * wider than tall, more of them where the large field says (and where the mood is lush). Returns the
   * nearest clump's distance over its radius: under 1 is inside a mat.
   */
  private heathMat(wx: number, wy: number): number {
    // Each pixel is asked for itself and for the pixels beside it: worked out once while a chunk is painted.
    const hc = this.heathCache;
    const k = hc ? (wy - hc.y) * hc.w + (wx - hc.x) : -1;
    const inCache = hc !== null && wx >= hc.x && wy >= hc.y && wx < hc.x + hc.w && wy < hc.y + hc.w;
    if (inCache && !Number.isNaN(hc.v[k]!)) return hc.v[k]!;
    const cx = Math.floor(wx / HEATH_CELL);
    const cy = Math.floor(wy / HEATH_CELL);
    // The nearest mat by (distance / radius) squared; the root is taken once, at the end.
    let best2 = 81;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const o = this.heathCell(cx + dx, cy + dy);
        const t = this.heathCells!;
        const r = t[o + 2]!;
        if (!r) continue;
        const ex = (wx - t[o]!) * 0.8;
        const ey = wy - t[o + 1]!;
        const d2 = (ex * ex + ey * ey) / (r * r);
        if (d2 < best2) best2 = d2;
      }
    }
    const best = Math.sqrt(best2);
    if (inCache) hc.v[k] = best;
    return best;
  }

  /**
   * One cell's heath mat, as an offset into `heathCells` (centre x, centre y, radius; a radius of 0 where
   * the cell is bare). The table covers the chunk being painted and is filled as cells are first asked for.
   */
  private heathCell(gx: number, gy: number): number {
    const o = ((gy - this.heathOrigin[1]) * this.heathOrigin[2] + (gx - this.heathOrigin[0])) * 4;
    const t = this.heathCells!;
    if (t[o + 3]) return o;
    const mx = (gx + rh(gx, gy, 142)) * HEATH_CELL;
    const my = (gy + rh(gx, gy, 143)) * HEATH_CELL;
    // Thicker where the large field says, and where the ground under the mat's centre is lush.
    const under = idx(Math.max(0, Math.min(SIZE - 1, Math.floor(mx / TILE))), Math.max(0, Math.min(SIZE - 1, Math.floor(my / TILE))));
    const dense = 0.07 + perlin(this.seed + 135, mx / 40, my / 40) * 0.3 + (0.5 - this.mood[under]!) * 0.15;
    t[o] = mx;
    t[o + 1] = my;
    t[o + 2] = rh(gx, gy, 141) > dense ? 0 : 2 + rh(gx, gy, 144) * 3.5;
    t[o + 3] = 1;
    return o;
  }

  /**
   * The rim seen from below (2026-11-28, the user: the map's edge wasn't clear): a wall going up, not more
   * rocky ground. A dark seam where it meets the valley; gullies running straight down its face, the way
   * the ground falls; ledges catching old snow higher up; and the top paling into the haze, far above.
   */
  private rimFace(c: RGB, wx: number, wy: number, seed: number): RGB {
    // Past the map's edge the wall goes on up.
    const out = Math.max(0, -wx / TILE, wx / TILE - SIZE, -wy / TILE, wy / TILE - SIZE);
    const up = this.field(this.rimIn, wx, wy) + out;
    // Gullies run down the slope: streaks long along the fall line, narrow across it.
    const fx = this.field(this.flowX, wx, wy);
    const fy = this.field(this.flowY, wx, wy);
    const along = wx * fx + wy * fy;
    const across = wx * fy - wy * fx;
    const gully = perlin(seed + 86, across / 10, along / 70) + perlin(seed + 87, across / 4, along / 22) * 0.35;
    const rise = Math.min(1, up / 5);
    // The face is darker, bluer rock than the valley's: shadowed, and wet with seepage.
    c = lerp(c, C('#454a50'), 0.35 + 0.15 * rise);
    if (gully > 0.12) c = lerp(c, C('#24272a'), Math.min(0.8, (gully - 0.12) * 2.5) * (0.5 + 0.5 * rise));
    else if (gully < -0.2) c = lerp(c, C('#a9aba5'), Math.min(0.5, (-0.2 - gully) * 1.8) * (0.4 + 0.6 * rise));
    // Old snow lodged down the gullies and on ledges, more the higher it is.
    if (up > 1.5 && gully > 0.38 - rise * 0.15 && perlin(seed + 88, wx / 7, wy / 7) > -0.15) c = lerp(c, C('#dde3e6'), 0.8);
    // Ledges: light lines across the face, broken.
    const ledge = Math.abs(perlin(seed + 89, across / 40, along / 11));
    if (up > 1.2 && ledge < 0.035 && perlin(seed + 90, across / 14, along / 14) > 0) c = lerp(c, C('#bfc2bc'), 0.6);
    else if (up > 1.2 && Math.abs(perlin(seed + 89, across / 40, (along - 2) / 11)) < 0.035 && perlin(seed + 90, across / 14, along / 14) > 0) c = lerp(c, C('#1f2124'), 0.5);
    // The foot of the wall in its own shadow: a dark seam all along the valley's edge.
    if (up < 1.6) c = lerp(c, C('#1e2022'), ((1.6 - up) / 1.6) * 0.7);
    // High up it pales into the haze.
    if (up > 3.5) c = lerp(c, C('#a3adb5'), Math.min(0.55, (up - 3.5) * 0.12));
    return c;
  }

  /** The colour of ground `t` at a world pixel, before shore, trail, snow, and shade. */
  private colour(t: number, wx: number, wy: number, tile: number, seed: number): RGB {
    const h = rh(wx, wy, 3);
    const mottle = perlin(seed + 41, wx / 6, wy / 6) * 0.07;
    const bright = 1 + this.field(this.bright, wx, wy) + mottle;
    let c: RGB;
    if (t === T.shallows || t === T.deep) {
      const dep = Math.min(1, Math.max(0, (this.field(this.depth, wx, wy) - 0.6) / 5));
      c = lerp(SHALLOW, DEEP, dep * dep * (3 - 2 * dep));
      // Wind lines on open water: short pale dashes, and slow swells of darker and lighter.
      const swell = perlin(seed + 47, wx / 14, wy / 7) * 0.08;
      c = [c[0] * (1 + swell), c[1] * (1 + swell), c[2] * (1 + swell)];
      if (rh(Math.floor(wx / 4), wy, 49) < 0.012) c = lerp(c, SHALLOW, 0.6);
      if (t === T.shallows) c = this.gravelBar(c, wx, wy, seed);
    } else if (t === T.stream || t === T.gravel) {
      c = STREAM;
      // Ripples across the current, and stones showing through on the gravel.
      if (rh(wx, Math.floor(wy / 2), 5) < 0.04) c = lerp(c, FOAM, 0.45);
      if (t === T.gravel && h < 0.22) c = lerp(c, C(h < 0.1 ? '#9c8c62' : '#6f706a'), 0.55);
      c = this.gravelBar(c, wx, wy, seed);
    } else if (t === T.waterfall) {
      // A cascade down the river's own bed: ledges of wet dark rock across the flow every few pixels, the
      // water pouring white over each (most of the way across), churned white below it, then running on
      // green-blue with white streaks along the flow.
      const [fx, fy] = this.fallDir.get(tile) ?? [0, 1];
      const along = wx * fx + wy * fy;
      const across = -wx * fy + wy * fx;
      const step = (((along + perlin(seed + 64, across / 4, 0.5) * 3) / 7) % 1 + 1) % 1;
      const pours = perlin(seed + 65, across / 3, Math.floor(along / 7)) > -0.25;
      const n = perlin(seed + 62, along / 9, across / 1.6) + perlin(seed + 63, along / 3, across / 1.1) * 0.35;
      if (step < 0.16) c = pours ? C('#f4f8f6') : FALL_ROCK;
      else if (step < 0.42) c = lerp(C('#f4f8f6'), FALL_WATER, (step - 0.16) * 1.6 + (n > 0.2 ? 0 : 0.15));
      else c = n > 0.18 ? lerp(FALL_WATER, C('#f4f8f6'), 0.75) : n > -0.05 ? lerp(FALL_WATER, C('#f4f8f6'), 0.3) : FALL_WATER;
    } else {
      const m = MOOD[t];
      c = m ? lerp(m[0], m[1], this.mood[tile]!) : BASE[t]!;
      switch (t) {
        case T.meadow:
        case T.highMeadow: {
          // Grass: short vertical strokes, light and dark.
          const blade = rh(wx, Math.floor(wy / 3), 9);
          if (blade < 0.12) c = lerp(c, C('#a9b86a'), 0.35);
          else if (blade > 0.9) c = lerp(c, C('#3f5a2c'), 0.35);
          break;
        }
        case T.scrub: {
          // Subalpine heath: low rounded mats of juniper and heather on thin stony soil, thicker in some
          // places than others. Each mat is a clump (`heathMat`), dark blue-green and lit along its upper
          // edge; rusty heath round its foot; bare soil, grit, and pebbles between.
          const m = this.heathMat(wx, wy);
          if (m < 1) {
            const lit = this.heathMat(wx - 1, wy - 1) >= 1;
            c = lit ? C('#6f8a58') : rh(wx, wy, 137) < 0.3 ? C('#2f4231') : C('#3c5238');
          } else if (this.heathMat(wx, wy - 1) < 1) c = lerp(c, C('#2a2a1e'), 0.45);
          else if (m < 1.45) c = lerp(c, perlin(seed + 138, wx / 10, wy / 10) > 0.1 ? C('#80583c') : C('#7a7a4a'), 0.5);
          else {
            c = lerp(c, C('#867c62'), 0.35);
            if (h < 0.05) c = lerp(c, C('#b2ad9f'), 0.6);
            else if (h > 0.96) c = lerp(c, C('#4a4638'), 0.5);
          }
          break;
        }
        case T.forest: {
          // The floor under conifers: rust-brown needle litter, moss in drifts where it's damp (more of it
          // where the mood is lush), and sun coming through in patches.
          const moss = perlin(seed + 120, wx / 6, wy / 6) + perlin(seed + 121, wx / 2.2, wy / 2.2) * 0.3 + (0.5 - this.mood[tile]!) * 0.5;
          if (moss > 0.3) c = lerp(c, h < 0.2 ? C('#5c7a3e') : C('#435f33'), Math.min(0.6, (moss - 0.3) * 2));
          else {
            c = lerp(c, C('#4a3f2c'), 0.4);
            // Needles: short strokes on a slant, rust and dark.
            const needle = rh(wx - wy, Math.floor((wx + wy) / 3), 122);
            if (needle < 0.09) c = lerp(c, C('#7a5c3a'), 0.45);
            else if (needle > 0.93) c = lerp(c, C('#22281b'), 0.5);
          }
          const sun = perlin(seed + 123, wx / 8, wy / 6);
          if (sun > 0.3) c = lerp(c, C('#7d8a4c'), Math.min(0.16, (sun - 0.3) * 0.7));
          break;
        }
        case T.reeds: {
          // A bed of reeds standing in wet ground: tall stalks packed side by side, each pixel column a
          // run of stalks staggered against the next, pale at the tip and dark at the foot, with the dark
          // water and mud showing between.
          const stag = Math.floor(rh(wx, 7, 124) * 10);
          const seg = Math.floor((wy + stag) / 10);
          const stalk = rh(wx, seg, 125);
          const along = ((wy + stag) % 10) / 9;
          const thick = perlin(seed + 126, wx / 5, wy / 5) * 0.25;
          if (stalk < 0.58 + thick) {
            const tip = stalk < 0.2 ? C('#c2b778') : stalk < 0.4 ? C('#9fae5e') : C('#7d9447');
            c = lerp(tip, C('#3f5130'), Math.min(1, along * 1.1));
          } else if (rh(wx, wy, 127) < 0.05) c = lerp(c, C('#6f8f92'), 0.5);
          else c = lerp(c, C('#2c3826'), 0.4);
          break;
        }
        case T.sand: {
          // Wind and wave ripples running along the shore, a few pebbles, darker grains.
          const ripple = (((wy + perlin(seed + 43, wx / 14, wy / 14) * 3.5 + perlin(seed + 128, wx / 30, 0.5) * 4) % 5) + 5) % 5;
          if (ripple < 0.9) c = lerp(c, C('#a89770'), 0.3);
          else if (ripple < 1.8) c = lerp(c, C('#e2d4a8'), 0.2);
          if (h < 0.05) c = lerp(c, C('#8c7f62'), 0.5);
          else if (h > 0.985) c = lerp(c, C(h > 0.993 ? '#6f706a' : '#b9a27a'), 0.8);
          break;
        }
        case T.marsh: {
          // A wet meadow: sedge in tussocks, and small pools of standing water with a glint of sky.
          const sedge = rh(wx, Math.floor(wy / 3), 15);
          if (sedge < 0.14) c = lerp(c, C('#9aa35c'), 0.4);
          else if (sedge > 0.9) c = lerp(c, C('#34432a'), 0.4);
          const pool = perlin(seed + 45, wx / 4, wy / 4) + perlin(seed + 46, wx / 1.7, wy / 1.7) * 0.18;
          if (pool > 0.4) c = lerp(C('#4f6d6c'), C('#7d9a98'), rh(wx, wy, 16) < 0.06 ? 0.8 : 0.1);
          else if (pool > 0.33) c = lerp(c, C('#3d4a30'), 0.5);
          break;
        }
        case T.snow: {
          const ice = this.field(this.ice, wx, wy);
          // Snowfield: wind-packed, faintly rippled, with blue in its hollows.
          const hollow = perlin(seed + 73, wx / 10, wy / 10);
          c = lerp(c, C('#c4d0d8'), Math.max(0, hollow) * 0.5);
          if (rh(Math.floor(wx / 5), wy, 17) < 0.05) c = lerp(c, C('#d3dbe0'), 0.6);
          if (ice > 0.02) {
            c = lerp(c, this.glacier(wx, wy, seed), Math.min(1, ice * 1.6));
            // Ice is lit flat: the ground's broad light and dark would read on it as fog.
            return [c[0] * (1 + (bright - 1) * 0.25), c[1] * (1 + (bright - 1) * 0.25), c[2] * (1 + (bright - 1) * 0.25)];
          }
          break;
        }
        case T.cliff:
        case T.headwall: {
          // Weathered rock: mottled light and dark, with a few broken fractures (each with a lit lip
          // above), and lichen here and there. The rocks standing on it give the relief.
          const mott = perlin(seed + 80, wx / 9, wy / 9) * 0.5 + perlin(seed + 83, wx / 3, wy / 3) * 0.2;
          c = lerp(c, mott > 0 ? C('#8c8f8a') : C('#4c5052'), Math.abs(mott) * 0.9);
          if (perlin(seed + 82, wx / 14, wy / 14) > 0.12) {
            if (Math.abs(perlin(seed + 81, wx / 10, wy / 10)) < 0.01) c = lerp(c, C('#2b2e31'), 0.45);
            else if (Math.abs(perlin(seed + 81, wx / 10, (wy + 1) / 10)) < 0.01) c = lerp(c, C('#b3b5ad'), 0.25);
          }
          if (h < 0.025) c = lerp(c, C(h < 0.008 ? '#b58f4a' : '#8f9a66'), 0.5);
          if (t === T.headwall) c = this.rimFace(c, wx, wy, seed);
          break;
        }
        case T.talus:
        case T.scree:
        case T.boulders:
          if (h < 0.1) c = lerp(c, C('#c4c9c4'), 0.35);
          else if (h > 0.88) c = lerp(c, C('#3b4350'), 0.35);
          break;
        case T.rock: {
          // Bare rock in slabs: mottled, broken by cracks (each with a lit lip above), grained, and
          // patched with lichen, orange and grey-green.
          const mott = perlin(seed + 129, wx / 8, wy / 8) * 0.5 + perlin(seed + 130, wx / 3, wy / 3) * 0.2;
          c = lerp(c, mott > 0 ? C('#9a978c') : C('#5d5f5b'), Math.abs(mott) * 0.8);
          if (perlin(seed + 139, wx / 13, wy / 13) > 0.05) {
            const crack = (x: number, y: number) => Math.abs(perlin(seed + 131, x / 11 + perlin(seed + 140, x / 5, y / 5) * 0.4, y / 11));
            if (crack(wx, wy) < 0.012) c = lerp(c, C('#34363a'), 0.55);
            else if (crack(wx, wy + 1) < 0.012) c = lerp(c, C('#b8b6ac'), 0.35);
          }
          const lichen = perlin(seed + 132, wx / 2.6, wy / 2.6) + perlin(seed + 133, wx / 9, wy / 9) * 0.4;
          if (lichen > 0.45) c = lerp(c, perlin(seed + 134, wx / 12, wy / 12) > 0 ? C('#b8894a') : C('#9ba47c'), 0.55);
          if (h < 0.04) c = lerp(c, C('#c2c0b6'), 0.3);
          else if (h > 0.96) c = lerp(c, C('#44464a'), 0.3);
          break;
        }
        case T.shelter:
          if (h < 0.1) c = lerp(c, C('#3b4350'), 0.4);
          break;
      }
    }
    return [c[0] * bright, c[1] * bright, c[2] * bright];
  }
}

// ---- Ground detail: drawn only, in sizes (SPEC 6.8) ----

/** Distance from (px, py) to the segment (ax, ay)–(bx, by). */
function segDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const l2 = dx * dx + dy * dy;
  const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
  return Math.hypot(px - ax - dx * t, py - ay - dy * t);
}

function dot(g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1): void {
  g.fillStyle = c;
  g.fillRect(x, y, w, h);
}

const FLOWERS = ['#e7e2cf', '#e4c24e', '#9b7fb8', '#c9604a', '#7fa0c9'];

/** A blade of a meadow's grass clumps: its root (x, y within the tile), height, which way its tip leans, colour. */
export interface Blade {
  x: number;
  y: number;
  h: number;
  lean: number;
  col: string;
}

/**
 * The blades of a meadow tile's grass clumps (0–2 clumps, as `grassClump` draws them), cured tan in the
 * autumn. The ground bakes their stems; the renderer draws their tips, bending downwind in heavier wind.
 */
export function grassBlades(tx: number, ty: number, mood: number, cure: number): Blade[] {
  const r = (k: number) => rh(tx, ty, 60 + k);
  const clumps = (r(1) < 0.55 ? 1 : 0) + (r(2) < 0.25 ? 1 : 0);
  const out: Blade[] = [];
  const dark = cure > 0.5 ? '#7d6e45' : '#4e6a35';
  const light = cure > 0.5 ? '#c2b27a' : mood < 0.5 ? '#8fae5a' : '#a3a862';
  for (let k = 0; k < clumps; k++) {
    const x = 2 + Math.floor(r(3 + k) * 12);
    const y = 3 + Math.floor(r(3 + k + 50) * 12);
    const size = r(5 + k) < 0.2 ? 2 : r(5 + k) < 0.6 ? 1 : 0;
    const n = 2 + size * 2;
    for (let j = 0; j < n; j++) {
      out.push({ x: x + j - Math.floor(n / 2), y, h: 2 + size + ((j * 7) % 3), lean: j < n / 2 ? -1 : j > n / 2 ? 1 : 0, col: j % 2 ? light : dark });
    }
  }
  return out;
}

function grassClump(g: CanvasRenderingContext2D, x: number, y: number, size: number, dark: string, light: string): void {
  const n = 2 + size * 2;
  for (let k = 0; k < n; k++) {
    const bx = x + k - Math.floor(n / 2);
    const h = 2 + size + ((k * 7) % 3);
    const lean = k < n / 2 ? -1 : k > n / 2 ? 1 : 0;
    dot(g, bx, y - h + 1, k % 2 ? light : dark, 1, h - 1);
    dot(g, bx + lean, y - h, k % 2 ? light : dark);
  }
}

function rock(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, body: string, lit: string, dark: string): void {
  dot(g, x + 1, y + h, 'rgba(0,0,0,0.25)', w, 1);
  dot(g, x, y + 1, body, w, h - 1);
  dot(g, x + 1, y, body, w - 2, 1);
  dot(g, x + 1, y + 1, lit, Math.max(1, w - 3), 1);
  dot(g, x + w - 1, y + 2, dark, 1, Math.max(1, h - 2));
  dot(g, x + 1, y + h - 1, dark, w - 1, 1);
}

/**
 * A broken block of rock, `w`×`h` at (x, y): a lopsided outline of five to seven corners, its faces
 * shaded by which way they turn (lit up and to the left, dark down and to the right), a flat top a
 * little lighter, the darkest along its foot, and a soft shadow under it. `bright` scales the stone's
 * grey and `warm` (−0.5 to 0.5) turns it a little brown or blue, so no two lie alike.
 */
function stone(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, bright: number, warm: number, salt: number): void {
  const cx = w / 2;
  const cy = h / 2;
  const n = 5 + Math.floor(rh(salt, w, 160) * 3);
  const pts: [number, number][] = [];
  for (let k = 0; k < n; k++) {
    const a = ((k + (rh(salt, k, 161) - 0.5) * 0.6) / n) * Math.PI * 2;
    const rr = 0.72 + rh(k, salt, 162) * 0.28;
    pts.push([cx + Math.cos(a) * cx * rr, cy + Math.sin(a) * cy * rr]);
  }
  const inside = (px: number, py: number) => {
    let c = false;
    for (let a = 0, b = n - 1; a < n; b = a++) {
      const [ax, ay] = pts[a]!;
      const [bx, by] = pts[b]!;
      if (ay > py !== by > py && px < ((bx - ax) * (py - ay)) / (by - ay) + ax) c = !c;
    }
    return c;
  };
  const base = [143 * bright + warm * 14, 139 * bright + warm * 4, 128 * bright - warm * 10];
  const col = (f: number) => `rgb(${Math.round(Math.min(255, base[0]! * f))},${Math.round(Math.min(255, base[1]! * f))},${Math.round(Math.min(255, base[2]! * f))})`;
  const face = Math.max(1.2, Math.min(w, h) * 0.3);
  const fill: boolean[] = [];
  for (let py = 0; py < h; py++) for (let px = 0; px < w; px++) fill.push(inside(px + 0.5, py + 0.5));
  const at = (px: number, py: number) => px >= 0 && py >= 0 && px < w && py < h && fill[py * w + px]!;
  dot(g, x + 1, y + h, 'rgba(0,0,0,0.22)', w - 1, 1);
  for (let py = 0; py < h; py++) {
    for (let px = 0; px < w; px++) {
      if (!at(px, py)) continue;
      // The face this pixel is on: the nearest edge, if near enough; else the top.
      let best = face;
      let nx = 0;
      let ny = 0;
      for (let a = 0, b = n - 1; a < n; b = a++) {
        const [ax, ay] = pts[b]!;
        const [bx, by] = pts[a]!;
        const ex = bx - ax;
        const ey = by - ay;
        const l = Math.hypot(ex, ey) || 1;
        const d = Math.abs((px + 0.5 - ax) * ey - (py + 0.5 - ay) * ex) / l;
        if (d < best) {
          best = d;
          nx = ey / l;
          ny = -ex / l;
        }
      }
      // The outline runs one way round, so its normals point out; light from the upper left.
      const lit = -(nx * 0.6 + ny * 0.8);
      let f = best >= face ? 1.12 : lit > 0.3 ? 1.28 : lit < -0.3 ? 0.66 : 0.9;
      if (!at(px, py + 1) || !at(px + 1, py)) f = 0.5;
      else if (!at(px, py - 1) && lit > -0.3) f = 1.4;
      if (rh(px + x, py + y, 163) < 0.06) f *= 0.82;
      dot(g, x + px, y + py, col(f));
    }
  }
}

/** A low shrub on the heath: a mound of dark leaves, lit on top, its shadow under it; a willow is greener, a juniper bluer. */
function shrub(g: CanvasRenderingContext2D, x: number, y: number, size: number, willow: boolean): void {
  const w = 3 + size * 2;
  const body = willow ? '#4d6a3a' : '#35503f';
  const lit = willow ? '#7d9a56' : '#5f7d62';
  dot(g, x - 1, y + 1, 'rgba(20,24,16,0.45)', w + 1, 1);
  dot(g, x, y - size, body, w, size + 1);
  dot(g, x + 1, y - size - 1, body, w - 2, 1);
  dot(g, x + 1, y - size - 1, lit, w - 3, 1);
  dot(g, x, y - size, lit, 2, 1);
  if (size > 1) dot(g, x + w - 2, y - 1, willow ? '#9a8a4a' : '#7a8fa0');
}

function fern(g: CanvasRenderingContext2D, x: number, y: number, size: number): void {
  const c = '#4f7a3e';
  const d = '#2f4a28';
  const len = 3 + size * 2;
  for (const dir of [-1, 1]) {
    for (let k = 0; k < len; k++) {
      dot(g, x + dir * k, y - Math.floor(k / 2) - (k > len - 2 ? 1 : 0), k % 2 ? c : d);
      if (k % 2 === 0 && k > 0) dot(g, x + dir * k, y - Math.floor(k / 2) + 1, c);
    }
  }
  dot(g, x, y - len + 1, d, 1, len - 1);
}

/**
 * Broken rock on talus, scree, and boulder fields, packed: angular blocks of every size, coarse in some
 * stretches and fine in others (a smooth field), each its own shape and shade, reaching up to a third of
 * a tile past its own tile's edges (so the tiles don't show), drawn back to front so near ones overlap.
 */
function rubble(g: CanvasRenderingContext2D, w: World, tx: number, ty: number, ox: number, oy: number, seed: number): void {
  const t = w.terrain[idx(tx, ty)]!;
  if (t !== T.talus && t !== T.scree && t !== T.boulders) return;
  const r = (k: number) => rh(tx, ty, 60 + k);
  const coarse = perlin(seed + 90, tx / 4, ty / 4) + 0.5;
  const n = t === T.scree ? 4 + Math.floor(r(1) * 3) : t === T.boulders ? 2 + Math.floor(r(1) * 2) : 5 + Math.floor(r(1) * 3 - coarse * 2);
  const reach = 5;
  const stones: [number, number, number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const roll = r(14 + k) * (0.7 + coarse * 0.6);
    const s = t === T.scree ? 2 + Math.floor(roll * 3) : t === T.boulders ? 5 + Math.floor(roll * 7) : roll > 0.78 ? 8 + Math.floor(r(30 + k) * 5) : 4 + Math.floor(roll * 5);
    const sw = Math.min(TILE - 2, s + Math.floor(r(34 + k) * 2));
    const sh = Math.max(2, Math.round(s * (0.55 + r(38 + k) * 0.3)));
    const x = ox - reach + Math.floor(r(4 + k) * (TILE + reach * 2 - sw));
    const y = oy - reach + Math.floor(r(54 + k) * (TILE + reach * 2 - sh));
    stones.push([x, y, sw, sh, k]);
  }
  stones.sort((a, b) => a[1] + a[3] - (b[1] + b[3]) || a[4] - b[4]);
  for (const [x, y, sw, sh, k] of stones) stone(g, x, y, sw, sh, 0.86 + r(42 + k) * 0.26, r(46 + k) - 0.5, tx * 7 + ty * 13 + k);
}

/** Scatter a tile's drawn detail: what, how big, and how much, from its ground, hash, and the mood field. */
export function decorate(g: CanvasRenderingContext2D, w: World, tx: number, ty: number, ox: number, oy: number, mood: number, seed: number, cure = 0): void {
  const t = w.terrain[idx(tx, ty)]!;
  const f = w.feature[idx(tx, ty)]!;
  const blocked = f !== F.none && f !== F.plant && f !== F.herb;
  const r = (k: number) => rh(tx, ty, 60 + k);
  const at = (k: number) => [ox + 2 + Math.floor(r(k) * 12), oy + 3 + Math.floor(r(k + 50) * 12)] as const;
  const flowerField = perlin(seed + 51, tx / 6, ty / 6);
  switch (t) {
    case T.meadow:
    case T.highMeadow: {
      // The grass clumps' stems; their tips are drawn each frame, so they can move in the wind (`grassBlades`).
      for (const b of grassBlades(tx, ty, mood, cure)) dot(g, ox + b.x, oy + b.y - b.h + 1, b.col, 1, b.h - 1);
      // Flowers come in drifts, where the flower field is high, until they go over in the autumn.
      if (cure < 0.3 && (flowerField > 0.12 || (t === T.highMeadow && flowerField > -0.05))) {
        const col = FLOWERS[Math.floor((perlin(seed + 52, tx / 9, ty / 9) + 0.7) * 3.5) % FLOWERS.length]!;
        const n = 1 + Math.floor(r(7) * 4);
        for (let k = 0; k < n; k++) {
          const [x, y] = at(8 + k);
          dot(g, x, y + 1, '#3f5a2c');
          dot(g, x, y, col);
          if (r(20 + k) < 0.3) dot(g, x + 1, y, col);
        }
      }
      if (!blocked && r(9) < 0.06) {
        const [x, y] = at(10);
        rock(g, x, y, 3, 3, '#8b877b', '#b9b6aa', '#5f5d56');
      }
      break;
    }
    case T.forest: {
      // Fallen twigs and cones in the litter.
      if (r(11) < 0.35) {
        const [x, y] = at(12);
        const dir = r(13) < 0.5 ? 1 : -1;
        for (let j = 0; j < 4; j++) dot(g, x + j, y + (j >> 1) * dir, '#5a4230');
      }
      if (r(14) < 0.3) {
        const [x, y] = at(15);
        dot(g, x, y, '#6e4a2c', 2, 2);
        dot(g, x, y, '#8c6440');
      }
      // Ferns grow in damp hollows: where the mood field is lush.
      if (!blocked && r(1) < 0.12 + (1 - mood) * 0.3) {
        const [x, y] = at(2);
        fern(g, x, y, r(3) < 0.3 ? 2 : r(3) < 0.7 ? 1 : 0);
      }
      if (r(4) < 0.35) {
        const [x, y] = at(5);
        dot(g, x, y, 'rgba(70,100,55,0.55)', 3 + Math.floor(r(6) * 3), 2);
      }
      if (!blocked && r(7) < 0.07) {
        const [x, y] = at(8);
        rock(g, x, y, 4, 3, '#6f706a', '#9a9a92', '#3b4350');
      }
      break;
    }
    case T.scrub: {
      // Now and then a low shrub, a dwarf willow or juniper: a rounded mound, lit on top, a shadow under it.
      if (!blocked && r(1) < 0.3) {
        const [x, y] = at(2);
        shrub(g, x, y, r(3) < 0.35 ? 2 : 1, r(4) < 0.5);
      }
      if (!blocked && r(5) < 0.08) {
        const [x, y] = at(6);
        rock(g, x, y, 3, 2, '#8b877b', '#b9b6aa', '#5f5d56');
      }
      break;
    }
    case T.reeds: {
      // Cattail heads standing above the bed, and a few long leaves bent over.
      const n = 1 + (r(1) < 0.6 ? 1 : 0) + (r(2) < 0.3 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const [x, y] = at(3 + k);
        dot(g, x, y - 5, cure > 0.5 ? '#b3a47c' : '#8a9a52', 1, 2);
        dot(g, x, y - 3, cure > 0.6 ? '#9b8a6a' : '#5e3b22', 1, 3);
        dot(g, x + 1, y - 2, cure > 0.6 ? '#7d6e55' : '#43291a', 1, 2);
        dot(g, x, y, '#3f5130', 1, 2);
      }
      for (let k = 0; k < 2; k++) {
        if (r(10 + k) < 0.5) continue;
        const [x, y] = at(12 + k);
        const dir = r(14 + k) < 0.5 ? -1 : 1;
        for (let j = 0; j < 4; j++) dot(g, x + dir * Math.floor(j / 2) * (j > 2 ? 2 : 1), y - j, j > 1 ? (cure > 0.5 ? '#bba870' : '#a7b466') : '#5e7a3c');
      }
      break;
    }
    case T.sand: {
      for (let k = 0; k < 3; k++) {
        if (r(k) < 0.35) {
          const [x, y] = at(4 + k);
          dot(g, x, y, r(9 + k) < 0.5 ? '#8f8a7d' : '#d8cba3', 1 + (r(12 + k) < 0.3 ? 1 : 0), 1);
        }
      }
      break;
    }
    case T.marsh: {
      // Sedge tussocks, and here and there the white tufts of a cotton sedge.
      const n = (r(1) < 0.6 ? 1 : 0) + (r(2) < 0.3 ? 1 : 0);
      for (let k = 0; k < n; k++) {
        const [x, y] = at(3 + k);
        grassClump(g, x, y, r(5 + k) < 0.3 ? 2 : 1, '#3e4a2a', '#8d9450');
      }
      if (r(9) < 0.25) {
        const [x, y] = at(10);
        dot(g, x, y + 1, '#55603a', 1, 2);
        dot(g, x, y, '#eeeee4');
      }
      break;
    }
    case T.rock: {
      if (r(1) < 0.5) {
        const [x, y] = at(2);
        dot(g, x, y, '#5a5850', 1 + Math.floor(r(3) * 4), 1);
        dot(g, x + 2, y + 1, '#5a5850', 1, 1 + Math.floor(r(4) * 2));
      }
      if (r(5) < 0.25) {
        const [x, y] = at(6);
        dot(g, x, y, r(7) < 0.5 ? '#b5864a' : '#97a06a', 2, 1);
      }
      break;
    }
  }
  if (w.band[idx(tx, ty)] === BAND.alpine && (t === T.highMeadow || t === T.rock) && r(30) < 0.3) {
    const [x, y] = at(31);
    dot(g, x, y, '#e7e2cf');
  }
}
