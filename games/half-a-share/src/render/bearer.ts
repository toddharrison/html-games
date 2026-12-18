// The bearer (SPEC 12.7): one picture of the hireling from behind, read left to right as they stand with their back to
// the player: what the left hand holds, the figure with its pack on, what the right hand holds, the belt's hook and
// its lantern, the belt's things, and the spare light in the pack. Pixel art as the figures in the Deep are: every
// part is written out a pixel a character (or placed a pixel at a time along an arm, or up a flame), in the figures'
// own colours with their shades, and a dark line is put round all of it. Nothing is a shape call, and nothing is
// scaled. A torch's length is its life, a candle's its height, a lantern's oil stands in its glass; its shutters, its
// wick, and its flame are as the sim has them. Not lit by the Deep: the hireling knows their own body and hands in the
// dark. What it shows is a `Bearer`, worked out from the state by ui/strips.ts.

import type { Grade, PLACES } from '../content/body.ts';
import type { Height, Hood, Wick } from '../content/flames.ts';
import type { ItemName } from '../content/items.ts';
import { CAST_LOOK, FIGHT_LOOK, FLAME_LOOK, STRIP_LOOK } from '../content/light.ts';
import { BOOT, COAT, EDGE, HOOD, PACK, ROLL, SKIN, STEEL } from './bodies.ts';
import { noise, ramp } from './noise.ts';

/** The picture's size in art pixels: the canvas `drawBearer` is given is exactly this. */
export const BEARER_ART = { w: 128, h: 40 } as const;

/** Its five parts, each the first and last column (art pixels from the left) its things keep to. */
export const BEARER_PARTS = { left: [0, 23], figure: [24, 55], right: [56, 83], belt: [84, 103], spare: [104, 127] } as const;

/** How much is left of a flame, as the screen's words step it (ui/hands.ts `lifeOf`). */
export type LifeStep = 'full' | 'most' | 'half' | 'low' | 'guttering' | 'end' | 'spent' | 'empty';

/** A flame as the picture shows it. */
export interface Burning {
  lit: boolean;
  step: LifeStep;
  /** How a hand holds it; carried anywhere else. */
  height: Height;
  hood: Hood;
  wick: Wick;
  /** How far it gutters as drawn, 0 to 100: its last stretch, or shaking hands (as the Deep draws it). */
  gutter: number;
  /** How far a take has shrunk it, 0 to 100. */
  shrunk: number;
}

/** One thing carried. */
export interface Thing {
  id: number;
  kind: ItemName;
  /** What is left of a flame's life, or of a lantern's or a flask's oil, 0 to 1; null for a thing with none. */
  left: number | null;
  flame: Burning | null;
}

/** A place's wounds: the worst still open and the worst bound (0: none), and whether any bleeds this turn. */
export interface Mark {
  open: Grade | 0;
  bound: Grade | 0;
  bleeds: boolean;
}
export type Marks = Record<(typeof PLACES)[number], Mark>;

export interface Hand {
  thing: Thing | null;
  /** A wound or worse in its arm: empty, it hangs open. */
  weak: boolean;
}

/** What the bearer's picture shows. */
export interface Bearer {
  /** The body's id: its own time for breath and trembling. */
  id: number;
  /** Left, right. */
  hands: [Hand, Hand];
  hook: Thing | null;
  belt: Thing[];
  /** The pack's torches, candles, lanterns, and flasks. */
  spare: Thing[];
  marks: Marks;
  /** A breath every so many ms, and how deep (1 at rest): the Deep's own (render/bodies.ts `breathOf`). */
  breath: { every: number; deep: number };
  winded: boolean;
  /** `fearShown`: shaking from 2. */
  fear: 0 | 1 | 2 | 3;
  /** Blood left, 0 to 1. */
  blood: number;
  heavy: boolean;
  down: boolean;
  cold: boolean;
  dead: boolean;
}

// ---- Pixels ----

