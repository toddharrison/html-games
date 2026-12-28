import { CARRIER } from '../../../content/hulls/carrier';
import { PAL } from '../../palette';
import { TR } from '../../oldPictures/placeholder';
import { podSides, stub } from '../behemoth';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, inset, paint, type LitPicture } from '../picture';
import { compositePlates, type HullPlates } from './kinds';

/**
 * The Carrier as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/carrier.ts `textures`), as the Class II's are (render/lit/behemoth.ts): a broad flat
 * deck with a lip round each of its three bay wells (the well's floor sunk below, where its module
 * rides), the island's barbette, the reactor, and the plates cut from it and their wear; the island
 * and its stub; and a bay's hatch door. The island is pictured as a turret on the Class II's deck
 * (the gun rig rides it by the deck's difference, and its view raises it into a tower).
 */

const C = HEIGHTS.carrier;
const S = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

const SIZE = {
  hull: { w: 62, h: 32 },
  island: { w: 16, h: 14 },
  hatch: { w: TR.module.w, h: TR.module.h / 2 },
  seams: [11, 31, 51] as const,
  reactor: 5,
};

const CY = SIZE.hull.h / 2;
const tx = (x: number) => x + SIZE.hull.w / 2;
const ty = (y: number) => y + SIZE.hull.h / 2;
const BAYS = CARRIER.deckBays!.map((d) => d.at);
const ISLAND = CARRIER.turrets[0]!.pivot;

/** Half the deck's width at x (texture px), as the old art's: a chamfer at the stern's corners and a bow from x 52. */
const half = (x: number) => (x < 2 ? CY - (2 - x) * 1.5 : x > 52 ? CY - (x - 52) * 1.1 : CY);
const hullInside = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= half(x + 0.5);
const seamX = (x0: number, y: number) => Math.round(x0 - Math.abs(y + 0.5 - CY) * 0.7);

/** The deck: flat, falling along the bow's chamfer to its tip. */
const deckZ = (x: number): number => C.deck + (C.bow - C.deck) * (x > 52 ? (x - 52) / (SIZE.hull.w - 53) : 0);

function hull(): LitPicture {
  const { w, h } = SIZE.hull;
  return paint(w, h, (p) => {
    p.shape(hullInside, STEEL, deckZ, PAL.outline);
    const inner = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= half(x + 0.5) - 1;
    // Chevron seams across the deck: grooves.
    for (const x0 of SIZE.seams) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamX(x0, y);
        if (!inner(x, y) || Math.abs(y + 0.5 - CY) < 1.5) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, deckZ(x) - S.seam);
      }
    }
    // The deck's run: a dashed line down the right of the bays, from the stern to the bow.
    for (let x = 9; x < w - 6; x++) if (x % 4 < 2 && inner(x, ty(2))) p.mark(x, ty(2), PAL.steelDark);
    // Conduits down both edges, broken at the seams.
    for (let x = 12; x < 52; x++) {
      if (x % 6 === 5) continue;
      p.mark(x, 1, PAL.glowDim);
      p.mark(x, h - 2, PAL.glowDim);
    }
    // The bay wells: a lip round each, a floor sunk below it, and amber landing ticks at the deck's left edge.
    const { w: mw, h: mh } = TR.module;
    for (const b of BAYS) {
      const x0 = Math.round(tx(b.x) - mw / 2) - 1;
      const y0 = Math.round(ty(b.y) - mh / 2) - 1;
      p.rect(x0, y0, mw + 2, mh + 2, PAL.outline, (x) => deckZ(x) + C.lip);
      p.rect(x0 + 1, y0 + 1, mw, mh, PAL.steelDark, C.well);
      for (const x of [x0 + 1, x0 + mw]) p.mark(x, 2, PAL.amber);
    }
    // The island's barbette at the right edge: a wall round a seat.
    p.disc(tx(ISLAND.x), ty(ISLAND.y), 7.5, PAL.outline, (x) => deckZ(x) + C.barbette - 0.3);
    p.disc(tx(ISLAND.x), ty(ISLAND.y), 6.5, PAL.steelDark, (x) => deckZ(x) + C.barbette);
    // The reactor's housing, sunk in the deck, and heat-sink fins.
    p.disc(SIZE.reactor, CY, 5.5, PAL.outline, deckZ);
    p.disc(SIZE.reactor, CY, 4.5, PAL.steelDark, (x) => deckZ(x) - C.reactorWell);
    for (let x = 2; x < 11; x += 2) {
      p.rect(x, 3, 1, 3, PAL.steelDark, (i) => deckZ(i) + C.fin);
      p.rect(x, h - 6, 1, 3, PAL.steelDark, (i) => deckZ(i) + C.fin);
    }
    // Sensor pods on the bow's shoulders: domes, each with its eye.
    for (const y of [ty(-7), ty(7)]) {
      const dm = (x: number, j: number) => deckZ(x) + C.pod * dome(1 - Math.hypot(x + 0.5 - tx(28), j + 0.5 - (y + 0.5)) / 2);
      p.disc(tx(28), y + 0.5, 2, PAL.outline, dm);
      p.disc(tx(28), y + 0.5, 1.3, PAL.steelDark, dm);
      p.mark(tx(28) + 1, y, PAL.glow);
    }
  });
}

