// The map (SPEC 4.2, 5.1): the sector (systems, the lanes and their days, whose space is whose) and a
// system (its star, bodies, ports, and the beacons where its lanes leave). Drawn from the sector as it
// stands, so the generation screen can draw a history being made. A chart on worn paper-green glass.
// Every owner's colour comes with its name in the key, and every port's approach has its own mark.

import { FLEET } from '../content/fleet.ts';
import { say } from '../content/text/text.ts';
import type { HullMark } from '../sim/fleet.ts';
import type { Route } from '../sim/course.ts';
import { zoneOf } from '../sim/sector/geography.ts';
import type { Approach, Sector } from '../sim/sector/types.ts';
import { drawRocks, drawSkyChart, drawStar, drawZone, starSize } from './sky.ts';
import { drawWorld, ringed, worldRadius } from './worlds.ts';

type Ctx = CanvasRenderingContext2D;

const GLASS = '#0b1410';
const GRID = 'rgba(120, 190, 140, 0.08)';
const LANE = 'rgba(160, 210, 170, 0.55)';
const LANE_DIM = 'rgba(160, 210, 170, 0.12)';
const TEXT = '#c9e2c4';
const TEXT_DIM = 'rgba(201, 226, 196, 0.55)';
const FREE = '#b8b2a0';
const HOVER = 'rgba(255, 240, 200, 0.9)';
const HERE = '#f0a43a';
/** Water the bands have been working (SPEC 6.9.7): dried-blood red, heavier where masters won't go. */
const RAIDED = 'rgba(232, 58, 48, 0.95)';
/** Robberies of late that make masters shun a stretch (content/fleet.ts RAIDS.shunAt, passed in by the panel). */
export interface RaidMarks {
  counts: Record<string, number>;
  shunAt: number;
  /** Systems under blockade (SPEC 6.9.8): ringed in chalk white. */
  blockaded: readonly number[];
  /** Systems with a rush on (SPEC 6.9.9): a gold spark over them. */
  rush: readonly number[];
}
const RUSH_GOLD = '#f2c94c';
const BLOCKADE = 'rgba(240, 236, 220, 0.9)';
/** The laid-in course (SPEC 10.1): a pencil line in chinagraph amber. */
const COURSE = 'rgba(244, 196, 96, 0.95)';
const SLOW = 'rgba(170, 132, 84, 0.85)';

/** The course to draw: the route, and how far along it she is (0 in port, done over need under way). */
export interface Charted {
  route: Route;
  along: number;
}

/** A pencilled course line through points, dashed. */
function pencil(ctx: Ctx, pts: (readonly [number, number])[]): void {
  if (pts.length < 2) return;
  ctx.save();
  ctx.strokeStyle = COURSE;
  ctx.lineWidth = 3;
  ctx.setLineDash([9, 6]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0]![0], pts[0]![1]);
  for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
  ctx.stroke();
  ctx.restore();
}

/** Over the course: the end ringed (wider round a system), and her mark at a fraction along it (null: in port). */
function courseMarks(ctx: Ctx, pts: (readonly [number, number])[], along: number | null, ring: number): void {
  if (!pts.length) return;
  ctx.save();
  ctx.strokeStyle = COURSE;
  ctx.lineWidth = 2.5;
  ctx.setLineDash([6, 4]);
  const [ex, ey] = pts[pts.length - 1]!;
  ctx.beginPath();
  ctx.arc(ex, ey, ring, 0, Math.PI * 2);
  ctx.stroke();
  ctx.setLineDash([]);
  if (along !== null) {
    const lengths = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i]![0], p[1] - pts[i]![1]));
    const total = lengths.reduce((a, b) => a + b, 0);
    let x = pts[0]![0];
    let y = pts[0]![1];
    let a = -Math.PI / 2;
    if (total > 0) {
      let left = Math.max(0, Math.min(1, along)) * total;
      let k = 0;
      while (k < lengths.length - 1 && left > lengths[k]!) left -= lengths[k++]!;
      const [ax, ay] = pts[k]!;
      const [bx, by] = pts[k + 1]!;
      const f = lengths[k]! > 0 ? left / lengths[k]! : 0;
      x = ax + (bx - ax) * f;
      y = ay + (by - ay) * f;
      a = Math.atan2(by - ay, bx - ax);
    } else {
      // A trip inside one system: her mark rides the ring.
      x += Math.cos(-Math.PI / 2 + along * Math.PI * 2) * ring;
      y += Math.sin(-Math.PI / 2 + along * Math.PI * 2) * ring;
      a = along * Math.PI * 2;
    }
    ctx.translate(x, y);
    ctx.rotate(a);
    ctx.fillStyle = HERE;
    ctx.strokeStyle = '#1a1208';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-6, -6);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-6, 6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();
}