type RGB = readonly number[];
type Inks = Record<string, RGB>;

/** A picture being made, one RGBA pixel an art pixel: clear until a pixel is placed. */
export interface Pixels {
  w: number;
  h: number;
  rgba: Uint8ClampedArray;
}

function pixelsOf(w: number, h: number): Pixels {
  return { w, h, rgba: new Uint8ClampedArray(w * h * 4) };
}

/** Place one pixel (nothing outside the picture). */
function dot(p: Pixels, x: number, y: number, c: RGB): void {
  if (x < 0 || y < 0 || x >= p.w || y >= p.h) return;
  const i = (y * p.w + x) * 4;
  p.rgba[i] = c[0]!;
  p.rgba[i + 1] = c[1]!;
  p.rgba[i + 2] = c[2]!;
  p.rgba[i + 3] = 255;
}

/** Place a picture written out a pixel a character, its top left at (x, y): each character's ink, `.` nothing. */
function stamp(p: Pixels, rows: readonly string[], x: number, y: number, inks: Inks): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!;
    for (let k = 0; k < row.length; k++) if (row[k] !== '.') dot(p, x + k, y + r, inks[row[k]!]!);
  }
}

/** The dark line round everything placed so far, as round the figures in the Deep. */
function edge(p: Pixels): void {
  const at = (x: number, y: number) => x >= 0 && y >= 0 && x < p.w && y < p.h && p.rgba[(y * p.w + x) * 4 + 3]! > 0;
  const line: number[] = [];
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (!at(x, y) && (at(x + 1, y) || at(x - 1, y) || at(x, y + 1) || at(x, y - 1))) line.push(x, y);
  for (let i = 0; i < line.length; i += 2) dot(p, line[i]!, line[i + 1]!, EDGE);
}

/** Put a picture on a canvas its own size, a canvas pixel to an art pixel, in place of whatever was there. */
export function show(g: CanvasRenderingContext2D, p: Pixels): void {
  const img = g.createImageData(p.w, p.h);
  img.data.set(p.rgba);
  g.putImageData(img, 0, 0);
}

// ---- Inks ----

const shade = (c: RGB, k: number): RGB => c.map((v) => Math.min(255, v * k));

/** Each character's colour: the figure's are the Deep's own (bodies.ts), with their shades; the things' beside them. */
const INKS: Inks = {
  // The figure: hood, coat and sleeve, pack, roll, straps and buckle, legs, boots, skin.
  u: shade(HOOD, 1.15),
  o: HOOD,
  O: shade(HOOD, 0.82),
  c: COAT,
  a: shade(COAT, 0.86),
  C: shade(COAT, 0.72),
  q: shade(PACK, 1.18),
  p: PACK,
  P: shade(PACK, 0.75),
  Q: shade(PACK, 0.42),
  r: ROLL,
  R: shade(ROLL, 0.8),
  x: [70, 44, 30],
  z: STEEL,
  l: shade(COAT, 0.62),
  L: shade(COAT, 0.48),
  b: shade(BOOT, 1.35),
  B: BOOT,
  s: SKIN,
  S: shade(SKIN, 0.8),
  // A torch: its shaft, the pitch of its head, the head alight, burnt out.
  t: [106, 71, 40],
  T: [80, 54, 30],
  h: [92, 66, 44],
  H: [58, 40, 28],
  e: [184, 64, 26],
  K: [64, 56, 52],
  // A candle and its wick.
  w: [224, 212, 180],
  W: [186, 174, 146],
  k: [40, 32, 28],
  // A lantern: brass, iron, its glass dark and lit, the glass of its font and the dark in it, oil.
  y: [150, 124, 76],
  m: [110, 90, 56],
  M: [62, 50, 34],
  i: [96, 96, 102],
  I: STEEL,
  g: [34, 38, 44],
  A: [84, 62, 34],
  G: [96, 108, 112],
  f: [28, 32, 36],
  n: [176, 124, 44],
  N: [204, 152, 60],
  // Leather, rope, bread, sackcloth, chalk, flint, cork.
  d: [112, 80, 52],
  D: [86, 60, 40],
  j: [176, 150, 100],
  J: [140, 116, 74],
  v: [168, 120, 70],
  V: [128, 86, 48],
  E: [150, 132, 100],
  F: [118, 102, 76],
  '1': [232, 228, 214],
  '2': [196, 192, 180],
  '3': [108, 110, 116],
  '4': [152, 154, 158],
  '5': [150, 112, 66],
};

