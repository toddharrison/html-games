import { BH } from '../../oldPictures/placeholder';
import { PAL } from '../../palette';
import { podPieces, stub, treadFrame, treadWreck, type PodWreckHeights } from '../behemoth';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, inset, paint, type LitPicture } from '../picture';
import { compositePlates, type HullPlates, type PlateCut } from './kinds';
import { wearSheet } from './shared';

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
/** A wrecked pod's hanging links, bare road wheels, and stripped idler (render/lit/behemoth.ts `PodWreckHeights`), on the taller pod; here for the reason the Class II's are in its module. */
const WRECK: PodWreckHeights = { hang: 5, hangStep: 0.6, wheel: 1.8, wheelRise: 3, idler: 4.5 };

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

/** The Dreadnought's three plates, cut from its hull along the chevron seams, and their wear (render/lit/hulls/kinds.ts). */
export function dreadnoughtPlates(): HullPlates {
  const { w, h } = SIZE.hull;
  const body = hull();
  const front = (x: number, y: number) => x > seamX(SIZE.seams[2], y);
  const rear = (x: number, y: number) => x < seamX(SIZE.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < CY;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && body.rgba[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seamX(SIZE.seams[2], y) + 1;
  return {
    prefix: 'dn',
    body,
    surface: deckZ,
    brick: [3, 2],
    plates: [
      { arc: 'frontLeft', keep: (x, y) => front(x, y) && leftHalf(y), wear: [(x, y) => frontFace(x, y) && leftHalf(y), 3, 71] },
      { arc: 'frontRight', keep: (x, y) => front(x, y) && !leftHalf(y), wear: [(x, y) => frontFace(x, y) && !leftHalf(y), 3, 74] },
      { arc: 'rear', keep: rear, wear: [(x, y) => face(x, y) && x < seamX(SIZE.seams[0], y) - 1, 3, 72] },
    ],
    // Its flanks are its pods: a flank's wear lies on its two, aft and fore, each its own marks.
    sides: podPieces(treadParts(), D.skirt),
    sideWear: [{ key: 'dn_wear_side', w: SIDE_SPAN, h: SIZE.pod.h, parts: [{ piece: 'dn_tread', x: 0, wear: podWear(73) }, { piece: 'dn_tread', x: SIDE_SPAN - SIZE.pod.w, wear: podWear(74) }] }],
  };
}

/** A flank's two pods, aft and fore, end to end as its wear sheet spans them. */
const SIDE_SPAN = 2 * (SIZE.pod.x + SIZE.pod.w / 2);
/** Where a kind's flank wear lies on one pod (the skirt's rows outside the hull, as composite's on each of the two), marks a stage, and seed. */
const podWear = (seed: number): PlateCut['wear'] => [(x, y) => x >= 5 && x < SIZE.pod.w - 5 && y >= 4 && y <= 6, 3, seed];

function hullParts(): Entry[] {
  const plates = dreadnoughtPlates();
  return [['dn_hull', plates.body], ...compositePlates(plates)];
}

// ── The tread pods ───────────────────────────────────────────────────────────────────────────

function treadParts(): Entry[] {
  const { pod, outer } = SIZE;
  const { frames } = BH.tread;
  const sheet = Array.from({ length: frames }, (_, f) => treadFrame(f, pod.w, pod.h, D));
  // The wear on a flank's two skirts (the rows outside the hull) lies over both pods: the aft one
  // at the sheet's left, the fore one from x 46, as the old art's `dn_wear_side`.
  const side = paint(SIDE_SPAN, pod.h, (p) => {
    for (const x0 of [0, SIDE_SPAN - pod.w]) {
      const f = sheet[0]!;
      for (let y = 0; y < pod.h; y++) {
        for (let x = 0; x < pod.w; x++) {
          const i = y * pod.w + x;
          if (f.rgba[i * 4 + 3]) p.px(x0 + x, y, '#000000', f.height[i]!);
          p.rgba.set(f.rgba.subarray(i * 4, i * 4 + 4), (y * SIDE_SPAN + x0 + x) * 4);
        }
      }
    }
  });
  const aftEnd = pod.w - 5;
  const foreStart = SIDE_SPAN - pod.w + 5;
  return [
    ['dn_tread', sheet],
    ['dn_tread_wreck', treadWreck(pod.w, pod.h, D, WRECK)],
    ['dn_tread_outer', Array.from({ length: frames }, (_, f) => treadFrame(f, outer.w, outer.h, D))],
    ['dn_tread_outer_wreck', treadWreck(outer.w, outer.h, D, WRECK)],
    ['dn_wear_side', wearSheet(side, (x, y) => ((x >= 5 && x < aftEnd) || (x >= foreStart && x < SIDE_SPAN - 5)) && y >= 4 && y <= 6, 5, 73)],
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
