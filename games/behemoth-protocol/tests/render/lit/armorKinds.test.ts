import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../../src/content/chassis';
import { ARMOR_KINDS, type ArmorKind } from '../../../src/content/upgrades';
import { ARMOR_STAGES } from '../../../src/render/effects/statusFx';
import { litOverlays, litPicture, type LitPicture } from '../../../src/render/lit';
import { armorKeys, armorSet, hullPlates, makeArmorSet } from '../../../src/render/lit/armor';
import { armorFamilies } from '../../../src/render/lit/desk';
import { BASE_FRAME } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { KIND_TONES } from '../../../src/render/lit/hulls/kinds';
import { hashOf } from '../../../src/render/lit/old';
import { rgbaOf } from '../../../src/render/lit/picture';
import { PAL } from '../../../src/render/palette';
import { opaque } from './support';

/** The hull's plates in the look of each kind of armor (render/lit/hulls/kinds.ts, render/lit/armor.ts; SPEC §5.7 "Seen on the hull"). */

// The old art's measurements live beside its Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const HULLS = Object.keys(CHASSIS) as ChassisId[];
const PREFIX: Record<ChassisId, string> = { class2: 'bh', lance: 'ln', strider: 'st', skimmer: 'sk', dreadnought: 'dn', carrier: 'cv' };
const arcsOf = (chassis: ChassisId) => (chassis === 'lance' ? ['frontLeft', 'frontRight', 'left', 'right', 'rear'] : ['frontLeft', 'frontRight', 'rear']);
const A = HEIGHTS.armor;
/** What stands for each hull's side zones besides plates: its pods (and their wrecks and the outboard pods'), legs, skirts, the body for its flank rows, and the side wear sheets. */
const PODS = (p: string) => [`${p}_tread`, `${p}_tread_wreck`, `${p}_tread_outer`, `${p}_tread_outer_wreck`];
const SIDES: Record<ChassisId, string[]> = {
  class2: [...PODS('bh'), 'bh_wear_side'],
  carrier: [...PODS('bh'), 'bh_wear_side'],
  dreadnought: [...PODS('dn'), 'dn_wear_side'],
  lance: PODS('ln'),
  strider: ['st_hull', 'st_leg', 'st_wear_flank'],
  skimmer: ['sk_hull', 'sk_skirt', 'sk_wear_flank'],
};
/** Composite's frame names of a key, as the boot set has them. */
const framesOf = (key: string) => {
  const names: string[] = [];
  if (litPicture(key, BASE_FRAME) && !litPicture(key, 0)) return [BASE_FRAME];
  for (let f = 0; litPicture(key, f); f++) names.push(String(f));
  return names;
};

const at = (p: LitPicture, i: number) => [p.rgba[i * 4]!, p.rgba[i * 4 + 1]!, p.rgba[i * 4 + 2]!] as const;
const is = (p: LitPicture, i: number, color: string) => at(p, i).every((v, k) => v === rgbaOf(color)[k]);
const hexAt = (p: LitPicture, i: number) => '#' + at(p, i).map((v) => v.toString(16).padStart(2, '0')).join('');
const luma = ([r, g, b]: readonly number[]) => 0.299 * r! + 0.587 * g! + 0.114 * b!;
const plate = (chassis: ChassisId, kind: ArmorKind, arc: string) => armorSet(chassis, kind).lit.get(`${PREFIX[chassis]}_plate_${arc}`)!.get(BASE_FRAME)!;
const wear = (chassis: ChassisId, kind: ArmorKind, arc: string) => [...armorSet(chassis, kind).lit.get(`${PREFIX[chassis]}_wear_${arc}`)!.values()];
const composite = (chassis: ChassisId, arc: string) => litPicture(`${PREFIX[chassis]}_plate_${arc}`)!;

/** A pixel of a composite plate that is its face: steel at the surface, or a groove or conduit on it. */
function faceOf(chassis: ChassisId, p: LitPicture): (i: number) => boolean {
  const { surface } = hullPlates(chassis);
  return (i) => {
    if (!p.rgba[i * 4 + 3]) return false;
    const d = p.height[i]! - surface(i % p.w, Math.floor(i / p.w));
    return (is(p, i, PAL.steelMid) && Math.abs(d) < 0.05) || ((is(p, i, PAL.steelDark) || is(p, i, PAL.glowDim)) && d > -0.35 && d < 0.05);
  };
}

