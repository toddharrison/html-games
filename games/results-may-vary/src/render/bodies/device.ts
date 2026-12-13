// A device (SPEC 10.1, 10.6): drawn as it was built, the case seen side-on with the lid on, as the benchtop's
// sketch draws it (proto/case.html), only smaller. Its case's shape (its walls follow its cells, a hole and all) and
// size; each thing screwed on (a grip and cell, a battery pack, a trigger, a barrel, an emitter dish, a glass vial of
// its shape) on the mount it was fitted to, standing off that wall; the lid riveted on with its brass plate (on the
// case's widest run), and a glass port in it showing the core's colour. Each source shows its level as the thing
// would: a vial its fill, coloured by what it holds (pneuma a pale blue, caloric an orange-red liquid, od a violet
// glow; empty, clear glass), the pack and the grip's cell a needle gauge. Read from `Device.build`, `Device.core`,
// `Device.on`, the sources (`sim/hook/lines.ts` `sourcesOn`), and content alone: never what a part does. An emitter
// switched on shows it: the port lit and glowing, the dish's bead lit, a ring over it.
//
// Every size here is in the sketch's units (a case's cell is 64), drawn under a scale of cells to a unit that
// depends on where the device is (`SCALE`). Too small for its parts (the hand at the fitted view), the case is a
// plain block with its port, and of what is screwed on only barrels, the grip, and the dish survive, as strokes.
// Levels are drawn from `LEVELS_PX` a case cell up (a vial about 6 px long): below that a vial shows only whether it
// holds anything, and the gauges are left off.
//
// Wherever it is in the world (in the hand, set down on the bench or the floor, in the chamber's mount) the case is
// turned so the wall with the most barrels leads (`lead`): along the aim, or lying with its barrels flat, never
// standing on one. On the hand's tag it is drawn as built, as the benchtop showed it, its front to the right.
// The fever's work on the bench is the case open: its pieces (flipped as placed), conduit (copper as copper, each of
// its two lines drawn apart), and outside things appearing as the work goes on, the lid on only when it is done. A
// device opened again is drawn open with everything in it while its work goes on.

import { CASES, caseCells, CONDUIT, inCase, mountsOf, type CaseId, type EnergyId, type Mount, type OutsideId, type Side, type VialShapeId } from '../../content/bench.ts';
import { CORE_LOOKS, MOD_LOOKS } from '../../content/looks.ts';
import { sourcesOn } from '../../sim/hook/lines.ts';
import { conduitChannels, turnedCells } from '../../sim/hook/pieces.ts';
import type { Build, Piece, Source } from '../../sim/hook/types.ts';
import { chamberRoom } from '../../sim/hook/stations.ts';
import type { GameState } from '../../sim/state.ts';
import { disc, ellipse, stroke, type Ctx, type Pen } from './pen.ts';
import { drawnSize } from './size.ts';

export const BRASS = '#b48d3a';
export const BRASS_LIT = '#e2c56d';
export const BRASS_DARK = '#6e5420';
export const BAKELITE = '#3a2418';

/** What a device is drawn from: its build, its core's kind (the colour), whether it is switched on, and the sources as they are (`HookState.sources`; absent, every source is drawn empty). */
export interface DeviceLook {
  build: Build;
  core: string;
  on?: boolean;
  sources?: readonly Source[];
}

/** A source as it is drawn: a vial's shape (null for a pack or the grip's cell), what it holds, how much, and what it holds full. */
export interface SourceLook {
  shape: VialShapeId | null;
  energy: EnergyId | null;
  level: number;
  holds: number;
}

/** A case cell must be drawn at least this many pixels across for its sources' levels to be drawn. */
export const LEVELS_PX = 2.5;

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
  vial: { len: 146, half: 44 },
};
/** The dish's middle, out from its wall: where a pulse leaves. */
const DISH_MIDDLE = 100;
/** The lid's port: its middle, right of the plate, and its least radius. */
const PORT = { x: 80, r: 26 };

type Pt = { x: number; y: number };

/**
 * A case's outline, from its inside's top left in the sketch's units: each loop of the edge between its cells and
 * what is not its cells, grown `grow` outward (into a hole too), corner to corner. The outside loop runs clockwise on
 * the screen and a hole's the other way, so a path of them all filled leaves the hole empty.
 */
