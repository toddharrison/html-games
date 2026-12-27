import type { ArmorArc } from '../../../content/chassis';
import type { ArmorKind } from '../../../content/upgrades';
import { Rng, hashSeed } from '../../../sim/rng';
import { ARMOR_STAGES } from '../../effects/statusFx';
import { PAL } from '../../palette';
import type { Entry } from '../family';
import { HEIGHTS } from '../heights';
import { derive, paint, rgbaOf, type LitPicture, type Rgba } from '../picture';
import { wearSheet } from './shared';

/**
 * The hull's armor plates in the look of the armor fitted (SPEC §5.7 "Seen on the hull", §16 Q105;
 * docs/features/14-hull-art.md "Kinds of armor on the plates"). Every hull's family says what its
 * plates are (`HullPlates`: the body they are cut from, its surface, and each plate's cut and wear);
 * composite's pictures are cut from the body as they always were (`compositePlates`), and each kind's
 * (`kindPlates`) are the same plates, the same painted pixels alpha for alpha, with only their face
 * changed: the three ideas the same on every hull, a reactive brick sized to the hull's plates.
 *
 * What a plate's face is: its pixels at the armor's surface, steel, a groove, or a conduit painted on
 * it. What stands out of the surface or is sunk in it (a reactor's housing, a fin, a sensor pod, a bay
 * well, a barbette) stays where it is, its steel in the kind's tone; the dark outline stays on every
 * kind. Each kind's face stands no lower than composite's at any pixel and no more than
 * `HEIGHTS.armor.most` over it: a plate is drawn over the body, which is composite's, and the taller
 * stands (render/light/heights.ts `place`).
 */

const A = HEIGHTS.armor;

/** Each kind's colours. */
export const KIND_TONES = {
  /**
   * Face-hardened: a blued steel, blue-black and cold against the hull's grey, with a lighter line
   * where the slab meets the rest of the hull (its chamfer catching the light), so the plate reads as
   * one piece; along the hull's outline the face runs to the outline (a line there would be all that
   * shows of the narrow plates). Where it is gouged, the bright steel under the bluing, and its scorch
   * heat-tinted straw and bronze.
   */
  faceHardened: { face: '#1b2742', edge: '#7a92b8', bare: '#a3b3c6', temper: ['#9c7c4a', '#6f5a3c'] },
  /** Reactive: drab bricks a shade lighter than the steel, the gaps between them dark, a lost brick's socket darker. */
  reactive: { brick: '#7b8670', gap: '#343b31', socket: '#0e110f' },
  /** Ablative: a warm bone coat (never white), its soot and pits, and the char where it has burnt away (the old art's burnt metal, as composite's scorch). */
  ablative: { coat: '#bfb6a2', soot: '#6a5c4e', sootDark: '#3a3029', char: ['#1d1916', '#2b2521'] },
} as const;

/** One plate of a hull: its arc, its pixels in the body, and where its wear lies (`wearSheet`'s region, marks a stage, and seed). */
export interface PlateCut {
  readonly arc: ArmorArc;
  readonly keep: (x: number, y: number) => boolean;
  readonly wear: readonly [region: (x: number, y: number) => boolean, perStage: number, seed: number];
}

/** A hull's armor plates, as its family cuts them. */
export interface HullPlates {
  /** Its keys' prefix: `<prefix>_plate_<arc>`, `<prefix>_wear_<arc>`. */
  readonly prefix: string;
  /** The hull's body the plates are cut from (composite's). */
  readonly body: LitPicture;
  /** The armor's surface at a pixel: the height the body's plating is painted at, before anything stands on it or is sunk in it. */
  readonly surface: (x: number, y: number) => number;
  /** A reactive brick on this hull, game pixels along it and across it (its gap a pixel more each way). */
  readonly brick: readonly [w: number, h: number];
  readonly plates: readonly PlateCut[];
}

const plateKey = (h: HullPlates, p: PlateCut) => `${h.prefix}_plate_${p.arc}`;
const wearKey = (h: HullPlates, p: PlateCut) => `${h.prefix}_wear_${p.arc}`;

/** The keys a hull's armor kind changes: each plate's and its wear's. */
export function plateKeys(h: HullPlates): string[] {
  return [...h.plates.map((p) => plateKey(h, p)), ...h.plates.map((p) => wearKey(h, p))];
}

const cut = (body: LitPicture, keep: (x: number, y: number) => boolean) => derive(body, (x, y, c, z) => (keep(x, y) ? [c, z] : null));