/** A polity's colour: picked by ID from a fixed set, so it doesn't change between frames or runs. */
export const POLITY_COLOURS = ['#d9734a', '#5aa6d6', '#d6c25a', '#9a7ad6', '#5ad69a', '#d65a8f', '#8fd65a', '#d6a35a', '#5ad6d0', '#c0c0c0'];
export function polityColour(id: number): string {
  return id < 0 ? FREE : POLITY_COLOURS[id % POLITY_COLOURS.length]!;
}

/**
 * How the chart is looked at (SPEC 18.3; the user, 2026-12-05): zoomed `k` times about the middle of the sheet,
 * then slid `x`, `y` pixels. The whole chart is `WHOLE`.
 */
export interface ChartView {
  k: number;
  x: number;
  y: number;
}
export const WHOLE: ChartView = { k: 1, x: 0, y: 0 };

/** What the chart shows (SPEC 18.3): each can be left off to see the rest. */
export const CHART_LAYERS = ['holders', 'names', 'days', 'hulls', 'trouble', 'sky', 'ways', 'course'] as const;
export type ChartLayer = (typeof CHART_LAYERS)[number];
export type ChartShow = Record<ChartLayer, boolean>;
export const SHOW_ALL: ChartShow = { holders: true, names: true, days: true, hulls: true, trouble: true, sky: true, ways: true, course: true };

export interface SectorFrame {
  /** Map units (0-1000 by 0-700) to pixels. */
  scale: number;
  ox: number;
  oy: number;
  /** The scale marks and letters are sized by: it grows with the zoom, but slower, so a closer look has room in it. */
  size: number;
}

export function sectorFrame(w: number, h: number, v: ChartView = WHOLE): SectorFrame {
  const base = Math.min(w / 1000, h / 700);
  const scale = base * v.k;
  return { scale, ox: w / 2 + ((w - 1000 * base) / 2 - w / 2) * v.k + v.x, oy: h / 2 + ((h - 700 * base) / 2 - h / 2) * v.k + v.y, size: base * Math.sqrt(v.k) };
}

/** The charted lane under a point, or -1: the nearest within a few pixels, away from its ends (those are the systems'). */
export function laneAt(s: Sector, f: SectorFrame, px: number, py: number): number {
  let best = -1;
  let bestD = 7 * 7;
  for (const l of s.lanes) {
    if (l.charted < 0) continue;
    const a = s.systems[l.a]!;
    const b = s.systems[l.b]!;
    const ax = f.ox + a.x * f.scale;
    const ay = f.oy + a.y * f.scale;
    const dx = f.ox + b.x * f.scale - ax;
    const dy = f.oy + b.y * f.scale - ay;
    const len = dx * dx + dy * dy;
    if (len <= 0) continue;
    const u = ((px - ax) * dx + (py - ay) * dy) / len;
    if (u < 0.12 || u > 0.88) continue;
    const ex = ax + dx * u - px;
    const ey = ay + dy * u - py;
    if (ex * ex + ey * ey < bestD) {
      best = l.id;
      bestD = ex * ex + ey * ey;
    }
  }
  return best;
}

/** The named region of the sky under a point (SPEC 5.10.4), or -1: only what has been charted has a name to ask after. The smallest, where they lie over one another. */
export function regionAt(s: Sector, f: SectorFrame, px: number, py: number): number {
  const x = (px - f.ox) / f.scale;
  const y = (py - f.oy) / f.scale;
  let best = -1;
  let bestSize = Infinity;
  for (const g of s.sky?.regions ?? []) {
    if (g.charted < 0) continue;
    for (const o of g.blobs) {
      const dx = (x - o.x) / Math.max(1, o.rx);
      const dy = (y - o.y) / Math.max(1, o.ry);
      if (dx * dx + dy * dy > 0.7) continue;
      if (o.rx * o.ry < bestSize) {
        best = g.id;
        bestSize = o.rx * o.ry;
      }
    }
  }
  return best;
}

