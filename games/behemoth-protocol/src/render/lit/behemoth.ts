import { Rng } from '../../sim/rng';
import { BH, MOUNT_ART, THROWN, TURRET_BARREL } from '../oldPictures/placeholder';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { MOUNTS } from './mounts';
import { derive, dome, inset, paint, rgbaOf, type LitPainter, type LitPicture, type Rgba } from './picture';
import type { Entry, LitFamily } from './family';
import { compositePlates, type HullPlates, type SidePiece } from './hulls/kinds';
import { wearSheet } from './hulls/shared';

/**
 * The Class II and the hull parts every hull shares as lit pictures (SPEC §11.5): the hull and the
 * plates cut from it, their wear, the tread pods (built in and outboard) and their wrecks, the track
 * thrown and shed, the three turrets, every main gun's barrel, every weapon mount (render/lit/mounts.ts),
 * and each one's charred stub and heat mask, derived from the new pictures as the old art derives
 * them from its own (render/oldPictures/placeholder.ts `makeStatusArt`, render/hulls/class2.ts). One gunmetal for
 * all the steel (`steelMid`), the outline kept, and every facet, ridge, and chamfer a height. Each
 * stands as on the Class II's deck; another hull's view rides them by its deck's difference
 * (render/hulls/gunRig.ts).
 */

const H = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

/** Burnt metal, darkest to lightest (as the old art's stubs and scorch: render/oldPictures/placeholder.ts `CHAR`). */
const CHAR = ['#0c0a09', '#1d1916', '#2b2521', '#3d342e'] as const;

// ── The hull and its plates ──────────────────────────────────────────────────────────────────

const HULL_CY = BH.hull.h / 2;
/** Half the hull's width at x (texture px), as the old art's: a rounded rear and a wedge prow from x 40. */
const hullHalf = (x: number) => (x < 3 ? HULL_CY - (3 - x) * 1.5 : x > 40 ? HULL_CY - (x - 40) * 0.55 : HULL_CY);
const hullInside = (x: number, y: number) => Math.abs(y + 0.5 - HULL_CY) <= hullHalf(x + 0.5);
/** A chevron seam's x at row y, from its x at the spine. */
const seamX = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - HULL_CY) * 0.7);

/** The deck: a ridge along the spine falling to the edges, and the whole of it falling along the prow's wedge to its tip. */
function deckZ(x: number, y: number): number {
  const across = Math.min(1, Math.abs(y + 0.5 - HULL_CY) / Math.max(1, hullHalf(x + 0.5)));
  const ridge = H.deck + (H.spine - H.deck) * (1 - across);
  const wedge = x > 40 ? (x - 40) / (BH.hull.w - 41) : 0;
  return ridge + (H.prow - ridge) * wedge;
}

function hull(): LitPicture {
  const { w, h } = BH.hull;
  const cy = HULL_CY;
  return paint(w, h, (p) => {
    p.shape(hullInside, STEEL, deckZ, PAL.outline);
    const inner = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= hullHalf(x + 0.5) - 1;
    // Chevron facet seams pointing forward: grooves.
    for (const x0 of BH.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamX(x0, y);
        if (!inner(x, y) || Math.abs(y + 0.5 - cy) < 1.5) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, deckZ(x, y) - H.seam);
      }
    }
    // The reactor's housing, sunk in the deck (its glow is a sprite of its own), and heat-sink fins.
    p.disc(9, cy, 5.5, PAL.outline, deckZ);
    p.disc(9, cy, 4.5, PAL.steelDark, (x, y) => deckZ(x, y) - H.reactorWell);
    for (let x = 3; x < 16; x += 2) {
      p.rect(x, 2, 1, 3, PAL.steelDark, (i, j) => deckZ(i, j) + H.fin);
      p.rect(x, h - 5, 1, 3, PAL.steelDark, (i, j) => deckZ(i, j) + H.fin);
    }
    // Power conduits running forward from the reactor.
    for (let x = 16; x < 44; x++) {
      if (x % 6 === 5) continue;
      p.mark(x, 6, PAL.glowDim);
      p.mark(x, h - 7, PAL.glowDim);
    }
    // Sensor pods on the prow's shoulders: domes, each with its eye.
    for (const y of [5, h - 6]) {
      const pod = (x: number, j: number) => deckZ(x, j) + H.pod * dome(1 - Math.hypot(x + 0.5 - 46, j + 0.5 - (y + 0.5)) / 2);
      p.disc(46, y + 0.5, 2, PAL.outline, pod);
      p.disc(46, y + 0.5, 1.3, PAL.steelDark, pod);
      p.mark(47, y, PAL.glow);
    }
  });
}

