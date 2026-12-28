import type { MaterialId } from '../../content/terrain';
import { hashSeed, Rng } from '../../sim/rng';
import type { Tile } from '../../sim/terrain';
import type { DecalKind, Look, Pal, Ramp, Verge } from '../looks';
import { drifts as DRIFT, fringeRise, groundDecals, groundLevel as LEVEL, ruts as RUT } from '../lit/heights/ground';
import { PAL } from '../palette';
import { cornersOf, type Corners, cutCorner, distToTile, paints, ROUND, softClass, type SoftClass } from './softEdges';
import { cuttingColumns } from './cuttingPieces';

/**
 * The open ground under a chunk of terrain (SPEC §4.6 "Looks"), painted per pixel from the terrain
 * seed and the battle's look: the look's three ground tones in big dithered patches (a very slow
 * noise gives a battle long stretches of one, faster ones break them up), bare patches, fringes
 * where the ground meets other terrain (banks along rivers, leaf litter at forest edges, scree under
 * rock, …), small decals, and now and then an old set of tank ruts. Pure, so tests can check it;
 * render/views/terrainView.ts turns it into a texture under the tiles. Tiles drawn over open ground
 * (ground, mines, craters, tank traps) are transparent there, so this shows through.
 */

/** What the painter needs from the terrain (a `Terrain` fits). */
export interface GroundSource {
  readonly seed: number;
  readonly rows: number;
  tile(col: number, row: number): Tile | undefined;
}

type FringeKey = 'bank' | 'litter' | 'apron' | 'scree' | 'sand' | 'snow' | 'soil' | 'ash' | 'ballast';

/** What spills onto neighboring open ground from each material. */
const FRINGE_OF: Partial<Record<MaterialId, FringeKey>> = {
  water: 'bank',
  shallows: 'bank',
  bridge: 'bank',
  lightBridge: 'bank',
  footbridge: 'bank',
  ice: 'bank',
  thinIce: 'bank',
  wadi: 'bank',
  forest: 'litter',
  hedgerow: 'litter',
  building: 'apron',
  road: 'apron',
  car: 'apron',
  factory: 'apron',
  fuelTank: 'apron',
  fuelStation: 'apron',
  derrick: 'apron',
  rock: 'scree',
  snowdrift: 'snow',
  farmland: 'soil',
  glass: 'ash',
  rail: 'ballast',
  track: 'ballast',
  ballast: 'ballast',
  railBridge: 'bank',
  overpass: 'apron',
  overpassRamp: 'apron',
};

/** What a tile spills onto the ground round it: woods and hedges only while they're whole (not burning or gone). */
function fringeOf(t: Tile | undefined): FringeKey | undefined {
  if (!t) return undefined;
  const f = FRINGE_OF[t.mat];
  // Woods gone, and thin trees on open ground, drop no litter.
  return f === 'litter' && (t.state !== 'intact' || softClass(t) === 'ground') ? undefined : f;
}

/**
 * What the ground layer under and round a tile depends on (its fringe, its class for rounding, what's
 * painted under it): when it changes in play, render/views/terrainView.ts repaints the chunk, so a wood
 * blown away takes its litter with it (user's playtest, Dec 6, 2026: "there is still a ring around
 * where trees used to be").
 */
export function groundKey(t: Tile | undefined): string {
  return `${fringeOf(t) ?? '-'}/${softClass(t) ?? '-'}/${paints(t) ?? '-'}`;
}

/**
 * Blown sand and deep snow (SPEC §4.6): painted here, not as tiles, so their ridges run on from
 * tile to tile. `ramp` colors the ridges (a lit crest, a shaded lee); `fill` lays that ramp's base
 * under the whole patch (snow lying on bare earth) where dunes just ripple the ground they're on.
 */
const DRIFTS: Partial<Record<MaterialId, { ramp: FringeKey; fill: boolean }>> = {
  dune: { ramp: 'sand', fill: false },
  snowdrift: { ramp: 'snow', fill: true },
};
/**
 * Ridges: crests `wavelength` px apart running across the wind (which blows down and to the right
 * of the screen, away from the light), bent by a slow noise (`spacing` px, up to `warp` wavelengths
 * either way) so they wander, fork, and close up; they fade out over `fade` px at a patch's edge.
 */
const RIDGE = { wavelength: 11, warp: 1.2, spacing: 26, fade: 7 };

/**
 * What a rounded corner (render/views/softEdges.ts) shows when it isn't open ground: the same colors as
 * that tile's own art, still (no ripples), a base and its specks (color, share of pixels, cumulative).
 */
type SoftPaint = { base: Rgb; specks: readonly (readonly [Rgb, number])[] };
/** The fringe round a rounded corner filled with water or woods. */
const FILL_FRINGE: Record<Exclude<SoftClass, 'ground'>, FringeKey> = { deep: 'bank', shallow: 'bank', ice: 'bank', thinIce: 'bank', forest: 'litter', hedge: 'litter' };

/** How far each fringe reaches onto the ground (pixels; ragged by up to a third either way). */
const FRINGE_WIDTH: Record<FringeKey, number> = { bank: 7, litter: 5, apron: 3, scree: 5, sand: 5, snow: 5, soil: 2, ash: 3, ballast: 2 };

/**
 * Where a fringe ends, as a share of its width, before the wobble (±a third). Solid, not dithered:
 * a dithered falloff read as a rough checkerboard halo round every wood and bank (user's playtest,
 * Dec 6, 2026).
 */
const FRINGE_EDGE = 0.75;

/**
 * Ragged shorelines (user's playtest, Dec 6, 2026: "shoreline needs to be rough, not a straight
 * edge", then "perhaps too rough": spacing 7 → 12, amp 6 → 4, max 4 → 3): near water each pixel is read up to `max` px off, by a noise `spacing` px across scaled to
 * `amp`, so the waterline wanders off the tile lines. The ripples on water tiles keep `max` px in
 * from their edges so they never land on the bank.
 */
export const SHORE = { spacing: 12, amp: 4, max: 3 };

