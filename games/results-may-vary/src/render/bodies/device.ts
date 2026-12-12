// A device (SPEC 10.1, 10.6): drawn as it was built, the case seen side-on with the lid on, as the benchtop's
// sketch draws it (proto/case.html), only smaller. Its case's shape and size; each thing screwed on (a grip and
// cell, a battery pack, a trigger, a barrel, an emitter dish, a pneuma bottle, a caloric flask, an odic jar) on the
// mount it was fitted to, standing off that wall; the lid riveted on with its brass plate, and a glass port in it
// showing the core's colour. Read from `Device.build`, `Device.core`, `Device.on`, and content alone: never what
// a part does. An emitter switched on shows it: the port lit and glowing, the dish's bead lit, a ring over it.
//
// Every size here is in the sketch's units (a case's cell is 64), drawn under a scale of cells to a unit that
// depends on where the device is (`SCALE`). Too small for its parts (the hand at the fitted view), the case is a
// plain block with its port, and of what is screwed on only barrels, the grip, and the dish survive, as strokes.
//
// Wherever it is in the world (in the hand, set down on the bench or the floor, in the chamber's mount) the case is
// turned so the wall with the most barrels leads (`lead`): along the aim, or lying with its barrels flat, never
// standing on one. On the hand's tag it is drawn as built, as the benchtop showed it, its front to the right.
// The fever's work on the bench is the case open: its pieces, conduit, and outside things appearing as the work
// goes on, the lid on only when it is done.

import { CASES, mountsOf, type Mount, type OutsideId, type Side } from '../../content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS } from '../../content/looks.ts';
import { conduitFittings, turnedCells } from '../../sim/hook/pieces.ts';
import type { Build, Piece } from '../../sim/hook/types.ts';
import { chamberRoom } from '../../sim/hook/stations.ts';
import type { GameState } from '../../sim/state.ts';
import { disc, ellipse, stroke, type Ctx, type Pen } from './pen.ts';
import { drawnSize } from './size.ts';

export const BRASS = '#b48d3a';
export const BRASS_LIT = '#e2c56d';
export const BRASS_DARK = '#6e5420';
export const BAKELITE = '#3a2418';

/** What a device is drawn from: its build, its core's kind (the colour), and whether it is switched on. */
export interface DeviceLook {
  build: Build;
  core: string;
  on?: boolean;
}

/** Cells to one of the sketch's units, by where the device is drawn. */
export const SCALE = { hand: 0.001, bench: 0.0007, floor: 0.001, mount: 0.0014 } as const;

export function coreColour(kind: string): string {
  return CORE_LOOKS.find((l) => l.id === kind)?.colour ?? '#888888';
}

function lookColour(kind: string): string {
  return [...CORE_LOOKS, ...MOD_LOOKS].find((l) => l.id === kind)?.colour ?? '#888888';
}

/** A case's cell, and its wall outside the cells, in the sketch's units. */
const C = 64;
const WALL = 16;
export const VEC: Readonly<Record<Side, [number, number]>> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const ANGLE: Readonly<Record<Side, number>> = { N: 0, E: Math.PI / 2, S: Math.PI, W: (3 * Math.PI) / 2 };
/** How far each thing stands off its wall and how far it spreads either side of its mount (the sketch's). */
const REACH: Readonly<Record<OutsideId, { len: number; half: number }>> = {
  grip: { len: 202, half: 72 },
  pack: { len: 80, half: 72 },
  trigger: { len: 66, half: 46 },
  barrel: { len: 270, half: 27 },
  dish: { len: 122, half: 62 },
  bottle: { len: 142, half: 34 },
  flask: { len: 142, half: 42 },
  jar: { len: 142, half: 36 },
};
/** The dish's middle, out from its wall: where a pulse leaves. */
const DISH_MIDDLE = 100;
/** The lid's port: its middle, right of the plate, and its least radius. */
const PORT = { x: 80, r: 26 };

type Pt = { x: number; y: number };

/** The inside of the case, centred on (0, 0). */
function inside(build: Build): { W: number; H: number } {
  return { W: CASES[build.case].w * C, H: CASES[build.case].h * C };
}

/** Where a mount sits on the outside wall, the case's middle at (0, 0). */
function mountAt(m: Mount, W: number, H: number): Pt {
  const [vx, vy] = VEC[m.side];
  return { x: (m.x + 0.5) * C - W / 2 + vx * (C / 2 + WALL), y: (m.y + 0.5) * C - H / 2 + vy * (C / 2 + WALL) };
}