/** The flame's own colours, hottest first (glow.ts `drawFlame`'s). */
const FIRE: readonly RGB[] = [[255, 243, 196], [255, 199, 102], [245, 138, 44], [184, 64, 26]];

function inksOf(tint: (c: RGB) => RGB): Inks {
  const out: Inks = {};
  for (const k of Object.keys(INKS)) out[k] = tint(INKS[k]!);
  return out;
}

// ---- The figure ----

// From behind, on its feet: the hood; the roll, the shoulders, and the pack; the coat's skirt; the legs and boots.
const HEAD = [
  '.....uooooo.....',
  '....uooooooO....',
  '....uooooooO....',
  '....oooooooO....',
  '....oooooooO....',
  '....OooooooO....',
  '.....OOOOOO.....',
];
const BACK = [
  '...rrrrrrrrrR...',
  '.ccrRrrrrrRrRcc.',
  'cccRRRRRRRRRRccC',
  'cccqppppppppPccC',
  '.ccqppppppppPcC.',
  '.ccqppppppppPcC.',
  '.ccPPPPPPPPPPcC.',
  '.ccqpppxxpppPcC.',
  '.ccqpppzzpppPcC.',
  '.ccqppppppppPcC.',
  '.ccPPPPPPPPPPcC.',
];
/** The pack when the load is heavy: wider, and hanging lower. */
const FULL = [
  '.qqppppppppppPP.',
  '.qpppppppppppPP.',
  '.qpppppppppppPP.',
  '.PPPPPPPPPPPPPP.',
  '.qppppxxpppppPP.',
  '.qppppzzpppppPP.',
  '.qpppppppppppPP.',
  '.qpppppppppppPP.',
  '.qpppppppppppPP.',
  '..PPPPPPPPPPPP..',
];
const SKIRT = ['..ccccccCccccC..', '..ccccccCccccC..', '..ccccccCccccC..', '..CCCCCCCCCCCC..'];
const LEGS = [
  '...lllL..lllL...',
  '...lllL..lllL...',
  '...lllL..lllL...',
  '...lllL..lllL...',
  '...lllL..lllL...',
  '...lllL..lllL...',
  '...bbbB..bbbB...',
  '...bbbB..bbbB...',
  '..bbbbB..bbbbB..',
];

// Lying where it fell, head to the left, the pack uppermost: awake, up on its forearms; out cold or dead, flat.
const AWAKE = [
  '.............rrpppppppp...............',
  '............rRqpppppppPP..............',
  '....uoooo...rRqppxzpppPP..............',
  '...uoooooo..rRqpppppppPP..............',
  '...ooooooO.cRRPPPPPPPPPP..............',
  '...ooooooOccccccccccccccc.............',
  '...OoooooOcccccccccccccccllllllll.....',
  '....OOOOO.accccccccccccCClllllllLbbbb.',
  '..........aacccccccccCCCCllllllllbbbB.',
  '..........aaC...CCCCCCCCLLLLLLLLLbbbB.',
  '.sSaaaaaaaaa..........................',
];
const FLAT = [
  '.............rrpppppppp...............',
  '............rRqpppppppPP..............',
  '............rRqppxzpppPP..............',
  '............rRqpppppppPP..............',
  '............RRPPPPPPPPPP..............',
  '....uoooo..ccccccccccccc..............',
  '...uoooooocccccccccccccccllllllll.....',
  '...ooooooOccccccccccccccClllllllLbbbb.',
  '...ooooooOaaaaacccccccCCCllllllllbbbB.',
  '...OoooooOCaaaaaCCCCCCCCLLLLLLLLLbbbB.',
  'sSaaaaaaaaaaaa........................',
];