/** The system under a point, or -1. Only charted systems can be found. */
export function systemAt(s: Sector, f: SectorFrame, px: number, py: number): number {
  let best = -1;
  let bestD = 26 * 26;
  for (const y of s.systems) {
    if (y.charted < 0) continue;
    const dx = f.ox + y.x * f.scale - px;
    const dy = f.oy + y.y * f.scale - py;
    if (dx * dx + dy * dy < bestD) {
      best = y.id;
      bestD = dx * dx + dy * dy;
    }
  }
  return best;
}

/** Who holds most of a system's living places, or -1 if nobody does. */
export function systemOwner(s: Sector, system: number): number {
  const count: number[] = [];
  let free = 0;
  for (const p of s.places) {
    if (p.system !== system || p.abandoned >= 0) continue;
    if (p.owner < 0) free++;
    else count[p.owner] = (count[p.owner] ?? 0) + 1;
  }
  let best = -1;
  let n = free;
  count.forEach((c, id) => {
    if (c !== undefined && c > n) {
      best = id;
      n = c;
    }
  });
  return best;
}

function glass(ctx: Ctx, w: number, h: number): void {
  ctx.fillStyle = GLASS;
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = GRID;
  ctx.lineWidth = 1;
  for (let x = 0; x < w; x += 40) {
    ctx.beginPath();
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, h);
    ctx.stroke();
  }
  for (let y = 0; y < h; y += 40) {
    ctx.beginPath();
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(w, y + 0.5);
    ctx.stroke();
  }
}

/** A hull's mark on a chart: where, which way she heads, and who. */
export interface HullPoint {
  mark: HullMark;
  x: number;
  y: number;
  dx: number;
  dy: number;
}

const HULL_SIZE = { whippet: 3.6, dray: 4.6, bullock: 6, sumpter: 5.4, hackney: 4.6, tun: 5.6, mule: 3.8 } as const;
const HULL_INK = '#f0e2c0';

/** A small dart heading the way she goes: filled with cargo aboard, hollow in ballast; ringed when the pointer is on her. */
function hullDart(ctx: Ctx, p: HullPoint, hover: boolean): void {
  const r = HULL_SIZE[p.mark.cls];
  const len = Math.hypot(p.dx, p.dy) || 1;
  const ux = p.dx / len;
  const uy = p.dy / len;
  ctx.beginPath();
  ctx.moveTo(p.x + ux * r * 1.5, p.y + uy * r * 1.5);
  ctx.lineTo(p.x - ux * r - uy * r * 0.8, p.y - uy * r + ux * r * 0.8);
  ctx.lineTo(p.x - ux * r * 0.4, p.y - uy * r * 0.4);
  ctx.lineTo(p.x - ux * r + uy * r * 0.8, p.y - uy * r - ux * r * 0.8);
  ctx.closePath();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = HULL_INK;
  ctx.fillStyle = p.mark.tons > 0 ? HULL_INK : 'rgba(20, 24, 22, 0.85)';
  ctx.globalAlpha = hover ? 1 : 0.82;
  ctx.fill();
  ctx.stroke();
  ctx.globalAlpha = 1;
  if (!hover) return;
  ctx.strokeStyle = HOVER;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(p.x, p.y, r * 2 + 3, 0, Math.PI * 2);
  ctx.stroke();
}

/** Where the hulls on the lanes are drawn on the sector chart (SPEC 6.9.5): along their lane, keeping to the right of it. */
/** A way station's mark (SPEC 10.10): a small brass lamp on the lane. The chart and its key draw it. */
export function wayMark(ctx: Ctx, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.moveTo(x, y - r);
  ctx.lineTo(x + r, y);
  ctx.lineTo(x, y + r);
  ctx.lineTo(x - r, y);
  ctx.closePath();
  ctx.fillStyle = '#e0a84a';
  ctx.fill();
  ctx.strokeStyle = 'rgba(20, 14, 8, 0.9)';
  ctx.lineWidth = 1;
  ctx.stroke();
}