/** A point off a mount on `side`: `a` across the wall, `d` out from it. */
function off(at: Pt, side: Side, a: number, d: number): Pt {
  const t = ANGLE[side];
  return { x: at.x + a * Math.cos(t) + d * Math.sin(t), y: at.y + a * Math.sin(t) - d * Math.cos(t) };
}

/** The wall that leads when the device is aimed: the one with the most barrels (the front first on a tie); the front with none. */
function leadOf(build: Build): Side {
  const mounts = mountsOf(build.case);
  const n: Record<Side, number> = { N: 0, E: 0, S: 0, W: 0 };
  for (const f of build.fitted) if (f.thing === 'barrel' && mounts[f.mount]) n[mounts[f.mount]!.side]++;
  let best: Side = 'E';
  for (const s of ['E', 'N', 'S', 'W'] as const) if (n[s] > n[best]) best = s;
  return best;
}

/** A point turned so the wall `side` faces +x: a quarter turn for the top or the bottom, mirrored for the back. */
function turn(v: Pt, side: Side): Pt {
  if (side === 'N') return { x: -v.y, y: v.x };
  if (side === 'S') return { x: v.y, y: -v.x };
  if (side === 'W') return { x: -v.x, y: v.y };
  return v;
}

function turnCanvas(c: Ctx, side: Side): void {
  if (side === 'N') c.rotate(Math.PI / 2);
  else if (side === 'S') c.rotate(-Math.PI / 2);
  else if (side === 'W') c.scale(-1, 1);
}

/** Where a device's parts are, in cells from its case's middle, at scale `k`, turned to lead or as built. */
interface DeviceShape {
  /** Where the hand holds it: the grip's handle, else the middle of the case's bottom. */
  hold: Pt;
  /** Each barrel's mouth. */
  muzzles: Pt[];
  /** The dish's middle, or null. */
  dish: Pt | null;
  /** The middle of the leading wall (the front, as built). */
  front: Pt;
  /** Everything drawn, as a box. */
  box: { x0: number; y0: number; x1: number; y1: number };
}

export function deviceShape(build: Build, k: number, lead: boolean): DeviceShape {
  const { W, H } = inside(build);
  const mounts = mountsOf(build.case);
  const side = lead ? leadOf(build) : 'E';
  const pts: Pt[] = [
    { x: -W / 2 - WALL, y: -H / 2 - WALL },
    { x: W / 2 + WALL, y: H / 2 + WALL },
  ];
  let hold: Pt = { x: 0, y: H / 2 + WALL };
  const muzzles: Pt[] = [];
  let dish: Pt | null = null;
  for (const f of build.fitted) {
    const m = mounts[f.mount];
    if (!m) continue;
    const at = mountAt(m, W, H);
    const r = REACH[f.thing];
    for (const [a, d] of [[-r.half, 0], [r.half, 0], [-r.half, r.len], [r.half, r.len]] as const) pts.push(off(at, m.side, a, d));
    if (f.thing === 'barrel') muzzles.push(off(at, m.side, 0, r.len));
    else if (f.thing === 'dish') dish = off(at, m.side, 0, DISH_MIDDLE);
    else if (f.thing === 'grip') hold = off(at, m.side, -14, 92);
  }
  const [vx, vy] = VEC[side];
  const t = (v: Pt): Pt => {
    const w = turn(v, side);
    return { x: w.x * k, y: w.y * k };
  };
  const box = pts.map(t);
  return {
    hold: t(hold),
    muzzles: muzzles.map(t),
    dish: dish && t(dish),
    front: t({ x: vx * (W / 2 + WALL), y: vy * (H / 2 + WALL) }),
    box: { x0: Math.min(...box.map((p) => p.x)), y0: Math.min(...box.map((p) => p.y)), x1: Math.max(...box.map((p) => p.x)), y1: Math.max(...box.map((p) => p.y)) },
  };
}

/** Set down on a surface, turned to lead: where its case's middle is from the middle of what it stands on, in cells. */
export function restOn(build: Build, k: number): Pt {
  const { box } = deviceShape(build, k, true);
  return { x: -(box.x0 + box.x1) / 2, y: -box.y1 };
}

