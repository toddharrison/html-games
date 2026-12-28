import { Rng } from '../../../sim/rng';
import { FLANK_ROWS, SEAMS, seamAt, SK, SKIRT_STATES } from '../../hulls/skimmer';
import { PAL } from '../../palette';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, inset, paint, type LitPicture } from '../picture';
import { compositePlates, paints, type HullPlates, type PlateCut } from './kinds';
import { faceOf, topRows, wearSheet } from './shared';

/**
 * The Skimmer as lit pictures (SPEC §11.5): a low rounded deck riding in a ring of rubber skirt, one
 * gunmetal for all the steel, every facet in its heights. The deck's roof is rounded over at its
 * edge with a low ridge down the spine, the lift fans' ducts and the reactor's housing sunk in it;
 * its plates and wear are cut from it as the old art cuts them. **The skirts reach the ground**, so
 * they are solid: a hem on the ground, fingers rising from it (their flutter in the heights as in the
 * tones), a rail, and the bag inside under the deck's edge; a torn skirt has gaps low in it and
 * frayed strands, a gone one hangs slack and charred. A fan is three blades and a hub standing in
 * its duct, turning a sixth of a turn over four frames: no blur is painted, the blades are
 * thin ridges the light and their shadows pick out.
 */

const K = HEIGHTS.skimmer;
const STEEL: string = PAL.steelMid;

const CY = SK.deck.h / 2;
const deckShape = (x: number, y: number) => {
  const { w } = SK.deck;
  const px = x + 0.5;
  const py = y + 0.5;
  const r = px > w / 2 ? 9 : 6;
  const dx = Math.max(0, Math.abs(px - w / 2) - (w / 2 - r));
  const dy = Math.max(0, Math.abs(py - CY) - (CY - r));
  return dx * dx + dy * dy <= r * r;
};

/** The deck's roof: it rounds over at the edge, with a low ridge down the spine from x 14. */
function roofOf(): (x: number, y: number) => number {
  const { w, h } = SK.deck;
  const d = inset(w, h, deckShape);
  return (x, y) => K.edge + (K.top - K.edge) * Math.min(1, (d[y * w + x]! - 1) / 4) + (x >= 14 && x < w - 4 && (y === CY - 1 || y === CY) ? K.ridge : 0);
}

function deck(roof = roofOf()): LitPicture {
  const { w, h } = SK.deck;
  const fan = (side: number) => ({ x: SK.fan.x + w / 2, y: CY + side * SK.fan.y });
  return paint(w, h, (p) => {
    p.shape(deckShape, STEEL, roof, PAL.outline);
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && deckShape(x, y) && deckShape(x - 1, y) && deckShape(x + 1, y) && deckShape(x, y - 1) && deckShape(x, y + 1);
    // Chevron facet seams pointing forward: grooves.
    for (const x0 of SEAMS) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamAt(x0, y);
        if (!inside(x, y) || Math.abs(y + 0.5 - CY) < 1.5) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, roof(x, y) - K.seam);
      }
    }
    // A spray rail round the bow, standing a little proud.
    for (let y = 2; y < h - 2; y++) {
      for (let x = w - 12; x < w - 1; x++) {
        if (inside(x, y) && !inside(x + 2, y)) {
          p.lift(x, y, roof(x, y) + K.rail);
          break;
        }
      }
    }
    // The lift fans' ducts at the stern, sunk in the deck, and the reactor's housing between them.
    for (const side of [-1, 1]) {
      const f = fan(side);
      p.disc(f.x, f.y, 5.5, PAL.outline, roof);
      p.disc(f.x, f.y, 4.5, PAL.steelDark, (x, y) => roof(x, y) - K.duct);
    }
    p.disc(SK.glowX + w / 2, CY, 3.3, PAL.outline, roof);
    p.disc(SK.glowX + w / 2, CY, 2.4, PAL.steelDark, (x, y) => roof(x, y) - K.seam * 3);
    // Power conduits forward from the reactor.
    for (let x = 13; x < 44; x++) {
      if (x % 6 === 5) continue;
      p.mark(x, CY - 5, PAL.glowDim);
      p.mark(x, CY + 4, PAL.glowDim);
    }
    // Sensor pods on the bow's shoulders: domes, each with its eye.
    for (const y of [CY - 5.5, CY + 4.5]) {
      const pod = (x: number, j: number) => roof(x, j) + K.pod * dome(1 - Math.hypot(x + 0.5 - 47.5, j + 0.5 - (y + 0.5)) / 2);
      p.disc(47, y + 0.5, 2, PAL.outline, pod);
      p.disc(47, y + 0.5, 1.3, PAL.steelDark, pod);
      p.mark(48, Math.floor(y), PAL.glow);
    }
  });
}