/** The Class II's three plates, cut from its hull along the chevron seams, and their wear (render/lit/hulls/kinds.ts). */
export function behemothPlates(): HullPlates {
  const { w, h } = BH.hull;
  const body = hull();
  const front = (x: number, y: number) => x > seamX(BH.seams[2], y);
  const rear = (x: number, y: number) => x < seamX(BH.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < HULL_CY;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && body.rgba[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seamX(BH.seams[2], y) + 1;
  return {
    prefix: 'bh',
    body,
    surface: deckZ,
    brick: [3, 2],
    plates: [
      { arc: 'frontLeft', keep: (x, y) => front(x, y) && leftHalf(y), wear: [(x, y) => frontFace(x, y) && leftHalf(y), 3, 31] },
      { arc: 'frontRight', keep: (x, y) => front(x, y) && !leftHalf(y), wear: [(x, y) => frontFace(x, y) && !leftHalf(y), 3, 34] },
      { arc: 'rear', keep: rear, wear: [(x, y) => face(x, y) && x < seamX(BH.seams[0], y) - 1, 3, 32] },
    ],
    ...podSides(),
  };
}

function hullParts(): Entry[] {
  const plates = behemothPlates();
  return [['bh_hull', plates.body], ...compositePlates(plates)];
}

// ── The tread pods ───────────────────────────────────────────────────────────────────────────

/** How a tread pod stands: its track's top run and a link's bar proud of it, and the skirt. The Class II's are `HEIGHTS.behemoth`'s; the Dreadnought hands its own group, the trailer its own track. */
export interface PodHeights {
  readonly track: number;
  readonly link: number;
  readonly skirt: number;
}

/**
 * How a wrecked pod's broken parts stand: the first link hanging off the break (its outline 0.5 under
 * it) and how much lower each next one hangs; a bare road wheel's rim and how far its middle rises;
 * the stripped idler.
 */
export interface PodWreckHeights {
  readonly hang: number;
  readonly hangStep: number;
  readonly wheel: number;
  readonly wheelRise: number;
  readonly idler: number;
}

/**
 * The Class II's. Kept here, not in render/lit/heights/behemoth.ts: views outside the light import
 * that file, so every number in it (in any group) ships in the game's own bundle without `?light`.
 */
const WRECK: PodWreckHeights = { hang: 4, hangStep: 0.5, wheel: 1.5, wheelRise: 2.5, idler: 3.5 };

/** The track's height `e` px in from a pod's end, for a track whose top run is at `top`: it wraps down round the sprocket and the idler. */
const trackZ = (e: number, top: number) => top * (0.55 + 0.45 * Math.min(1, Math.max(0, e - 1) / 3));

/** A link's grouser bar (two pixels in four, running with the frame) standing proud of the track. */
function link(p: LitPainter, f: number, x: number, y0: number, y1: number, z: number, pod: PodHeights): void {
  const phase = (((x - f) % 4) + 4) % 4;
  if (phase < 2) p.rect(x, y0, 1, y1 - y0, PAL.treadLink, z + pod.link);
}

/** The skirt plate over a pod's inner rows, with its panel seams. */
function skirt(p: LitPainter, w: number, h: number, pod: PodHeights): void {
  p.rect(5, 4, w - 10, h - 5, STEEL, pod.skirt);
  for (let x = 16; x < w - 8; x += 12) {
    for (let y = 5; y < h - 2; y++) {
      p.mark(x, y, PAL.steelDark);
      p.lift(x, y, pod.skirt - H.seam);
    }
  }
}

/**
 * One frame of a tread pod `w`×`h` (drawn for the top side, as the old sheet `makeTreadSheet`: the
 * outer rows the track's top run, the inner a skirt, which a pod too narrow for one has none of: the
 * trailer's).
 */
export function treadFrame(f: number, w: number = BH.tread.w, h: number = BH.tread.h, pod: PodHeights = H): LitPicture {
  return paint(w, h, (p) => {
    const z = (x: number) => trackZ(Math.min(x, w - 1 - x), pod.track);
    p.rect(0, 0, w, h, PAL.outline, (x) => z(x) - 1);
    p.rect(1, 1, w - 2, h - 2, PAL.tread, z);
    for (let x = 1; x < w - 1; x++) link(p, f, x, 1, 4, z(x), pod);
    skirt(p, w, h, pod);
    // The links wrap round the sprocket and the idler at each end.
    for (let x = 1; x < 5; x++) link(p, f, x, 4, h - 1, z(x), pod);
    for (let x = w - 5; x < w - 1; x++) link(p, f, x, 4, h - 1, z(x), pod);
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y);
  });
}

/**
 * A wrecked pod `w`×`h` (`<key>_wreck`, as the old `makeTreadWreck`): the track snapped and run off
 * most of the outer edge, bare road wheels with the ground between them, links hanging at the
 * break, the skirt torn open and scorched.
 */
export function treadWreck(w: number, h: number, pod: PodHeights = H, broken: PodWreckHeights = WRECK): LitPicture {
  const rng = new Rng(w * 31 + h);
  const keep = w - 22;
  return paint(w, h, (p) => {
    const z = (x: number) => trackZ(Math.min(x, w - 1 - x), pod.track);
    p.rect(0, 4, w, h - 4, PAL.outline, 2);
    p.rect(keep, 0, w - keep, h, PAL.outline, (x) => z(x) - 1);
    p.rect(keep, 1, w - keep - 1, h - 2, PAL.tread, z);
    for (let x = keep; x < w - 1; x++) link(p, 0, x, 1, 4, z(x), pod);
    for (let x = w - 5; x < w - 1; x++) link(p, 0, x, 4, h - 1, z(x), pod);
    // A few links hanging off the break, lower and lower.
    ([[keep - 1, 2], [keep - 2, 3], [keep - 3, 3], [keep - 4, 4]] as const).forEach(([x, y], i) => {
      p.rect(x, y - 1, 1, 3, PAL.outline, broken.hang - 0.5 - i * broken.hangStep);
      p.px(x, y, PAL.treadLink, broken.hang - i * broken.hangStep);
    });
    // Bare road wheels, seen edge-on from above: round along the pod.
    for (let x = 3; x + 5 < keep - 4; x += 8) {
      const wheel = (i: number) => broken.wheel + broken.wheelRise * dome(1 - Math.abs(i + 0.5 - (x + 2.5)) / 2.5);
      p.rect(x, 0, 5, 5, PAL.outline, (i) => wheel(i) - 0.4);
      p.rect(x + 1, 1, 3, 3, PAL.steelDark, wheel);
    }
    // The rear idler, stripped.
    p.rect(1, 4, 4, h - 5, PAL.steelDark, broken.idler);
    skirt(p, w, h, pod);
    // The skirt torn open near the back: the dark works below show through, the lip bent up.
    const tear = Math.floor(w * 0.3);
    for (let x = tear; x < tear + 9; x++) {
      const deep = Math.min(h - 2, 4 + Math.round(Math.min(x - tear, tear + 8 - x) * 0.9 + rng.next()));
      p.rect(x, 4, 1, deep - 4, PAL.tread, 2);
      p.px(x, deep, STEEL, pod.skirt + 0.7);
    }
    // Scorched.
    p.speckle(rng, 5, 4, w - 10, h - 5, Math.round(w * 0.35), CHAR[1]);
    p.speckle(rng, tear - 4, 4, 17, h - 5, 10, CHAR[2]);
  });
}

/** The Class II's pods, and the Carrier's: each pod's sheet and wreck, the outboard pod's, and the wear on the skirt's rows that show outside a hull. */
function treadParts(): Entry[] {
  const { frames } = BH.tread;
  const { w: ow, h: oh } = BH.outerTread;
  const sheet = Array.from({ length: frames }, (_, f) => treadFrame(f));
  return [
    ['bh_tread', sheet],
    ['bh_tread_wreck', treadWreck(BH.tread.w, BH.tread.h)],
    // Wear on the skirt's rows that show outside a hull (as the old `bh_wear_side`).
    ['bh_wear_side', wearSheet(sheet[0]!, ...SIDE_WEAR)],
    // The outboard pods: the same pod, shorter and narrower, its track at the same height.
    ['bh_tread_outer', Array.from({ length: frames }, (_, f) => treadFrame(f, ow, oh))],
    ['bh_tread_outer_wreck', treadWreck(ow, oh)],
  ];
}

/** Where a flank's wear lies on a pod (the skirt's rows outside the hull), marks a stage, and seed. */
const SIDE_WEAR = [(x: number, y: number) => x >= 6 && x < BH.tread.w - 6 && y >= 4 && y <= 6, 4, 33] as const;

/** A pod's skirt, what armor covers on it (with its seams, and a wreck's torn lip), not the track or the links wrapping its ends. */
export const onSkirt = (pic: LitPicture, x: number, y: number) => x >= 5 && x < pic.w - 5 && y >= 4 && y < pic.h - 1;

/** A tracked hull's pods as side pieces (render/lit/hulls/kinds.ts): every pod and wreck in `parts`, dressed on its skirt, whose surface is at `skirt`. */
export function podPieces(parts: readonly Entry[], skirt: number): SidePiece[] {
  return parts.filter(([key]) => !key.includes('_wear_')).map(([key, pictures]) => ({ key, pictures: pictures as LitPicture | LitPicture[], cover: onSkirt, look: { surface: () => skirt } }));
}

/** The Class II's pods as the side zones it shows (the Carrier's too: it rides on them), and their wear. */
export function podSides(): Pick<HullPlates, 'sides' | 'sideWear'> {
  return {
    sides: podPieces(treadParts(), H.skirt),
    sideWear: [{ key: 'bh_wear_side', w: BH.tread.w, h: BH.tread.h, parts: [{ piece: 'bh_tread', x: 0, wear: SIDE_WEAR }] }],
  };
}

// ── Thrown and shed track ────────────────────────────────────────────────────────────────────

/**
 * A length of track lying loose on the ground along each of `runs` (polylines; the gaps between them
 * are where it broke), as the old `paintChain`: an outlined band of links with a link's bar across
 * it every few pixels standing proud, and single links scattered (`loose`).
 */
function chain(w: number, h: number, runs: [number, number][][], loose: [number, number][]): LitPicture {
  const T = H.thrown;
  return paint(w, h, (p) => {
    const samples: {
      x: number;
      y: number;
      nx: number;
      ny: number;
      s: number;
    }[] = [];
    for (const run of runs) {
      let s = 0;
      for (let i = 0; i + 1 < run.length; i++) {
        const [ax, ay] = run[i]!;
        const [bx, by] = run[i + 1]!;
        const len = Math.hypot(bx - ax, by - ay);
        for (let d = 0; d < len; d += 0.25)
          samples.push({
            x: ax + ((bx - ax) * d) / len,
            y: ay + ((by - ay) * d) / len,
            nx: -(by - ay) / len,
            ny: (bx - ax) / len,
            s: s + d,
          });
        s += len;
      }
    }
    const stamp = (x: number, y: number, r: number, color: string, z: number) => {
      for (let dy = -Math.ceil(r); dy <= Math.ceil(r); dy++) for (let dx = -Math.ceil(r); dx <= Math.ceil(r); dx++) if (dx * dx + dy * dy <= r * r) p.px(Math.round(x) + dx, Math.round(y) + dy, color, z);
    };
    for (const q of samples) stamp(q.x, q.y, 2, PAL.outline, T - 0.5);
    for (const [x, y] of loose) p.rect(x - 1, y - 1, 4, 4, PAL.outline, T - 0.5);
    for (const q of samples) stamp(q.x, q.y, 1, PAL.tread, T);
    for (const q of samples) {
      if (Math.floor(q.s) % 4 > 1) continue;
      for (const k of [-1, 0, 1]) p.px(Math.round(q.x + q.nx * k), Math.round(q.y + q.ny * k), PAL.treadLink, T + H.link);
    }
    for (const [x, y] of loose) {
      p.rect(x, y, 2, 2, PAL.tread, T);
      p.px(x, y, PAL.treadLink, T + H.link);
    }
  });
}

/** The track thrown off a stopped hull's wrecked pod (`bh_track_trail_*`, `bh_track_curl_*`), and a section of it shed behind one driving on (`bh_track_laid`), lying on the ground, as the old `makeThrownTrack`. */
function thrownParts(): Entry[] {
  const { trail, curl } = THROWN;
  const T = H.thrown;
  return [
    [
      'bh_track_trail_a',
      chain(trail.w, trail.h, [[[27, 12], [23, 13], [18, 12], [15, 11]], [[13, 10], [9, 9], [6, 8]]], [[3, 7]]),
    ],
    [
      'bh_track_trail_b',
      chain(trail.w, trail.h, [[[27, 12], [24, 13], [20, 13], [17, 11]], [[15, 10], [12, 9], [10, 9]]], [[6, 10]]),
    ],
    [
      'bh_track_curl_a',
      chain(curl.w, curl.h, [[[0, 9], [4, 8], [7, 6], [7, 3]]], []),
    ],
    [
      'bh_track_curl_b',
      chain(curl.w, curl.h, [[[0, 9], [4, 8], [8, 6]]], []),
    ],
    [
      'bh_track_laid',
      paint(4, 5, (p) => {
        p.rect(0, 0, 4, 5, PAL.outline, T - 0.5);
        p.rect(0, 1, 4, 3, PAL.tread, T);
        for (const x of [0, 2]) p.rect(x, 1, 1, 3, PAL.treadLink, T + H.link);
      }),
    ],
  ];
}

// ── The turret and the guns ──────────────────────────────────────────────────────────────────

/** A turret `w`×`h` (the main one; the dorsal ring's and the twin turret are the same shape at their own sizes, as the old `drawTurret`). */
function turret(w: number, h: number): LitPicture {
  const cy = h / 2;
  const nose = w - 9;
  const half = (x: number) => (x < 4 ? cy - 4 + x : x > nose ? cy - (x - nose) * 0.75 : cy);
  const inside = (x: number, y: number) => Math.abs(y + 0.5 - cy) <= half(x + 0.5);
  const d = inset(w, h, inside);
  const z = (x: number, y: number) => H.turretFoot + (H.turretTop - H.turretFoot) * Math.min(1, (d[y * w + x]! - 1) / H.bevel);
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, z, PAL.outline);
    // A facet line across the back, a hatch lid standing on the roof, and the sensor slit.
    for (let y = 3; y < h - 3; y++) {
      p.mark(6, y, PAL.steelDark);
      p.lift(6, y, z(6, y) - H.seam);
    }
    for (let y = 4; y < 6; y++) for (let x = 8; x < 11; x++) p.lift(x, y, z(x, y) + 0.4);
    p.markRect(w - 5, cy - 3, 1, 2, PAL.glow);
    p.markRect(w - 5, cy + 1, 1, 2, PAL.glow);
  });
}

