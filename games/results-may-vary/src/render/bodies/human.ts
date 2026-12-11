// The upright body plan (SPEC 7.1, 8.2, 19.1): the scientist, a figure 1 cell wide and 2 tall in a white lab coat
// and brass goggles, told apart by the coat, the goggles, and whatever device is in hand. Drawn in profile walking,
// standing, falling, and at a station, from behind on a ladder, and lying in the bed asleep. A dark outline keeps
// the coat a pale figure against the lit cream tile at the fitted view, where the figure is some 14 px tall.
// Harm is not drawn: none is modelled.

import { BRASS, drawDevice, HELD } from './device.ts';
import type { Box } from './marks.ts';
import { disc, ellipse, limb, stroke, type Ctx, type Pen } from './pen.ts';

const COAT = '#f6f7f2';
const COAT_SHADE = '#cdd0c8';
const INK = '#1e1a17';
const TROUSERS = '#3b3a40';
const SHOE = '#171412';
const SKIN = '#dcae88';
const HAIR = '#3a2c22';
const LENS = '#9fd3c8';

export type HumanAct = 'stand' | 'walk' | 'climb' | 'fall' | 'work' | 'console';

export interface HumanPose {
  act: HumanAct;
  /** Distance walked along its facing, and climbed, in cells: the stride's and the climb's phase. */
  walked: number;
  climbed: number;
  /** The fever runs: the hands at the bench work quickly. */
  fever: boolean;
  /** Stopped rigid mid-step. */
  heldFast: boolean;
  device: { core: string; mods: readonly string[] } | null;
}

/** Bent over the workbench: the lean, and the near arm's angles. */
const WORK = { lean: 0.55, arm: 0.35, bend: -0.2 };
/** The soldering iron in the near hand at the bench: its angle from straight down, and its length, in heights. */
const IRON = { a: 0.45, l: 0.2 };

/** Where the soldering iron's tip touches at the workbench, from the feet, facing +x: the sparks fly there. */
export function benchTip(h: number): { x: number; y: number } {
  const sx = h * 0.34 * Math.sin(WORK.lean);
  const sy = -h * 0.48 - h * 0.34 * Math.cos(WORK.lean);
  const a = WORK.arm + WORK.lean;
  const ex = sx + Math.sin(a) * h * 0.17;
  const ey = sy + Math.cos(a) * h * 0.17;
  const hx = ex + Math.sin(a + WORK.bend) * h * 0.16;
  const hy = ey + Math.cos(a + WORK.bend) * h * 0.16;
  return { x: hx + Math.sin(IRON.a) * h * IRON.l, y: hy + Math.cos(IRON.a) * h * IRON.l };
}

/**
 * The figure `h` cells tall, feet at (0, 0), facing +x. Returns its box for the marks.
 */
