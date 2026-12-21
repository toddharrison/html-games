import { Rng } from '../../../sim/rng';
import { BH } from '../../placeholder';
import { PAL } from '../../palette';
import { ARMOR_STAGES } from '../../statusFx';
import { stub } from '../behemoth';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { derive, dome, inset, paint, type LitPainter, type LitPicture } from '../picture';

/**
 * The Dreadnought as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/dreadnought.ts `textures`), as the Class II's are (render/lit/behemoth.ts): the hull
 * with its barbettes, casemates, and reactor, the plates cut from it and their wear, the four tread
 * pods and the outboard pair with their wrecks and the wear on the skirts, the turret and its stub,
 * and the plow. The hull is the tallest of the six: a deck 3 px over the Class II's, on taller
 * tracks. The turret is pictured as the Class II's are, on that deck's terms (the gun rig rides it
 * by the deck's difference, render/hulls/gunRig.ts); the stack of the aft turret over the dorsal
 * ring over the fore one is its view's.
 */

const D = HEIGHTS.dreadnought;
const S = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

const CHAR = ['#0c0a09', '#1d1916', '#2b2521', '#3d342e'] as const;

const SIZE = {
  hull: { w: 84, h: 40 },
  pod: { w: 42, h: 13, x: 23 },
  outer: { w: 84, h: 9 },
  turret: { w: 28, h: 22 },
  plow: { w: 16, h: 58 },
  seams: [16, 44, 72] as const,
  reactor: 8,
};

// ── The hull and its plates ──────────────────────────────────────────────────────────────────

const CY = SIZE.hull.h / 2;
/** Half the hull's width at x (texture px), as the old art's: a rounded stern and a wedge prow from x 70. */
const half = (x: number) => (x < 3 ? CY - (3 - x) * 1.5 : x > 70 ? CY - (x - 70) * 0.85 : CY);
const hullInside = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= half(x + 0.5);
const seamX = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - CY) * 0.7);

/** The deck: a ridge along the spine falling to the edges, and the whole of it falling along the prow's wedge to its tip. */
function deckZ(x: number, y: number): number {
  const across = Math.min(1, Math.abs(y + 0.5 - CY) / Math.max(1, half(x + 0.5)));
  const ridge = D.deck + (D.spine - D.deck) * (1 - across);
  const wedge = x > 70 ? (x - 70) / (SIZE.hull.w - 71) : 0;
  return ridge + (D.prow - ridge) * wedge;
}

function hull(): LitPicture {
  const { w, h } = SIZE.hull;
  return paint(w, h, (p) => {
    p.shape(hullInside, STEEL, deckZ, PAL.outline);
    const inner = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= half(x + 0.5) - 1;
    // Chevron facet seams pointing forward: grooves.
    for (const x0 of SIZE.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamX(x0, y);
        if (!inner(x, y) || Math.abs(y + 0.5 - CY) < 1.5) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, deckZ(x, y) - S.seam);
      }
    }
    // Power conduits down both sides, broken at the casemates.
    for (let x = 14; x < 74; x++) {
      if (x % 7 === 6) continue;
      p.mark(x, 9, PAL.glowDim);
      p.mark(x, h - 10, PAL.glowDim);
    }
    // Casemates: an armored box at each broadside mount (hull x 16, 2, −12, −28), on the hull's edge.
    for (const mx of [16, 2, -12, -28]) {
      const x = mx + w / 2 - 4;
      for (const y of [1, h - 7]) {
        p.rect(x, y, 9, 6, PAL.outline, (i, j) => deckZ(i, j) + D.casemate - 0.4);
        p.rect(x + 1, y + 1, 7, 4, STEEL, (i, j) => deckZ(i, j) + D.casemate);
      }
    }
    // Barbettes: the rings the two turrets turn on (hull x 24 and −20), a wall round a lower seat.
    for (const mx of [24, -20]) {
      const x = mx + w / 2;
      p.disc(x, CY, 9.5, PAL.outline, (i, j) => deckZ(i, j) + D.barbette - 0.3);
      p.disc(x, CY, 8.5, PAL.steelDark, (i, j) => deckZ(i, j) + D.barbette);
      p.disc(x, CY, 7, STEEL, (i, j) => deckZ(i, j) + D.seat);
    }
    // The reactor's housing, sunk in the deck, and heat-sink fins.
    p.disc(SIZE.reactor, CY, 5.5, PAL.outline, deckZ);
    p.disc(SIZE.reactor, CY, 4.5, PAL.steelDark, (x, y) => deckZ(x, y) - D.reactorWell);
    for (let x = 3; x < 15; x += 2) {
      p.rect(x, 8, 1, 4, PAL.steelDark, (i, j) => deckZ(i, j) + D.fin);
      p.rect(x, h - 12, 1, 4, PAL.steelDark, (i, j) => deckZ(i, j) + D.fin);
    }
    // Sensor pods on the prow's shoulders: domes, each with its eye.
    for (const y of [CY - 7, CY + 6]) {
      const dm = (x: number, j: number) => deckZ(x, j) + D.pod * dome(1 - Math.hypot(x + 0.5 - 78, j + 0.5 - (y + 0.5)) / 2);
      p.disc(78, y + 0.5, 2, PAL.outline, dm);
      p.disc(78, y + 0.5, 1.3, PAL.steelDark, dm);
      p.mark(79, y, PAL.glow);
    }
  });
}