/**
 * The green along a desert river (`Look.verge`; SPEC §W2), in pixels out from the edge of the water's
 * tiles (the bank keeps its place at the water, over the first few): its `near` green out to `near`,
 * its `far` green out to `far`, each edge wandering up to `swing` px either way on a slow noise
 * `spacing` px across (each its own, so the two bands widen and narrow apart) and ragged over
 * `ragged` px on the fringes' fine wobble. So the green runs about a tile and a half out from the
 * water's tiles and two at most (`far` + `swing` + half of `ragged`: the painter looks for water
 * within `reach` tiles). Solid out to its ragged edges and then sand, as the fringes are (dithered
 * falloffs read as a checkerboard: the playtest of Dec 6, 2026).
 */
const VERGE = { near: 12, far: 24, swing: 6, spacing: 28, ragged: 4, reach: 2 };

/** Speckle: the share of pixels in a light and a dark fleck (the tile art's ~12 of 256 each). */
const FLECK = { light: 0.05, dark: 0.1 };

/**
 * Tone noise: three octaves (spacing in pixels, weight). The thresholds split it about 28% second
 * tone, 45% first, 27% third (measured quantiles of the blend).
 */
const TONE_OCTAVES: readonly (readonly [number, number])[] = [
  [320, 0.5],
  [96, 0.32],
  [32, 0.18],
];
const TONE_LOW = 0.42;
const TONE_HIGH = 0.6;
/** Bare-patch noise: two octaves. */
const BARE_OCTAVES: readonly (readonly [number, number])[] = [
  [56, 0.65],
  [20, 0.35],
];
/** How wide a band dithering blurs each threshold over (in noise units; was 0.05 until the playtest of Dec 6, 2026: wide checkerboard bands read as rough). */
const DITHER = 0.02;
/** Decal clustering noise spacing (pixels). */
const DECAL_SPACING = 64;
/** Fringe raggedness noise spacing (pixels). */
const WOBBLE_SPACING = 5;
/** Tank ruts: chunks per stretch, half the gauge (pixels), and how much they darken. */
const RUTS = { chunks: 3, half: 4, shade: 0.78, gaps: 0.15, taper: 24 };

/**
 * Under the light (`GroundPainter`'s `lit`): how high each fringe stands where it meets its tile, over
 * open ground (render/lit/heights/ground.ts `fringeRise`; a fringe not named there lies flat, and a
 * bank falls to the water instead).
 */
const RISE: Partial<Record<FringeKey, number>> = fringeRise;

/** Under the light: how high what fills a rounded corner lies (water at 0, ice at its own level); a wood's floor is open ground's. */
const FILL_LEVEL: Record<Exclude<SoftClass, 'ground'>, number> = { deep: 0, shallow: 0, ice: LEVEL.ice, thinIce: LEVEL.thinIce, forest: LEVEL.open, hedge: LEVEL.open };

/** Under the light: the level a bank falls to at a tile that spills one (the water, the ice, or a wadi's bed; a bridge's is what runs under it). */
function basinOf(t: Tile): number {
  const m = t.under ?? t.mat;
  return m === 'wadi' ? LEVEL.wadi : m === 'ice' ? LEVEL.ice : m === 'thinIce' ? LEVEL.thinIce : 0;
}

/** 0 to 1 over `t` from 0 to 1, with no kink at either end (a slope that starts and ends level). */
function smooth(t: number): number {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  return t * t * (3 - 2 * t);
}

/**
 * The light painted into the old ground by hand, which `lit` leaves out (SPEC §11.5 "The rule"; the
 * shapes they stood for are in the heights): old ruts darkened (`RUTS.shade`); a dune's and a
 * drift's lit crest and shaded slip face; the `stones` decal's lit and shaded pixels (`h`, `k`: the
 * stone's own colour now) and the `shrub` decal's lit top and shadow (`C`, `x`: its leaves now); and
 * the canopy's shade (`canopyShadow`) in the litter at a wood's edge (fallen leaves now) and in a
 * wood's or a hedge's floor filling a rounded corner (earth now, as their lit tiles have).
 */
const LIT_STAMP: Readonly<Record<string, string>> = { h: 's', k: 's', C: 'c', x: 'c' };

const SALT = { tone: 0x70e1, bare: 0xba4e, wobble: 0x3b61, decal: 0xdeca, fleck: 0xf1ec, ruts: 0x2075, ridge: 0x21d6, shoreU: 0x5e0a, shoreV: 0x5e0b, vergeNear: 0x7e20, vergeFar: 0x7e21 };

const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((b) => (b + 0.5) / 16);

type Rgb = readonly [number, number, number];
type RampRgb = readonly [Rgb, Rgb, Rgb];