export function drawHuman(c: Ctx, p: Pen, h: number, pose: HumanPose): Box {
  // Under some 24 px tall (the fitted view) a full pixel of outline would swallow the coat: a lighter one, and none
  // round the arms.
  const small = h < p.px * 24;
  const edge = small ? p.px * 0.6 : Math.max(p.px, h * 0.012);
  const box = { x0: -h * 0.14, x1: h * 0.14, top: -h, belly: -h * 0.3, head: h * 0.04 };
  if (pose.act === 'climb') {
    drawClimbing(c, p, h, pose, edge);
    return box;
  }
  const t = p.t;
  const hipY = -h * 0.48;
  const legW = Math.max(p.px, h * 0.06);
  const armW = Math.max(p.px, h * 0.055);
  const thigh = h * 0.245;
  const shin = h * 0.245;

  // Legs and arms by the act: angles from straight down, forward positive.
  let legs: [number, number, number, number] = [0.04, 0, -0.04, 0];
  let arms: [number, number, number, number] = [0.12, 0.15, -0.08, 0.1];
  let lean = 0;
  const stride = pose.heldFast ? 0.9 : Math.sin((pose.walked / (h * 0.55)) * Math.PI);
  if (pose.act === 'walk' || pose.heldFast) {
    const lift = pose.heldFast ? 0.3 : Math.max(0, Math.cos((pose.walked / (h * 0.55)) * Math.PI));
    legs = [0.42 * stride, -0.5 * Math.max(0, stride) - 0.3 * lift, -0.42 * stride, -0.5 * Math.max(0, -stride) - 0.3 * (1 - lift)];
    arms = [-0.35 * stride, 0.25, 0.35 * stride, 0.25];
    lean = 0.05;
  } else if (pose.act === 'fall') {
    const w = p.still ? 0 : Math.sin(t * 18) * 0.25;
    legs = [0.45, -0.6, -0.35, -0.2];
    arms = [2.5 + w, 0.3, -2.6 - w, -0.3];
    lean = -0.12;
  } else if (pose.act === 'work') {
    // At work the near hand holds the iron to the bench; in the fever the other hand works quickly beside it.
    const jab = pose.fever && !p.still ? Math.sin(t * 16) * 0.2 : 0;
    legs = [0.1, 0, -0.08, 0];
    arms = [WORK.arm, WORK.bend, 0.5 + jab, -0.4];
    lean = WORK.lean;
  } else if (pose.act === 'console') {
    legs = [0.06, 0, -0.06, 0];
    arms = [0.55, -0.1, 0.45, 0];
    lean = 0.32;
  } else if (pose.device) {
    arms = [0.25, 1.15, -0.08, 0.1];
  }
  const breathe = pose.act === 'stand' && !p.still && !pose.heldFast ? Math.sin(t * 2.2) * h * 0.004 : 0;

  // The far arm and leg, then the near leg, behind the coat.
  const shoulder = { x: 0, y: -h * 0.34 };
  const turn = (x: number, y: number) => ({ x: x * Math.cos(lean) - y * Math.sin(lean), y: x * Math.sin(lean) + y * Math.cos(lean) });
  const sh = turn(shoulder.x, shoulder.y);
  const far = { x: sh.x - h * 0.01, y: hipY + sh.y + breathe };
  limb(c, far.x, far.y, arms[2] + lean, h * 0.17, arms[3], h * 0.17, p.col(COAT_SHADE), armW + edge);
  const farLeg = limb(c, -h * 0.01, hipY, legs[2], thigh, legs[3], shin, p.col('#2c2b30'), legW);
  stroke(c, [farLeg.x - h * 0.01, farLeg.y - legW * 0.3, farLeg.x + h * 0.07, farLeg.y - legW * 0.3], p.col(SHOE), legW * 0.9);
  const nearLeg = limb(c, h * 0.01, hipY, legs[0], thigh, legs[1], shin, p.col(TROUSERS), legW);
  stroke(c, [nearLeg.x - h * 0.01, nearLeg.y - legW * 0.3, nearLeg.x + h * 0.07, nearLeg.y - legW * 0.3], p.col(SHOE), legW * 0.9);

  // The coat and the head, turned about the hip by the lean.
  c.save();
  c.translate(0, hipY + breathe);
  c.rotate(lean);
  const flare = pose.act === 'fall' ? h * 0.05 : pose.act === 'walk' ? Math.abs(stride) * h * 0.02 : 0;
  c.beginPath();
  c.moveTo(-h * 0.075, -h * 0.35);
  c.quadraticCurveTo(-h * 0.11, -h * 0.25, -h * 0.1 - flare, h * 0.2);
  c.lineTo(h * 0.11 + flare, h * 0.2);
  c.quadraticCurveTo(h * 0.11, -h * 0.25, h * 0.07, -h * 0.35);
  c.closePath();
  c.fillStyle = p.col(COAT);
  c.fill();
  c.strokeStyle = p.col(INK);
  c.lineWidth = edge;
  c.stroke();
  if (p.detail) {
    // The lapel, a pocket with a pen in it, buttons, the coat's fold.
    stroke(c, [h * 0.03, -h * 0.34, h * 0.075, -h * 0.2, h * 0.09, -h * 0.12], p.col(COAT_SHADE), edge);
    stroke(c, [h * 0.09, -h * 0.12, h * 0.1, h * 0.2], p.col(COAT_SHADE), edge);
    c.strokeStyle = p.col(COAT_SHADE);
    c.strokeRect(-h * 0.02, -h * 0.02, h * 0.07, h * 0.06);
    stroke(c, [h * 0.03, -h * 0.25, h * 0.03, -h * 0.2], p.col('#2a4e7a'), edge * 1.4);
    for (const y of [-0.18, -0.06]) disc(c, h * 0.085, y * h, h * 0.008, p.col(INK));
  }
  // The head, the goggles' strap round it, the lens forward, hair behind.
  const hr = h * 0.068;
  const hy = -h * 0.52 + hr;
  stroke(c, [0, -h * 0.35, 0, hy + hr], p.col(SKIN), h * 0.045);
  disc(c, h * 0.01, hy, hr, p.col(SKIN));
  c.beginPath();
  c.arc(h * 0.005, hy - hr * 0.05, hr * 1.04, Math.PI * 0.95, Math.PI * 2.1);
  c.lineTo(h * 0.01 - hr * 0.2, hy + hr * 0.2);
  c.closePath();
  c.fillStyle = p.col(HAIR);
  c.fill();
  stroke(c, [-hr * 0.95, hy - hr * 0.05, hr * 1.0, hy - hr * 0.05], p.col(INK), Math.max(p.px, hr * 0.28));
  disc(c, hr * 0.85, hy - hr * 0.05, Math.max(p.px, hr * 0.4), p.col(BRASS));
  disc(c, hr * 0.85, hy - hr * 0.05, Math.max(p.px * 0.6, hr * 0.26), p.col(LENS));
  if (p.detail) {
    disc(c, hr * 0.8, hy - hr * 0.13, hr * 0.08, 'rgba(255,255,255,0.85)');
    stroke(c, [hr * 1.02, hy + hr * 0.25, hr * 1.12, hy + hr * 0.4, hr * 0.98, hy + hr * 0.45], p.col('#b98763'), Math.max(p.px * 0.7, hr * 0.12));
  }
  c.restore();

  // The near arm, and the device in its hand.
  const near = { x: sh.x + h * 0.01, y: hipY + sh.y + breathe };
  const hand = limb(c, near.x, near.y, arms[0] + lean, h * 0.17, arms[1], h * 0.16, p.col(small ? COAT : INK), armW + (small ? 0 : edge * 2));
  limb(c, near.x, near.y, arms[0] + lean, h * 0.17, arms[1], h * 0.16, p.col(COAT), armW);
  disc(c, hand.x, hand.y, armW * 0.55, p.col(SKIN));
  if (pose.act === 'work' && !pose.device) {
    const tip = { x: hand.x + Math.sin(IRON.a) * h * IRON.l, y: hand.y + Math.cos(IRON.a) * h * IRON.l };
    stroke(c, [hand.x, hand.y, tip.x, tip.y], p.col('#2b2a28'), Math.max(p.px, h * 0.018));
    stroke(c, [hand.x + (tip.x - hand.x) * 0.7, hand.y + (tip.y - hand.y) * 0.7, tip.x, tip.y], p.col('#c0c0c0'), Math.max(p.px, h * 0.01));
  }
  if (pose.device) {
    c.save();
    c.translate(hand.x, hand.y);
    const a = pose.act === 'fall' ? -1.2 : pose.act === 'work' || pose.act === 'console' ? 0.5 : 0;
    c.rotate(a);
    drawDevice(c, p, pose.device.core, pose.device.mods, HELD);
    c.restore();
  }
  return box;
}