export function caseLoops(caseId: CaseId, grow = 0): Pt[][] {
  // Every cell side facing off the case, as an edge running clockwise round its cell.
  const edges: [number, number, number, number][] = [];
  for (const [x, y] of caseCells(caseId)) {
    if (!inCase(caseId, x, y - 1)) edges.push([x, y, x + 1, y]);
    if (!inCase(caseId, x + 1, y)) edges.push([x + 1, y, x + 1, y + 1]);
    if (!inCase(caseId, x, y + 1)) edges.push([x + 1, y + 1, x, y + 1]);
    if (!inCase(caseId, x - 1, y)) edges.push([x, y + 1, x, y]);
  }
  const used = edges.map(() => false);
  const loops: Pt[][] = [];
  for (let i = 0; i < edges.length; i++) {
    if (used[i]) continue;
    // Chained end to start, then kept only where it turns.
    const chain: [number, number, number, number][] = [];
    for (let e = i; e >= 0 && !used[e]; e = edges.findIndex((f, j) => !used[j] && f[0] === edges[e]![2] && f[1] === edges[e]![3])) {
      used[e] = true;
      chain.push(edges[e]!);
    }
    const dir = (e: [number, number, number, number]) => [Math.sign(e[2] - e[0]), Math.sign(e[3] - e[1])] as const;
    const loop: Pt[] = [];
    chain.forEach((e, k) => {
      const [ax, ay] = dir(chain[(k + chain.length - 1) % chain.length]!);
      const [bx, by] = dir(e);
      if (ax === bx && ay === by) return;
      // Out from each edge is its direction turned a quarter back: (dy, −dx).
      loop.push({ x: e[0] * C + grow * (ay + by), y: e[1] * C - grow * (ax + bx) });
    });
    loops.push(loop);
  }
  return loops;
}

/** A path round loops of corners, each corner rounded to `r`. */
export function outline(c: Ctx, loops: readonly (readonly Pt[])[], r: number): void {
  c.beginPath();
  for (const loop of loops) {
    const n = loop.length;
    const a = loop[n - 1]!;
    c.moveTo((a.x + loop[0]!.x) / 2, (a.y + loop[0]!.y) / 2);
    for (let i = 0; i < n; i++) c.arcTo(loop[i]!.x, loop[i]!.y, loop[(i + 1) % n]!.x, loop[(i + 1) % n]!.y, r);
    c.closePath();
  }
}

/**
 * Where the lid's plate sits, from the inside's top left: the middle of the longest run of cells along a row, and of
 * the rows that share that run, the band nearest the case's middle (the first on a tie). A rectangle's middle.
 */
export function plateAt(caseId: CaseId): Pt {
  const { w, h } = CASES[caseId];
  const runs = Array.from({ length: h }, (_, y) => {
    let best = { x: 0, n: 0 };
    for (let x = 0; x < w; x++) {
      let n = 0;
      while (inCase(caseId, x + n, y)) n++;
      if (n > best.n) best = { x, n };
    }
    return best;
  });
  const most = Math.max(...runs.map((r) => r.n));
  let pick = { y0: 0, y1: 0, x: 0, d: Infinity };
  for (let y = 0; y < h; y++) {
    if (runs[y]!.n !== most || (y > 0 && runs[y - 1]!.n === most && runs[y - 1]!.x === runs[y]!.x)) continue;
    let y1 = y + 1;
    while (y1 < h && runs[y1]!.n === most && runs[y1]!.x === runs[y]!.x) y1++;
    const d = Math.abs((y + y1) / 2 - h / 2);
    if (d < pick.d) pick = { y0: y, y1, x: runs[y]!.x, d };
  }
  return { x: (pick.x + most / 2) * C, y: ((pick.y0 + pick.y1) / 2) * C };
}

/** The lid's rivets, from the inside's top left: along every top and bottom edge of the case, one a cell, set in from it. */
export function rivetsOf(caseId: CaseId): Pt[] {
  const out: Pt[] = [];
  for (const loop of caseLoops(caseId)) {
    loop.forEach((a, i) => {
      const b = loop[(i + 1) % loop.length]!;
      if (a.y !== b.y) return;
      const s = Math.sign(b.x - a.x);
      const n = Math.abs(b.x - a.x) / C;
      for (let k = 0; k <= n; k++) out.push({ x: a.x + s * (8 + (k * (n * C - 16)) / n), y: a.y + s * 8 });
    });
  }
  return out;
}