function rgb(hex: string): Rgb {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
const ramp = (r: Ramp): RampRgb => [rgb(r[0]), rgb(r[1]), rgb(r[2])];

/** Value noise over a window, its lattice hashed once so each pixel only interpolates. */
class Grid {
  private readonly vals: Float32Array;
  private readonly g0u: number;
  private readonly g0v: number;
  private readonly gw: number;

  constructor(seed: number, salt: number, private readonly sp: number, u0: number, v0: number, w: number, h: number) {
    this.g0u = Math.floor(u0 / sp);
    this.g0v = Math.floor(v0 / sp);
    this.gw = Math.floor((u0 + w) / sp) + 2 - this.g0u;
    const gh = Math.floor((v0 + h) / sp) + 2 - this.g0v;
    this.vals = new Float32Array(this.gw * gh);
    for (let j = 0; j < gh; j++) {
      for (let i = 0; i < this.gw; i++) this.vals[j * this.gw + i] = hashSeed(seed, salt, this.g0u + i, this.g0v + j) / 4294967296;
    }
  }

  at(u: number, v: number): number {
    const fu = u / this.sp;
    const fv = v / this.sp;
    const iu = Math.floor(fu);
    const iv = Math.floor(fv);
    let tu = fu - iu;
    let tv = fv - iv;
    tu = tu * tu * (3 - 2 * tu);
    tv = tv * tv * (3 - 2 * tv);
    const k = (iv - this.g0v) * this.gw + (iu - this.g0u);
    const a = this.vals[k]!;
    const b = this.vals[k + 1]!;
    const c = this.vals[k + this.gw]!;
    const d = this.vals[k + this.gw + 1]!;
    return a + (b - a) * tu + (c - a + (a - b + d - c) * tu) * tv;
  }
}

/** Several octaves of `Grid`, weights summing to 1. */
class Fbm {
  private readonly grids: Grid[];
  private readonly weights: number[];
  constructor(seed: number, salt: number, octaves: readonly (readonly [number, number])[], u0: number, v0: number, w: number, h: number) {
    this.grids = octaves.map(([sp], i) => new Grid(seed, salt + i, sp, u0, v0, w, h));
    this.weights = octaves.map(([, wt]) => wt);
  }
  at(u: number, v: number): number {
    let n = 0;
    for (let i = 0; i < this.grids.length; i++) n += this.grids[i]!.at(u, v) * this.weights[i]!;
    return n;
  }
}

/** Per-pixel hash in [0, 1). */
function fleck(seed: number, u: number, v: number): number {
  let h = Math.imul(u, 0x27d4eb2d) ^ Math.imul(v, 0x165667b1) ^ seed;
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/**
 * Decal stamps, drawn on screen (forward is up). Letters pick colors: L/D the ground tone's light and
 * dark, A/B the look's accents, s/h/k stone (base, lit, shaded), d/e dirt and dark dirt, c/C/x canopy,
 * its light, and its shadow; z/Z soot (the ground tone's dark, half and nearly all the way to black);
 * '.' leaves the ground.
 */
const STAMPS: Record<DecalKind, readonly (readonly string[])[]> = {
  tuft: [
    ['.L.L.', 'L.D.L', '.DLD.'],
    ['L..L', '.DL.', 'D.D.'],
  ],
  // Single-pixel heads scattered in the grass (user's playtest, Dec 6, 2026: the old clusters with
  // stems were "way too big").
  flowers: [
    ['A...', '....', '..B.', '....'],
    ['.A.', '...', 'B..'],
    ['A..B'],
  ],
  stones: [
    ['hs..', 'sk.h', '...k'],
    ['.hs.', 'hssk', '.kk.'],
    ['h..', '.k.', '..h'],
  ],
  scuff: [
    ['.ddd.', 'dedde', '.e.d.'],
    ['dd.', 'ede', '.dd'],
  ],
  shrub: [
    ['.CC.', 'CccC', 'cccx', '.xx.'],
    ['.C.', 'Ccx', '.x.'],
  ],
  // Last, so adding it left every other look's rolls as they were.
  scorch: [
    ['..zz..', '.zZZz.', 'zZZZZz', '.zZZz.', '..z.z.'],
    ['.zz.', 'zZZz', '.zZ.', '..z.'],
    ['z.zz.', '.zZZz', 'zZZz.', '.z..z'],
  ],
};
const DECAL_KINDS = Object.keys(STAMPS) as DecalKind[];

/**
 * Paints chunk `ci`'s ground as RGBA into `pixels`, `rows × tile` wide and `cols × tile` tall, in
 * screen orientation: x runs across the field (sim rows), y down the screen (the chunk's last column
 * on top). It works a tile column at a time (`paintColumn`), so the view can spread a chunk over
 * several frames. Deterministic for a seed and look; a mine paints exactly like the ground it hides in.
 *
 * With `lit` (under the dynamic light: SPEC §11.5 "The rule") it paints the same ground with no
 * light painted into it and fills `heights`: how high the ground stands at each pixel of `pixels`,
 * in game pixels over still water (render/lit/heights/ground.ts), for the light to rake. The tones,
 * patches, fringes, decals, ruts, and ridges fall where they always do; what is gone is the light
 * painted by hand (listed at `LIT_STAMP`), and the shape it stood for is in the heights instead: a rut is
 * a trough, a dune's or a drift's crest and slip face are its rise and fall, a stone and a shrub
 * stand. Without `lit` nothing of that is made, and the painting is what it always was.
 */
export class GroundPainter {
  readonly pixels: Uint8ClampedArray;
  /** With `lit`: a height for each pixel of `pixels`, row by row, in game pixels above the lowest the ground goes. Else null. */
  readonly heights: Float32Array | null;
  readonly width: number;
  readonly height: number;
  private readonly firstCol: number;
  private readonly v0: number;
  private readonly tone: Fbm;
  private readonly bare: Fbm;
  private readonly wobble: Grid;
  private readonly decalField: Grid;
  private readonly ridge: Grid;
  private readonly shoreU: Grid;
  private readonly shoreV: Grid;
  private readonly tones: RampRgb[];
  private readonly bareRamp: RampRgb;
  private readonly bareAt: number;
  private readonly fringes: Record<FringeKey, RampRgb>;
  private readonly soft: Record<Exclude<SoftClass, 'ground'>, SoftPaint>;
  private readonly ruts: Rut[];
  /** The look's river green, its ramps, and the noises its two edges wander on; null in a look without one. */
  private readonly verge: { look: Verge; near: RampRgb; far: RampRgb; nearEdge: Grid; farEdge: Grid } | null;
  /** Under the light, which columns are a city's rail cutting's (render/views/cuttingPieces.ts); null without `lit`. */
  private readonly cut: ReturnType<typeof cuttingColumns> | null;

  constructor(
    private readonly src: GroundSource,
    private readonly look: Look,
    private readonly pal: Pal,
    ci: number,
    readonly cols: number,
    private readonly tile: number,
    opts: { lit?: boolean } = {},
  ) {
    this.width = src.rows * tile;
    this.height = cols * tile;
    this.pixels = new Uint8ClampedArray(this.width * this.height * 4);
    const lit = !!opts.lit;
    this.heights = lit ? new Float32Array(this.width * this.height) : null;
    this.cut = lit ? cuttingColumns((c, r) => src.tile(c, r), src.rows) : null;
    const seed = src.seed;
    this.firstCol = ci * cols;
    // World pixel coordinates: u across the field, v forward (bottom of the chunk = v0).
    this.v0 = this.firstCol * tile;
    const [W, H, v0] = [this.width, this.height, this.v0];
    this.tone = new Fbm(seed, SALT.tone, TONE_OCTAVES, 0, v0, W, H);
    this.bare = new Fbm(seed, SALT.bare, BARE_OCTAVES, 0, v0, W, H);
    this.wobble = new Grid(seed, SALT.wobble, WOBBLE_SPACING, 0, v0, W, H);
    this.decalField = new Grid(seed, SALT.decal, DECAL_SPACING, 0, v0, W, H);
    this.ridge = new Grid(seed, SALT.ridge, RIDGE.spacing, 0, v0, W, H);
    this.shoreU = new Grid(seed, SALT.shoreU, SHORE.spacing, 0, v0, W, H);
    this.shoreV = new Grid(seed, SALT.shoreV, SHORE.spacing, 0, v0, W, H);
    this.tones = look.tones.map(ramp);
    this.bareRamp = ramp(look.bare);
    this.bareAt = bareThreshold(look.bareCover);
    this.fringes = {
      bank: ramp(look.bank),
      // Under the light the litter's dark is fallen leaves, not the canopy's shade.
      litter: ramp([pal.grassDark, pal.canopyLight, lit ? pal.canopy : pal.canopyShadow]),
      apron: ramp([pal.dirt, pal.rubble, pal.dirtDark]),
      scree: ramp([pal.gravel, pal.stone, pal.stoneDark]),
      sand: ramp([pal.grass, pal.grassLight, pal.grassDark]),
      snow: ramp([PAL.snow, PAL.snowHi, PAL.snowShade]),
      soil: ramp([pal.dirt, pal.dirtDark, pal.dirtDark]),
      ash: ramp([pal.ash, pal.ashLight, pal.dirtDark]),
      ballast: ramp([pal.gravel, pal.stoneDark, pal.stoneDark]),
    };
    this.soft = {
      deep: { base: rgb(pal.water), specks: [[rgb(pal.waterDeep), 0.055]] },
      shallow: { base: rgb(pal.shallow), specks: [[rgb(pal.stoneDark), 0.016], [rgb(pal.silt), 0.063]] },
      ice: { base: rgb(PAL.ice), specks: [[rgb(PAL.iceDark), 0.04]] },
      thinIce: { base: rgb(PAL.thinIce), specks: [[rgb(PAL.iceDark), 0.055]] },
      // Under the light a wood's floor is flecked with earth and roots and no shade, as its lit tile is (render/lit/terrain/woods.ts).
      forest: { base: rgb(pal.grassDark), specks: lit ? [[rgb(pal.trunk), 0.023], [rgb(pal.dirt), 0.054]] : [[rgb(pal.trunk), 0.023], [rgb(pal.canopyShadow), 0.14]] },
      hedge: { base: rgb(pal.grassDark), specks: lit ? [[rgb(pal.dirt), 0.023]] : [[rgb(pal.dirt), 0.023], [rgb(pal.canopyShadow), 0.117]] },
    };
    this.ruts = rutsNear(seed, look, ci, cols, tile, src.rows);
    this.verge = look.verge
      ? { look: look.verge, near: ramp(look.verge.near), far: ramp(look.verge.far), nearEdge: new Grid(seed, SALT.vergeNear, VERGE.spacing, 0, v0, W, H), farEdge: new Grid(seed, SALT.vergeFar, VERGE.spacing, 0, v0, W, H) }
      : null;
  }

  /**
   * The river green at a point (`px`, `py` in its tile's pixels; `x`, `v` the world pixel) of open
   * ground, given the water's shore tiles near it (`bx`, `by`: their boxes in the same pixels); null
   * where it is sand.
   */
  private green(px: number, py: number, x: number, v: number, bx: readonly number[], by: readonly number[]): RampRgb | null {
    const g = this.verge!;
    let d = Infinity;
    for (let i = 0; i < bx.length; i++) d = Math.min(d, distToTile(px, py, bx[i]!, by[i]!, this.tile, 0));
    const rag = (this.wobble.at(x, v) - 0.5) * VERGE.ragged;
    if (d + rag - (g.nearEdge.at(x, v) - 0.5) * 2 * VERGE.swing < VERGE.near) return g.near;
    if (d + rag - (g.farEdge.at(x, v) - 0.5) * 2 * VERGE.swing < VERGE.far) return g.far;
    return null;
  }

  /** Paint local tile column `lc` (0 = the chunk's first, at the bottom). */
  paintColumn(lc: number): void {
    const { src, tile, pixels: out, width: W } = this;
    const seed = src.seed;
    const fleckSeed = seed ^ SALT.fleck;
    const col = this.firstCol + lc;
    const ty = (this.cols - 1 - lc) * tile;
    const vTop = this.v0 + this.height;
    const put = (x: number, y: number, c: Rgb): void => {
      const k = (y * W + x) * 4;
      out[k] = c[0];
      out[k + 1] = c[1];
      out[k + 2] = c[2];
      out[k + 3] = 255;
    };
    const at = (c: number, r: number): Tile | undefined => src.tile(c, r);
    // The 3×3 tiles round each one (index (dc + 1) * 3 + dr + 1; dc +1 is the tile ahead, above):
    // what the ground layer paints there, its rounded corners, and the fringe it spills.
    const nbBase: (SoftClass | null)[] = new Array(9);
    const nbCorners: Corners[] = new Array(9);
    // Tiles spilling onto this one: their boxes in its pixels, rounded corners, and fringe; and the
    // water or woods filling a rounded corner of an open tile round it (its center and that corner).
    const sx: number[] = [];
    const sy: number[] = [];
    const smask: number[] = [];
    const skey: FringeKey[] = [];
    const fx: number[] = [];
    const fy: number[] = [];
    const fkey: FringeKey[] = [];
    const fk: number[] = [];
    // Under the light, how high the ground stands at a point (`px`, `py`) of this tile, `extra` over
    // open ground besides its fringes. Each spilling tile's part in it: how far it reaches, how much
    // it raises the ground there (0 for a bank or a flat fringe), how far out a bank lies level with
    // what it falls to, and its foot (the water's, the ice's, or a wadi's bed; a filled corner's too).
    // A bank to the painted water lies level with it as far out as the shoreline can wander
    // (`SHORE.max`) and rises past that, so wherever the ragged waterline falls, water meets ground
    // at its own height.
    const heights = this.heights;
    const sreach: number[] | null = heights && [];
    const srise: number[] | null = heights && [];
    const sflat: number[] | null = heights && [];
    const sfoot: number[] | null = heights && [];
    const ffoot: number[] | null = heights && [];
    // The banks near a point: how far up each one's slope it is (0 at its foot, 1 at its top), and its foot.
    const up = heights && new Float64Array(16);
    const foot = heights && new Float64Array(16);
    const relief = heights && ((px: number, py: number, extra: number): number => {
      let rise = extra;
      let banks = 0;
      for (let i = 0; i < sx.length; i++) {
        const reach = sreach![i]!;
        // Past its reach from the tile's square (its rounding only takes it further), it has nothing here.
        if (!reach || Math.max(sx[i]! - px, px - sx[i]! - tile, sy[i]! - py, py - sy[i]! - tile) >= reach) continue;
        const dist = distToTile(px, py, sx[i]!, sy[i]!, tile, smask[i]!);
        const r = srise![i]!;
        if (r) {
          const d = dist / reach;
          if (d < 1) rise = Math.max(rise, r * (1 - smooth(d)));
        } else {
          const d = (dist - sflat![i]!) / FRINGE_WIDTH.bank;
          if (d < 1) {
            up![banks] = smooth(d);
            foot![banks++] = sfoot![i]!;
          }
        }
      }
      for (let i = 0; i < fx.length; i++) {
        const qx = px - fx[i]!;
        const qy = py - fy[i]!;
        if (fkey[i] !== 'bank' || Math.abs(qx) > tile / 2 || Math.abs(qy) > tile / 2 || ((qx > 0 ? 1 : 0) | (qy > 0 ? 2 : 0)) !== fk[i]) continue;
        // Water filling a corner wanders as the water does; ice there is still.
        const d = (Math.max(0, ROUND - Math.sqrt(qx * qx + qy * qy)) - (ffoot![i] === 0 ? SHORE.max : 0)) / FRINGE_WIDTH.bank;
        if (d < 1) {
          up![banks] = smooth(d);
          foot![banks++] = ffoot![i]!;
        }
      }
      const full = LEVEL.open + rise;
      let h = full;
      for (let i = 0; i < banks; i++) h = Math.min(h, foot![i]! + (full - foot![i]!) * up![i]!);
      return h;
    });
    for (let row = 0; row < src.rows; row++) {
      const tx = row * tile;
      const here = src.tile(col, row);
      const open = paints(here) === 'ground';
      sx.length = sy.length = smask.length = skey.length = 0;
      fx.length = fy.length = fkey.length = fk.length = 0;
      if (heights) sreach!.length = srise!.length = sflat!.length = sfoot!.length = ffoot!.length = 0;
      let wet = false;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          const i = (dc + 1) * 3 + dr + 1;
          const n = src.tile(col + dc, row + dr);
          const corners = cornersOf(at, col + dc, row + dr);
          const base = paints(n);
          nbBase[i] = base;
          nbCorners[i] = corners;
          if (base === 'deep' || base === 'shallow' || corners.other.some((o) => o === 'deep' || o === 'shallow')) wet = true;
          const f = fringeOf(n);
          if (f && !(dc === 0 && dr === 0 && open)) {
            sx.push(dr * tile);
            sy.push(-dc * tile);
            smask.push(corners.mask);
            skey.push(f);
            if (heights) {
              const bank = f === 'bank';
              const flat = bank && (base === 'deep' || base === 'shallow') ? SHORE.max : 0;
              srise!.push(RISE[f] ?? 0);
              // A bridge over a rail cutting has no bank (a fringe of no reach lies flat); its ends meet the street as it is.
              sreach!.push(n!.under === 'cutting' ? 0 : bank ? FRINGE_WIDTH.bank + flat : RISE[f] ? FRINGE_WIDTH[f] : 0);
              sflat!.push(flat);
              sfoot!.push(bank ? basinOf(n!) : 0);
            }
          }
          if (base === 'ground' && corners.mask) {
            for (let k = 0; k < 4; k++) {
              const o = corners.other[k];
              if (!o || o === 'ground') continue;
              fx.push(dr * tile + tile / 2);
              fy.push(-dc * tile + tile / 2);
              fkey.push(FILL_FRINGE[o]);
              fk.push(k);
              ffoot?.push(FILL_LEVEL[o]);
            }
          }
        }
      }
      const own = nbCorners[4]!;
      const spills = skey.length;
      // Under the light, a rail cutting's ground (render/views/cuttingPieces.ts): under its floor, a bridge over
      // it, and its crossing's middle, the lowest there is; under the crossing in the band's outer columns (its
      // road on a shoulder, its rail on a track at a district's end), a ramp from the street's ground at the
      // cutting's outer edge to that at its inner, with no step.
      const cutCol = this.cut && here ? this.cut(col) : null;
      const cutAt: 'floor' | 'lo' | 'hi' | null = !cutCol ? null : cutCol.edge && here!.mat !== 'cutting' && here!.under !== 'cutting' ? cutCol.edge : 'floor';
      // The river green: on open ground, the boxes of the water's tiles within reach that face the land
      // (the nearest water to any point of land is on one of those).
      const vx: number[] = [];
      const vy: number[] = [];
      if (this.verge && open) {
        // Water, shallows, and a bridge over them (not thin ice, which the painter paints as water under it).
        const wetAt = (c: number, r: number): boolean => {
          const k = softClass(src.tile(c, r));
          return k === 'deep' || k === 'shallow';
        };
        const R = VERGE.reach;
        for (let dc = -R; dc <= R; dc++) {
          for (let dr = -R; dr <= R; dr++) {
            const [c, r] = [col + dc, row + dr];
            if (!wetAt(c, r) || (wetAt(c + 1, r) && wetAt(c - 1, r) && wetAt(c, r + 1) && wetAt(c, r - 1))) continue;
            vx.push(dr * tile);
            vy.push(-dc * tile);
          }
        }
      }
      // A dune or a drift: its ridges, fading toward any side where the patch ends.
      const drift = here ? DRIFTS[here.mat] : undefined;
      // Under the light, how a dune or a drift rises in this look; at its edge, as high as the fringe it spills.
      const heap = heights && drift ? { ...DRIFT[here!.mat as 'dune' | 'snowdrift'], ...DRIFT.byLook[this.look.id as keyof typeof DRIFT.byLook], lip: RISE[FRINGE_OF[here!.mat]!] ?? 0 } : null;
      const edc: number[] = [];
      const edr: number[] = [];
      if (drift) {
        for (let dc = -1; dc <= 1; dc++) {
          for (let dr = -1; dr <= 1; dr++) {
            if ((dc !== 0 || dr !== 0) && src.tile(col + dc, row + dr)?.mat !== here!.mat) {
              edc.push(dc);
              edr.push(dr);
            }
          }
        }
      }

      for (let yi = 0; yi < tile; yi++) {
        const y = ty + yi;
        const v = vTop - 1 - y;
        for (let xi = 0; xi < tile; xi++) {
          const x = tx + xi;
          const b = BAYER[((y & 3) << 2) | (x & 3)]! - 0.5;
          const h = fleck(fleckSeed, x, v);
          // What shows here: the tile's own ground or water, or in a rounded corner what's round it.
          const cut = cutCorner(own.mask, xi, yi, tile);
          let shows = cut < 0 ? nbBase[4]! : own.other[cut]!;
          // Shorelines wander: near water, ground and water are read a few pixels off (a slow noise
          // displacing where each pixel looks), so the waterline and its bank are ragged together.
          let lx = xi;
          let ly = yi;
          if (wet && (shows === 'ground' || shows === 'deep' || shows === 'shallow')) {
            const wx = xi + Math.max(-SHORE.max, Math.min(SHORE.max, Math.round((this.shoreU.at(x, v) - 0.5) * 2 * SHORE.amp)));
            const wy = yi + Math.max(-SHORE.max, Math.min(SHORE.max, Math.round((this.shoreV.at(x, v) - 0.5) * 2 * SHORE.amp)));
            const ox = Math.floor(wx / tile);
            const oy = Math.floor(wy / tile);
            const i = (1 - oy) * 3 + ox + 1;
            const c2 = cutCorner(nbCorners[i]!.mask, wx - ox * tile, wy - oy * tile, tile);
            const there = c2 < 0 ? nbBase[i]! : nbCorners[i]!.other[c2]!;
            if (there === 'ground' || there === 'deep' || there === 'shallow') {
              shows = there;
              lx = wx;
              ly = wy;
            }
          }
          if (shows && shows !== 'ground') {
            const sp = this.soft[shows];
            let c = sp.base;
            for (const [color, upTo] of sp.specks) {
              if (h < upTo) {
                c = color;
                break;
              }
            }
            put(x, y, c);
            if (heights) heights[y * W + x] = shows === 'forest' || shows === 'hedge' ? relief!(xi + 0.5, yi + 0.5, 0) : FILL_LEVEL[shows];
            continue;
          }
          let r: RampRgb | null = !shows && drift?.fill ? this.fringes[drift.ramp] : null;

          // Fringe: the nearest spilling shape (a tile, rounded where it is, or the water or woods
          // filling a rounded corner), solid out to a ragged edge.
          if (shows && (sx.length || fx.length)) {
            let best = Infinity;
            let key: FringeKey = skey[0] ?? fkey[0]!;
            const px = lx + 0.5;
            const py = ly + 0.5;
            for (let i = 0; i < sx.length; i++) {
              const d = distToTile(px, py, sx[i]!, sy[i]!, tile, smask[i]!) / FRINGE_WIDTH[skey[i]!];
              if (d < best) {
                best = d;
                key = skey[i]!;
              }
            }
            for (let i = 0; i < fx.length; i++) {
              const qx = px - fx[i]!;
              const qy = py - fy[i]!;
              if (Math.abs(qx) > tile / 2 || Math.abs(qy) > tile / 2 || ((qx > 0 ? 1 : 0) | (qy > 0 ? 2 : 0)) !== fk[i]) continue;
              const d = Math.max(0, ROUND - Math.sqrt(qx * qx + qy * qy)) / FRINGE_WIDTH[fkey[i]!];
              if (d < best) {
                best = d;
                key = fkey[i]!;
              }
            }
            if (best < 1.4) {
              const d = best + (this.wobble.at(x, v) - 0.5) * 0.66;
              if (d < FRINGE_EDGE) r = this.fringes[key];
            }
          }
          if (!r && vx.length && shows === 'ground') r = this.green(xi + 0.5, yi + 0.5, x, v, vx, vy);
          if (!r) {
            if (this.bare.at(x, v) + b * DITHER > this.bareAt) r = this.bareRamp;
            else {
              const n = this.tone.at(x, v) + b * DITHER;
              r = this.tones[n < TONE_LOW ? 1 : n > TONE_HIGH ? 2 : 0]!;
            }
          }
          let c = h < FLECK.light ? r[1] : h < FLECK.dark ? r[2] : r[0];
          let heaped = 0;
          if (drift && !shows) {
            let edge = Infinity;
            for (let i = 0; i < edc.length; i++) {
              const dx = edr[i]! < 0 ? xi + 0.5 : edr[i]! > 0 ? tile - xi - 0.5 : 0;
              const dy = edc[i]! > 0 ? yi + 0.5 : edc[i]! < 0 ? tile - yi - 0.5 : 0;
              edge = Math.min(edge, Math.sqrt(dx * dx + dy * dy));
            }
            if (heap) {
              // The patch's rise, and on it the ridges the old colours painted: up the windward slope
              // to the crest, down the slip face, both dying away smoothly toward the patch's edge.
              const bend = this.ridge.at(x, v);
              const along = ((x - v) * Math.SQRT1_2) / RIDGE.wavelength + (bend - 0.5) * 2 * RIDGE.warp;
              // How many waves a pixel there are here: where the bending crowds the ridges they are lower, as crowded ridges are.
              const waves = Math.hypot(Math.SQRT1_2 / RIDGE.wavelength + (this.ridge.at(x + 1, v) - bend) * 2 * RIDGE.warp, -Math.SQRT1_2 / RIDGE.wavelength + (this.ridge.at(x, v + 1) - bend) * 2 * RIDGE.warp);
              const high = heap.ridge * Math.min(1, 1 / (waves * RIDGE.wavelength));
              heaped = heap.lip + (heap.base - heap.lip) * smooth(edge / DRIFT.fade) + high * ridgeRise(along, DRIFT.round * waves) * smooth(edge / RIDGE.fade);
            } else if (b + 0.5 < edge / RIDGE.fade) {
              // How far along the wind this pixel is, in wavelengths: the windward slope climbs to
              // a crest (lit more and more, then solid), and the slip face past it is in shade.
              const along = ((x - v) * Math.SQRT1_2) / RIDGE.wavelength + (this.ridge.at(x, v) - 0.5) * 2 * RIDGE.warp;
              const phase = along - Math.floor(along);
              const tones = this.fringes[drift.ramp];
              if (phase > 0.82) c = tones[2];
              else if (phase > 0.7 || (phase > 0.45 && b + 0.5 < (phase - 0.45) * 3)) c = tones[1];
            }
          }
          if (heights) heights[y * W + x] = !cutAt ? relief!(xi + 0.5, yi + 0.5, heaped) : cutAt === 'floor' ? 0 : relief!(xi + 0.5, yi + 0.5, heaped) * (1 - smooth((cutAt === 'lo' ? tile - yi - 0.5 : yi + 0.5) / tile));
          const k = (y * W + x) * 4;
          out[k] = c[0];
          out[k + 1] = c[1];
          out[k + 2] = c[2];
          out[k + 3] = 255;
        }
      }

      if (!open) continue;
      if (this.ruts.length && !wet) {
        if (heights) dipRuts(heights, W, tx, ty, tile, vTop, this.ruts);
        else shadeRuts(out, W, tx, ty, tile, vTop, this.ruts, seed);
      }
      if (!spills && !own.mask) {
        // A tile whose middle is in the river green grows the green's decals, in its colours.
        const g = vx.length ? this.green(tile / 2, tile / 2, tx + tile / 2, vTop - 1 - ty - tile / 2, vx, vy) : null;
        const look = g ? { ...this.look, decalDensity: this.verge!.look.decalDensity, decals: this.verge!.look.decals } : this.look;
        stampDecal(seed, look, this.pal, col, row, tx, ty, tile, this.decalField, g ? [g, g, g] : this.tones, this.tone, put, heights && ((x, y, z) => (heights[y * W + x]! += z)));
      }
    }
  }
}

