// What happens in the air (SPEC 19.1, 10.1, 10.6, 11.1, 11.8): the ray's beam when a trial fires in the chamber and
// when the device in hand fires (one from each barrel), an emitter's pulses, a cell seen changing as a ray changes
// it, sparks at the workbench while the fever runs with the scientist at it, and dust where the test chamber gave
// way. Each from the state: the chamber's beam from its last trial's `firedAt` (none when the line says the device
// did not fire); the hand's from `hook.beam` (kept only when it fired), from each barrel's mouth in the hand to what
// it struck; both in the core's colour. A pulse from `hook.pulses`: rings from the emitter's dish, never sized by
// what it reached. A changed cell from `hook.changed`: what it is now, never what did it. The sparks from the
// bench's work and `scientist.at`; the dust from `incidentAt` and the opened side of the chamber. Timed in ticks, so
// a still frame and any speed show the same moment; idle flicker held when `frame.still` is set.

import { CELL, solidKind } from '../content/cells.ts';
import { feetCell, type Body } from '../sim/body.ts';
import type { Beam } from '../sim/hook/types.ts';
import { chamberRoom } from '../sim/hook/stations.ts';
import type { GameState } from '../sim/state.ts';
import { fixtureAt, fixtureBy, kindAt, type Fixture } from '../sim/world.ts';
import { coreColour, deviceShape, mountAim, restOn, SCALE } from './bodies/device.ts';
import { aimedMuzzles, benchTip, harmLook, headroom } from './bodies/human.ts';
import { stroke } from './bodies/pen.ts';
import { drawnSize } from './bodies/size.ts';
import { cellToScreen, type Screen, type View } from './camera.ts';
import type { Frame } from './draw.ts';
import { grain } from './rooms.ts';

type Ctx = CanvasRenderingContext2D;

/** The beam shows for this many ticks after the trial fires (a second at 1×) *(tuning)*. */
export const BEAM_TICKS = 20;
/** A changed cell is seen changing for this many ticks (a second and a half at 1×): full for a third, then fading *(tuning)*. */
export const CHANGE_TICKS = 30;
/** A pulse shows for this many ticks after it went off (a second at 1×) *(tuning)*. */
const PULSE_TICKS = 20;
/** How far a pulse's rings swell, in cells: the same for every pulse, never the reach. */
const PULSE_SPREAD = 1.2;
/** Dust hangs where the chamber gave way for this many ticks (two game hours) *(tuning)*. */
const DUST_TICKS = 600;

function rgba(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}

/** Ticks since something happened in the tick `at` (the sim stamps an event with the tick it is stepping). */
export function ageOf(s: GameState, at: number, frame: Frame): number {
  return s.tick - 1 - at + (frame.still ? 0 : frame.alpha);
}

/** The chamber's beam from the mount's muzzle to the subject. */
function beam(c: Ctx, s: GameState, frame: Frame, px: number): void {
  // The chamber's last trial: a use from the hand has no mount to draw the beam from.
  let trial = null;
  for (const t of s.hook.trials) if (t.from === 'chamber') trial = t;
  if (!trial) return;
  const age = ageOf(s, trial.firedAt, frame);
  if (age < 0 || age >= BEAM_TICKS) return;
  const line = s.known.lines.find((l) => l.trial === trial.n && l.tick === trial.firedAt);
  if (line?.phrases.some((ph) => ph.key === 'hook.flaw.misfire.line')) return;
  const device = s.hook.devices.find((d) => d.n === trial.device);
  const aim = device && mountAim(s, device);
  if (!device || !aim) return;
  for (const m of aim.muzzles) paintBeam(c, m, aim.target, coreColour(device.core), age, trial.n, frame, px);
}

/** The body the hand's beam struck: the lowest id whose feet are in the cell it stopped at, but the one firing or the one in hand. */
function struck(s: GameState, beam: Beam): Body | null {
  return s.bodies.find((b) => b.id !== s.scientist.body && b.place !== 'carried' && !b.unseen && feetCell(b).x === beam.to.x && feetCell(b).y === beam.to.y) ?? null;
}

/**
 * Where the hand's beams run, in cells: their far end (the middle of the body struck; the face of the cell it
 * stopped at, toward the hand; or, turned on the figure itself, its chest) and, if the figure that fired still
 * stands where it fired, standing, the aim from its near shoulder and each barrel's mouth (one beam a barrel, all
 * to the one far end); else one from the hand's cell.
 */
