// The benchtop drawn (SPEC 10.1, as proto/case.html draws it): the case side-on with its lid off, its walls following
// its cells (render/bodies/device.ts `caseLoops`, as the device is drawn in the world), a component as the real thing
// on a plain dark block in its look's colour and form (content/looks.ts), flipped as placed, fittings as tabs of their
// own make with a stamped letter (a point gives, a notch takes), brass conduit and copper (two lines kept apart, the
// second bridging the first) with what runs in each line in its energy's colour, the things that screw on outside
// (a glass vial of its shape showing its fill, a battery pack and the grip's cell with a needle gauge), the lid, and the
// four tools as the real things (a hand-cranked dynamo, a leather bellows, a spirit burner, a lodestone in a cradle),
// each with its short fill animation, silent. Canvas 2D in the page's own units: the bench is drawn W by H and scaled
// to fit. A colour or a form never says what a component does; an energy's colour is the form's, and may be shown.

import { CASES, CONDUIT, LETTER, mountsOf, TOOLS, type CaseId, type ConduitId, type FittingType, type Mount, type OutsideId, type Side, type ToolId, type Turn } from '../../content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS, type LookForm } from '../../content/looks.ts';
import { conduitChannels, conduitFittings, turnedCells, turnedFittings } from '../../sim/hook/pieces.ts';
import type { Piece } from '../../sim/hook/types.ts';
import { box, caseLoops, channelPath, drawGauge, drawVial, outline, plateAt, rivetsOf, rr, VEC, type SourceLook } from '../../render/bodies/device.ts';

export type { SourceLook };

type Ctx = CanvasRenderingContext2D;

/** The bench as drawn, and a cell of a case. */
export const W = 1366;
export const H = 768;
export const C = 64;
export const MONO = '"Courier New", Courier, monospace';
export const INK = '#26221c';
export const PAPER = '#efe6cc';
const BRASS = '#c9a24a';
const COPPER = '#c8743f';
/** The flow running, a struck core's glow. */
const GLOW = '#fff5c8';

/** A case on the bench: its inside's top left, and its size in cells. */
export function caseAt(caseId: CaseId): { gx: number; gy: number; w: number; h: number } {
  const { w, h } = CASES[caseId];
  return { gx: Math.round(675 - (w * C) / 2), gy: Math.round(380 - (h * C) / 2), w, h };
}

/** Each thing screwed on: how far it stands off the wall, and half its width. */
export const THING: Readonly<Record<OutsideId, { len: number; half: number }>> = {
  grip: { len: 190, half: 50 },
  pack: { len: 80, half: 72 },
  trigger: { len: 68, half: 46 },
  barrel: { len: 270, half: 27 },
  dish: { len: 120, half: 62 },
  /** Room for every shape: the bulb's belly is the widest, the thistle tube the longest. */
  vial: { len: 146, half: 44 },
};

/** A tab's make: a fitting's type, a brass conduit's opening and a bare mount (`any`), a copper one's opening, or an empty vial's plain glass (`glass`). */
type Tab = FittingType | 'any' | 'glass' | 'copper';
export const TAB: Readonly<Record<Tab, { mat: string; ink: string }>> = {
  galvanic: { mat: '#c9a24a', ink: '#3c2e0e' }, // a brass lug
  pneuma: { mat: '#cfeef4', ink: '#27434a' }, // a glass nipple
  caloric: { mat: '#6b6f73', ink: '#f1e9d2' }, // an iron flange
  od: { mat: '#3f5f8a', ink: '#f1e9d2' }, // a steel pin
  charge: { mat: '#efe9da', ink: '#26221c' },
  any: { mat: '#8a6d2a', ink: '#26221c' },
  glass: { mat: 'rgba(205,235,240,.45)', ink: '#26221c' },
  copper: { mat: '#a85a2a', ink: '#26221c' },
};

/** What runs in a line, drawn in its own colour: an energy as a vial shows it (galvanic a spark), a core's charge the glow. */
const FLOW: Readonly<Record<FittingType, string>> = { galvanic: '#ffe65a', pneuma: '#bfe4ff', caloric: '#ff6a3a', od: '#c49cff', charge: '#fff5c8' };

// --- Plain shapes ------------------------------------------------------------------------------------------------

export function text(c: Ctx, t: string, x: number, y: number, font: string, colour: string, align: CanvasTextAlign = 'left'): void {
  c.font = font;
  c.fillStyle = colour;
  c.textAlign = align;
  c.fillText(t, x, y);
}

function dot(c: Ctx, x: number, y: number, r: number, fill: string): void {
  c.beginPath();
  c.arc(x, y, r, 0, 7);
  c.fillStyle = fill;
  c.fill();
}

function line(c: Ctx, pts: number[], colour: string, lw: number): void {
  c.beginPath();
  c.moveTo(pts[0]!, pts[1]!);
  for (let i = 2; i < pts.length; i += 2) c.lineTo(pts[i]!, pts[i + 1]!);
  c.strokeStyle = colour;
  c.lineWidth = lw;
  c.stroke();
}

/** A colour mixed toward another by t (0 to 1). */
function mix(a: string, b: string, t: number): string {
  const ch = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const out = [0, 1, 2].map((i) => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t));
  return `rgb(${out.join(',')})`;
}
const light = (c: string, t: number) => mix(c, '#ffffff', t);
const dark = (c: string, t: number) => mix(c, '#000000', t);

// --- Fittings ----------------------------------------------------------------------------------------------------

/**
 * A fitting on the side of the cell whose top left is (x, y): a tab of its own make, its letter stamped on; a point
 * outward gives, a notch inward takes, a flat tab (conduit, a bare mount) either. Lit while the flow runs through it.
 */