export function sectorHulls(s: Sector, f: SectorFrame, marks: readonly HullMark[]): HullPoint[] {
  const out: HullPoint[] = [];
  for (const mark of marks) {
    const w = mark.where;
    if (w.lane < 0 || s.lanes[w.lane]!.charted < 0) continue;
    const a = s.systems[w.a]!;
    const b = s.systems[w.b]!;
    const ax = f.ox + a.x * f.scale;
    const ay = f.oy + a.y * f.scale;
    const dx = f.ox + b.x * f.scale - ax;
    const dy = f.oy + b.y * f.scale - ay;
    const len = Math.hypot(dx, dy) || 1;
    // Clear of the systems' rings at each end.
    const t = 0.1 + (w.along / 1000) * 0.8;
    out.push({ mark, x: ax + dx * t - (dy / len) * 6, y: ay + dy * t + (dx / len) * 6, dx, dy });
  }
  return out;
}

/** Where the hulls crossing a system are drawn on its chart: between the ports and beacons they run between. */
export function systemHulls(s: Sector, system: number, f: SystemFrame, marks: readonly HullMark[]): HullPoint[] {
  const ports = portPositions(s, system, f);
  const point = (p: { place: number; lane: number }) => {
    if (p.place >= 0) {
      const q = ports.find((x) => x.place === p.place);
      return q ? ([q.x - 12, q.y + 10] as const) : null;
    }
    const b = s.systems[system]!.beacons.find((x) => x.lane === p.lane);
    return b ? ([f.cx + b.x * f.scale, f.cy + b.y * f.scale] as const) : null;
  };
  const out: HullPoint[] = [];
  for (const mark of marks) {
    const w = mark.where;
    if (w.lane >= 0 || w.a !== system) continue;
    const a = point(w.from);
    const b = point(w.to);
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    out.push({ mark, x: a[0] + (dx * w.along) / 1000 - (dy / len) * 5, y: a[1] + (dy * w.along) / 1000 + (dx / len) * 5, dx, dy });
  }
  return out;
}

/** The hull under a point on a chart, or null. */
export function hullAt(points: readonly HullPoint[], px: number, py: number): HullPoint | null {
  let best: HullPoint | null = null;
  let bestD = 10 * 10;
  for (const p of points) {
    const d = (p.x - px) * (p.x - px) + (p.y - py) * (p.y - py);
    if (d < bestD) {
      best = p;
      bestD = d;
    }
  }
  return best;
}