export function handBeamLine(s: GameState, beam: Beam): { from: { x: number; y: number }[]; to: { x: number; y: number }; aim: number | 'self' | null; facing: -1 | 1 } {
  const me = s.bodies[s.scientist.body]!;
  const h = drawnSize(me.species, me.mass).h;
  const mx = me.x / 1000;
  const my = me.y / 1000;
  const self = beam.from.x === beam.to.x && beam.from.y === beam.to.y;
  const fromCell = { x: beam.from.x + 0.5, y: beam.from.y + 0.5 };
  let to: { x: number; y: number };
  const hit = self ? null : struck(s, beam);
  if (self) to = { x: mx, y: my - h * 0.62 };
  else if (hit) to = { x: hit.x / 1000, y: hit.y / 1000 - drawnSize(hit.species, hit.mass).h / 2 };
  else {
    // The face of the struck cell toward the hand: the line from the hand's cell to its middle, where it enters.
    const cx = beam.to.x + 0.5;
    const cy = beam.to.y + 0.5;
    const dx = cx - fromCell.x;
    const dy = cy - fromCell.y;
    const t = Math.min(dx === 0 ? Infinity : 0.5 / Math.abs(dx), dy === 0 ? Infinity : 0.5 / Math.abs(dy), 1);
    to = { x: cx - dx * t, y: cy - dy * t };
  }
  const standing = me.species === 'human' && Math.floor(mx) === beam.from.x && (me.motion === 'still' || me.motion === 'walk') && !me.crawl;
  const device = s.hook.devices.find((d) => d.n === beam.device);
  if (!standing || !device) return { from: [fromCell], to, aim: null, facing: me.facing };
  const facing: -1 | 1 = self || Math.abs(to.x - mx) < 1e-6 ? me.facing : to.x > mx ? 1 : -1;
  const look = harmLook(me);
  const aim = self ? 'self' : Math.atan2(to.y - (my - h * 0.82), Math.abs(to.x - mx));
  const from = aimedMuzzles(h, aim, look, device).map((m) => ({ x: mx + m.x * facing, y: my + m.y }));
  return { from, to, aim, facing };
}

/** The beam of the device in hand, from its muzzle to what it struck. */
function handBeam(c: Ctx, s: GameState, frame: Frame, px: number): void {
  const b = s.hook.beam;
  if (!b) return;
  const age = ageOf(s, b.tick, frame);
  if (age < 0 || age >= BEAM_TICKS) return;
  const device = s.hook.devices.find((d) => d.n === b.device);
  if (!device) return;
  const line = handBeamLine(s, b);
  for (const from of line.from) paintBeam(c, from, line.to, coreColour(device.core), age, b.tick, frame, px);
}

/** A beam from `from` to `to`, `age` ticks after it fired: a glow, a white core, rings travelling along it, a burst. */
function paintBeam(c: Ctx, from: { x: number; y: number }, to: { x: number; y: number }, colour: string, age: number, salt: number, frame: Frame, px: number): void {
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
    const r = 0.2 + 0.12 * grain(i, salt, 61);
    const ang = (i / 8) * Math.PI * 2 + grain(i, salt, 62);
    stroke(c, [to.x + Math.cos(ang) * r * 0.5, to.y + Math.sin(ang) * r * 0.5, to.x + Math.cos(ang) * r, to.y + Math.sin(ang) * r], `rgba(255, 255, 240, ${0.8 * k})`, Math.max(px, 0.02));
  }
}

/** Where a pulse leaves: the dish of the device set down in that cell, else the cell's middle. */
function pulseFrom(s: GameState, p: GameState['hook']['pulses'][number]): { x: number; y: number } {
  const d = s.hook.devices.find((x) => x.n === p.device);
  if (d?.where === 'floor' && d.at?.x === p.x && d.at.y === p.y) {
    const dish = deviceShape(d.build, SCALE.floor, true).dish;
    const at = restOn(d.build, SCALE.floor);
    if (dish) return { x: p.x + 0.5 + at.x + dish.x, y: p.y + 1 + at.y + dish.y };
  }
  return { x: p.x + 0.5, y: p.y + 0.5 };
}

/**
 * An emitter's pulses (`hook.pulses`): a flash at its dish and three rings in its core's colour swelling out from it
 * and fading, painted as the beam is. Every pulse the same, whatever it did, and spread the same way whatever it
 * reached.
 */
function pulses(c: Ctx, s: GameState, frame: Frame, px: number): void {
  for (const p of s.hook.pulses) {
    const age = ageOf(s, p.tick, frame);
    if (age < 0 || age >= PULSE_TICKS) continue;
    const colour = coreColour(s.hook.devices.find((d) => d.n === p.device)?.core ?? '');
    const at = pulseFrom(s, p);
    const k = age < PULSE_TICKS / 2 ? 1 : 1 - (age - PULSE_TICKS / 2) / (PULSE_TICKS / 2);
    const g = c.createRadialGradient(at.x, at.y, 0, at.x, at.y, 0.35);
    g.addColorStop(0, rgba(colour, 0.8 * k));
    g.addColorStop(1, rgba(colour, 0));
    c.fillStyle = g;
    c.fillRect(at.x - 0.35, at.y - 0.35, 0.7, 0.7);
    for (let i = 0; i < 3; i++) {
      const r = PULSE_SPREAD * (age / PULSE_TICKS) + 0.08 - i * 0.18;
      if (r <= 0) continue;
      for (const [col, w] of [[rgba(colour, 0.3 * k), 0.14], [rgba(colour, 0.85 * k), 0.06], [`rgba(255, 255, 250, ${0.9 * k})`, Math.max(px, 0.02)]] as const) {
        c.beginPath();
        c.arc(at.x, at.y, r, 0, Math.PI * 2);
        c.strokeStyle = col;
        c.lineWidth = w;
        c.stroke();
      }
    }
  }
}

