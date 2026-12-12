// The upright body plan (SPEC 7.1, 8.2, 19.1): the scientist, a figure 1 cell wide and 2 tall in a white lab coat
// and brass goggles, told apart by the coat, the goggles, and whatever device is in hand. Drawn in profile walking,
// standing, falling, and at a station, from behind on a ladder, on hands and knees where the ceiling is lower than
// it, and lying in the bed asleep. A dark outline keeps the coat a pale figure against the lit cream tile at the
// fitted view, where the figure is some 14 px tall.
//
// Harm (SPEC 7.7, 19.1: B-movie, never gore): hurt, a sticking plaster on the brow, a scorch on the coat, a slight
// stoop and a limp; badly hurt, a bandage round the head, the far arm in a sling, the coat scorched and its hem
// torn, a deep stoop and a heavy limp. Down and dead are lying (render/bodies.ts).

import { boxOf, type Body } from '../../sim/body.ts';
import { harmState } from '../../sim/harm.ts';
import { BRASS, deviceShape, drawDevice, SCALE, type DeviceLook } from './device.ts';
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

/** `lie`: the figure for lying on the floor (render/bodies.ts turns it), its arms along its sides. */
export type HumanAct = 'stand' | 'walk' | 'climb' | 'fall' | 'work' | 'console' | 'crawl' | 'lie';

/** How hurt a standing figure looks (SPEC 7.7's states short of down). */
export type HarmLook = 'well' | 'hurt' | 'badly';

/**
 * The headroom over a body crawling where it stands, in cells: a cell less than its height (its whole height
 * doesn't fit there, but a cell less does: sim/walk.ts). Null when it stands upright.
 */
export function headroom(b: Body): number | null {
  return b.crawl ? boxOf(b.species, b.mass).h - 1 : null;
}

/** How hurt a body looks standing: well, hurt, or badly hurt (down and dead read as badly hurt). */
export function harmLook(b: Body): HarmLook {
  const st = harmState(b);
  return st === 'well' || st === 'hurt' ? st : 'badly';
}

interface HumanPose {
  act: HumanAct;
  /** Distance walked along its facing, and climbed, in cells: the stride's and the climb's phase. */
  walked: number;
  climbed: number;
  /** The fever runs: the hands at the bench work quickly. */
  fever: boolean;
  /** Stopped rigid mid-step. */
  heldFast: boolean;
  /** The device in hand, drawn as built. */
  device: DeviceLook | null;
  harm: HarmLook;
  /**
   * The device in hand aimed: the angle to what it is aimed at (radians from straight ahead, down positive), or
   * turned back on the figure itself. Null when it is only held.
   */
  aim: number | 'self' | null;
  /** A small body in hand: drawn at the hand, facing forward, under the fingers. */
  carry: ((c: Ctx, p: Pen) => void) | null;
  /**
   * At a station (work, console) in a room too low for the figure (SPEC 7.1): kneeling to work it, under this much
   * headroom, in cells. Null standing.
   */
  kneel: number | null;
}

/** The forward lean of a figure standing or walking hurt. */
const STOOP: Record<HarmLook, number> = { well: 0, hurt: 0.07, badly: 0.18 };
/** The arm and the device turned back at the figure itself: the arm's angle from straight down. */
const SELF_ARM = Math.PI / 2 - 0.3;
/** A device in the coat pocket is drawn at this part of its size in the hand. */
const POCKET = 0.8;

/** The soldering iron in the near hand at the bench: its angle from straight down, and its length, in heights. */
const IRON = { a: 0.45, l: 0.2 };
/** Standing bent over the workbench: the hip's height, in heights, the lean, and the near arm's angles. */
const WORK = { hip: 0.48, lean: 0.55, arm: 0.35, bend: -0.2 };
/** Kneeling: the hip's height, in heights; the least lean; the gap kept under the ceiling, in cells. */
const KNEEL = { hip: 0.25, lean: 0.3, gap: 0.08 };
/** Kneeling: the near knee on the floor, its shin back along it; the far knee up, its foot forward. */
const KNEEL_LEGS: [number, number, number, number] = [0.04, -Math.PI / 2 - 0.04, Math.PI / 2 - 0.12, -Math.PI / 2 + 0.12];
/** Kneeling at the console: the arms' angles from straight down, whatever the lean, reaching forward to its board. */
const CONSOLE_ARMS: [number, number, number, number] = [0.4, 0.9, 0.25, 1.0];
/** Kneeling at the workbench, the iron's tip touches the bench top where it does standing: from the feet, in cells. */
const BENCH_TOP_TIP = { x: 0.9, y: -0.62 };

