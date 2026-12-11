// What the eye sees on a body besides its shape (SPEC 11.3), each told by a shape as well as a colour (SPEC 19.1):
// asleep, a rising "z"; held fast, strain lines trembling at both ends; agitated, jagged marks over the head;
// warmer, curling steam; colder, a frosted back, icicles, and frost stars. Drawn unmirrored, in cell units, from
// the body's drawn box: `x0`..`x1` across, `top` its top, `belly` its underside, `head` the head's x.
//
// The thresholds are the trial's own (content/signs.ts, content/hook.ts), so a body is drawn changed exactly where
// the eye would see it, from what is true of the body: its temper and heat against its species' own.

import { HOOK } from '../../content/hook.ts';
import { eyeSees } from '../../content/signs.ts';
import { SPECIES } from '../../content/species.ts';
import type { Body } from '../../sim/body.ts';
import { stroke, type Ctx, type Pen } from './pen.ts';

interface Seen {
  agitated: boolean;
  placid: boolean;
  steaming: boolean;
  frosted: boolean;
}

/** What the eye sees of a body's temper and heat, by the steps the trial's eye needs. */
export function seen(b: Body): Seen {
  const sp = SPECIES[b.species];
  const temper = Math.trunc((b.temper - sp.temper) / HOOK.temperStep);
  const heat = Math.trunc((b.heat - sp.heat) / HOOK.heatStep);
  return { agitated: eyeSees('enrage', temper), placid: eyeSees('pacify', -temper), steaming: eyeSees('heat', heat), frosted: eyeSees('freeze', -heat) };
}

export interface Box {
  x0: number;
  x1: number;
  top: number;
  belly: number;
  head: number;
}

/** Three "z"s rising from over the head, the last fading. */
export function sleepZs(c: Ctx, p: Pen, x: number, y: number, size: number): void {
  const t = p.still ? 0.35 : (p.t * 0.5) % 1;
  for (let i = 0; i < 3; i++) {
    const k = (i + t) / 3;
    const s = size * (0.5 + k * 0.6);
    const zx = x + k * size * 1.6;
    const zy = y - k * size * 2.4;
    c.globalAlpha = 1 - k * 0.8;
    stroke(c, [zx, zy, zx + s, zy, zx, zy + s, zx + s, zy + s], '#1c2430', Math.max(p.px * 1.4, s * 0.16));
    stroke(c, [zx, zy, zx + s, zy, zx, zy + s, zx + s, zy + s], '#e8eef8', Math.max(p.px * 0.6, s * 0.07));
  }
  c.globalAlpha = 1;
}

/** Held fast: two short strokes at each end, trembling as it strains against nothing. */
export function strain(c: Ctx, p: Pen, box: Box, size: number): void {
  const j = p.still ? 0 : Math.sin(p.t * 40) * size * 0.04;
  const mid = (box.top + box.belly) / 2;
  for (const [x, dir] of [[box.x0, -1], [box.x1, 1]] as const) {
    for (let i = -1; i <= 1; i += 2) {
      const y = mid + i * size * 0.18;
      stroke(c, [x + dir * size * 0.08 + j, y, x + dir * size * 0.3 + j, y + i * size * 0.06], '#20262e', Math.max(p.px, size * 0.05));
    }
  }
}

/** Agitated: three jagged marks fanned over the head. */
export function anger(c: Ctx, p: Pen, x: number, y: number, size: number): void {
  const j = p.still ? 0 : Math.sin(p.t * 23) * size * 0.03;
  for (let i = -1; i <= 1; i++) {
    const a = i * 0.55 - Math.PI / 2;
    const ux = Math.cos(a);
    const uy = Math.sin(a);
    const nx = -uy * size * 0.07;
    const ny = ux * size * 0.07;
    const r0 = size * 0.25;
    const pts: number[] = [];
    for (let k = 0; k <= 3; k++) {
      const r = r0 + k * size * 0.12;
      const side = k % 2 === 0 ? 1 : -1;
      pts.push(x + j + ux * r + nx * side, y + uy * r + ny * side);
    }
    stroke(c, pts, '#a3271b', Math.max(p.px * 1.2, size * 0.06));
  }
}

/** Warmer: curls of steam rising off the back. */
export function steam(c: Ctx, p: Pen, box: Box, size: number): void {
  const n = 3;
  for (let i = 0; i < n; i++) {
    const t = p.still ? 0.3 + i * 0.25 : (p.t * 0.6 + i / n) % 1;
    const x = box.x0 + ((i + 0.5) / n) * (box.x1 - box.x0);
    const y = box.top - t * size * 0.9;
    const pts: number[] = [];
    for (let k = 0; k <= 6; k++) {
      const v = k / 6;
      pts.push(x + Math.sin(v * 6 + i + t * 4) * size * 0.12, y - v * size * 0.8);
    }
    // A grey edge under the white, so steam shows against white tile.
    c.globalAlpha = 0.9 * (1 - t * 0.7);
    stroke(c, pts, '#7d838b', Math.max(p.px * 2.2, size * 0.11));
    stroke(c, pts, '#f4f6f8', Math.max(p.px * 1.1, size * 0.06));
  }
  c.globalAlpha = 1;
}

/** Colder: a pale rim on the back, icicles under the belly, and frost stars. */
export function frost(c: Ctx, p: Pen, box: Box, size: number): void {
  // Pale ice with a blue-grey edge, so it shows against white tile.
  const w = Math.max(p.px, size * 0.05);
  const EDGE = '#5f7f9f';
  const rim = [box.x0 + size * 0.1, box.top + size * 0.03, box.x1 - size * 0.1, box.top + size * 0.03];
  stroke(c, rim, EDGE, w * 1.5 + p.px * 1.5);
  stroke(c, rim, '#e6f4ff', w * 1.5);
  const n = Math.max(2, Math.round((box.x1 - box.x0) / (size * 0.25)));
  for (let i = 0; i < n; i++) {
    const x = box.x0 + ((i + 0.5) / n) * (box.x1 - box.x0);
    const l = size * (0.08 + 0.06 * ((i * 7) % 3));
    c.fillStyle = '#dff0fc';
    c.beginPath();
    c.moveTo(x - size * 0.035, box.belly);
    c.lineTo(x + size * 0.035, box.belly);
    c.lineTo(x, box.belly + l);
    c.closePath();
    c.fill();
    c.strokeStyle = EDGE;
    c.lineWidth = p.px;
    c.stroke();
  }
  for (let i = 0; i < 2; i++) {
    const x = box.x0 + (box.x1 - box.x0) * (0.3 + i * 0.4);
    const y = box.top - size * (0.2 + i * 0.12);
    const r = size * 0.1;
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI) / 3;
      stroke(c, [x - Math.cos(a) * r, y - Math.sin(a) * r, x + Math.cos(a) * r, y + Math.sin(a) * r], EDGE, w);
    }
  }
}