/** How strongly a cell changed at `at` still shows its change: 1, fading after a third of `CHANGE_TICKS`; 0 outside it. */
export function changeShown(s: GameState, at: number, frame: Frame): number {
  const age = ageOf(s, at, frame);
  if (age < 0 || age >= CHANGE_TICKS) return 0;
  const full = CHANGE_TICKS / 3;
  return age < full ? 1 : 1 - (age - full) / (CHANGE_TICKS - full);
}

const DOORS: readonly Fixture['kind'][] = ['door', 'bulkhead', 'hatch'];

/**
 * Cells seen changing (`hook.changed`), by what they are now: one that has become solid (or a door jammed) flashes
 * pale, its outline drawn, grit drawn in to it; one that has opened or crumbled to rubble (or a door freed) puffs
 * dust, chips falling out.
 */
function changes(c: Ctx, s: GameState, frame: Frame, px: number): void {
  for (const ch of s.hook.changed) {
    const k = changeShown(s, ch.tick, frame);
    if (k <= 0) continue;
    const age = ageOf(s, ch.tick, frame);
    const door = fixtureAt(s, ch.x, ch.y);
    const isDoor = !!door && DOORS.includes(door.kind);
    const r = isDoor ? { x: door.x, y: door.y, w: door.w, h: door.h } : { x: ch.x, y: ch.y, w: 1, h: 1 };
    // Rock crumbled to spoil reads as crumbling, not forming.
    const now = kindAt(s.world, ch.x, ch.y);
    const formed = isDoor ? !!door.stuck : solidKind(now) && now !== CELL.rubble;
    const cx = r.x + r.w / 2;
    const cy = r.y + r.h / 2;
    const salt = ch.x * 31 + ch.y;
    if (formed) {
      c.fillStyle = `rgba(255, 250, 232, ${0.55 * k})`;
      c.fillRect(r.x, r.y, r.w, r.h);
      c.strokeStyle = `rgba(255, 255, 245, ${0.95 * k})`;
      c.lineWidth = Math.max(px * 1.5, 0.05);
      c.strokeRect(r.x + 0.02, r.y + 0.02, r.w - 0.04, r.h - 0.04);
      // Grit drawn in to the cell from round it.
      const v = Math.min(1, age / (CHANGE_TICKS * 0.6));
      for (let i = 0; i < 10; i++) {
        const ang = grain(i, salt, 91) * Math.PI * 2;
        const d = (0.9 + 0.4 * grain(i, salt, 92)) * (1 - v) + 0.2 * v;
        c.fillStyle = `rgba(232, 222, 200, ${0.9 * k})`;
        const size = Math.max(px * 2, 0.06);
        c.fillRect(cx + Math.cos(ang) * d * r.w - size / 2, cy + Math.sin(ang) * d * r.h - size / 2, size, size);
      }
    } else {
      // Dust swelling out of where it was, and chips falling out of it.
      for (let i = 0; i < 6; i++) {
        const ang = grain(i, salt, 93) * Math.PI * 2;
        const d = 0.15 + (0.3 + 0.3 * grain(i, salt, 94)) * Math.min(1, age / 12);
        const x = cx + Math.cos(ang) * d * r.w;
        const y = cy + Math.sin(ang) * d * r.h;
        const rad = 0.25 + 0.2 * grain(i, salt, 95) + age * 0.01;
        const g = c.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, `rgba(196, 182, 160, ${0.6 * k})`);
        g.addColorStop(1, 'rgba(196, 182, 160, 0)');
        c.fillStyle = g;
        c.fillRect(x - rad, y - rad, rad * 2, rad * 2);
      }
      for (let i = 0; i < 8; i++) {
        const x = r.x + r.w * grain(i, salt, 96) + (grain(i, salt, 97) - 0.5) * 0.02 * age;
        const y = r.y + r.h * grain(i, salt, 98) + 0.0015 * age * age;
        c.fillStyle = `rgba(80, 74, 66, ${k})`;
        c.fillRect(x, y, Math.max(px * 2, 0.06), Math.max(px * 2, 0.05));
      }
    }
  }
}

/** Sparks off the soldering iron at the workbench while the fever runs and the scientist is there. */
function sparks(c: Ctx, s: GameState, frame: Frame, px: number): void {
  const work = s.hook.bench;
  const at = fixtureBy(s, s.scientist.at);
  if (!work || work.job !== 'fever' || at?.kind !== 'workbench') return;
  const b = s.bodies[s.scientist.body];
  if (!b) return;
  const h = drawnSize(b.species, b.mass).h;
  const facing = at.x + at.w / 2 >= b.x / 1000 ? 1 : -1;
  const tip = benchTip(h, headroom(b));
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
  const room = chamberRoom(s);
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
  changes(ctx, s, frame, 1 / S);
  beam(ctx, s, frame, 1 / S);
  handBeam(ctx, s, frame, 1 / S);
  pulses(ctx, s, frame, 1 / S);
  sparks(ctx, s, frame, 1 / S);
  dust(ctx, s, frame, 1 / S);
  ctx.restore();
}