export function pip(c: Ctx, x: number, y: number, side: Side, tab: Tab, dir: 'in' | 'out' | 'any', on: boolean): void {
  const [vx, vy] = VEC[side];
  c.save();
  c.translate(x + C / 2 + vx * (C / 2), y + C / 2 + vy * (C / 2));
  c.save();
  c.rotate(Math.atan2(vy, vx));
  if (on) {
    c.shadowColor = GLOW;
    c.shadowBlur = 14;
  }
  c.fillStyle = TAB[tab].mat;
  c.strokeStyle = '#14110e';
  c.lineWidth = 1.5;
  c.beginPath();
  if (dir === 'out') {
    c.moveTo(-15, -11);
    c.lineTo(-2, -11);
    c.lineTo(7, 0);
    c.lineTo(-2, 11);
    c.lineTo(-15, 11);
  } else if (dir === 'in') {
    c.moveTo(-15, -11);
    c.lineTo(0, -11);
    c.lineTo(-6, 0);
    c.lineTo(0, 11);
    c.lineTo(-15, 11);
  } else {
    c.moveTo(-12, -8);
    c.lineTo(0, -8);
    c.lineTo(0, 8);
    c.lineTo(-12, 8);
  }
  c.closePath();
  c.fill();
  c.stroke();
  c.restore();
  const letter = tab === 'charge' || tab === 'any' || tab === 'glass' || tab === 'copper' ? '' : LETTER[tab];
  if (letter) text(c, letter, -vx * 9, -vy * 9 + 4, `bold 11px ${MONO}`, TAB[tab].ink, 'center');
  c.restore();
}

// --- Components --------------------------------------------------------------------------------------------------

/** A look's colour and form. */
function lookOf(kind: string): { colour: string; form: LookForm } {
  const l = CORE_LOOKS.find((x) => x.id === kind) ?? MOD_LOOKS.find((x) => x.id === kind);
  return { colour: l?.colour ?? '#888888', form: l?.form ?? 'rod' };
}

