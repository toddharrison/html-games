import { Rng } from '../../sim/rng';
import { MONO, MONO_BAY, MONO_LAMPS, TREAD_RUN } from '../oldPictures/monolithArt';
import { PAL } from '../palette';
import { HEIGHTS } from './heights';
import { dome, paint, type LitPicture } from './picture';
import type { Entry, LitFamily } from './family';

/**
 * The Monolith as lit pictures (SPEC §11.5): its hull (`mono_body`), a tread's housing (`mono_tread`,
 * the left; the view flips it for the right), a link of the moving run (`mono_track`), and a bay mouth
 * standing open (`mono_bay`). Each is the old picture's size and footprint (render/oldPictures/monolithArt.ts),
 * drawn in the same order. What the old art painted as light is gone: the bumper's lit top and dark
 * foot, the glacis's lit edge, the crest's bands, the seams' lit lines, the ports' and frames' lit
 * lips, the inner rail's and the cupola guns' lit middles, the braces' lit tops and dark feet, the
 * teeth's lit side, the links' lit leading edge, and the open mouth's ramp lighter toward the
 * daylight; each is its part's own colour now, and its shape is in the heights (`HEIGHTS.monolith`,
 * `monolithTread`, `monolithBay`). The teeth, plates and their grime, seams, rivets and bolts, braces,
 * ports, lamps, cupolas, doors, hinges, and the enemy's rust stay in the colours. No open air under
 * anything: the ram teeth stand at the ground, the ports' stub barrels lie along the glacis, and a
 * brace across a tread is solid (see docs/features/09-monolith-on-screen.md "The Monolith under the light").
 */

const M = HEIGHTS.monolith;
const T = HEIGHTS.monolithTread;
const B = HEIGHTS.monolithBay;

// The old art's measurements it does not export (render/oldPictures/monolithArt.ts): change one there and change it here.
/** The prow line's row: the teeth stand ahead of it. */
const LINE = MONO.teeth;
/** The crest, where the glacis meets the deck, and the deck's first row. */
const CREST = 38;
const DECK = CREST + 5;
/** The hull's middle across its picture. */
const MID = MONO.w / 2;
/** The gun ports on the glacis, from the middle. */
const PORT_AT = [24, -24, 120, -120];

/** The glacis's rise a row. */
const SLOPE = (M.glacisTop - M.glacisFoot) / (CREST - LINE - 8);

/**
 * The hull's face at row `y`, from the bumper back: the bumper's rounded bar (the groove behind it is
 * its own), the glacis's one plane, the crest rounding it over into the deck (its slope easing off
 * from the glacis's to none), and the deck.
 */
function face(y: number): number {
  const c = y + 0.5;
  if (y < LINE + 7) return M.bumperEdge + (M.bumper - M.bumperEdge) * dome(1 - Math.abs(c - (LINE + 3.5)) / 3.5);
  if (y < CREST) return M.glacisFoot + SLOPE * (c - (LINE + 8));
  if (y < DECK) {
    const t = c - CREST;
    return Math.min(M.deck, M.glacisTop + SLOPE * t * (1 - t / (2 * (DECK - CREST))));
  }
  return M.deck;
}

/** A shut bay door's face at row `y`: from its lip at the ground, one plate up to the glacis's foot, then the glacis. */
const doorFace = (y: number): number => (y < LINE + 8 ? M.lip + ((M.glacisFoot - M.lip) * (y + 0.5)) / (LINE + 8) : face(y));

/** A height that rounds over at the front: `nose` of `top` at its front edge, rising to all of it over `rows` rows from `y0`. */
const rolled = (top: number, y0: number, rows: number) => (_x: number, y: number) =>
  y - y0 >= rows ? top : top * (T.nose + (1 - T.nose) * dome((y - y0 + 0.5) / rows));

