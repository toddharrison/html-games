import { CHASSIS } from '../../content/chassis';
import { Rng } from '../../sim/rng';
import { BH, MOUNT_ART, TURRET_BARREL } from '../placeholder';
import { PAL } from '../palette';
import { ARMOR_STAGES } from '../statusFx';
import { HEIGHTS } from './heights';
import { derive, dome, inset, paint, rgbaOf, type LitPainter, type LitPicture, type Rgba } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * The stock Class II as lit pictures (SPEC §11.5): the hull and the plates cut from it, their wear,
 * the tread pods and their wreck, the turret, the stock loadout's barrel and mounts, and each one's
 * charred stub and heat mask, derived from the new pictures as the old art derives them from its
 * own (render/placeholder.ts `makeStatusArt`, render/hulls/class2.ts). One gunmetal for all the
 * steel (`steelMid`), the outline kept, and every facet, ridge, and chamfer a height.
 */

const H = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

/** Burnt metal, darkest to lightest (as the old art's stubs and scorch: render/placeholder.ts `CHAR`). */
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

/**
 * `key`: a sheet of `ARMOR_STAGES` frames of wear on `surface` inside `region`, each adding to the
 * last (the old art's `makeWear`, the same marks from the same seed): a blotch of soot, or a dent,
 * the surface's own pixel set lower. Each mark's height is the surface's where it lies.
 */
function wear(surface: LitPicture, region: (x: number, y: number) => boolean, perStage: number, seed: number): LitPicture[] {
  const { w, h } = surface;
  const rng = new Rng(seed);
  const cells: [number, number][] = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (region(x, y)) cells.push([x, y]);
  const marks = Array.from({ length: perStage * ARMOR_STAGES }, () => {
    const [x, y] = rng.pick(cells);
    return { x, y, scorch: rng.chance(0.55), spread: rng.int(0, 15) };
  });
  const z = (x: number, y: number) => surface.height[y * w + x]!;
  return Array.from({ length: ARMOR_STAGES }, (_, f) =>
    paint(w, h, (p) => {
      const dot = (x: number, y: number, c: string) => {
        if (region(x, y)) p.px(x, y, c, z(x, y));
      };
      for (const m of marks.slice(0, (f + 1) * perStage)) {
        if (m.scorch) {
          dot(m.x, m.y, CHAR[1]);
          ([[1, 0], [-1, 0], [0, 1], [0, -1]] as const).forEach(([dx, dy], i) => {
            if (m.spread & (1 << i)) dot(m.x + dx, m.y + dy, CHAR[2]);
          });
        } else {
          // The surface's own pixel, set lower.
          const i = m.y * w + m.x;
          p.px(m.x, m.y, PAL.outline, z(m.x, m.y) - H.dent);
          p.rgba.set(surface.rgba.subarray(i * 4, i * 4 + 4), i * 4);
        }
      }
    }),
  );
}