/**
 * Kneeling (SPEC 7.1): the lean that keeps the head `gap` under the headroom (`room` cells), and no less than
 * `KNEEL.lean`. The head's top is worked out as drawHuman draws it.
 */
function kneelLean(h: number, room: number): number {
  const hr = h * 0.068;
  const k = (room - KNEEL.gap - KNEEL.hip * h - hr * 1.04) / (h * 0.52 - hr);
  return Math.max(KNEEL.lean, Math.acos(Math.max(-1, Math.min(1, k))));
}

/** The near shoulder, from the feet, facing +x, turned about the hip by the lean. */
function shoulderAt(h: number, hip: number, lean: number): { x: number; y: number } {
  return { x: h * 0.34 * Math.sin(lean) + h * 0.01, y: -h * hip - h * 0.34 * Math.cos(lean) };
}

/**
 * Kneeling at the workbench: the near arm's angles (from straight down, and the elbow's bend) that put the iron's
 * tip at the bench top, or as near as the arm reaches.
 */
function kneelArm(h: number, lean: number): { arm: number; bend: number } {
  const sh = shoulderAt(h, KNEEL.hip, lean);
  const hand = { x: BENCH_TOP_TIP.x - Math.sin(IRON.a) * h * IRON.l, y: BENCH_TOP_TIP.y - Math.cos(IRON.a) * h * IRON.l };
  const l1 = h * 0.17;
  const l2 = h * 0.16;
  const d = Math.min(Math.hypot(hand.x - sh.x, hand.y - sh.y), (l1 + l2) * 0.999);
  const toward = Math.atan2(hand.x - sh.x, hand.y - sh.y);
  // The elbow below the line to the hand.
  const a = toward - Math.acos((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d));
  const elbow = { x: sh.x + Math.sin(a) * l1, y: sh.y + Math.cos(a) * l1 };
  return { arm: a, bend: Math.atan2(hand.x - elbow.x, hand.y - elbow.y) - a };
}

/**
 * Where the soldering iron's tip touches at the workbench, from the feet, facing +x: the sparks fly there. `kneel`
 * the headroom kneeling, as `HumanPose`.
 */
export function benchTip(h: number, kneel: number | null): { x: number; y: number } {
  const lean = kneel === null ? WORK.lean : kneelLean(h, kneel);
  const w = kneel === null ? WORK : { ...KNEEL, ...kneelArm(h, lean) };
  const sh = shoulderAt(h, w.hip, lean);
  const sx = kneel === null ? sh.x - h * 0.01 : sh.x;
  const sy = sh.y;
  const a = kneel === null ? w.arm + lean : w.arm;
  const ex = sx + Math.sin(a) * h * 0.17;
  const ey = sy + Math.cos(a) * h * 0.17;
  const hx = ex + Math.sin(a + w.bend) * h * 0.16;
  const hy = ey + Math.cos(a + w.bend) * h * 0.16;
  return { x: hx + Math.sin(IRON.a) * h * IRON.l, y: hy + Math.cos(IRON.a) * h * IRON.l };
}

/**
 * Standing and aiming `device` in hand (`aim`), hurt as `harm` says: where each barrel's mouth is from the feet
 * (else its leading wall's middle), facing +x, in cells. The beams from the hand start there (render/effects.ts).
 */