function body(): LitPicture {
  return paint(MONO.w, MONO.h, (p) => {
    const w = MONO.w;
    // The deck: heavy plates in staggered rows, grimed darker toward the rear, seams cut in, a rivet in each corner.
    const rng = new Rng(0x40d0);
    const rowH = 34;
    const colW = 56;
    for (let r = 0, y = DECK; y < MONO.h; r++, y += rowH) {
      p.rect(0, y, w, rowH, r < 3 ? PAL.mono : r < 6 ? PAL.monoDark : PAL.monoDeep, M.deck);
      for (let x = r % 2 === 0 ? -colW / 2 : 0; x < w; x += colW) {
        p.rect(x, y, colW, 1, PAL.monoDeep, M.deck - M.seam);
        p.rect(x, y, 1, rowH, PAL.monoDeep, M.deck - M.seam);
        for (const [dx, dy] of [[3, 3], [colW - 4, 3], [3, rowH - 4], [colW - 4, rowH - 4]] as const) p.px(x + dx, y + dy, PAL.monoHi, M.deck + M.rivet);
      }
      p.speckle(rng, 0, y + 2, w, rowH - 2, 60, PAL.monoDark);
      p.speckle(rng, 0, y + 2, w, rowH - 2, 18, PAL.monoMid);
    }
    // Ram teeth along the bumper, standing ahead of the prow line at the ground: each a wedge, its ridge rising to the bumper.
    const ridge = (_x: number, y: number) => M.toothTip + ((M.toothRoot - M.toothTip) * (y + 0.5)) / LINE;
    for (let x = 2; x + 4 <= w; x += 7) {
      p.rect(x, LINE - 3, 4, 3, PAL.monoDeep, (i, j) => ridge(i, j) - M.toothEdge);
      p.rect(x + 1, LINE - 5, 2, 2, PAL.monoDeep, ridge);
      p.rect(x + 1, LINE - 3, 2, 3, PAL.monoMid, ridge);
    }
    // The bumper, a rounded bar, bolted; the groove behind it.
    p.rect(0, LINE, w, 7, PAL.monoMid, (_x, y) => face(y));
    p.rect(0, LINE + 7, w, 1, PAL.monoDeep, Math.min(M.bumperEdge, M.glacisFoot) - M.groove);
    for (let x = 8; x < w; x += 12) p.mark(x, LINE + 3, PAL.monoDeep);
    // The glacis, one plane up to the crest, the enemy's rust in a band across it.
    p.rect(0, LINE + 8, w, CREST - LINE - 8, PAL.mono, (_x, y) => face(y));
    p.markRect(0, CREST - 5, w, 2, PAL.enemyDark);
    // Gun ports (closed): a housing proud of the plate, a slit in it, a stub barrel laid along the plate ahead of it.
    for (const dx of PORT_AT) {
      const x = MID + dx - 4;
      const y = LINE + 17;
      p.rect(x - 1, y - 1, 10, 6, PAL.monoDeep, (_i, j) => face(j) + M.port);
      p.rect(x, y, 8, 4, PAL.monoDark, (_i, j) => face(j) + M.port);
      p.rect(x + 1, y + 1, 6, 2, PAL.outline, (_i, j) => face(j) + M.port - M.slit);
      p.rect(x + 3, y - 6, 2, 6, PAL.monoDark, (_i, j) => face(j) + M.barrel);
    }
    // The bay mouths, shut: a frame through the teeth and the bumper, two ribbed leaves meeting down the middle, one plate from the ground up to the glacis.
    for (const dx of MONO_BAY.at) {
      const x = MID + dx - MONO_BAY.w / 2;
      const leaf = (_i: number, j: number) => doorFace(j) - M.leaf;
      p.rect(x - 1, 0, MONO_BAY.w + 2, MONO_BAY.h + 1, PAL.monoDeep, (_i, j) => doorFace(j) + M.frame);
      p.rect(x, 1, MONO_BAY.w, MONO_BAY.h - 1, PAL.monoDark, leaf);
      for (let y = 5; y < MONO_BAY.h - 3; y += 4) p.rect(x + 2, y, MONO_BAY.w - 4, 1, PAL.mono, (i, j) => leaf(i, j) + M.rib);
      p.rect(x + MONO_BAY.w / 2 - 1, 1, 2, MONO_BAY.h - 1, PAL.monoDeep, (i, j) => leaf(i, j) - M.seam);
      p.markRect(x, MONO_BAY.h - 3, MONO_BAY.w, 2, PAL.enemyDark);
    }
    // The running lamps (lit by the view), each in a housing proud of the glacis.
    for (const l of MONO_LAMPS) {
      p.rect(l.x - 1, l.y - 1, 4, 4, PAL.monoDeep, (_i, j) => face(j) + M.lamp);
      p.rect(l.x, l.y, 2, 2, PAL.lampOff, (_i, j) => face(j) + M.lamp + M.lens);
    }
    // The crest, rounding the glacis over into the deck.
    p.rect(0, CREST, w, DECK - CREST, PAL.mono, (_x, y) => face(y));
    // Closed bay doors and gun cupolas on the deck.
    const door = (cx: number, y: number, dw: number, dh: number) => {
      const x = cx - dw / 2;
      p.rect(x - 2, y - 2, dw + 4, dh + 4, PAL.monoDeep, M.deck + M.coaming);
      p.rect(x, y, dw, dh, PAL.monoDark, M.deck + M.doorLeaf);
      p.rect(cx - 1, y, 2, dh, PAL.monoDeep, M.deck + M.doorLeaf - M.seam);
      for (let ry = y + 4; ry < y + dh - 2; ry += 6) {
        p.rect(x + 2, ry, dw / 2 - 4, 1, PAL.mono, M.deck + M.doorLeaf + M.rib);
        p.rect(cx + 2, ry, dw / 2 - 4, 1, PAL.mono, M.deck + M.doorLeaf + M.rib);
      }
      p.markRect(x, y, dw, 2, PAL.enemyDark);
      p.markRect(x, y + dh - 2, dw, 2, PAL.enemyDark);
      for (let hy = y + 6; hy < y + dh - 4; hy += 10) {
        p.rect(x - 2, hy, 2, 3, PAL.monoHi, M.deck + M.hinge);
        p.rect(x + dw, hy, 2, 3, PAL.monoHi, M.deck + M.hinge);
      }
    };
    for (const dx of [-66, 0, 66]) door(MID + dx, DECK + 9, 48, 34);
    for (const dx of [-33, 33]) door(MID + dx, DECK + 70, 44, 28);
    // Gun cupolas: an armoured dome on its ring, a vision slit let into it, a stub of barrel to the front.
    const cupola = (cx: number, cy: number) => {
      const domed = (x: number, y: number) => {
        const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy);
        return d > 7 ? M.cupolaFoot : M.cupolaFoot + (M.cupola - M.cupolaFoot) * dome(1 - d / 7);
      };
      p.disc(cx, cy + 1, 8, PAL.monoDeep, M.cupolaFoot);
      p.disc(cx, cy, 7, PAL.monoMid, domed);
      p.rect(cx - 1, cy - 14, 3, 10, PAL.monoDeep, (x, y) => Math.max(domed(x, y), M.cupolaGun - 0.3));
      p.rect(cx, cy - 13, 1, 8, PAL.monoMid, (x, y) => Math.max(domed(x, y), M.cupolaGun));
      p.rect(cx - 2, cy - 2, 5, 2, PAL.outline, (x, y) => domed(x, y) - M.slit);
    };
    for (const dx of [-80, 80]) cupola(MID + dx, DECK + 84);
  });
}