/** The middle of the case's lowest row's bottom wall, the case's middle at (0, 0): where a hand holds a case with no grip. */
function bottomMiddle(caseId: CaseId, W: number, H: number): Pt {
  const { h } = CASES[caseId];
  const xs = caseCells(caseId).flatMap(([x, y]) => (y === h - 1 ? [x] : []));
  return { x: ((Math.min(...xs) + Math.max(...xs) + 1) / 2) * C - W / 2, y: H / 2 + WALL };
}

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
  box: Box;
  /** The case's box and each thing screwed on's: where it is drawn, more closely than `box`. */
  parts: Box[];
}

type Box = { x0: number; y0: number; x1: number; y1: number };

function boxOf(pts: readonly Pt[]): Box {
  return { x0: Math.min(...pts.map((p) => p.x)), y0: Math.min(...pts.map((p) => p.y)), x1: Math.max(...pts.map((p) => p.x)), y1: Math.max(...pts.map((p) => p.y)) };
}

export function deviceShape(build: Build, k: number, lead: boolean): DeviceShape {
  const { W, H } = inside(build);
  const mounts = mountsOf(build.case);
  const side = lead ? leadOf(build) : 'E';
  const pts: Pt[] = [
    { x: -W / 2 - WALL, y: -H / 2 - WALL },
    { x: W / 2 + WALL, y: H / 2 + WALL },
  ];
  let hold: Pt = bottomMiddle(build.case, W, H);
  const muzzles: Pt[] = [];
  let dish: Pt | null = null;
  const things: Pt[][] = [];
  for (const f of build.fitted) {
    const m = mounts[f.mount];
    if (!m) continue;
    const at = mountAt(m, W, H);
    const r = REACH[f.thing];
    const corners = ([[-r.half, 0], [r.half, 0], [-r.half, r.len], [r.half, r.len]] as const).map(([a, d]) => off(at, m.side, a, d));
    pts.push(...corners);
    things.push(corners);
    if (f.thing === 'barrel') muzzles.push(off(at, m.side, 0, r.len));
    else if (f.thing === 'dish') dish = off(at, m.side, 0, DISH_MIDDLE);
    else if (f.thing === 'grip') hold = off(at, m.side, -14, 92);
  }
  const [vx, vy] = VEC[side];
  const t = (v: Pt): Pt => {
    const w = turn(v, side);
    return { x: w.x * k, y: w.y * k };
  };
  return {
    hold: t(hold),
    muzzles: muzzles.map(t),
    dish: dish && t(dish),
    front: t({ x: vx * (W / 2 + WALL), y: vy * (H / 2 + WALL) }),
    box: boxOf(pts.map(t)),
    parts: [pts.slice(0, 2), ...things].map((q) => boxOf(q.map(t))),
  };
}

/**
 * Hung from a peg by its case's top, turned to lead as it lies on a bench: where its case's middle is from the peg, in
 * cells. The peg is on the top wall as drawn, as near over the middle of everything drawn as that wall reaches (a
 * barrel out of one side would otherwise hang it lopsided), so what is screwed on below hangs down from it.
 */
export function hangFrom(build: Build, k: number): Pt {
  const side = leadOf(build);
  const { W, H } = inside(build);
  const corners = caseLoops(build.case, WALL)[0]!.map((q) => turn({ x: q.x - W / 2, y: q.y - H / 2 }, side));
  const top = Math.min(...corners.map((q) => q.y));
  const along = corners.filter((q) => q.y === top).map((q) => q.x);
  const { box } = deviceShape(build, 1, true);
  const x = Math.min(Math.max((box.x0 + box.x1) / 2, Math.min(...along) + WALL), Math.max(...along) - WALL);
  return { x: -x * k, y: -top * k };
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
  rrPath(c, x, y, w, h, r);
}