/** Paint a whole chunk at once (see `GroundPainter`). */
export function paintGround(src: GroundSource, look: Look, pal: Pal, ci: number, cols: number, tile: number): Uint8ClampedArray {
  const p = new GroundPainter(src, look, pal, ci, cols, tile);
  for (let lc = 0; lc < cols; lc++) p.paintColumn(lc);
  return p.pixels;
}

/**
 * The bare-noise level above which ground is bare, for a cover fraction. Two blended octaves of
 * smoothed value noise bunch up around 0.5, so a straight `1 - cover` would leave almost none.
 */
function bareThreshold(cover: number): number {
  if (cover <= 0) return Infinity;
  // Measured quantiles of the blend (tests/render/ground.test.ts checks the cover lands near them).
  const q: readonly [number, number][] = [
    [0, 1],
    [0.02, 0.813],
    [0.05, 0.761],
    [0.1, 0.711],
    [0.15, 0.674],
    [0.2, 0.643],
    [0.3, 0.591],
    [0.5, 0.501],
  ];
  for (let i = 1; i < q.length; i++) {
    const [c1, t1] = q[i]!;
    if (cover <= c1) {
      const [c0, t0] = q[i - 1]!;
      return t0 + ((cover - c0) / (c1 - c0)) * (t1 - t0);
    }
  }
  return 0.5;
}

