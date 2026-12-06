// The ship at work, drawn each frame over the still decks (SPEC 18.1): the drive's bells burning while she
// makes way, thrusters puffing as she casts off and comes in, the lift engines' fans and the air plant's
// turning, the drive's drum turning and the reactor's lamps, consoles' and racks' lights blinking, the beacon's
// strobe, the collar's lights at a berth. Nothing glows at a core (ships.md steers clear of one). What moves is
// read from the state (`motionOf`, pure, like the sound's `hear`): nothing runs that isn't running, a weak plant
// turns slower, a brown-out flickers the lights.
// The geometry follows render/fixtures.ts, which draws each fixture still; animation redraws the moving parts.
// Time is real milliseconds; held still (reduced motion, the tour) everything is drawn at time 0.

import { BURNS } from '../content/economy.ts';
import type { Facing, FixtureData } from '../content/ships/format.ts';
import { fixtureBox, fixtureCells, type Plan } from '../sim/deck.ts';
import { band, part } from '../sim/ship.ts';
import type { GameState } from '../sim/state.ts';
import { driveThrust, perf } from '../sim/upkeep.ts';
import { drawDeepSky, flicker } from './atmosphere.ts';
import { frontOf, outwardOf } from './fixtures.ts';
import { inBack, type DeckLayout } from './layout.ts';
import { rand3, seedOf } from './noise.ts';
import * as P from './palette.ts';
import type { SkyLook } from './sky.ts';

type Ctx = CanvasRenderingContext2D;

/** What is running aboard, each 0-1 unless said otherwise. */
export interface Motion {
  /** The main burn through the bells: the drive's thrust times the burn (a hard burn over 1), 0 when not making way. */
  burn: number;
  overburn: boolean;
  /** The drive's roughness: a rough or faulted drive sputters. */
  rough: number;
  /** Casting off or coming in: the thrusters puff and the lift engines turn. */
  manoeuvre: boolean;
  /** The drive's drum turning (it idles while manoeuvring). */
  drive: number;
  /** Life support's fans. */
  fans: number;
  /** Ship's power: under 0.85 the lights brown out, at 0 they are dark. */
  power: number;
  /** The reactor: its glow, and a stutter when weak or faulted. */
  reactor: number;
  stutter: boolean;
  /** A contact seen on the scope: the sensors' lights run busy. */
  busy: boolean;
  docked: boolean;
}

const ROUGH: Record<string, number> = { good: 0, worn: 0.15, rough: 0.4, failing: 0.7, dead: 1 };

export function motionOf(s: GameState): Motion {
  const f = s.flight;
  const thrust = Math.max(0, driveThrust(s)) / 100;
  const making = !!f && f.stage === 'way' && !f.hove;
  const manoeuvre = !!f && f.stage !== 'way';
  const drive = part(s, 'drive');
  const reactor = perf(s, 'reactor');
  return {
    burn: making ? (thrust * BURNS[f.burn].speed) / 100 : 0,
    overburn: making && f.overburn && thrust > 0,
    rough: drive.fault ? Math.max(0.8, ROUGH[band(drive.condition)]!) : ROUGH[band(drive.condition)]!,
    manoeuvre,
    drive: making ? thrust : manoeuvre ? Math.min(thrust, 0.3) : 0,
    fans: perf(s, 'lifeSupport') / 100,
    power: Math.min(reactor, perf(s, 'power')) / 100,
    reactor: reactor / 100,
    stutter: reactor < 70 || !!part(s, 'reactor').fault,
    busy: s.scope.contacts.some((c) => c.seen && c.stage !== 'gone'),
    docked: s.ship.docked !== null,
  };
}

const DIR: Record<Facing, [number, number]> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
const ANGLE: Record<Facing, number> = { s: 0, n: Math.PI, e: -Math.PI / 2, w: Math.PI / 2 };

/** A moving fixture's place on its deck, worked out once a plan. */
interface Mover {
  f: FixtureData;
  w: number;
  h: number;
  cells: { x: number; y: number; blocks: boolean }[];
  front: Facing;
  /** The fixture's own number, as fixtures.ts seeds its look (`d.r`). */
  r: number;
}

const movers = new WeakMap<Plan, { seed: number; list: Mover[] }>();