/**
 * The left tread's housing, front up: the fender outside the field, the outer guard, the run (left
 * clear behind its rounded front for the moving links, but for the braces across it), and the heavy
 * inner rail. The guards and the run round over at the front.
 */
function tread(): LitPicture {
  const t = MONO.tread;
  const run0 = t.margin + t.outer;
  const inner = run0 + TREAD_RUN;
  return paint(t.margin + t.w, MONO.h, (p) => {
    p.rect(0, 1, t.margin, MONO.h - 1, PAL.monoDark, rolled(T.fender, 1, T.guardRows));
    p.rect(t.margin, 1, t.outer, MONO.h - 1, PAL.monoDeep, rolled(T.outer, 1, T.guardRows));
    // The front, where the links come round, rounded at its corners; the gap where it meets the run.
    const front = rolled(T.run + T.grouser, 0, T.frontRows);
    p.rect(run0 + 3, 0, TREAD_RUN - 6, 1, PAL.outline, front);
    p.rect(run0 + 1, 1, TREAD_RUN - 2, 1, PAL.treadLink, front);
    p.rect(run0, 2, TREAD_RUN, 1, PAL.treadLink, front);
    p.rect(run0, 3, TREAD_RUN, 1, PAL.outline, (x, y) => front(x, y) - T.gap);
    // The inner rail: dark at its edges, its top between, bolted.
    const rail = rolled(T.inner, 1, T.guardRows);
    p.rect(inner, 1, t.inner, MONO.h - 1, PAL.monoDeep, (x, y) => rail(x, y) - 0.5);
    p.rect(inner + 1, 2, 2, MONO.h - 2, PAL.monoMid, rail);
    for (let y = 10; y < MONO.h; y += 16) p.px(inner + 2, y, PAL.monoLip, T.inner + T.rivet);
    // Braces over the run, guard to guard: the first carries the hull's crest across, the rest every plate or two of deck.
    for (let y = CREST; y < MONO.h; y += 68) {
      p.rect(t.margin, y, t.w, 6, PAL.monoDark, T.brace);
      for (let x = run0 + 4; x < inner; x += 11) p.px(x, y + 3, PAL.monoHi, T.brace + T.rivet);
    }
  });
}

