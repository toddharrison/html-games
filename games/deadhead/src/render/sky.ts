// The sky drawn (SPEC 5.10.6): regions on the chart as glows, darks, filaments, and rings; stars by class and
// stage; remnants by their own marks; a system's star, its second, its zone, and its belts, discs, trojans, and
// comets on the system map. Tints on the chart's green glass: it is a navigator's chart, not a photograph.

import { whereNow } from '../sim/contacts.ts';
import type { Oval, Region, Sector, Star } from '../sim/sector/types.ts';
import type { GameState } from '../sim/state.ts';

type Ctx = CanvasRenderingContext2D;
type At = (x: number, y: number) => readonly [number, number];

/** A small whole-number hash, for scattering a region's points the same way every frame. */
function hash(n: number): number {
  let x = (n ^ 0x9e3779b9) >>> 0;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35) >>> 0;
  return (x ^ (x >>> 16)) >>> 0;
}
const unit = (n: number) => hash(n) / 0x100000000;

/** A star's colour by its class, or its stage once it has left the main sequence. */
export function starColour(x: Star): string {
  switch (x.stage) {
    case 'protostar': return '#ff8a5c';
    case 'giant': return x.cls === 'O' || x.cls === 'B' ? '#ffd9a0' : '#ff9a5a';
    case 'supergiant': return x.cls === 'O' || x.cls === 'B' ? '#bcd0ff' : '#ff7a4a';
    case 'subgiant': return '#ffe0a0';
    case 'whiteDwarf': return '#eef4ff';
    case 'neutron': return '#d4c8ff';
    case 'blackHole': return '#000000';
    default:
      return { O: '#9db4ff', B: '#aec3ff', A: '#d3ddff', F: '#f8f6ff', G: '#fff1c9', K: '#ffd29a', M: '#ffb07a', brown: '#a8603f' }[x.cls];
  }
}

/** How big a star is drawn, pixels at scale 1: dwarfs and remnants small, giants large. */
export function starSize(x: Star): number {
  if (x.stage === 'supergiant') return 3.6;
  if (x.stage === 'giant') return 3;
  if (x.stage === 'subgiant') return 2.3;
  if (x.stage === 'whiteDwarf' || x.stage === 'neutron') return 1.2;
  if (x.stage === 'blackHole') return 2;
  return x.cls === 'O' || x.cls === 'B' ? 2.4 : x.cls === 'A' || x.cls === 'F' ? 1.9 : x.cls === 'brown' ? 1 : x.cls === 'M' ? 1.3 : 1.6;
}