/** From behind on a ladder: hands on the rungs and feet on them, alternating as it climbs. */
function drawClimbing(c: Ctx, p: Pen, h: number, pose: HumanPose, edge: number): void {
  const ph = (pose.climbed / (h * 0.25)) * Math.PI;
  const s = Math.sin(ph);
  const legW = Math.max(p.px, h * 0.06);
  const armW = Math.max(p.px, h * 0.055);
  // Legs: one knee up as the other straightens.
  for (const side of [-1, 1]) {
    const up = Math.max(0, s * side) * h * 0.12;
    const hip = { x: side * h * 0.045, y: -h * 0.48 };
    const foot = { x: side * h * 0.07, y: -up };
    const knee = { x: side * h * 0.09, y: (hip.y + foot.y) / 2 - up * 0.3 };
    stroke(c, [hip.x, hip.y, knee.x, knee.y, foot.x, foot.y], p.col(TROUSERS), legW);
    stroke(c, [foot.x - h * 0.02, foot.y - legW * 0.3, foot.x + h * 0.02, foot.y - legW * 0.3], p.col(SHOE), legW);
  }
  // The coat's back, with its seam and vent.
  c.beginPath();
  c.moveTo(-h * 0.11, -h * 0.83);
  c.lineTo(h * 0.11, -h * 0.83);
  c.lineTo(h * 0.13, -h * 0.28);
  c.lineTo(-h * 0.13, -h * 0.28);
  c.closePath();
  c.fillStyle = p.col(COAT);
  c.fill();
  c.strokeStyle = p.col(INK);
  c.lineWidth = edge;
  c.stroke();
  if (p.detail) {
    stroke(c, [0, -h * 0.8, 0, -h * 0.28], p.col(COAT_SHADE), edge);
    stroke(c, [-h * 0.1, -h * 0.56, h * 0.1, -h * 0.56], p.col(COAT_SHADE), edge * 1.5);
  }
  // A device carried while climbing rides in the coat pocket, its bulb showing.
  if (pose.device) {
    c.save();
    c.translate(h * 0.09, -h * 0.42);
    c.rotate(-Math.PI / 2);
    drawDevice(c, p, pose.device.core, pose.device.mods, HELD * 0.8);
    c.restore();
  }
  // Arms up to the rungs, one hand above the other.
  for (const side of [-1, 1]) {
    const reach = h * (0.98 + 0.1 * s * side);
    const sh = { x: side * h * 0.09, y: -h * 0.8 };
    const hand = { x: side * h * 0.1, y: -reach };
    const elbow = { x: side * h * 0.17, y: (sh.y + hand.y) / 2 + h * 0.04 };
    stroke(c, [sh.x, sh.y, elbow.x, elbow.y, hand.x, hand.y], p.col(INK), armW + edge * 2);
    stroke(c, [sh.x, sh.y, elbow.x, elbow.y, hand.x, hand.y], p.col(COAT), armW);
    disc(c, hand.x, hand.y, armW * 0.55, p.col(SKIN));
  }
  // The back of the head: hair, and the goggles' strap across it.
  const hr = h * 0.068;
  const hy = -h + hr;
  disc(c, 0, hy, hr, p.col(HAIR));
  stroke(c, [-hr, hy + hr * 0.05, hr, hy + hr * 0.05], p.col(INK), Math.max(p.px, hr * 0.28));
  disc(c, 0, hy + hr * 0.05, Math.max(p.px * 0.6, hr * 0.15), p.col(BRASS));
}