/** A link of the run, front up, repeating along it: a heavy plate with a grouser bar along its leading edge, two guide horns, a bar between them, and its pins. */
function link(): LitPicture {
  const w = TREAD_RUN;
  const h = MONO.tread.link;
  const bar = T.run + T.grouser;
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.enemyTread, T.run);
    p.rect(1, 0, w - 2, 3, PAL.treadLink, bar);
    p.rect(0, h - 1, w, 1, PAL.outline, T.run - T.gap);
    for (const x of [Math.round(w / 4), Math.round((3 * w) / 4)]) p.rect(x - 2, 3, 4, 3, PAL.monoDeep, T.run + T.horn);
    p.rect(Math.round(w / 4) + 4, 4, Math.round(w / 2) - 8, 1, PAL.treadLink, bar);
    for (const x of [1, w - 3]) p.rect(x, 4, 2, 2, PAL.treadLink, bar);
  });
}

/**
 * A bay standing open, laid over its shut doors: looking down through the glacis onto the ramp,
 * running from the bay's floor at the back down to the ground at the bumper's lip, ribbed, a rail down
 * each side; the doors drawn back into the frame's sides and the lintel at the back, at the hull's face.
 */
function bay(): LitPicture {
  const { w, h } = MONO_BAY;
  const frame = (_x: number, y: number) => doorFace(y) + M.frame;
  const ramp = (_x: number, y: number) => B.lip + ((B.floor - B.lip) * (y + 0.5)) / (h - 2);
  return paint(w, h, (p) => {
    p.rect(0, 0, w, h, PAL.monoDeep, frame);
    p.rect(2, 0, w - 4, h - 2, PAL.monoDark, ramp);
    for (let y = 0; y < h - 4; y += 4) p.rect(4, y, w - 8, 1, PAL.mono, (x, j) => ramp(x, j) + B.rib);
    p.rect(2, 0, 1, h - 2, PAL.monoMid, (x, y) => ramp(x, y) + B.rail);
    p.rect(w - 3, 0, 1, h - 2, PAL.monoMid, (x, y) => ramp(x, y) + B.rail);
    p.rect(0, 0, 2, h, PAL.enemyDark, frame);
    p.rect(w - 2, 0, 2, h, PAL.enemyDark, frame);
    p.rect(0, h - 2, w, 2, PAL.monoDeep, frame);
  });
}

export function monolithPictures(): Entry[] {
  return [
    ['mono_body', body()],
    ['mono_tread', tread()],
    ['mono_track', link()],
    ['mono_bay', bay()],
  ];
}

export const FAMILY: LitFamily = {
  id: 'monolith',
  title: 'The Monolith',
  pictures: monolithPictures,
  pending: [],
  exempt: {},
};