/**
 * A sheet of `ARMOR_STAGES` frames of wear on `surface` inside `region`, each adding to the last
 * (the old art's `makeWear`, the same marks from the same seed, as the Class II's in
 * render/lit/behemoth.ts): a blotch of soot, or a dent, the surface's own pixel set lower.
 */
export function wear(surface: LitPicture, region: (x: number, y: number) => boolean, perStage: number, seed: number): LitPicture[] {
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
          const i = m.y * w + m.x;
          p.px(m.x, m.y, PAL.outline, z(m.x, m.y) - S.dent);
          p.rgba.set(surface.rgba.subarray(i * 4, i * 4 + 4), i * 4);
        }
      }
    }),
  );
}

function hullParts(): Entry[] {
  const { w, h } = SIZE.hull;
  const body = hull();
  const front = (x: number, y: number) => x > seamX(SIZE.seams[2], y);
  const rear = (x: number, y: number) => x < seamX(SIZE.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < CY;
  const cut = (keep: (x: number, y: number) => boolean) => derive(body, (x, y, c, z) => (keep(x, y) ? [c, z] : null));
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && body.rgba[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seamX(SIZE.seams[2], y) + 1;
  return [
    ['dn_hull', body],
    ['dn_plate_frontLeft', cut((x, y) => front(x, y) && leftHalf(y))],
    ['dn_plate_frontRight', cut((x, y) => front(x, y) && !leftHalf(y))],
    ['dn_plate_rear', cut(rear)],
    ['dn_wear_frontLeft', wear(body, (x, y) => frontFace(x, y) && leftHalf(y), 3, 71)],
    ['dn_wear_frontRight', wear(body, (x, y) => frontFace(x, y) && !leftHalf(y), 3, 74)],
    ['dn_wear_rear', wear(body, (x, y) => face(x, y) && x < seamX(SIZE.seams[0], y) - 1, 3, 72)],
  ];
}

// ── The tread pods ───────────────────────────────────────────────────────────────────────────

/** The track's height `e` px in from a pod's end: it wraps down round the sprocket and the idler. */
const trackZ = (e: number) => D.track * (0.55 + 0.45 * Math.min(1, Math.max(0, e - 1) / 3));

/** A link's grouser bar (two pixels in four, running with the frame) standing proud of the track. */
function link(p: LitPainter, f: number, x: number, y0: number, y1: number, z: number): void {
  if ((((x - f) % 4) + 4) % 4 < 2) p.rect(x, y0, 1, y1 - y0, PAL.treadLink, z + D.link);
}

/** The skirt plate over a pod's inner rows, with its panel seams. */
function skirt(p: LitPainter, w: number, h: number): void {
  p.rect(5, 4, w - 10, h - 5, STEEL, D.skirt);
  for (let x = 16; x < w - 8; x += 12) {
    for (let y = 5; y < h - 2; y++) {
      p.mark(x, y, PAL.steelDark);
      p.lift(x, y, D.skirt - S.seam);
    }
  }
}

/** One frame of a pod `w`×`h`, the Class II's pod (render/lit/behemoth.ts `treadFrame`) on the Dreadnought's taller track and skirt. */
function treadFrame(f: number, w: number, h: number): LitPicture {
  return paint(w, h, (p) => {
    const end = (x: number) => Math.min(x, w - 1 - x);
    p.rect(0, 0, w, h, PAL.outline, (x) => trackZ(end(x)) - 1);
    p.rect(1, 1, w - 2, h - 2, PAL.tread, (x) => trackZ(end(x)));
    for (let x = 1; x < w - 1; x++) link(p, f, x, 1, 4, trackZ(end(x)));
    skirt(p, w, h);
    for (let x = 1; x < 5; x++) link(p, f, x, 4, h - 1, trackZ(end(x)));
    for (let x = w - 5; x < w - 1; x++) link(p, f, x, 4, h - 1, trackZ(end(x)));
    for (const [x, y] of [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]] as const) p.clear(x, y);
  });
}

/** A wrecked pod `w`×`h` (as render/lit/behemoth.ts `treadWreck`): the track snapped and run off most of the outer edge, bare road wheels, the skirt torn open and scorched. */
function treadWreck(w: number, h: number): LitPicture {
  const rng = new Rng(w * 31 + h);
  const keep = w - 22;
  return paint(w, h, (p) => {
    const end = (x: number) => Math.min(x, w - 1 - x);
    p.rect(0, 4, w, h - 4, PAL.outline, 2);
    p.rect(keep, 0, w - keep, h, PAL.outline, (x) => trackZ(end(x)) - 1);
    p.rect(keep, 1, w - keep - 1, h - 2, PAL.tread, (x) => trackZ(end(x)));
    for (let x = keep; x < w - 1; x++) link(p, 0, x, 1, 4, trackZ(end(x)));
    for (let x = w - 5; x < w - 1; x++) link(p, 0, x, 4, h - 1, trackZ(end(x)));
    ([[keep - 1, 2], [keep - 2, 3], [keep - 3, 3], [keep - 4, 4]] as const).forEach(([x, y], i) => {
      p.rect(x, y - 1, 1, 3, PAL.outline, 4.5 - i * 0.6);
      p.px(x, y, PAL.treadLink, 5 - i * 0.6);
    });
    for (let x = 3; x + 5 < keep - 4; x += 8) {
      const wheel = (i: number) => 1.8 + 3 * dome(1 - Math.abs(i + 0.5 - (x + 2.5)) / 2.5);
      p.rect(x, 0, 5, 5, PAL.outline, (i) => wheel(i) - 0.4);
      p.rect(x + 1, 1, 3, 3, PAL.steelDark, wheel);
    }
    p.rect(1, 4, 4, h - 5, PAL.steelDark, 4.5);
    skirt(p, w, h);
    const tear = Math.floor(w * 0.3);
    for (let x = tear; x < tear + 9; x++) {
      const deep = Math.min(h - 2, 4 + Math.round(Math.min(x - tear, tear + 8 - x) * 0.9 + rng.next()));
      p.rect(x, 4, 1, deep - 4, PAL.tread, 2);
      p.px(x, deep, STEEL, D.skirt + 0.7);
    }
    p.speckle(rng, 5, 4, w - 10, h - 5, Math.round(w * 0.35), CHAR[1]);
    p.speckle(rng, tear - 4, 4, 17, h - 5, 10, CHAR[2]);
  });
}

function treadParts(): Entry[] {
  const { pod, outer } = SIZE;
  const { frames } = BH.tread;
  const sheet = Array.from({ length: frames }, (_, f) => treadFrame(f, pod.w, pod.h));
  // The wear on a flank's two skirts (the rows outside the hull) lies over both pods: the aft one
  // at the sheet's left, the fore one from x 46, as the old art's `dn_wear_side`.
  const span = 2 * (pod.x + pod.w / 2);
  const side = paint(span, pod.h, (p) => {
    for (const x0 of [0, span - pod.w]) {
      const f = sheet[0]!;
      for (let y = 0; y < pod.h; y++) {
        for (let x = 0; x < pod.w; x++) {
          const i = y * pod.w + x;
          if (f.rgba[i * 4 + 3]) p.px(x0 + x, y, '#000000', f.height[i]!);
          p.rgba.set(f.rgba.subarray(i * 4, i * 4 + 4), (y * span + x0 + x) * 4);
        }
      }
    }
  });
  const aftEnd = pod.w - 5;
  const foreStart = span - pod.w + 5;
  return [
    ['dn_tread', sheet],
    ['dn_tread_wreck', treadWreck(pod.w, pod.h)],
    ['dn_tread_outer', Array.from({ length: frames }, (_, f) => treadFrame(f, outer.w, outer.h))],
    ['dn_tread_outer_wreck', treadWreck(outer.w, outer.h)],
    ['dn_wear_side', wear(side, (x, y) => ((x >= 5 && x < aftEnd) || (x >= foreStart && x < span - 5)) && y >= 4 && y <= 6, 5, 73)],
  ];
}

// ── The turret and the plow ──────────────────────────────────────────────────────────────────

/** The turret: the Class II's shape grown, with a rangefinder's ears at the back and a double slit; its heights the Class II's turret's (its view rides it). */
function turret(): LitPicture {
  const { w, h } = SIZE.turret;
  const c = h / 2;
  const nose = w - 10;
  const halfW = (x: number) => (x < 5 ? c - 5 + x : x > nose ? c - (x - nose) * 0.8 : c);
  const inside = (x: number, y: number) => Math.abs(y + 0.5 - c) <= halfW(x + 0.5);
  const d = inset(w, h, inside);
  const z = (x: number, y: number) => S.turretFoot + (S.turretTop - S.turretFoot) * Math.min(1, (d[y * w + x]! - 1) / S.bevel);
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, z, PAL.outline);
    for (let y = 4; y < h - 4; y++) {
      p.mark(7, y, PAL.steelDark);
      p.lift(7, y, z(7, y) - S.seam);
    }
    // Hatch lids standing on the roof, and the ears off the back corners.
    for (const y of [4, h - 6]) {
      p.markRect(9, y, 4, 2, PAL.steelDark);
      for (let j = y; j < y + 2; j++) for (let i = 9; i < 13; i++) p.lift(i, j, z(i, j) + 0.4);
    }
    for (const y of [2, h - 3]) {
      p.markRect(3, y, 3, 1, PAL.steelDark);
      for (let i = 3; i < 6; i++) p.lift(i, y, z(i, y) + D.ear);
    }
    for (const y of [c - 4, c - 2, c + 1, c + 3]) p.mark(w - 6, y, PAL.glow);
  });
}

