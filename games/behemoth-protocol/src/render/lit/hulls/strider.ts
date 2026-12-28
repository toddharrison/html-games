import { CORNERS, halfW, HIP, knuckle, LEG_SHEET, LEG_STATES, legFrame, legJoints, OFFSETS, SEAMS, ST, seamAt, FLANK_ROWS } from '../../hulls/strider';
import { PAL } from '../../palette';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { dome, paint, type LitPainter, type LitPicture } from '../picture';
import { compositePlates, paints, type HullPlates, type PlateCut } from './kinds';
import { faceOf, topRows, wearSheet } from './shared';

/**
 * The Strider as lit pictures (SPEC §11.5): a faceted pod slung high between four jointed legs, one
 * gunmetal for all the steel, every facet and joint in its heights. The body's roof falls from its
 * spine to its edges and to the tip of the head, and **it has open air under all of it**, down to
 * the ground between the legs, so a low sun passes under it and its shadow is a pod on legs; its
 * plates and wear are cut from it as the old art cuts them. A leg is a limb from the hip (inside the
 * body's slab) up to the knee and down to the foot, round across, in every place of its stride, planted
 * and lifted, sound and damaged, and folded when lost; a lifted foot and the low part of its shin
 * have air under them, a planted foot stands on the ground. The shadow the old art painted under a
 * planted foot is gone (the light throws it). The footprint it presses is a flat stain, exempt.
 */

const S = HEIGHTS.strider;
const STEEL: string = PAL.steelMid;
/** A damaged limb's plating: scorched. */
const SCORCH = '#3d342e';

const CY = ST.body.h / 2;
const hx = (x: number) => x + ST.body.w / 2;
const hy = (y: number) => y + CY;
const inBody = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= halfW(x + 0.5);

/** The roof: a ridge down the spine falling to the edges, and falling again along the head to its tip. */
function roofZ(x: number, y: number): number {
  const across = Math.min(1, Math.abs(y + 0.5 - CY) / Math.max(1, halfW(x + 0.5)));
  const roof = S.edge + (S.spine - S.edge) * (1 - across);
  const t = x > 29 ? (x - 29) / (ST.body.w - 30) : 0;
  return roof + (S.head - roof) * Math.min(1, t);
}

function body(): LitPicture {
  const { w, h } = ST.body;
  const hull = paint(w, h, (p) => {
    p.shape(inBody, STEEL, roofZ, PAL.outline);
    const inside = (x: number, y: number) => x >= 0 && y >= 0 && x < w && y < h && Math.abs(y + 0.5 - CY) <= halfW(x + 0.5) - 1;
    // Chevron facet seams: grooves.
    for (const x0 of SEAMS) {
      for (let y = 1; y < h - 1; y++) {
        const x = seamAt(x0, y);
        if (!inside(x, y) || Math.abs(y + 0.5 - CY) < 1.5) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, roofZ(x, y) - S.seam);
      }
    }
    // The sensor eyes on the head: domes, each with its light.
    for (const y of [CY - 3, CY + 2]) {
      const eye = (x: number, j: number) => roofZ(x, j) + S.eye * dome(1 - Math.hypot(x + 0.5 - hx(17), j + 0.5 - (y + 0.5)) / 1.6);
      p.disc(hx(17), y + 0.5, 1.6, PAL.outline, eye);
      p.mark(hx(17), y, PAL.glow);
    }
    // The hip knuckles at the body's corners, where the legs hang: rounded housings standing over the roof.
    for (const c of CORNERS) {
      const k = knuckle(c);
      const cap = (x: number, j: number) => roofZ(x, j) + S.knuckle * dome(1 - Math.hypot(x + 0.5 - hx(k.x), j + 0.5 - hy(k.y)) / 2.6);
      p.disc(hx(k.x), hy(k.y), 2.6, PAL.outline, cap);
      p.disc(hx(k.x), hy(k.y), 1.8, PAL.steelDark, cap);
      p.mark(Math.floor(hx(k.x)), Math.floor(hy(k.y)), PAL.glowDim);
    }
    // The reactor's housing at the stern, sunk in the roof (its glow is a sprite).
    p.disc(hx(ST.glowX) + 0.5, CY, 3.2, PAL.outline, roofZ);
    p.disc(hx(ST.glowX) + 0.5, CY, 2.4, PAL.steelDark, (x, y) => roofZ(x, y) - S.well);
    // Power conduits forward from the reactor to the hips and the head.
    for (let x = 6; x < 33; x++) {
      if (x % 6 === 5) continue;
      p.mark(x, CY - 6, PAL.glowDim);
      p.mark(x, CY + 5, PAL.glowDim);
    }
    p.hollow(S.belly);
  });
  return hull;
}

