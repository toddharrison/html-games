// A device (SPEC 10.1, 10.6): the one form, the ray. A brass barrel with a glass bulb at its rear holding the core,
// a bakelite grip, the modifiers as bands round the barrel, and a flared emitter with rings. The bulb is its core's
// look's colour (content/looks.ts) and each band its modifier's: what the scientist built it from, never what it
// does. Drawn in the hand, on the workbench, and hung in the chamber's mount, aimed at the subject.

import { CORE_LOOKS, MOD_LOOKS } from '../../content/looks.ts';
import type { Device } from '../../sim/hook/types.ts';
import { chamberRoom } from '../../sim/hook/stations.ts';
import type { GameState } from '../../sim/state.ts';
import { disc, ellipse, stroke, type Ctx, type Pen } from './pen.ts';
import { drawnSize } from './size.ts';

export const BRASS = '#b48d3a';
export const BRASS_LIT = '#e2c56d';
export const BRASS_DARK = '#6e5420';
export const BAKELITE = '#3a2418';

export function coreColour(kind: string): string {
  return CORE_LOOKS.find((l) => l.id === kind)?.colour ?? '#888888';
}

function modColour(kind: string): string {
  return MOD_LOOKS.find((l) => l.id === kind)?.colour ?? '#888888';
}

/** Where the muzzle is from the grip, in lengths of the device. */
export const MUZZLE = { x: 0.78, y: -0.1 };

/**
 * A ray `u` cells long, held at its grip at (0, 0), pointing along +x. `built` (0 to 1) draws only what the fever
 * has put together so far: the bulb first, then the barrel, the grip, the bands, the emitter.
 */
export function drawDevice(c: Ctx, p: Pen, core: string, mods: readonly string[], u: number, built = 1): void {
  const lw = Math.max(p.px, u * 0.03);
  if (u < p.px * 7) {
    // Too small for its parts: a brass stroke and the bulb.
    stroke(c, [-0.25 * u, -0.1 * u, 0.75 * u, -0.1 * u], p.col(BRASS), Math.max(p.px, u * 0.14));
    disc(c, -0.3 * u, -0.1 * u, Math.max(p.px, u * 0.18), p.col(coreColour(core)));
    return;
  }
  if (built > 0.25) {
    // The barrel.
    c.fillStyle = p.col(BRASS);
    c.fillRect(-0.25 * u, -0.17 * u, 0.82 * u, 0.14 * u);
    c.fillStyle = p.col(BRASS_LIT);
    c.fillRect(-0.25 * u, -0.16 * u, 0.82 * u, 0.035 * u);
    c.strokeStyle = p.col(BRASS_DARK);
    c.lineWidth = lw;
    c.strokeRect(-0.25 * u, -0.17 * u, 0.82 * u, 0.14 * u);
  }
  if (built > 0.45) {
    // The grip, raked back.
    c.beginPath();
    c.moveTo(-0.08 * u, -0.04 * u);
    c.lineTo(0.06 * u, -0.04 * u);
    c.lineTo(-0.02 * u, 0.32 * u);
    c.lineTo(-0.16 * u, 0.3 * u);
    c.closePath();
    c.fillStyle = p.col(BAKELITE);
    c.fill();
  }
  if (built > 0.65) {
    mods.forEach((m, i) => {
      const x = (0.18 + i * 0.14) * u;
      c.fillStyle = p.col(modColour(m));
      c.fillRect(x, -0.2 * u, 0.07 * u, 0.2 * u);
      c.strokeStyle = p.col(BRASS_DARK);
      c.lineWidth = lw;
      c.strokeRect(x, -0.2 * u, 0.07 * u, 0.2 * u);
    });
  }
  if (built > 0.85) {
    // The emitter: a flared cone and two rings before it.
    c.beginPath();
    c.moveTo(0.56 * u, -0.15 * u);
    c.lineTo(0.72 * u, -0.27 * u);
    c.lineTo(0.72 * u, 0.07 * u);
    c.lineTo(0.56 * u, -0.05 * u);
    c.closePath();
    c.fillStyle = p.col(BRASS);
    c.fill();
    c.strokeStyle = p.col(BRASS_DARK);
    c.lineWidth = lw;
    c.stroke();
    for (const x of [0.77, 0.84]) ellipse(c, x * u, -0.1 * u, 0.025 * u, 0.13 * u, 0, 'rgba(0,0,0,0)', p.col(BRASS_LIT), lw);
  }
  // The bulb, in its core's colour, with a brass collar and a highlight.
  ellipse(c, -0.3 * u, -0.1 * u, 0.17 * u, 0.17 * u, 0, p.col(coreColour(core)), p.col(BRASS_DARK), lw);
  disc(c, -0.35 * u, -0.16 * u, 0.05 * u, 'rgba(255, 255, 255, 0.7)');
  c.fillStyle = p.col(BRASS);
  c.fillRect(-0.17 * u, -0.2 * u, 0.06 * u, 0.2 * u);
}