/** A component as the real thing, lying along a block w by h with its middle at 0,0, held in brass. Lit, it glows. */
function art(c: Ctx, form: LookForm, col: string, w: number, h: number, lit: boolean): void {
  const a = w / 2 - 12;
  const q = Math.min(h / 2 - 12, 30);
  const brass = (x: number, y: number, bw: number, bh: number) => box(c, x, y, bw, bh, 2, '#b8923f', '#4d3a10');
  c.lineCap = 'butt';
  if (form === 'crystal') {
    // A crystal clamped between two brass cradles.
    const g = c.createLinearGradient(0, -q, 0, q);
    g.addColorStop(0, light(col, lit ? 0.8 : 0.6));
    g.addColorStop(0.5, lit ? light(col, 0.3) : col);
    g.addColorStop(1, dark(col, 0.45));
    const pts = [
      [-a + 8, 0],
      [-a + 26, -q],
      [a - 26, -q],
      [a - 8, 0],
      [a - 26, q],
      [-a + 26, q],
    ] as const;
    c.beginPath();
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.closePath();
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = dark(col, 0.65);
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.55)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(-a + 8, 0);
    c.lineTo(a - 8, 0);
    c.moveTo(-a + 26, -q);
    c.lineTo(-a + 34, 0);
    c.lineTo(-a + 26, q);
    c.moveTo(a - 26, -q);
    c.lineTo(a - 34, 0);
    c.lineTo(a - 26, q);
    c.stroke();
    c.fillStyle = 'rgba(255,255,255,.22)';
    c.beginPath();
    c.moveTo(-a + 26, -q);
    c.lineTo(a - 26, -q);
    c.lineTo(a - 34, 0);
    c.lineTo(-a + 34, 0);
    c.closePath();
    c.fill();
    brass(-a - 2, -q * 0.6, 16, q * 1.2);
    brass(a - 14, -q * 0.6, 16, q * 1.2);
    for (const x of [-a + 6, a - 6]) dot(c, x, 0, 2.5, '#4d3a10');
  } else if (form === 'bulb') {
    // A glass bulb on a screw base, its filament on two wires.
    const s = Math.min(q, 16);
    brass(-a - 2, -s, 24, s * 2);
    c.strokeStyle = '#4d3a10';
    c.lineWidth = 1.5;
    c.beginPath();
    for (let x = -a + 3; x < -a + 20; x += 5) {
      c.moveTo(x, -s);
      c.lineTo(x + 3, s);
    }
    c.stroke();
    const cx = (a + (-a + 22)) / 2;
    const rx = (a - (-a + 22)) / 2;
    const g = c.createRadialGradient(cx - rx * 0.3, -q * 0.4, 2, cx, 0, rx * 1.1);
    g.addColorStop(0, lit ? '#fffbe6' : light(col, 0.7));
    g.addColorStop(1, lit ? light(col, 0.2) : dark(col, 0.1));
    c.beginPath();
    c.ellipse(cx, 0, rx, q, 0, 0, 7);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = dark(col, 0.6);
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = dark(col, 0.65);
    c.beginPath();
    c.moveTo(-a + 22, -5);
    c.lineTo(cx - 6, -q * 0.45);
    c.moveTo(-a + 22, 5);
    c.lineTo(cx - 6, q * 0.45);
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = lit ? '#ffffff' : dark(col, 0.65);
    c.beginPath();
    for (let n = 0; n <= 6; n++) c.lineTo(cx - 6 + (n % 2 ? 7 : 0), -q * 0.45 + (n * q * 0.9) / 6);
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.7)';
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(cx, 0, rx * 0.78, q * 0.72, 0, 3.6, 4.5);
    c.stroke();
  } else if (form === 'egg') {
    // An egg of glass or stone in a brass ring stand.
    const rx = Math.min(a - 6, 42);
    const ry = Math.min(q, rx * 0.72);
    brass(-rx - 10, ry - 2, 2 * rx + 20, 8);
    brass(-rx - 8, -4, 8, ry + 6);
    brass(rx, -4, 8, ry + 6);
    const g = c.createRadialGradient(-rx * 0.35, -ry * 0.45, 2, 0, 0, rx);
    g.addColorStop(0, light(col, lit ? 0.75 : 0.4));
    g.addColorStop(0.5, col);
    g.addColorStop(1, dark(col, 0.7));
    c.beginPath();
    c.moveTo(-rx, 0);
    c.bezierCurveTo(-rx, -ry * 1.25, rx * 0.55, -ry * 1.1, rx, 0);
    c.bezierCurveTo(rx * 0.55, ry * 1.1, -rx, ry * 1.25, -rx, 0);
    c.closePath();
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = light(col, 0.15);
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.6)';
    c.lineWidth = 2.5;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(-rx * 0.1, 0, rx * 0.7, ry * 0.68, 0, 3.5, 4.4);
    c.stroke();
    c.strokeStyle = '#b8923f';
    c.lineWidth = 3;
    c.beginPath();
    c.ellipse(0, 2, rx + 4, ry * 0.28, 0, 0, Math.PI);
    c.stroke();
  } else if (form === 'coil') {
    // Turns of wire wound slanting on a pale former, a lead to a brass post at each end.
    const c0 = -a + 16;
    const c1 = a - 16;
    const turn = (x: number) => {
      c.beginPath();
      c.moveTo(x - 3, -q - 3);
      c.lineTo(x + 3, q + 3);
      c.stroke();
    };
    box(c, c0 - 4, -q + 4, c1 - c0 + 8, 2 * q - 8, 5, '#d8c7a0', '#6b5a36');
    c.lineCap = 'round';
    for (let x = c0 + 4; x <= c1 - 4; x += 8) {
      c.strokeStyle = dark(col, 0.5);
      c.lineWidth = 7;
      turn(x);
      c.strokeStyle = lit ? light(col, 0.5) : col;
      c.lineWidth = 4.5;
      turn(x);
      c.strokeStyle = 'rgba(255,240,220,.7)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(x - 2.2, -q * 0.55);
      c.lineTo(x - 0.6, -q * 0.05);
      c.stroke();
    }
    c.strokeStyle = col;
    c.lineWidth = 2.5;
    c.beginPath();
    c.moveTo(c0 + 1, -q - 3);
    c.quadraticCurveTo(c0 - 8, -q - 4, -a + 4, -4);
    c.moveTo(c1 - 1, q + 3);
    c.quadraticCurveTo(c1 + 8, q + 4, a - 4, 4);
    c.stroke();
    c.lineCap = 'butt';
    brass(-a - 2, -8, 12, 16);
    brass(a - 10, -8, 12, 16);
    for (const x of [-a + 4, a - 4]) dot(c, x, 0, 2.2, '#4d3a10');
  } else if (form === 'sponge') {
    // A porous block in a brass cage.
    box(c, -a + 4, -q + 2, 2 * a - 8, 2 * q - 4, 5, col, dark(col, 0.5));
    c.fillStyle = lit ? light(col, 0.75) : dark(col, 0.38);
    for (let x = -a + 12; x < a - 8; x += 11)
      for (let y = -q + 9; y < q - 5; y += 10) {
        c.beginPath();
        c.arc(x + ((y * 7) % 5), y + ((x * 3) % 4), 1.6 + (((x + y) * 13) % 3) * 0.8, 0, 7);
        c.fill();
      }
    brass(-a, -q - 2, 8, 2 * q + 4);
    brass(a - 8, -q - 2, 8, 2 * q + 4);
    if (a > 30) brass(-3, -q - 2, 6, 2 * q + 4);
  } else if (form === 'disc') {
    // A disc standing in a brass yoke, a boss at its middle.
    const r = Math.min(a - 10, q + 8);
    brass(-r - 10, r - 2, 2 * r + 20, 8);
    brass(-r - 9, -4, 7, r + 4);
    brass(r + 2, -4, 7, r + 4);
    const g = c.createRadialGradient(-r * 0.35, -r * 0.4, 2, 0, 0, r);
    g.addColorStop(0, light(col, lit ? 0.75 : 0.45));
    g.addColorStop(0.6, col);
    g.addColorStop(1, dark(col, 0.45));
    c.beginPath();
    c.arc(0, -2, r, 0, 7);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = dark(col, 0.6);
    c.lineWidth = 2;
    c.stroke();
    c.beginPath();
    c.arc(0, -2, r * 0.64, 0, 7);
    c.strokeStyle = dark(col, 0.3);
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.5)';
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.beginPath();
    c.arc(0, -2, r * 0.82, 3.6, 4.6);
    c.stroke();
    dot(c, 0, -2, r * 0.22, '#b8923f');
    dot(c, 0, -2, r * 0.08, '#4d3a10');
    for (const x of [-r - 5.5, r + 5.5]) dot(c, x, 0, 2.2, '#4d3a10');
  } else {
    // A rod of glass or porcelain between two brass caps.
    const r = Math.min(q, 10);
    const g = c.createLinearGradient(0, -r, 0, r);
    g.addColorStop(0, light(col, lit ? 0.85 : 0.6));
    g.addColorStop(0.5, col);
    g.addColorStop(1, dark(col, 0.45));
    rr(c, -a + 8, -r, 2 * a - 16, 2 * r, r);
    c.fillStyle = g;
    c.fill();
    c.strokeStyle = dark(col, 0.6);
    c.lineWidth = 1.5;
    c.stroke();
    c.strokeStyle = 'rgba(255,255,255,.7)';
    c.lineWidth = 2;
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(-a + 18, -r * 0.45);
    c.lineTo(a - 18, -r * 0.45);
    c.stroke();
    brass(-a - 2, -r - 5, 14, 2 * r + 10);
    brass(a - 12, -r - 5, 14, 2 * r + 10);
  }
  c.lineCap = 'butt';
}