/** The Strider's three plates, cut from its body, and their wear (render/lit/hulls/kinds.ts). */
export function striderPlates(): HullPlates {
  const hull = body();
  const face = faceOf(hull);
  const front = (x: number, y: number) => x > seamAt(SEAMS[2], y);
  const rear = (x: number, y: number) => x < 7 - Math.abs(y + 0.5 - CY) * 0.3;
  const leftHalf = (y: number) => y + 0.5 < CY;
  const thigh = thighs();
  return {
    prefix: 'st',
    body: hull,
    surface: roofZ,
    brick: [2, 2],
    plates: [
      { arc: 'frontLeft', keep: (x, y) => front(x, y) && leftHalf(y), wear: [(x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && leftHalf(y), 3, 51] },
      { arc: 'frontRight', keep: (x, y) => front(x, y) && !leftHalf(y), wear: [(x, y) => face(x, y) && x > seamAt(SEAMS[2], y) + 1 && !leftHalf(y), 3, 54] },
      { arc: 'rear', keep: rear, wear: [(x, y) => face(x, y) && rear(x - 1, y), 3, 52] },
    ],
    // A flank is the body's edge rows between the plates (the far one the near mirrored, as its wear
    // is), and the legs on that side: each thigh's shell in the kind's colour, the knee, shin, and foot their own.
    sides: [
      { key: 'st_hull', pictures: hull, cover: (_p, x, y) => y < FLANK_ROWS && !front(x, y) && !rear(x, y), look: { surface: roofZ }, mirror: FLANK_ROWS },
      { key: 'st_leg', pictures: legSheet(), cover: (pic, x, y, frame) => thigh[frame]!(x, y) && paints(pic, x, y, STEEL), look: { colour: 'main' } },
    ],
    sideWear: [{ key: 'st_wear_flank', w: ST.body.w, h: FLANK_ROWS, parts: [{ piece: 'st_hull', x: 0, wear: FLANK_WEAR }] }],
  };
}

/** Where a flank's wear lies on the body's edge rows, marks a stage, and seed. */
const FLANK_WEAR: PlateCut['wear'] = [(x, y) => x >= 9 && x < 30 && y >= 1 && y < FLANK_ROWS - 1, 4, 53];

function bodyParts(): Entry[] {
  const plates = striderPlates();
  const hull = plates.body;
  return [
    ['st_hull', hull],
    ...compositePlates(plates),
    // The flanks' wear is along the body's edge between the hips (the right one is this flipped).
    ['st_wear_flank', wearSheet(topRows(hull, FLANK_ROWS), ...FLANK_WEAR)],
  ];
}

// ── The legs ─────────────────────────────────────────────────────────────────────────────────

type P = { x: number; y: number };

/**
 * A thick limb from `a` to `b` (sheet pixels), every pixel whose centre is within `r` of the line, at
 * a height that runs from `za` to `zb` along it and rises `S.round` over it in the middle across.
 */
function limb(p: LitPainter, a: P, b: P, r: number, color: string, za: number, zb: number): void {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const len2 = Math.max(1e-9, dx * dx + dy * dy);
  for (let y = Math.floor(Math.min(a.y, b.y) - r); y <= Math.ceil(Math.max(a.y, b.y) + r); y++) {
    for (let x = Math.floor(Math.min(a.x, b.x) - r); x <= Math.ceil(Math.max(a.x, b.x) + r); x++) {
      const t = Math.min(1, Math.max(0, ((x + 0.5 - a.x) * dx + (y + 0.5 - a.y) * dy) / len2));
      const dist = Math.hypot(x + 0.5 - (a.x + dx * t), y + 0.5 - (a.y + dy * t));
      if (dist <= r) p.px(x, y, color, za + (zb - za) * t + S.round * dome(1 - dist / Math.max(r, 0.5)));
    }
  }
}

/** A round pad, a foot or a knee: its outline at `r + 0.8`, its plating `r`, a dome from `z`. */
function joint(p: LitPainter, at: P, r: number, color: string, z: number): void {
  const cap = (x: number, y: number) => z + 0.8 * dome(1 - Math.hypot(x + 0.5 - at.x, y + 0.5 - at.y) / r);
  p.disc(at.x, at.y, r + 0.8, PAL.outline, (x, y) => cap(x, y) - S.rim);
  p.disc(at.x, at.y, r, color, cap);
}

/** One place along the stride: the fore-left leg, sound or damaged, planted or lifted, `off` along the hull. */
function leg(state: number, lifted: boolean, off: number): LitPicture {
  const { w, h } = LEG_SHEET;
  const sheet = (q: P): P => ({ x: q.x - LEG_SHEET.x, y: q.y - LEG_SHEET.y });
  const j = legJoints(lifted, off);
  const [hip, knee, foot] = [sheet(j.hip), sheet(j.knee), sheet(j.foot)];
  // The damaged shin is bent at its middle.
  const mid = { x: (knee.x + foot.x) / 2 + (state ? 1 : 0), y: (knee.y + foot.y) / 2 + (state ? 1 : 0) };
  const plating = state ? SCORCH : STEEL;
  const [zKnee, zFoot] = [lifted ? S.kneeLifted : S.knee, lifted ? S.footLifted : S.foot];
  const zMid = (zKnee + zFoot) / 2;
  const pic = paint(w, h, (p) => {
    // The shin and its foot, then the thigh over them and the knee on top: each outline under its plating, on the same centre line.
    limb(p, knee, mid, 1.5, PAL.outline, zKnee - S.rim, zMid - S.rim);
    limb(p, mid, foot, 1.5, PAL.outline, zMid - S.rim, zFoot - S.rim);
    limb(p, knee, mid, 0.5, plating, zKnee, zMid);
    limb(p, mid, foot, 0.5, plating, zMid, zFoot);
    joint(p, foot, 1.5, plating, zFoot);
    if (state) p.mark(Math.floor(mid.x), Math.floor(mid.y), PAL.hole);
    limb(p, hip, knee, 2.1, PAL.outline, S.hip - S.rim, zKnee - S.rim);
    limb(p, hip, knee, 1.1, plating, S.hip, zKnee);
    if (state) p.mark(Math.floor((hip.x + knee.x) / 2), Math.floor((hip.y + knee.y) / 2), PAL.ash);
    joint(p, knee, 1.5, plating, zKnee);
    p.mark(Math.floor(knee.x), Math.floor(knee.y), state ? PAL.amber : PAL.glow);
  });
  if (!lifted) return pic;
  // A lifted foot and the low part of its shin are in the air: light passes under them.
  const under = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    const z = pic.height[i]!;
    if (z > 0 && z <= S.footLifted + 2) under[i] = Math.max(0, z - S.air);
  }
  return { ...pic, under };
}