/** A colour, from a pen (`rgb(…)`) or a hex, at an opacity. */
function fade(col: string, a: number): string {
  if (col.startsWith('#')) {
    const n = parseInt(col.slice(1), 16);
    return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
  }
  return col.replace('rgb(', 'rgba(').replace(')', `, ${a})`);
}

export function rr(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

export function box(c: Ctx, x: number, y: number, w: number, h: number, r: number, fill: string | null, line?: string | null, lw = 1.5): void {
  rr(c, x, y, w, h, r);
  if (fill) {
    c.fillStyle = fill;
    c.fill();
  }
  if (line) {
    c.strokeStyle = line;
    c.lineWidth = lw;
    c.stroke();
  }
}

/** The warm glow of something switched on (the sketch's struck lamp), radius `r`. */
function glow(c: Ctx, x: number, y: number, r: number): void {
  const g = c.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, 'rgba(255, 245, 200, 0.95)');
  g.addColorStop(0.45, 'rgba(255, 238, 180, 0.55)');
  g.addColorStop(1, 'rgba(255, 238, 180, 0)');
  c.fillStyle = g;
  c.fillRect(x - r, y - r, r * 2, r * 2);
}

/** How a thing is drawn: a pixel in units, fine detail, switched on. */
interface Detail {
  u: number;
  fine: boolean;
  on: boolean;
}