/** A block's base: a slab of bakelite screwed down at the corners. */
function slab(c: Ctx, x: number, y: number, w: number, h: number): void {
  box(c, x + 4, y + 4, w - 8, h - 8, 9, '#2b2420', '#0e0c0a', 2);
  c.strokeStyle = 'rgba(255,255,255,.07)';
  c.lineWidth = 1;
  rr(c, x + 7, y + 7, w - 14, h - 14, 7);
  c.stroke();
  for (const [sx, sy] of [
    [x + 12, y + 12],
    [x + w - 12, y + 12],
    [x + 12, y + h - 12],
    [x + w - 12, y + h - 12],
  ] as const)
    dot(c, sx, sy, 2.4, '#6f6657');
}

/** A shape's size in cells, turned. */
export function sizeOf(cells: readonly (readonly [number, number])[]): { w: number; h: number } {
  return { w: Math.max(...cells.map((p) => p[0])) + 1, h: Math.max(...cells.map((p) => p[1])) + 1 };
}

/**
 * A piece flipped left to right (`flip`) and turned `r`, its placed cells' top left at (x, y): its block, the
 * component, and its fittings. `lit`: a struck core or a modifier the charge runs through glows; `on(fx, fy, side)`, in
 * its placed cells, says whether the flow runs through a fitting.
 */