/** A hand closed on what it holds, and an open one from behind, its fingers up and its thumb out (empty and weak, it hangs: fingers down). */
const FIST = ['sssS', 'sSsS', 'SssS'];
const OPEN = ['.sSs.', '.sSs.', 'ssssS', 'ssssS', '.ssS.', '..S..'];

/** Where the figure's sprite is put, and each hand's middle column: the left, the right. */
const FIGURE = { x: 32, y: 8 } as const;
const LYING = { x: 22, y: 28 } as const;
const HANDS = [17, 62] as const;

/** Where a wound shows: its middle, and the stretch a binding goes across (columns if `flat`, else rows). */
interface Spot {
  x: number;
  y: number;
  lo: number;
  hi: number;
  flat: boolean;
}

/** Each place on the lying figure, from its sprite's corner: awake (its head up), and flat. */
function lyingSpots(x: number, y: number, flat: boolean): Record<keyof Marks, Spot> {
  const head = flat ? 7 : 4;
  return {
    head: { x: x + 6, y: y + head, lo: y + head - 2, hi: y + head + 2, flat: false },
    leftArm: { x: x + 11, y: y + 8, lo: y + 8, hi: y + 9, flat: false },
    rightArm: { x: x + 6, y: y + 10, lo: y + 10, hi: y + 10, flat: false },
    body: { x: x + 17, y: y + 7, lo: y + 5, hi: y + 9, flat: false },
    leftLeg: { x: x + 27, y: y + 6, lo: y + 6, hi: y + 7, flat: false },
    rightLeg: { x: x + 30, y: y + 8, lo: y + 8, hi: y + 9, flat: false },
  };
}

/** A place's wounds: a pale binding across it, as thick as the bound wound is bad; the open one over it, dark red, bigger as it is worse. */
function mark(p: Pixels, m: Mark, at: Spot): void {
  for (let k = 0; k < m.bound; k++) {
    for (let v = at.lo; v <= at.hi; v++) {
      const c = v === at.hi ? shade(FIGHT_LOOK.bound, 0.8) : FIGHT_LOOK.bound;
      if (at.flat) dot(p, v, at.y - (m.bound >> 1) + k, c);
      else dot(p, at.x - (m.bound >> 1) + k, v, c);
    }
  }
  for (let j = 0; j < m.open; j++) for (let k = 0; k < m.open; k++) dot(p, at.x - (m.open >> 1) + k, at.y - (m.open >> 1) + j, j + k === 0 && m.open > 1 ? shade(FIGHT_LOOK.wound, 1.35) : FIGHT_LOOK.wound);
}

/**
 * An arm from the shoulder (jx, jy) out to the wrist (wx, wy), a column at a time, sagging at the elbow: the sleeve,
 * lighter above and darker beneath. Gives the place a wound in it shows.
 */
function arm(p: Pixels, inks: Inks, jx: number, jy: number, wx: number, wy: number): Spot {
  const n = Math.abs(wx - jx);
  const way = wx < jx ? -1 : 1;
  const at = (k: number) => Math.round(jy + ((wy - jy) * k) / n + 2 * Math.sin((Math.PI * k) / n));
  for (let k = 0; k <= n; k++) {
    const y = at(k);
    dot(p, jx + way * k, y - 1, inks.c!);
    dot(p, jx + way * k, y, inks.a!);
    dot(p, jx + way * k, y + 1, inks.C!);
  }
  const k = Math.round(n * 0.4);
  return { x: jx + way * k, y: at(k), lo: at(k) - 1, hi: at(k) + 1, flat: false };
}

