// Light and air (SPEC 18.1): warm lamp light inside and cold dark outside, made of the plan and the state. Inside,
// the deck stands in dusk and each room's lamps throw their own pools on it, by what the room is for (a galley's
// lantern warmth, a medbay's white, the bridge kept dim for its screens), one in a dozen dead or dim by the ship's
// own seed; bulkheads shade the floor at their feet. A brown-out halves them, no power puts them out and leaves
// the red lamps over the doors. Outside: a deep sky of far stars and dust in a desert dusk's colours, the world
// she is docked over filling a corner of the view, lit by its own star; down on a world with air, a dirt field.
// The frame is darkened toward its corners. Still-layer work except the flicker, the dust, and the frame.

import type { RoomKind } from '../content/ships/format.ts';
import { landed } from '../sim/commands.ts';
import { index, tileAt, type Plan } from '../sim/deck.ts';
import type { Body } from '../sim/sector/types.ts';
import type { GameState } from '../sim/state.ts';
import { perf } from '../sim/upkeep.ts';
import type { DeckLayout } from './layout.ts';
import { rand3 } from './noise.ts';
import { starColour } from './sky.ts';

type Ctx = CanvasRenderingContext2D;

/** The ship's lamps: lit, browned out (under 85% power), or out. */
export type Lights = 'on' | 'low' | 'out';

export function lightsOf(s: GameState): Lights {
  const power = Math.min(perf(s, 'reactor'), perf(s, 'power'));
  return power <= 0 ? 'out' : power < 85 ? 'low' : 'on';
}

/** A room's lamps: their colour, strength, reach in tiles, and how many tiles one lamp serves. */
interface Lamp {
  rgb: string;
  a: number;
  r: number;
  every: number;
}

const WARM = '255, 176, 96';
const SODIUM = '255, 190, 104';
const COLD = '196, 222, 255';
const GREEN = '120, 210, 170';

const LAMPS: Record<RoomKind, Lamp> = {
  bridge: { rgb: '110, 170, 200', a: 0.2, r: 3.2, every: 4 },
  engine: { rgb: '255, 150, 80', a: 0.36, r: 3.6, every: 4 },
  hold: { rgb: SODIUM, a: 0.3, r: 4.4, every: 5 },
  galley: { rgb: WARM, a: 0.42, r: 3.4, every: 4 },
  mess: { rgb: WARM, a: 0.44, r: 3.6, every: 4 },
  quarters: { rgb: WARM, a: 0.32, r: 2.8, every: 4 },
  cabin: { rgb: '255, 184, 110', a: 0.36, r: 3, every: 4 },
  medbay: { rgb: COLD, a: 0.34, r: 3.2, every: 4 },
  workshop: { rgb: '255, 204, 130', a: 0.38, r: 3.2, every: 4 },
  airlock: { rgb: COLD, a: 0.24, r: 2.4, every: 3 },
  corridor: { rgb: WARM, a: 0.26, r: 2.4, every: 4 },
  plant: { rgb: GREEN, a: 0.24, r: 3, every: 4 },
  stores: { rgb: SODIUM, a: 0.28, r: 2.8, every: 4 },
  gallery: { rgb: SODIUM, a: 0.2, r: 3, every: 5 },
  head: { rgb: COLD, a: 0.3, r: 2.4, every: 3 },
  sensorBay: { rgb: GREEN, a: 0.2, r: 2.8, every: 4 },
  suitRoom: { rgb: COLD, a: 0.26, r: 2.6, every: 4 },
};

/** How dark the deck stands before its lamps. */
const DUSK: Record<Lights, number> = { on: 0.3, low: 0.44, out: 0.66 };

const solid = (plan: Plan, d: number, x: number, y: number) => {
  const t = tileAt(plan, { deck: d, x, y });
  return t === 'wall' || t === 'hatch';
};

/** A bulkhead's shade on the floor at its foot: three soft steps in from each side that has one. */
export function shadeFloor(ctx: Ctx, plan: Plan, d: number, x: number, y: number, px: number, py: number, S: number): void {
  const n = solid(plan, d, x, y - 1);
  const w = solid(plan, d, x - 1, y);
  const e = solid(plan, d, x + 1, y);
  const s = solid(plan, d, x, y + 1);
  if (!n && !w && !e && !s) return;
  // Lit from the bow and the port side: the shade is deepest under the bulkheads there.
  for (const [k, a] of [[0.14, 0.2], [0.28, 0.12], [0.44, 0.07]] as const) {
    ctx.fillStyle = `rgba(0, 0, 0, ${a})`;
    if (n) ctx.fillRect(px, py, S, S * k);
    if (w) ctx.fillRect(px, py, S * k, S);
    ctx.fillStyle = `rgba(0, 0, 0, ${a * 0.55})`;
    if (s) ctx.fillRect(px, py + S * (1 - k), S, S * k);
    if (e) ctx.fillRect(px + S * (1 - k), py, S * k, S);
  }
}

