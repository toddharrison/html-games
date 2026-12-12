// The benchtop drawn (SPEC 10.1, as proto/case.html draws it): the case side-on with its lid off, a component as the
// real thing on a plain dark block in its look's colour and form (content/looks.ts), fittings as tabs of their own make
// with a stamped letter (a point gives, a notch takes), brass conduit with what runs in it, the things that screw on
// outside, and the lid. Canvas 2D in the page's own units: the bench is drawn W by H and scaled to fit. A colour or a
// form never says what a component does.

import { CASES, LETTER, mountsOf, type CaseId, type ConduitId, type FittingType, type Mount, type OutsideId, type Side, type Turn } from '../../content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS, type LookForm } from '../../content/looks.ts';
import { conduitFittings, turnedCells, turnedFittings } from '../../sim/hook/pieces.ts';
import type { Piece } from '../../sim/hook/types.ts';
import { box, rr, VEC } from '../../render/bodies/device.ts';

type Ctx = CanvasRenderingContext2D;

/** The bench as drawn, and a cell of a case. */
export const W = 1366;
export const H = 768;
export const C = 64;
export const MONO = '"Courier New", Courier, monospace';
export const INK = '#26221c';
export const PAPER = '#efe6cc';
const BRASS = '#c9a24a';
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
  bottle: { len: 142, half: 34 },
  flask: { len: 142, half: 42 },
  jar: { len: 142, half: 36 },
};

/** A tab's make: a fitting's type, or a conduit's opening and a bare mount ('any'). */
type Tab = FittingType | 'any';
export const TAB: Readonly<Record<Tab, { mat: string; ink: string }>> = {
  galvanic: { mat: '#c9a24a', ink: '#3c2e0e' }, // a brass lug
  pneuma: { mat: '#cfeef4', ink: '#27434a' }, // a glass nipple
  caloric: { mat: '#6b6f73', ink: '#f1e9d2' }, // an iron flange
  od: { mat: '#3f5f8a', ink: '#f1e9d2' }, // a steel pin
  charge: { mat: '#efe9da', ink: '#26221c' },
  any: { mat: '#8a6d2a', ink: '#26221c' },
};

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
  const letter = tab === 'charge' || tab === 'any' ? '' : LETTER[tab];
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
 * A piece turned `r`, its turned cells' top left at (x, y): its block, the component, and its fittings. `lit`: a
 * struck core or a modifier the charge runs through glows; `on(fx, fy, side)`, in its turned cells, says whether the
 * flow runs through a fitting.
 */
export function drawPiece(c: Ctx, piece: Piece, r: Turn, x: number, y: number, lit = false, on: (fx: number, fy: number, side: Side) => boolean = () => false, now = 0): void {
  const t = sizeOf(turnedCells(piece.shape, r));
  const base = sizeOf(turnedCells(piece.shape, 0));
  const w = t.w * C;
  const h = t.h * C;
  slab(c, x, y, w, h);
  const look = lookOf(piece.kind);
  c.save();
  c.translate(x + w / 2, y + h / 2);
  c.rotate((r * Math.PI) / 2);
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
  for (const f of turnedFittings(piece, r)) pip(c, x + f.x * C, y + f.y * C, f.side, f.type, f.dir, on(f.x, f.y, f.side));
}

/** A length of conduit turned `r` in the cell at (x, y): an arm of brass pipe to each opening, and what runs in it. */
export function drawConduit(c: Ctx, conduit: ConduitId, r: Turn, x: number, y: number, runs: (side: Side) => 'in' | 'out' | null = () => null, now = 0): void {
  slab(c, x, y, C, C);
  const mx = x + C / 2;
  const my = y + C / 2;
  const opens = conduitFittings(conduit, r);
  const arm = (s: Side) => {
    c.beginPath();
    c.moveTo(mx, my);
    c.lineTo(mx + VEC[s][0] * (C / 2 - 3), my + VEC[s][1] * (C / 2 - 3));
    c.stroke();
  };
  c.lineCap = 'round';
  c.strokeStyle = '#3c2e0e';
  c.lineWidth = 17;
  opens.forEach(arm);
  c.strokeStyle = BRASS;
  c.lineWidth = 13;
  opens.forEach(arm);
  dot(c, mx, my, 9, '#8a6d2a');
  c.strokeStyle = '#3c2e0e';
  c.lineWidth = 1.5;
  c.stroke();
  for (const s of opens) {
    const how = runs(s);
    if (!how) continue;
    c.strokeStyle = GLOW;
    c.lineWidth = 3;
    c.setLineDash([5, 9]);
    c.lineDashOffset = (how === 'in' ? 1 : -1) * (now / 40);
    arm(s);
    c.setLineDash([]);
  }
  c.lineCap = 'butt';
  for (const s of opens) pip(c, x, y, s, 'any', 'any', runs(s) !== null);
}