/** The plow: the Class II's chevron blade, as wide as this hull, rising from its cutting edge to its top edge, a seam cut along it and rivets in the seam. */
function plow(): LitPicture {
  const { w, h } = SIZE.plow;
  const c = h / 2;
  const fx = (y: number) => w - 0.5 - Math.abs(y + 0.5 - c) * 0.38;
  const inside = (x: number, y: number) => x + 0.5 <= fx(y) && x + 0.5 >= fx(y) - 7;
  const z = (x: number, y: number) => D.plowEdge + ((D.plowTop - D.plowEdge) * Math.min(7, Math.max(0, fx(y) - (x + 0.5)))) / 7;
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, z, PAL.outline);
    for (let y = 1; y < h - 1; y++) {
      const sx = Math.floor(fx(y) - 4);
      if (!inside(sx, y)) continue;
      if (y % 6 === 2) p.lift(sx, y, z(sx, y) + HEIGHTS.addons.rivet);
      else {
        p.mark(sx, y, PAL.steelDark);
        p.lift(sx, y, z(sx, y) - S.seam);
      }
    }
  });
}

export function dreadnoughtPictures(): Entry[] {
  const top = turret();
  const blade = plow();
  return [
    ...hullParts(),
    ...treadParts(),
    ['dn_turret', top],
    ['dn_turret_stub', stub(top, 81)],
    ['dn_plow', blade],
    ['dn_plow_stub', stub(blade, 82, Infinity, 0.2)],
  ];
}

export const FAMILY: LitFamily = {
  id: 'hull-dreadnought',
  title: 'The Dreadnought',
  pictures: dreadnoughtPictures,
  overlays: ['dn_wear_frontLeft', 'dn_wear_frontRight', 'dn_wear_rear', 'dn_wear_side'],
  // Its prow lamps stand further in and over the fore turret, the turret's over the fore turret's roof and its guns: the hull's top is 3 px over the Class II's, and a lamp inside its outline must stand over what is under it.
  hullLamps: {
    dreadnought: {
      prow: { inset: 5, side: 7, z: 18 },
      turret: { forward: 8, side: 6, z: 20 },
    },
  },
  pending: [],
  exempt: {},
};