/** The dusk a deck stands in and its rooms' lamps, over everything on the deck. */
export function lampLight(ctx: Ctx, plan: Plan, layout: DeckLayout, d: number, lights: Lights, seed: number): void {
  const S = layout.scale;
  const o = layout.origins[d]!;
  const b = layout.bounds[d]!;
  ctx.save();
  ctx.fillStyle = `rgba(7, 8, 14, ${DUSK[lights]})`;
  for (let y = Math.max(0, b.y0); y < Math.min(plan.h, b.y0 + b.h); y++) {
    for (let x = Math.max(0, b.x0); x < Math.min(plan.w, b.x0 + b.w); x++) {
      const t = tileAt(plan, { deck: d, x, y });
      if (t === 'void' || t === 'super') continue;
      ctx.fillRect(o.x + x * S, o.y + y * S, S, S);
    }
  }
  plan.rooms.forEach((room, ri) => {
    if (room.deck !== d) return;
    // A lamp lights its own room and the feet of the bulkheads round it, no further.
    ctx.save();
    ctx.beginPath();
    for (let y = room.y; y < room.y + room.h; y++) {
      for (let x = room.x; x < room.x + room.w; x++) {
        if (plan.roomOf[index(plan, { deck: d, x, y })] === ri) ctx.rect(o.x + (x - 0.14) * S, o.y + (y - 0.14) * S, S * 1.28, S * 1.28);
      }
    }
    ctx.clip();
    ctx.globalCompositeOperation = 'lighter';
    if (lights === 'out') {
      // The red lamp over each door: all there is.
      for (let y = room.y - 1; y <= room.y + room.h; y++) {
        for (let x = room.x - 1; x <= room.x + room.w; x++) {
          if (tileAt(plan, { deck: d, x, y }) !== 'door') continue;
          pool(ctx, o.x + (x + 0.5) * S, o.y + (y + 0.5) * S, S * 1.7, '255, 64, 44', 0.3);
        }
      }
      ctx.restore();
      return;
    }
    const L = LAMPS[room.kind];
    const nx = Math.max(1, Math.round(room.w / L.every));
    const ny = Math.max(1, Math.round(room.h / L.every));
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const v = rand3(seed, ri * 31 + i, j, 610 + d);
        // Fixed cheaply: a lamp in a dozen is dead, another weak; a room's only lamp works.
        if (nx * ny > 1 && v < 0.08) continue;
        const cx = o.x + (room.x + ((i + 0.5) * room.w) / nx) * S;
        const cy = o.y + (room.y + ((j + 0.5) * room.h) / ny) * S;
        const a = L.a * (lights === 'low' ? 0.5 : 1) * (v < 0.2 ? 0.6 : 0.9 + v * 0.2);
        pool(ctx, cx, cy, L.r * S, L.rgb, a);
      }
    }
    ctx.restore();
  });
  ctx.restore();
}

/** A pool of light: bright under the lamp, most of it gone by half its reach. */
function pool(ctx: Ctx, x: number, y: number, r: number, rgb: string, a: number): void {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${a})`);
  g.addColorStop(0.45, `rgba(${rgb}, ${a * 0.5})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

/** A brown-out (SPEC 18.1): the lamps dip together, now and then, harder the weaker the plant. `t` in seconds. */
export function flicker(ctx: Ctx, plan: Plan, layout: DeckLayout, t: number, seed: number, power: number): void {
  if (power <= 0 || power >= 0.85 || t === 0) return;
  const v = rand3(seed, Math.floor(t * 9), 0, 620);
  if (v > (0.85 - power) * 1.6) return;
  const S = layout.scale;
  ctx.fillStyle = `rgba(5, 6, 10, ${0.12 + v * 0.3})`;
  for (const room of plan.rooms) {
    const o = layout.origins[room.deck]!;
    ctx.fillRect(o.x + room.x * S, o.y + room.y * S, room.w * S, room.h * S);
  }
}