// ---- What is carried ----

const LANTERN = [
  '...iii...',
  '..i...i..',
  '..i...i..',
  '...mmm...',
  '.ymmmmmM.',
  '.mgggggM.',
  '.mgggggM.',
  '.mgggggM.',
  '.mgggggM.',
  '.mgggggM.',
  '.mgggggM.',
  '.ymmmmmM.',
  '.GfffffG.',
  '.GfffffG.',
  '.GfffffG.',
  '.GfffffG.',
  '.GfffffG.',
  '.GfffffG.',
  '.ymmmmmM.',
];
const FLASK = ['..5..', '.GGG.', '.GfG.', 'GfffG', 'GfffG', 'GfffG', 'GfffG', '.GGG.'];
const KNIFE = ['.I.', '.Ii', '.Ii', '.Ii', '.Ii', 'iii', '.t.', '.T.', '.t.'];
/** On the belt, in its sheath. */
const SHEATHED = ['.t.', '.T.', 'iii', 'dDd', 'dDd', 'dDd', 'dD.', '.d.', '.D.'];
const STILL: Partial<Record<ItemName, readonly string[]>> = {
  chalk: ['12', '12', '12', '12', '12'],
  flint: ['II.3.', 'I.343', 'I.333', 'II.3.'],
  rope: ['..jjj..', '.jJ.Jj.', 'jJ...Jj', 'j.....j', 'j.....j', 'jJ...Jj', '.jJ.Jj.', '..jjj..'],
  bread: ['.vvvv.', 'vVvVvv', 'vvvvvV', '.VVVV.'],
  water: ['..5..', '..d..', '.ddD.', 'dddDD', 'dddDD', 'dddDD', 'dddDD', '.dDD.', '..D..'],
  sack: ['...EE....', '..FEEF...', '...jj....', '..EEEEF..', '.EEEEEEF.', 'EEEEEEEFF', 'EEEEEEEFF', 'EEEEEEEFF', '.EEEEEFF.', '..FFFFF..'],
};
/** What hangs from the hand that holds it; the rest are gripped from below. */
const HANGS: readonly ItemName[] = ['lantern', 'rope', 'water', 'sack'];

/** A flame to put on once the dark line is drawn: its middle (between columns, for an even one), the row its foot is on. */
interface Fire {
  x: number;
  y: number;
  kind: 'torch' | 'candle' | 'lantern';
  id: number;
  f: Burning;
}

/** A thing written out as it is now, and where its flame stands on it (columns and rows from its top left). */
function written(th: Thing, sheathed: boolean): { rows: readonly string[]; fire: { x: number; y: number } | null } {
  const f = th.flame;
  const left = th.left ?? 0;
  if (th.kind === 'torch' && f) {
    // Its length is its life: a head of pitch on a shaft that shortens; burnt out, a charred stub.
    if (left <= 0) return { rows: ['.KK.', '.tT.', '.tT.'], fire: null };
    const rows = [f.lit ? '.ee.' : '.hh.', 'hHhh'];
    for (let k = 0; k < 2 + Math.round(left * 9); k++) rows.push('.tT.');
    return { rows, fire: { x: 2, y: -1 } };
  }
  if (th.kind === 'candle' && f) {
    if (left <= 0) return { rows: ['WW', 'wW', 'wW'], fire: null };
    const rows = f.lit ? [] : ['k.'];
    for (let k = 0; k < 3 + Math.round(left * 8); k++) rows.push('wW');
    return { rows, fire: { x: 1, y: -1 } };
  }
  if (th.kind === 'lantern' && f) {
    const rows = LANTERN.map((r) => [...r]);
    // The oil in the font; the glass, lit or dark, behind its shutters; the wick's wheel at its side.
    const oil = left > 0 ? Math.max(1, Math.round(left * 6)) : 0;
    for (let k = 0; k < oil; k++) for (let x = 2; x <= 6; x++) rows[17 - k]![x] = k === oil - 1 ? 'N' : 'n';
    const glass = f.lit ? 'A' : 'g';
    for (let y = 5; y <= 10; y++) for (let x = 2; x <= 6; x++) rows[y]![x] = f.hood === 'open' || (f.hood === 'slit' && x === 4) ? glass : x % 2 ? 'm' : 'M';
    rows[f.wick === 'up' ? 10 : f.wick === 'down' ? 12 : 11]![8] = 'i';
    return { rows: rows.map((r) => r.join('')), fire: f.hood === 'dark' ? null : { x: 4.5, y: 10 } };
  }
  if (th.kind === 'oil') {
    const rows = FLASK.map((r) => [...r]);
    const oil = left > 0 ? Math.max(1, Math.round(left * 4)) : 0;
    for (let k = 0; k < oil; k++) for (let x = 1; x <= 3; x++) rows[6 - k]![x] = k === oil - 1 ? 'N' : 'n';
    return { rows: rows.map((r) => r.join('')), fire: null };
  }
  if (th.kind === 'knife') return { rows: sheathed ? SHEATHED : KNIFE, fire: null };
  return { rows: STILL[th.kind] ?? ['dD', 'dD'], fire: null };
}