/** The heavy cannon's barrel: a tube with coil rings and a muzzle brake, round across its width, standing out from the turret with open air under it (the user, Dec 20, 2026: "the gun on the main turret should have a gap under its shadow too"). */
function barrel(): LitPicture {
  const { w, h } = BH.barrel;
  const ring = (_x: number, y: number) => H.ring - Math.abs(y + 0.5 - h / 2) * 0.35;
  return paint(w, h, (p) => {
    p.rect(0, 1, w - 2, 4, PAL.outline, H.barrel - 0.6);
    p.rect(0, 2, w - 3, 2, STEEL, H.barrel);
    for (let x = 8; x < w - 6; x += 5) {
      p.rect(x, 0, 2, 6, PAL.outline, ring);
      p.rect(x, 1, 2, 4, STEEL, ring);
    }
    p.rect(w - 4, 0, 4, 6, PAL.outline, ring);
    p.rect(w - 3, 1, 2, 4, PAL.steelDark, ring);
    p.mark(w - 2, 2, PAL.glowDim);
    p.mark(w - 2, 3, PAL.glowDim);
    p.hollow(H.barrelUnder);
  });
}

function charred(c: Rgba): Rgba {
  const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return rgbaOf(CHAR[lum < 30 ? 0 : lum < 75 ? 1 : lum < 130 ? 2 : 3]);
}