export function aimedMuzzles(h: number, aim: number | 'self', harm: HarmLook, device: DeviceLook): { x: number; y: number }[] {
  // The near shoulder, turned about the hip by the stoop, as drawHuman draws it.
  const lean = STOOP[harm];
  const sh = { x: h * 0.34 * Math.sin(lean) + h * 0.01, y: -h * 0.48 - h * 0.34 * Math.cos(lean) };
  const arm = aim === 'self' ? SELF_ARM : Math.PI / 2 - aim;
  const hand = { x: sh.x + Math.sin(arm) * h * 0.33, y: sh.y + Math.cos(arm) * h * 0.33 };
  const shape = deviceShape(device.build, SCALE.hand, true);
  return (shape.muzzles.length ? shape.muzzles : [shape.front]).map((m) => {
    const mx = m.x - shape.hold.x;
    const my = m.y - shape.hold.y;
    if (aim === 'self') return { x: hand.x - mx, y: hand.y + my };
    return { x: hand.x + Math.cos(aim) * mx - Math.sin(aim) * my, y: hand.y + Math.sin(aim) * mx + Math.cos(aim) * my };
  });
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
  if (pose.act === 'crawl') return drawCrawling(c, p, h, pose, edge);
  const t = p.t;
  let hipY = -h * 0.48;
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
    if (pose.kneel === null) {
      legs = [0.1, 0, -0.08, 0];
      arms = [WORK.arm, WORK.bend, 0.5 + jab, -0.4];
      lean = WORK.lean;
    } else {
      lean = kneelLean(h, pose.kneel);
      const k = kneelArm(h, lean);
      legs = KNEEL_LEGS;
      arms = [k.arm - lean, k.bend, 0.5 - lean + jab, 0.9];
      hipY = -h * KNEEL.hip;
    }
  } else if (pose.act === 'console' && pose.kneel !== null) {
    lean = kneelLean(h, pose.kneel);
    legs = KNEEL_LEGS;
    arms = [CONSOLE_ARMS[0] - lean, CONSOLE_ARMS[1], CONSOLE_ARMS[2] - lean, CONSOLE_ARMS[3]];
    hipY = -h * KNEEL.hip;
  } else if (pose.act === 'console') {
    legs = [0.06, 0, -0.06, 0];
    arms = [0.55, -0.1, 0.45, 0];
    lean = 0.32;
  } else if (pose.act === 'lie') {
    arms = [-0.04, 0.04, 0.04, -0.04];
  } else if (pose.device) {
    arms = [0.25, 1.15, -0.08, 0.1];
  }
  // Hurt: a stoop standing or walking, and a limp on the far leg; badly hurt, the far arm in a sling.
  const upright = pose.act === 'stand' || pose.act === 'walk';
  const sling = upright && pose.harm === 'badly';
  if (upright) {
    lean += STOOP[pose.harm];
    if (pose.act === 'walk' && pose.harm !== 'well') {
      const k = pose.harm === 'badly' ? 0.3 : 0.55;
      legs = [legs[0], legs[1], legs[2] * k, legs[3] * k];
      hipY += Math.max(0, -stride) * h * (pose.harm === 'badly' ? 0.03 : 0.015);
    }
    if (sling) arms = [arms[0], arms[1], 0.15, 1.3];
  }
  // Aiming: the near arm held out straight along the aim (the lean taken off, so it points true).
  if (pose.device && pose.aim !== null && upright) arms = [(pose.aim === 'self' ? SELF_ARM : Math.PI / 2 - pose.aim) - lean, 0, arms[2], arms[3]];
  else if (pose.carry && upright) arms = [0.55, 0.95, arms[2], arms[3]];
  const breathe = pose.act === 'stand' && !p.still && !pose.heldFast ? Math.sin(t * 2.2) * h * 0.004 : 0;

  // The far arm and leg, then the near leg, behind the coat.
  const shoulder = { x: 0, y: -h * 0.34 };
  const turn = (x: number, y: number) => ({ x: x * Math.cos(lean) - y * Math.sin(lean), y: x * Math.sin(lean) + y * Math.cos(lean) });
  const sh = turn(shoulder.x, shoulder.y);
  const far = { x: sh.x - h * 0.01, y: hipY + sh.y + breathe };
  const farHand = limb(c, far.x, far.y, arms[2] + lean, h * 0.17, arms[3], h * 0.17, p.col(COAT_SHADE), armW + edge);
  if (sling && !small) {
    // The sling: a white cloth from the shoulder cradling the forearm.
    c.beginPath();
    c.moveTo(far.x - h * 0.02, far.y - h * 0.01);
    c.lineTo(farHand.x + h * 0.02, farHand.y + h * 0.02);
    c.lineTo(far.x + h * 0.03, far.y + h * 0.2);
    c.closePath();
    c.fillStyle = p.col('#f2efe6');
    c.fill();
    c.strokeStyle = p.col('#8e8a80');
    c.lineWidth = edge;
    c.stroke();
  }
  const farLeg = limb(c, -h * 0.01, hipY, legs[2], thigh, legs[3], shin, p.col('#2c2b30'), legW);
  stroke(c, [farLeg.x - h * 0.01, farLeg.y - legW * 0.3, farLeg.x + h * 0.07, farLeg.y - legW * 0.3], p.col(SHOE), legW * 0.9);
  const nearLeg = limb(c, h * 0.01, hipY, legs[0], thigh, legs[1], shin, p.col(TROUSERS), legW);
  // Kneeling, the near foot rests on its toes behind the knee.
  const toes = pose.kneel !== null && (pose.act === 'work' || pose.act === 'console') ? -1 : 1;
  stroke(c, [nearLeg.x - h * 0.01 * toes, nearLeg.y - legW * 0.3, nearLeg.x + h * 0.07 * toes, nearLeg.y - legW * 0.3], p.col(SHOE), legW * 0.9);

  // The coat and the head, turned about the hip by the lean.
  c.save();
  c.translate(0, hipY + breathe);
  c.rotate(lean);
  const flare = pose.act === 'fall' ? h * 0.05 : pose.act === 'walk' ? Math.abs(stride) * h * 0.02 : 0;
  c.beginPath();
  c.moveTo(-h * 0.075, -h * 0.35);
  c.quadraticCurveTo(-h * 0.11, -h * 0.25, -h * 0.1 - flare, h * 0.2);
  if (pose.harm === 'badly') {
    // A torn hem.
    for (const [x, y] of [[-0.05, 0.16], [-0.02, 0.2], [0.02, 0.15], [0.05, 0.2]] as const) c.lineTo(x * h, y * h);
  }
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
  if (p.detail && pose.harm !== 'well') {
    // Scorch on the coat.
    ellipse(c, h * 0.03, h * 0.06, h * 0.045, h * 0.028, 0.3, 'rgba(62, 52, 44, 0.4)');
    if (pose.harm === 'badly') ellipse(c, -h * 0.05, -h * 0.16, h * 0.035, h * 0.05, -0.2, 'rgba(62, 52, 44, 0.4)');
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
  if (pose.harm === 'badly') {
    // A bandage round the head, its ends trailing behind.
    const band = Math.max(p.px, hr * 0.4);
    stroke(c, [-hr * 0.98, hy - hr * 0.5, hr * 0.15, hy - hr * 0.78, hr * 0.98, hy - hr * 0.55], p.col('#8e8a80'), band + edge * 2);
    stroke(c, [-hr * 0.98, hy - hr * 0.5, hr * 0.15, hy - hr * 0.78, hr * 0.98, hy - hr * 0.55], p.col('#f4f1ea'), band);
    if (!small) stroke(c, [-hr * 0.95, hy - hr * 0.5, -hr * 1.5, hy - hr * 0.2, -hr * 1.7, hy + hr * 0.1], p.col('#f4f1ea'), band * 0.6);
  } else if (pose.harm === 'hurt' && p.detail) {
    // A sticking plaster on the brow.
    for (const a of [0.6, -0.6]) {
      c.save();
      c.translate(hr * 0.35, hy - hr * 0.62);
      c.rotate(a);
      c.fillStyle = p.col('#e2bf94');
      c.fillRect(-hr * 0.4, -hr * 0.1, hr * 0.8, hr * 0.2);
      c.strokeStyle = p.col('#9b7c58');
      c.lineWidth = p.px * 0.8;
      c.strokeRect(-hr * 0.4, -hr * 0.1, hr * 0.8, hr * 0.2);
      c.restore();
    }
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
    const aim = upright ? pose.aim : null;
    if (aim === 'self') c.scale(-1, 1);
    else c.rotate(aim !== null ? aim : pose.act === 'fall' ? -1.2 : pose.act === 'work' || pose.act === 'console' ? 0.5 : pose.act === 'lie' ? Math.PI / 2 : 0);
    // Held by its grip (else under its case), its leading wall forward.
    const hold = deviceShape(pose.device.build, SCALE.hand, true).hold;
    c.translate(-hold.x, -hold.y);
    drawDevice(c, p, pose.device, SCALE.hand, { lead: true });
    c.restore();
  }
  if (pose.carry) {
    // Held against the forearm, the fingers over it.
    c.save();
    c.translate(hand.x, hand.y);
    pose.carry(c, p);
    c.restore();
    disc(c, hand.x, hand.y, armW * 0.55, p.col(SKIN));
  }
  // Kneeling, the box's top is the top of the head, turned by the lean.
  return toes < 0 ? { ...box, top: hipY + (h * 0.01 * Math.sin(lean) - (h * 0.52 - hr) * Math.cos(lean)) - hr * 1.04 } : box;
}

