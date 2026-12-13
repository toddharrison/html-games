// The base's fixtures (SPEC 19.1, 6.3), each drawn in code in the mid-century look: green enamel, cream and white
// tile, brass, bakelite, valves and dials, wire-caged lamps, vats of bubbling liquid, a chalkboard on the wall, an
// enamel sign with flip numbers. Each kind has its own drawing, in cell units with (0, 0) the fixture's top-left,
// so it reads at the zoomed-in view (32 px a cell) and stays a recognisable shape at the fitted one (7 px).
// Drawn from the state only, every frame. Vats bubble, lamps flicker, and the burner's fire moves only when
// `frame.still` is unset. The sign shows the whole days since `incidentAt`, back to 0 at an incident. A door jammed
// shut (`Fixture.stuck`) is drawn buckled in its frame, the frame cracked at its corners: jammed, never why. The
// device rack is drawn before every fixture but the ladders, so the lamp and the lever sharing its cells hang in front
// of its board.

import type { FixtureKind } from '../content/fixtures.ts';
import { say } from '../content/text/index.ts';
import { timeOf } from '../sim/clock.ts';
import type { GameState } from '../sim/state.ts';
import { roomAt, type Fixture } from '../sim/world.ts';
import { BAKELITE, BRASS, BRASS_DARK, BRASS_LIT } from './bodies/device.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { pegsOf, RAIL, sharing } from './rack.ts';
import { flicker, grain } from './rooms.ts';

type Ctx = CanvasRenderingContext2D;

/** What a drawing has besides the fixture: the state, the frame, and a pixel in cell units. */
interface Pen {
  s: GameState;
  frame: Frame;
  px: number;
  /** Pixels a cell: text is set in pixels. */
  S: number;
}

const BAKELITE_LIT = '#6a3d26';
const ENAMEL = '#4f8162';
const ENAMEL_DARK = '#30513d';
const STEEL = '#8a9295';
const STEEL_DARK = '#4a5154';
const IRON = '#2b2a28';
const WOOD = '#8a5a33';
const WOOD_DARK = '#57361d';
const CREAM = '#ece3c9';
const GLASS = 'rgba(200, 232, 228, 0.35)';
const VAT = '#8fd36a';
const VAT_DARK = '#4f8f3a';

function rect(c: Ctx, x: number, y: number, w: number, h: number, fill: string): void {
  c.fillStyle = fill;
  c.fillRect(x, y, w, h);
}

function outline(c: Ctx, x: number, y: number, w: number, h: number, col: string, lw: number): void {
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.strokeRect(x, y, w, h);
}

function round(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string, stroke?: string, lw = 0): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.stroke();
  }
}

function disc(c: Ctx, x: number, y: number, r: number, fill: string, stroke?: string, lw = 0): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = fill;
  c.fill();
  if (stroke) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.stroke();
  }
}

function line(c: Ctx, x0: number, y0: number, x1: number, y1: number, col: string, lw: number): void {
  c.strokeStyle = col;
  c.lineWidth = lw;
  c.beginPath();
  c.moveTo(x0, y0);
  c.lineTo(x1, y1);
  c.stroke();
}

/** A round gauge: brass rim, cream face, a needle at `turn` (0 to 1 of its sweep). */
function gauge(c: Ctx, x: number, y: number, r: number, turn: number, p: Pen): void {
  disc(c, x, y, r, CREAM, BRASS, Math.max(p.px, r * 0.25));
  const a = Math.PI * (0.8 + turn * 1.4);
  line(c, x, y, x + Math.cos(a) * r * 0.8, y + Math.sin(a) * r * 0.8, '#7a1d12', Math.max(p.px, r * 0.12));
}

/** Text in pixels at a point in cell units; too small to read, a painted stroke where it would be. */
function label(c: Ctx, text: string, x: number, y: number, size: number, col: string, p: Pen, weight = ''): void {
  const pxSize = size * p.S;
  if (pxSize < 5) {
    const half = (text.length * size * 0.6) / 2;
    line(c, x - half, y, x + half, y, col, Math.max(p.px, size * 0.6));
    return;
  }
  c.save();
  c.scale(p.px, p.px);
  c.font = `${weight} ${pxSize}px "Courier New", Courier, monospace`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillStyle = col;
  c.fillText(text, x * p.S, y * p.S);
  c.restore();
}

/** The bubbles in a vat's liquid: rising when the cutaway runs, held where they are when it is still. */
function bubbles(c: Ctx, f: Fixture, x0: number, y0: number, w: number, h: number, n: number, p: Pen): void {
  const t = p.frame.still ? 0 : p.frame.now / 1000;
  for (let i = 0; i < n; i++) {
    const speed = 0.25 + grain(i, f.id, 31) * 0.35;
    const phase = (grain(i, f.id, 32) + t * speed) % 1;
    const bx = x0 + w * (0.15 + 0.7 * grain(i, f.id, 33)) + Math.sin((phase + i) * 9) * w * 0.04;
    const by = y0 + h * (1 - phase);
    disc(c, bx, by, (0.025 + 0.03 * grain(i, f.id, 34)) * (0.6 + phase * 0.6), 'rgba(230, 255, 210, 0.75)');
  }
}

/** A glass vessel of liquid with brass bands, from (x, y) w by h: the liquid fills to `fill` of it. */
function vessel(c: Ctx, f: Fixture, x: number, y: number, w: number, h: number, fill: number, p: Pen): void {
  const top = y + h * (1 - fill);
  const g = c.createLinearGradient(x, 0, x + w, 0);
  g.addColorStop(0, VAT_DARK);
  g.addColorStop(0.45, VAT);
  g.addColorStop(1, VAT_DARK);
  c.fillStyle = g;
  c.fillRect(x, top, w, y + h - top);
  // The liquid's surface, a lighter line.
  line(c, x, top, x + w, top, '#c8f0a0', Math.max(p.px, 0.03));
  bubbles(c, f, x, top + 0.05, w, y + h - top - 0.05, Math.ceil(w * h * 6), p);
  // Glass over it, with a highlight.
  rect(c, x, y, w, h, GLASS);
  line(c, x + w * 0.18, y + 0.08, x + w * 0.18, y + h - 0.08, 'rgba(255, 255, 255, 0.55)', Math.max(p.px, w * 0.06));
  outline(c, x, y, w, h, 'rgba(30, 45, 40, 0.7)', Math.max(p.px, 0.03));
}