/** The Carrier's three plates, cut from its hull along the chevron seams, and their wear (render/lit/hulls/kinds.ts). */
export function carrierPlates(): HullPlates {
  const { w, h } = SIZE.hull;
  const body = hull();
  const front = (x: number, y: number) => x > seamX(SIZE.seams[2], y);
  const rear = (x: number, y: number) => x < seamX(SIZE.seams[0], y);
  const leftHalf = (y: number) => y + 0.5 < CY;
  const opaque = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && body.rgba[(y * w + x) * 4 + 3]! > 0;
  const face = (x: number, y: number) => opaque(x, y) && opaque(x - 1, y) && opaque(x + 1, y) && opaque(x, y - 1) && opaque(x, y + 1);
  const frontFace = (x: number, y: number) => face(x, y) && x > seamX(SIZE.seams[2], y) + 1;
  return {
    prefix: 'cv',
    body,
    surface: deckZ,
    brick: [3, 2],
    plates: [
      { arc: 'frontLeft', keep: (x, y) => front(x, y) && leftHalf(y), wear: [(x, y) => frontFace(x, y) && leftHalf(y), 3, 91] },
      { arc: 'frontRight', keep: (x, y) => front(x, y) && !leftHalf(y), wear: [(x, y) => frontFace(x, y) && !leftHalf(y), 3, 94] },
      { arc: 'rear', keep: rear, wear: [(x, y) => face(x, y) && x < seamX(SIZE.seams[0], y) - 1, 3, 92] },
    ],
    // It rides on the Class II's pods: its flanks are theirs.
    ...podSides(),
  };
}

function hullParts(): Entry[] {
  const plates = carrierPlates();
  return [['cv_hull', plates.body], ...compositePlates(plates)];
}

/** The island: an eight-sided armored cupola, a bevelled turret's heights (its view raises it), a bridge band across its face and a mast at its back. */
function island(): LitPicture {
  const { w, h } = SIZE.island;
  const cx = w / 2;
  const c = h / 2;
  const inside = (x: number, y: number) => {
    const dx = Math.abs(x + 0.5 - cx);
    const dy = Math.abs(y + 0.5 - c);
    return dx <= cx && dy <= c && dx + dy <= cx + c - 4;
  };
  const d = inset(w, h, inside);
  const z = (x: number, y: number) => S.turretFoot + (S.turretTop - S.turretFoot) * Math.min(1, (d[y * w + x]! - 1) / S.bevel);
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, z, PAL.outline);
    for (let y = 3; y < h - 3; y++) if (inside(w - 3, y)) p.mark(w - 3, y, y % 3 === 0 ? PAL.steelDark : PAL.glow);
    p.markRect(2, c - 1, 3, 2, PAL.steelDark);
    for (let y = c - 1; y < c + 1; y++) for (let x = 2; x < 5; x++) p.lift(x, y, z(x, y) + C.mast);
    p.mark(2, c - 1, PAL.glowHot);
  });
}

/** A hatch door: a plate with a hinge along its outer edge and hazard striping along the seam, flush over its well (its outline a chamfer under its top). */
function hatch(): LitPicture {
  const { w, h } = SIZE.hatch;
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.outline, C.deck + C.hatch - 0.4);
    p.rect(1, 1, w - 2, h - 2, STEEL, C.deck + C.hatch);
    for (let x = 1; x < w - 1; x++) p.mark(x, h - 2, x % 4 < 2 ? PAL.amber : PAL.steelDark);
  });
}

export function carrierPictures(): Entry[] {
  const cupola = island();
  return [...hullParts(), ['cv_island', cupola], ['cv_island_stub', stub(cupola, 93)], ['cv_hatch', hatch()]];
}

export const FAMILY: LitFamily = {
  id: 'hull-carrier',
  title: 'The Carrier',
  pictures: carrierPictures,
  overlays: ['cv_wear_frontLeft', 'cv_wear_frontRight', 'cv_wear_rear'],
  // The island's gun stands 15.5 over the ground (its roof raised into a tower): the turret's lamp rides over it, beside it.
  hullLamps: {
    carrier: {
      turret: { forward: 8, side: 6, z: 18 },
    },
  },
  pending: [],
  exempt: {},
};
