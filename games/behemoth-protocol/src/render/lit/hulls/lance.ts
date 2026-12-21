import { Rng } from '../../../sim/rng';
import { CASEMATE, FRONT, halfW, HULL, OUTER, PROW, STERN, TREAD } from '../../hulls/lance';
import { PAL } from '../../palette';
import { BH, TURRET_BARREL } from '../../placeholder';
import { behemothPictures, stub, treadFrame } from '../behemoth';
import type { Entry, LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { derive, dome, inset, paint, rgbaOf, type LitPicture } from '../picture';
import { faceOf, wearSheet } from './shared';

/**
 * The Lance as lit pictures (SPEC §11.5): a long, low wedge, one steel gunmetal for all of it, every
 * facet in its heights. Its hull is two faces falling from a ridge down the centerline to their edges
 * with a flat aft deck between them, the reactor's housing sunk in that deck, seams and vents
 * grooved in; the plates and their wear are cut from it as the old art cuts them; its tread pods
 * are the Class II's lowered (they show only where they run out behind the stern); the prow is a
 * blade over the nose and the casemate a hip-roofed housing, each with its charred stub where the
 * old art has one; and the guns on mounts of their own (the casemate's, and the spinal guns of the
 * other main-gun fits) are the shared barrels with a mantlet at the pivot. Everything is the old
 * art's shape, pixel for pixel. The shared guns stand as on the Class II's deck and the view
 * rides them down to this one (`HEIGHTS.lance.deck`).
 */

const L = HEIGHTS.lance;
const B = HEIGHTS.behemoth;
const STEEL: string = PAL.steelMid;

// ── The hull ─────────────────────────────────────────────────────────────────────────────────

const CY = HULL.h / 2;
const upper = (y: number) => y + 0.5 < CY;
const smooth = (t: number) => {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
};

/**
 * The deck's height at a pixel: each face a plane falling from the ridge to its edge. Aft of the
 * ridge the deck is flat between the faces' strips, a little under the ridge, and the two meet in
 * a ramp from texture x 10 to 16.
 */
function deckZ(x: number, y: number): number {
  const hw = halfW(x + 0.5);
  const d = Math.abs(y + 0.5 - CY);
  const t = smooth((x - 10) / 6);
  const top = L.aft + (L.ridge - L.aft) * t;
  const flat = Math.max(0, (hw - 4) * (1 - t));
  return d <= flat ? top : L.edge + (top - L.edge) * (1 - Math.min(1, (d - flat) / Math.max(1, hw - flat)));
}

const inHull = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= halfW(x + 0.5);
const inner = (x: number, y: number) => Math.abs(y + 0.5 - CY) <= halfW(x + 0.5) - 1;

function hull(): LitPicture {
  const { w, h } = HULL;
  return paint(w, h, (p) => {
    p.shape(inHull, STEEL, deckZ, PAL.outline);
    const groove = (x: number, y: number) => {
      p.mark(x, y, PAL.steelDark);
      p.lift(x, y, deckZ(x, y) - L.seam);
    };
    // A plate seam three in from each face, the length of the hull.
    for (let x = STERN + 1; x < w - 6; x++) {
      const off = Math.round(halfW(x + 0.5) - 3);
      if (off < 2) continue;
      groove(x, Math.floor(CY - off));
      groove(x, Math.floor(CY + off));
    }
    // Seams across each face where the front plate meets the flank plate, and the stern band's edge.
    for (const x0 of [FRONT, STERN]) {
      for (let y = 1; y < h - 1; y++) {
        if (!inner(x0, y) || (x0 === FRONT && Math.abs(y + 0.5 - CY) < halfW(x0 + 0.5) - 5)) continue;
        groove(x0, y);
      }
    }
    // Vents either side of the spine on the aft deck.
    for (let x = 6; x < 18; x += 3) {
      for (const y of [CY - 9, CY - 8, CY + 7, CY + 8]) {
        if (!inner(x, y)) continue;
        p.mark(x, y, PAL.steelDark);
        p.lift(x, y, deckZ(x, y) - L.seam);
      }
    }
    // The reactor's housing aft, sunk in the deck (its glow is a sprite).
    p.disc(11, CY, 5.5, PAL.outline, deckZ);
    p.disc(11, CY, 4.5, PAL.steelDark, (x, y) => deckZ(x, y) - L.well);
    // Power conduits up each face inside its seam, from the reactor to the prow.
    for (let x = 16; x < w - 8; x++) {
      if (x % 6 === 5) continue;
      const off = Math.round(halfW(x + 0.5) - 5);
      if (off < 2) continue;
      p.mark(x, Math.floor(CY - off), PAL.glowDim);
      p.mark(x, Math.floor(CY + off), PAL.glowDim);
    }
    // Sensor eyes either side of the ridge, behind the prow.
    for (const y of [CY - 3, CY + 2]) {
      p.mark(w - 16, y, PAL.glow);
      p.mark(w - 17, y, PAL.glowDim);
    }
  });
}

function hullParts(): Entry[] {
  const body = hull();
  const face = faceOf(body);
  const strip = (x: number, y: number) => Math.abs(y + 0.5 - CY) >= halfW(x + 0.5) - 5;
  const front = (x: number) => x > FRONT;
  const flank = (x: number, y: number) => x >= STERN && x <= FRONT && strip(x, y);
  const cut = (keep: (x: number, y: number) => boolean) => derive(body, (x, y, c, z) => (keep(x, y) ? [c, z] : null));
  return [
    ['ln_hull', body],
    ['ln_plate_frontLeft', cut((x, y) => front(x) && upper(y))],
    ['ln_plate_frontRight', cut((x, y) => front(x) && !upper(y))],
    ['ln_plate_left', cut((x, y) => flank(x, y) && upper(y))],
    ['ln_plate_right', cut((x, y) => flank(x, y) && !upper(y))],
    ['ln_plate_rear', cut((x) => x < STERN)],
    ['ln_wear_frontLeft', wearSheet(body, (x, y) => face(x, y) && x > FRONT + 1 && upper(y), 5, 41)],
    ['ln_wear_frontRight', wearSheet(body, (x, y) => face(x, y) && x > FRONT + 1 && !upper(y), 5, 44)],
    ['ln_wear_left', wearSheet(body, (x, y) => face(x, y) && flank(x, y) && x > STERN && upper(y), 3, 45)],
    ['ln_wear_right', wearSheet(body, (x, y) => face(x, y) && flank(x, y) && x > STERN && !upper(y), 3, 46)],
    ['ln_wear_rear', wearSheet(body, (x, y) => face(x, y) && x < STERN, 2, 42)],
  ];
}

// ── The tread pods ───────────────────────────────────────────────────────────────────────────

/** A picture with every height and underside scaled by `k`. */
function scaled(src: LitPicture, k: number): LitPicture {
  return { w: src.w, h: src.h, rgba: src.rgba, height: src.height.map((z) => z * k), ...(src.under ? { under: src.under.map((z) => z * k) } : {}) };
}

/** A pod `w`×`h` as the Class II's, lowered to the Lance's. */
const pod = (f: number, w: number, h: number) => scaled(treadFrame(f, w, h), L.pods);

/**
 * A wrecked pod `w`×`h` (`<key>_wreck`, as the old `makeTreadWreck`): the track run off most of the
 * outer edge with bare road wheels where it was, the skirt torn open near the back and scorched.
 */
function podWreck(w: number, h: number): LitPicture {
  const rng = new Rng(w * 31 + h);
  const keep = w - 22;
  const tear = Math.floor(w * 0.3);
  const wheel = (x: number) => {
    for (let x0 = 3; x0 + 5 < keep - 4; x0 += 8) if (x >= x0 && x < x0 + 5) return 1.5 + 2.5 * dome(1 - Math.abs(x + 0.5 - (x0 + 2.5)) / 2.5);
    return 0;
  };
  const whole = pod(0, w, h);
  return derive(whole, (x, y, c, z) => {
    // Where the track has gone: the road wheels, and the ground between them.
    if (y < 4 && x < keep) return wheel(x) ? [rgbaOf(y === 0 || y === 4 ? PAL.outline : PAL.steelDark), wheel(x) * L.pods] : null;
    // The skirt torn open near the back, the dark works showing through.
    const deep = Math.min(h - 2, 4 + Math.round(Math.min(x - tear, tear + 8 - x) * 0.9 + rng.next()));
    if (y >= 4 && x >= tear && x < tear + 9 && y < deep) return [rgbaOf(PAL.tread), 2 * L.pods];
    return rng.chance(0.18) ? [rgbaOf('#1d1916'), z] : [c, z];
  });
}

function podParts(): Entry[] {
  const frames = Array.from({ length: BH.tread.frames }, (_, f) => f);
  return [
    ['ln_tread', frames.map((f) => pod(f, TREAD.w, TREAD.h))],
    ['ln_tread_wreck', podWreck(TREAD.w, TREAD.h)],
    ['ln_tread_outer', frames.map((f) => pod(f, OUTER.w, OUTER.h))],
    ['ln_tread_outer_wreck', podWreck(OUTER.w, OUTER.h)],
  ];
}

// ── The prow and the casemate ────────────────────────────────────────────────────────────────

/** The prow's blade: a chevron plate over the nose, its outer edge a chamfer, riveted along its back. */
function prow(): LitPicture {
  const { w, h } = PROW;
  const c = h / 2;
  // A shade outside the faces' slope, so the blade sits over the hull's edge.
  const reach = (x: number) => 0.8 + (w - x) * (HULL.stern / HULL.w) + 0.6;
  const blade = (x: number, y: number) => {
    const d = Math.abs(y + 0.5 - c);
    return d <= reach(x + 0.5) && d >= reach(x + 0.5) - 2.6;
  };
  const d = inset(w, h, blade);
  return paint(w, h, (p) => {
    p.shape(blade, STEEL, (x, y) => L.bladeEdge + (L.blade - L.bladeEdge) * Math.min(1, (d[y * w + x]! - 1) / 1.5), PAL.outline);
    for (const x of [2, 6, 10]) {
      const k = Math.round(reach(x + 0.5) - 2);
      for (const y of [c - k - 1, c + k]) if (p.opaque(x, y)) p.lift(x, y, p.z(x, y) + L.rivet);
    }
  });
}

/** The casemate: a low hip-roofed housing over the centerline, the gun's port at its front. */
function casemate(): LitPicture {
  const { w, h } = CASEMATE;
  const ch = h / 2;
  const half = (x: number) => (x < 3 ? ch - 3 + x : x > w - 5 ? ch - (x - (w - 5)) : ch);
  const inside = (x: number, y: number) => Math.abs(y + 0.5 - ch) <= half(x + 0.5);
  const d = inset(w, h, inside);
  const roof = (x: number, y: number) => L.casemateFoot + (L.casemate - L.casemateFoot) * Math.min(1, (d[y * w + x]! - 1) / (ch - 1));
  return paint(w, h, (p) => {
    p.shape(inside, STEEL, roof, PAL.outline);
    for (let y = 3; y < h - 3; y++) {
      p.mark(4, y, PAL.steelDark);
      p.lift(4, y, roof(4, y) - HEIGHTS.behemoth.seam);
    }
    p.rect(w - 4, ch - 2, 2, 4, PAL.outline, (x, y) => roof(x, y) - L.port);
    p.mark(2, ch - 3, PAL.glow);
    p.mark(2, ch + 2, PAL.glow);
  });
}

// ── The guns on mounts of their own ──────────────────────────────────────────────────────────

/** A barrel's heat glow (as the old `makeHeatMask`): its shape in white from `fromX` on, brightest at the muzzle, at its heights. */
function heat(src: LitPicture, fromX: number): LitPicture {
  return derive(src, (x, _y, _c, z) => (x < fromX ? null : [[255, 255, 255, Math.round(255 * (0.35 + (0.65 * (x - fromX)) / Math.max(1, src.w - 1 - fromX)))], z]));
}

/**
 * Every main gun on a mount of its own (the casemate), as the old art makes it: the turret's barrel
 * run out from the pivot at the middle of the picture, a mantlet round the pivot (carried clear of
 * the casemate with the barrel), the charred stub and the heat mask of it. The barrels are the
 * shared ones (`behemoth` family), as on the Class II's deck.
 */
function spinalGuns(): Entry[] {
  const shared = new Map(behemothPictures().flatMap(([key, p]): [string, LitPicture][] => (Array.isArray(p) || p instanceof Map ? [] : [[key, p as LitPicture]])));
  const out: Entry[] = [];
  Object.entries(TURRET_BARREL).forEach(([id, barrel], i) => {
    if (!barrel) return;
    const src = shared.get(barrel.key);
    if (!src) throw new Error(`no lit barrel ${barrel.key}`);
    const half = barrel.w + 2;
    const w = half * 2;
    const under = new Float32Array(w * barrel.h);
    const gun = paint(w, barrel.h, (p) => {
      for (let y = 0; y < barrel.h; y++) {
        for (let x = 0; x < barrel.w; x++) {
          const k = y * barrel.w + x;
          if (src.rgba[k * 4 + 3] === 0) continue;
          p.px(half + 2 + x, y, '#000000', src.height[k]!);
          p.rgba.set(src.rgba.subarray(k * 4, k * 4 + 4), (y * w + half + 2 + x) * 4);
          under[y * w + half + 2 + x] = src.under![k]!;
        }
      }
      // The mantlet round the pivot, carried at the barrel's own height.
      p.rect(half - 2, 0, 4, barrel.h, PAL.outline, B.ring - 0.6);
      p.rect(half - 1, 1, 2, barrel.h - 2, STEEL, B.ring);
    });
    for (let i2 = 0; i2 < w * barrel.h; i2++) if (gun.height[i2]! > 0 && !under[i2]) under[i2] = Math.min(B.barrelUnder, gun.height[i2]! - 1);
    const mount: LitPicture = { ...gun, under };
    const key = `wpn_${id}`;
    out.push([key, mount], [`${key}_stub`, stub(mount, 72 + i, half + 2 + barrel.stub)]);
    // The missile does not glow: its mask would be empty, and the family exempts it.
    if (half + 2 + barrel.heatFrom < w) out.push([`${key}_heat`, heat(mount, half + 2 + barrel.heatFrom)]);
  });
  return out;
}

export const FAMILY: LitFamily = {
  id: 'hull-lance',
  title: 'The Lance',
  pictures: () => [...hullParts(), ...podParts(), ['ln_prow', prow()], ['ln_prow_stub', stub(prow(), 71, Infinity, 0.25)], ['ln_casemate', casemate()], ...spinalGuns()],
  overlays: ['ln_wear_frontLeft', 'ln_wear_frontRight', 'ln_wear_left', 'ln_wear_right', 'ln_wear_rear'],
  // The prow's blade is the tallest thing at the nose and the faces close in to a point there, so
  // the Class II's places (7 back, 6 out) would hang the lamps in the air beside it: they sit on
  // the blade's shoulders instead, over it.
  hullLamps: { lance: { prow: { inset: 12, side: 4.5, z: 8.4 } } },
  pending: [],
  exempt: {
    wpn_ballisticMissile_heat: 'never shows: the missile does not glow with heat, and its old mask is empty (its heat starts at the picture’s end)',
  },
};