/** The frame: the view darkened toward its corners, so the eye rests on the ship. */
export function drawFrame(ctx: Ctx, layout: DeckLayout): void {
  const W = layout.width;
  const H = layout.height;
  const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.42, W / 2, H / 2, Math.hypot(W, H) * 0.56);
  g.addColorStop(0, 'rgba(0, 0, 0, 0)');
  g.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
}

// Outside.

/** Dust in a desert dusk's colours: rust, ochre, sage, a dusk violet, old turquoise. */
const HAZE = ['150, 84, 48', '128, 100, 58', '70, 98, 92', '94, 68, 112', '70, 118, 122', '160, 110, 60'];
const STARS = ['223, 230, 242', '255, 232, 196', '255, 206, 160', '190, 208, 255'];

/**
 * The far sky: dusk-coloured dust in drifts, a dark lane through it, the far stars, and a handful near enough to
 * have a glint. The same for a ship wherever she is (her seed's), as the stars are.
 */
export function drawDeepSky(ctx: Ctx, W: number, H: number, seed: number): void {
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#06080d');
  base.addColorStop(1, '#0a0807');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const big = Math.max(W, H);
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 7; i++) {
    const x = rand3(seed, i, 5, 700) * W;
    const y = rand3(seed, i, 5, 701) * H;
    const r = big * (0.18 + rand3(seed, i, 5, 702) * 0.34);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const rgb = HAZE[Math.floor(rand3(seed, i, 5, 703) * HAZE.length)]!;
    const a = 0.07 + rand3(seed, i, 5, 704) * 0.09;
    g.addColorStop(0, `rgba(${rgb}, ${a})`);
    g.addColorStop(0.5, `rgba(${rgb}, ${a * 0.45})`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  ctx.restore();
  // A dark lane: a string of soot across the dust.
  const ax = rand3(seed, 0, 6, 710) * W;
  const ay = rand3(seed, 0, 6, 711) * H;
  const dir = rand3(seed, 0, 6, 712) * Math.PI;
  for (let i = -6; i <= 6; i++) {
    const x = ax + Math.cos(dir) * i * big * 0.09 + (rand3(seed, i, 6, 713) - 0.5) * big * 0.08;
    const y = ay + Math.sin(dir) * i * big * 0.09 + (rand3(seed, i, 6, 714) - 0.5) * big * 0.08;
    const r = big * (0.06 + rand3(seed, i, 6, 715) * 0.08);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(3, 4, 6, 0.5)');
    g.addColorStop(1, 'rgba(3, 4, 6, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Far stars, thicker along the dust.
  const n = Math.floor((W * H) / 2200);
  for (let i = 0; i < n; i++) {
    const x = rand3(seed, i, 7, 720) * W;
    const y = rand3(seed, i, 7, 721) * H;
    const m = rand3(seed, i, 7, 722);
    ctx.globalAlpha = 0.18 + m * m * 0.62;
    ctx.fillStyle = `rgb(${STARS[Math.floor(rand3(seed, i, 7, 723) * STARS.length)]})`;
    const r = m > 0.93 ? 1.3 : m > 0.6 ? 0.9 : 0.6;
    ctx.fillRect(x, y, r, r);
  }
  ctx.globalAlpha = 1;
  // The near ones: a core, a halo, a glint across.
  const near = Math.max(4, Math.floor((W * H) / 110000));
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < near; i++) {
    const x = rand3(seed, i, 8, 730) * W;
    const y = rand3(seed, i, 8, 731) * H;
    const rgb = STARS[Math.floor(rand3(seed, i, 8, 732) * STARS.length)]!;
    const r = 5 + rand3(seed, i, 8, 733) * 7;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(${rgb}, 0.5)`);
    g.addColorStop(0.25, `rgba(${rgb}, 0.12)`);
    g.addColorStop(1, `rgba(${rgb}, 0)`);
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
    ctx.fillStyle = `rgba(${rgb}, 0.22)`;
    ctx.fillRect(x - r * 1.3, y - 0.4, r * 2.6, 0.8);
    ctx.fillRect(x - 0.4, y - r * 0.9, 0.8, r * 1.8);
    ctx.fillStyle = `rgba(255, 255, 255, 0.85)`;
    ctx.fillRect(x - 0.7, y - 0.7, 1.4, 1.4);
  }
  ctx.restore();
}

/** The world a docked ship lies over (SPEC 4.2, 5.10.3), as the view sees it: what it is made of, and its star's light. */
export interface Limb {
  kind: 'green' | 'desert' | 'barren' | 'ice' | 'ember' | 'gas' | 'moon' | 'rocks';
  /** Air enough to glow at the rim. */
  air: boolean;
  /** Its star's colour as `r, g, b`. */
  star: string;
  seed: number;
}

function rgbOf(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
}

function limbKind(b: Body): Limb['kind'] {
  if (b.kind === 'moon') return b.why === 'frozen' || b.why === 'cold' ? 'ice' : 'moon';
  if (b.kind !== 'world') return 'rocks';
  if (b.why === 'molten' || b.why === 'scorched' || b.why === 'young') return 'ember';
  if (b.why === 'frozen' || b.why === 'cold') return b.gas > b.ore + b.ice ? 'gas' : 'ice';
  if (b.quality === 'fair') return 'green';
  if (b.quality === 'marginal') return 'desert';
  return b.gas > b.ore ? 'gas' : 'barren';
}

/** What lies under her at a station's berth: the body its place is at, or null (landed, under way, or a station out at a beacon). */
export function limbOf(s: GameState): Limb | null {
  const at = s.ship.docked;
  if (at === null || landed(s)) return null;
  const sec = s.sector;
  const place = sec.places[at];
  const body = place && place.body >= 0 ? sec.bodies[place.body] : null;
  if (!body) return null;
  const star = sec.systems[body.system]?.star;
  return { kind: limbKind(body), air: body.atmosphere, star: star && star.stage !== 'blackHole' ? rgbOf(starColour(star)) : '255, 241, 201', seed: body.id * 977 + body.system };
}

/** A limb's key, for the still layer's. */
export function limbKey(l: Limb | null): string {
  return l ? `${l.kind}${l.seed}` : '-';
}

const GROUND: Record<Exclude<Limb['kind'], 'rocks'>, { lit: string; dark: string; marks: string[] }> = {
  green: { lit: '96, 132, 136', dark: '22, 40, 52', marks: ['120, 132, 86', '168, 150, 104', '226, 228, 222', '70, 104, 78'] },
  desert: { lit: '176, 124, 78', dark: '52, 30, 22', marks: ['200, 150, 92', '128, 76, 50', '222, 190, 140', '104, 66, 48'] },
  barren: { lit: '128, 118, 106', dark: '34, 30, 28', marks: ['92, 84, 76', '150, 140, 124', '70, 62, 58'] },
  ice: { lit: '190, 208, 216', dark: '40, 52, 64', marks: ['230, 238, 240', '150, 176, 190', '120, 140, 158'] },
  ember: { lit: '112, 62, 44', dark: '26, 14, 12', marks: ['240, 120, 50', '70, 36, 28', '200, 80, 36'] },
  gas: { lit: '190, 156, 112', dark: '46, 34, 30', marks: ['222, 190, 140', '150, 104, 76', '236, 214, 176', '120, 92, 80'] },
  moon: { lit: '150, 148, 142', dark: '34, 34, 36', marks: ['104, 102, 98', '176, 172, 164', '80, 78, 76'] },
};

/**
 * The world under her, filling the view's lower corner: a great arc lit from the bow quarter by its star, its
 * ground or its bands, its night side, and a rim of air if it has any. A belt's station has rocks standing off instead.
 */
export function drawLimb(ctx: Ctx, W: number, H: number, l: Limb): void {
  const big = Math.max(W, H);
  if (l.kind === 'rocks') return drawRocksBy(ctx, W, H, l);
  const R = big * (0.78 + rand3(l.seed, 0, 0, 740) * 0.2);
  const left = rand3(l.seed, 0, 0, 741) < 0.5;
  const cx = left ? W * 0.08 - R * 0.34 : W * 0.92 + R * 0.34;
  const cy = H + R * 0.56;
  const c = GROUND[l.kind];
  ctx.save();
  if (l.air) {
    // The air: a thin bright skin and a wide faint one.
    const g = ctx.createRadialGradient(cx, cy, R * 0.985, cx, cy, R * 1.06);
    g.addColorStop(0, `rgba(${l.kind === 'desert' ? '236, 176, 120' : l.kind === 'ember' ? '240, 130, 80' : '150, 200, 236'}, 0.38)`);
    g.addColorStop(0.3, `rgba(${l.kind === 'desert' ? '236, 176, 120' : '150, 200, 236'}, 0.1)`);
    g.addColorStop(1, 'rgba(150, 200, 236, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(cx, cy, R * 1.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.arc(cx, cy, R, 0, Math.PI * 2);
  ctx.clip();
  ctx.fillStyle = `rgb(${c.lit})`;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  if (l.kind === 'gas') {
    // Bands along its turning, a little off the level.
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rand3(l.seed, 1, 0, 742) - 0.5) * 0.5);
    let y = -R;
    for (let i = 0; y < R; i++) {
      const h = R * (0.012 + rand3(l.seed, i, 1, 743) * 0.05);
      ctx.fillStyle = `rgba(${c.marks[Math.floor(rand3(l.seed, i, 1, 744) * c.marks.length)]}, ${0.25 + rand3(l.seed, i, 1, 745) * 0.4})`;
      ctx.fillRect(-R, y, R * 2, h);
      y += h;
    }
    ctx.restore();
  } else {
    // Ground: country in its own colours, seen through the top of the arc where the view is.
    const n = l.kind === 'moon' || l.kind === 'barren' ? 46 : 34;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (rand3(l.seed, i, 2, 746) - 0.5) * 1.5;
      const d = R * (0.62 + rand3(l.seed, i, 2, 747) * 0.38);
      const x = cx + Math.cos(a) * d;
      const y = cy + Math.sin(a) * d;
      const rgb = c.marks[Math.floor(rand3(l.seed, i, 2, 748) * c.marks.length)]!;
      const r = R * (0.012 + rand3(l.seed, i, 2, 749) * (l.kind === 'moon' ? 0.035 : 0.09));
      if (l.kind === 'moon' || l.kind === 'barren') {
        // Craters: a ring with its shadowed side.
        ctx.strokeStyle = `rgba(${rgb}, 0.5)`;
        ctx.lineWidth = Math.max(1, r * 0.18);
        ctx.beginPath();
        ctx.ellipse(x, y, r, r * 0.8, a + Math.PI / 2, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        ctx.fill();
      } else {
        ctx.fillStyle = `rgba(${rgb}, ${0.2 + rand3(l.seed, i, 2, 750) * 0.3})`;
        ctx.beginPath();
        ctx.ellipse(x, y, r * (1.2 + rand3(l.seed, i, 2, 751) * 1.6), r, a + Math.PI / 2 + (rand3(l.seed, i, 2, 752) - 0.5), 0, Math.PI * 2);
        ctx.fill();
      }
      if (l.kind === 'ember' && rand3(l.seed, i, 2, 753) < 0.5) {
        ctx.strokeStyle = 'rgba(255, 150, 70, 0.55)';
        ctx.lineWidth = Math.max(1, R * 0.0016);
        ctx.beginPath();
        ctx.moveTo(x - r, y);
        ctx.quadraticCurveTo(x, y - r * 0.6, x + r * 1.4, y + r * 0.3);
        ctx.stroke();
      }
    }
  }
  // Its star's colour on the day side, and the night coming round from the far quarter.
  const lx = cx + (left ? -R * 0.2 : -R * 0.75);
  const ly = cy - R * 0.9;
  const day = ctx.createRadialGradient(lx, ly, 0, lx, ly, R * 1.5);
  day.addColorStop(0, `rgba(${l.star}, 0.22)`);
  day.addColorStop(0.5, `rgba(${l.star}, 0.04)`);
  day.addColorStop(0.62, `rgba(${c.dark}, 0.5)`);
  day.addColorStop(0.86, 'rgba(4, 5, 8, 0.93)');
  day.addColorStop(1, 'rgba(3, 4, 6, 0.97)');
  ctx.fillStyle = day;
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  // Far off and behind her: held back so the decks read over it.
  ctx.fillStyle = 'rgba(6, 8, 12, 0.3)';
  ctx.fillRect(cx - R, cy - R, R * 2, R * 2);
  ctx.restore();
}

/** Rocks standing off a belt's station: a few great ones in the corners, lit from the bow quarter. */
function drawRocksBy(ctx: Ctx, W: number, H: number, l: Limb): void {
  const big = Math.max(W, H);
  for (let i = 0; i < 5; i++) {
    const edge = rand3(l.seed, i, 3, 760);
    const x = edge < 0.5 ? rand3(l.seed, i, 3, 761) * W * 0.22 : W - rand3(l.seed, i, 3, 761) * W * 0.22;
    const y = rand3(l.seed, i, 3, 762) * H;
    const r = big * (0.02 + rand3(l.seed, i, 3, 763) * 0.07);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rand3(l.seed, i, 3, 764) * 6);
    ctx.beginPath();
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      const d = r * (0.7 + rand3(l.seed, i * 9 + k, 3, 765) * 0.45);
      if (k === 0) ctx.moveTo(Math.cos(a) * d, Math.sin(a) * d);
      else ctx.lineTo(Math.cos(a) * d, Math.sin(a) * d);
    }
    ctx.closePath();
    const g = ctx.createLinearGradient(-r, -r, r, r);
    g.addColorStop(0, `rgba(${l.star}, 0.5)`);
    g.addColorStop(0.35, '#4a443c');
    g.addColorStop(1, '#0d0c0b');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.clip();
    for (let k = 0; k < 5; k++) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath();
      ctx.arc((rand3(l.seed, i, k, 766) - 0.5) * r * 1.4, (rand3(l.seed, i, k, 767) - 0.5) * r * 1.4, r * (0.08 + rand3(l.seed, i, k, 768) * 0.14), 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * A dirt field (SPEC 4.2): down on a world with air there is no poured pad, only packed earth, the ruts of the
 * carts that come out to her, scrub at its edges, stones painted white to mark where to set down, and the scorch
 * of everyone who has.
 */
export function drawField(ctx: Ctx, layout: DeckLayout, seed: number): void {
  const S = layout.scale;
  const W = layout.width;
  const H = layout.height;
  const base = ctx.createLinearGradient(0, 0, W, H);
  base.addColorStop(0, '#6b5741');
  base.addColorStop(1, '#58452f');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // Packed earth: broad pale and dark drifts, then grit.
  for (let i = 0; i < 22; i++) {
    const x = rand3(seed, i, 9, 770) * W;
    const y = rand3(seed, i, 9, 771) * H;
    const r = S * (4 + rand3(seed, i, 9, 772) * 9);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const pale = rand3(seed, i, 9, 773) < 0.55;
    g.addColorStop(0, pale ? 'rgba(206, 178, 132, 0.2)' : 'rgba(40, 28, 18, 0.24)');
    g.addColorStop(1, pale ? 'rgba(206, 178, 132, 0)' : 'rgba(40, 28, 18, 0)');
    ctx.fillStyle = g;
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(2.2, 1);
    ctx.fillRect(-r, -r, r * 2, r * 2);
    ctx.restore();
  }
  const grit = Math.floor((W * H) / 260);
  for (let i = 0; i < grit; i++) {
    const v = rand3(seed, i, 10, 774);
    ctx.fillStyle = v < 0.5 ? 'rgba(30, 20, 12, 0.3)' : 'rgba(226, 204, 164, 0.24)';
    const r = v > 0.97 ? 2 : 1;
    ctx.fillRect(rand3(seed, i, 10, 775) * W, rand3(seed, i, 10, 776) * H, r, r);
  }
  // Cart ruts, in pairs, running out to the edge of the field.
  ctx.strokeStyle = 'rgba(36, 24, 14, 0.3)';
  ctx.lineWidth = Math.max(1, S * 0.12);
  for (let i = 0; i < 3; i++) {
    const y0 = H * (0.2 + rand3(seed, i, 11, 777) * 0.6);
    const bend = (rand3(seed, i, 11, 778) - 0.5) * H * 0.3;
    for (const off of [0, S * 0.9]) {
      ctx.beginPath();
      ctx.moveTo(0, y0 + off);
      ctx.bezierCurveTo(W * 0.3, y0 + off + bend, W * 0.7, y0 + off - bend, W, y0 + off + bend * 0.5);
      ctx.stroke();
    }
  }
  // Scorch where bells have fired.
  for (let i = 0; i < 5; i++) {
    const x = W * (0.2 + rand3(seed, i, 12, 779) * 0.6);
    const y = H * (0.25 + rand3(seed, i, 12, 780) * 0.6);
    const r = S * (2.5 + rand3(seed, i, 12, 781) * 4);
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, 'rgba(18, 12, 8, 0.42)');
    g.addColorStop(1, 'rgba(18, 12, 8, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Scrub: dry tufts, thicker toward the edges.
  const tufts = Math.floor((W * H) / 9000);
  for (let i = 0; i < tufts; i++) {
    let x = rand3(seed, i, 13, 782);
    let y = rand3(seed, i, 13, 783);
    // Pushed outward: the middle is kept clear.
    if (Math.abs(x - 0.5) < 0.32 && Math.abs(y - 0.5) < 0.32) {
      if (rand3(seed, i, 13, 784) < 0.5) x = x < 0.5 ? x * 0.3 : 1 - (1 - x) * 0.3;
      else y = y < 0.5 ? y * 0.3 : 1 - (1 - y) * 0.3;
    }
    const px = x * W;
    const py = y * H;
    const r = S * (0.22 + rand3(seed, i, 13, 785) * 0.4);
    ctx.fillStyle = 'rgba(24, 16, 10, 0.3)';
    ctx.beginPath();
    ctx.ellipse(px + r * 0.5, py + r * 0.5, r * 1.1, r * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    // A clump: a dark heart and dry stems leaning downwind, no two the same length.
    ctx.fillStyle = 'rgba(70, 62, 38, 0.75)';
    ctx.beginPath();
    ctx.ellipse(px, py, r * 0.55, r * 0.4, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = rand3(seed, i, 13, 786) < 0.6 ? 'rgba(146, 142, 92, 0.75)' : 'rgba(180, 154, 100, 0.75)';
    ctx.lineWidth = Math.max(1, S * 0.045);
    ctx.beginPath();
    const stems = 4 + Math.floor(rand3(seed, i, 13, 787) * 5);
    for (let k = 0; k < stems; k++) {
      const a = -0.5 + rand3(seed, i, k, 800) * 2.6;
      const len = r * (0.5 + rand3(seed, i, k, 801) * 0.9);
      ctx.moveTo(px + (rand3(seed, i, k, 802) - 0.5) * r * 0.6, py);
      ctx.lineTo(px + Math.cos(a) * len, py - Math.abs(Math.sin(a)) * len * 0.8);
    }
    ctx.stroke();
  }
  // Whitewashed stones round where she sets down.
  const m = S * 2;
  const stones = (x0: number, y0: number, x1: number, y1: number, salt: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const n = Math.floor(len / (S * 1.5));
    for (let i = 0; i <= n; i++) {
      if (rand3(seed, i, salt, 788) < 0.14) continue;
      const x = x0 + ((x1 - x0) * i) / n + (rand3(seed, i, salt, 789) - 0.5) * S * 0.3;
      const y = y0 + ((y1 - y0) * i) / n + (rand3(seed, i, salt, 790) - 0.5) * S * 0.3;
      const r = S * (0.14 + rand3(seed, i, salt, 791) * 0.1);
      ctx.fillStyle = 'rgba(20, 14, 8, 0.35)';
      ctx.beginPath();
      ctx.ellipse(x + r * 0.5, y + r * 0.6, r, r * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = rand3(seed, i, salt, 792) < 0.8 ? '#d9d2c0' : '#a59c88';
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.8, rand3(seed, i, salt, 793) * 3, 0, Math.PI * 2);
      ctx.fill();
    }
  };
  stones(m, m, W - m, m, 14);
  stones(W - m, m, W - m, H - m, 15);
  stones(W - m, H - m, m, H - m, 16);
  stones(m, H - m, m, m, 17);
}

/** Dust on the wind across a dirt field: long pale streaks going by, a gust now and then. `t` in seconds (0 holds it). */
export function drawDust(ctx: Ctx, layout: DeckLayout, seed: number, t: number): void {
  const W = layout.width;
  const H = layout.height;
  const gust = 0.55 + 0.45 * Math.sin(t * 0.23) * Math.sin(t * 0.071 + 1);
  ctx.save();
  ctx.lineCap = 'round';
  const n = Math.floor((W * H) / 26000);
  for (let i = 0; i < n; i++) {
    const speed = 40 + rand3(seed, i, 18, 794) * 90;
    const len = 30 + rand3(seed, i, 18, 795) * 90;
    const x = ((rand3(seed, i, 18, 796) * (W + 300) + t * speed) % (W + 300)) - 150;
    const y = rand3(seed, i, 18, 797) * H + Math.sin(t * 0.6 + i) * 6;
    ctx.strokeStyle = `rgba(226, 204, 164, ${(0.05 + rand3(seed, i, 18, 798) * 0.09) * gust})`;
    ctx.lineWidth = 1 + rand3(seed, i, 18, 799) * 2.5;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y - len * 0.06);
    ctx.stroke();
  }
  ctx.restore();
}