/** Put a thing with its left edge at x and its top row (or, `standing`, its lowest) at y; its flame, if it burns, for later. */
function put(p: Pixels, inks: Inks, th: Thing, x: number, y: number, standing: boolean, fires: Fire[], sheathed = false): void {
  const { rows, fire } = written(th, sheathed);
  const top = standing ? y - rows.length + 1 : y;
  stamp(p, rows, x, top, inks);
  if (fire && th.flame?.lit) fires.push({ x: x + fire.x, y: top + fire.y, kind: th.kind as Fire['kind'], id: th.id, f: th.flame });
}

/** Things in a row from column x0 to x1, a clear pixel or two between them; closer, overlapping, when there are too many. */
function row(p: Pixels, inks: Inks, things: readonly Thing[], x0: number, x1: number, y: number, standing: boolean, fires: Fire[], loop: boolean): void {
  const wide = things.map((th) => written(th, loop).rows[0]!.length);
  const all = wide.reduce((a, w) => a + w + 2, -2);
  let x = x0;
  things.forEach((th, i) => {
    if (all > x1 - x0 + 1 && i > 0) x = x0 + Math.floor((i * (x1 - x0 + 1 - wide[wide.length - 1]!)) / (things.length - 1));
    // On the belt, each hangs by a loop.
    if (loop) dot(p, x + (wide[i]! >> 1), y - 1, inks.D!);
    put(p, inks, th, x, y, standing, fires, loop);
    x += wide[i]! + 2;
  });
}

/**
 * A flame in the picture, seen from the side as the figure is: a small tongue, hot at its foot and heart, that leans
 * and lengthens as it flickers. By the sim: a lantern's by its wick; guttering, smaller and redder, dipping now and
 * then; shrunk by a take, smaller by that (the Deep's own numbers: glow.ts `drawFlame`, `dipOf`). Behind a slit, one
 * column of it.
 */