interface Rut {
  vs: number;
  ve: number;
  u0: number;
  amp: number;
  wave: number;
  phase: number;
}

/** Old tank ruts that may cross chunk `ci`: each stretch of `RUTS.chunks` chunks may hold one. */
function rutsNear(seed: number, look: Look, ci: number, cols: number, tile: number, rows: number): Rut[] {
  const span = RUTS.chunks * cols * tile;
  const out: Rut[] = [];
  const s1 = Math.floor(ci / RUTS.chunks);
  for (let s = s1 - 1; s <= s1; s++) {
    const rng = new Rng(hashSeed(seed, SALT.ruts, s));
    if (rng.next() >= look.ruts) continue;
    const vs = s * span + rng.range(0, cols * tile);
    out.push({
      vs,
      ve: vs + rng.range(1.2, 2.6) * cols * tile,
      u0: rng.range(3 * tile, (rows - 3) * tile),
      amp: rng.range(1, 4) * tile,
      wave: rng.range(40, 90),
      phase: rng.range(0, Math.PI * 2),
    });
  }
  return out;
}

/** Darken the ruts' pixels inside one tile. `vTop` is the world v just above the chunk's top row. */
function shadeRuts(out: Uint8ClampedArray, W: number, tx: number, ty: number, tile: number, vTop: number, ruts: Rut[], seed: number): void {
  for (let yi = 0; yi < tile; yi++) {
    const y = ty + yi;
    const v = vTop - 1 - y;
    for (const r of ruts) {
      if (v < r.vs || v > r.ve) continue;
      const c = r.u0 + r.amp * Math.sin((v - r.vs) / r.wave + r.phase);
      // Fade in and out at the ends: more and more gaps.
      const end = Math.min(v - r.vs, r.ve - v) / RUTS.taper;
      for (const side of [-1, 1]) {
        const x0 = Math.round(c + side * RUTS.half);
        for (let x = x0; x < x0 + 2; x++) {
          if (x < tx || x >= tx + tile) continue;
          const h = fleck(seed ^ SALT.ruts, x, v);
          if (h < RUTS.gaps || h > Math.min(1, end)) continue;
          const k = (y * W + x) * 4;
          out[k] = out[k]! * RUTS.shade;
          out[k + 1] = out[k + 1]! * RUTS.shade;
          out[k + 2] = out[k + 2]! * RUTS.shade;
        }
      }
    }
  }
}