/** Lost: the leg folded up under the hip, the shin hanging back along the body, charred. */
function legWreck(): LitPicture {
  const { w, h } = LEG_SHEET;
  const sheet = (q: P): P => ({ x: q.x - LEG_SHEET.x, y: q.y - LEG_SHEET.y });
  const hip = sheet(HIP);
  const knee = sheet({ x: HIP.x + 3, y: HIP.y - 5 });
  const foot = sheet({ x: HIP.x - 1, y: HIP.y - 4 });
  const zKnee = S.hip + 0.5;
  const zFoot = S.hip - 1;
  return paint(w, h, (p) => {
    limb(p, hip, knee, 2.1, PAL.outline, S.hip - S.rim, zKnee - S.rim);
    limb(p, knee, foot, 1.5, PAL.outline, zKnee - S.rim, zFoot - S.rim);
    limb(p, hip, knee, 1.1, PAL.ashLight, S.hip, zKnee);
    limb(p, knee, foot, 0.5, PAL.ash, zKnee, zFoot);
    p.mark(Math.floor(knee.x), Math.floor(knee.y), PAL.hole);
    p.mark(Math.floor(foot.x), Math.floor(foot.y), PAL.steelDark);
  });
}

/** Each place of the stride, sound and damaged, in the sheet's order. */
function legSheet(): LitPicture[] {
  const frames: LitPicture[] = [];
  for (let state = 0; state < LEG_STATES; state++) {
    for (const lifted of [false, true]) for (const off of OFFSETS) frames[legFrame(state, lifted, off)] = leg(state, lifted, off);
  }
  return frames;
}