/** A thing that screws on, standing up off a top mount (the wall at 0, rising to −len), as the sketch draws it. */
function drawThing(c: Ctx, p: Pen, kind: OutsideId, d: Detail): void {
  const col = p.col;
  const lw = (n: number) => Math.max(n, d.u * 0.5);
  const collar = () => box(c, -22, -16, 44, 16, 2, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
  const neck = () => box(c, -12, -38, 24, 24, 2, fade(col('#bee1e6'), 0.5), col('#d7f5fa'), lw(1.5));
  const glass = (draw: () => void) => {
    draw();
    c.fillStyle = fade(col('#bee1e6'), 0.28);
    c.fill();
    c.strokeStyle = col('#d7f5fa');
    c.lineWidth = lw(2);
    c.stroke();
  };
  switch (kind) {
    case 'barrel': {
      box(c, -24, -20, 48, 20, 3, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
      box(c, -13, -236, 26, 218, 4, col('#b8923f'), col('#5c4517'), lw(1.5));
      if (d.fine) {
        c.fillStyle = col('#5c4517');
        for (let y = -50; y > -230; y -= 30) c.fillRect(-13, y, 26, 3);
      }
      c.beginPath();
      c.moveTo(-13, -236);
      c.lineTo(-26, -270);
      c.lineTo(26, -270);
      c.lineTo(13, -236);
      c.closePath();
      c.fillStyle = col('#d2ac55');
      c.fill();
      c.strokeStyle = col('#5c4517');
      c.lineWidth = lw(1.5);
      c.stroke();
      break;
    }
    case 'grip': {
      c.beginPath();
      c.moveTo(-46, 0);
      c.lineTo(46, 0);
      c.lineTo(18, -178);
      c.quadraticCurveTo(-26, -202, -72, -176);
      c.closePath();
      c.fillStyle = col('#6a4326');
      c.fill();
      c.strokeStyle = col('#2a180a');
      c.lineWidth = lw(2);
      c.stroke();
      c.save();
      c.translate(-14, -92);
      c.rotate(0.2);
      box(c, -21, -56, 42, 112, 9, col('#8b9094'), col('#3c4043'), lw(1.5));
      if (d.fine) {
        c.fillStyle = col('#6c7175');
        c.fillRect(-21, -34, 42, 6);
        c.fillRect(-21, 28, 42, 6);
      }
      c.restore();
      box(c, -38, -12, 76, 12, 2, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
      break;
    }
    case 'trigger': {
      c.lineCap = 'round';
      c.strokeStyle = col('#7d8388');
      c.lineWidth = lw(6);
      c.beginPath();
      c.moveTo(-42, -2);
      c.quadraticCurveTo(-40, -64, 2, -64);
      c.quadraticCurveTo(40, -64, 40, -2);
      c.stroke();
      c.strokeStyle = col('#c9a24a');
      c.lineWidth = lw(7);
      c.beginPath();
      c.moveTo(4, -2);
      c.quadraticCurveTo(12, -28, 0, -46);
      c.stroke();
      break;
    }
    case 'dish': {
      box(c, -18, -14, 36, 14, 2, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
      box(c, -6, -68, 12, 56, 2, col('#b8923f'), col('#5c4517'), lw(1.5));
      c.lineCap = 'round';
      c.beginPath();
      c.arc(0, -150, 84, Math.PI * 0.25, Math.PI * 0.75);
      c.strokeStyle = col('#5c4517');
      c.lineWidth = Math.max(11, d.u);
      c.stroke();
      c.strokeStyle = col('#d2ac55');
      c.lineWidth = Math.max(7, d.u * 0.6);
      c.stroke();
      stroke(c, [0, -68, 0, -112], col('#3c2e0e'), lw(3));
      if (d.on) {
        // Switched on: the bead lit in a glow, and a ring standing over the dish, at least a few pixels across.
        const r = Math.max(40, d.u * 3);
        glow(c, 0, -116, Math.max(52, d.u * 4));
        c.beginPath();
        c.arc(0, -116, r, Math.PI * 1.15, Math.PI * 1.85);
        c.strokeStyle = `rgba(255, 252, 235, ${0.75 + 0.2 * Math.sin(p.t * 3)})`;
        c.lineWidth = Math.max(5, d.u);
        c.stroke();
      }
      disc(c, 0, -116, Math.max(6, d.u * 0.6), d.on ? '#fffdf0' : col('#efe9da'));
      break;
    }
    case 'pack': {
      box(c, -37, -12, 74, 12, 2, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
      box(c, -71, -78, 142, 66, 6, col('#4b3626'), col('#1e150d'), lw(2));
      for (let i = 0; i < 3; i++) box(c, -63 + i * 44, -70, 38, 50, 6, col('#8b9094'), col('#3c4043'), lw(1.5));
      stroke(c, [-71, -46, 71, -46], col('#2a180a'), lw(4));
      break;
    }
    case 'bottle': {
      collar();
      neck();
      glass(() => rr(c, -30, -132, 60, 96, 14));
      box(c, -26, -104, 52, 66, 11, fade(col('#a77bf0'), 0.75), null, 0);
      box(c, -10, -142, 20, 12, 3, col('#6a4326'), col('#2a180a'), lw(1.5));
      if (d.fine) stroke(c, [-20, -116, -20, -60], 'rgba(255, 255, 255, 0.6)', lw(3));
      break;
    }
    case 'flask': {
      collar();
      neck();
      glass(() => {
        c.beginPath();
        c.arc(0, -84, 42, 0, Math.PI * 2);
      });
      disc(c, 0, -80, 32, fade(col('#e0553a'), 0.8));
      box(c, -10, -140, 20, 14, 3, col('#6a4326'), col('#2a180a'), lw(1.5));
      break;
    }
    case 'jar': {
      collar();
      neck();
      glass(() => rr(c, -34, -126, 68, 90, 8));
      box(c, -30, -108, 60, 68, 6, fade(col('#3c9696'), 0.75), null, 0);
      c.strokeStyle = col('#2b3a52');
      c.lineWidth = lw(7);
      c.lineCap = 'butt';
      c.beginPath();
      c.moveTo(-14, -50);
      c.lineTo(-14, -90);
      c.arc(0, -90, 14, Math.PI, 0);
      c.lineTo(14, -50);
      c.stroke();
      box(c, -14, -142, 28, 16, 3, col('#3c4043'), col('#14110e'), lw(1.5));
      break;
    }
  }
}

/** Too small for its parts: what survives of a thing as a stroke (barrels, the grip, the dish); the rest is dropped. */
function strokeThing(c: Ctx, p: Pen, kind: OutsideId, u: number): void {
  if (kind === 'barrel') stroke(c, [0, 0, 0, -270], p.col('#b8923f'), Math.max(26, u));
  else if (kind === 'grip') stroke(c, [0, -10, -20, -180], p.col('#6a4326'), Math.max(60, u));
  else if (kind === 'dish') stroke(c, [-50, -90, 50, -90], p.col('#d2ac55'), Math.max(14, u * 0.8));
}

interface DrawOpts {
  /** Turned so the wall with the most barrels leads along +x (in the hand, in the mount). */
  lead?: boolean;
  /** The fever's work so far, 0 to 1: under 1 the case is open and only the things put in so far are drawn. */
  built?: number;
  /** The pieces, for the fever's open case (each placed piece drawn by its shape, in its look's colour). */
  pieces?: readonly Piece[];
}

/** A device at scale `k` (cells to a unit), its case's middle at (0, 0). */
export function drawDevice(c: Ctx, p: Pen, d: DeviceLook, k: number, o: DrawOpts = {}): void {
  const build = d.build;
  const { W, H } = inside(build);
  const mounts = mountsOf(build.case);
  const u = p.px / k;
  const cell = C / u;
  const tiny = cell < 1.2;
  const fine = cell >= 4;
  const built = o.built ?? 1;
  const total = build.placed.length + build.laid.length + build.fitted.length;
  const n = built >= 1 ? total : Math.floor(built * total);
  const placed = build.placed.slice(0, n);
  const laid = build.laid.slice(0, Math.max(0, n - build.placed.length));
  const fitted = build.fitted.slice(0, Math.max(0, n - build.placed.length - build.laid.length));
  const lid = built >= 1;
  const on = lid && !!d.on;
  const lw = (w: number) => Math.max(w, u * 0.5);
  c.save();
  c.scale(k, k);
  if (o.lead) turnCanvas(c, leadOf(build));

  // What is screwed on, standing off its wall; the case covers its foot.
  for (const f of fitted) {
    const m = mounts[f.mount];
    if (!m) continue;
    const at = mountAt(m, W, H);
    c.save();
    c.translate(at.x, at.y);
    c.rotate(ANGLE[m.side]);
    if (tiny) strokeThing(c, p, f.thing, u);
    else drawThing(c, p, f.thing, { u, fine, on });
    c.restore();
  }

  // The case.
  if (tiny) {
    c.fillStyle = p.col('#59606a');
    c.fillRect(-W / 2 - WALL, -H / 2 - WALL, W + WALL * 2, H + WALL * 2);
  } else box(c, -W / 2 - WALL, -H / 2 - WALL, W + WALL * 2, H + WALL * 2, 16, p.col('#59606a'), p.col('#1f2327'), lw(3));

  if (!lid) {
    // Open: the inside, and what has been put in so far.
    c.fillStyle = p.col('#1b201d');
    c.fillRect(-W / 2, -H / 2, W, H);
    if (fine) {
      c.strokeStyle = 'rgba(255, 255, 255, 0.06)';
      c.lineWidth = lw(1);
      c.beginPath();
      for (let x = 1; x < CASES[build.case].w; x++) {
        c.moveTo(-W / 2 + x * C, -H / 2);
        c.lineTo(-W / 2 + x * C, H / 2);
      }
      for (let y = 1; y < CASES[build.case].h; y++) {
        c.moveTo(-W / 2, -H / 2 + y * C);
        c.lineTo(W / 2, -H / 2 + y * C);
      }
      c.stroke();
    }
    for (const pl of placed) {
      const piece = o.pieces?.find((x) => x.id === pl.piece);
      if (!piece) continue;
      for (const [a, b] of turnedCells(piece.shape, pl.r)) {
        const x = -W / 2 + (pl.x + a) * C;
        const y = -H / 2 + (pl.y + b) * C;
        box(c, x + 4, y + 4, C - 8, C - 8, 9, p.col('#2b2420'), tiny ? null : p.col('#0e0c0a'), lw(2));
        disc(c, x + C / 2, y + C / 2, 18, p.col(lookColour(piece.kind)));
      }
    }
    for (const l of laid) {
      const x = -W / 2 + (l.x + 0.5) * C;
      const y = -H / 2 + (l.y + 0.5) * C;
      for (const s of conduitFittings(l.conduit, l.r)) stroke(c, [x, y, x + (VEC[s][0] * C) / 2, y + (VEC[s][1] * C) / 2], p.col('#c9a24a'), Math.max(13, u));
    }
  } else if (!tiny) {
    // The lid, riveted on, and its brass plate.
    box(c, -W / 2 - 4, -H / 2 - 4, W + 8, H + 8, 8, p.col('#6b727c'), p.col('#1f2327'), lw(2));
    if (fine) {
      const w = CASES[build.case].w;
      for (let i = 0; i <= w; i++) for (const y of [-H / 2 + 8, H / 2 - 8]) disc(c, -W / 2 + 8 + (i * (W - 16)) / w, y, 3.5, p.col('#2b3036'));
    }
    box(c, -110, -26, 148, 52, 3, p.col('#c9a24a'), p.col('#4d3a10'), lw(1.5));
    if (fine) for (const y of [-6, 8]) stroke(c, [-92, y, 20, y], p.col('#4d3a10'), 4);
  }

  // The port in the lid in its brass bezel, its glass the core's colour; switched on, lit white at its heart in a
  // warm glow (the sketch's struck lamp), whatever the core's colour.
  if (lid) {
    const r = Math.max(PORT.r, u * 1.5);
    if (on) glow(c, PORT.x, 0, Math.max(r * 3.5, u * 5));
    disc(c, PORT.x, 0, r + Math.max(6, u * 0.6), p.col('#c9a24a'));
    disc(c, PORT.x, 0, r, p.col(coreColour(d.core)));
    if (on) disc(c, PORT.x, 0, r * 0.5, '#fffdf0');
    else if (fine) disc(c, PORT.x - r * 0.35, -r * 0.35, r * 0.3, 'rgba(255, 255, 255, 0.6)');
  }
  c.restore();
}

/** A device set down on the floor, turned to lead, standing on its lowest point at the origin (the floor's middle), its shadow under it. */
export function drawLying(c: Ctx, p: Pen, d: DeviceLook): void {
  const { box: b } = deviceShape(d.build, SCALE.floor, true);
  ellipse(c, 0, -p.px, (b.x1 - b.x0) * 0.55, Math.max(p.px, 0.03), 0, 'rgba(0, 0, 0, 0.3)');
  const at = restOn(d.build, SCALE.floor);
  c.save();
  c.translate(at.x, at.y);
  drawDevice(c, p, d, SCALE.floor, { lead: true });
  c.restore();
}

/**
 * The chamber's mount: a rod from the chamber's ceiling, a little toward the window wall, the device hung from it by
 * its case's middle and aimed at the subject (or at the middle of the floor when there is none to see), its leading
 * wall toward it. The pivot, the angle, each barrel's mouth (else the leading wall's middle), and the target, in cells.
 */
export function mountAim(s: GameState, d: DeviceLook): { x: number; y: number; angle: number; muzzles: Pt[]; target: Pt } | null {
  const room = chamberRoom(s);
  if (!room) return null;
  const windowEast = s.fixtures.some((f) => f.kind === 'window' && f.x >= room.x + room.w);
  const x = room.x + (windowEast ? room.w - 0.7 : 0.7);
  const y = room.y + 0.5;
  const subject = s.hook.chamber.subject === null ? null : s.bodies[s.hook.chamber.subject];
  let target = { x: room.x + room.w / 2, y: room.y + room.h - 0.3 };
  if (subject && !subject.unseen) target = { x: subject.x / 1000, y: subject.y / 1000 - drawnSize(subject.species, subject.mass).h / 2 };
  const angle = Math.atan2(target.y - y, target.x - x);
  // Aimed back over its shoulder it would hang upside down: it is turned over.
  const flip = Math.cos(angle) < 0 ? -1 : 1;
  const shape = deviceShape(d.build, SCALE.mount, true);
  const ends = shape.muzzles.length ? shape.muzzles : [shape.front];
  const muzzles = ends.map((m) => ({ x: x + Math.cos(angle) * m.x - Math.sin(angle) * m.y * flip, y: y + Math.sin(angle) * m.x + Math.cos(angle) * m.y * flip }));
  return { x, y, angle, muzzles, target };
}

/** The device in the mount, hung from its rod and aimed. */
export function drawMounted(c: Ctx, p: Pen, s: GameState, d: DeviceLook, toScreen: (x: number, y: number) => Pt, ppc: number): void {
  const aim = mountAim(s, d);
  if (!aim) return;
  const room = chamberRoom(s)!;
  const a = toScreen(aim.x, aim.y);
  c.save();
  c.translate(a.x, a.y);
  c.scale(ppc, ppc);
  stroke(c, [0, room.y - aim.y, 0, 0], p.col('#4a5154'), Math.max(p.px, 0.05));
  c.rotate(aim.angle);
  if (Math.cos(aim.angle) < 0) c.scale(1, -1);
  drawDevice(c, p, d, SCALE.mount, { lead: true });
  c.restore();
}