/** A burnt-out part (as the old `makeStub`): charred by what it is made of, broken off past `keep`, embers at the break, a share blown away; slumped a little. */
export function stub(src: LitPicture, seed: number, keep = Infinity, holes = 0): LitPicture {
  const rng = new Rng(seed);
  return derive(src, (x, _y, c, z) => {
    if (x >= keep) return null;
    const atBreak = x >= keep - 2;
    if ((atBreak && rng.chance(0.45)) || rng.chance(holes)) return null;
    if (atBreak && rng.chance(0.3)) return [rgbaOf(PAL.ember), z - 0.5];
    return [charred(c), z - 0.5];
  });
}

/** A barrel's heat glow (as the old `makeHeatMask`): its shape in white from `fromX` on, brightest at the muzzle, at the barrel's heights. */
export function heat(src: LitPicture, fromX: number): LitPicture {
  return derive(src, (x, _y, _c, z) => (x < fromX ? null : [[255, 255, 255, Math.round(255 * (0.35 + (0.65 * (x - fromX)) / Math.max(1, src.w - 1 - fromX)))], z]));
}

/** A main gun's tube `rows` deep from `x0` up to `x1`, round across its width (a fat one's middle rows swell), outlined above and below. */
function tube(p: LitPainter, x0: number, x1: number, y0: number, rows: number): void {
  const cy = y0 + rows / 2;
  p.rect(x0, y0 - 1, x1 - x0, rows + 2, PAL.outline, H.barrel - 0.6);
  p.rect(x0, y0, x1 - x0 - 1, rows, STEEL, (_x, y) => H.barrel + (rows > 2 ? H.swell * (1 - Math.abs(y + 0.5 - cy) / (rows / 2)) : 0));
}

