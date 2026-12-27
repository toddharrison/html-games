import { describe, expect, it, vi } from 'vitest';
import { lightHeights } from '@html-games/light/webgl';
import { LIGHT } from '../../../src/content/tuning';
import type { ChassisId } from '../../../src/content/chassis';
import { hullArt } from '../../../src/render/hulls';
import { levelsOf, markOf, within, type Affine, type HeightField, type HeightPicture } from '../../../src/render/light/heights';
import { startLight } from '../../../src/render/light/lightSwitch';
import { sunOf } from '../../../src/render/light/lights';
import { FieldBuild, type LightPilot, type Thing } from '../../../src/render/light/pilot';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { practiceBehemoth } from '../../../src/sim/practice';
import { restoreBehemoth } from '../../../src/sim/run';
import type { TimeOfDay } from '../../../src/config';

/**
 * A main gun's barrel and its own turret under the light (docs/features/14-hull-art.md "The shared
 * parts under the light"): the barrel's root is drawn under its turret, so where the turret is drawn
 * nothing of the barrel stands, and the barrel's shadow is not seen through the turret's roof;
 * past the turret the barrel stands as ever, with its strip of shadow on the deck and the ground,
 * and the turret is still shaded by what stands over it. Each hull's real battle view on a stand-in
 * scene, its heights built by the pilot's own frame build, lit by the light's CPU twin.
 */

// The hull views and the pilot use Phaser's constants; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

type Frame = { texture: { key: string }; name: string; width: number; height: number; pic?: LitPicture; standing?: HeightPicture };
/** An image or a container of the stand-in scene: what the frame build reads of one (`Thing`, render/light/pilot.ts), with its frame's picture. */
interface Part {
  type: string;
  x: number;
  y: number;
  rotation: number;
  scaleX: number;
  scaleY: number;
  visible: boolean;
  blendMode: number;
  flipX: boolean;
  flipY: boolean;
  originX: number;
  originY: number;
  displayOriginX: number;
  displayOriginY: number;
  frame?: Frame;
  list?: Part[];
}

const frames = new Map<string, Frame>();
function frameOf(key: string, name?: string | number): Frame {
  const id = `${key}|${name ?? ''}`;
  let f = frames.get(id);
  if (!f) {
    const pic = litPicture(key, name ?? undefined);
    const levels = pic && levelsOf(pic.height, LIGHT.top);
    const unders = pic?.under && levelsOf(pic.under, LIGHT.top);
    f = { texture: { key }, name: String(name ?? '__BASE'), width: pic?.w ?? 0, height: pic?.h ?? 0, pic, standing: pic && levels ? { w: pic.w, h: pic.h, levels, ...(unders ? { unders } : {}), mark: markOf(levels, unders) } : undefined };
    frames.set(id, f);
  }
  return f;
}

/** The pilot as the views and the frame build ask it: what rides, and what is drawn under what. */
const riding = new WeakMap<object, number>();
const beneath = new WeakMap<object, Thing>();
const pilot = {
  layer: null,
  rides: (o: object, px: number) => riding.set(o, px),
  rideOf: (o: object) => riding.get(o) ?? 0,
  drawnUnder: (o: object, over: Thing) => beneath.set(o, over),
  drawnUnderOf: (o: object) => beneath.get(o),
  still: () => {},
  stillOf: () => undefined,
  covers: () => {},
  coversOf: () => false,
  vary: () => {},
  groundOf: () => undefined,
  heightsOf: (f: Frame) => f.standing,
} as unknown as LightPilot;
await startLight('full', async () => ({ makeLight: () => pilot }));

