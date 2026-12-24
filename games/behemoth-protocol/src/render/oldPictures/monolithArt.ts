import Phaser from 'phaser';
import { Rng } from '../../sim/rng';
import { canvasTexture, type Painter } from '../painter';
import { PURSUIT } from '../../content/tuning';
import { PAL } from '../palette';

/**
 * The Monolith's prow (SPEC §4.4, §11.1), generated at boot like every other sprite. One enormous
 * tank seen from above, front up (it's only ever at the frame's foot, so it's drawn in screen terms
 * and never turned): two great treads, one down each edge of the field, and between them its hull:
 * a bow of ram teeth, a bumper, and a glacis with gun ports, two bay mouths, and running lamps; behind that a crest,
 * then a deck of heavy plates with closed bay doors and gun cupolas, all in the enemy's rust gone
 * dark. The hull is one texture, centered on the field; a tread is its own (`mono_tread`, the left
 * one; the right is it flipped), because the field's width changes with the resolution and the
 * treads stand at its edges. The treads' moving links and the lamps are `MonolithView`'s.
 */

/** The prow's geometry (texture pixels; y 0 is the tips of its teeth, and grows toward its rear). */
export const MONO = {
  /** The hull: wider than the widest field (640: 384 px) with room for a shake either side; centered on the field. */
  w: 448,
  /** From its teeth back: past the foot of the tallest frame wherever the prow stands in it. */
  h: 400,
  /** The ram teeth (and the treads' fronts) stand this far ahead of the sim's prow line: over a caught hull they bite into its rear. */
  teeth: 5,
  /**
   * A tread, at an edge of the field: `w` of it shows (the `outer` guard at the field's edge, the
   * links' run, the `inner` guard against the hull), and its texture carries `margin` more outside
   * the field for a shake. `link` is a link's pitch: the moving links' texture repeats every that
   * many pixels. `front` is where the links' run starts, behind the rounded front they wrap over.
   */
  tread: { w: 48, margin: 24, outer: 2, inner: 4, link: 8, front: 4 },
};

/** The width of a tread's run of links, between its guards. */
export const TREAD_RUN = MONO.tread.w - MONO.tread.outer - MONO.tread.inner;

/** The prow line's texture y: the teeth stand ahead of it. */
const LINE = MONO.teeth;
/** The glacis meets the deck here: a crest across the whole width, carried over the treads as a brace. */
const CREST = 38;
/** The deck starts under the crest. */
const DECK = CREST + 5;
/** The hull's middle across its texture: what stands on it is placed from here, to stay between the treads. */
const MID = MONO.w / 2;

/** Half the hull that shows between the treads on a field `fieldW` wide. */
export const hullHalf = (fieldW: number): number => fieldW / 2 - MONO.tread.w;

/** The running lamps across the glacis, as offsets from the hull's middle (the outer ones are under the treads on a narrow field). */
const LAMP_AT = [0, 48, -48, 96, -96, 136, -136];
/** The gun ports between them. */
const PORT_AT = [24, -24, 120, -120];

/**
 * The two bay mouths in the bow, where the sim rolls its units out (`PURSUIT.bays.offset` either
 * side of the hull's middle): each `w` wide, from the bumper's lip back to `h`. Their shut doors
 * are in the hull's texture; `mono_bay` is a mouth standing open, laid over one by the view.
 */
export const MONO_BAY = { w: 26, h: 31, at: [-PURSUIT.bays.offset, PURSUIT.bays.offset] as const };

/** The running lamps on the glacis (texture pixels, the top-left of each 2×2 lamp), for the view to light. */
export const MONO_LAMPS: readonly { x: number; y: number }[] = LAMP_AT.map((dx) => ({ x: MID + dx - 1, y: LINE + 12 }));

/** The lamps that show between the treads on a field `fieldW` wide (a lamp under a tread isn't lit). */
export function lampsShown(fieldW: number): readonly { x: number; y: number }[] {
  const half = hullHalf(fieldW);
  return MONO_LAMPS.filter((l) => Math.abs(l.x + 1 - MID) <= half - 4);
}