function moversOf(plan: Plan, name: string): Mover[] {
  const seed = seedOf(name);
  const had = movers.get(plan);
  if (had && had.seed === seed) return had.list;
  const list = plan.fixtures
    .filter((f) => f.kind in DRAW)
    .map((f) => {
      const b = fixtureBox(f);
      return {
        f,
        w: b.w,
        h: b.h,
        cells: fixtureCells(f).map((c) => ({ x: c.x - f.x, y: c.y - f.y, blocks: c.blocks })),
        front: f.external ? outwardOf(plan, f) : frontOf(f),
        r: rand3(seed, f.x, f.y, f.deck + 40),
      };
    });
  movers.set(plan, { seed, list });
  return list;
}

/** What a draw needs: where, how big, the time in seconds, the ship's seed. */
interface At {
  ctx: Ctx;
  m: Mover;
  x: number;
  y: number;
  S: number;
  t: number;
  seed: number;
  mo: Motion;
}

/** Draw everything moving aboard. `now` is real milliseconds (0 holds it still). */
export function drawMotion(ctx: Ctx, plan: Plan, layout: DeckLayout, s: GameState, now: number): void {
  const mo = motionOf(s);
  const seed = seedOf(s.ship.name);
  const S = layout.scale;
  const t = now / 1000;
  ctx.save();
  for (const m of moversOf(plan, s.ship.name)) {
    const o = layout.origins[m.f.deck]!;
    DRAW[m.f.kind]!({ ctx, m, x: o.x + m.f.x * S, y: o.y + m.f.y * S, S, t, seed, mo });
  }
  ctx.restore();
  flicker(ctx, plan, layout, t, seed, mo.power);
}

// Helpers.

function disc(ctx: Ctx, x: number, y: number, r: number, fill: string): void {
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.arc(x, y, Math.max(0.5, r), 0, Math.PI * 2);
  ctx.fill();
}