function hullParts(): Entry[] {
  const { w, h } = BH.hull;
  const body = hull();
  const front = (x: number, y: number) => x > seamX(BH.seams[2], y);
  const rear = (x: number, y: number) => x < seamX(BH.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < HULL_CY;
  const cut = (keep: (x: number, y: number) => boolean) => derive(body, (x, y, c, z) => (keep(x, y) ? [c, z] : null));
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && body.rgba[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seamX(BH.seams[2], y) + 1;
  return [
    ['bh_hull', body],
    ['bh_plate_frontLeft', cut((x, y) => front(x, y) && leftHalf(y))],
    ['bh_plate_frontRight', cut((x, y) => front(x, y) && !leftHalf(y))],
    ['bh_plate_rear', cut(rear)],
    ['bh_wear_frontLeft', wear(body, (x, y) => frontFace(x, y) && leftHalf(y), 3, 31)],
    ['bh_wear_frontRight', wear(body, (x, y) => frontFace(x, y) && !leftHalf(y), 3, 34)],
    ['bh_wear_rear', wear(body, (x, y) => face(x, y) && x < seamX(BH.seams[0], y) - 1, 3, 32)],
  ];
}

// ── The tread pods ───────────────────────────────────────────────────────────────────────────

/** The track's height `e` px in from a pod's end: it wraps down round the sprocket and the idler. */
const trackZ = (e: number) => H.track * (0.55 + 0.45 * Math.min(1, Math.max(0, e - 1) / 3));

/** A link's grouser bar (two pixels in four, running with the frame) standing proud of the track. */
function link(p: LitPainter, f: number, x: number, y0: number, y1: number, z: number): void {
  const phase = (((x - f) % 4) + 4) % 4;
  if (phase < 2) p.rect(x, y0, 1, y1 - y0, PAL.treadLink, z + H.link);
}

/** The skirt plate over a pod's inner rows, with its panel seams. */
function skirt(p: LitPainter, w: number, h: number): void {
  p.rect(5, 4, w - 10, h - 5, STEEL, H.skirt);
  for (let x = 16; x < w - 8; x += 12) {
    for (let y = 5; y < h - 2; y++) {
      p.mark(x, y, PAL.steelDark);
      p.lift(x, y, H.skirt - H.seam);
    }
  }
}

/** One frame of a tread pod (drawn for the top side, as the old sheet: the outer rows the track's top run, the inner a skirt). */
function treadFrame(f: number): LitPicture {
  const { w, h } = BH.tread;
  return paint(w, h, (p) => {
    const end = (x: number) => Math.min(x, w - 1 - x);
    p.rect(0, 0, w, h, PAL.outline, (x) => trackZ(end(x)) - 1);
    p.rect(1, 1, w - 2, h - 2, PAL.tread, (x) => trackZ(end(x)));
    for (let x = 1; x < w - 1; x++) link(p, f, x, 1, 4, trackZ(end(x)));
    skirt(p, w, h);
    // The links wrap round the sprocket and the idler at each end.
    for (let x = 1; x < 5; x++) link(p, f, x, 4, h - 1, trackZ(end(x)));
    for (let x = w - 5; x < w - 1; x++) link(p, f, x, 4, h - 1, trackZ(end(x)));
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y);
  });
}

/**
 * The wrecked pod (`bh_tread_wreck`, as the old `makeTreadWreck`): the track snapped and run off
 * most of the outer edge, bare road wheels with the ground between them, links hanging at the
 * break, the skirt torn open and scorched.
 */
function treadWreck(): LitPicture {
  const { w, h } = BH.tread;
  const rng = new Rng(w * 31 + h);
  const keep = w - 22;
  return paint(w, h, (p) => {
    const end = (x: number) => Math.min(x, w - 1 - x);
    p.rect(0, 4, w, h - 4, PAL.outline, 2);
    p.rect(keep, 0, w - keep, h, PAL.outline, (x) => trackZ(end(x)) - 1);
    p.rect(keep, 1, w - keep - 1, h - 2, PAL.tread, (x) => trackZ(end(x)));
    for (let x = keep; x < w - 1; x++) link(p, 0, x, 1, 4, trackZ(end(x)));
    for (let x = w - 5; x < w - 1; x++) link(p, 0, x, 4, h - 1, trackZ(end(x)));
    // A few links hanging off the break, lower and lower.
    ([[keep - 1, 2], [keep - 2, 3], [keep - 3, 3], [keep - 4, 4]] as const).forEach(([x, y], i) => {
      p.rect(x, y - 1, 1, 3, PAL.outline, 3.5 - i * 0.5);
      p.px(x, y, PAL.treadLink, 4 - i * 0.5);
    });
    // Bare road wheels, seen edge-on from above: round along the pod.
    for (let x = 3; x + 5 < keep - 4; x += 8) {
      const wheel = (i: number) => 1.5 + 2.5 * dome(1 - Math.abs(i + 0.5 - (x + 2.5)) / 2.5);
      p.rect(x, 0, 5, 5, PAL.outline, (i) => wheel(i) - 0.4);
      p.rect(x + 1, 1, 3, 3, PAL.steelDark, wheel);
    }
    // The rear idler, stripped.
    p.rect(1, 4, 4, h - 5, PAL.steelDark, 3.5);
    skirt(p, w, h);
    // The skirt torn open near the back: the dark works below show through, the lip bent up.
    const tear = Math.floor(w * 0.3);
    for (let x = tear; x < tear + 9; x++) {
      const deep = Math.min(h - 2, 4 + Math.round(Math.min(x - tear, tear + 8 - x) * 0.9 + rng.next()));
      p.rect(x, 4, 1, deep - 4, PAL.tread, 2);
      p.px(x, deep, STEEL, H.skirt + 0.7);
    }
    // Scorched.
    p.speckle(rng, 5, 4, w - 10, h - 5, Math.round(w * 0.35), CHAR[1]);
    p.speckle(rng, tear - 4, 4, 17, h - 5, 10, CHAR[2]);
  });
}

function treadParts(): Entry[] {
  const { w, frames } = BH.tread;
  const sheet = Array.from({ length: frames }, (_, f) => treadFrame(f));
  return [
    ['bh_tread', sheet],
    ['bh_tread_wreck', treadWreck()],
    // Wear on the skirt's rows that show outside a hull (as the old `bh_wear_side`).
    ['bh_wear_side', wear(sheet[0]!, (x, y) => x >= 6 && x < w - 6 && y >= 4 && y <= 6, 4, 33)],
  ];
}

// ── The turret and the guns ──────────────────────────────────────────────────────────────────

function turret(): LitPicture {
  const { w, h } = BH.turret;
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

/** A gun on a mount: rows `y`..`y + n - 1` of tube from `x0` to the picture's end, outlined. */
function gun(p: LitPainter, x0: number, x1: number, y0: number, rows: number): void {
  p.rect(x0, y0 - 1, x1 - x0, rows + 2, PAL.outline, H.gun - 0.5);
  p.rect(x0, y0, x1 - x0 - 1, rows, STEEL, H.gun);
}

/** A box housing: its outline a chamfer below its top. */
function housing(p: LitPainter, x: number, y: number, w: number, h: number, color = STEEL): void {
  p.rect(x, y, w, h, PAL.outline, H.mount - 0.6);
  p.rect(x + 1, y + 1, w - 2, h - 2, color, H.mount);
}

/** A round mount: a dome from the deck to the mount's top. */
function ball(p: LitPainter, cx: number, cy: number, r: number, inner: number): void {
  const z = (x: number, y: number) => H.deck + (H.mount - H.deck) * dome(1 - Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r);
  p.disc(cx, cy, r, PAL.outline, z);
  p.disc(cx, cy, inner, STEEL, z);
}

/** The stock loadout's own mounts (`wpn_<id>`), each as the old one's shape. */
const MOUNTS: Record<string, () => LitPicture> = {
  // A squat armored housing with one thick barrel.
  autocannon: () =>
    paint(MOUNT_ART.autocannon!.w, MOUNT_ART.autocannon!.h, (p) => {
      gun(p, 5, 12, 2, 2);
      housing(p, 0, 0, 6, 6);
      p.mark(4, 3, PAL.glow);
    }),
  // A small ball mount with twin thin barrels.
  apGuns: () =>
    paint(MOUNT_ART.apGuns!.w, MOUNT_ART.apGuns!.h, (p) => {
      for (const y of [0, 4]) {
        p.rect(3, y === 0 ? 0 : 3, 6, 2, PAL.outline, H.gun - 0.5);
        p.rect(3, y, 5, 1, STEEL, H.gun);
      }
      housing(p, 0, 0, 4, 5);
    }),
  // Two armored pods of tubes either side of the spine, warheads showing.
  missileRack: () =>
    paint(MOUNT_ART.missileRack!.w, MOUNT_ART.missileRack!.h, (p) => {
      for (const y0 of [0, 10]) {
        housing(p, 0, y0, 9, 6, PAL.steelDark);
        for (const y of [y0 + 1, y0 + 3]) {
          p.rect(1, y, 6, 2, STEEL, H.mount + 0.1);
          p.rect(6, y, 2, 2, PAL.amber, H.mount + 0.3);
        }
      }
      p.rect(3, 6, 3, 4, PAL.steelDark, H.mount - 1);
    }),
  // A small dome with a glowing emitter.
  pdLaser: () =>
    paint(MOUNT_ART.pdLaser!.w, MOUNT_ART.pdLaser!.h, (p) => {
      ball(p, 3, 3, 3, 2.2);
      p.markRect(4, 2, 2, 2, PAL.glow);
      p.mark(5, 2, PAL.glowHot);
    }),
};

function charred(c: Rgba): Rgba {
  const lum = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2];
  return rgbaOf(CHAR[lum < 30 ? 0 : lum < 75 ? 1 : lum < 130 ? 2 : 3]);
}

/** A burnt-out part (as the old `makeStub`): charred by what it is made of, broken off past `keep`, embers at the break, a share blown away; slumped a little. */
function stub(src: LitPicture, seed: number, keep = Infinity, holes = 0): LitPicture {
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
function heat(src: LitPicture, fromX: number): LitPicture {
  return derive(src, (x, _y, _c, z) => (x < fromX ? null : [[255, 255, 255, Math.round(255 * (0.35 + (0.65 * (x - fromX)) / Math.max(1, src.w - 1 - fromX)))], z]));
}

function guns(): Entry[] {
  const out: Entry[] = [];
  const top = turret();
  out.push(['bh_turret', top], ['bh_turret_stub', stub(top, 11)]);
  const { turret: main, ...rest } = CHASSIS.class2.loadout;
  const tube = TURRET_BARREL[main!];
  if (tube?.key !== 'bh_barrel') throw new Error(`the stock turret's gun has no lit barrel: ${main}`);
  const b = barrel();
  out.push([tube.key, b], [`${tube.key}_stub`, stub(b, 12 + Object.keys(TURRET_BARREL).indexOf(main!), tube.stub)], [`${tube.key}_heat`, heat(b, tube.heatFrom)]);
  for (const id of new Set(Object.values(rest))) {
    const art = MOUNT_ART[id];
    const draw = MOUNTS[id];
    if (!art || !draw) throw new Error(`the stock loadout's ${id} has no lit mount`);
    const m = draw();
    const key = `wpn_${id}`;
    out.push([key, m], [`${key}_stub`, stub(m, 20 + Object.keys(MOUNT_ART).indexOf(id), art.stubKeep, art.stubHoles)]);
    if (art.heatFrom !== undefined) out.push([`${key}_heat`, heat(m, art.heatFrom)]);
  }
  return out;
}

export function behemothPictures(): Entry[] {
  return [...hullParts(), ...treadParts(), ...guns()];
}

export const FAMILY: LitFamily = {
  id: 'behemoth',
  title: 'The Class II and the shared hull parts',
  pictures: behemothPictures,
  overlays: ['bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear', 'bh_wear_side'],
  pending: [
    'bh_tread_outer',
    'bh_tread_outer_wreck',
    'bh_track_*',
    'bh_turret_dorsal*',
    'bh_turret_twin*',
    ...['titan', 'howitzer', 'laser', 'rail', 'arc', 'ballistic'].map((gun) => `bh_barrel_${gun}*`),
    ...['rotaryGun', 'flakCannon', 'mortar', 'bunkerBuster', 'pdGuns', 'pulseLaser', 'beamLaser', 'plasmaThrower', 'swarmPod', 'empEmitter', 'flamethrower', 'coilgun', 'teslaCoil', 'rocketArtillery', 'thermobaric'].map(
      (id) => `wpn_${id}*`,
    ),
  ],
  exempt: { bh_glow: 'the reactor’s glow: a light, not a surface, drawn as a glow over the light' },
};