/** A bare mount's plate, at a mount's point, in its frame (the wall at 0, outward up). */
export function drawPlate(c: Ctx, aimed: boolean): void {
  box(c, -20, -12, 40, 12, 2, aimed ? GLOW : '#6b5a36', '#14110e');
}

/**
 * A thing that screws on, in its mount's frame: the wall at 0 and it stands up to −len. `reached`: an end the charge
 * comes to shows it, the charge running up it to a light at its mouth.
 */
export function drawThing(c: Ctx, thing: OutsideId, reached = false, now = 0): void {
  const collar = () => box(c, -22, -16, 44, 16, 2, '#8a6d2a', '#3c2e0e');
  const neck = () => box(c, -12, -38, 24, 24, 2, 'rgba(190,225,230,.5)', '#d7f5fa');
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
  } else if (thing === 'bottle') {
    collar();
    neck();
    box(c, -30, -132, 60, 96, 14, 'rgba(190,225,230,.28)', '#d7f5fa', 2);
    box(c, -26, -104, 52, 66, 11, 'rgba(167,123,240,.75)');
    box(c, -10, -142, 20, 12, 3, '#6a4326', '#2a180a');
    line(c, [-20, -116, -20, -60], 'rgba(255,255,255,.6)', 3);
  } else if (thing === 'flask') {
    collar();
    neck();
    c.beginPath();
    c.arc(0, -84, 42, 0, 7);
    c.fillStyle = 'rgba(190,225,230,.28)';
    c.fill();
    c.strokeStyle = '#d7f5fa';
    c.lineWidth = 2;
    c.stroke();
    dot(c, 0, -80, 32, 'rgba(224,85,58,.8)');
    box(c, -10, -140, 20, 14, 3, '#6a4326', '#2a180a');
  } else {
    collar();
    neck();
    box(c, -34, -126, 68, 90, 8, 'rgba(190,225,230,.28)', '#d7f5fa', 2);
    box(c, -30, -108, 60, 68, 6, 'rgba(60,150,150,.75)');
    c.strokeStyle = '#2b3a52';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(-14, -50);
    c.lineTo(-14, -90);
    c.arc(0, -90, 14, Math.PI, 0);
    c.lineTo(14, -50);
    c.stroke();
    box(c, -14, -142, 28, 16, 3, '#3c4043', '#14110e');
  }
  c.lineCap = 'butt';
}

/** The case, lid off: its steel walls and its dark inside ruled in cells. */
export function drawCase(c: Ctx, caseId: CaseId): void {
  const { gx, gy, w, h } = caseAt(caseId);
  box(c, gx - 16, gy - 16, w * C + 32, h * C + 32, 16, '#59606a', '#1f2327', 3);
  box(c, gx, gy, w * C, h * C, 4, '#1b201d', '#0c0e0d', 2);
  for (let x = 1; x < w; x++) line(c, [gx + x * C, gy, gx + x * C, gy + h * C], 'rgba(255,255,255,.06)', 1);
  for (let y = 1; y < h; y++) line(c, [gx, gy + y * C, gx + w * C, gy + y * C], 'rgba(255,255,255,.06)', 1);
}

/** The case's mounts, each with the point its thing screws on at: on the wall outside the cell it sits against. */
export function mountsAt(caseId: CaseId): (Mount & { px: number; py: number })[] {
  const { gx, gy } = caseAt(caseId);
  return mountsOf(caseId).map((m) => ({ ...m, px: gx + (m.x + 0.5) * C + VEC[m.side][0] * (C / 2 + 16), py: gy + (m.y + 0.5) * C + VEC[m.side][1] * (C / 2 + 16) }));
}

/**
 * The lid going on: `t` 0 to 1 as it comes down onto the case; then riveted, a brass plate stamped with the device's
 * name, and a window lit if a core strikes.
 */
export function drawLid(c: Ctx, caseId: CaseId, name: string, t: number, struck: boolean): void {
  const { gx, gy, w, h } = caseAt(caseId);
  const drop = (1 - t) * (1 - t) * (gy + h * C + 40);
  c.save();
  c.translate(0, -drop);
  c.globalAlpha = Math.min(1, 0.4 + t);
  box(c, gx - 4, gy - 4, w * C + 8, h * C + 8, 8, '#6b727c', '#1f2327', 2);
  for (let x = 0; x <= w; x++) for (const y of [gy + 8, gy + h * C - 8]) dot(c, gx + 8 + x * ((w * C - 16) / w), y, 3.5, '#2b3036');
  const mx = gx + (w * C) / 2;
  const my = gy + (h * C) / 2;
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

/** A wrong meeting marked: a red cross where it is. */
export function drawWrong(c: Ctx, x: number, y: number): void {
  c.lineCap = 'round';
  line(c, [x - 8, y - 8, x + 8, y + 8], '#ff5340', 4);
  line(c, [x + 8, y - 8, x - 8, y + 8], '#ff5340', 4);
  c.lineCap = 'butt';
}