/**
 * How high a ridge stands, 0 to 1, `along` wavelengths down the wind, as its mean over `half`
 * wavelengths either side: a straight climb to the crest and a straight fall past it, averaged, so
 * the crest and the foot are rounded by the width of a pixel.
 */
function ridgeRise(along: number, half: number): number {
  const c = DRIFT.crest;
  /** The area under one wave up to `p` (0 to 1) of the way along it, and under every whole wave before. */
  const area = (t: number): number => {
    const n = Math.floor(t);
    const p = t - n;
    return n / 2 + (p < c ? (p * p) / (2 * c) : c / 2 + (1 - c) / 2 - ((1 - p) * (1 - p)) / (2 * (1 - c)));
  };
  const h = Math.min(Math.max(half, 1e-3), 0.5);
  return (area(along + h) - area(along - h)) / (2 * h);
}

/**
 * The ruts `shadeRuts` darkens, as troughs in the heights of one tile: each `RUT.depth` below the
 * ground round it along its middle, shallowing to nothing `RUT.half` px to either side and toward the
 * rut's ends, with no gaps (the darkening's are speckle, not shape). Where two cross, the deeper;
 * where the ground falls toward water, shallower with it.
 */
function dipRuts(heights: Float32Array, W: number, tx: number, ty: number, tile: number, vTop: number, ruts: Rut[]): void {
  const dip = new Float32Array(tile);
  for (let yi = 0; yi < tile; yi++) {
    const y = ty + yi;
    const v = vTop - 1 - y;
    dip.fill(0);
    for (const r of ruts) {
      if (v < r.vs || v > r.ve) continue;
      const c = r.u0 + r.amp * Math.sin((v - r.vs) / r.wave + r.phase);
      const deep = RUT.depth * Math.min(1, Math.min(v - r.vs, r.ve - v) / RUTS.taper);
      for (const side of [-1, 1]) {
        // The darkened pair of pixels starts at the rounded place: the trough's middle is between them.
        const mid = c + side * RUTS.half + 1;
        for (let x = Math.max(tx, Math.floor(mid - RUT.half)); x < Math.min(tx + tile, Math.ceil(mid + RUT.half)); x++) {
          const d = (x + 0.5 - mid) / RUT.half;
          if (d * d < 1) dip[x - tx] = Math.max(dip[x - tx]!, deep * (1 - d * d));
        }
      }
    }
    // Shallower where the ground falls toward water, so a rut never cuts below it.
    for (let xi = 0; xi < tile; xi++) {
      const h = heights[y * W + tx + xi]!;
      heights[y * W + tx + xi] = h - dip[xi]! * Math.min(1, h / LEVEL.open);
    }
  }
}