export function drawSector(ctx: Ctx, s: Sector, w: number, h: number, o: { hover?: number; here?: number; showUncharted?: boolean; course?: Charted | null; hulls?: readonly HullMark[]; hoverHull?: number; raids?: RaidMarks; view?: ChartView; show?: ChartShow; lane?: number } = {}): SectorFrame {
  const f = sectorFrame(w, h, o.view);
  const show = o.show ?? SHOW_ALL;
  glass(ctx, w, h);
  const at = (x: number, y: number) => [f.ox + x * f.scale, f.oy + y * f.scale] as const;
  // The sky behind everything (SPEC 5.10.6).
  if (show.sky) drawSkyChart(ctx, s, at, f.scale);
  // Lanes, with their days at the middle.
  ctx.font = `${Math.max(10, Math.round(11 * f.size * 1.4))}px ui-monospace, monospace`;
  for (const l of s.lanes) {
    const a = s.systems[l.a]!;
    const b = s.systems[l.b]!;
    if (l.charted < 0 && !o.showUncharted) continue;
    const [ax, ay] = at(a.x, a.y);
    const [bx, by] = at(b.x, b.y);
    ctx.strokeStyle = o.lane === l.id ? HOVER : l.charted >= 0 ? LANE : LANE_DIM;
    ctx.setLineDash(l.charted >= 0 ? [] : [4, 6]);
    ctx.lineWidth = o.lane === l.id ? 3.5 : 2;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(bx, by);
    ctx.stroke();
    ctx.setLineDash([]);
    const raids = l.charted >= 0 && show.trouble ? (o.raids?.counts[`l${l.id}`] ?? 0) : 0;
    if (raids > 0) {
      // Raided of late (SPEC 6.9.7): dashes of red along it, heavy where masters won't go.
      ctx.strokeStyle = RAIDED;
      ctx.lineWidth = raids >= o.raids!.shunAt ? 5 : 2.5;
      ctx.setLineDash(raids >= o.raids!.shunAt ? [7, 7] : [2, 9]);
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (l.charted >= 0) {
      // Its slow going (SPEC 5.10.5): the stretches through dark and dust, hatched brown.
      ctx.strokeStyle = SLOW;
      ctx.lineWidth = 4;
      ctx.setLineDash([2, 3]);
      for (const st of show.sky ? (l.stretches ?? []) : []) {
        const kind = s.sky?.regions[st.region]?.kind;
        if (kind !== 'dark' && kind !== 'dust') continue;
        ctx.beginPath();
        ctx.moveTo(ax + ((bx - ax) * st.from) / 100, ay + ((by - ay) * st.from) / 100);
        ctx.lineTo(ax + ((bx - ax) * Math.max(st.to, st.from + 2)) / 100, ay + ((by - ay) * Math.max(st.to, st.from + 2)) / 100);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = TEXT_DIM;
      ctx.textAlign = 'center';
      const more = (l.slow ?? 0) + (l.bend ?? 0);
      if (show.days) ctx.fillText(more > 0 ? say('map.daysSlow', { n: l.days, more }) : say('map.days', { n: l.days }), (ax + bx) / 2, (ay + by) / 2 - 4);
      // Its way station (SPEC 10.10): a lamp half way over.
      if (FLEET.wayStations && show.ways) wayMark(ctx, (ax + bx) / 2, (ay + by) / 2, 4);
    }
  }
  // The laid-in course, system to system, under the systems; its marks go over them.
  const coursePts = o.course ? o.course.route.systems.map((id) => at(s.systems[id]!.x, s.systems[id]!.y)) : [];
  if (show.course) pencil(ctx, coursePts);
  // Systems: a ring in the holder's colour, a dot per living port, the name.
  const r = Math.max(9, 14 * f.size * 1.3);
  const NOBODY = 'rgba(214, 208, 190, 0.8)';
  for (const y of s.systems) {
    if (y.charted < 0) continue;
    const [x, yy] = at(y.x, y.y);
    const owner = systemOwner(s, y.id);
    const settled = s.places.some((p) => p.system === y.id && p.abandoned < 0);
    ctx.fillStyle = settled && show.holders ? polityColour(owner) : 'rgba(200,200,190,0.25)';
    ctx.globalAlpha = show.holders ? 0.22 : 0.08;
    ctx.beginPath();
    ctx.arc(x, yy, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
    ctx.strokeStyle = settled ? (show.holders ? polityColour(owner) : NOBODY) : TEXT_DIM;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, yy, r, 0, Math.PI * 2);
    ctx.stroke();
    const raids = show.trouble ? (o.raids?.counts[`y${y.id}`] ?? 0) : 0;
    if (raids > 0) {
      ctx.strokeStyle = RAIDED;
      ctx.lineWidth = raids >= o.raids!.shunAt ? 4 : 2;
      ctx.setLineDash(raids >= o.raids!.shunAt ? [7, 7] : [2, 9]);
      ctx.beginPath();
      ctx.arc(x, yy, r + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (show.trouble && o.raids?.rush.includes(y.id)) {
      // A rush: a four-pointed spark, up and to the right of the system.
      const sx = x + r + 6;
      const sy = yy - r - 6;
      ctx.fillStyle = RUSH_GOLD;
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const rad = k % 2 === 0 ? 7 : 2.2;
        const a = (k * Math.PI) / 4 - Math.PI / 2;
        ctx.lineTo(sx + Math.cos(a) * rad, sy + Math.sin(a) * rad);
      }
      ctx.closePath();
      ctx.fill();
    }
    if (show.trouble && o.raids?.blockaded.includes(y.id)) {
      ctx.strokeStyle = BLOCKADE;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.arc(x, yy, r + 10, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (y.star) drawStar(ctx, y.star, x, yy, Math.max(2, starSize(y.star) * 1.6));
    else {
      ctx.fillStyle = '#f3e7b8';
      ctx.beginPath();
      ctx.arc(x, yy, 3, 0, Math.PI * 2);
      ctx.fill();
    }
    const ports = s.places.filter((p) => p.system === y.id && p.abandoned < 0);
    ports.forEach((p, i) => {
      const a = (i / Math.max(1, ports.length)) * Math.PI * 2;
      ctx.fillStyle = show.holders ? polityColour(p.owner) : NOBODY;
      ctx.beginPath();
      ctx.arc(x + Math.cos(a) * r * 1.45, yy + Math.sin(a) * r * 1.45, 2.6, 0, Math.PI * 2);
      ctx.fill();
    });
    if (o.here !== undefined && s.places[o.here]?.system === y.id) {
      ctx.strokeStyle = HERE;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, yy, r + 6, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (o.hover === y.id) {
      ctx.strokeStyle = HOVER;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, yy, r + 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    if (!show.names && o.hover !== y.id) continue;
    ctx.fillStyle = TEXT;
    ctx.textAlign = 'center';
    ctx.font = `bold ${Math.max(11, Math.round(13 * f.size * 1.3))}px ui-sans-serif, sans-serif`;
    ctx.fillText(y.name, x, yy + r * 2.2 + 10);
  }
  // The sector's shipping, where it is today (SPEC 6.9.5).
  if (show.hulls) for (const p of sectorHulls(s, f, o.hulls ?? [])) hullDart(ctx, p, p.mark.hull === o.hoverHull);
  if (o.course && show.course) courseMarks(ctx, coursePts, o.course.along > 0 ? o.course.along : null, r * 1.9 + 4);
  return f;
}

/** A port's approach as a mark: a down-pointing triangle for entry, a square for a powered landing, a ring for a dock. */
export function approachMark(ctx: Ctx, a: Approach, x: number, y: number, size: number, colour: string): void {
  ctx.strokeStyle = colour;
  ctx.fillStyle = colour;
  ctx.lineWidth = 2;
  ctx.beginPath();
  if (a === 'entry') {
    ctx.moveTo(x - size, y - size * 0.7);
    ctx.lineTo(x + size, y - size * 0.7);
    ctx.lineTo(x, y + size);
    ctx.closePath();
    ctx.fill();
  } else if (a === 'powered') {
    ctx.rect(x - size * 0.8, y - size * 0.8, size * 1.6, size * 1.6);
    ctx.fill();
  } else {
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export interface SystemFrame {
  scale: number;
  cx: number;
  cy: number;
}

export function systemFrame(w: number, h: number, v: ChartView = WHOLE): SystemFrame {
  return { scale: (Math.min(w, h) / 2600) * v.k, cx: w / 2 + v.x, cy: h / 2 + v.y };
}

/** Where each port of a system is drawn: its mark's centre. Ports close together are stacked so none hides another. */
export function portPositions(s: Sector, system: number, f: SystemFrame): { place: number; approach: Approach; x: number; y: number }[] {
  const out: { place: number; approach: Approach; x: number; y: number }[] = [];
  for (const port of s.ports) {
    const p = s.places[port.place]!;
    if (p.system !== system) continue;
    const x = f.cx + p.x * f.scale + 12;
    let y = f.cy + p.y * f.scale - 10;
    while (out.some((q) => Math.abs(q.x - x) < 90 && Math.abs(q.y - y) < 15)) y += 15;
    out.push({ place: p.id, approach: port.approach, x, y });
  }
  return out;
}

/** A disc in the system view that a name mustn't be written across: a star and the bright of its glow. */
export interface Glare {
  x: number;
  y: number;
  r: number;
}

/** The system's stars as they are drawn in the view (`drawSystem`), each with the bright of its glow. */
export function starGlare(s: Sector, system: number, f: SystemFrame): Glare[] {
  const star = s.systems[system]!.star;
  if (!star) return [{ x: f.cx, y: f.cy, r: 10 }];
  const out = [{ x: f.cx, y: f.cy, r: (3 + starSize(star) * 2.2) * 1.5 + 2 }];
  if (star.second) out.push({ x: f.cx + 26, y: f.cy - 16, r: (2 + starSize(star.second) * 1.6) * 1.5 + 2 });
  return out;
}

/**
 * Where a port's name goes beside its mark at (x, y): to the right of it, unless a star would lie under the
 * letters; then to the left, and if a star is there too, below the mark. `width` is the name's, as measured.
 */
export function portLabel(x: number, y: number, width: number, glare: readonly Glare[]): { x: number; y: number; align: 'left' | 'right' | 'center' } {
  // A line of 12 px type on the baseline y: from 9 above it to 3 below.
  const clear = (x0: number, base: number) => glare.every((g) => {
    const dx = g.x - Math.max(x0, Math.min(g.x, x0 + width));
    const dy = g.y - Math.max(base - 9, Math.min(g.y, base + 3));
    return dx * dx + dy * dy > g.r * g.r;
  });
  if (clear(x + 10, y + 4)) return { x: x + 10, y: y + 4, align: 'left' };
  if (clear(x - 10 - width, y + 4)) return { x: x - 10, y: y + 4, align: 'right' };
  const below = glare.reduce((n, g) => Math.max(n, g.y + g.r + 12), y + 20);
  return { x, y: below, align: 'center' };
}

/** The body under a point in the system view (a world, a moon, a belt's marker), or -1. */
export function bodyAt(s: Sector, system: number, f: SystemFrame, px: number, py: number): number {
  let best = -1;
  let bestD = 12 * 12;
  for (const id of s.systems[system]!.bodies) {
    const b = s.bodies[id]!;
    const dx = f.cx + b.x * f.scale - px;
    const dy = f.cy + b.y * f.scale - py;
    if (dx * dx + dy * dy < bestD) {
      best = id;
      bestD = dx * dx + dy * dy;
    }
  }
  return best;
}

/** The port under a point in the system view, or -1. */
export function portAt(s: Sector, system: number, f: SystemFrame, px: number, py: number): number {
  let best = -1;
  let bestD = 14 * 14;
  for (const q of portPositions(s, system, f)) {
    const dx = q.x - px;
    const dy = q.y - py;
    if (dx * dx + dy * dy < bestD) {
      best = q.place;
      bestD = dx * dx + dy * dy;
    }
  }
  return best;
}

export function drawSystem(ctx: Ctx, s: Sector, system: number, w: number, h: number, o: { hover?: number; here?: number; course?: Charted | null; hulls?: readonly HullMark[]; hoverHull?: number; view?: ChartView; show?: ChartShow } = {}): SystemFrame {
  const f = systemFrame(w, h, o.view);
  const show = o.show ?? SHOW_ALL;
  glass(ctx, w, h);
  const sys = s.systems[system]!;
  const at = (x: number, y: number) => [f.cx + x * f.scale, f.cy + y * f.scale] as const;
  // The star at the middle in its colour, its second beside it, and its habitable zone faintly (SPEC 5.10.6).
  if (sys.star) {
    drawZone(ctx, f.cx, f.cy, zoneOf(sys.star) * f.scale, Math.max(6, zoneOf(sys.star) * f.scale * 0.5));
    drawStar(ctx, sys.star, f.cx, f.cy, 3 + starSize(sys.star) * 2.2);
    if (sys.star.second) drawStar(ctx, sys.star.second, f.cx + 26, f.cy - 16, 2 + starSize(sys.star.second) * 1.6);
  } else {
    ctx.fillStyle = '#f3e7b8';
    ctx.beginPath();
    ctx.arc(f.cx, f.cy, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.font = '11px ui-sans-serif, sans-serif';
  const zoom = Math.min(3, Math.max(1, Math.sqrt(o.view?.k ?? 1)));
  for (const id of sys.bodies) {
    const b = s.bodies[id]!;
    const [x, y] = at(b.x, b.y);
    if (b.kind !== 'moon') {
      ctx.strokeStyle = 'rgba(160, 210, 170, 0.12)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(f.cx, f.cy, Math.hypot(x - f.cx, y - f.cy), 0, Math.PI * 2);
      ctx.stroke();
    }
    // Each world as what it is (SPEC 18.3): seas and land, dunes, craters, ice, embers, a giant's bands. Larger looked at closer.
    const rocks = b.kind !== 'world' && b.kind !== 'moon';
    const size = worldRadius(b) * zoom;
    ctx.fillStyle = '#8a8476';
    if (rocks) drawRocks(ctx, b.kind, b.id, f.cx, f.cy, x, y, sys.star?.stage === 'protostar');
    else drawWorld(ctx, b, x, y, size, f.cx, f.cy);
    if (b.atmosphere) {
      ctx.strokeStyle = 'rgba(150, 200, 255, 0.45)';
      ctx.lineWidth = Math.max(1.5, size * 0.22);
      ctx.beginPath();
      ctx.arc(x, y, size + 1 + ctx.lineWidth / 2, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = TEXT_DIM;
    ctx.textAlign = 'center';
    ctx.fillText(b.name, x, y + size * (ringed(b) ? 1.2 : 1) + 14);
  }
  // Beacons: where the lanes leave, named for where they go.
  for (const bc of sys.beacons) {
    const l = s.lanes[bc.lane]!;
    if (l.charted < 0) continue;
    const other = s.systems[l.a === system ? l.b : l.a]!;
    const [x, y] = at(bc.x, bc.y);
    ctx.strokeStyle = LANE;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x - 6, y);
    ctx.lineTo(x, y - 6);
    ctx.lineTo(x + 6, y);
    ctx.lineTo(x, y + 6);
    ctx.closePath();
    ctx.stroke();
    ctx.fillStyle = TEXT;
    ctx.textAlign = x < f.cx ? 'left' : 'right';
    ctx.fillText(`${other.name}, ${say('map.days', { n: l.days })}`, x + (x < f.cx ? 10 : -10), y + 4);
  }
  // The laid-in course across this system: from the port or the beacon she comes in by, to the beacon she leaves by
  // or the port she is bound for.
  if (o.course && show.course) {
    const pts = courseInSystem(s, system, f, o.course.route);
    if (pts) {
      pencil(ctx, pts);
      courseMarks(ctx, pts, null, 9);
    }
  }
  // Ports, with their approach marks and names (a name never written across a star).
  const glare = starGlare(s, system, f);
  for (const q of portPositions(s, system, f)) {
    const p = s.places[q.place]!;
    approachMark(ctx, q.approach, q.x, q.y, 5, polityColour(p.owner));
    if (o.here === p.id || o.hover === p.id) {
      ctx.strokeStyle = o.here === p.id ? HERE : HOVER;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(q.x, q.y, 10, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = TEXT;
    ctx.font = 'bold 12px ui-sans-serif, sans-serif';
    const name = p.names[p.names.length - 1]!.name;
    const at = portLabel(q.x, q.y, ctx.measureText(name).width, glare);
    ctx.textAlign = at.align;
    ctx.fillText(name, at.x, at.y);
    ctx.font = '11px ui-sans-serif, sans-serif';
  }
  // The hulls crossing the system today (SPEC 6.9.5).
  if (show.hulls) for (const p of systemHulls(s, system, f, o.hulls ?? [])) hullDart(ctx, p, p.mark.hull === o.hoverHull);
  return f;
}

/** The course's points across one system in the system view, or null if it doesn't pass through. */
function courseInSystem(s: Sector, system: number, f: SystemFrame, route: Route): (readonly [number, number])[] | null {
  const port = (place: number) => {
    const q = portPositions(s, system, f).find((x) => x.place === place);
    return q ? ([q.x - 12, q.y + 10] as const) : null;
  };
  const beacon = (lane: number) => {
    const b = s.systems[system]!.beacons.find((x) => x.lane === lane);
    return b ? ([f.cx + b.x * f.scale, f.cy + b.y * f.scale] as const) : null;
  };
  const lanes = route.legs.filter((l) => l.kind === 'lane').map((l) => l.lane);
  const touches = (lane: number) => {
    const l = s.lanes[lane]!;
    return l.a === system || l.b === system;
  };
  const pts: (readonly [number, number])[] = [];
  if (s.places[route.from]?.system === system) pts.push(port(route.from)!);
  for (const lane of lanes) if (touches(lane)) pts.push(beacon(lane)!);
  if (s.places[route.to]?.system === system) pts.push(port(route.to)!);
  const out = pts.filter((p) => p !== null);
  return out.length >= 2 ? out : null;
}