export function makeMonolith(scene: Phaser.Scene): void {
  canvasTexture(scene, 'mono_body', MONO.w, MONO.h, (p) => {
    paintDeck(p);
    paintBow(p);
    paintCrest(p);
    paintBays(p);
  });
  canvasTexture(scene, 'mono_tread', MONO.tread.margin + MONO.tread.w, MONO.h, paintTread);
  // A bay standing open: dark inside, a ramp running down to the bumper's lip, its edges lit.
  canvasTexture(scene, 'mono_bay', MONO_BAY.w, MONO_BAY.h, (p) => {
    const { w, h } = MONO_BAY;
    p.rect(0, 0, w, h, PAL.monoDeep);
    p.rect(2, 0, w - 4, h - 2, PAL.outline);
    // The ramp: plates lighter toward the daylight at its foot, a rail down each side.
    for (let y = 0; y < h - 4; y += 4) p.rect(4, y, w - 8, 1, y < 8 ? PAL.monoMid : y < 18 ? PAL.mono : PAL.monoDark);
    p.rect(2, 0, 1, h - 2, PAL.monoHi);
    p.rect(w - 3, 0, 1, h - 2, PAL.monoHi);
    // The doors drawn back into the frame's sides, rust along their edges.
    p.rect(0, 0, 2, h, PAL.enemyDark);
    p.rect(w - 2, 0, 2, h, PAL.enemyDark);
    p.rect(0, h - 2, w, 2, PAL.monoDeep);
  });
  // A tread's links, front up, repeating along its run: each a heavy plate, lit along its leading edge.
  canvasTexture(scene, 'mono_track', TREAD_RUN, MONO.tread.link, (p) => {
    const w = TREAD_RUN;
    const h = MONO.tread.link;
    p.rect(0, 0, w, h, PAL.enemyTread);
    p.rect(1, 0, w - 2, 1, PAL.treadLinkHi);
    p.rect(1, 1, w - 2, 2, PAL.treadLink);
    p.rect(0, h - 1, w, 1, PAL.outline);
    // Two rows of guide horns, a grouser bar between them, and the pins at the ends.
    for (const x of [Math.round(w / 4), Math.round((3 * w) / 4)]) p.rect(x - 2, 3, 4, 3, PAL.monoDeep);
    p.rect(Math.round(w / 4) + 4, 4, Math.round(w / 2) - 8, 1, PAL.treadLink);
    for (const x of [1, w - 3]) p.rect(x, 4, 2, 2, PAL.treadLinkHi);
  });
}

/**
 * The left tread, front up: outside the field a fender (`margin`), then the outer guard, the run
 * the links move down, and the inner guard against the hull. The run is left clear behind its
 * rounded front (the view lays the moving links under this), but for the braces that cross it.
 */
function paintTread(p: Painter): void {
  const t = MONO.tread;
  const run0 = t.margin + t.outer;
  const inner = run0 + TREAD_RUN;
  // The fender outside the field, and the outer guard at its edge.
  p.rect(0, 1, t.margin, MONO.h - 1, PAL.monoDark);
  p.rect(t.margin, 1, t.outer, MONO.h - 1, PAL.monoDeep);
  // The front, where the links come round: rounded at its corners, catching the light.
  p.rect(run0 + 3, 0, TREAD_RUN - 6, 1, PAL.outline);
  p.rect(run0 + 1, 1, TREAD_RUN - 2, 1, PAL.treadLinkHi);
  p.rect(run0, 2, TREAD_RUN, 1, PAL.treadLink);
  p.rect(run0, 3, TREAD_RUN, 1, PAL.outline);
  // The inner guard: a heavy rail, lit down its middle, bolted, its shadow on the hull side.
  p.rect(inner, 1, t.inner, MONO.h - 1, PAL.monoDeep);
  p.rect(inner + 1, 2, 2, MONO.h - 2, PAL.monoMid);
  p.rect(inner + 1, 2, 1, MONO.h - 2, PAL.monoHi);
  for (let y = 10; y < MONO.h; y += 16) p.px(inner + 2, y, PAL.monoLip);
  // Braces over the run, guard to guard: the first carries the hull's crest across, the rest every plate or two of deck.
  for (let y = CREST; y < MONO.h; y += 68) {
    p.rect(t.margin, y, t.w, 6, PAL.monoDark);
    p.rect(t.margin, y, t.w, 1, PAL.monoLip);
    p.rect(t.margin, y + 1, t.w, 1, PAL.monoHi);
    p.rect(t.margin, y + 5, t.w, 1, PAL.monoDeep);
    for (let x = run0 + 4; x < inner; x += 11) p.px(x, y + 3, PAL.monoHi);
  }
}