/** The Skimmer's three plates, cut from its deck, and their wear (render/lit/hulls/kinds.ts). */
export function skimmerPlates(): HullPlates {
  const roof = roofOf();
  const hull = deck(roof);
  const face = faceOf(hull);
  const front = (x: number, y: number) => x > seamAt(SEAMS[2], y);
  const rear = (x: number, y: number) => x < seamAt(SEAMS[0], y);
  const leftHalf = (y: number) => y + 0.5 < CY;
  return {
    prefix: 'sk',
    body: hull,
    surface: roof,
    brick: [3, 2],
    plates: [
      { arc: 'frontLeft', keep: (x, y) => front(x, y) && leftHalf(y), wear: [(x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && leftHalf(y), 3, 41] },
      { arc: 'frontRight', keep: (x, y) => front(x, y) && !leftHalf(y), wear: [(x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && !leftHalf(y), 3, 44] },
      { arc: 'rear', keep: rear, wear: [(x, y) => face(x, y) && x < seamAt(SEAMS[0], y) - 1, 3, 42] },
    ],
    // A flank is the deck's edge rows between the plates (the far one the near mirrored, as its wear
    // is), and the skirts on that side: their proud fingers in the kind's colour, the rubber between
    // them its own, so they still flutter, tear, and hang slack as a skirt.
    sides: [
      { key: 'sk_hull', pictures: hull, cover: (_p, x, y) => y < FLANK_ROWS && !front(x, y) && !rear(x, y), look: { surface: roof }, mirror: FLANK_ROWS },
      { key: 'sk_skirt', pictures: skirtSheet(), cover: (pic, x, y) => paints(pic, x, y, PAL.treadLink), look: { colour: 'light' } },
    ],
    sideWear: [{ key: 'sk_wear_flank', w: SK.deck.w, h: FLANK_ROWS, parts: [{ piece: 'sk_hull', x: 0, wear: FLANK_WEAR }] }],
  };
}

/** Where a flank's wear lies on the deck's edge rows, marks a stage, and seed. */
const FLANK_WEAR: PlateCut['wear'] = [(x, y) => x >= 14 && x < SK.deck.w - 10 && y >= 1 && y < FLANK_ROWS - 1, 4, 43];

function deckParts(): Entry[] {
  const plates = skimmerPlates();
  const hull = plates.body;
  return [
    ['sk_hull', hull],
    ...compositePlates(plates),
    // The flanks' wear is along the deck's edge over each side's skirts (the right one is this flipped).
    ['sk_wear_flank', wearSheet(topRows(hull, FLANK_ROWS), ...FLANK_WEAR)],
  ];
}

// ── The skirts ───────────────────────────────────────────────────────────────────────────────

/** The skirt's quarter (fore-left): distance in from the ring's outer edge (negative outside it), and a position along it. */
function skirtGeometry() {
  const { w, h } = SK.skirt;
  const R = 11;
  const depth = (x: number, y: number) => {
    const px = x + 0.5;
    const py = h - (y + 0.5);
    const dx = px - (w - R);
    const dy = py - (h - R);
    if (dx > 0 && dy > 0) return R - Math.hypot(dx, dy);
    return Math.min(w - px, h - py);
  };
  const along = (x: number, y: number) => {
    const px = x + 0.5;
    const py = h - (y + 0.5);
    if (px <= w - R) return px;
    if (py <= h - R) return w - R + (R * Math.PI) / 2 + (h - R - py);
    return w - R + R * Math.atan2(px - (w - R), py - (h - R));
  };
  return { depth, along };
}

/** The sheet of flutter frames, healthy, torn, and shredded (`sk_skirt`). */
function skirtSheet(): LitPicture[] {
  const { w, h, frames } = SK.skirt;
  const { depth, along } = skirtGeometry();
  // Rips: where a hit tore the skirt, the same on every frame of a state (the old art's, from the same seed).
  const rng = new Rng(57);
  const rips = Array.from({ length: 7 }, () => ({ at: rng.int(2, 40), len: rng.int(2, 4), deep: rng.int(1, 3) }));
  const ripped = (s: number, d: number, state: number) => rips.slice(0, state === 0 ? 0 : state === 1 ? 3 : rips.length).some((r) => s >= r.at && s < r.at + r.len && d < r.deep + 0.5);
  const finger = (d: number) => K.finger + (d - 1) * K.fingerRise;
  const sheet: LitPicture[] = [];
  for (let state = 0; state < SKIRT_STATES; state++) {
    for (let f = 0; f < frames; f++) {
      sheet.push(
        paint(w, h, (p) => {
          for (let y = 0; y < h; y++) {
            for (let x = 0; x < w; x++) {
              const d = depth(x, y);
              if (d < 0) continue;
              const s = along(x, y);
              if (ripped(s, d, state)) {
                // A tear: torn through at the hem, a low dark gap.
                if (d >= 1) p.px(x, y, PAL.hole, K.gap);
                continue;
              }
              // The hem is outlined; the fingers along it flutter (their pattern shifts frame to frame, and the lit ones stand proud);
              // the bag rises inside them to the rail it hangs from.
              if (d < 1) p.px(x, y, PAL.outline, K.hem);
              else if (d < 3) {
                const up = Math.floor((s + f * 1.4) / 2.5) % 2 === 0;
                p.px(x, y, up ? PAL.treadLink : PAL.tread, finger(d) + (up ? K.fray + 0.2 : 0));
              } else if (d < 4) p.px(x, y, STEEL, K.hang);
              else p.px(x, y, PAL.steelDark, K.bag);
            }
          }
          // Frayed strands at the tears.
          if (state > 0) {
            for (const r of rips.slice(0, state === 1 ? 3 : rips.length)) {
              for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (Math.abs(along(x, y) - r.at) < 0.5 && Math.abs(depth(x, y) - 1.5) < 0.5) p.px(x, y, PAL.treadLinkHi, finger(1.5) + K.fray);
            }
          }
        }),
      );
    }
  }
  return sheet;
}

/** Gone: the bag hangs slack against the deck's edge, charred, with scraps (the old art's, from the same seed). */
function skirtWreck(): LitPicture {
  const { w, h } = SK.skirt;
  const { depth } = skirtGeometry();
  const scraps = new Rng(58);
  const wreck = paint(w, h, (p) => {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const d = depth(x, y);
        if (d < 2) continue;
        if (d < 3) p.px(x, y, scraps.chance(0.4) ? PAL.ash : PAL.ashLight, K.scrap);
        else if (d < 4) p.px(x, y, PAL.steelDark, K.slack);
        else p.px(x, y, PAL.outline, K.slackTop);
      }
    }
    for (let i = 0; i < 9; i++) {
      const x = scraps.int(0, w - 1);
      const y = scraps.int(0, h - 1);
      const d = depth(x, y);
      if (d >= 0.5 && d < 2) p.px(x, y, scraps.chance(0.5) ? PAL.tread : PAL.ash, K.scrap);
    }
  });
  return wreck;
}