/** A stand-in scene: images and containers that keep what the frame build reads. */
function standIn() {
  const make = (type: string, x: number, y: number, key?: string, name?: string | number, children?: Part[]): Part => {
    const o = {
      type, x, y, rotation: 0, scaleX: 1, scaleY: 1, depth: 0, scrollFactorX: 1, visible: true, alpha: 1, blendMode: 0, flipX: false, flipY: false, originX: 0.5, originY: 0.5,
      frame: key ? frameOf(key, name) : undefined,
      list: children ? [...children] : undefined,
    } as Omit<Part, 'displayOriginX' | 'displayOriginY'> as Part;
    Object.defineProperties(o, {
      texture: { get: () => o.frame?.texture ?? { key: '__none' } },
      displayOriginX: { get: () => o.originX * (o.frame?.width ?? 0) },
      displayOriginY: { get: () => o.originY * (o.frame?.height ?? 0) },
    });
    const fields = o as unknown as Record<string, unknown>;
    const set = (k: string) => (v: unknown) => ((fields[k] = v), self);
    const methods: Record<string, (...a: never[]) => unknown> = {
      setOrigin: (ox: number, oy?: number) => ((o.originX = ox), (o.originY = oy ?? ox), self),
      setDepth: set('depth'), setVisible: set('visible'), setAlpha: set('alpha'), setBlendMode: set('blendMode'), setRotation: set('rotation'), setFlipX: set('flipX'), setFlipY: set('flipY'),
      setTexture: (k: string, n?: string) => ((o.frame = frameOf(k, n)), self),
      setFrame: (n: string) => ((o.frame = frameOf(o.frame!.texture.key, n)), self),
      setFlip: (a: boolean, b: boolean) => ((o.flipX = a), (o.flipY = b), self),
      setPosition: (a: number, b?: number) => ((o.x = a), (o.y = b ?? a), self),
      setScale: (a: number, b?: number) => ((o.scaleX = a), (o.scaleY = b ?? a), self),
      add: (c: Part | Part[]) => (o.list!.push(...[c].flat()), self),
    };
    const self: Part = new Proxy(o, { get: (t, k: string) => (k in t ? fields[k] : (methods[k] ?? (() => self))) });
    return self;
  };
  return {
    add: { image: (x: number, y: number, k: string, n?: string | number) => make('Image', x, y, k, n), sprite: (x: number, y: number, k: string, n?: string | number) => make('Sprite', x, y, k, n), container: (x: number, y: number, c?: Part[]) => make('Container', x, y, undefined, undefined, c ?? []) },
    textures: { exists: () => true },
  };
}

const W = 128;
/** How much of the field round its edge is there only to throw shadows in (`lit`). */
const MARGIN = 24;
interface Ring {
  turret: Part;
  barrels: Part[];
}
interface Hull {
  field: HeightField;
  rings: Ring[];
  /** Each image's pixels to the field's, and the image on top at each field pixel. */
  placed: Map<Part, Affine>;
  top: (Part | null)[];
  x0: number;
  y0: number;
}

const keyOf = (o: Part) => o.frame?.texture.key ?? '';