/** A rounded rectangle added to the path. */
function rrPath(c: Ctx, x: number, y: number, w: number, h: number, r: number): void {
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

/** How a thing is drawn: a pixel in units, fine detail, switched on; a source as it is, and whether its level shows. */
interface Detail {
  u: number;
  fine: boolean;
  on: boolean;
  look: SourceLook | null;
  levels: boolean;
}

/** What a vial holds, as it shows through the glass. */
const FILL: Readonly<Record<Exclude<EnergyId, 'galvanic'>, string>> = { pneuma: '#bfe4ff', caloric: '#d9472b', od: '#a070f0' };

/**
 * Each vial shape's glass, standing off its wall: its neck from the collar out to `neck` and its half width there
 * (the neck tells the flow), and its body, which holds the fill, from `near` out to `far`.
 */
const GLASS: Readonly<Record<VialShapeId, { nw: number; neck: number; near: number; far: number; body: (c: Ctx) => void }>> = {
  // Slender: a narrow neck and a round-ended tube.
  phial: {
    nw: 4,
    neck: -44,
    near: -42,
    far: -128,
    body: (c) => {
      c.moveTo(-12, -48);
      c.quadraticCurveTo(-12, -42, -6, -42);
      c.lineTo(6, -42);
      c.quadraticCurveTo(12, -42, 12, -48);
      c.lineTo(12, -116);
      c.arc(0, -116, 12, 0, Math.PI, true);
      c.closePath();
    },
  },
  // Plain: a neck of middling bore and a round-shouldered body.
  vial: { nw: 9, neck: -40, near: -38, far: -132, body: (c) => rrPath(c, -26, -132, 52, 94, 12) },
  // A big belly on a long narrow neck.
  bulb: {
    nw: 5,
    neck: -62,
    near: -58,
    far: -144,
    body: (c) => {
      c.moveTo(44, -100);
      c.arc(0, -100, 44, 0, Math.PI * 2);
    },
  },
  // A wide mouth opening into a round head, and a stem out from it.
  thistle: {
    nw: 20,
    neck: -28,
    near: -26,
    far: -146,
    body: (c) => {
      c.moveTo(30, -52);
      c.ellipse(0, -52, 30, 26, 0, 0, Math.PI * 2);
      rrPath(c, -9, -146, 18, 74, 9);
    },
  },
};

/** A glass vial of its shape (the collar at its wall, 0, its far end out toward −146) and what it holds: the fill from its neck out, to its level if `levels`, else whole while it holds anything. */
export function drawVial(c: Ctx, col: (hex: string) => string, lw: (n: number) => number, shape: VialShapeId, look: SourceLook | null, levels: boolean, fine: boolean): void {
  const g = GLASS[shape];
  box(c, -22, -16, 44, 16, 2, col('#8a6d2a'), col('#3c2e0e'), lw(1.5));
  box(c, -g.nw, g.neck, g.nw * 2, -14 - g.neck, Math.min(3, g.nw), fade(col('#bee1e6'), 0.5), col('#d7f5fa'), lw(1.5));
  const body = () => {
    c.beginPath();
    g.body(c);
  };
  body();
  c.fillStyle = fade(col('#dff4f7'), 0.1);
  c.fill();
  const energy = look && look.level > 0 && look.energy !== 'galvanic' ? look.energy : null;
  if (energy && look) {
    const top = levels ? g.near + ((g.far - g.near) * Math.min(look.level, look.holds)) / look.holds : g.far;
    c.save();
    body();
    c.clip();
    const fill = col(FILL[energy]);
    if (energy === 'od') {
      // A violet glow, brightest at its heart.
      const r = Math.abs(g.near - top) / 2 + 30;
      const heart = c.createRadialGradient(0, (g.near + top) / 2, 2, 0, (g.near + top) / 2, r);
      heart.addColorStop(0, fade(col('#efe2ff'), 0.95));
      heart.addColorStop(0.5, fade(fill, 0.85));
      heart.addColorStop(1, fade(fill, 0.5));
      c.fillStyle = heart;
    } else c.fillStyle = fade(fill, energy === 'pneuma' ? 0.7 : 0.92);
    c.fillRect(-50, top, 100, g.near - top + 2);
    if (levels) stroke(c, [-50, top, 50, top], fade(col(energy === 'caloric' ? '#ff9a6a' : '#ffffff'), 0.8), lw(2));
    if (fine && energy === 'pneuma') {
      // Wisps in it.
      for (let y = g.near - 12; y > top + 6; y -= 22) stroke(c, [-8, y, 0, y - 5, 8, y], 'rgba(255, 255, 255, 0.7)', lw(1.5));
    }
    c.restore();
  }
  body();
  c.strokeStyle = col('#d7f5fa');
  c.lineWidth = lw(2);
  c.stroke();
  if (fine) {
    const x = -Math.min(18, g.nw + 8);
    stroke(c, [x, g.near - 12, x, (g.near + g.far) / 2], 'rgba(255, 255, 255, 0.55)', lw(2.5));
  }
}

/** A small needle gauge, its middle at (x, y), radius `r`: the needle from the left (flat) over the top to the right (full). No figures. */
export function drawGauge(c: Ctx, col: (hex: string) => string, lw: (n: number) => number, x: number, y: number, r: number, level: number, holds: number): void {
  c.beginPath();
  c.arc(x, y, r, 0, Math.PI * 2);
  c.fillStyle = col('#efe9da');
  c.fill();
  c.strokeStyle = col('#2b2f33');
  c.lineWidth = lw(r * 0.18);
  c.stroke();
  // The flat end marked red.
  c.beginPath();
  c.arc(x, y + r * 0.25, r * 0.72, Math.PI, Math.PI * 1.22);
  c.strokeStyle = col('#b0302a');
  c.lineWidth = lw(r * 0.14);
  c.stroke();
  const a = Math.PI + (Math.PI * Math.min(level, holds)) / holds;
  stroke(c, [x, y + r * 0.25, x + Math.cos(a) * r * 0.78, y + r * 0.25 + Math.sin(a) * r * 0.78], col('#14110e'), lw(r * 0.12));
  c.beginPath();
  c.arc(x, y + r * 0.25, r * 0.14, 0, Math.PI * 2);
  c.fillStyle = col('#14110e');
  c.fill();
}

/** A thing that screws on, standing up off a top mount (the wall at 0, rising to −len), as the sketch draws it. */
function drawThing(c: Ctx, p: Pen, kind: OutsideId, d: Detail): void {
  const col = p.col;
  const lw = (n: number) => Math.max(n, d.u * 0.5);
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
      if (d.levels && d.look) drawGauge(c, col, lw, 0, -4, Math.max(15, d.u * 2), d.look.level, d.look.holds);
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
      if (d.levels && d.look) drawGauge(c, col, lw, 0, -46, Math.max(17, d.u * 2), d.look.level, d.look.holds);
      break;
    }
    case 'vial': {
      drawVial(c, col, lw, d.look?.shape ?? 'vial', d.look, d.levels, d.fine);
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
  /** Open with everything in it: a device opened again, its work under way. */
  open?: boolean;
  /** The pieces, for the open case (each placed piece drawn by its shape, in its look's colour). */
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
  const levels = cell >= LEVELS_PX;
  const built = o.built ?? 1;
  const total = build.placed.length + build.laid.length + build.fitted.length;
  const n = built >= 1 ? total : Math.floor(built * total);
  const placed = build.placed.slice(0, n);
  const laid = build.laid.slice(0, Math.max(0, n - build.placed.length));
  const fitted = build.fitted.slice(0, Math.max(0, n - build.placed.length - build.laid.length));
  const lid = built >= 1 && !o.open;
  const on = lid && !!d.on;
  const lw = (w: number) => Math.max(w, u * 0.5);
  const looks = sourcesOn(build, d.sources ?? []);
  /** The case's outline grown by `g`, its middle at (0, 0). */
  const loops = (g: number) => caseLoops(build.case, g).map((l) => l.map((q) => ({ x: q.x - W / 2, y: q.y - H / 2 })));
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
    else drawThing(c, p, f.thing, { u, fine, on, look: looks.find((x) => x.mount === f.mount) ?? null, levels });
    c.restore();
  }

  // The case, its walls following its cells.
  outline(c, loops(WALL), tiny ? 0 : 16);
  c.fillStyle = p.col('#59606a');
  c.fill();
  if (!tiny) {
    c.strokeStyle = p.col('#1f2327');
    c.lineWidth = lw(3);
    c.stroke();
  }

  if (!lid) {
    // Open: the inside, and what has been put in so far.
    c.save();
    outline(c, loops(0), 4);
    c.fillStyle = p.col('#1b201d');
    c.fill();
    if (fine) {
      c.clip();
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
    c.restore();
    for (const pl of placed) {
      const piece = o.pieces?.find((x) => x.id === pl.piece);
      if (!piece) continue;
      for (const [a, b] of turnedCells(piece.shape, pl.r, pl.flip === true)) {
        const x = -W / 2 + (pl.x + a) * C;
        const y = -H / 2 + (pl.y + b) * C;
        box(c, x + 4, y + 4, C - 8, C - 8, 9, p.col('#2b2420'), tiny ? null : p.col('#0e0c0a'), lw(2));
        disc(c, x + C / 2, y + C / 2, 18, p.col(lookColour(piece.kind)));
      }
    }
    for (const l of laid) {
      const x = -W / 2 + (l.x + 0.5) * C;
      const y = -H / 2 + (l.y + 0.5) * C;
      const copper = CONDUIT[l.conduit].copper;
      const pipe = p.col(copper ? '#c8743f' : '#c9a24a');
      conduitChannels(l.conduit, l.r, l.flip === true).forEach((ch, i) => {
        if (copper && i > 0) {
          // The second line bridges the first: a dark gap either side of it.
          channelPath(c, x, y, ch);
          c.strokeStyle = p.col('#1b201d');
          c.lineWidth = Math.max(21, u * 1.6);
          c.stroke();
        }
        channelPath(c, x, y, ch);
        c.strokeStyle = pipe;
        c.lineWidth = Math.max(13, u);
        c.lineCap = 'round';
        c.stroke();
      });
    }
  } else if (!tiny) {
    // The lid, riveted on, and its brass plate on the case's widest run.
    outline(c, loops(4), 8);
    c.fillStyle = p.col('#6b727c');
    c.fill();
    c.strokeStyle = p.col('#1f2327');
    c.lineWidth = lw(2);
    c.stroke();
    if (fine) for (const r of rivetsOf(build.case)) disc(c, r.x - W / 2, r.y - H / 2, 3.5, p.col('#2b3036'));
  }

  // The port in the lid in its brass bezel, its glass the core's colour; switched on, lit white at its heart in a
  // warm glow (the sketch's struck lamp), whatever the core's colour.
  if (lid) {
    const at = plateAt(build.case);
    c.translate(at.x - W / 2, at.y - H / 2);
    if (!tiny) {
      box(c, -110, -26, 148, 52, 3, p.col('#c9a24a'), p.col('#4d3a10'), lw(1.5));
      if (fine) for (const y of [-6, 8]) stroke(c, [-92, y, 20, y], p.col('#4d3a10'), 4);
    }
    const r = Math.max(PORT.r, u * 1.5);
    if (on) glow(c, PORT.x, 0, Math.max(r * 3.5, u * 5));
    disc(c, PORT.x, 0, r + Math.max(6, u * 0.6), p.col('#c9a24a'));
    disc(c, PORT.x, 0, r, p.col(coreColour(d.core)));
    if (on) disc(c, PORT.x, 0, r * 0.5, '#fffdf0');
    else if (fine) disc(c, PORT.x - r * 0.35, -r * 0.35, r * 0.3, 'rgba(255, 255, 255, 0.6)');
  }
  c.restore();
}

/**
 * One line of a length of conduit as a path round its cell's middle (x, y): two openings across from each other a
 * straight run, two beside each other an elbow round their shared corner, more an arm from the middle to each.
 */
export function channelPath(c: Ctx, x: number, y: number, sides: readonly Side[]): void {
  const h = C / 2;
  const end = (s: Side): Pt => ({ x: x + VEC[s][0] * h, y: y + VEC[s][1] * h });
  c.beginPath();
  if (sides.length === 2) {
    const [a, b] = [end(sides[0]!), end(sides[1]!)];
    c.moveTo(a.x, a.y);
    // Across, straight; beside, a quarter circle round their shared corner (its tangents meet at the middle).
    if (a.x === b.x || a.y === b.y) c.lineTo(b.x, b.y);
    else c.arcTo(x, y, b.x, b.y, h);
    return;
  }
  for (const s of sides) {
    c.moveTo(x, y);
    c.lineTo(end(s).x, end(s).y);
  }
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