// ── The fans ─────────────────────────────────────────────────────────────────────────────────

/** A lift fan's blades: three thin ridges and a hub standing in the duct, turning a sixth of a turn over the sheet. */
function fans(): Entry {
  const n = SK.fan.size;
  return [
    'sk_fan',
    Array.from({ length: SK.fan.frames }, (_, f) =>
      paint(n, n, (p) => {
        for (let k = 0; k < 3; k++) {
          const a = (f / SK.fan.frames) * ((2 * Math.PI) / 3) + (k * 2 * Math.PI) / 3;
          for (let r = 1.5; r <= 4.2; r += 0.5) p.px(Math.floor(n / 2 + Math.cos(a) * r), Math.floor(n / 2 + Math.sin(a) * r), STEEL, K.blade + K.bladeRise * (1 - r / 4.2));
        }
        p.disc(n / 2, n / 2, 1.6, STEEL, (x, y) => K.hub - 0.4 * (1 - dome(1 - Math.hypot(x + 0.5 - n / 2, y + 0.5 - n / 2) / 1.6)));
      }),
    ),
  ];
}

export const FAMILY: LitFamily = {
  id: 'hull-skimmer',
  title: 'The Skimmer',
  pictures: () => [...deckParts(), ['sk_skirt', skirtSheet()], ['sk_skirt_wreck', skirtWreck()], fans()],
  overlays: ['sk_wear_frontLeft', 'sk_wear_frontRight', 'sk_wear_rear', 'sk_wear_flank'],
  pending: [],
  exempt: {},
};
