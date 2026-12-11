// What happens in the air (SPEC 19.1, 10.1, 11.1, 11.8): the ray's beam when a trial fires, sparks at the workbench
// while the fever runs with the scientist at it, and dust where the test chamber gave way. Each from the state: the
// beam from the last trial's `firedAt` (none when the line says the device did not fire), in its core's colour; the
// sparks from the bench's work and `scientist.at`; the dust from `incidentAt` and the opened side of the chamber.
// Timed in ticks, so a still frame and any speed show the same moment; idle flicker held when `frame.still` is set.

import { CELL } from '../content/cells.ts';
import type { GameState } from '../sim/state.ts';
import { fixtureAt, kindAt } from '../sim/world.ts';
import { coreColour, mountAim } from './bodies/device.ts';
import { benchTip } from './bodies/human.ts';
import { stroke } from './bodies/pen.ts';
import { drawnSize } from './bodies/size.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { grain } from './rooms.ts';

type Ctx = CanvasRenderingContext2D;

/** The beam shows for this many ticks after the trial fires (a second at 1×) *(tuning)*. */
const BEAM_TICKS = 20;
/** Dust hangs where the chamber gave way for this many ticks (two game hours) *(tuning)*. */
const DUST_TICKS = 600;

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** The ray's beam from the mount's muzzle to the subject: a glow, a white core, rings travelling along it, a burst. */
function beam(c: Ctx, s: GameState, frame: Frame, px: number): void {
  const trial = s.hook.trials.at(-1);
  if (!trial) return;
  const age = s.tick - 1 - trial.firedAt + (frame.still ? 0 : frame.alpha);
  if (age < 0 || age >= BEAM_TICKS) return;
  const line = s.known.lines.find((l) => l.trial === trial.n && l.tick === trial.firedAt);
  if (line?.phrases.some((ph) => ph.key === 'hook.flaw.misfire.line')) return;
  const device = s.hook.devices.find((d) => d.n === trial.device);
  const aim = mountAim(s);
  if (!device || !aim) return;
  const to = aim.target;
  const from = aim.muzzle;
  const colour = coreColour(device.core);
  // Full at once, fading over its last half.
  const k = age < BEAM_TICKS / 2 ? 1 : 1 - (age - BEAM_TICKS / 2) / (BEAM_TICKS / 2);
  const t = frame.still ? 0 : frame.now / 1000;
  // Painted over, not added: a light colour added to white tile would wash out to white.
  stroke(c, [from.x, from.y, to.x, to.y], rgba(colour, 0.3 * k), 0.34);
  stroke(c, [from.x, from.y, to.x, to.y], rgba(colour, 0.85 * k), 0.13);
  stroke(c, [from.x, from.y, to.x, to.y], `rgba(255, 255, 250, ${0.9 * k})`, Math.max(px, 0.04));
  // Rings along it, travelling out from the muzzle: the ray's shape, so the beam is told by more than its colour.
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const a = Math.atan2(dy, dx);
  c.strokeStyle = `rgba(255, 255, 250, ${0.8 * k})`;
  c.lineWidth = Math.max(px, 0.025);
  for (let i = 0; i < 4; i++) {
    const v = (i / 4 + age * 0.08 + t * 0.6) % 1;
    c.beginPath();
    c.ellipse(from.x + dx * v, from.y + dy * v, 0.05, 0.12 + 0.06 * v, a, 0, Math.PI * 2);
    c.stroke();
  }
  // A burst where it lands.
  const g = c.createRadialGradient(to.x, to.y, 0, to.x, to.y, 0.6);
  g.addColorStop(0, rgba(colour, 0.8 * k));
  g.addColorStop(1, rgba(colour, 0));
  c.fillStyle = g;
  c.fillRect(to.x - 0.6, to.y - 0.6, 1.2, 1.2);
  for (let i = 0; i < 8; i++) {
    const r = 0.2 + 0.12 * grain(i, trial.n, 61);
    const ang = (i / 8) * Math.PI * 2 + grain(i, trial.n, 62);
    stroke(c, [to.x + Math.cos(ang) * r * 0.5, to.y + Math.sin(ang) * r * 0.5, to.x + Math.cos(ang) * r, to.y + Math.sin(ang) * r], `rgba(255, 255, 240, ${0.8 * k})`, Math.max(px, 0.02));
  }
}