function burn(p: Pixels, fire: Fire, t: number, calm: boolean, tint: (c: RGB) => RGB): void {
  const { f, id, kind } = fire;
  const gut = f.gutter / 100;
  const dip = calm || gut <= 0 ? 0 : gut * FLAME_LOOK.gutter.dip * ramp(0.55, 0.85, noise(t / FLAME_LOOK.gutter.every, id * 9 + 11));
  const scale = (kind === 'lantern' ? FLAME_LOOK.wick[f.wick] : 1) * (1 - gut * (1 - FLAME_LOOK.gutter.small)) * (1 - dip) * (1 - (f.shrunk / 100) * CAST_LOOK.small);
  const [w0, h0] = STRIP_LOOK.flame[kind];
  const beat = t / STRIP_LOOK.flicker;
  const slit = kind === 'lantern' && f.hood === 'slit';
  const h = Math.max(1, Math.round(h0 * scale) + (!calm && noise(beat, id * 9 + 2) > 0.6 ? 1 : 0));
  const w = slit ? 1 : Math.max(1, Math.round(w0 * scale));
  const lean = calm || slit ? 0 : Math.round((noise(beat * 0.7, id * 9 + 5) - 0.5) * 2.8);
  for (let r = 0; r < h; r++) {
    const u = h === 1 ? 0 : r / (h - 1);
    const wide = Math.max(1, Math.round(w * (u < 0.3 ? 0.7 + u : 1.2 - u)));
    const x0 = Math.round(fire.x - wide / 2 + lean * u);
    for (let k = 0; k < wide; k++) {
      const out = wide === 1 ? 0 : Math.abs((k + 0.5) / wide - 0.5) * 2;
      const heat = (1 - out * 0.75) * (1 - u * 0.85) * (1 - FLAME_LOOK.gutter.red * gut);
      dot(p, x0 + k, fire.y - r, tint(FIRE[heat > 0.62 ? 0 : heat > 0.4 ? 1 : heat > 0.22 ? 2 : 3]!));
    }
  }
}

// ---- The whole picture ----

const PICTURE = pixelsOf(BEARER_ART.w, BEARER_ART.h);
/** The belt's hook on its tab of leather; the belt; the pack's mouth, behind what stands in it and before. */
const HOOK = ['dddddD', 'dddddD', '.DDDD.', '..ii..', '...i..', '..ii..'];
const BELT = ['ddddddddddddddzzdd', 'DDDDDDDDDDDDDDzzDD'];
const MOUTH = ['..QQQQQQQQQQQQQQQQQQ..', '.QQQQQQQQQQQQQQQQQQQQ.', '.QQQQQQQQQQQQQQQQQQQQ.'];
const SACK = ['qppppppppppppppppppppP', 'qpppppxxppppppxxpppppP', 'qpppppzzppppppzzpppppP', '.PPPPPPPPPPPPPPPPPPPP.'];

/**
 * Draw the bearer into a canvas exactly `BEARER_ART` in size, in place of whatever was there. `t` is the page's frame
 * time (ms); `calm` stills breath, trembling, flicker, guttering's dip, and the drops: the same picture every frame.
 */