/** Each frame's thigh, from the hip to the knee's pad: the leg's shell, which armor covers (the knee, shin, and foot are the mechanism). */
function thighs(): ((x: number, y: number) => boolean)[] {
  const out: ((x: number, y: number) => boolean)[] = [];
  for (let state = 0; state < LEG_STATES; state++) {
    for (const lifted of [false, true]) {
      for (const off of OFFSETS) {
        const j = legJoints(lifted, off);
        const [hip, knee] = [j.hip, j.knee].map((q) => ({ x: q.x - LEG_SHEET.x, y: q.y - LEG_SHEET.y }));
        const [dx, dy] = [knee!.x - hip!.x, knee!.y - hip!.y];
        const len2 = Math.max(1e-9, dx * dx + dy * dy);
        out[legFrame(state, lifted, off)] = (x, y) => {
          const t = Math.min(1, Math.max(0, ((x + 0.5 - hip!.x) * dx + (y + 0.5 - hip!.y) * dy) / len2));
          const along = Math.hypot(x + 0.5 - (hip!.x + dx * t), y + 0.5 - (hip!.y + dy * t));
          return along <= 1.1 && Math.hypot(x + 0.5 - knee!.x, y + 0.5 - knee!.y) > 1.5;
        };
      }
    }
  }
  return out;
}

function legParts(): Entry[] {
  return [['st_leg', legSheet()], ['st_leg_wreck', legWreck()]];
}

// ── The deck bay's hatch ─────────────────────────────────────────────────────────────────────

/** The roof at the hatch's centre: it stands on it. */
const ROOF = (() => {
  const at = { x: hx(-9), y: CY };
  return roofZ(Math.floor(at.x), Math.floor(at.y));
})();

/** An open well (empty), a lid with its module's light (full), charred (wrecked): three frames. */
function hatch(): LitPicture[] {
  const n = ST.hatch;
  return [0, 1, 2].map((f) =>
    paint(n, n, (p) => {
      p.rect(0, 0, n, n, PAL.outline, ROOF + S.coaming);
      if (f === 0) {
        // A coaming round an empty well, whose floor is the roof.
        p.rect(1, 1, n - 2, n - 2, PAL.hole, ROOF);
        p.mark(1, 1, PAL.steelDark);
      } else if (f === 1) {
        p.rect(1, 1, n - 2, n - 2, STEEL, ROOF + S.lid);
        p.rect(2, 3, n - 4, 1, PAL.glow, ROOF + S.lid);
      } else {
        p.rect(1, 1, n - 2, n - 2, PAL.ash, ROOF + S.ash);
        p.px(2, 2, PAL.hole, ROOF);
        p.px(4, 4, PAL.hole, ROOF);
        p.px(3, 5, PAL.ashLight, ROOF + S.ash + 0.2);
      }
    }),
  );
}

export const FAMILY: LitFamily = {
  id: 'hull-strider',
  title: 'The Strider',
  pictures: () => [...bodyParts(), ...legParts(), ['st_hatch', hatch()]],
  overlays: ['st_wear_frontLeft', 'st_wear_frontRight', 'st_wear_rear', 'st_wear_flank'],
  // The head is narrow where the Class II's lamps would stand, and they would hang in the air off
  // its sides: they sit on its shoulders, over the sensor eyes, instead.
  hullLamps: { strider: { prow: { inset: 10, side: 3.5, z: 11.8 } } },
  pending: [],
  exempt: {
    st_foot: 'a footprint pressed into the ground: a flat stain, one dark tone laid thin, with no light painted in it (as a tread’s mark)',
  },
};