/** Sparks off the soldering iron at the workbench while the fever runs and the scientist is there. */
function sparks(c: Ctx, s: GameState, frame: Frame, px: number): void {
  const work = s.hook.bench;
  const at = s.scientist.at === null ? null : s.fixtures[s.scientist.at];
  if (!work || work.job !== 'fever' || at?.kind !== 'workbench') return;
  const b = s.bodies[s.scientist.body];
  if (!b) return;
  const h = drawnSize(b.species, b.mass).h;
  const facing = at.x + at.w / 2 >= b.x / 1000 ? 1 : -1;
  const tip = benchTip(h);
  const x = b.x / 1000 + tip.x * facing;
  const y = b.y / 1000 + tip.y;
  // A new spray every tenth of a second; a still frame holds one.
  const burst = frame.still ? 3 : Math.floor(frame.now / 100);
  c.globalCompositeOperation = 'lighter';
  const g = c.createRadialGradient(x, y, 0, x, y, 0.25);
  g.addColorStop(0, 'rgba(255, 235, 170, 0.8)');
  g.addColorStop(1, 'rgba(255, 200, 120, 0)');
  c.fillStyle = g;
  c.fillRect(x - 0.25, y - 0.25, 0.5, 0.5);
  c.globalCompositeOperation = 'source-over';
  for (let i = 0; i < 9; i++) {
    const ang = -Math.PI * (0.1 + 0.8 * grain(i, burst, 71));
    const r = 0.1 + 0.28 * grain(i, burst, 72);
    const ex = x + Math.cos(ang) * r;
    const ey = y + Math.sin(ang) * r + r * r * 0.8;
    stroke(c, [x + Math.cos(ang) * r * 0.4, y + Math.sin(ang) * r * 0.4, ex, ey], i % 3 === 0 ? '#fff6d8' : '#ffc94a', Math.max(px, 0.02));
  }
}

/** Dust where the chamber gave way: puffs rolling out of the breach and settling, and chips falling. */
function dust(c: Ctx, s: GameState, frame: Frame, px: number): void {
  if (s.incidentAt <= 0) return;
  const age = s.tick - s.incidentAt + (frame.still ? 0 : frame.alpha);
  if (age < 0 || age >= DUST_TICKS) return;
  const room = s.rooms.find((r) => r.kind === 'chamber');
  if (!room) return;
  // The breach: the side of the chamber whose wall cells at its rows are open now, but the door's.
  let side: { x: number; dir: number } | null = null;
  for (const [x, dir] of [[room.x - 1, -1], [room.x + room.w, 1]] as const) {
    let open = true;
    for (let y = room.y; y < room.y + room.h; y++) {
      const k = kindAt(s.world, x, y);
      if ((k !== CELL.air && k !== CELL.rubble) || fixtureAt(s, x, y)?.kind === 'door') open = false;
    }
    if (open) side = { x, dir };
  }
  if (!side) return;
  const fade = 1 - age / DUST_TICKS;
  const cx = side.x + 0.5;
  const floor = room.y + room.h;
  for (let i = 0; i < 18; i++) {
    const v = grain(i, s.incidentAt, 81);
    const spread = Math.min(1, age / 120);
    const x = cx + side.dir * (0.2 + spread * (0.4 + 2.2 * v)) + (grain(i, s.incidentAt, 82) - 0.5) * 1.2;
    const y = floor - 0.25 - grain(i, s.incidentAt, 83) * room.h * (1 - spread * 0.5);
    const r = 0.25 + 0.35 * grain(i, s.incidentAt, 84) + spread * 0.3;
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    const a = 0.55 * fade * (0.6 + 0.4 * grain(i, s.incidentAt, 85));
    g.addColorStop(0, `rgba(188, 172, 150, ${a})`);
    g.addColorStop(1, 'rgba(188, 172, 150, 0)');
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // Chips thrown out in the first moments, falling to the floor.
  if (age < 40) {
    for (let i = 0; i < 12; i++) {
      const vx = side.dir * (0.02 + 0.05 * grain(i, s.incidentAt, 86));
      const vy = -0.04 - 0.04 * grain(i, s.incidentAt, 87);
      const x = cx + vx * age;
      const y = Math.min(floor - 0.05, room.y + room.h * grain(i, s.incidentAt, 88) + vy * age + 0.004 * age * age);
      c.fillStyle = '#5b544c';
      c.fillRect(x, y, Math.max(px * 2, 0.06), Math.max(px * 2, 0.05));
    }
  }
}

export function drawEffects(ctx: CanvasRenderingContext2D, s: GameState, view: View, screen: Screen, frame: Frame): void {
  const S = view.ppc;
  const o = cellToScreen(view, screen, 0, 0);
  ctx.save();
  ctx.translate(o.x, o.y);
  ctx.scale(S, S);
  beam(ctx, s, frame, 1 / S);
  sparks(ctx, s, frame, 1 / S);
  dust(ctx, s, frame, 1 / S);
  ctx.restore();
}