/** A hull of `chassis` with `addons` at the origin, heading up the screen, its rings turned to `rings` (relative to the hull), in a field W × W round it; `hide` hides the barrels of those rings. */
function hull(chassis: ChassisId, addons: string[], rings: number[], hide: number[] = []): Hull {
  const b = restoreBehemoth(practiceBehemoth({ chassis, addons, bays: null, weapons: addons.includes('dorsalRing') ? { dorsalRing: 'heavyCannon' } : {}, shells: {}, grades: {}, mods: {} }), 0, 0);
  b.turrets.forEach((t, i) => (t.angle = rings[i] ?? 0));
  const view = hullArt(chassis).view(standIn() as never, b);
  view.update(b, { x: 0, y: 0, heading: 0, turret: 0 }, b.turrets.map((t) => t.angle), b.hardpoints.map((h) => h.angle), 0, 0, []);
  const root = view.root as unknown as Part;
  const found: Ring[] = [];
  const walk = (o: Part) => {
    if (!o.list) return;
    const turret = o.list.find((p) => !p.list && /turret/.test(keyOf(p)));
    const barrels = o.list.filter((p) => /barrel/.test(keyOf(p)) && !/_heat$/.test(keyOf(p)));
    if (turret && barrels.length) found.push({ turret, barrels });
    o.list.forEach(walk);
  };
  walk(root);
  hide.forEach((i) => found[i]!.barrels.forEach((p) => (p.visible = false)));
  const [x0, y0] = [Math.round(root.x) - W / 2, Math.round(root.y) - W / 2];
  const field: HeightField = { w: W, h: W, data: new Uint32Array(W * W) };
  new FieldBuild(pilot as never, field).build([root as unknown as Thing], x0, y0);
  // Where each image is, as the frame build places it, and which is drawn on top.
  const placed = new Map<Part, Affine>();
  const top: (Part | null)[] = Array(W * W).fill(null);
  const lay = (o: Part, parent: Affine) => {
    if (o.visible === false || o.blendMode === 1) return;
    if (o.list) return o.list.forEach((p) => lay(p, within(parent, o.x, o.y, o.rotation, o.scaleX, o.scaleY)));
    const pic = o.frame?.pic;
    if (!pic) return;
    const m = within(within(parent, o.x, o.y, o.rotation, o.scaleX * (o.flipX ? -1 : 1), o.scaleY * (o.flipY ? -1 : 1)), o.flipX ? o.displayOriginX! - pic.w : -o.displayOriginX!, o.flipY ? o.displayOriginY! - pic.h : -o.displayOriginY!, 0, 1, 1);
    placed.set(o, m);
    for (let i = 0; i < W * W; i++) {
      const at = pixelOf(pic, m, i);
      if (at >= 0 && pic.rgba[at * 4 + 3]! >= 128) top[i] = o;
    }
  };
  lay(root, [1, 0, 0, 1, -x0, -y0]);
  return { field, rings: found, placed, top, x0, y0 };
}

/** The picture's pixel at the field's pixel `i` (its middle), or −1 outside it. */
function pixelOf(pic: LitPicture, [a, b, c, d, e, f]: Affine, i: number): number {
  const det = a * d - b * c;
  const [x, y] = [(i % W) + 0.5 - e, Math.floor(i / W) + 0.5 - f];
  const [u, v] = [Math.floor((d * x - c * y) / det), Math.floor((-b * x + a * y) / det)];
  return u < 0 || v < 0 || u >= pic.w || v >= pic.h ? -1 : v * pic.w + u;
}

/** How bright each pixel is lit at `time` (the soft look, the battle's numbers), as the mean of the light's three channels. */
function lit(h: Hull, time: TimeOfDay): Float32Array {
  const n = W * W;
  const [data, fine, under, below] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  for (let i = 0; i < n; i++) {
    const v = h.field.data[i]!;
    [data[i], under[i], below[i], fine[i]] = [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, v >>> 24];
  }
  // Only the middle of the field is lit (what is round the turret, the deck, and the ground beside the hull); the rest reads 0.
  const scene = { area: { x: h.x0, y: h.y0, w: W, h: W }, top: LIGHT.top, margin: MARGIN, sun: sunOf(time), lights: [], casters: LIGHT.casters, least: LIGHT.least, steps: LIGHT.steps, shadow: LIGHT.shadow };
  const l = lightHeights({ w: W, h: W, data, fine, under, below }, scene, 'soft');
  const ow = W - 2 * MARGIN;
  const out = new Float32Array(n);
  for (let y = 0; y < ow; y++) for (let x = 0; x < ow; x++) {
    const k = (y * ow + x) * 4;
    out[(y + MARGIN) * W + x + MARGIN] = (l[k]! + l[k + 1]! + l[k + 2]!) / 3;
  }
  return out;
}

/** The turret's roof: where it is drawn on top and stands within half a pixel of its highest. */
function roof(h: Hull, ring: Ring): number[] {
  const pic = ring.turret.frame!.pic!;
  const high = pic.height.reduce((a, v) => Math.max(a, v), 0) - 0.5;
  const m = h.placed.get(ring.turret)!;
  return Array.from({ length: W * W }, (_, i) => i).filter((i) => h.top[i] === ring.turret && pic.height[pixelOf(pic, m, i)]! >= high);
}