function glow(ctx: Ctx, x: number, y: number, r: number, rgb: string, alpha: number): void {
  if (alpha <= 0.01) return;
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${rgb}, ${Math.min(1, alpha)})`);
  g.addColorStop(1, `rgba(${rgb}, 0)`);
  ctx.fillStyle = g;
  ctx.fillRect(x - r, y - r, r * 2, r * 2);
}

function stroke(ctx: Ctx, x0: number, y0: number, x1: number, y1: number, colour: string, width: number): void {
  ctx.strokeStyle = colour;
  ctx.lineWidth = Math.max(1, width);
  ctx.beginPath();
  ctx.moveTo(x0, y0);
  ctx.lineTo(x1, y1);
  ctx.stroke();
}

/** A step function of time for one light: true while it is lit. */
function lit(t: number, seed: number, a: number, b: number, salt: number): boolean {
  const kind = rand3(seed, a, b, salt);
  if (kind < 0.45) return true; // steady
  if (kind < 0.8) {
    // Blinking at its own rate and phase.
    const period = 0.6 + rand3(seed, a, b, salt + 1) * 1.8;
    const phase = rand3(seed, a, b, salt + 2);
    return (t / period + phase) % 1 < 0.55;
  }
  // Busy: a fresh coin every eighth of a second.
  return rand3(seed, a * 31 + b, Math.floor(t * 8), salt + 3) < 0.6;
}

/** A small light: dark when off, a halo when on; a brown-out drops it at random, no power keeps it dark. */
function light(at: At, x: number, y: number, on: boolean, rgb: string, salt: number): void {
  const { ctx, S, mo } = at;
  const flick = mo.power < 0.85 && rand3(at.seed, salt, Math.floor(at.t * 10), 177) > mo.power;
  if (!on || mo.power <= 0 || flick) {
    disc(ctx, x, y, S * 0.05, '#1c211e');
    return;
  }
  glow(ctx, x, y, S * 0.16, rgb, 0.35);
}

/** The light's colour as fixtures.ts drew it still: green mostly, amber, red, or a dead one (null). */
function colourOf(v: number, steady: [number, number, number]): string | null {
  return v < steady[0] ? null : v < steady[1] ? '240, 164, 58' : v < steady[2] ? '217, 80, 63' : '159, 208, 138';
}

/** Draw in the fixture's own frame, turned so its front is down (as fixtures.ts `turned`). */
function turned(at: At, fn: (w: number, h: number) => void): void {
  const { ctx, m, S } = at;
  const side = m.front === 'e' || m.front === 'w';
  ctx.save();
  ctx.translate(at.x + (m.w * S) / 2, at.y + (m.h * S) / 2);
  ctx.rotate(ANGLE[m.front]);
  fn((side ? m.h : m.w) * S, (side ? m.w : m.h) * S);
  ctx.restore();
}

/** A fan's blades turning: `spokes` lines through the hub at `angle`, blurred by speed. */
function fan(ctx: Ctx, x: number, y: number, r: number, spokes: number, angle: number, speed: number, colour: string, width: number, through: boolean): void {
  const trails = speed > 0.4 ? 3 : 1;
  for (let k = 0; k < trails; k++) {
    ctx.globalAlpha = k === 0 ? 1 : 0.3 / k;
    for (let i = 0; i < spokes; i++) {
      const a = angle - k * 0.18 + (i * Math.PI * (through ? 1 : 2)) / spokes;
      stroke(ctx, through ? x - Math.cos(a) * r : x, through ? y - Math.sin(a) * r : y, x + Math.cos(a) * r, y + Math.sin(a) * r, colour, width);
    }
  }
  ctx.globalAlpha = 1;
}

/** The centre of a fixture's blocked squares, and the smaller side of them, in pixels. */
function blockedCentre(at: At): { cx: number; cy: number; side: number } {
  const b = at.m.cells.filter((c) => c.blocks);
  const xs = b.map((c) => c.x);
  const ys = b.map((c) => c.y);
  const x0 = Math.min(...xs);
  const y0 = Math.min(...ys);
  const x1 = Math.max(...xs) + 1;
  const y1 = Math.max(...ys) + 1;
  return { cx: at.x + ((x0 + x1) / 2) * at.S, cy: at.y + ((y0 + y1) / 2) * at.S, side: Math.min(x1 - x0, y1 - y0) * at.S };
}

/** A console's lights by its seats and a scan line rolling down its screens (fixtures.ts `consolePanel`). */
function consoleLights(at: At): void {
  const { ctx, m, S, t } = at;
  const [fx, fy] = DIR[m.front];
  for (const c of m.cells) {
    if (!c.blocks) continue;
    const cx = at.x + (c.x + 0.5) * S;
    const cy = at.y + (c.y + 0.5) * S;
    const lx = cx - fx * S * 0.3;
    const ly = cy - fy * S * 0.3;
    for (let k = -1; k <= 1; k++) {
      const v = rand3(at.seed, c.x * 7 + k, c.y, 71);
      const rgb = v < 0.6 ? '159, 208, 138' : v < 0.85 ? '240, 164, 58' : null;
      if (!rgb) continue;
      light(at, lx + (fx === 0 ? k * S * 0.22 : 0), ly + (fx === 0 ? 0 : k * S * 0.22), lit(t, at.seed, c.x * 7 + k + m.f.deck * 50, c.y, 300), rgb, c.x * 13 + k);
    }
    if (at.mo.power <= 0) continue;
    // The screen: a faint bar rolling across it.
    const sx = cx + fx * S * 0.12;
    const sy = cy + fy * S * 0.12;
    const sw = fx === 0 ? S * 0.66 : S * 0.3;
    const sh = fx === 0 ? S * 0.3 : S * 0.66;
    const p = (t * 0.35 + rand3(at.seed, c.x, c.y, 301)) % 1;
    ctx.fillStyle = 'rgba(200, 255, 190, 0.16)';
    if (fx === 0) ctx.fillRect(sx - sw / 2 + 1, sy - sh / 2 + 1 + p * (sh - 3), sw - 2, Math.max(1, S * 0.04));
    else ctx.fillRect(sx - sw / 2 + 1 + p * (sw - 3), sy - sh / 2 + 1, Math.max(1, S * 0.04), sh - 2);
  }
}

/** The flame out of one bell: its length by the burn, hot and blue on an overburn, gappy when the drive is rough. */
function plume(at: At): void {
  const { ctx, S, t, mo } = at;
  const idle = mo.manoeuvre ? 0.12 : 0;
  const p = Math.max(mo.burn, idle);
  if (p <= 0) return;
  const salt = at.m.f.x * 7 + at.m.f.y;
  // A rough drive misses: whole moments with the flame cut short.
  const miss = rand3(at.seed, salt, Math.floor(t * 11), 410) < mo.rough * 0.35;
  const flicker = 0.9 + 0.07 * Math.sin(t * 23 + salt) + 0.05 * Math.sin(t * 37.3 + salt * 2);
  const len = S * (0.6 + 2.4 * p) * (mo.overburn ? 1.35 : 1) * flicker * (miss ? 0.35 : 1);
  const outer = mo.overburn ? '130, 170, 255' : '255, 140, 60';
  const inner = mo.overburn ? '235, 245, 255' : '255, 228, 180';
  turned(at, (w, h) => {
    ctx.globalCompositeOperation = 'lighter';
    const y0 = h / 2 - S * 0.05;
    const flame = (half: number, l: number, rgb: string, a: number) => {
      const g = ctx.createLinearGradient(0, y0, 0, y0 + l);
      g.addColorStop(0, `rgba(${rgb}, ${a})`);
      g.addColorStop(1, `rgba(${rgb}, 0)`);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(-half, y0);
      ctx.quadraticCurveTo(-half * 1.05, y0 + l * 0.45, 0, y0 + l);
      ctx.quadraticCurveTo(half * 1.05, y0 + l * 0.45, half, y0);
      ctx.closePath();
      ctx.fill();
    };
    flame(w * 0.44, len, outer, 0.75);
    flame(w * 0.24, len * 0.6, inner, 0.9);
    // Shock diamonds down the core, on a strong burn.
    if (p > 0.5 && !miss) {
      for (let k = 1; k <= 3; k++) {
        const d = y0 + (len * k) / 4.5;
        glow(ctx, 0, d, w * 0.13 * (1 - k * 0.18), inner, 0.45 - k * 0.1);
      }
    }
    glow(ctx, 0, y0, w * 0.55, outer, 0.35 * Math.min(1, p + 0.3));
    // Their light on her stern and on whatever is near: a wide, faint wash.
    glow(ctx, 0, y0 + len * 0.25, S * (2.2 + 2.6 * p), outer, (0.1 + 0.12 * Math.min(1, p)) * (miss ? 0.4 : flicker));
    ctx.globalCompositeOperation = 'source-over';
  });
}

/** Puffs of gas from a thruster: in bursts while manoeuvring, now and then under way to hold her steady. */
function puff(at: At): void {
  const { ctx, m, S, t, mo } = at;
  if (!mo.manoeuvre && mo.burn <= 0) return;
  const [ox, oy] = DIR[m.front];
  m.cells.forEach((c, i) => {
    const salt = m.f.x * 31 + m.f.y * 7 + i;
    const period = mo.manoeuvre ? 1.1 + rand3(at.seed, salt, 0, 420) * 1.4 : 5 + rand3(at.seed, salt, 0, 420) * 7;
    const phase = ((t + rand3(at.seed, salt, 0, 421) * period) % period) / 0.35;
    if (phase >= 1) return;
    const cx = at.x + (c.x + 0.5) * S + ox * S * 0.2;
    const cy = at.y + (c.y + 0.5) * S + oy * S * 0.2;
    const l = S * (0.3 + phase * 0.9);
    const a = 0.7 * (1 - phase);
    const g = ctx.createLinearGradient(cx, cy, cx + ox * l, cy + oy * l);
    g.addColorStop(0, `rgba(230, 240, 255, ${a})`);
    g.addColorStop(1, 'rgba(230, 240, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    const r = S * 0.16;
    ctx.moveTo(cx - oy * r, cy - ox * r);
    ctx.lineTo(cx + ox * l - oy * r * 2.2, cy + oy * l - ox * r * 2.2);
    ctx.lineTo(cx + ox * l + oy * r * 2.2, cy + oy * l + ox * r * 2.2);
    ctx.lineTo(cx + oy * r, cy + ox * r);
    ctx.closePath();
    ctx.fill();
  });
}

const DRAW: Partial<Record<FixtureData['kind'], (at: At) => void>> = {
  helm: consoleLights,
  console: consoleLights,
  sensorRack: (at) => {
    const { m, S, t } = at;
    for (const c of m.cells) {
      if (!c.blocks) continue;
      for (let k = 0; k < 4; k++) {
        const salt = c.x * 10 + k + c.y * 3;
        const y = at.y + c.y * S + S * (0.2 + k * 0.18) + S * 0.05;
        const x0 = at.x + c.x * S + S * 0.2;
        const x1 = at.x + (c.x + 1) * S - S * 0.2;
        for (let i = 0; i < 3; i++) {
          const rgb = colourOf(rand3(at.seed, i, salt, 70), [0.08, 0.3, 0.38]);
          if (!rgb) continue;
          // Busy with a contact on the scope: a chase down the rack.
          const on = at.mo.busy ? (Math.floor(t * 9) + k + i) % 4 !== 0 : lit(t, at.seed, i + m.f.deck * 50, salt, 310);
          light(at, x0 + ((x1 - x0) * (i + 0.5)) / 3, y, on, rgb, salt * 3 + i);
        }
      }
    }
  },
  board: (at) =>
    turned(at, (w, h) => {
      const { ctx, S, t, mo } = at;
      const n = Math.max(3, Math.round(w / S) * 3);
      // Gauges reading the plant: the needles sit on their value and shiver with the drive.
      const reads = [mo.drive, mo.power, mo.reactor, mo.fans];
      for (let i = 0; i < n; i++) {
        const x = -w / 2 + (w * (i + 0.5)) / n;
        const y = -h / 2 + S * 0.18;
        disc(ctx, x, y, S * 0.09, '#d8d0b8');
        const v = reads[i % reads.length]! + mo.drive * 0.04 * Math.sin(t * 17 + i * 3);
        // From straight up, clockwise: empty at -135 degrees, full at +135.
        const a = Math.PI * (-0.75 + 1.5 * Math.max(0, Math.min(1, v)));
        stroke(ctx, x, y, x + Math.sin(a) * S * 0.08, y - Math.cos(a) * S * 0.08, '#222', 1);
      }
    }),
  scrubber: (at) => {
    const { ctx, m, S, t, mo } = at;
    if (mo.fans <= 0) return;
    const spin = t * (2 + 8 * mo.fans);
    m.cells
      .filter((c) => c.blocks)
      .forEach((c, i) => {
        if (i % 2 !== 0) return;
        const cx = at.x + (c.x + 0.5) * S;
        const cy = at.y + (c.y + 0.5) * S;
        disc(ctx, cx, cy, S * 0.36, '#2d3230');
        fan(ctx, cx, cy, S * 0.32, 4, (i * Math.PI) / 4 + m.r + spin, mo.fans, '#7d847f', S * 0.05, true);
        disc(ctx, cx, cy, S * 0.08, '#555');
      });
  },
  airPlant: (at) => {
    const { ctx, m, S, t, mo } = at;
    if (mo.fans <= 0) return;
    const cx = at.x + (m.w * S) / 2;
    const cy = at.y + (m.h * S) / 2;
    disc(ctx, cx, cy, Math.min(m.w, m.h) * S * 0.4, '#2f3430');
    fan(ctx, cx, cy, S * 0.36, 6, m.r + t * (1.5 + 6 * mo.fans), mo.fans, '#8a918a', S * 0.06, false);
    stroke(ctx, at.x + S * 0.1, at.y + S * 0.2, at.x + m.w * S - S * 0.1, at.y + S * 0.2, '#7a6a4a', S * 0.08);
  },
  reactor: (at) => {
    // No glowing core (ships.md steers clear of one): a ring of status lamps on the flange, steady while she is
    // well, one going out now and then when she is weak or faulted. The port stays the dull one drawn still.
    const { t, mo } = at;
    if (mo.reactor <= 0) return;
    const { cx, cy, side } = blockedCentre(at);
    const r = side * 0.42;
    for (let k = 0; k < 3; k++) {
      const a = -Math.PI * 0.75 + k * 0.28;
      const out = mo.stutter && rand3(at.seed, k, Math.floor(t * 6), 430) < 0.35;
      light(at, cx + Math.cos(a) * r * 0.62, cy + Math.sin(a) * r * 0.62, !out && lit(t, at.seed, k, 0, 431), k === 2 ? '240, 164, 58' : '159, 208, 138', 430 + k);
    }
  },
  drive: (at) => {
    const { ctx, m, S, t, mo } = at;
    if (mo.drive <= 0) return;
    const w = m.w * S - S * 0.2;
    const h = m.h * S - S * 0.2;
    // The drum: its bolts turning with the thrust, shuddering harder on a hard burn or a rough drive. No glowing
    // core (ships.md).
    const shake = S * 0.03 * (mo.drive + mo.rough) * (mo.overburn ? 2 : 1);
    const cx = at.x + (m.w * S) / 2 + Math.sin(t * 61) * shake;
    const cy = at.y + (m.h * S) / 2 + Math.cos(t * 53) * shake;
    const R = Math.min(w, h);
    disc(ctx, cx, cy, R * 0.34, P.MACHINE);
    const spin = t * (0.8 + 3 * mo.drive);
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4 + spin;
      disc(ctx, cx + Math.cos(a) * R * 0.3, cy + Math.sin(a) * R * 0.3, S * 0.04, '#999');
    }
    disc(ctx, cx, cy, R * 0.2, '#262826');
  },
  radiator: (at) => {
    const { ctx, m, S, t, mo } = at;
    const heat = Math.max(mo.drive, mo.reactor * 0.2);
    const x0 = at.x + S * 0.1;
    const y0 = at.y + S * 0.1;
    const w = m.w * S - S * 0.2;
    const h = m.h * S - S * 0.2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();
    glow(ctx, x0 + w / 2, y0 + h / 2, Math.max(w, h) * 0.6, '200, 90, 40', heat * (0.22 + 0.06 * Math.sin(t * 0.8)));
    ctx.restore();
  },
  thruster: puff,
  bell: plume,
  liftEngine: (at) => {
    const { ctx, m, S, t, mo } = at;
    if (!mo.manoeuvre) return;
    const cx = at.x + (m.w * S) / 2;
    const cy = at.y + (m.h * S) / 2;
    const r = Math.min(m.w, m.h) * S * 0.42;
    disc(ctx, cx, cy, r * 0.9, '#191b1c');
    glow(ctx, cx, cy, r, '255, 180, 110', 0.22 + 0.05 * Math.sin(t * 13));
    fan(ctx, cx, cy, r * 0.85, 7, m.r * 2 + t * 14, 1, '#4a4e50', S * 0.1, false);
    disc(ctx, cx, cy, r * 0.2, '#5a5e60');
  },
  beacon: (at) => {
    const { m, S, t } = at;
    const c = m.cells[0]!;
    const cx = at.x + (c.x + 0.5) * S;
    const cy = at.y + (c.y + 0.5) * S;
    const p = (t + m.r * 1.5) % 1.5;
    if (p < 0.14 && at.mo.power > 0) {
      glow(at.ctx, cx, cy, S * 1.1, '255, 90, 60', 0.75);
      disc(at.ctx, cx, cy, S * 0.09, '#ffd0b0');
    }
  },
  commsMast: (at) => {
    const { m, S, t } = at;
    const c = m.cells[0]!;
    const [ox, oy] = DIR[m.front];
    const x = at.x + (c.x + 0.5) * S + ox * S * 0.45;
    const y = at.y + (c.y + 0.5) * S + oy * S * 0.45;
    light(at, x, y, (t * 0.5 + m.r) % 1 < 0.5, '208, 80, 64', 7);
  },
  sensorMast: (at) => {
    const { m, S, t } = at;
    const c = m.cells[0]!;
    const [ox, oy] = DIR[m.front];
    const x = at.x + (c.x + 0.5) * S + ox * S * 0.1;
    const y = at.y + (c.y + 0.5) * S + oy * S * 0.1;
    // A ping off the dish: often with a contact on the scope, slow otherwise.
    const period = at.mo.busy ? 0.8 : 3;
    const p = ((t + m.r * period) % period) / period;
    if (at.mo.power > 0 && p < 0.25) glow(at.ctx, x, y, S * (0.2 + p * 2), '150, 220, 160', 0.5 * (1 - p * 4));
  },
  collar: (at) => {
    const { m, S, t, mo } = at;
    if (!mo.docked && !mo.manoeuvre) return;
    const cx = at.x + (m.w * S) / 2;
    const cy = at.y + (m.h * S) / 2;
    const r = Math.max(m.w, m.h) * S * 0.36;
    // Made fast: the lights round the collar steady green. Casting off or coming in: amber, chasing round.
    for (let k = 0; k < 8; k++) {
      const a = (k * Math.PI) / 4;
      const on = mo.docked || (((Math.floor(t * 8) - k) % 8) + 8) % 8 === 0;
      light(at, cx + Math.cos(a) * r, cy + Math.sin(a) * r, on, mo.docked ? '159, 208, 138' : '240, 164, 58', 500 + k);
    }
  },
};

/**
 * The stars going by while she makes way (SPEC 18.1): three depths of stars streaming aft (down the screen: every
 * ship's bells point down), faster on a harder burn. The distance is integrated frame to frame, so a change of
 * burn speeds them up smoothly instead of jumping. In port, hove to, or adrift the still layer's dust stands in.
 */
export function createStarfield(): (ctx: Ctx, layout: DeckLayout, seed: number, now: number, speed: number, look?: SkyLook) => void {
  let last = -1;
  let gone = 0;
  let pace = 0;
  let far: HTMLCanvasElement | null = null;
  let farKey = '';
  return (ctx, layout, seed, now, speed, look) => {
    const dt = last < 0 || now === 0 ? 0 : Math.min(0.1, (now - last) / 1000);
    last = now;
    pace += (speed - pace) * Math.min(1, dt * 1.5);
    gone += dt * pace;
    // Her surroundings: laid out in the frame behind the decks, so they pan and zoom with her (SPEC 18.2).
    const back = layout.back;
    const W = back.w;
    const H = back.h;
    // The far sky stands still behind the stars going by: painted once a window, a ship, and a view.
    const dpr = ctx.getTransform().a;
    const key = `${layout.width}x${layout.height}@${dpr}/${seed}/${back.k}/${back.x},${back.y}`;
    if (key !== farKey && typeof document !== 'undefined') {
      farKey = key;
      far ??= document.createElement('canvas');
      far.width = Math.round(layout.width * dpr);
      far.height = Math.round(layout.height * dpr);
      const fc = far.getContext('2d')!;
      fc.setTransform(dpr * back.k, 0, 0, dpr * back.k, dpr * back.x, dpr * back.y);
      drawDeepSky(fc, W, H, seed);
    }
    if (far) ctx.drawImage(far, 0, 0, layout.width, layout.height);
    else {
      ctx.fillStyle = P.SPACE;
      ctx.fillRect(0, 0, layout.width, layout.height);
    }
    inBack(ctx, back, () => {
      // The sky she is in (SPEC 5.10.6): the near star's light from off the bow, a nebula's glow, a dark cloud's dimming.
      if (look?.star) {
        const g = ctx.createRadialGradient(W * 0.1, -H * 0.1, 0, W * 0.1, -H * 0.1, Math.max(W, H) * 0.9);
        g.addColorStop(0, `rgba(${look.star}, ${look.starlight})`);
        g.addColorStop(1, `rgba(${look.star}, 0)`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      if (look?.tint) {
        const g = ctx.createRadialGradient(W * 0.75, H * 0.6, 0, W * 0.75, H * 0.6, Math.max(W, H) * 0.8);
        g.addColorStop(0, `rgba(${look.tint}, ${0.4 * look.strength})`);
        g.addColorStop(0.6, `rgba(${look.tint}, ${0.2 * look.strength})`);
        g.addColorStop(1, `rgba(${look.tint}, ${0.08 * look.strength})`);
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, W, H);
      }
      const seen = 1 - 0.8 * (look?.dim ?? 0);
      const n = Math.floor(((W * H) / 7000) * seen);
      for (let i = 0; i < n; i++) {
        const depth = rand3(seed, i, 1, 5);
        const near = depth < 0.15 ? 3 : depth < 0.45 ? 2 : 1;
        const v = near * near * 60;
        const x = rand3(seed, i, 1, 1) * W;
        const y = (((rand3(seed, i, 1, 2) * H + gone * v) % H) + H) % H;
        const r = near === 3 ? 1.3 : near === 2 ? 0.9 : 0.6;
        const streak = Math.min(18, pace * v * 0.04);
        ctx.globalAlpha = (0.25 + near * 0.2) * seen;
        ctx.fillStyle = near === 3 ? (look?.tint && i % 3 === 0 ? `rgb(${look.tint})` : '#dfe6f2') : P.SPACE_DUST;
        ctx.fillRect(x, y - streak, r, r + streak);
      }
      ctx.globalAlpha = 1;
    });
  };
}