/** Composite's plates and wear, cut from the body (every plate, then every wear sheet). */
export function compositePlates(h: HullPlates): Entry[] {
  return [...h.plates.map((p): Entry => [plateKey(h, p), cut(h.body, p.keep)]), ...h.plates.map((p): Entry => [wearKey(h, p), wearSheet(h.body, ...p.wear)])];
}

// ── A plate's face ───────────────────────────────────────────────────────────────────────────

const same = (rgba: Uint8ClampedArray, i: number, color: string) => {
  const c = rgbaOf(color);
  return rgba[i * 4] === c[0] && rgba[i * 4 + 1] === c[1] && rgba[i * 4 + 2] === c[2];
};

/** What of a composite plate is its face: at the surface, steel, or a groove or conduit painted on it (a groove `seam` deep at most). */
interface Face {
  readonly plate: LitPicture;
  /** The surface at each pixel. */
  readonly s: Float32Array;
  readonly face: Uint8Array;
  /** On the face, at the plate's edge: beside a pixel the plate does not paint, or its outline. */
  readonly edge: Uint8Array;
  /** On the face, at the hull's outline: beside an outline, or past the body (the edge but where the plate meets the body it was cut from). */
  readonly rim: Uint8Array;
  /** Steel that stands out of the face or is sunk in it (a barbette's seat): the kind's tone, its height kept. */
  readonly steel: Uint8Array;
}

function faceOf(h: HullPlates, plate: LitPicture): Face {
  const { w, h: ph, rgba, height } = plate;
  const n = w * ph;
  const s = new Float32Array(n);
  const face = new Uint8Array(n);
  const steel = new Uint8Array(n);
  const seam = HEIGHTS.behemoth.seam + 0.05;
  for (let y = 0; y < ph; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!rgba[i * 4 + 3]) continue;
      s[i] = h.surface(x, y);
      const d = height[i]! - s[i]!;
      if (same(rgba, i, PAL.steelMid)) (Math.abs(d) < 0.05 ? face : steel)[i] = 1;
      else if ((same(rgba, i, PAL.steelDark) || same(rgba, i, PAL.glowDim)) && d > -seam && d < 0.05) face[i] = 1;
    }
  }
  const beside = (out: Uint8Array, of: LitPicture) => {
    const open = (x: number, y: number) => x < 0 || y < 0 || x >= w || y >= ph || !of.rgba[(y * w + x) * 4 + 3] || same(of.rgba, y * w + x, PAL.outline);
    for (let y = 0; y < ph; y++) for (let x = 0; x < w; x++) if (face[y * w + x] && (open(x - 1, y) || open(x + 1, y) || open(x, y - 1) || open(x, y + 1))) out[y * w + x] = 1;
    return out;
  };
  return { plate, s, face, edge: beside(new Uint8Array(n), plate), rim: beside(new Uint8Array(n), h.body), steel };
}

/** A height kept between composite's and `HEIGHTS.armor.most` over it. */
const within = (z: number, c: number) => Math.min(c + A.most, Math.max(c, z));

/** The plate in a look: each face pixel's colour and height from `at` (null: as composite), its other steel in `tone`. */
function dressed(f: Face, tone: string, at: (i: number, x: number, y: number) => readonly [string, number] | null): LitPicture {
  return derive(f.plate, (x, y, c, z) => {
    const i = y * f.plate.w + x;
    if (f.steel[i]) return [rgbaOf(tone), z];
    const look = f.face[i] ? at(i, x, y) : null;
    return look ? [rgbaOf(look[0]), within(look[1], z)] : [c, z];
  });
}