/**
 * Asleep in the bed: the head on the pillow, goggles pushed up, the coat's collar over the blanket and the body a
 * lump under it. In the bed's own units (its top-left at (0, 0), 2 cells by 1).
 */
export function drawSleeper(c: Ctx, p: Pen, h: number): { x: number; y: number } {
  const hr = h * 0.068;
  const head = { x: 0.36, y: 0.5 - hr * 0.4 };
  // The body under the blanket: a long lump, higher at the hip.
  c.beginPath();
  c.moveTo(0.48, 0.62);
  c.quadraticCurveTo(0.7, 0.36, 1.05, 0.44);
  c.quadraticCurveTo(1.4, 0.5, 1.84, 0.5);
  c.lineTo(1.86, 0.62);
  c.closePath();
  c.fillStyle = p.col('#6d6f6a');
  c.fill();
  c.strokeStyle = p.col('#3e403c');
  c.lineWidth = Math.max(p.px, 0.015);
  c.stroke();
  if (p.detail) for (const x of [0.75, 1.1, 1.45]) stroke(c, [x, 0.46, x + 0.05, 0.6], p.col('#7f817b'), Math.max(p.px * 0.6, 0.012));
  // The collar and a sleeve of the white coat over the blanket's edge.
  ellipse(c, 0.55, 0.5, 0.09, 0.06, -0.4, p.col(COAT), p.col(INK), Math.max(p.px, 0.012));
  stroke(c, [0.6, 0.47, 0.82, 0.44, 0.95, 0.48], p.col(INK), Math.max(p.px, 0.06));
  stroke(c, [0.6, 0.47, 0.82, 0.44, 0.95, 0.48], p.col(COAT), Math.max(p.px, 0.045));
  // The head in profile on the pillow, face up; the goggles pushed up on the brow.
  disc(c, head.x, head.y, hr, p.col(SKIN));
  c.beginPath();
  c.arc(head.x, head.y, hr * 1.04, Math.PI * 0.55, Math.PI * 1.45);
  c.closePath();
  c.fillStyle = p.col(HAIR);
  c.fill();
  stroke(c, [head.x - hr * 0.3, head.y - hr, head.x + hr * 0.5, head.y + hr * 0.1], p.col(INK), Math.max(p.px, hr * 0.25));
  disc(c, head.x - hr * 0.15, head.y - hr * 0.75, Math.max(p.px, hr * 0.38), p.col(BRASS));
  disc(c, head.x - hr * 0.15, head.y - hr * 0.75, Math.max(p.px * 0.6, hr * 0.24), p.col(LENS));
  return { x: head.x + hr * 0.4, y: head.y - hr * 1.6 };
}