/** A rivet line along a rectangle's edge. */
function rivets(c: Ctx, x: number, y: number, w: number, h: number, step: number, col: string): void {
  for (let i = step / 2; i < w; i += step) {
    rect(c, x + i - 0.02, y + 0.04, 0.04, 0.04, col);
    rect(c, x + i - 0.02, y + h - 0.08, 0.04, 0.04, col);
  }
  for (let j = step / 2; j < h; j += step) {
    rect(c, x + 0.04, y + j - 0.02, 0.04, 0.04, col);
    rect(c, x + w - 0.08, y + j - 0.02, 0.04, 0.04, col);
  }
}

/** Behind a fixture standing in cells no room holds (a shaft, a doorway): the bare shaft wall. */
function shaftBack(c: Ctx, f: Fixture, p: Pen): void {
  for (let j = 0; j < f.h; j++) {
    for (let i = 0; i < f.w; i++) {
      if (roomAt(p.s, f.x + i, f.y + j)) continue;
      rect(c, i, j, 1, 1, '#3b332b');
      rect(c, i, j, 0.12, 1, '#2a241f');
      rect(c, i + 0.88, j, 0.12, 1, '#2a241f');
    }
  }
}

const DRAW: Record<FixtureKind, (c: Ctx, f: Fixture, p: Pen) => void> = {
  workbench(c, _f, p) {
    // A heavy wooden top on green enamel drawers, a vise at one end, a soldering iron and a coil of wire on it.
    rect(c, 0.04, 0.42, 1.92, 0.12, WOOD);
    rect(c, 0.04, 0.42, 1.92, 0.03, '#a8774a');
    rect(c, 0.1, 0.54, 0.7, 0.46, ENAMEL);
    for (let i = 0; i < 3; i++) {
      outline(c, 0.13, 0.57 + i * 0.14, 0.64, 0.12, ENAMEL_DARK, Math.max(p.px, 0.02));
      rect(c, 0.4, 0.62 + i * 0.14, 0.1, 0.03, BRASS);
    }
    rect(c, 1.82, 0.54, 0.08, 0.46, WOOD_DARK);
    rect(c, 0.9, 0.85, 0.95, 0.05, WOOD_DARK); // the shelf low between the legs
    // The vise.
    rect(c, 1.66, 0.3, 0.26, 0.12, STEEL_DARK);
    rect(c, 1.7, 0.24, 0.08, 0.08, STEEL);
    line(c, 1.62, 0.34, 1.98, 0.34, STEEL, Math.max(p.px, 0.025));
    // A soldering iron in its stand, and a coil of copper wire.
    line(c, 0.9, 0.42, 1.08, 0.24, IRON, Math.max(p.px, 0.03));
    line(c, 1.08, 0.24, 1.18, 0.15, '#c0c0c0', Math.max(p.px, 0.02));
    disc(c, 0.45, 0.36, 0.06, 'rgba(0,0,0,0)', '#b5652d', Math.max(p.px, 0.025));
    disc(c, 0.45, 0.36, 0.035, 'rgba(0,0,0,0)', '#d07a3a', Math.max(p.px, 0.02));
    // A magnifier on a brass arm.
    line(c, 1.4, 0.42, 1.4, 0.12, BRASS, Math.max(p.px, 0.025));
    line(c, 1.4, 0.12, 1.25, 0.05, BRASS, Math.max(p.px, 0.025));
    disc(c, 1.22, 0.08, 0.06, GLASS, BRASS, Math.max(p.px, 0.02));
  },
  splicer(c, f, p) {
    // A green enamel bench with a white top: a brass microscope, and the sequencer, a cabinet of dials with tape.
    rect(c, 0.04, 0.5, 1.92, 0.5, ENAMEL);
    rect(c, 0.04, 0.46, 1.92, 0.06, '#f0ede4');
    outline(c, 0.1, 0.56, 0.8, 0.4, ENAMEL_DARK, Math.max(p.px, 0.02));
    outline(c, 1.1, 0.56, 0.8, 0.4, ENAMEL_DARK, Math.max(p.px, 0.02));
    // The microscope.
    rect(c, 0.2, 0.42, 0.3, 0.04, IRON);
    line(c, 0.3, 0.42, 0.3, 0.16, IRON, Math.max(p.px, 0.05));
    line(c, 0.3, 0.2, 0.44, 0.06, BRASS, Math.max(p.px, 0.07));
    line(c, 0.44, 0.06, 0.48, 0.02, IRON, Math.max(p.px, 0.05));
    rect(c, 0.36, 0.32, 0.12, 0.03, STEEL);
    // The sequencer.
    round(c, 0.92, 0.1, 0.96, 0.36, 0.04, BAKELITE, IRON, Math.max(p.px, 0.02));
    gauge(c, 1.1, 0.24, 0.08, 0.3, p);
    gauge(c, 1.32, 0.24, 0.08, 0.7, p);
    for (let i = 0; i < 4; i++) disc(c, 1.52 + i * 0.09, 0.2, 0.025, i === 1 ? '#c0392b' : BRASS_LIT);
    rect(c, 1.5, 0.32, 0.32, 0.08, CREAM); // the paper tape
    for (let i = 0; i < 6; i++) rect(c, 1.53 + i * 0.05, 0.345 + (grain(i, f.id, 1) > 0.5 ? 0.02 : 0), 0.02, 0.02, IRON);
    line(c, 1.82, 0.36, 1.9, 0.48, CREAM, Math.max(p.px, 0.03));
  },
  freezer(c, f, p) {
    // An upright white enamel freezer: rounded, a chrome handle, a dial, frost at its seal.
    round(c, 0.08, 0.06, 0.84, 1.92, 0.1, '#f1efe8', '#9a9a92', Math.max(p.px, 0.03));
    line(c, 0.1, 0.62, 0.9, 0.62, '#b6b4aa', Math.max(p.px, 0.02));
    rect(c, 0.74, 0.75, 0.06, 0.5, '#c9d0d2');
    rect(c, 0.76, 0.77, 0.02, 0.46, '#f8ffff');
    gauge(c, 0.3, 0.34, 0.1, 0.15, p);
    rect(c, 0.2, 0.86, 0.38, 0.14, CREAM);
    outline(c, 0.2, 0.86, 0.38, 0.14, BRASS, Math.max(p.px, 0.02));
    c.fillStyle = 'rgba(220, 240, 255, 0.85)';
    for (let i = 0; i < 8; i++) c.fillRect(0.12 + i * 0.1, 0.6 + grain(i, f.id, 2) * 0.03, 0.05, 0.03);
    rect(c, 0.16, 1.94, 0.12, 0.06, IRON);
    rect(c, 0.72, 1.94, 0.12, 0.06, IRON);
  },
  ratRack(c, _f, p) {
    // A steel frame of wire-fronted cages, three high, each with a water bottle.
    rect(c, 0.06, 0.04, 0.06, 1.96, STEEL_DARK);
    rect(c, 0.88, 0.04, 0.06, 1.96, STEEL_DARK);
    for (let i = 0; i < 3; i++) {
      const y = 0.12 + i * 0.62;
      rect(c, 0.12, y, 0.76, 0.52, 'rgba(225, 215, 185, 0.45)');
      rect(c, 0.12, y + 0.44, 0.76, 0.08, '#c9a54a'); // bedding
      for (let k = 0; k <= 6; k++) line(c, 0.12 + k * 0.127, y, 0.12 + k * 0.127, y + 0.52, 'rgba(70, 76, 78, 0.9)', Math.max(p.px * 0.7, 0.015));
      line(c, 0.12, y, 0.88, y, STEEL_DARK, Math.max(p.px, 0.03));
      rect(c, 0.74, y + 0.06, 0.07, 0.2, 'rgba(190, 225, 240, 0.8)');
      rect(c, 0.76, y + 0.26, 0.03, 0.08, STEEL);
      rect(c, 0.2, y + 0.04, 0.2, 0.07, CREAM); // the cage card
    }
    rect(c, 0.06, 1.92, 0.88, 0.06, STEEL_DARK);
  },
  bed(c, _f, p) {
    // An iron bedstead, a mattress, a grey wool blanket, a pillow.
    rect(c, 0.06, 0.25, 0.07, 0.75, IRON);
    rect(c, 1.87, 0.45, 0.07, 0.55, IRON);
    for (let i = 0; i < 3; i++) line(c, 0.13, 0.35 + i * 0.1, 0.22, 0.35 + i * 0.1, IRON, Math.max(p.px, 0.02));
    disc(c, 0.095, 0.24, 0.05, BRASS);
    disc(c, 1.905, 0.44, 0.05, BRASS);
    rect(c, 0.13, 0.62, 1.74, 0.16, '#e8e2d2');
    rect(c, 0.16, 0.5, 0.42, 0.14, '#f4f1ea');
    round(c, 0.5, 0.56, 1.37, 0.24, 0.05, '#6d6f6a');
    for (let x = 0.58; x < 1.85; x += 0.2) line(c, x, 0.58, x, 0.78, '#7f817b', Math.max(p.px * 0.6, 0.012));
    rect(c, 0.13, 0.8, 1.74, 0.05, IRON);
    rect(c, 0.1, 0.85, 0.05, 0.15, IRON);
    rect(c, 1.85, 0.85, 0.05, 0.15, IRON);
  },
  desk(c, _f, p) {
    // A small wooden desk: a typewriter, a stack of paper, a green-shaded lamp.
    rect(c, 0.04, 0.5, 0.92, 0.08, WOOD);
    rect(c, 0.06, 0.58, 0.06, 0.42, WOOD_DARK);
    rect(c, 0.6, 0.58, 0.34, 0.42, WOOD_DARK);
    rect(c, 0.74, 0.66, 0.08, 0.03, BRASS);
    rect(c, 0.74, 0.82, 0.08, 0.03, BRASS);
    round(c, 0.3, 0.34, 0.4, 0.16, 0.03, '#2a2a2a');
    rect(c, 0.36, 0.26, 0.28, 0.08, '#f4f0e4');
    for (let i = 0; i < 5; i++) disc(c, 0.36 + i * 0.07, 0.44, 0.018, '#d9d4c4');
    rect(c, 0.08, 0.44, 0.18, 0.06, '#e9e2cd');
    line(c, 0.16, 0.5, 0.16, 0.2, BRASS, Math.max(p.px, 0.02));
    c.beginPath();
    c.moveTo(0.04, 0.24);
    c.lineTo(0.28, 0.24);
    c.lineTo(0.22, 0.14);
    c.lineTo(0.1, 0.14);
    c.closePath();
    c.fillStyle = '#2f6b45';
    c.fill();
  },
  chalkboard(c, f, p) {
    // The duty roster: a dark green board in a wooden frame, chalked in columns, with a chalk ledge.
    rect(c, 0.04, 0.08, 1.92, 0.8, WOOD_DARK);
    rect(c, 0.1, 0.13, 1.8, 0.7, '#2e4b3c');
    c.strokeStyle = 'rgba(235, 240, 230, 0.75)';
    c.lineWidth = Math.max(p.px, 0.018);
    c.beginPath();
    c.moveTo(0.14, 0.26);
    c.lineTo(1.86, 0.26);
    for (let k = 1; k < 4; k++) {
      c.moveTo(0.1 + k * 0.45, 0.17);
      c.lineTo(0.1 + k * 0.45, 0.8);
    }
    c.stroke();
    // Tally strokes and chalked marks in the columns, as scribble.
    for (let k = 0; k < 4; k++) {
      for (let row = 0; row < 3; row++) {
        const n = 1 + Math.floor(grain(k, row, f.id) * 4);
        for (let i = 0; i < n; i++) {
          const x = 0.18 + k * 0.45 + i * 0.05;
          line(c, x, 0.34 + row * 0.15, x + 0.01, 0.44 + row * 0.15, 'rgba(235, 240, 230, 0.7)', Math.max(p.px * 0.7, 0.014));
        }
      }
    }
    rect(c, 0.08, 0.84, 1.84, 0.05, WOOD);
    rect(c, 0.5, 0.81, 0.1, 0.03, '#f6f6f0');
  },
  sign(c, _f, p) {
    // The enamel sign: cream plate, red border, painted words over two black flip cards with the days on them.
    const { s } = p;
    const days = Math.max(0, timeOf(s.tick).day - timeOf(s.incidentAt).day);
    round(c, 0.04, 0.08, 0.92, 0.78, 0.06, CREAM, '#a3271b', Math.max(p.px, 0.04));
    label(c, say('base.sign.top'), 0.5, 0.19, 0.085, '#a3271b', p, 'bold');
    label(c, say('base.sign.bottom'), 0.5, 0.75, 0.075, '#a3271b', p, 'bold');
    const digits = String(Math.min(99, days)).padStart(2, '0');
    for (let i = 0; i < 2; i++) {
      const x = 0.22 + i * 0.29;
      rect(c, x, 0.27, 0.26, 0.38, '#191714');
      label(c, digits[i]!, x + 0.13, 0.47, 0.3, '#f3efe2', p, 'bold');
      line(c, x, 0.46, x + 0.26, 0.46, '#4c4740', Math.max(p.px, 0.015));
    }
    // Hung by two screws.
    disc(c, 0.12, 0.14, 0.02, BRASS);
    disc(c, 0.88, 0.14, 0.02, BRASS);
  },
  console(c, _f, p) {
    // The chamber console: a bakelite desk sloped toward the window, two dials, a row of switches, the dose knob.
    rect(c, 0.1, 0.55, 0.8, 0.45, ENAMEL);
    outline(c, 0.14, 0.6, 0.72, 0.36, ENAMEL_DARK, Math.max(p.px, 0.02));
    c.beginPath();
    c.moveTo(0.04, 0.58);
    c.lineTo(0.96, 0.58);
    c.lineTo(0.9, 0.22);
    c.lineTo(0.1, 0.22);
    c.closePath();
    c.fillStyle = BAKELITE;
    c.fill();
    c.strokeStyle = BRASS;
    c.lineWidth = Math.max(p.px, 0.025);
    c.stroke();
    gauge(c, 0.3, 0.33, 0.08, 0.25, p);
    gauge(c, 0.55, 0.33, 0.08, 0.6, p);
    for (let i = 0; i < 4; i++) {
      rect(c, 0.16 + i * 0.12, 0.46, 0.06, 0.06, STEEL_DARK);
      line(c, 0.19 + i * 0.12, 0.49, 0.19 + i * 0.12 + (i % 2 ? 0.03 : -0.03), 0.43, STEEL, Math.max(p.px, 0.02));
    }
    // The dose knob: three marks round a red knob, its pointer on the first.
    disc(c, 0.78, 0.42, 0.09, BAKELITE_LIT, BRASS, Math.max(p.px, 0.02));
    disc(c, 0.78, 0.42, 0.055, '#a32a1e');
    line(c, 0.78, 0.42, 0.72, 0.36, '#f3efe2', Math.max(p.px, 0.02));
    for (let i = 0; i < 3; i++) disc(c, 0.68 + i * 0.1, 0.29, 0.012, '#f3efe2');
    // A pilot light.
    disc(c, 0.86, 0.28, 0.025, '#e8a83a');
  },
  window(c, _f, p) {
    // The viewing window in the chamber wall: thick glass in a brass frame, riveted.
    rect(c, 0, 0, 1, 1, '#6d6a62');
    rect(c, 0.08, 0.1, 0.84, 0.8, BRASS_DARK);
    rect(c, 0.12, 0.14, 0.76, 0.72, BRASS);
    rect(c, 0.2, 0.22, 0.6, 0.56, 'rgba(240, 236, 220, 0.9)');
    rect(c, 0.2, 0.22, 0.6, 0.56, 'rgba(160, 210, 220, 0.35)');
    line(c, 0.28, 0.72, 0.45, 0.28, 'rgba(255, 255, 255, 0.85)', Math.max(p.px, 0.03));
    line(c, 0.4, 0.74, 0.55, 0.36, 'rgba(255, 255, 255, 0.55)', Math.max(p.px, 0.02));
    for (const [x, y] of [[0.16, 0.18], [0.84, 0.18], [0.16, 0.82], [0.84, 0.82]] as const) disc(c, x, y, 0.025, BRASS_LIT);
  },
  scale(c, _f, p) {
    // A platform scale: a steel plate at the floor and a round dial on a column.
    rect(c, 0.04, 0.88, 0.92, 0.1, STEEL);
    rect(c, 0.04, 0.86, 0.92, 0.03, '#c3c9cb');
    rect(c, 0.08, 0.98, 0.84, 0.02, IRON);
    rect(c, 0.8, 0.3, 0.08, 0.58, STEEL_DARK);
    gauge(c, 0.84, 0.24, 0.13, 0.1, p);
  },
  door(c, f, p) {
    // A steel door painted green, in a frame, with a small round window and a lever handle.
    shaftBack(c, f, p);
    rect(c, 0.06, 0, 0.88, 2, IRON);
    rect(c, 0.14, 0.06, 0.72, 1.94, ENAMEL);
    outline(c, 0.2, 0.14, 0.6, 0.7, ENAMEL_DARK, Math.max(p.px, 0.02));
    outline(c, 0.2, 0.98, 0.6, 0.9, ENAMEL_DARK, Math.max(p.px, 0.02));
    disc(c, 0.5, 0.48, 0.14, 'rgba(225, 210, 160, 0.9)', BRASS, Math.max(p.px, 0.04));
    rect(c, 0.64, 1.0, 0.16, 0.04, BRASS_LIT);
    disc(c, 0.66, 1.02, 0.035, BRASS);
  },
  bulkhead(c, f, p) {
    // A bulkhead door: heavy riveted steel, rounded, with a wheel to dog it shut.
    shaftBack(c, f, p);
    rect(c, 0.04, 0, 0.92, 2, IRON);
    round(c, 0.1, 0.08, 0.8, 1.88, 0.25, '#5d6a67', '#2c3331', Math.max(p.px, 0.03));
    rivets(c, 0.1, 0.08, 0.8, 1.88, 0.25, '#9aa6a2');
    disc(c, 0.5, 0.95, 0.22, 'rgba(0,0,0,0)', BRASS, Math.max(p.px, 0.05));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 4;
      line(c, 0.5 - Math.cos(a) * 0.22, 0.95 - Math.sin(a) * 0.22, 0.5 + Math.cos(a) * 0.22, 0.95 + Math.sin(a) * 0.22, BRASS, Math.max(p.px, 0.03));
    }
    disc(c, 0.5, 0.95, 0.05, BRASS_DARK);
  },
  cabinet(c, _f, _p) {
    // The component cabinet: a wooden case of many small drawers, each with a brass pull and a card.
    rect(c, 0.08, 0.06, 0.84, 1.94, WOOD_DARK);
    rect(c, 0.04, 0.04, 0.92, 0.06, WOOD);
    for (let row = 0; row < 6; row++) {
      for (let col = 0; col < 2; col++) {
        const x = 0.13 + col * 0.38;
        const y = 0.14 + row * 0.3;
        rect(c, x, y, 0.36, 0.26, WOOD);
        rect(c, x + 0.08, y + 0.04, 0.2, 0.08, CREAM);
        rect(c, x + 0.13, y + 0.16, 0.1, 0.04, BRASS);
      }
    }
  },
  partsRack(c, f, p) {
    // Steel shelving, floor to ceiling: boxes, coils of wire, jars of screws, a spare valve.
    rect(c, 0.06, 0, 0.05, 3, STEEL_DARK);
    rect(c, 0.89, 0, 0.05, 3, STEEL_DARK);
    for (let i = 0; i < 4; i++) rect(c, 0.06, 0.62 + i * 0.75 - (i === 3 ? 0.04 : 0), 0.88, 0.04, STEEL);
    for (let i = 0; i < 4; i++) {
      const y = 0.62 + i * 0.75 - (i === 3 ? 0.04 : 0);
      const v = grain(i, f.id, 5);
      rect(c, 0.14, y - 0.24, 0.3, 0.24, v > 0.5 ? '#a68756' : '#8e7350');
      disc(c, 0.62, y - 0.1, 0.1, 'rgba(0,0,0,0)', '#b5652d', Math.max(p.px, 0.03));
      rect(c, 0.76, y - 0.18, 0.1, 0.18, 'rgba(200, 210, 200, 0.7)');
      rect(c, 0.76, y - 0.21, 0.1, 0.04, STEEL_DARK);
    }
  },
  coldStore(c, f, p) {
    // The cold store: a thick insulated door, a big latch, a thermometer, frost at the edges.
    rect(c, 0.04, 0.02, 0.92, 1.98, '#cfd6d3');
    rect(c, 0.1, 0.08, 0.8, 1.86, '#e9eeec');
    outline(c, 0.1, 0.08, 0.8, 1.86, '#8f9997', Math.max(p.px, 0.03));
    rect(c, 0.66, 0.85, 0.2, 0.28, STEEL_DARK);
    rect(c, 0.7, 0.92, 0.18, 0.06, STEEL);
    rect(c, 0.2, 0.2, 0.08, 0.5, '#f8f8f4');
    rect(c, 0.225, 0.45, 0.03, 0.24, '#b0281c');
    rect(c, 0.12, 1.9, 0.76, 0.04, IRON);
    c.fillStyle = 'rgba(235, 248, 255, 0.9)';
    for (let i = 0; i < 9; i++) c.fillRect(0.06 + grain(i, f.id, 6) * 0.84, 0.04 + grain(i, f.id, 7) * 0.06, 0.06, 0.02);
  },
  vatSmall(c, f, p) {
    // A small vat: a glass cylinder of liquid on a brass base, a lid with a pipe.
    rect(c, 0.14, 0.12, 0.72, 0.12, BRASS);
    vessel(c, f, 0.2, 0.24, 0.6, 1.5, 0.82, p);
    rect(c, 0.14, 1.74, 0.72, 0.16, BRASS);
    rect(c, 0.2, 1.9, 0.6, 0.1, BRASS_DARK);
    line(c, 0.5, 0.12, 0.5, 0, STEEL_DARK, Math.max(p.px, 0.06));
    gauge(c, 0.5, 1.82, 0.06, 0.4, p);
  },
  vatLarge(c, f, p) {
    // A large vat: a tall glass tank in brass hoops on a stand, piped and cabled, with a dial and a valve.
    rect(c, 0.1, 0.16, 1.8, 0.16, BRASS);
    rect(c, 0.1, 0.16, 1.8, 0.04, BRASS_LIT);
    vessel(c, f, 0.2, 0.32, 1.6, 2.24, 0.88, p);
    for (const y of [0.95, 1.65]) rect(c, 0.16, y, 1.68, 0.06, BRASS);
    rect(c, 0.1, 2.56, 1.8, 0.18, BRASS);
    rect(c, 0.2, 2.74, 0.12, 0.26, BRASS_DARK);
    rect(c, 1.68, 2.74, 0.12, 0.26, BRASS_DARK);
    line(c, 0.6, 0.16, 0.6, 0, STEEL_DARK, Math.max(p.px, 0.07));
    line(c, 1.4, 0.16, 1.4, 0, '#1f1b17', Math.max(p.px, 0.05));
    gauge(c, 1.0, 2.65, 0.08, 0.55, p);
    disc(c, 1.6, 2.65, 0.07, '#a32a1e');
  },
  burner(c, f, p) {
    // The biomass burner: a cast-iron stove, its firebox glowing through the slot, a flue up, a pressure gauge.
    round(c, 0.08, 0.3, 1.84, 1.66, 0.12, IRON, '#151413', Math.max(p.px, 0.03));
    rect(c, 0.08, 1.9, 1.84, 0.1, '#151413');
    rect(c, 0.3, 0.9, 0.9, 0.7, '#3a3835');
    outline(c, 0.3, 0.9, 0.9, 0.7, '#555048', Math.max(p.px, 0.03));
    const k = flicker(p.frame, f.id * 3);
    const fire = c.createLinearGradient(0, 1.2, 0, 1.45);
    fire.addColorStop(0, `rgba(255, 210, 90, ${0.9 * k})`);
    fire.addColorStop(1, `rgba(220, 80, 20, ${0.95 * k})`);
    c.fillStyle = fire;
    c.fillRect(0.4, 1.2, 0.7, 0.22);
    for (let i = 0; i < 5; i++) line(c, 0.4 + i * 0.175, 1.2, 0.4 + i * 0.175, 1.42, '#3a3835', Math.max(p.px, 0.025));
    rect(c, 0.62, 1.0, 0.26, 0.05, STEEL);
    rect(c, 1.4, 0, 0.22, 0.32, '#2a2826');
    rect(c, 1.36, 0.24, 0.3, 0.06, '#151413');
    gauge(c, 1.55, 0.7, 0.13, 0.45, p);
    rivets(c, 0.08, 0.3, 1.84, 1.66, 0.3, '#5c5850');
  },
  fuseBoard(c, _f, p) {
    // The fuse board: a slate board in a wooden frame, rows of white fuses, a brass knife switch, labels.
    rect(c, 0.08, 0.06, 0.84, 0.88, WOOD_DARK);
    rect(c, 0.13, 0.11, 0.74, 0.78, '#3d4044');
    for (let row = 0; row < 3; row++) {
      for (let i = 0; i < 4; i++) {
        rect(c, 0.18 + i * 0.13, 0.18 + row * 0.18, 0.08, 0.11, '#eeeae0');
        rect(c, 0.18 + i * 0.13, 0.22 + row * 0.18, 0.08, 0.03, BRASS);
      }
    }
    rect(c, 0.72, 0.2, 0.08, 0.48, STEEL_DARK);
    line(c, 0.76, 0.66, 0.68, 0.3, BRASS_LIT, Math.max(p.px, 0.04));
    disc(c, 0.68, 0.28, 0.04, BAKELITE);
    rect(c, 0.18, 0.74, 0.5, 0.08, CREAM);
  },
  penGate(c, f, p) {
    // A pen gate: iron bars in a frame, a cross rail, and the bolt.
    shaftBack(c, f, p);
    rect(c, 0.08, 0, 0.84, 0.06, IRON);
    rect(c, 0.08, 1.94, 0.84, 0.06, IRON);
    for (let i = 0; i < 5; i++) rect(c, 0.12 + i * 0.18, 0, 0.06, 2, IRON);
    rect(c, 0.08, 0.95, 0.84, 0.06, IRON);
    rect(c, 0.6, 0.86, 0.32, 0.06, BRASS);
    disc(c, 0.64, 0.89, 0.04, BRASS_LIT);
  },
  trough(c, f, p) {
    // A wooden feed trough on short legs, feed heaped in it.
    c.beginPath();
    c.moveTo(0.06, 0.58);
    c.lineTo(0.94, 0.58);
    c.lineTo(0.84, 0.88);
    c.lineTo(0.16, 0.88);
    c.closePath();
    c.fillStyle = WOOD;
    c.fill();
    c.strokeStyle = WOOD_DARK;
    c.lineWidth = Math.max(p.px, 0.025);
    c.stroke();
    for (let i = 0; i < 9; i++) disc(c, 0.16 + i * 0.085, 0.58 - grain(i, f.id, 8) * 0.05, 0.04, '#b08a3e');
    rect(c, 0.2, 0.88, 0.06, 0.12, WOOD_DARK);
    rect(c, 0.74, 0.88, 0.06, 0.12, WOOD_DARK);
    line(c, 0.06, 0.7, 0.94, 0.7, IRON, Math.max(p.px, 0.02));
  },
  ladder(c, f, p) {
    // Two steel rails with rungs every third of a cell, bolted to the shaft wall.
    shaftBack(c, f, p);
    rect(c, 0.18, 0, 0.07, f.h, STEEL_DARK);
    rect(c, 0.75, 0, 0.07, f.h, STEEL_DARK);
    rect(c, 0.2, 0, 0.02, f.h, STEEL);
    rect(c, 0.77, 0, 0.02, f.h, STEEL);
    for (let y = 0.16; y < f.h; y += 1 / 3) rect(c, 0.25, y, 0.5, 0.05, STEEL);
    for (let y = 0.5; y < f.h; y += 2) {
      rect(c, 0.1, y, 0.08, 0.05, IRON);
      rect(c, 0.82, y, 0.08, 0.05, IRON);
    }
  },
  hatch(c, _f, p) {
    // The hatch at the top of the shaft, at ground level: a round steel lid on a hinge, with a wheel.
    rect(c, 0.02, 0, 0.1, 1, '#4a4239');
    rect(c, 0.88, 0, 0.1, 1, '#4a4239');
    rect(c, 0, -0.06, 1, 0.16, '#5d6a67');
    rect(c, 0, -0.06, 1, 0.04, '#8b9894');
    rect(c, -0.06, -0.02, 0.1, 0.1, IRON);
    disc(c, 0.5, -0.1, 0.1, 'rgba(0,0,0,0)', BRASS, Math.max(p.px, 0.03));
    rect(c, 0.46, -0.1, 0.08, 0.04, BRASS);
  },
  mooring(c, _f, p) {
    // A wooden mooring post rising from the water, a coil of rope round it.
    rect(c, 0.36, 0.1, 0.28, 0.9, WOOD_DARK);
    rect(c, 0.32, 0.06, 0.36, 0.08, WOOD);
    for (let i = 0; i < 4; i++) line(c, 0.32, 0.36 + i * 0.07, 0.68, 0.32 + i * 0.07, '#c8ab6e', Math.max(p.px, 0.03));
    c.strokeStyle = '#c8ab6e';
    c.lineWidth = Math.max(p.px, 0.025);
    c.beginPath();
    c.moveTo(0.66, 0.4);
    c.quadraticCurveTo(1.05, 0.55, 1.0, 0.85);
    c.stroke();
  },
  launch(c, f, p) {
    // The launch: a small motor boat on the water, dark red hull with a pale stripe, a cabin with portholes.
    const w = f.w;
    c.beginPath();
    c.moveTo(0.04, 0.56);
    c.lineTo(w - 0.02, 0.5);
    c.lineTo(w - 0.2, 0.95);
    c.lineTo(0.2, 0.95);
    c.closePath();
    c.fillStyle = '#6e2a1c';
    c.fill();
    line(c, 0.1, 0.64, w - 0.08, 0.6, '#e9dfc4', Math.max(p.px, 0.04));
    round(c, w * 0.35, 0.22, w * 0.4, 0.32, 0.05, '#e9dfc4', '#5a4a3a', Math.max(p.px, 0.02));
    for (let i = 0; i < 2; i++) disc(c, w * 0.45 + i * w * 0.15, 0.36, 0.045, '#3a4a55', BRASS, Math.max(p.px, 0.015));
    line(c, w * 0.3, 0.5, w * 0.3, 0.1, IRON, Math.max(p.px, 0.025));
    rect(c, 0.12, 0.44, 0.18, 0.08, STEEL_DARK); // the motor's cowl at the stern
  },
  turbine(c, _f, p) {
    // The wave turbine in the cave's mouth: a riveted drum on a frame, its vanes, a cable away up the wall.
    rect(c, 0.1, 0, 0.08, 2, IRON);
    rect(c, 0.82, 0, 0.08, 2, IRON);
    round(c, 0.16, 0.2, 0.68, 0.8, 0.1, '#5d6a67', '#2c3331', Math.max(p.px, 0.03));
    rivets(c, 0.16, 0.2, 0.68, 0.8, 0.2, '#9aa6a2');
    disc(c, 0.5, 1.45, 0.3, 'rgba(0,0,0,0)', BRASS, Math.max(p.px, 0.04));
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 + (p.frame.still ? 0 : p.frame.now / 900);
      line(c, 0.5, 1.45, 0.5 + Math.cos(a) * 0.28, 1.45 + Math.sin(a) * 0.28, BRASS_DARK, Math.max(p.px, 0.04));
    }
    disc(c, 0.5, 1.45, 0.06, BRASS);
    line(c, 0.5, 1.0, 0.5, 1.15, STEEL_DARK, Math.max(p.px, 0.06));
    line(c, 0.84, 0.3, 0.98, 0, '#1f1b17', Math.max(p.px, 0.04));
  },
  fishTrap(c, _f, p) {
    // A wire fish trap, a cylinder with a funnel mouth, half in the water on a rope.
    line(c, 0.5, 0, 0.5, 0.45, '#c8ab6e', Math.max(p.px, 0.025));
    round(c, 0.14, 0.45, 0.72, 0.45, 0.2, 'rgba(120, 140, 130, 0.35)', STEEL_DARK, Math.max(p.px, 0.025));
    for (let i = 1; i < 5; i++) line(c, 0.14 + i * 0.144, 0.47, 0.14 + i * 0.144, 0.88, STEEL_DARK, Math.max(p.px * 0.7, 0.012));
    c.beginPath();
    c.moveTo(0.14, 0.5);
    c.lineTo(0.3, 0.67);
    c.lineTo(0.14, 0.85);
    c.strokeStyle = STEEL_DARK;
    c.lineWidth = Math.max(p.px, 0.02);
    c.stroke();
  },
  lamp(c, f, p) {
    // A caged lamp on a cord from the ceiling: the bulb's glow, the wire cage over it, a brass cap.
    const k = flicker(p.frame, f.id);
    const glow = c.createRadialGradient(0.5, 0.48, 0.02, 0.5, 0.48, 0.5);
    glow.addColorStop(0, `rgba(255, 236, 170, ${0.85 * k})`);
    glow.addColorStop(1, 'rgba(255, 200, 120, 0)');
    c.fillStyle = glow;
    c.fillRect(0, 0, 1, 1);
    line(c, 0.5, 0, 0.5, 0.2, '#1f1b17', Math.max(p.px, 0.025));
    rect(c, 0.4, 0.2, 0.2, 0.1, BRASS);
    disc(c, 0.5, 0.45, 0.13, `rgba(255, 244, 200, ${Math.min(1, 0.95 * k)})`);
    c.strokeStyle = IRON;
    c.lineWidth = Math.max(p.px * 0.8, 0.02);
    c.beginPath();
    c.ellipse(0.5, 0.45, 0.18, 0.2, 0, 0, Math.PI * 2);
    c.moveTo(0.5, 0.25);
    c.lineTo(0.5, 0.65);
    c.moveTo(0.32, 0.45);
    c.lineTo(0.68, 0.45);
    c.stroke();
  },
  lever(c, f, p) {
    // An alarm lever: a wall plate, the lever with its red knob, and its framed IN CASE OF card beside it.
    rect(c, 0.1, 0.15, 0.3, 0.6, STEEL_DARK);
    rivets(c, 0.1, 0.15, 0.3, 0.6, 0.3, STEEL);
    line(c, 0.25, 0.55, 0.25, 0.22, STEEL, Math.max(p.px, 0.05));
    disc(c, 0.25, 0.2, 0.07, '#b0281c');
    rect(c, 0.48, 0.2, 0.42, 0.52, BRASS_DARK);
    rect(c, 0.51, 0.23, 0.36, 0.46, '#f4efe0');
    rect(c, 0.55, 0.28, 0.28, 0.05, '#b0281c');
    for (let i = 0; i < 4; i++) line(c, 0.55, 0.4 + i * 0.07, 0.55 + 0.12 + grain(i, f.id, 9) * 0.16, 0.4 + i * 0.07, '#5a544a', Math.max(p.px * 0.7, 0.015));
  },
  intercom(c, _f, p) {
    // An intercom point: a bakelite box on the wall, its speaker grille, a call button, a cable down.
    line(c, 0.5, 0, 0.5, 0.2, '#1f1b17', Math.max(p.px, 0.03));
    round(c, 0.22, 0.2, 0.56, 0.6, 0.08, BAKELITE, IRON, Math.max(p.px, 0.02));
    disc(c, 0.5, 0.42, 0.16, BAKELITE_LIT);
    for (let i = -2; i <= 2; i++) line(c, 0.38, 0.42 + i * 0.05, 0.62, 0.42 + i * 0.05, BAKELITE, Math.max(p.px * 0.7, 0.015));
    disc(c, 0.5, 0.68, 0.045, CREAM);
  },
  deviceRack(c, f, p) {
    // A painted board screwed to the wall: green enamel in a darker rim, brass screws at its corners, and its pegs,
    // brass dowels each over a cream painted ring (render/rack.ts says where); under the lamp or the lever that share
    // a cell of it, a brass rail across the cell's foot carries that cell's pegs.
    round(c, 0.03, 0.04, f.w - 0.06, 0.92, 0.04, ENAMEL, ENAMEL_DARK, Math.max(p.px, 0.03));
    rect(c, 0.07, 0.08, f.w - 0.14, 0.02, 'rgba(255, 255, 255, 0.12)');
    for (const [x, y] of [[0.1, 0.11], [f.w - 0.1, 0.11], [0.1, 0.89], [f.w - 0.1, 0.89]] as const) disc(c, x, y, 0.025, BRASS, BRASS_DARK, Math.max(p.px * 0.5, 0.008));
    for (let i = 0; i < f.w; i++) {
      if (!sharing(p.s, f.x + i, f.y)) continue;
      const x0 = i === 0 ? 0.06 : i;
      const x1 = i === f.w - 1 ? f.w - 0.06 : i + 1;
      line(c, x0, RAIL + 0.012, x1, RAIL + 0.012, 'rgba(0, 0, 0, 0.3)', Math.max(p.px, 0.035));
      line(c, x0, RAIL, x1, RAIL, BRASS, Math.max(p.px, 0.03));
    }
    for (const peg of pegsOf(p.s, f)) {
      disc(c, peg.x, peg.y, 0.055, 'rgba(0,0,0,0)', CREAM, Math.max(p.px * 0.7, 0.012));
      disc(c, peg.x + 0.012, peg.y + 0.014, 0.03, 'rgba(0, 0, 0, 0.35)');
      disc(c, peg.x, peg.y, 0.03, BRASS, BRASS_DARK, Math.max(p.px * 0.6, 0.01));
      disc(c, peg.x - 0.01, peg.y - 0.01, 0.01, BRASS_LIT);
    }
  },
  fan(c, _f, p) {
    // A fan in a round cage: brass blades behind wire.
    disc(c, 0.5, 0.5, 0.42, '#3b332b', IRON, Math.max(p.px, 0.04));
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + (p.frame.still ? 0 : p.frame.now / 120);
      c.beginPath();
      c.ellipse(0.5 + Math.cos(a) * 0.2, 0.5 + Math.sin(a) * 0.2, 0.18, 0.07, a, 0, Math.PI * 2);
      c.fillStyle = BRASS;
      c.fill();
    }
    disc(c, 0.5, 0.5, 0.06, BRASS_DARK);
    for (const r of [0.2, 0.32, 0.42]) disc(c, 0.5, 0.5, r, 'rgba(0,0,0,0)', IRON, Math.max(p.px * 0.7, 0.015));
  },
};

