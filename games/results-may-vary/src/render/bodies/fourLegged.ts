// The four-legged body plan (SPEC 8.2, 19.1): one skeleton for every four-legged species, drawn from its drawn
// length and height (bodies/size.ts): a body on four legs in a diagonal gait, a head, ears, a tail. What a species
// adds is its stock's own (`LOOKS`): proportions, coat, ear and snout, a long bare tail or a tufted one, tusks and
// bristles. A lab rat's coat is albino or hooded by its number and the seed. Never a picture per kind.
//
// Poses: standing, walking (the legs' phase follows the distance walked, so a quicker body paces quicker and a
// still frame holds it), asleep (lying, legs folded, eyes shut), down (lying flat, legs stretched out along the
// floor, head on it, eyes shut), held fast (stopped rigid mid-step), agitated (hackles up, ears back, a shake),
// placid (head low, eyes half shut).

import type { SpeciesId } from '../../content/species.ts';
import { grain } from '../rooms.ts';
import type { Box } from './marks.ts';
import { disc, ellipse, limb, stroke, type Ctx, type Pen } from './pen.ts';

interface Coat {
  coat: string;
  shade: string;
  /** Head and shoulders, if a different colour (a hooded rat). */
  hood: string | null;
  skin: string;
  eye: string;
}

interface Look {
  /** Fractions: the tail of the whole length, the legs of the height, the head of the length less the tail. */
  tail: number;
  legs: number;
  head: number;
  ear: 'round' | 'point';
  snout: 'point' | 'disc';
  tailKind: 'long' | 'tuft';
  tusks: boolean;
  bristles: boolean;
  coat: (num: number, salt: number) => Coat;
}

const LOOKS: Partial<Record<SpeciesId, Look>> = {
  rat: {
    tail: 0.42,
    legs: 0.3,
    head: 0.32,
    ear: 'round',
    snout: 'point',
    tailKind: 'long',
    tusks: false,
    bristles: false,
    coat: (num, salt) =>
      grain(num, salt, 41) < 0.55
        ? { coat: '#efede6', shade: '#c9c4b8', hood: null, skin: '#e8a6a3', eye: '#b3273a' }
        : { coat: '#efede6', shade: '#c9c4b8', hood: '#3d3631', skin: '#e3a39c', eye: '#141010' },
  },
  boar: {
    tail: 0.1,
    legs: 0.36,
    head: 0.3,
    ear: 'point',
    snout: 'disc',
    tailKind: 'tuft',
    tusks: true,
    bristles: true,
    coat: () => ({ coat: '#4f4033', shade: '#33281f', hood: null, skin: '#9b7a6c', eye: '#120d0a' }),
  },
};

const INK = '#231d19';

export interface FourPose {
  /** Distance walked along its facing, cells: the legs' phase. */
  walked: number;
  walking: boolean;
  asleep: boolean;
  /** Down or dead: lying flat. */
  down: boolean;
  heldFast: boolean;
  agitated: boolean;
  placid: boolean;
}

/**
 * A four-legged body `len` by `h` cells, feet at (0, 0), facing +x. `num` and `salt` pick the coat. Returns where
 * its parts fell, for the marks over them.
 */