/** The heights of a band, a coil, a fin, or a muzzle brake round a tube across a barrel `h` rows deep: the heavy cannon's rings'. */
function ring(h: number): (x: number, y: number) => number {
  return (_x, y) => H.ring - Math.abs(y + 0.5 - h / 2) * 0.35;
}

/**
 * The other main guns' barrels (`TURRET_BARREL`), each the old one's shape (render/oldPictures/placeholder.ts
 * `makeBehemoth`) and each standing out from its turret with open air under it, as the heavy
 * cannon's: every pixel's underside at `barrelUnder`, a pixel of it or more under its top.
 */
const BARRELS: Record<string, (w: number, h: number) => LitPicture> = {
  // The heavy cannon's grown thick, with a fume extractor amidships, reinforcing bands, and a slotted muzzle brake.
  titanCannon: (w, h) =>
    paint(w, h, (p) => {
      tube(p, 0, 28, 2, 4);
      for (const x of [5, 21]) {
        p.rect(x, 1, 2, 6, PAL.outline, ring(h));
        p.rect(x, 2, 2, 4, STEEL, ring(h));
      }
      const extractor = (_x: number, y: number) => H.collar - Math.abs(y + 0.5 - h / 2) * 0.35;
      p.rect(11, 0, 7, 8, PAL.outline, extractor);
      p.rect(12, 1, 5, 6, STEEL, extractor);
      p.rect(26, 0, 6, 8, PAL.outline, ring(h));
      p.rect(27, 1, 4, 6, PAL.steelDark, ring(h));
      p.rect(28, 1, 1, 6, PAL.outline, (x, y) => ring(h)(x, y) - 0.5);
      p.markRect(30, 3, 1, 2, PAL.glowDim);
      p.hollow(H.barrelUnder);
    }),
  // A short, fat tube with a band and a big slotted muzzle brake, the bore dark in it.
  siegeHowitzer: (w, h) =>
    paint(w, h, (p) => {
      tube(p, 0, 17, 2, 4);
      p.rect(6, 1, 2, 6, PAL.steelDark, ring(h));
      p.rect(16, 0, 6, 8, PAL.outline, ring(h));
      p.rect(17, 1, 4, 6, STEEL, ring(h));
      p.rect(18, 1, 1, 6, PAL.outline, (x, y) => ring(h)(x, y) - 0.5);
      p.markRect(20, 3, 1, 2, PAL.steelDark);
      p.hollow(H.barrelUnder);
    }),
  // A slim focusing tube with cooling fins and a glowing lens at the tip.
  heavyLaser: (w, h) =>
    paint(w, h, (p) => {
      tube(p, 0, 26, 2, 2);
      for (const x of [5, 9, 13]) {
        p.rect(x, 0, 2, 6, PAL.outline, ring(h));
        p.rect(x, 1, 1, 4, PAL.steelDark, ring(h));
      }
      p.rect(24, 0, 4, 6, PAL.outline, ring(h));
      p.rect(25, 1, 2, 4, PAL.steelDark, ring(h));
      p.markRect(26, 2, 2, 2, PAL.glow);
      p.mark(27, 2, PAL.glowHot);
      p.hollow(H.barrelUnder);
    }),
  // Two long rails side by side with a gap between, braced by coil clamps, a blue glow between their tips.
  railgun: (w, h) =>
    paint(w, h, (p) => {
      for (const y of [0, 4]) {
        p.rect(0, y, 30, 3, PAL.outline, H.barrel - 0.6);
        p.rect(0, y + 1, 29, 1, STEEL, H.barrel);
      }
      p.rect(0, 3, 26, 1, PAL.steelDark, H.barrel - 0.8);
      for (const x of [4, 11, 18]) {
        p.rect(x, 0, 3, 7, PAL.outline, ring(h));
        p.rect(x + 1, 1, 1, 5, STEEL, ring(h));
      }
      p.rect(26, 3, 4, 1, PAL.glow, H.barrel - 0.5);
      p.mark(29, 3, PAL.glowHot);
      p.hollow(H.barrelUnder);
    }),
  // An insulated emitter ringed with coils, ending in a glowing ball.
  arcProjector: (w, h) =>
    paint(w, h, (p) => {
      tube(p, 0, 19, 3, 2);
      for (const x of [3, 7, 11, 15]) {
        p.rect(x, 0, 2, 8, PAL.outline, ring(h));
        p.rect(x, 1, 1, 6, PAL.amber, ring(h));
      }
      const ball = (x: number, y: number) => H.barrel - 0.5 + (H.collar - H.barrel + 0.5) * dome(1 - Math.hypot(x + 0.5 - 20.5, y + 0.5 - 4) / 3.5);
      p.disc(20.5, 4, 3.5, PAL.outline, ball);
      p.disc(20.5, 4, 2.5, PAL.glowDim, ball);
      p.disc(20.5, 4, 1.4, PAL.glow, ball);
      p.mark(20, 3, PAL.glowHot);
      p.hollow(H.barrelUnder);
    }),
  // The missile lying on its erector: a white body, its warhead and the fins at its back.
  ballisticMissile: (w, h) =>
    paint(w, h, (p) => {
      p.rect(0, 1, 18, 8, PAL.outline, H.barrel - 0.1);
      p.rect(1, 2, 16, 6, PAL.steelDark, H.barrel - 0.1);
      const body = (_x: number, y: number) => H.collar - 0.2 - Math.abs(y + 0.5 - 5) * 0.4;
      p.rect(2, 3, 18, 4, PAL.outline, (x, y) => body(x, y) - 0.4);
      p.rect(2, 4, 15, 2, PAL.tankWhite, body);
      p.rect(17, 3, 4, 4, PAL.outline, (x, y) => body(x, y) - 0.6);
      p.rect(17, 4, 3, 2, PAL.enemy, (x, y) => body(x, y) - 0.2);
      p.px(21, 4, PAL.outline, H.barrel);
      p.px(21, 5, PAL.outline, H.barrel);
      p.rect(2, 2, 2, 6, STEEL, (x, y) => body(x, y) - 0.3);
      p.hollow(H.barrelUnder);
    }),
};