export function drawBearer(g: CanvasRenderingContext2D, b: Bearer, t: number, calm: boolean): void {
  const p = PICTURE;
  p.rgba.fill(0);
  const quiet = (c: RGB): RGB => shade(c, STRIP_LOOK.quiet);
  const things = inksOf(quiet);
  // The figure's own colours: paler as blood is lost; dead, grey.
  const wan = (1 - b.blood) * STRIP_LOOK.pale;
  const body = inksOf((c) => {
    if (!b.dead) return quiet(c.map((v, i) => v + (STRIP_LOOK.ashen[i]! - v) * wan));
    const grey = c[0]! * 0.3 + c[1]! * 0.59 + c[2]! * 0.11;
    return quiet(c.map((v) => (v + (grey - v) * STRIP_LOOK.dead.grey) * STRIP_LOOK.dead.dark));
  });
  const fires: Fire[] = [];
  const still = calm || b.dead;
  // Breath in the shoulders (the head with them when winded); trembling, all of it, when shaking.
  const wave = 0.5 - 0.5 * Math.cos((2 * Math.PI * t) / b.breath.every + b.id * 2.4);
  const lift = !still && b.breath.deep * wave > 0.3 ? 1 : 0;
  const tremble = (k: number) => (still || b.fear < 2 ? 0 : Math.round((noise(t / STRIP_LOOK.shake, k + b.id * 11) - 0.5) * 2.8));
  const sx = tremble(3);
  const sy = b.fear === 3 ? tremble(8) : 0;
  let spots: Record<keyof Marks, Spot>;

  if (b.down || b.dead) {
    // Lying: its length across the hands' places, which are empty.
    const flat = b.cold || b.dead;
    const [x, y] = [LYING.x + sx, LYING.y + sy];
    stamp(p, flat ? FLAT : AWAKE, x, y - (flat ? 0 : lift), body);
    spots = lyingSpots(x, y, flat);
  } else {
    const [x, y] = [FIGURE.x + sx, FIGURE.y + sy];
    const stoop = b.heavy ? 2 : 0;
    const arms: Spot[] = [];
    b.hands.forEach((hand, i) => {
      const side = i === 0 ? -1 : 1;
      const mid = HANDS[i]! + sx;
      const th = hand.thing;
      const hangs = th !== null && HANGS.includes(th.kind);
      // Where the hand is: by how a flame is held; empty, held out open, or hanging if the arm is weak.
      const hy = sy + (th ? STRIP_LOOK[hangs ? 'bail' : 'grip'][th.flame?.height ?? 'carried'] : hand.weak ? STRIP_LOOK.grip.low + 1 : STRIP_LOOK.grip.carried);
      const jx = x + (i === 0 ? 1 : 14);
      const wrist = side < 0 ? mid + (th ? 2 : 3) : mid - 3;
      arms.push(arm(p, body, jx, y + 9 + stoop - lift, wrist, hy));
      if (th) {
        const wide = written(th, false).rows[0]!.length;
        put(p, things, th, mid - (wide >> 1), hy, !hangs, fires);
        stamp(p, FIST, mid - 2, hy - 1, body);
      } else {
        stamp(p, hand.weak ? [...OPEN].reverse() : OPEN, mid - 2, hand.weak ? hy - 1 : hy - 4, body);
      }
    });
    stamp(p, LEGS, x, y + 22, body);
    stamp(p, SKIRT, x, y + 18, body);
    stamp(p, HEAD, x, y + stoop - (b.winded ? lift : 0), body);
    stamp(p, BACK, x, y + 7 + stoop - lift, body);
    if (b.heavy) stamp(p, FULL, x, y + 10 + stoop - lift, body);
    const band = (cx: number, cy: number, lo: number, hi: number): Spot => ({ x: x + cx, y: y + cy, lo: x + lo, hi: x + hi, flat: true });
    spots = {
      head: band(7, 3 + stoop, 4, 11),
      leftArm: arms[0]!,
      rightArm: arms[1]!,
      body: band(7, 19, 2, 13),
      leftLeg: band(4, 24, 3, 6),
      rightLeg: band(11, 24, 9, 12),
    };
  }
  for (const place of Object.keys(spots) as (keyof Marks)[]) mark(p, b.marks[place], spots[place]);

  // The hook and its lantern; the belt and what hangs from it; the pack's mouth and the spare light standing in it.
  stamp(p, HOOK, 73, 10, things);
  if (b.hook) put(p, things, b.hook, 72, 15, false, fires);
  stamp(p, BELT, 85, 11, things);
  row(p, things, b.belt, 85, 102, 14, false, fires, true);
  stamp(p, MOUTH, 105, 32, things);
  row(p, things, b.spare, 106, 125, 34, true, fires, false);
  stamp(p, SACK, 105, 35, things);

  edge(p);
  for (const f of fires) burn(p, f, t, calm, quiet);
  // A drop from each place that bleeds, falling.
  (Object.keys(spots) as (keyof Marks)[]).forEach((place, i) => {
    const m = b.marks[place];
    if (!m.bleeds || b.dead) return;
    const fall = calm ? 1 : Math.floor(((t / STRIP_LOOK.drip + i * 0.37) % 1) * 3);
    dot(p, spots[place].x, spots[place].y - (m.open >> 1) + m.open + fall, quiet(shade(FIGHT_LOOK.wound, 1.35)));
  });
  show(g, p);
}