/** The deck behind the crest: heavy plates in staggered rows, riveted, grimed, darker toward the rear. */
function paintDeck(p: Painter): void {
  const rng = new Rng(0x40d0);
  p.rect(0, DECK, MONO.w, MONO.h - DECK, PAL.mono);
  const rowH = 34;
  const colW = 56;
  for (let r = 0, y = DECK; y < MONO.h; r++, y += rowH) {
    const base = r < 3 ? PAL.mono : r < 6 ? PAL.monoDark : PAL.monoDeep;
    p.rect(0, y, MONO.w, rowH, base);
    for (let x = r % 2 === 0 ? -colW / 2 : 0; x < MONO.w; x += colW) {
      // Seam at the plate's top and left, lit just under the top; a rivet in each corner.
      p.rect(x, y, colW, 1, PAL.monoDeep);
      p.rect(x, y, 1, rowH, PAL.monoDeep);
      p.rect(x + 1, y + 1, colW - 1, 1, r < 3 ? PAL.monoMid : PAL.mono);
      for (const [dx, dy] of [[3, 3], [colW - 4, 3], [3, rowH - 4], [colW - 4, rowH - 4]] as const) p.px(x + dx, y + dy, PAL.monoHi);
    }
    p.speckle(rng, 0, y + 2, MONO.w, rowH - 2, 60, PAL.monoDark);
    p.speckle(rng, 0, y + 2, MONO.w, rowH - 2, 18, PAL.monoMid);
  }
}

/** The bow, the hull's whole width (the treads cover its ends): ram teeth, the bumper, and the glacis with its gun ports and lamps. */
function paintBow(p: Painter): void {
  const w = MONO.w;
  // Teeth along the bumper, standing ahead of the prow line.
  for (let x = 2; x + 4 <= w; x += 7) {
    p.rect(x, LINE - 3, 4, 3, PAL.monoDeep);
    p.rect(x + 1, LINE - 5, 2, 2, PAL.monoDeep);
    p.rect(x + 1, LINE - 3, 2, 3, PAL.monoMid);
    p.px(x + 1, LINE - 4, PAL.monoLip);
    p.px(x + 1, LINE - 3, PAL.monoLip);
  }
  // The bumper: a thick bar, lit along its top, bolted.
  p.rect(0, LINE, w, 8, PAL.monoMid);
  p.rect(0, LINE, w, 1, PAL.monoLip);
  p.rect(0, LINE + 7, w, 1, PAL.monoDeep);
  for (let x = 8; x < w; x += 12) p.px(x, LINE + 3, PAL.monoDeep);
  // The glacis, sloping up to the crest, the enemy's rust in a band across it.
  p.rect(0, LINE + 8, w, CREST - LINE - 8, PAL.mono);
  p.rect(0, LINE + 8, w, 1, PAL.monoHi);
  p.rect(0, LINE + 9, w, 1, PAL.monoDark);
  p.rect(0, CREST - 5, w, 2, PAL.enemyDark);
  // Gun ports (closed): a slit with a stub barrel standing out of it.
  for (const dx of PORT_AT) {
    const x = MID + dx - 4;
    const y = LINE + 17;
    p.rect(x - 1, y - 1, 10, 6, PAL.monoDeep);
    p.rect(x, y - 1, 8, 1, PAL.monoLip);
    p.rect(x, y, 8, 4, PAL.monoDark);
    p.rect(x + 1, y + 1, 6, 2, PAL.outline);
    p.rect(x + 3, y - 6, 2, 6, PAL.monoDeep);
    p.px(x + 3, y - 6, PAL.monoHi);
    p.px(x + 3, y - 5, PAL.monoMid);
  }
  // The bay mouths, shut: a frame through the teeth and the bumper, two ribbed leaves meeting down the middle.
  for (const dx of MONO_BAY.at) {
    const x = MID + dx - MONO_BAY.w / 2;
    p.rect(x - 1, 0, MONO_BAY.w + 2, MONO_BAY.h + 1, PAL.monoDeep);
    p.rect(x, 1, MONO_BAY.w, MONO_BAY.h - 1, PAL.monoDark);
    p.rect(x, 1, MONO_BAY.w, 1, PAL.monoLip);
    for (let y = 5; y < MONO_BAY.h - 3; y += 4) p.rect(x + 2, y, MONO_BAY.w - 4, 1, PAL.mono);
    p.rect(x + MONO_BAY.w / 2 - 1, 1, 2, MONO_BAY.h - 1, PAL.monoDeep);
    p.rect(x, MONO_BAY.h - 3, MONO_BAY.w, 2, PAL.enemyDark);
  }
  // The running lamps (lit by the view).
  for (const l of MONO_LAMPS) {
    p.rect(l.x - 1, l.y - 1, 4, 4, PAL.monoDeep);
    p.rect(l.x, l.y, 2, 2, PAL.lampOff);
  }
}