function guns(): Entry[] {
  const out: Entry[] = [];
  const turrets: [string, number, number, number][] = [
    ['bh_turret', BH.turret.w, BH.turret.h, 11],
    ['bh_turret_dorsal', BH.turretDorsal.w, BH.turretDorsal.h, 19],
    ['bh_turret_twin', BH.turretTwin.w, BH.turretTwin.h, 57],
  ];
  for (const [key, w, h, seed] of turrets) {
    const top = turret(w, h);
    out.push([key, top], [`${key}_stub`, stub(top, seed)]);
  }
  Object.entries(TURRET_BARREL).forEach(([id, art], i) => {
    const { key, w, h, stub: keep, heatFrom } = art!;
    const b = id === 'heavyCannon' ? barrel() : BARRELS[id]?.(w, h);
    if (!b) throw new Error(`the main gun ${id} has no lit barrel`);
    out.push([key, b], [`${key}_stub`, stub(b, 12 + i, keep)]);
    // A heat mask that would be empty (the missile does not glow) is not made: the family exempts it.
    if (heatFrom < w) out.push([`${key}_heat`, heat(b, heatFrom)]);
  });
  Object.entries(MOUNT_ART).forEach(([id, art], i) => {
    const draw = MOUNTS[id];
    if (!draw) throw new Error(`the mount ${id} has no lit picture`);
    const m = draw();
    const key = `wpn_${id}`;
    out.push([key, m], [`${key}_stub`, stub(m, 20 + i, art.stubKeep, art.stubHoles)]);
    if (art.heatFrom !== undefined) out.push([`${key}_heat`, heat(m, art.heatFrom)]);
  });
  return out;
}

export function behemothPictures(): Entry[] {
  return [...hullParts(), ...treadParts(), ...thrownParts(), ...guns()];
}

export const FAMILY: LitFamily = {
  id: 'behemoth',
  title: 'The Class II and the shared hull parts',
  pictures: behemothPictures,
  overlays: ['bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear', 'bh_wear_side'],
  pending: [],
  exempt: {
    bh_glow: 'the reactor’s glow: a light, not a surface, drawn as a glow over the light',
    bh_barrel_ballistic_heat: 'never shows: the missile does not glow with heat, and its old mask is empty (its heat starts at the picture’s end)',
  },
};