/** Its length in the hand and on the bench, and in the mount, in cells. */
export const HELD = 0.42;

/** A device lying on the floor, tipped onto its grip and its emitter, its shadow under it: origin the floor's middle. */
export function drawLying(c: Ctx, p: Pen, core: string, mods: readonly string[]): void {
  ellipse(c, 0, -p.px, HELD * 0.6, Math.max(p.px, 0.03), 0, 'rgba(0, 0, 0, 0.3)');
  c.save();
  c.translate(-HELD * 0.2, -HELD * 0.25);
  c.rotate(0.255);
  drawDevice(c, p, core, mods, HELD);
  c.restore();
}
const MOUNTED = 0.6;

/**
 * The chamber's mount: a bracket under the chamber's ceiling, a little toward the window wall, the ray hung from it
 * and aimed at the subject (or at the middle of the floor when there is none to see). The pivot, the angle, and the
 * muzzle, in cells.
 */
export function mountAim(s: GameState): { x: number; y: number; angle: number; muzzle: { x: number; y: number }; target: { x: number; y: number } } | null {
  const room = chamberRoom(s);
  if (!room) return null;
  const windowEast = s.fixtures.some((f) => f.kind === 'window' && f.x >= room.x + room.w);
  const x = room.x + (windowEast ? room.w - 0.55 : 0.55);
  const y = room.y + 0.28;
  const subject = s.hook.chamber.subject === null ? null : s.bodies[s.hook.chamber.subject];
  let target = { x: room.x + room.w / 2, y: room.y + room.h - 0.3 };
  if (subject && !subject.unseen) target = { x: subject.x / 1000, y: subject.y / 1000 - drawnSize(subject.species, subject.mass).h / 2 };
  const angle = Math.atan2(target.y - y, target.x - x);
  // Aimed back over its shoulder it would hang upside down: it is turned over, grip down.
  const mx = MUZZLE.x * MOUNTED;
  const my = MUZZLE.y * MOUNTED * (Math.cos(angle) < 0 ? -1 : 1);
  const muzzle = { x: x + Math.cos(angle) * mx - Math.sin(angle) * my, y: y + Math.sin(angle) * mx + Math.cos(angle) * my };
  return { x, y, angle, muzzle, target };
}

/** The device in the mount, hung from its bracket and aimed. */
export function drawMounted(c: Ctx, p: Pen, s: GameState, d: Device, toScreen: (x: number, y: number) => { x: number; y: number }, ppc: number): void {
  const aim = mountAim(s);
  if (!aim) return;
  const room = chamberRoom(s)!;
  const a = toScreen(aim.x, aim.y);
  c.save();
  c.translate(a.x, a.y);
  c.scale(ppc, ppc);
  // The bracket: a rod from the ceiling.
  stroke(c, [0, room.y - aim.y, 0, 0], p.col('#4a5154'), Math.max(p.px, 0.05));
  c.rotate(aim.angle);
  if (Math.cos(aim.angle) < 0) c.scale(1, -1);
  drawDevice(c, p, d.core, d.mods, MOUNTED);
  c.restore();
}