export function drawFourLegged(c: Ctx, p: Pen, species: SpeciesId, num: number, salt: number, len: number, h: number, pose: FourPose): Box {
  const look = LOOKS[species] ?? LOOKS.rat!;
  const coat = look.coat(num, salt);
  const col = p.col;
  const edge = Math.max(p.px, Math.min(len, h) * 0.03);
  const tailLen = len * look.tail;
  const span = len - tailLen;
  const xr = -len / 2 + tailLen;
  const bodyLen = span * (1 - look.head * 0.85);
  const lying = pose.asleep || pose.down;
  const legLen = lying ? 0 : h * look.legs;
  const ry = (h * (1 - look.legs)) / 2;
  const cy = -legLen - ry;
  const shake = pose.agitated && !p.still ? Math.sin(p.t * 31) * len * 0.012 : 0;
  const bx = xr + bodyLen / 2 + shake;
  const head = pose.down ? 0.3 : pose.asleep ? 0.18 : pose.placid ? 0.22 : pose.agitated ? -0.12 : 0;

  // Too small for parts (a rat in the rack at the fitted view): a blob and a head.
  if (len < p.px * 10) {
    ellipse(c, bx, cy, bodyLen / 2, ry, 0, col(coat.coat));
    disc(c, xr + span * 0.95, cy, ry * 0.6, col(coat.hood ?? coat.coat));
    return { x0: -len / 2, x1: len / 2, top: -h, belly: -legLen, head: len / 2 };
  }

  // Legs: a diagonal gait; the far pair first, darker. A leg swinging forward lifts; held fast, all stop mid-stride.
  const phase = pose.heldFast ? Math.PI / 3 : (pose.walked / (span * 0.9)) * Math.PI * 2;
  const swing = pose.walking || pose.heldFast ? 0.5 : 0;
  const hipY = cy + ry * 0.4;
  const legW = Math.max(p.px, span * (look.tusks ? 0.065 : 0.06));
  const hips = [
    { x: xr + bodyLen * 0.22, off: 0, far: true },
    { x: xr + bodyLen * 0.85, off: Math.PI, far: true },
    { x: xr + bodyLen * 0.2, off: Math.PI, far: false },
    { x: xr + bodyLen * 0.83, off: 0, far: false },
  ];
  if (pose.down) {
    // Stretched out along the floor: the forelegs ahead, the hind legs behind.
    for (const hp of hips) {
      const ahead = hp.x > bx ? 1 : -1;
      const y = -legW / 2 - (hp.far ? legW * 0.6 : 0);
      stroke(c, [hp.x, y, hp.x + ahead * span * 0.22, y], col(look.tusks ? (hp.far ? coat.shade : coat.coat) : hp.far ? '#c98a87' : coat.skin), legW);
    }
  } else if (pose.asleep) {
    for (const hp of hips.slice(2)) stroke(c, [hp.x + shake, -legW / 2, hp.x + span * 0.12 + shake, -legW / 2], col(look.tusks ? coat.shade : coat.skin), legW);
  } else {
    for (const hp of hips) {
      const ph = phase + hp.off;
      const a = swing * Math.sin(ph) * 0.9;
      const lift = pose.walking && !pose.heldFast ? Math.max(0, Math.cos(ph)) * 0.6 : 0;
      const l = (legLen + ry * 0.4) / 2;
      const legCol = look.tusks ? (hp.far ? coat.shade : coat.coat) : hp.far ? '#c98a87' : coat.skin;
      const end = limb(c, hp.x + shake + (hp.far ? span * 0.03 : 0), hipY, a, l, -lift * (hp.x > bx ? -1 : 1), l * (1 - lift * 0.15), col(legCol), legW);
      if (look.tusks) stroke(c, [end.x, end.y - legW * 0.9, end.x + legW * 0.15, end.y - legW * 0.3], col('#1d1714'), legW);
    }
  }

  // The tail.
  const tailCol = col(look.tailKind === 'long' ? coat.skin : coat.shade);
  if (look.tailKind === 'long') {
    const sway = pose.walking && !p.still ? Math.sin(p.t * 6) * ry * 0.4 : 0;
    const tipY = pose.heldFast ? cy : pose.placid || lying ? -legW * 0.3 : -legLen * 0.5 + sway;
    c.strokeStyle = tailCol;
    c.lineWidth = Math.max(p.px, ry * 0.18);
    c.lineCap = 'round';
    c.beginPath();
    c.moveTo(xr + shake, cy + ry * 0.2);
    if (pose.heldFast) c.lineTo(-len / 2, tipY);
    else c.quadraticCurveTo(xr - tailLen * 0.5, cy + ry * 1.6, -len / 2, tipY);
    c.stroke();
  } else {
    const end = { x: xr - tailLen + shake, y: cy + ry * (pose.agitated ? -0.4 : 0.6) };
    stroke(c, [xr + shake, cy - ry * 0.3, end.x, end.y], tailCol, Math.max(p.px, ry * 0.12));
    disc(c, end.x, end.y, Math.max(p.px, ry * 0.14), col(coat.shade));
  }

  // The body: a haunch and a back, or a shoulder hump on a boar.
  const bodyCol = col(coat.coat);
  ellipse(c, bx, cy, bodyLen / 2, ry, 0, bodyCol, col(INK), edge);
  if (look.bristles) ellipse(c, xr + bodyLen * 0.68 + shake, cy - ry * 0.12, bodyLen * 0.33, ry * 1.1, 0, bodyCol, col(INK), edge);
  else ellipse(c, xr + bodyLen * 0.3 + shake, cy + ry * 0.02, bodyLen * 0.3, ry * 1.06, 0, bodyCol, col(INK), edge);
  // Cover the inner outlines, then shade the belly.
  const inner = (r: number) => Math.max(0, r - edge);
  ellipse(c, bx, cy, inner(bodyLen / 2), inner(ry), 0, bodyCol);
  if (look.bristles) ellipse(c, xr + bodyLen * 0.68 + shake, cy - ry * 0.12, inner(bodyLen * 0.33), inner(ry * 1.1), 0, bodyCol);
  else ellipse(c, xr + bodyLen * 0.3 + shake, cy + ry * 0.02, inner(bodyLen * 0.3), inner(ry * 1.06), 0, bodyCol);
  if (p.detail) ellipse(c, bx, cy + ry * 0.55, bodyLen * 0.38, ry * 0.32, 0, col(coat.shade));
  if (coat.hood) ellipse(c, xr + bodyLen * 0.85 + shake, cy - ry * 0.05, bodyLen * 0.22, ry * 0.95, 0, col(coat.hood));

  // Hackles: up along the back when agitated, a low bristle line on a boar otherwise.
  if (look.bristles || pose.agitated) {
    const n = Math.max(4, Math.round(bodyLen / (span * 0.07)));
    const tall = pose.agitated ? ry * 0.45 : ry * 0.16;
    for (let i = 1; i < n; i++) {
      const v = i / n;
      const x = xr + bodyLen * (0.15 + v * 0.75) + shake;
      const top = cy - ry * (look.bristles ? 1.1 : 1) * Math.sqrt(Math.max(0, 1 - ((v - 0.55) * 1.6) ** 2));
      stroke(c, [x, top + tall * 0.3, x - span * 0.02, top - tall], col(look.bristles ? coat.shade : INK), Math.max(p.px, span * 0.018));
    }
  }

  // The head, lowered when placid or asleep, raised when agitated.
  const nx = xr + span * 0.96 + shake;
  const neck = { x: xr + bodyLen * 0.92 + shake, y: cy - ry * 0.3 };
  const hr = ry * (look.snout === 'disc' ? 0.85 : 0.72);
  const nose = { x: len / 2 + shake, y: cy + ry * 0.35 + head * ry * 2 };
  const headCol = col(coat.hood ?? coat.coat);
  c.beginPath();
  c.moveTo(neck.x, neck.y - hr);
  c.quadraticCurveTo(nx - span * 0.05, neck.y - hr * 0.6 + head * ry, nose.x, nose.y - hr * 0.25);
  c.lineTo(nose.x, nose.y + hr * 0.15);
  c.quadraticCurveTo(nx - span * 0.1, neck.y + hr * 1.2 + head * ry, neck.x - hr * 0.3, neck.y + hr);
  c.closePath();
  c.fillStyle = headCol;
  c.fill();
  c.strokeStyle = col(INK);
  c.lineWidth = edge;
  c.stroke();
  if (look.snout === 'disc') {
    ellipse(c, nose.x, nose.y - hr * 0.05, hr * 0.16, hr * 0.3, 0, col(coat.skin), col(INK), edge);
    if (p.detail) {
      disc(c, nose.x, nose.y - hr * 0.15, hr * 0.05, col(INK));
      disc(c, nose.x, nose.y + hr * 0.05, hr * 0.05, col(INK));
    }
  } else disc(c, nose.x, nose.y - hr * 0.05, Math.max(p.px * 0.7, hr * 0.16), col(coat.skin));
  if (look.tusks) {
    const tx = nose.x - hr * 0.45;
    const ty = nose.y + hr * 0.15;
    stroke(c, [tx, ty, tx + hr * 0.15, ty - hr * 0.35, tx + hr * 0.02, ty - hr * 0.55], col('#efe7d2'), Math.max(p.px, hr * 0.12));
  }

  // The ear: up, or laid back when agitated.
  const ex = neck.x + hr * 0.2;
  const ey = neck.y - hr * 0.75 + head * ry * 0.5;
  const back = (pose.agitated ? -0.9 : 0) + (look.ear === 'point' ? -0.45 : 0);
  if (look.ear === 'round') {
    ellipse(c, ex, ey - hr * 0.25, hr * 0.42, hr * 0.5, back, col(coat.skin), col(INK), edge);
  } else {
    c.save();
    c.translate(ex, ey);
    c.rotate(back);
    c.beginPath();
    c.moveTo(-hr * 0.25, 0);
    c.lineTo(-hr * 0.05, -hr * 0.6);
    c.lineTo(hr * 0.25, 0);
    c.closePath();
    c.fillStyle = col(coat.shade);
    c.fill();
    c.restore();
  }

  // The eye: open, shut (asleep), half shut (placid), under a slanted brow (agitated).
  const eye = { x: neck.x + (nose.x - neck.x) * 0.45, y: neck.y + (nose.y - neck.y) * 0.4 - hr * 0.25 };
  const er = Math.max(p.px * 0.8, hr * 0.14);
  if (lying || pose.placid) {
    c.strokeStyle = col(INK);
    c.lineWidth = Math.max(p.px, er * 0.6);
    c.beginPath();
    c.arc(eye.x, eye.y - er * 0.4, er, 0.15 * Math.PI, 0.85 * Math.PI);
    c.stroke();
  } else {
    disc(c, eye.x, eye.y, er, col(coat.eye));
    if (pose.agitated) stroke(c, [eye.x - er * 1.6, eye.y - er * 2.2, eye.x + er * 1.4, eye.y - er * 0.9], col(INK), Math.max(p.px, er * 0.6));
  }
  if (p.detail && look.snout === 'point' && !lying) {
    for (const k of [-1, 1]) stroke(c, [nose.x - hr * 0.1, nose.y, nose.x + hr * 0.5, nose.y + k * hr * 0.25], col('#8a837a'), p.px * 0.8);
  }

  return { x0: -len / 2, x1: len / 2, top: Math.min(cy - ry * 1.15, ey - hr * 0.8), belly: -legLen, head: nose.x };
}