/** A soft rise and fall in [-1, 1] across a picture, the same for a hull every time (`salt`): a value at every third pixel, eased between. */
function soft(salt: number): (x: number, y: number) => number {
  const at = (i: number, j: number) => (hashSeed(i, j, salt) % 2001) / 1000 - 1;
  const ease = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [gx, gy] = [x / 3, y / 3];
    const [i, j] = [Math.floor(gx), Math.floor(gy)];
    const [u, v] = [ease(gx - i), ease(gy - j)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** Where each row of a face begins at its forward edge (the pictures face +x): its last face pixel, -1 where the row has none. */
function leadOf(f: Face): Int32Array {
  const { w, h } = f.plate;
  const lead = new Int32Array(h).fill(-1);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f.face[y * w + x]) lead[y] = x;
  return lead;
}

/** Each row's length of face, from its first face pixel to its forward edge. */
function spanOf(f: Face, lead: Int32Array): Int32Array {
  const { w, h } = f.plate;
  const span = new Int32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (f.face[y * w + x]) {
    span[y] = lead[y]! - x + 1;
    break;
  }
  return span;
}

// ── The looks ────────────────────────────────────────────────────────────────────────────────

/** A kind's plate and its wear, from composite's plate. */
interface Look {
  plate(f: Face, h: HullPlates): LitPicture;
  /** `ARMOR_STAGES` frames of wear on the plate inside `region` (the hull's body with the kind's plates laid on it is `body`). */
  wear(f: Face, h: HullPlates, plate: LitPicture, body: LitPicture, cut: PlateCut): LitPicture[];
}

/**
 * A plate's bricks: by cell of a grid starting at its first face pixel off the hull's outline (each
 * plate its own, so a narrow one starts with a whole brick), its face pixels off the gaps and the
 * outline, if enough of a brick is on the plate to read as one (half of it).
 */
function bricksOf(f: Face, h: HullPlates): Map<number, number[]> {
  const { w, h: ph } = f.plate;
  const [bw, bh] = h.brick;
  const inner: number[] = [];
  for (let i = 0; i < w * ph; i++) if (f.face[i] && !f.rim[i]) inner.push(i);
  const x0 = Math.min(...inner.map((i) => i % w));
  const y0 = Math.min(...inner.map((i) => Math.floor(i / w)));
  const cells = new Map<number, number[]>();
  for (const i of inner) {
    const [x, y] = [i % w - x0, Math.floor(i / w) - y0];
    if (x % (bw + 1) === bw || y % (bh + 1) === bh) continue;
    const id = Math.floor(y / (bh + 1)) * 1000 + Math.floor(x / (bw + 1));
    cells.set(id, [...(cells.get(id) ?? []), i]);
  }
  const least = Math.ceil((h.brick[0] * h.brick[1]) / 2);
  for (const [id, px] of cells) if (px.length < least) cells.delete(id);
  return cells;
}

/** The share of a plate's bricks lost by each stage of wear, and of an ablative coat charred. */
const LOST = [0.15, 0.3, 0.5, 0.75];
const CHARRED = [0.15, 0.35, 0.6, 0.9];

const LOOKS: Record<ArmorKind, Look> = {
  faceHardened: {
    plate: (f) => {
      const t = KIND_TONES.faceHardened;
      return dressed(f, t.face, (i) => (f.edge[i] && !f.rim[i] ? [t.edge, f.s[i]!] : [t.face, f.s[i]! + A.slab]));
    },
    // Gouged and scorched by composite's own marks: a gouge shows the bright steel under the bluing, a scorch is heat-tinted.
    wear: (_f, _h, _plate, body, cut) => {
      const t = KIND_TONES.faceHardened;
      const is = (c: Rgba, color: string) => c.every((v, k) => v === rgbaOf(color)[k]);
      const bared = derive(body, (_x, _y, c, z) => [is(c, t.face) || is(c, t.edge) ? rgbaOf(t.bare) : c, z]);
      const [soot, ash] = KIND_TONES.ablative.char;
      return wearSheet(bared, ...cut.wear).map((frame) => derive(frame, (_x, _y, c, z) => [is(c, soot) ? rgbaOf(t.temper[0]) : is(c, ash) ? rgbaOf(t.temper[1]) : c, z]));
    },
  },
  reactive: {
    plate: (f, h) => {
      const bricks = new Set([...bricksOf(f, h).values()].flat());
      const t = KIND_TONES.reactive;
      return dressed(f, t.gap, (i) => (bricks.has(i) ? [t.brick, f.s[i]! + A.brick] : [t.gap, f.plate.height[i]!]));
    },
    // Bricks blown off: a bare socket, dark at composite's height, more of them with each stage. On a
    // plate with fewer bricks than stages, a stage with none left to lose strips its gaps bare instead,
    // from the forward edge aft, so every stage still shows more.
    wear: (f, h, plate, _body, cut) => {
      const [region, , seed] = cut.wear;
      const { w } = plate;
      const inRegion = (i: number) => region(i % w, Math.floor(i / w));
      const bricks = [...bricksOf(f, h).values()];
      const lost = bricks.map((px) => px.filter(inRegion)).filter((px) => px.length > 0);
      const rng = new Rng(seed);
      for (let k = lost.length - 1; k > 0; k--) {
        const j = rng.int(0, k);
        [lost[k], lost[j]] = [lost[j]!, lost[k]!];
      }
      const counts = LOST.map((share, stage) => Math.min(lost.length, Math.max(stage + 1, Math.round(share * lost.length))));
      const bare = counts.map((n, stage) => n === (stage ? counts[stage - 1]! : 0));
      const inBrick = new Set(bricks.flat());
      const gaps = [...f.face.keys()].filter((i) => f.face[i] && !inBrick.has(i) && inRegion(i)).sort((a, b) => (b % w) - (a % w));
      return counts.map((n, stage) =>
        paint(plate.w, plate.h, (p) => {
          const socket = (i: number) => p.px(i % w, Math.floor(i / w), KIND_TONES.reactive.socket, f.plate.height[i]!);
          for (const px of lost.slice(0, n)) px.forEach(socket);
          const stripped = bare.slice(0, stage + 1).filter(Boolean).length;
          gaps.slice(0, Math.round((gaps.length * stripped) / Math.max(1, bare.filter(Boolean).length))).forEach(socket);
        }),
      );
    },
  },
  ablative: {
    plate: (f, h) => {
      const t = KIND_TONES.ablative;
      const rise = soft(hashSeed(h.prefix.charCodeAt(0), h.prefix.charCodeAt(1)));
      const lead = leadOf(f);
      return dressed(f, t.coat, (i, x, y) => {
        const z = f.s[i]! + (f.edge[i] ? A.coat / 2 : A.coat + A.swell * rise(x, y));
        // Soot trailing aft from the forward edge on a row in four, a pit in about fifty.
        const aft = lead[y]! - x;
        if ((y + h.prefix.charCodeAt(0)) % 4 === 0 && aft < 2 + (hashSeed(y, h.prefix.charCodeAt(1), 7) % 5)) return [aft < 2 ? t.sootDark : t.soot, z];
        if (!f.edge[i] && hashSeed(x, y, 11) % 50 === 0) return [t.sootDark, z - A.pit];
        return [t.coat, z];
      });
    },
    // The coat burnt away from the forward edge aft, more of it with each stage: char at composite's height, soot round it.
    wear: (f, h, plate, _body, cut) => {
      const [region] = cut.wear;
      const t = KIND_TONES.ablative;
      const { w } = plate;
      const lead = leadOf(f);
      const span = spanOf(f, lead);
      const rough = soft(hashSeed(h.prefix.charCodeAt(1), 3));
      const burnt = (x: number, y: number) => (lead[y]! - x) / Math.max(1, span[y]!) + 0.15 * rough(x, y);
      return CHARRED.map((share) =>
        paint(plate.w, plate.h, (p) => {
          for (let i = 0; i < w * plate.h; i++) {
            const [x, y] = [i % w, Math.floor(i / w)];
            if (!f.face[i] || !region(x, y)) continue;
            const b = burnt(x, y);
            if (b < share) p.px(x, y, t.char[hashSeed(x, y, 5) % 2]!, f.plate.height[i]!);
            else if (b < share + 0.08) p.px(x, y, t.sootDark, plate.height[i]!);
          }
        }),
      );
    },
  },
};

/** A kind's plates and wear for a hull, under composite's keys (every plate, then every wear sheet). */
export function kindPlates(h: HullPlates, kind: ArmorKind): Entry[] {
  const look = LOOKS[kind];
  const faces = h.plates.map((p) => faceOf(h, cut(h.body, p.keep)));
  const plates = faces.map((f) => look.plate(f, h));
  const body = bodyWith(h, plates);
  return [
    ...h.plates.map((p, k): Entry => [plateKey(h, p), plates[k]!]),
    ...h.plates.map((p, k): Entry => {
      const frames = look.wear(faces[k]!, h, plates[k]!, body, p);
      if (frames.length !== ARMOR_STAGES) throw new Error(`${wearKey(h, p)} in ${kind} has ${frames.length} frames`);
      return [wearKey(h, p), frames];
    }),
  ];
}

/** The hull's body with a kind's plates laid on it: what a wear sheet's marks lie on, and what lights it once. */
export function bodyWith(h: HullPlates, plates: readonly LitPicture[]): LitPicture {
  return derive(h.body, (x, y, c, z) => {
    const i = y * h.body.w + x;
    const on = plates.find((p) => p.rgba[i * 4 + 3]! > 0);
    return on ? [[on.rgba[i * 4]!, on.rgba[i * 4 + 1]!, on.rgba[i * 4 + 2]!, on.rgba[i * 4 + 3]!], on.height[i]!] : [c, z];
  });
}
