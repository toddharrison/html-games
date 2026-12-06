// The worlds as the chart draws them (SPEC 18.3, 5.10.3; the user, 2026-12-05): each body's disc shows what kind of
// world it is, the same kinds the deck's view shows beneath a docked ship. A living world has seas, land, and
// cloud; a dry one dunes; dead rock craters; ice its cracks; an ember its glow; a giant its bands, and some a ring.
// Lit from its star's side. Drawn from the body's id alone, so a world looks the same every time.

import type { Body } from '../sim/sector/types.ts';

type Ctx = CanvasRenderingContext2D;

export type WorldKind = 'green' | 'desert' | 'barren' | 'ice' | 'ember' | 'gas' | 'moon' | 'rocks';

/** What a body is made of, to the eye (SPEC 5.10.3): by its ground, its star's doing, and what it holds. */
export function worldKind(b: Body): WorldKind {
  if (b.kind === 'moon') return b.why === 'frozen' || b.why === 'cold' ? 'ice' : 'moon';
  if (b.kind !== 'world') return 'rocks';
  if (b.why === 'molten' || b.why === 'scorched' || b.why === 'young') return 'ember';
  if (b.why === 'frozen' || b.why === 'cold') return b.gas > b.ore + b.ice ? 'gas' : 'ice';
  if (b.quality === 'fair') return 'green';
  if (b.quality === 'marginal') return 'desert';
  return b.gas > b.ore ? 'gas' : 'barren';
}

/** The text key for what a body looks like (`map.body.looks.*`): a world or a moon by its kind, the rest by what they are. */
export function looksKey(b: Body): string {
  const k = worldKind(b);
  return `map.body.looks.${k === 'rocks' ? b.kind : b.kind === 'moon' && k === 'ice' ? 'iceMoon' : k}`;
}

/** The radius a body's disc is drawn at on the system map, before the view's zoom. */
export function worldRadius(b: Body): number {
  const k = worldKind(b);
  return b.kind === 'moon' ? 4 : k === 'gas' ? 10 : 7;
}

/** A giant with a ring: some of them, by id. */
export function ringed(b: Body): boolean {
  return worldKind(b) === 'gas' && b.kind === 'world' && (b.id * 7 + b.system) % 3 === 0;
}

const BASE: Record<Exclude<WorldKind, 'rocks'>, [string, string]> = {
  green: ['#4f8fa8', '#1d3f58'],
  desert: ['#d6965a', '#70401f'],
  barren: ['#9a8d80', '#4a423c'],
  ice: ['#dcebf2', '#7f9db0'],
  ember: ['#5a2a1c', '#1c0d0a'],
  gas: ['#d09a66', '#6f4628'],
  moon: ['#a7a39a', '#55524c'],
};