const each = (fn: (chassis: ChassisId, kind: ArmorKind, arc: string) => void) => {
  for (const chassis of HULLS) for (const kind of ARMOR_KINDS) for (const arc of arcsOf(chassis)) fn(chassis, kind, arc);
};

describe('the kinds of armor on the plates', () => {
  it('every hull has every plate and its wear in every kind, under composite’s keys and frames, the wear an overlay', () => {
    for (const chassis of HULLS) {
      const keys = [...arcsOf(chassis).flatMap((arc) => [`${PREFIX[chassis]}_plate_${arc}`, `${PREFIX[chassis]}_wear_${arc}`]), ...SIDES[chassis]];
      expect([...armorKeys(chassis)].sort(), chassis).toEqual(keys.sort());
      for (const kind of ARMOR_KINDS) {
        const set = armorSet(chassis, kind);
        expect([...set.lit.keys()].sort(), `${chassis} ${kind}`).toEqual(keys.sort());
        expect([...set.once.keys()].sort()).toEqual(keys.sort());
        for (const key of keys) {
          expect([...set.lit.get(key)!.keys()], `${key} ${kind}`).toEqual(key.includes('_wear_') ? Array.from({ length: ARMOR_STAGES }, (_, f) => String(f)) : framesOf(key));
          for (const [name, pic] of set.lit.get(key)!) {
            const old = litPicture(key, name)!;
            expect([pic.w, pic.h], `${key}#${name} ${kind}`).toEqual([old.w, old.h]);
            expect(set.once.get(key)!.get(name)!.height).toBe(pic.height);
          }
          if (key.includes('_wear_')) expect(litOverlays().has(key), key).toBe(true);
        }
      }
    }
  }, 30_000);

  it('a kind’s plate keeps composite’s outline alpha for alpha, stands no lower than composite anywhere and no more than a pixel over it, and differs from composite and the other kinds', () => {
    for (const chassis of HULLS) {
      for (const arc of arcsOf(chassis)) {
        const c = composite(chassis, arc);
        const looks = new Set([hashOf(c.rgba)]);
        for (const kind of ARMOR_KINDS) {
          const k = plate(chassis, kind, arc);
          const what = `${chassis} ${arc} ${kind}`;
          for (let i = 0; i < c.w * c.h; i++) {
            expect(k.rgba[i * 4 + 3], `${what} alpha at ${i}`).toBe(c.rgba[i * 4 + 3]);
            if (!c.rgba[i * 4 + 3]) continue;
            expect(k.height[i]!, `${what} lower than composite at ${i}`).toBeGreaterThanOrEqual(c.height[i]! - 1e-6);
            expect(k.height[i]!, `${what} too high at ${i}`).toBeLessThanOrEqual(c.height[i]! + A.most + 1e-6);
          }
          looks.add(hashOf(k.rgba));
          // Face-hardened and reactive stand prouder than composite somewhere; ablative's coat too.
          expect(opaque(c).some((i) => k.height[i]! > c.height[i]! + 0.1), `${what} heights`).toBe(true);
        }
        expect(looks.size, `${chassis} ${arc}: four looks`).toBe(4);
      }
    }
  }, 30_000);

  it('face-hardened: one slab of blued steel, colder and darker than the hull’s, outlined by a lighter chamfer under its face, no seam or conduit left inside it', () => {
    const t = KIND_TONES.faceHardened;
    // Cold: a larger share of blue than the hull's steel, by a margin; and much darker.
    const blue = (c: readonly number[]) => c[2]! / (c[0]! + c[1]! + c[2]!);
    expect(blue(rgbaOf(t.face))).toBeGreaterThan(blue(rgbaOf(PAL.steelMid)) + 0.06);
    expect(luma(rgbaOf(t.face))).toBeLessThan(luma(rgbaOf(PAL.steelMid)) / 2);
    // The edge's line well lighter than the face.
    expect(luma(rgbaOf(t.edge))).toBeGreaterThan(luma(rgbaOf(t.face)) + 60);
    each((chassis, kind, arc) => {
      if (kind !== 'faceHardened') return;
      const c = composite(chassis, arc);
      const k = plate(chassis, kind, arc);
      const face = faceOf(chassis, c);
      const { surface } = hullPlates(chassis);
      let proud = 0;
      let chamfer = 0;
      for (const i of opaque(c)) {
        if (!face(i)) continue;
        const s = surface(i % c.w, Math.floor(i / c.w));
        // Every pixel of the face is the slab's face or its chamfer, nothing else.
        if (Math.abs(k.height[i]! - (s + A.slab)) < 1e-4) {
          expect(is(k, i, t.face), `${chassis} ${arc}: a seam or line left at ${i}`).toBe(true);
          proud++;
        } else {
          expect(Math.abs(k.height[i]! - Math.max(s, c.height[i]!)), `${chassis} ${arc}: neither face nor chamfer at ${i}`).toBeLessThan(1e-4);
          expect(is(k, i, t.edge), `${chassis} ${arc}: the chamfer not its line at ${i}`).toBe(true);
          chamfer++;
        }
      }
      expect(proud, `${chassis} ${arc}: the face`).toBeGreaterThan(0);
      expect(chamfer, `${chassis} ${arc}: the chamfer`).toBeGreaterThan(0);
      // The face, not its line, is most of the plate (the line runs where the slab meets the hull, not along the outline).
      expect(proud, `${chassis} ${arc}: the face against its chamfer`).toBeGreaterThan(chamfer);
    });
  }, 30_000);

  it('reactive: a grid of raised bricks with dark gaps between, none on the plate’s edge or past its outline', () => {
    const t = KIND_TONES.reactive;
    expect(luma(rgbaOf(t.brick))).toBeGreaterThan(luma(rgbaOf(PAL.steelMid)));
    expect(luma(rgbaOf(t.gap))).toBeLessThan(luma(rgbaOf(PAL.steelMid)) / 2);
    each((chassis, kind, arc) => {
      if (kind !== 'reactive') return;
      const c = composite(chassis, arc);
      const k = plate(chassis, kind, arc);
      const [bw, bh] = hullPlates(chassis).brick;
      const brick = (x: number, y: number) => x >= 0 && y >= 0 && x < k.w && y < k.h && k.rgba[(y * k.w + x) * 4 + 3]! > 0 && is(k, y * k.w + x, t.brick);
      const { body } = hullPlates(chassis);
      const hull = (x: number, y: number) => x >= 0 && y >= 0 && x < body.w && y < body.h && body.rgba[(y * body.w + x) * 4 + 3]! > 0 && !is(body, y * body.w + x, PAL.outline);
      const run = (x: number, y: number, dx: number, dy: number) => {
        let n = 1;
        for (const s of [1, -1]) for (let k2 = 1; brick(x + s * k2 * dx, y + s * k2 * dy); k2++) n++;
        return n;
      };
      let bricks = 0;
      let gaps = 0;
      for (const i of opaque(c)) {
        const [x, y] = [i % c.w, Math.floor(i / c.w)];
        if (is(k, i, t.gap)) gaps++;
        if (!brick(x, y)) continue;
        bricks++;
        // On a grid: no brick longer or wider than the hull's brick, so gaps part them.
        expect(run(x, y, 1, 0) <= bw && run(x, y, 0, 1) <= bh, `${chassis} ${arc}: bricks run together at ${x},${y}`).toBe(true);
        // Never over the hull's outline: every pixel round it is the hull's, and not its outline.
        expect(hull(x - 1, y) && hull(x + 1, y) && hull(x, y - 1) && hull(x, y + 1), `${chassis} ${arc}: a brick over the outline at ${x},${y}`).toBe(true);
        expect(k.height[i]!, `${chassis} ${arc}: a brick not raised`).toBeGreaterThan(c.height[i]! + 0.3);
      }
      expect(bricks, `${chassis} ${arc}: bricks`).toBeGreaterThan(0);
      expect(gaps, `${chassis} ${arc}: gaps`).toBeGreaterThan(0);
    });
  }, 30_000);

  it('ablative: a pale warm coat, never white, softly uneven, with soot', () => {
    const t = KIND_TONES.ablative;
    const [r, g, b] = rgbaOf(t.coat);
    expect(luma([r, g, b])).toBeGreaterThan(150);
    expect(r).toBeGreaterThan(b);
    expect(Math.max(r, g, b)).toBeLessThan(230);
    each((chassis, kind, arc) => {
      if (kind !== 'ablative') return;
      const c = composite(chassis, arc);
      const k = plate(chassis, kind, arc);
      const coat = opaque(c).filter((i) => is(k, i, t.coat));
      expect(coat.length, `${chassis} ${arc}: coat`).toBeGreaterThan(0);
      expect(new Set(coat.map((i) => Math.round((k.height[i]! - c.height[i]!) * 100))).size, `${chassis} ${arc}: uneven`).toBeGreaterThan(2);
      expect(opaque(c).some((i) => is(k, i, t.soot) || is(k, i, t.sootDark)), `${chassis} ${arc}: soot`).toBe(true);
    });
  }, 30_000);

  it('each kind’s wear: the same frames, inside composite’s region, each adding to the last; more sockets, more char, more gouges', () => {
    each((chassis, kind, arc) => {
      const frames = wear(chassis, kind, arc);
      const old = [...Array(ARMOR_STAGES).keys()].map((f) => litPicture(`${PREFIX[chassis]}_wear_${arc}`, f)!);
      const region = hullPlates(chassis).plates.find((p) => p.arc === arc)!.wear[0];
      expect(frames.length).toBe(ARMOR_STAGES);
      const what = `${chassis} ${arc} ${kind}`;
      let before = new Set<number>();
      let marks = 0;
      frames.forEach((f, stage) => {
        const now = new Set(opaque(f));
        for (const i of now) expect(region(i % f.w, Math.floor(i / f.w)), `${what} wear outside its region at ${i}`).toBe(true);
        for (const i of before) expect(now.has(i), `${what}: stage ${stage + 1} lost a mark of the last`).toBe(true);
        expect(now.size, `${what}: stage ${stage + 1} adds nothing`).toBeGreaterThan(stage === 0 ? 0 : marks);
        [before, marks] = [now, now.size];
      });
      if (kind === 'reactive') {
        for (const f of frames) for (const i of opaque(f)) expect(is(f, i, KIND_TONES.reactive.socket), `${what}: a socket`).toBe(true);
        // Bricks lost: more of them by the last stage than the first, where the region holds two or more.
        const k = plate(chassis, kind, arc);
        const bricks = opaque(k).filter((i) => is(k, i, KIND_TONES.reactive.brick) && region(i % k.w, Math.floor(i / k.w)));
        const lost = (f: LitPicture) => bricks.filter((i) => f.rgba[i * 4 + 3]! > 0).length;
        if (bricks.length >= 2 * hullPlates(chassis).brick[0] * hullPlates(chassis).brick[1]) expect(lost(frames[3]!), `${what}: bricks lost`).toBeGreaterThan(lost(frames[0]!));
      }
      if (kind === 'ablative') expect(opaque(frames[3]!).filter((i) => KIND_TONES.ablative.char.some((c) => is(frames[3]!, i, c))).length, `${what}: char`).toBeGreaterThan(opaque(frames[0]!).length);
      // Face-hardened is gouged as composite is: the same marks in the same places.
      if (kind === 'faceHardened') {
        frames.forEach((f, s) => expect(opaque(f), what).toEqual(opaque(old[s]!)));
        // And they show on the blued face: every mark lying on it (off the chamfer's line) stands apart from it by as much as composite's dents and scorch do from composite's steel.
        const k = plate(chassis, kind, arc);
        const t = KIND_TONES.faceHardened;
        const least = Math.min(...[...new Set(opaque(old[3]!).map((i) => Math.abs(luma(at(old[3]!, i)) - luma(rgbaOf(PAL.steelMid)))))].filter((d) => d > 0));
        for (const i of opaque(frames[3]!)) if (is(k, i, t.face)) expect(Math.abs(luma(at(frames[3]!, i)) - luma(at(k, i))), `${what}: a mark lost on the face at ${i}`).toBeGreaterThanOrEqual(Math.min(least, 40));
      }
    });
  }, 30_000);

  /** Each hull's side pieces (not their wear) in each kind, beside composite's, frame by frame. */
  const eachSide = (fn: (chassis: ChassisId, kind: ArmorKind, key: string, frames: [composite: LitPicture, kind: LitPicture][]) => void) => {
    for (const chassis of HULLS) {
      for (const kind of ARMOR_KINDS) {
        for (const key of SIDES[chassis].filter((k) => !k.includes('_wear_'))) {
          fn(chassis, kind, key, [...armorSet(chassis, kind).lit.get(key)!].map(([name, pic]) => [litPicture(key, name)!, pic]));
        }
      }
    }
  };
  const changed = (c: LitPicture, k: LitPicture) => opaque(c).filter((i) => !is(k, i, hexAt(c, i)) || k.height[i] !== c.height[i]);
  const MAIN: Record<ArmorKind, string> = { faceHardened: KIND_TONES.faceHardened.face, reactive: KIND_TONES.reactive.brick, ablative: KIND_TONES.ablative.coat };
  const LIGHT: Record<ArmorKind, string> = { ...MAIN, faceHardened: KIND_TONES.faceHardened.edge };

  it('the side pieces (pods, legs, skirts, flank rows) keep composite’s outline in every frame, stand no lower and at most a pixel over it, and are dressed only where armor covers them', () => {
    eachSide((chassis, kind, key, frames) => {
      const what = `${chassis} ${kind} ${key}`;
      let dressed = 0;
      frames.forEach(([c, k], f) => {
        for (let i = 0; i < c.w * c.h; i++) {
          expect(k.rgba[i * 4 + 3], `${what}#${f} alpha at ${i}`).toBe(c.rgba[i * 4 + 3]);
          if (!c.rgba[i * 4 + 3]) continue;
          expect(k.height[i]!, `${what}#${f} lower than composite at ${i}`).toBeGreaterThanOrEqual(c.height[i]! - 1e-6);
          expect(k.height[i]!, `${what}#${f} too high at ${i}`).toBeLessThanOrEqual(c.height[i]! + A.most + 1e-6);
        }
        const moved = changed(c, k);
        dressed += moved.length;
        for (const i of moved) {
          const [x, y] = [i % c.w, Math.floor(i / c.w)];
          expect(is(c, i, PAL.outline), `${what}#${f}: the outline dressed at ${x},${y}`).toBe(false);
          if (key.includes('_tread')) expect(x >= 5 && x < c.w - 5 && y >= 4 && y < c.h - 1, `${what}#${f}: dressed off the skirt at ${x},${y}`).toBe(true);
          if (key === 'st_leg') expect(is(c, i, PAL.steelMid) && is(k, i, MAIN[kind]), `${what}#${f}: dressed off the thigh's steel at ${x},${y}`).toBe(true);
          if (key === 'sk_skirt') expect(is(c, i, PAL.treadLink) && is(k, i, LIGHT[kind]), `${what}#${f}: dressed off a proud finger at ${x},${y}`).toBe(true);
          if (key.endsWith('_hull')) {
            const rows = hullPlates(chassis).sides.find((p) => p.key === key)!.mirror!;
            expect(y < rows || y >= c.h - rows, `${what}: dressed off the flank rows at ${x},${y}`).toBe(true);
            // The far flank is the near one mirrored, so the same wear sheet flipped lies on it.
            if (y >= c.h - rows) expect(at(k, i), `${what}: the far flank not the near mirrored at ${x},${y}`).toEqual(at(k, (c.h - 1 - y) * c.w + x));
          }
        }
        // What is the mechanism still reads as it: a leg's knee and foot are steel, a skirt's rubber is rubber.
        if (key === 'st_leg' && opaque(c).some((i) => is(c, i, PAL.steelMid))) {
          expect(moved.length, `${what}#${f}: the thigh`).toBeGreaterThan(0);
          expect(opaque(k).some((i) => is(k, i, PAL.steelMid)), `${what}#${f}: no steel left`).toBe(true);
        }
        if (key === 'sk_skirt') expect(opaque(k).some((i) => is(k, i, PAL.tread)), `${what}#${f}: no rubber left`).toBe(true);
      });
      expect(dressed, `${what}: not dressed`).toBeGreaterThan(0);
      // What runs in frames still runs: a pod's links, a skirt's flutter, a leg's stride.
      if (frames.length > 1) expect(new Set(frames.map(([, k]) => hashOf(k.rgba))).size, `${what}: frames all alike`).toBeGreaterThan(1);
      if (key.includes('_tread') && !key.endsWith('_wreck')) for (const [c, k] of frames) for (let i = 0; i < c.w * 4; i++) expect(is(k, i, hexAt(c, i)), `${what}: the track changed`).toBe(true);
    });
  }, 60_000);

  it('the kind’s surface shows on the pods and the flank rows: the blued slab and its line, bricks and gaps, the coat and its soot', () => {
    eachSide((chassis, kind, key, frames) => {
      if (key === 'st_leg' || key === 'sk_skirt') return;
      const [c, k] = frames[0]!;
      const has = (color: string) => changed(c, k).some((i) => is(k, i, color));
      const what = `${chassis} ${kind} ${key}`;
      if (kind === 'faceHardened') expect(has(KIND_TONES.faceHardened.face) && has(KIND_TONES.faceHardened.edge), what).toBe(true);
      if (kind === 'reactive') expect(has(KIND_TONES.reactive.brick) && has(KIND_TONES.reactive.gap), what).toBe(true);
      if (kind === 'ablative') expect(has(KIND_TONES.ablative.coat) && (has(KIND_TONES.ablative.soot) || has(KIND_TONES.ablative.sootDark)), what).toBe(true);
    });
  }, 60_000);

  it('each kind’s side wear: composite’s sheet and steps, on the dressed cover, each stage adding to the last; bricks lost, char, gouges', () => {
    for (const chassis of HULLS) {
      for (const sw of hullPlates(chassis).sideWear) {
        const pieces = new Map(hullPlates(chassis).sides.map((p) => [p.key, p]));
        const region = (x: number, y: number) =>
          sw.parts.some((part) => {
            const pic = pieces.get(part.piece)!.pictures;
            const w = (Array.isArray(pic) ? pic[0]! : (pic as LitPicture)).w;
            return x >= part.x && x < part.x + w && part.wear[0](x - part.x, y);
          });
        for (const kind of ARMOR_KINDS) {
          const frames = [...armorSet(chassis, kind).lit.get(sw.key)!.values()];
          const what = `${chassis} ${sw.key} ${kind}`;
          expect(frames.length).toBe(ARMOR_STAGES);
          let before = new Set<number>();
          frames.forEach((f, stage) => {
            const old = litPicture(sw.key, stage)!;
            expect([f.w, f.h], what).toEqual([old.w, old.h]);
            const now = new Set(opaque(f));
            for (const i of now) expect(region(i % f.w, Math.floor(i / f.w)), `${what}: wear outside its region at ${i}`).toBe(true);
            for (const i of before) expect(now.has(i), `${what}: stage ${stage + 1} lost a mark of the last`).toBe(true);
            expect(now.size, `${what}: stage ${stage + 1} adds nothing`).toBeGreaterThan(before.size);
            before = now;
          });
          const last = frames[3]!;
          // Along the sheet as composite's lies (a Dreadnought's flank on both its pods): marks in each half of it where composite's has them.
          const old = litPicture(sw.key, 3)!;
          for (const half of [0, 1]) {
            const inHalf = (i: number) => Math.floor((2 * (i % old.w)) / old.w) === half;
            if (opaque(old).some(inHalf)) expect(opaque(last).some(inHalf), `${what}: no wear in half ${half} of the sheet`).toBe(true);
          }
          if (kind === 'reactive') for (const i of opaque(last)) expect(is(last, i, KIND_TONES.reactive.socket), `${what}: a socket`).toBe(true);
          if (kind === 'ablative') expect(opaque(last).some((i) => KIND_TONES.ablative.char.some((c) => is(last, i, c))), `${what}: char`).toBe(true);
          if (kind === 'faceHardened') expect(opaque(last).some((i) => is(last, i, KIND_TONES.faceHardened.bare)), `${what}: a bright gouge`).toBe(true);
        }
      }
    }
  }, 60_000);

  it('is made the same every time, and the once-lit twin differs from the picture', () => {
    const again = makeArmorSet('class2', 'reactive');
    for (const [key, frames] of armorSet('class2', 'reactive').lit) for (const [name, pic] of frames) expect(hashOf(again.lit.get(key)!.get(name)!.rgba), key).toBe(hashOf(pic.rgba));
    const p = armorSet('class2', 'ablative');
    expect(hashOf(p.once.get('bh_plate_rear')!.get(BASE_FRAME)!.rgba)).not.toBe(hashOf(p.lit.get('bh_plate_rear')!.get(BASE_FRAME)!.rgba));
  }, 30_000);

  it('are on the picture desk: a group a hull, the hull composed in the four armors, then every kind’s plates and wear', () => {
    const groups = armorFamilies();
    expect(groups.map((g) => g.name)).toEqual(HULLS.map((c) => `Kinds of armor: ${CHASSIS[c].name}`));
    groups.forEach((g, k) => {
      const chassis = HULLS[k]!;
      const list = typeof g.pictures === 'function' ? g.pictures() : g.pictures;
      expect(list.slice(0, 4).map((e) => e.name.endsWith('armor (composed)'))).toEqual([true, true, true, true]);
      const frames = ARMOR_KINDS.flatMap((kind) => [...armorSet(chassis, kind).lit.values()].flatMap((f) => [...f.values()]));
      expect(list.slice(4).map((e) => e.picture)).toEqual(frames);
    });
  }, 30_000);
});