/** A door jammed shut: its panel bowed out against the frame (a hatch's lid bowed up), cracks at the frame's corners. */
function jammed(c: Ctx, f: Fixture, p: Pen): void {
  const lw = Math.max(p.px * 1.5, 0.04);
  c.strokeStyle = IRON;
  c.lineWidth = lw;
  c.beginPath();
  if (f.kind === 'hatch') {
    c.moveTo(0, -0.06);
    c.quadraticCurveTo(0.5, -0.24, 1, -0.06);
  } else {
    for (const [x, out] of [[0.08, -0.12], [0.92, 1.12]] as const) {
      c.moveTo(x, 0.04);
      c.quadraticCurveTo(out, f.h / 2, x, f.h - 0.04);
    }
  }
  c.stroke();
  const corners: [number, number, number, number][] = f.kind === 'hatch' ? [[0.05, 0.05, 1, 1], [0.95, 0.05, -1, 1]] : [[0.05, 0.05, 1, 1], [0.95, f.h - 0.05, -1, -1]];
  for (const [x, y, dx, dy] of corners) {
    const col = '#1a1816';
    const w = Math.max(p.px, 0.025);
    line(c, x, y, x + dx * 0.12, y + dy * 0.08, col, w);
    line(c, x + dx * 0.12, y + dy * 0.08, x + dx * 0.1, y + dy * 0.2, col, w);
    line(c, x + dx * 0.1, y + dy * 0.2, x + dx * 0.22, y + dy * 0.28, col, w);
  }
}

export function drawFixtures(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const S = view.ppc;
  const pen: Pen = { s, frame, px: 1 / S, S };
  // Ladders first: the hatch and the lamps of the shafts they run up are drawn over them. Then the device rack, under
  // the lamp and the lever that share its cells.
  const first = (f: Fixture) => (f.kind === 'ladder' ? 0 : f.kind === 'deviceRack' ? 1 : 2);
  const order = [...s.fixtures].sort((a, b) => first(a) - first(b));
  for (const f of order) {
    const a = cellToScreen(view, screen, f.x, f.y);
    if (a.x > screen.w || a.y > screen.h || a.x + (f.w + 1) * S < 0 || a.y + (f.h + 1) * S < screen.top) continue;
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.scale(S, S);
    DRAW[f.kind](ctx, f, pen);
    if (f.stuck) jammed(ctx, f, pen);
    ctx.restore();
  }
}