/** A small repeatable stream of numbers in 0..1 from a seed. */
function stream(seed: number): () => number {
  let a = (seed * 2654435761) >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * A body's disc at (x, y), radius `r`, lit from (sx, sy) where its star is drawn. Rocks (a belt, a cluster) are
 * the sky's to draw, not this.
 */
export function drawWorld(ctx: Ctx, b: Body, x: number, y: number, r: number, sx: number, sy: number): void {
  const kind = worldKind(b);
  if (kind === 'rocks') return;
  const rnd = stream(b.id * 977 + b.system * 31 + 5);
  const away = Math.atan2(y - sy, x - sx);
  const lx = x - Math.cos(away) * r * 0.45;
  const ly = y - Math.sin(away) * r * 0.45;
  const ring = ringed(b);
  const tilt = (rnd() - 0.5) * 0.9;
  // The far half of a ring, behind the disc.
  if (ring) ringHalf(ctx, x, y, r, tilt, true);
  if (kind === 'ember') {
    const glow = ctx.createRadialGradient(x, y, r * 0.6, x, y, r * 1.9);
    glow.addColorStop(0, 'rgba(255, 120, 50, 0.35)');
    glow.addColorStop(1, 'rgba(255, 120, 50, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, r * 1.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.clip();
  const [lit, dark] = BASE[kind];
  const g = ctx.createRadialGradient(lx, ly, r * 0.1, x, y, r * 1.25);
  g.addColorStop(0, lit);
  g.addColorStop(1, dark);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  const spot = (): [number, number] => {
    const a = rnd() * Math.PI * 2;
    const d = Math.sqrt(rnd()) * r * 0.75;
    return [x + Math.cos(a) * d, y + Math.sin(a) * d];
  };
  const blob = (colour: string, size: number) => {
    const [bx, by] = spot();
    ctx.fillStyle = colour;
    ctx.beginPath();
    ctx.ellipse(bx, by, size * (0.7 + rnd() * 0.6), size * (0.45 + rnd() * 0.4), rnd() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  };
  if (kind === 'green') {
    // Land in the seas, ice at the poles, a streak of cloud.
    for (let k = 0; k < 3; k++) blob(k === 1 ? '#a99a62' : '#6fae6a', r * 0.42);
    ctx.fillStyle = 'rgba(240, 246, 248, 0.9)';
    ctx.fillRect(x - r, y - r, r * 2, r * 0.3);
    ctx.fillRect(x - r, y + r * 0.74, r * 2, r * 0.3);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
    ctx.lineWidth = Math.max(0.8, r * 0.14);
    ctx.beginPath();
    ctx.arc(x + (rnd() - 0.5) * r, y + r * 2.2, r * 2.3, -Math.PI * 0.62, -Math.PI * 0.38);
    ctx.stroke();
  } else if (kind === 'desert') {
    // Dark uplands in the sand, the crescents of its dune seas, a little frost at one pole.
    for (let k = 0; k < 2; k++) blob('rgba(122, 62, 36, 0.6)', r * 0.42);
    blob('rgba(240, 214, 160, 0.5)', r * 0.34);
    ctx.strokeStyle = 'rgba(244, 222, 170, 0.7)';
    ctx.lineWidth = Math.max(0.6, r * 0.09);
    for (let k = 0; k < 4; k++) {
      const [dx, dy] = spot();
      ctx.beginPath();
      ctx.arc(dx, dy, r * (0.16 + rnd() * 0.12), Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(244, 240, 232, 0.8)';
    ctx.fillRect(x - r, y - r, r * 2, r * 0.16);
  } else if (kind === 'barren' || kind === 'moon') {
    // Craters: a dark floor and a lit rim.
    const n = kind === 'moon' ? 2 : 4;
    for (let k = 0; k < n; k++) {
      const [cx, cy] = spot();
      const cr = r * (0.14 + rnd() * 0.16);
      ctx.fillStyle = 'rgba(30, 26, 24, 0.5)';
      ctx.beginPath();
      ctx.arc(cx, cy, cr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(230, 224, 214, 0.45)';
      ctx.lineWidth = Math.max(0.5, r * 0.07);
      ctx.beginPath();
      ctx.arc(cx, cy, cr, away - 0.9, away + 0.9);
      ctx.stroke();
    }
  } else if (kind === 'ice') {
    // Cracks across the ice, and a blue shadow of sea beneath it.
    blob('rgba(110, 160, 196, 0.5)', r * 0.5);
    ctx.strokeStyle = 'rgba(70, 120, 160, 0.75)';
    ctx.lineWidth = Math.max(0.5, r * 0.08);
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = spot();
      const [bx, by] = spot();
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo((ax + bx) / 2 + (rnd() - 0.5) * r * 0.4, (ay + by) / 2 + (rnd() - 0.5) * r * 0.4);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
  } else if (kind === 'ember') {
    // Rock still glowing where it has split.
    ctx.strokeStyle = 'rgba(255, 150, 60, 0.95)';
    ctx.lineWidth = Math.max(0.7, r * 0.12);
    for (let k = 0; k < 4; k++) {
      const [ax, ay] = spot();
      const [bx, by] = spot();
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo((ax + bx) / 2 + (rnd() - 0.5) * r * 0.5, (ay + by) / 2 + (rnd() - 0.5) * r * 0.5);
      ctx.lineTo(bx, by);
      ctx.stroke();
    }
    blob('rgba(255, 196, 96, 0.8)', r * 0.2);
  } else {
    // A giant: bands of cloud across it, and a storm.
    ctx.translate(x, y);
    ctx.rotate(tilt * 0.5);
    const bands = ['rgba(246, 222, 178, 0.55)', 'rgba(120, 70, 40, 0.45)', 'rgba(232, 190, 140, 0.5)', 'rgba(96, 58, 36, 0.4)'];
    let yy = -r;
    for (let k = 0; yy < r; k++) {
      const hgt = r * (0.2 + rnd() * 0.22);
      ctx.fillStyle = bands[k % bands.length]!;
      ctx.fillRect(-r, yy, r * 2, hgt * 0.62);
      yy += hgt;
    }
    ctx.fillStyle = 'rgba(170, 70, 40, 0.75)';
    ctx.beginPath();
    ctx.ellipse((rnd() - 0.5) * r, r * 0.3, r * 0.26, r * 0.14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(-tilt * 0.5);
    ctx.translate(-x, -y);
  }
  // Night on the side away from its star.
  const night = ctx.createLinearGradient(x - Math.cos(away) * r, y - Math.sin(away) * r, x + Math.cos(away) * r, y + Math.sin(away) * r);
  night.addColorStop(0.35, 'rgba(4, 8, 14, 0)');
  night.addColorStop(1, 'rgba(4, 8, 14, 0.72)');
  ctx.fillStyle = night;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
  ctx.restore();
  if (ring) ringHalf(ctx, x, y, r, tilt, false);
}

/** Half of a giant's ring: the far half goes under the disc, the near half over it. */
function ringHalf(ctx: Ctx, x: number, y: number, r: number, tilt: number, far: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(tilt * 0.5);
  ctx.strokeStyle = 'rgba(226, 204, 160, 0.75)';
  ctx.lineWidth = Math.max(1, r * 0.16);
  ctx.beginPath();
  ctx.ellipse(0, 0, r * 1.75, r * 0.5, 0, far ? Math.PI : 0, far ? Math.PI * 2 : Math.PI);
  ctx.stroke();
  ctx.restore();
}