/** The pixels darker with the barrels than without, by more than two steps of the light picture's 255. */
const darker = (withThem: Float32Array, without: Float32Array, among: number[]) => among.filter((i) => withThem[i]! < without[i]! - 2);

const DEG = Math.PI / 180;
const AIMS = [0, 90 * DEG, 180 * DEG, -90 * DEG, 30 * DEG, 135 * DEG];
/** The hulls with a main gun on a turret, as fitted (the Carrier's island has no barrel and the Lance no turret). */
const FITS: [ChassisId, string[]][] = [
  ['class2', []],
  ['class2', ['twinTurret']],
  ['class2', ['dorsalRing']],
  ['strider', []],
  ['skimmer', []],
  ['dreadnought', []],
];

describe("a main gun's barrel and its own turret", () => {
  it('nothing of a barrel stands where its own turret is drawn, at any aim, on every hull with one; past the turret it stands as ever, with open air under it', () => {
    for (const [chassis, addons] of FITS) {
      for (const aim of AIMS) {
        const n = hull(chassis, addons, []).rings.length;
        for (let r = 0; r < n; r++) {
          const rings = Array.from({ length: n }, (_, i) => (i === r ? aim : 0));
          const [shown, hidden] = [hull(chassis, addons, rings), hull(chassis, addons, rings, [r])];
          const ring = shown.rings[r]!;
          const mine = Array.from({ length: W * W }, (_, i) => i).filter((i) => shown.top[i] === ring.turret);
          expect(mine.length, `${chassis} ${addons} ring ${r}`).toBeGreaterThan(100);
          const differ = mine.filter((i) => shown.field.data[i] !== hidden.field.data[i]);
          expect(differ, `${chassis} ${addons} ring ${r} at ${Math.round(aim / DEG)}°`).toEqual([]);
          // The barrel past the turret: drawn on top, standing with open air under it.
          const past = Array.from({ length: W * W }, (_, i) => i).filter((i) => ring.barrels.includes(shown.top[i]!) && ((shown.field.data[i]! >>> 8) & 0xff) > ((shown.field.data[i]! >>> 16) & 0xff));
          expect(past.length, `${chassis} ${addons} ring ${r}`).toBeGreaterThan(10);
        }
      }
    }
  }, 60_000);

  it("under a low sun its barrel darkens nothing of its turret's roof at any aim, and still lays its strip of shadow on the deck and the ground past the turret", () => {
    for (const [chassis, addons, aims, time] of [
      ['class2', [], AIMS, 'morning'],
      ['class2', [], [90 * DEG, -90 * DEG], 'afternoon'],
      ['class2', ['twinTurret'], [90 * DEG], 'morning'],
    ] as [ChassisId, string[], number[], TimeOfDay][]) {
      for (const aim of aims) {
        const [shown, hidden] = [hull(chassis, addons, [aim]), hull(chassis, addons, [aim], [0])];
        const [a, b] = [lit(shown, time), lit(hidden, time)];
        const ring = shown.rings[0]!;
        const where = `${chassis} ${addons} at ${Math.round(aim / DEG)}°, ${time}`;
        expect(darker(a, b, roof(shown, ring)), where).toEqual([]);
        const elsewhere = Array.from({ length: W * W }, (_, i) => i).filter((i) => shown.top[i] !== ring.turret && !ring.barrels.includes(shown.top[i]!));
        expect(darker(a, b, elsewhere).length, where).toBeGreaterThan(15);
      }
    }
  }, 30_000);

  it("a turret is still shaded by what stands over it: the dorsal ring's barrel, laid over the main turret, darkens the main turret's roof", () => {
    // The dorsal ring (behind the main turret) turned to face ahead, its barrel over the main turret; the morning sun.
    const [shown, hidden] = [hull('class2', ['dorsalRing'], [0, 0]), hull('class2', ['dorsalRing'], [0, 0], [1])];
    const [a, b] = [lit(shown, 'morning'), lit(hidden, 'morning')];
    const main = shown.rings[0]!;
    expect(darker(a, b, roof(shown, main)).length).toBeGreaterThan(5);
  }, 10_000);
});