/** The crest where the glacis meets the deck, the whole width over. */
function paintCrest(p: Painter): void {
  p.rect(0, CREST, MONO.w, 1, PAL.monoLip);
  p.rect(0, CREST + 1, MONO.w, 2, PAL.monoHi);
  p.rect(0, CREST + 3, MONO.w, 1, PAL.monoMid);
  p.rect(0, CREST + 4, MONO.w, 1, PAL.monoDeep);
}

/** Closed bay doors and gun cupolas on the deck (they do nothing yet), all between the treads on the narrowest field. */
function paintBays(p: Painter): void {
  const door = (cx: number, y: number, w: number, h: number) => {
    const x = cx - w / 2;
    p.rect(x - 2, y - 2, w + 4, h + 4, PAL.monoDeep);
    p.rect(x - 2, y - 2, w + 4, 1, PAL.monoHi);
    p.rect(x, y, w, h, PAL.monoDark);
    // Two leaves meeting down the middle, ribbed across, the enemy's rust along their ends.
    p.rect(cx - 1, y, 2, h, PAL.monoDeep);
    for (let ry = y + 4; ry < y + h - 2; ry += 6) {
      p.rect(x + 2, ry, w / 2 - 4, 1, PAL.mono);
      p.rect(cx + 2, ry, w / 2 - 4, 1, PAL.mono);
    }
    p.rect(x, y, w, 2, PAL.enemyDark);
    p.rect(x, y + h - 2, w, 2, PAL.enemyDark);
    // Hinges at the outer edges.
    for (let hy = y + 6; hy < y + h - 4; hy += 10) {
      p.rect(x - 2, hy, 2, 3, PAL.monoHi);
      p.rect(x + w, hy, 2, 3, PAL.monoHi);
    }
  };
  for (const dx of [-66, 0, 66]) door(MID + dx, DECK + 9, 48, 34);
  for (const dx of [-33, 33]) door(MID + dx, DECK + 70, 44, 28);
  // Gun cupolas: armored domes with a stub of barrel to the front.
  const cupola = (cx: number, cy: number) => {
    p.disc(cx, cy + 1, 8, PAL.monoDeep);
    p.disc(cx, cy, 7, PAL.monoMid, PAL.monoHi, PAL.monoDark);
    p.rect(cx - 1, cy - 14, 3, 10, PAL.monoDeep);
    p.rect(cx, cy - 13, 1, 8, PAL.monoHi);
    p.rect(cx - 2, cy - 2, 5, 2, PAL.outline);
  };
  for (const dx of [-80, 80]) cupola(MID + dx, DECK + 84);
}