export function drawPiece(c: Ctx, piece: Piece, r: Turn, x: number, y: number, lit = false, on: (fx: number, fy: number, side: Side) => boolean = () => false, now = 0, flip = false): void {
  const t = sizeOf(turnedCells(piece.shape, r, flip));
  const base = sizeOf(turnedCells(piece.shape, 0));
  const w = t.w * C;
  const h = t.h * C;
  slab(c, x, y, w, h);
  const look = lookOf(piece.kind);
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.rotate((r * Math.PI) / 2);
  if (flip) c.scale(-1, 1);
  if (lit) {
    const beat = 0.5 + 0.5 * Math.sin(now / 160);
    const g = c.createRadialGradient(0, 0, 6, 0, 0, Math.max(w, h) * 0.62);
    g.addColorStop(0, `rgba(255,245,200,${0.4 + 0.2 * beat})`);
    g.addColorStop(1, 'rgba(255,245,200,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, 0, Math.max(w, h) * 0.62, 0, 7);
    c.fill();
  }
  // A one-cell piece is drawn whole at half size.
  if (base.w === 1) {
    c.scale(0.5, 0.5);
    art(c, look.form, look.colour, 128, 128, lit);
  } else art(c, look.form, look.colour, base.w * C, base.h * C, lit);
  c.restore();
  for (const f of turnedFittings(piece, r, flip)) pip(c, x + f.x * C, y + f.y * C, f.side, f.type, f.dir, on(f.x, f.y, f.side));
}

/**
 * A length of conduit flipped (`flip`) and turned `r` in the cell at (x, y): brass, an arm of pipe to each opening;
 * copper, each of its two lines as its own pipe (a crossover's second line bridging the first, a double bend's two
 * elbows back to back). What runs in a line: `runs(side)` says which way the flow goes at an opening, and what it is,
 * or null; it is drawn running along that line in its own colour.
 */
export function drawConduit(
  c: Ctx,
  conduit: ConduitId,
  r: Turn,
  x: number,
  y: number,
  runs: (side: Side) => { dir: 'in' | 'out'; what: FittingType } | null = () => null,
  now = 0,
  flip = false,
): void {
  slab(c, x, y, C, C);
  const mx = x + C / 2;
  const my = y + C / 2;
  const opens = conduitFittings(conduit, r, flip);
  /** Running dashes along the path just made, in `what`'s colour, forward (from its start) or back. */
  const running = (what: FittingType, forward: boolean) => {
    c.save();
    c.shadowColor = FLOW[what];
    c.shadowBlur = 8;
    c.strokeStyle = FLOW[what];
    c.lineWidth = 3.5;
    c.setLineDash([6, 8]);
    c.lineDashOffset = (forward ? -1 : 1) * (now / 40);
    c.stroke();
    c.restore();
  };
  const copper = CONDUIT[conduit].copper;
  c.lineCap = copper ? 'butt' : 'round';
  if (copper) {
    conduitChannels(conduit, r, flip).forEach((ch, i) => {
      if (i > 0) {
        // The bridge: a gap of the slab's dark either side of the second line where it passes over the first, and a
        // brass band on each side of the crossing.
        channelPath(c, mx, my, ch);
        c.strokeStyle = '#2b2420';
        c.lineWidth = 25;
        c.stroke();
      }
      channelPath(c, mx, my, ch);
      c.strokeStyle = '#4a2410';
      c.lineWidth = 17;
      c.stroke();
      channelPath(c, mx, my, ch);
      c.strokeStyle = COPPER;
      c.lineWidth = 13;
      c.stroke();
      channelPath(c, mx, my, ch);
      c.strokeStyle = 'rgba(255,214,170,.45)';
      c.lineWidth = 3;
      c.stroke();
      if (i > 0 && ch.length === 2 && VEC[ch[0]!][0] === -VEC[ch[1]!][0] && VEC[ch[0]!][1] === -VEC[ch[1]!][1]) {
        const [vx, vy] = VEC[ch[0]!];
        for (const k of [-15, 15]) line(c, [mx + vx * k - vy * 9, my + vy * k - vx * 9, mx + vx * k + vy * 9, my + vy * k + vx * 9], BRASS, 4);
      }
      const a = runs(ch[0]!);
      const b = runs(ch[ch.length - 1]!);
      const how = a ?? b;
      if (!how) return;
      channelPath(c, mx, my, ch);
      running(how.what, a ? a.dir === 'in' : b!.dir === 'out');
    });
  } else {
    const arm = (s: Side) => {
      c.beginPath();
      c.moveTo(mx, my);
      c.lineTo(mx + VEC[s][0] * (C / 2 - 3), my + VEC[s][1] * (C / 2 - 3));
    };
    c.strokeStyle = '#3c2e0e';
    c.lineWidth = 17;
    for (const s of opens) (arm(s), c.stroke());
    c.strokeStyle = BRASS;
    c.lineWidth = 13;
    for (const s of opens) (arm(s), c.stroke());
    dot(c, mx, my, 9, '#8a6d2a');
    c.strokeStyle = '#3c2e0e';
    c.lineWidth = 1.5;
    c.stroke();
    for (const s of opens) {
      const how = runs(s);
      if (!how) continue;
      arm(s);
      // An arm is drawn from the middle out: flowing in at it runs back along it.
      running(how.what, how.dir === 'out');
    }
  }
  c.lineCap = 'butt';
  for (const s of opens) pip(c, x, y, s, copper ? 'copper' : 'any', 'any', runs(s) !== null);
}

/** A bare mount's plate, at a mount's point, in its frame (the wall at 0, outward up). */
export function drawPlate(c: Ctx, aimed: boolean): void {
  box(c, -20, -12, 40, 12, 2, aimed ? GLOW : '#6b5a36', '#14110e');
}

/**
 * A thing that screws on, in its mount's frame: the wall at 0 and it stands up to −len. `reached`: an end the charge
 * comes to shows it, the charge running up it to a light at its mouth. `look`: a source as it is: a vial drawn as its
 * shape with its fill (a plain vial, empty, without one), the pack's and the grip's gauge at its level (flat without).
 */
export function drawThing(c: Ctx, thing: OutsideId, reached = false, now = 0, look?: SourceLook): void {
  const same = (hex: string) => hex;
  const width = (n: number) => n;
  const glow = (y: number, r: number) => {
    const beat = 0.75 + 0.25 * Math.sin(now / 180);
    const g = c.createRadialGradient(0, y, 2, 0, y, r);
    g.addColorStop(0, `rgba(255,245,200,${0.85 * beat})`);
    g.addColorStop(1, 'rgba(255,245,200,0)');
    c.fillStyle = g;
    c.beginPath();
    c.arc(0, y, r, 0, 7);
    c.fill();
  };
  /** The charge running along it, from y0 out to y1. */
  const bore = (y0: number, y1: number, w: number) => {
    c.save();
    c.shadowColor = GLOW;
    c.shadowBlur = 14;
    line(c, [0, y0, 0, y1], 'rgba(255,245,200,.45)', w + 4);
    c.setLineDash([10, 8]);
    c.lineDashOffset = now / 30;
    line(c, [0, y0, 0, y1], GLOW, w);
    c.restore();
  };
  c.lineCap = 'butt';
  if (thing === 'barrel') {
    box(c, -24, -20, 48, 20, 3, '#8a6d2a', '#3c2e0e');
    box(c, -13, -236, 26, 218, 4, '#b8923f', '#5c4517');
    c.fillStyle = '#5c4517';
    for (let y = -50; y > -230; y -= 30) c.fillRect(-13, y, 26, 3);
    c.beginPath();
    c.moveTo(-13, -236);
    c.lineTo(-26, -270);
    c.lineTo(26, -270);
    c.lineTo(13, -236);
    c.closePath();
    c.fillStyle = '#d2ac55';
    c.fill();
    c.strokeStyle = '#5c4517';
    c.lineWidth = 1.5;
    c.stroke();
    if (reached) {
      // The charge come to it: running up the bore, and a light at its mouth.
      bore(-22, -232, 8);
      glow(-270, 34);
    }
  } else if (thing === 'grip') {
    c.beginPath();
    c.moveTo(-46, 0);
    c.lineTo(46, 0);
    c.lineTo(18, -178);
    c.quadraticCurveTo(-26, -202, -72, -176);
    c.closePath();
    c.fillStyle = '#6a4326';
    c.fill();
    c.strokeStyle = '#2a180a';
    c.lineWidth = 2;
    c.stroke();
    c.save();
    c.translate(-14, -92);
    c.rotate(0.2);
    box(c, -21, -56, 42, 112, 9, '#8b9094', '#3c4043');
    c.fillStyle = '#6c7175';
    c.fillRect(-21, -34, 42, 6);
    c.fillRect(-21, 28, 42, 6);
    drawGauge(c, same, width, 0, -4, 15, look?.level ?? 0, look?.holds ?? 1);
    c.restore();
    box(c, -38, -12, 76, 12, 2, '#8a6d2a', '#3c2e0e');
  } else if (thing === 'trigger') {
    c.lineCap = 'round';
    c.strokeStyle = '#7d8388';
    c.lineWidth = 6;
    c.beginPath();
    c.moveTo(-42, -2);
    c.quadraticCurveTo(-40, -64, 2, -64);
    c.quadraticCurveTo(40, -64, 40, -2);
    c.stroke();
    c.strokeStyle = BRASS;
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(4, -2);
    c.quadraticCurveTo(12, -28, 0, -46);
    c.stroke();
  } else if (thing === 'dish') {
    box(c, -18, -14, 36, 14, 2, '#8a6d2a', '#3c2e0e');
    box(c, -6, -68, 12, 56, 2, '#b8923f', '#5c4517');
    c.lineCap = 'round';
    c.strokeStyle = '#5c4517';
    c.lineWidth = 11;
    c.beginPath();
    c.arc(0, -150, 84, Math.PI * 0.25, Math.PI * 0.75);
    c.stroke();
    c.strokeStyle = '#d2ac55';
    c.lineWidth = 7;
    c.stroke();
    line(c, [0, -68, 0, -112], '#3c2e0e', 3);
    dot(c, 0, -116, 6, '#efe9da');
    if (reached) {
      bore(-14, -108, 5);
      glow(-116, 40);
    }
  } else if (thing === 'pack') {
    box(c, -37, -12, 74, 12, 2, '#8a6d2a', '#3c2e0e');
    box(c, -71, -78, 142, 66, 6, '#4b3626', '#1e150d', 2);
    for (let i = 0; i < 3; i++) box(c, -63 + i * 44, -70, 38, 50, 6, '#8b9094', '#3c4043');
    line(c, [-71, -46, 71, -46], '#2a180a', 4);
    drawGauge(c, same, width, 0, -46, 17, look?.level ?? 0, look?.holds ?? 1);
  } else drawVial(c, same, width, look?.shape ?? 'vial', look ?? null, true, true);
  c.lineCap = 'butt';
}

/** A case's outline grown `grow`, on the bench (render/bodies/device.ts `caseLoops`, from the case's inside's top left). */
export function caseOutlineAt(caseId: CaseId, grow: number): { x: number; y: number }[][] {
  const { gx, gy } = caseAt(caseId);
  return caseLoops(caseId, grow).map((l) => l.map((p) => ({ x: gx + p.x, y: gy + p.y })));
}

/** The case, lid off: its steel walls round its cells, and its dark inside ruled in cells. */
export function drawCase(c: Ctx, caseId: CaseId): void {
  const { gx, gy, w, h } = caseAt(caseId);
  outline(c, caseOutlineAt(caseId, 16), 16);
  c.fillStyle = '#59606a';
  c.fill();
  c.strokeStyle = '#1f2327';
  c.lineWidth = 3;
  c.stroke();
  c.save();
  outline(c, caseOutlineAt(caseId, 0), 4);
  c.fillStyle = '#1b201d';
  c.fill();
  c.strokeStyle = '#0c0e0d';
  c.lineWidth = 2;
  c.stroke();
  c.clip();
  for (let x = 1; x < w; x++) line(c, [gx + x * C, gy, gx + x * C, gy + h * C], 'rgba(255,255,255,.06)', 1);
  for (let y = 1; y < h; y++) line(c, [gx, gy + y * C, gx + w * C, gy + y * C], 'rgba(255,255,255,.06)', 1);
  c.restore();
}

/** The case's mounts, each with the point its thing screws on at: on the wall outside the cell it sits against. */
export function mountsAt(caseId: CaseId): (Mount & { px: number; py: number })[] {
  const { gx, gy } = caseAt(caseId);
  return mountsOf(caseId).map((m) => ({ ...m, px: gx + (m.x + 0.5) * C + VEC[m.side][0] * (C / 2 + 16), py: gy + (m.y + 0.5) * C + VEC[m.side][1] * (C / 2 + 16) }));
}

/**
 * The lid going on: `t` 0 to 1 as it comes down onto the case; its shape the case's, riveted, a brass plate stamped
 * with the device's name on the case's widest run, and a window lit if a core strikes.
 */
export function drawLid(c: Ctx, caseId: CaseId, name: string, t: number, struck: boolean): void {
  const { gx, gy, h } = caseAt(caseId);
  const drop = (1 - t) * (1 - t) * (gy + h * C + 40);
  c.save();
  c.translate(0, -drop);
  c.globalAlpha = Math.min(1, 0.4 + t);
  outline(c, caseOutlineAt(caseId, 4), 8);
  c.fillStyle = '#6b727c';
  c.fill();
  c.strokeStyle = '#1f2327';
  c.lineWidth = 2;
  c.stroke();
  for (const r of rivetsOf(caseId)) dot(c, gx + r.x, gy + r.y, 3.5, '#2b3036');
  const at = plateAt(caseId);
  const mx = gx + at.x;
  const my = gy + at.y;
  box(c, mx - 110, my - 26, 148, 52, 3, BRASS, '#4d3a10');
  text(c, name, mx - 36, my + 7, `bold 18px ${MONO}`, '#3c2e0e', 'center');
  if (struck && t >= 1) {
    c.beginPath();
    c.arc(mx + 80, my, 20, 0, 7);
    c.fillStyle = 'rgba(255,245,200,.85)';
    c.shadowColor = GLOW;
    c.shadowBlur = 24;
    c.fill();
    c.shadowBlur = 0;
    c.strokeStyle = '#1f2327';
    c.lineWidth = 4;
    c.stroke();
  }
  c.restore();
}

/** Each tool's footprint on the bench, in the bench's units: at the scale of what it fills (a vial is 146 long, a pack 142 wide). */
const TOOL_BOX: Readonly<Record<ToolId, { w: number; h: number }>> = {
  dynamo: { w: 170, h: 130 },
  bellows: { w: 180, h: 100 },
  burner: { w: 110, h: 140 },
  lodestone: { w: 140, h: 110 },
};

/** A tool's footprint on the bench, in the bench's units: for hit tests. */
export function toolBox(tool: ToolId): { w: number; h: number } {
  return TOOL_BOX[tool];
}

/** A brass plate stamped with a letter, its middle at (x, y). */
function stamp(c: Ctx, letter: string, x: number, y: number): void {
  box(c, x - 11, y - 9, 22, 18, 2, BRASS, '#4d3a10');
  text(c, letter, x, y + 5, `bold 13px ${MONO}`, '#3c2e0e', 'center');
}

/**
 * A tool standing on the bench, its footprint's top left at (x, y), stamped with its energy's letter; `t` 0 to 1
 * through a fill's animation, null idle: the dynamo's crank turned three times, the bellows worked three times, the
 * burner's cap off and its flame up and down, the lodestone rocking in its cradle in a violet glow. Silent.
 */
export function drawTool(c: Ctx, tool: ToolId, x: number, y: number, t: number | null): void {
  const { w, h } = toolBox(tool);
  const letter = LETTER[TOOLS[tool].energy];
  c.save();
  c.translate(x, y);
  c.lineCap = 'round';
  if (tool === 'dynamo') {
    // A hand-cranked dynamo: horseshoe magnets standing on a board, the armature turning between their poles, belted
    // to a crank wheel.
    const crank = -Math.PI / 4 + (t === null ? 0 : t * 6 * Math.PI);
    const ax = 64;
    const ay = h - 40;
    box(c, 0, h - 20, w, 20, 3, '#6a4326', '#2a180a', 2);
    for (const [dx, col] of [[8, '#5e1d17'], [4, '#741f19'], [0, '#8e2b22']] as const) {
      c.beginPath();
      c.moveTo(22 + dx, h - 24);
      c.lineTo(22 + dx, 52 - dx);
      c.arc(ax + dx, 52 - dx, 42, Math.PI, 0);
      c.lineTo(106 + dx, h - 24);
      c.strokeStyle = '#2a0e0a';
      c.lineWidth = 24;
      c.lineCap = 'butt';
      c.stroke();
      c.strokeStyle = col;
      c.lineWidth = 20;
      c.stroke();
    }
    box(c, 12, h - 50, 30, 28, 2, '#9aa0a5', '#3c4043');
    box(c, 86, h - 50, 30, 28, 2, '#9aa0a5', '#3c4043');
    // The belt, the crank wheel on its post, and the armature.
    const wx = 138;
    const wy = 58;
    line(c, [wx, wy - 22, ax, ay - 9], '#2a180a', 3);
    line(c, [wx, wy + 22, ax, ay + 9], '#2a180a', 3);
    box(c, wx - 5, wy, 10, h - 20 - wy, 2, '#b8923f', '#4d3a10');
    c.save();
    c.translate(wx, wy);
    c.rotate(crank);
    dot(c, 0, 0, 24, '#b8923f');
    c.strokeStyle = '#4d3a10';
    c.lineWidth = 2;
    c.stroke();
    for (let i = 0; i < 4; i++) line(c, [0, 0, Math.cos((i * Math.PI) / 2) * 20, Math.sin((i * Math.PI) / 2) * 20], '#7a5c1e', 3);
    c.restore();
    const kx = wx + Math.cos(crank) * 22;
    const ky = wy + Math.sin(crank) * 22;
    line(c, [wx, wy, kx, ky], '#8a6d2a', 6);
    dot(c, kx, ky, 7, '#4b2e18');
    dot(c, wx, wy, 4, '#4d3a10');
    c.save();
    c.translate(ax, ay);
    c.rotate(crank * 3);
    dot(c, 0, 0, 14, '#a85a2a');
    for (let i = 0; i < 6; i++) line(c, [0, 0, Math.cos((i * Math.PI) / 3) * 13, Math.sin((i * Math.PI) / 3) * 13], '#5c2c10', 2);
    c.restore();
    dot(c, ax, ay, 3, '#c9a24a');
    if (t !== null && Math.floor(t * 24) % 2 === 0) {
      // Sparks at the poles.
      for (const sx of [ax - 18, ax + 18]) line(c, [sx, ay - 6, sx + 3, ay - 1, sx - 2, ay + 2, sx + 1, ay + 7], '#ffe65a', 2);
    }
    stamp(c, letter, w / 2, h - 10);
  } else if (tool === 'bellows') {
    // A leather bellows lying on the bench: two boards hinged at the nozzle, their handles out at the back, worked
    // shut and open three times, a puff at the nozzle as they close.
    const phase = t === null ? 0 : t * 3 * 2 * Math.PI;
    const a = 0.08 + 0.26 * (0.5 + 0.5 * Math.cos(phase));
    const hx = 146;
    const hy = 82;
    const board = (fill: string) => {
      c.beginPath();
      c.moveTo(hx, -2);
      c.lineTo(hx, 4);
      c.lineTo(22, 6);
      c.quadraticCurveTo(10, 0, 22, -6);
      c.closePath();
      c.fillStyle = fill;
      c.fill();
      c.strokeStyle = '#2a180a';
      c.lineWidth = 1.5;
      c.stroke();
      box(c, -6, -3, 30, 6, 3, '#4b2e18', '#2a180a');
    };
    // The leather, folded in pleats between the boards.
    const back = { x: hx + Math.cos(Math.PI + a) * 120, y: hy + Math.sin(Math.PI + a) * 120 };
    c.beginPath();
    c.moveTo(hx, hy);
    c.lineTo(back.x, back.y + 4);
    for (let i = 1; i <= 4; i++) c.lineTo(i % 2 ? 18 : 28, back.y + 4 + ((hy + 2 - back.y - 4) * i) / 4);
    c.closePath();
    c.fillStyle = '#6b4a2e';
    c.fill();
    c.strokeStyle = '#2f1d0e';
    c.lineWidth = 1.5;
    c.stroke();
    for (let i = 1; i < 4; i++) line(c, [hx - 8, hy, i % 2 ? 22 : 30, back.y + 4 + ((hy + 2 - back.y - 4) * i) / 4], 'rgba(30,18,8,.5)', 1.5);
    c.save();
    c.translate(0, hy + 6);
    board('#8a5a32');
    c.restore();
    c.save();
    c.translate(hx, hy);
    c.rotate(a);
    c.translate(-hx, -4);
    board('#9a6a3e');
    stamp(c, letter, 84, -1);
    c.restore();
    // The nozzle, and a puff while the boards come together.
    c.beginPath();
    c.moveTo(hx - 4, hy - 5);
    c.lineTo(w - 2, hy + 1);
    c.lineTo(w - 2, hy + 5);
    c.lineTo(hx - 4, hy + 13);
    c.closePath();
    c.fillStyle = '#b8923f';
    c.fill();
    c.strokeStyle = '#4d3a10';
    c.lineWidth = 1.5;
    c.stroke();
    if (t !== null && Math.sin(phase) > 0.2) {
      const k = Math.sin(phase);
      for (let i = 0; i < 3; i++) {
        c.beginPath();
        c.arc(w - 4 + i * 3 * k, hy + 3 - i * 6 * k, 3 + i * 2 * k, 0, 7);
        c.strokeStyle = `rgba(230,245,255,${0.7 - i * 0.18})`;
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
  } else if (tool === 'burner') {
    // A spirit burner under an iron ring stand: its snuffer cap on the wick; lit, the cap set by and the flame up
    // and down.
    const cx = w / 2;
    const wick = h - 66;
    for (const lx of [12, w - 12]) line(c, [cx + (lx - cx) * 0.8, 20, lx, h - 3], '#4a4f53', 4);
    line(c, [cx, 20, cx + 6, h - 6], '#3a3f43', 3);
    c.beginPath();
    c.ellipse(cx, 18, 40, 7, 0, 0, 7);
    c.strokeStyle = '#2b2f33';
    c.lineWidth = 5;
    c.stroke();
    c.beginPath();
    c.ellipse(cx, h - 28, 34, 22, 0, 0, 7);
    c.fillStyle = 'rgba(190,225,230,.3)';
    c.fill();
    c.save();
    c.clip();
    c.fillStyle = 'rgba(160,205,225,.55)';
    c.fillRect(cx - 40, h - 30, 80, 30);
    c.restore();
    c.strokeStyle = '#d7f5fa';
    c.lineWidth = 2;
    c.stroke();
    box(c, cx - 15, h - 54, 30, 8, 2, '#b8923f', '#4d3a10');
    box(c, cx - 5, wick, 10, 14, 2, '#c9a24a', '#4d3a10');
    stamp(c, letter, cx, h - 24);
    if (t === null) {
      // The cap on.
      box(c, cx - 9, wick - 14, 18, 22, 7, '#b8923f', '#4d3a10');
    } else {
      box(c, w - 22, h - 14, 22, 12, 5, '#b8923f', '#4d3a10');
      const fh = 40 * Math.min(1, Math.sin(Math.PI * t) * 1.8) * (0.85 + 0.15 * Math.sin(t * 90));
      const tip = wick - 4 - fh;
      c.save();
      c.shadowColor = '#ffb040';
      c.shadowBlur = 18;
      c.beginPath();
      c.moveTo(cx, tip);
      c.quadraticCurveTo(cx + 14, wick - 10, cx, wick);
      c.quadraticCurveTo(cx - 14, wick - 10, cx, tip);
      c.fillStyle = 'rgba(255,170,60,.9)';
      c.fill();
      c.restore();
      c.beginPath();
      c.moveTo(cx, wick - 4 - fh * 0.45);
      c.quadraticCurveTo(cx + 7, wick - 6, cx, wick);
      c.quadraticCurveTo(cx - 7, wick - 6, cx, wick - 4 - fh * 0.45);
      c.fillStyle = 'rgba(90,140,255,.85)';
      c.fill();
    }
  } else {
    // A lodestone in a brass cradle on a wooden plinth; at work it rocks in its cradle in a violet glow, the filings
    // on the plinth standing up toward it.
    const cx = w / 2;
    const cy = 50;
    box(c, 10, h - 20, w - 20, 20, 3, '#6a4326', '#2a180a', 2);
    stamp(c, letter, cx, h - 10);
    if (t !== null) {
      const beat = Math.sin(Math.PI * t);
      const g = c.createRadialGradient(cx, cy, 10, cx, cy, 64);
      g.addColorStop(0, `rgba(196,156,255,${0.55 * beat})`);
      g.addColorStop(1, 'rgba(196,156,255,0)');
      c.fillStyle = g;
      c.fillRect(cx - 64, cy - 64, 128, 128);
      for (let i = 0; i < 3; i++) {
        const r = 30 + ((t * 3 + i / 3) % 1) * 34;
        c.beginPath();
        c.ellipse(cx, cy, r, r * 0.55, 0, 0, 7);
        c.strokeStyle = `rgba(196,156,255,${0.5 * (1 - (r - 30) / 34) * beat})`;
        c.lineWidth = 1.5;
        c.stroke();
      }
    }
    for (let i = 0; i < 9; i++) {
      const fx = 24 + i * 11.5;
      const lean = t === null ? 0.6 : (cx - fx) / 60;
      line(c, [fx, h - 21, fx + lean * 4, h - 21 - (t === null ? 1.5 : 4)], '#3a3f43', 1.5);
    }
    line(c, [cx, cy + 40, cx, h - 20], '#b8923f', 7);
    c.save();
    c.translate(cx, cy);
    c.rotate(t === null ? 0 : Math.sin(t * 4 * Math.PI) * 0.12);
    const lumps = [34, 30, 36, 29, 33, 31, 35, 28, 32, 30];
    c.beginPath();
    lumps.forEach((r, i) => {
      const an = (i / lumps.length) * Math.PI * 2;
      c.lineTo(Math.cos(an) * r, Math.sin(an) * r * 0.86);
    });
    c.closePath();
    const sg = c.createLinearGradient(-30, -30, 30, 30);
    sg.addColorStop(0, '#5a565c');
    sg.addColorStop(1, '#1f1c21');
    c.fillStyle = sg;
    c.fill();
    c.strokeStyle = '#121014';
    c.lineWidth = 2;
    c.stroke();
    for (const [fx, fy] of [[-12, -10], [8, -16], [14, 6], [-6, 12], [-18, 4]] as const) dot(c, fx, fy, 1.6, '#a9a4ad');
    c.restore();
    // The cradle's arms round it.
    c.beginPath();
    c.arc(cx, cy, 40, -0.15, Math.PI + 0.15);
    c.strokeStyle = '#4d3a10';
    c.lineWidth = 9;
    c.stroke();
    c.strokeStyle = '#c9a24a';
    c.lineWidth = 6;
    c.stroke();
  }
  c.lineCap = 'butt';
  c.restore();
}

/** A wrong meeting marked: a red cross where it is. */
export function drawWrong(c: Ctx, x: number, y: number): void {
  c.lineCap = 'round';
  line(c, [x - 8, y - 8, x + 8, y + 8], '#ff5340', 4);
  line(c, [x + 8, y - 8, x - 8, y + 8], '#ff5340', 4);
  c.lineCap = 'butt';
}