/** A star at (x, y), `r` pixels: a glow and a core; a neutron star's beams; a black hole's ring of hot gas. */
export function drawStar(ctx: Ctx, star: Star, x: number, y: number, r: number): void {
  const colour = starColour(star);
  if (star.stage === 'blackHole') {
    ctx.strokeStyle = '#f0a43a';
    ctx.lineWidth = Math.max(1, r * 0.45);
    ctx.beginPath();
    ctx.ellipse(x, y, r * 1.9, r * 0.8, -0.4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#000';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
  glow.addColorStop(0, colour);
  glow.addColorStop(0.3, withAlpha(colour, 0.35));
  glow.addColorStop(1, withAlpha(colour, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 3.2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  if (star.stage === 'neutron') {
    ctx.strokeStyle = withAlpha(colour, 0.7);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - r * 5, y + r * 3);
    ctx.lineTo(x + r * 5, y - r * 3);
    ctx.stroke();
  }
}

/** '#rrggbb' as 'r, g, b'. */
function rgbOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

const withAlpha = (hex: string, a: number) => `rgba(${rgbOf(hex)}, ${a})`;

/** A soft oval: full colour at its middle, fading to nothing at its edge. */
function softOval(ctx: Ctx, at: At, scale: number, o: Oval, rgb: string, a: number): void {
  const [x, y] = at(o.x, o.y);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(1, o.ry / Math.max(1, o.rx));
  const r = o.rx * scale;
  const g = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
  g.addColorStop(0, `rgba(${rgb}, ${a})`);
  g.addColorStop(0.6, `rgba(${rgb}, ${a * 0.6})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Each kind's tint (r, g, b) and strength at density 100. */
const TINT: Record<string, [string, number]> = {
  dark: ['2, 4, 3', 1],
  emission: ['220, 96, 118', 0.34],
  reflection: ['112, 150, 232', 0.3],
  cluster: ['230, 230, 210', 0.1],
  dust: ['150, 118, 78', 0.32],
  planetary: ['110, 220, 200', 0.4],
  field: ['180, 140, 255', 0.1],
};

/** One region on the chart. */
function drawRegion(ctx: Ctx, at: At, scale: number, g: Region): void {
  const d = g.density / 100;
  const o = g.blobs[0]!;
  const [x, y] = at(o.x, o.y);
  switch (g.kind) {
    case 'shell': {
      // A ring: its thickness from the hollow; faint, and brightest at its edge.
      const r = o.rx * scale;
      const thick = Math.max(2, (r * (100 - g.ring)) / 100);
      ctx.strokeStyle = `rgba(150, 230, 210, ${0.12 + 0.3 * d})`;
      ctx.lineWidth = thick;
      ctx.beginPath();
      ctx.arc(x, y, r - thick / 2, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(190, 245, 230, ${0.2 + 0.4 * d})`;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    case 'field': {
      softOval(ctx, at, scale, o, TINT.field![0], TINT.field![1] * d);
      ctx.strokeStyle = `rgba(180, 140, 255, ${0.25 + 0.35 * d})`;
      ctx.setLineDash([3, 5]);
      ctx.lineWidth = 1;
      for (const k of [1, 0.66]) {
        ctx.beginPath();
        ctx.ellipse(x, y, o.rx * scale * k, o.rx * scale * k * 0.55, 0.5, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      return;
    }
    case 'rogue': {
      ctx.strokeStyle = 'rgba(201, 226, 196, 0.6)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(x, y, 2.5, 0, Math.PI * 2);
      ctx.stroke();
      return;
    }
    case 'cluster': {
      softOval(ctx, at, scale, o, TINT.cluster![0], TINT.cluster![1] * d * 2);
      // A crowd of points, thicker toward the middle.
      ctx.fillStyle = 'rgba(240, 240, 220, 0.85)';
      const n = 14 + Math.floor(d * 20);
      for (let k = 0; k < n; k++) {
        const a = unit(g.id * 977 + k) * Math.PI * 2;
        const rr = unit(g.id * 131 + k * 7) * unit(g.id * 59 + k * 3) * o.rx * scale;
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, 0.6 + unit(k * 11 + g.id) * 0.9, 0, Math.PI * 2);
        ctx.fill();
      }
      return;
    }
    default: {
      const [rgb, a] = TINT[g.kind]!;
      for (const b of g.blobs) softOval(ctx, at, scale, b, rgb, a * d);
      // A dark cloud's edge: a faint line where the stars stop.
      if (g.kind === 'dark') {
        ctx.strokeStyle = 'rgba(120, 190, 140, 0.1)';
        ctx.setLineDash([2, 6]);
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.ellipse(x, y, o.rx * scale * 0.92, o.ry * scale * 0.92, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
    }
  }
}

/** The sky behind the chart: the regions (darks first, so glows lie over them), then the deep sky's stars. */
export function drawSkyChart(ctx: Ctx, s: Sector, at: At, scale: number): void {
  const sky = s.sky;
  if (!sky) return;
  const order = ['dark', 'dust', 'reflection', 'emission', 'planetary', 'shell', 'field', 'cluster', 'rogue'];
  for (const kind of order) for (const g of sky.regions) if (g.kind === kind) drawRegion(ctx, at, scale, g);
  for (const d of sky.stars) drawStar(ctx, d, ...at(d.x, d.y), starSize(d) * Math.max(0.8, scale * 1.2));
}

/** The middle of a system's habitable zone drawn as a faint band, `r` pixels, `w` wide. */
export function drawZone(ctx: Ctx, cx: number, cy: number, r: number, w: number): void {
  if (r <= 0) return;
  ctx.strokeStyle = 'rgba(111, 174, 106, 0.1)';
  ctx.lineWidth = w;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * A body that is rocks, on the system map: a belt as a scatter along its whole orbit; a disc as a broad soft ring;
 * a giant's trojans as a clump; comets as a faint wide ring with a few tails pointing away from the star.
 */
export function drawRocks(ctx: Ctx, kind: string, id: number, cx: number, cy: number, x: number, y: number, young: boolean): void {
  const r = Math.hypot(x - cx, y - cy);
  const at0 = Math.atan2(y - cy, x - cx);
  if (kind === 'disc') {
    const g = ctx.createRadialGradient(cx, cy, r * 0.75, cx, cy, r * 1.25);
    const rgb = young ? '214, 140, 92' : '160, 156, 146';
    g.addColorStop(0, `rgba(${rgb}, 0)`);
    g.addColorStop(0.5, `rgba(${rgb}, 0.35)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, r * 1.25, 0, Math.PI * 2);
    ctx.arc(cx, cy, r * 0.75, 0, Math.PI * 2, true);
    ctx.fill();
  }
  const n = kind === 'belt' ? 90 : kind === 'comets' ? 40 : kind === 'disc' ? 50 : 0;
  ctx.fillStyle = kind === 'comets' ? 'rgba(180, 215, 230, 0.45)' : 'rgba(138, 132, 118, 0.7)';
  for (let k = 0; k < n; k++) {
    const a = unit(id * 1009 + k) * Math.PI * 2;
    const rr = r * (0.93 + unit(id * 31 + k * 5) * 0.14);
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr, 0.8 + unit(k * 3 + id) * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }
  // Where the body itself is: a clump (the trojans, or the belt's busiest stretch).
  ctx.fillStyle = kind === 'comets' ? 'rgba(200, 230, 240, 0.9)' : '#8a8476';
  for (let k = 0; k < 9; k++) {
    const a = at0 + (unit(id * 7 + k) - 0.5) * 0.25;
    const rr = r * (0.96 + unit(id * 13 + k) * 0.08);
    const px = cx + Math.cos(a) * rr;
    const py = cy + Math.sin(a) * rr;
    ctx.beginPath();
    ctx.arc(px, py, 1.5, 0, Math.PI * 2);
    ctx.fill();
    if (kind === 'comets' && k < 3) {
      ctx.strokeStyle = 'rgba(200, 230, 240, 0.35)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(px + Math.cos(a) * 14, py + Math.sin(a) * 14);
      ctx.stroke();
    }
  }
}

/** What the sky looks like behind the ship (SPEC 5.10.6): a nebula's tint and strength, a dark cloud's dimming, the near star's light. */
export interface SkyLook {
  tint: string | null;
  strength: number;
  dim: number;
  star: string | null;
  starlight: number;
}

let whereKey = '';
let whereAt: { system: number; lane: number } | null = null;

/** The sky behind her now, from the regions she is in and the system she is in or nearest (looked up once a tenth of the trip). */
export function skyLook(s: GameState): SkyLook {
  const look: SkyLook = { tint: null, strength: 0, dim: 0, star: null, starlight: 0 };
  const f = s.flight;
  const sky = s.sector.sky;
  if (!f || !sky) return look;
  for (const id of f.sky ?? []) {
    const g = sky.regions[id]!;
    const d = g.density / 100;
    if (g.kind === 'dark') look.dim = Math.max(look.dim, d);
    else if (g.kind !== 'cluster' && g.kind !== 'field' && g.kind !== 'rogue' && d > look.strength) {
      look.tint = g.kind === 'shell' ? '150, 230, 210' : TINT[g.kind]![0];
      look.strength = d;
    }
  }
  const key = `${s.sector.used}-${f.from}-${f.to}-${Math.floor((f.done * 10) / Math.max(1, f.need))}`;
  if (key !== whereKey) {
    whereKey = key;
    whereAt = whereNow(s);
  }
  const star = whereAt ? s.sector.systems[whereAt.system]?.star : undefined;
  if (star && star.stage !== 'blackHole') {
    look.star = rgbOf(starColour(star));
    look.starlight = (whereAt!.lane < 0 ? 0.16 : 0.05) * (1 - look.dim * 0.7);
  }
  return look;
}