/** A color pulled `k` of the way to near-black soot. */
function soot(c: Rgb, k: number): Rgb {
  const to = (v: number, s: number): number => Math.round(v + (s - v) * k);
  return [to(c[0], 22), to(c[1], 20), to(c[2], 18)];
}

/**
 * How high a decal's letter stands under the light, in the stamp's middle and at its edge (where a
 * pixel of it beside it is not the same thing): stones and shrubs, and grass tufts a little.
 */
const STAND: Readonly<Record<string, readonly [number, number]>> = {
  s: [groundDecals.stone, groundDecals.stoneEdge],
  c: [groundDecals.shrub, groundDecals.shrubEdge],
  L: [groundDecals.tuft, groundDecals.tuft],
  D: [groundDecals.tuft, groundDecals.tuft],
};

/** A stamp's letter under the light ('.' off its edge). */
function litLetter(stamp: readonly string[], i: number, j: number): string {
  const l = stamp[j]?.[i] ?? '.';
  return LIT_STAMP[l] ?? l;
}

/**
 * Maybe stamp a decal on an open tile clear of any fringe, clustered by the decal noise. With `lift`
 * (under the light) the stamp's painted light is left out (`LIT_STAMP`) and what stands is lifted.
 */
function stampDecal(
  seed: number,
  look: Look,
  pal: Pal,
  col: number,
  row: number,
  tx: number,
  ty: number,
  tile: number,
  field: Grid,
  tones: RampRgb[],
  tone: Fbm,
  put: (x: number, y: number, c: Rgb) => void,
  lift: ((x: number, y: number, z: number) => void) | null,
): void {
  const rng = new Rng(hashSeed(seed, SALT.decal, col, row));
  const u = tx + tile / 2;
  const v = col * tile + tile / 2;
  const chance = look.decalDensity * (0.2 + 1.6 * field.at(u, v));
  if (rng.next() >= chance) return;
  const weights = DECAL_KINDS.map((k) => look.decals[k] ?? 0);
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return;
  let roll = rng.next() * total;
  let kind = DECAL_KINDS[0]!;
  for (let i = 0; i < weights.length; i++) {
    roll -= weights[i]!;
    if (roll < 0) {
      kind = DECAL_KINDS[i]!;
      break;
    }
  }
  const stamp = rng.pick(STAMPS[kind]);
  const sh = stamp.length;
  const sw = stamp[0]!.length;
  const ox = tx + rng.int(1, tile - sw - 1);
  const oy = ty + rng.int(1, tile - sh - 1);
  // The tone under the stamp's middle sets its L/D colors.
  const n = tone.at(u, v);
  const t = tones[n < TONE_LOW ? 1 : n > TONE_HIGH ? 2 : 0]!;
  const accents = look.accents.map(rgb);
  const a = rng.pick(accents);
  const bAcc = rng.pick(accents);
  const colors: Record<string, Rgb> = {
    L: t[1],
    D: t[2],
    A: a,
    B: bAcc,
    s: rgb(pal.stone),
    h: rgb(pal.stoneHi),
    k: rgb(pal.stoneDark),
    d: rgb(pal.dirt),
    e: rgb(pal.dirtDark),
    c: rgb(pal.canopy),
    C: rgb(pal.canopyLight),
    x: rgb(pal.canopyShadow),
    z: soot(t[2], 0.5),
    Z: soot(t[2], 0.85),
  };
  for (let j = 0; j < sh; j++) {
    const line = stamp[j]!;
    for (let i = 0; i < sw; i++) {
      const l = lift ? litLetter(stamp, i, j) : line[i]!;
      const c = colors[l];
      if (!c) continue;
      put(ox + i, oy + j, c);
      const stand = lift && STAND[l];
      if (stand) lift(ox + i, oy + j, [litLetter(stamp, i - 1, j), litLetter(stamp, i + 1, j), litLetter(stamp, i, j - 1), litLetter(stamp, i, j + 1)].every((n) => n === l) ? stand[0] : stand[1]);
    }
  }
}