/**
 * On hands and knees, where the ceiling is lower than the figure (SPEC 8.3): hands and knees moving in turn by the
 * distance crawled. A device in hand rides in the coat pocket; a small body in hand rides on the back.
 */
function drawCrawling(c: Ctx, p: Pen, h: number, pose: HumanPose, edge: number): Box {
  const s = Math.sin((pose.walked / (h * 0.3)) * Math.PI);
  const legW = Math.max(p.px, h * 0.06);
  const armW = Math.max(p.px, h * 0.055);
  const hip = { x: -h * 0.1, y: -h * 0.26 };
  const sh = { x: h * 0.22, y: -h * 0.31 };
  const leg = (side: number, col: string) => {
    const k = s * side * h * 0.05;
    const knee = { x: hip.x + k, y: -legW / 2 };
    const foot = { x: knee.x - h * 0.22, y: -legW * 0.6 };
    stroke(c, [hip.x, hip.y, knee.x, knee.y, foot.x, foot.y], p.col(col), legW);
    stroke(c, [foot.x - h * 0.04, foot.y, foot.x, foot.y], p.col(SHOE), legW * 0.9);
  };
  const arm = (side: number, col: string, outline: boolean) => {
    const k = -s * side * h * 0.05;
    const hand = { x: sh.x + h * 0.05 + k, y: -armW * 0.5 };
    const elbow = { x: (sh.x + hand.x) / 2 - h * 0.02, y: (sh.y + hand.y) / 2 };
    if (outline) stroke(c, [sh.x, sh.y, elbow.x, elbow.y, hand.x, hand.y], p.col(INK), armW + edge * 2);
    stroke(c, [sh.x, sh.y, elbow.x, elbow.y, hand.x, hand.y], p.col(col), armW);
    disc(c, hand.x, hand.y, armW * 0.55, p.col(SKIN));
  };
  leg(-1, '#2c2b30');
  arm(-1, COAT_SHADE, false);
  // The coat: the back from shoulder to hip, its tail hanging below the hip.
  c.beginPath();
  c.moveTo(sh.x + h * 0.03, sh.y - h * 0.07);
  c.quadraticCurveTo((sh.x + hip.x) / 2, sh.y - h * 0.1, hip.x - h * 0.05, hip.y - h * 0.06);
  c.lineTo(hip.x - h * 0.12, hip.y + h * 0.13);
  c.lineTo(hip.x + h * 0.03, hip.y + h * 0.09);
  c.lineTo(sh.x + h * 0.03, sh.y + h * 0.08);
  c.closePath();
  c.fillStyle = p.col(COAT);
  c.fill();
  c.strokeStyle = p.col(INK);
  c.lineWidth = edge;
  c.stroke();
  // The head, forward of the shoulders: hair, the goggles' strap, the lens.
  const hr = h * 0.068;
  const head = { x: sh.x + h * 0.12, y: sh.y - h * 0.03 };
  disc(c, head.x, head.y, hr, p.col(SKIN));
  c.beginPath();
  c.arc(head.x - hr * 0.05, head.y - hr * 0.05, hr * 1.04, Math.PI * 0.95, Math.PI * 2.1);
  c.closePath();
  c.fillStyle = p.col(HAIR);
  c.fill();
  stroke(c, [head.x - hr * 0.95, head.y - hr * 0.05, head.x + hr, head.y - hr * 0.05], p.col(INK), Math.max(p.px, hr * 0.28));
  disc(c, head.x + hr * 0.85, head.y - hr * 0.05, Math.max(p.px, hr * 0.4), p.col(BRASS));
  disc(c, head.x + hr * 0.85, head.y - hr * 0.05, Math.max(p.px * 0.6, hr * 0.26), p.col(LENS));
  if (pose.device) {
    c.save();
    c.translate(hip.x + h * 0.06, hip.y + h * 0.04);
    c.rotate(0.3);
    drawDevice(c, p, pose.device, SCALE.hand * POCKET);
    c.restore();
  }
  if (pose.carry) {
    c.save();
    c.translate((sh.x + hip.x) / 2, sh.y - h * 0.08);
    pose.carry(c, p);
    c.restore();
  }
  leg(1, TROUSERS);
  arm(1, COAT, !(h < p.px * 24));
  return { x0: hip.x - h * 0.3, x1: head.x + hr, top: sh.y - h * 0.1, belly: hip.y + h * 0.1, head: head.x };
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
  // A device carried while climbing rides in the coat pocket.
  if (pose.device) {
    c.save();
    c.translate(h * 0.09, -h * 0.42);
    c.rotate(-Math.PI / 2);
    drawDevice(c, p, pose.device, SCALE.hand * POCKET);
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
