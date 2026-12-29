import { describe, expect, it, vi } from 'vitest';
import { lightHeights } from '@html-games/light/webgl';
import { CHASSIS, type ChassisId } from '../../../src/content/chassis';
import { LIGHT } from '../../../src/content/tuning';
import type { TimeOfDay } from '../../../src/config';
import { hullArt } from '../../../src/render/hulls';
import { Interp } from '../../../src/render/interp';
import { FULL, levelsOf, markOf, type HeightField, type HeightPicture } from '../../../src/render/light/heights';
import { startLight } from '../../../src/render/light/lightSwitch';
import { sunOf } from '../../../src/render/light/lights';
import { FieldBuild, type LightPilot, type Thing } from '../../../src/render/light/pilot';
import { litPicture, litSheet, type LitPicture } from '../../../src/render/lit';
import { bridgeDeck, footbridge } from '../../../src/render/lit/heights/roads';
import { cutPieces } from '../../../src/render/lit/terrain/cutting';
import { ovPieces } from '../../../src/render/lit/terrain/overpass';
import { LOOKS } from '../../../src/render/looks';
import { ENEMY_ART } from '../../../src/render/oldPictures/placeholder';
import { DECK_DEPTH, ovFrame } from '../../../src/render/views/overpassPieces';
import { TILE } from '../../../src/render/views/tileFrames';
import { TrailerView } from '../../../src/render/views/trailerView';
import { practiceBehemoth } from '../../../src/sim/practice';
import { restoreBehemoth } from '../../../src/sim/run';

/**
 * A deck over a rail cutting or a river under the light (docs/features/03-city.md "Rail cuttings,
 * drawn"): a hull, or any unit, with any part of it on the deck or across its side edge stands on
 * the deck's plates, level, over the floor beside the deck too, and nothing of the deck (its
 * plates, a girder's beam, a light bridge's kerb and handrail) shades it; so its shadow on the
 * plates is its shadow on any ground, and past the deck's edge it falls from the deck's height. Up
 * the road onto the deck and off it, it rises and falls with the road's own level, with no step.
 * Wholly beside the deck, on the floor, it stands as ever and lies in the deck's shadow as the
 * light gives it. The pilot's own frame build over a stand-in scene (the hull's real battle view,
 * the trailer's, the deck's and the floor's real pictures), lit by the light's CPU twin.
 */

// The hull views and the pilot use Phaser's constants; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

type Frame = { texture: { key: string }; width: number; height: number; standing?: HeightPicture };
const look = LOOKS.temperate[0]!;
/** Pictures by texture and frame: the boot set's, the look's terrain sheet's (`tiles`), and its cutting sheet's (`cut`). */
const sheets: Record<string, ReadonlyMap<string, LitPicture>> = { tiles: litSheet('temperate', look).tiles, cut: cutPieces('temperate', look) };
const frames = new Map<string, Frame>();
function frameOf(key: string, name?: string | number): Frame {
  const id = `${key}|${name ?? ''}`;
  let f = frames.get(id);
  if (!f) {
    const pic = sheets[key]?.get(String(name)) ?? litPicture(key, name ?? undefined);
    const levels = pic && levelsOf(pic.height, LIGHT.top);
    const unders = pic?.under && levelsOf(pic.under, LIGHT.top);
    f = { texture: { key }, width: pic?.w ?? 0, height: pic?.h ?? 0, standing: pic && levels ? { w: pic.w, h: pic.h, levels, ...(unders ? { unders } : {}), mark: markOf(levels, unders) } : undefined };
    frames.set(id, f);
  }
  return f;
}

/** The pilot as the views and the frame build ask it. */
const riding = new WeakMap<object, number>();
const beneath = new WeakMap<object, Thing>();
const stills = new Map<object, { floor: boolean | 'deck' | 'over'; heights?: Float32Array; width?: number }>();
const floating = new WeakSet<object>();
const pilot = {
  layer: null,
  rides: (o: object, px: number) => riding.set(o, px),
  rideOf: (o: object) => riding.get(o) ?? 0,
  drawnUnder: (o: object, over: Thing) => beneath.set(o, over),
  drawnUnderOf: (o: object) => beneath.get(o),
  still: () => {},
  stillOf: (o: object) => stills.get(o),
  covers: () => {},
  coversOf: () => false,
  afloatOf: (o: object) => floating.has(o),
  vary: () => {},
  groundOf: (said: { heights?: Float32Array; width?: number }) => (said.heights && said.width ? { w: said.width, h: said.heights.length / said.width, levels: levelsOf(said.heights, LIGHT.top) } : undefined),
  heightsOf: (f: Frame) => f.standing,
} as unknown as LightPilot;
await startLight('full', async () => ({ makeLight: () => pilot }));

/** A stand-in scene's image or container: what the frame build reads of one, and what the hull view sets. */
function make(type: string, x: number, y: number, key?: string, name?: string | number, children?: Thing[]): Thing {
  const o: Record<string, unknown> = { type, x, y, rotation: 0, scaleX: 1, scaleY: 1, depth: 0, scrollFactorX: 1, visible: true, alpha: 1, blendMode: 0, flipX: false, flipY: false, originX: 0.5, originY: 0.5, frame: key ? frameOf(key, name) : undefined, list: children ? [...children] : undefined };
  const frame = () => o.frame as Frame | undefined;
  Object.defineProperties(o, {
    texture: { get: () => frame()?.texture ?? { key: '__none' } },
    displayOriginX: { get: () => (o.originX as number) * (frame()?.width ?? 0) },
    displayOriginY: { get: () => (o.originY as number) * (frame()?.height ?? 0) },
  });
  const set = (k: string) => (v: unknown) => ((o[k] = v), self);
  const methods: Record<string, (...a: never[]) => unknown> = {
    setOrigin: (ox: number, oy?: number) => ((o.originX = ox), (o.originY = oy ?? ox), self),
    setDepth: set('depth'), setVisible: set('visible'), setAlpha: set('alpha'), setBlendMode: set('blendMode'), setRotation: set('rotation'), setFlipX: set('flipX'), setFlipY: set('flipY'),
    setTexture: (k: string, n?: string) => ((o.frame = frameOf(k, n)), self),
    setFrame: (n: string) => ((o.frame = frameOf(frame()!.texture.key, n)), self),
    setFlip: (a: boolean, b: boolean) => ((o.flipX = a), (o.flipY = b), self),
    setPosition: (a: number, b?: number) => ((o.x = a), (o.y = b ?? a), self),
    setScale: (a: number, b?: number) => ((o.scaleX = a), (o.scaleY = b ?? a), self),
    add: (c: Thing | Thing[]) => ((o.list as Thing[]).push(...[c].flat()), self),
  };
  const self = new Proxy(o, { get: (t, k: string) => (k in t ? o[k] : (methods[k] ?? (() => self))) }) as unknown as Thing;
  return self;
}
type Image = Thing & { setOrigin(x: number, y: number): Image };
const scene = {
  add: {
    image: (x: number, y: number, k: string, n?: string | number) => make('Image', x, y, k, n) as Image,
    sprite: (x: number, y: number, k: string, n?: string | number) => make('Sprite', x, y, k, n),
    container: (x: number, y: number, c?: Thing[]) => make('Container', x, y, undefined, undefined, c ?? []),
  },
  textures: { exists: () => true },
};

const W = 128;
/** How much of the field round its edge is there only to throw shadows in. */
const MARGIN = 24;
/** The cutting or the river: four columns up the screen from y = 0, the street (1.6 px) or the bank's road either side; its floor or the water is 0. */
const BAND = 4 * TILE;
const STREET = 1.6;
type Deck = 'girder' | 'light' | 'rail' | 'foot';
/** What the deck crosses: a cutting's floor (its gravel and rails, `cut`), or a river's water. */
type Bed = 'cut' | 'water';
/** A deck's span across the screen: a girder bridge's four tiles, a light bridge's one, a rail bridge's two, a footbridge's one. */
const SPAN: Record<Deck, [number, number]> = { girder: [4 * TILE, 8 * TILE], light: [5 * TILE, 6 * TILE], rail: [5 * TILE, 7 * TILE], foot: [5 * TILE, 6 * TILE] };
/** A deck's frame on the tile sheet, by which of its sides are the span's edge (1 left, 2 right). */
const deckFrame = (deck: Deck, edges: number) => (deck === 'rail' ? `rb.${edges}.r` : deck === 'foot' ? 'fb.w' : `b.${deck === 'light' ? 'l' : 'g'}.${edges}`);

/** How a scene is laid (`cutting`). */
interface Lay {
  /** How the deck is said to the pilot: 'deck', as the terrain view says it; or a plain floor, as it was before. */
  kind?: boolean | 'deck';
  /** Where the deck runs across the screen; left out, its bridge's span. */
  span?: [number, number];
  bed?: Bed;
  /** Over a cutting, the deck's ends over its outer columns (`cut.end`, coming down to the street at the coping) in place of the plain deck there. */
  ends?: boolean;
  /** No cutting and no river: the street, level, everywhere. */
  level?: boolean;
}

/** The cutting's floor or the river round (cx, cy) with a deck across it, or none. */
function cutting(cx: number, cy: number, deck: Deck | null, lay: Lay = {}): { things: Thing[]; x0: number; y0: number } {
  const [x0, y0] = [Math.round(cx) - W / 2, Math.round(cy) - W / 2];
  return { things: laid(x0 - 2 * TILE, y0 - 2 * TILE, W + 4 * TILE, W + 4 * TILE, deck, lay), x0, y0 };
}

/** The same over the world's pixels from (gx, gy), `gw` across and `gh` down. */
function laid(gx: number, gy: number, gw: number, gh: number, deck: Deck | null, { kind = 'deck', span = deck ? SPAN[deck] : undefined, bed = 'cut', ends = false, level = false }: Lay = {}): Thing[] {
  const heights = new Float32Array(gw * gh);
  for (let j = 0; j < gh; j++) heights.fill(!level && gy + j >= 0 && gy + j < BAND ? 0 : STREET, j * gw, (j + 1) * gw);
  const ground = make('Image', gx, gy);
  stills.set(ground, { floor: true, heights, width: gw });
  const things = [ground];
  if (level) return things;
  for (let row = Math.floor(gx / TILE); row * TILE < gx + gw; row++) {
    for (let c = 0; c < 4; c++) {
      const floor = bed === 'water' ? scene.add.image(row * TILE, c * TILE, 'tiles', 'water0').setOrigin(0, 0) : scene.add.image(row * TILE, c * TILE, 'cut', `cut.floor.${c === 0 || c === 3 ? 'shoulder' : 'track'}.0`).setOrigin(0, 0);
      stills.set(floor, { floor: true });
      things.push(floor);
      if (!deck || !span || row * TILE < span[0] || row * TILE >= span[1]) continue;
      // A girder's beam or a light bridge's handrail along the bridge's own side edges, wherever the deck runs.
      const edges = (row * TILE === SPAN[deck][0] ? 1 : 0) | ((row + 1) * TILE === SPAN[deck][1] ? 2 : 0);
      const frame = deckFrame(deck, edges);
      // The band's top tile on the screen is its high column, its bottom its low one.
      const end = ends && bed === 'cut' && (c === 0 || c === 3) ? `cut.end.${c === 0 ? 'hi' : 'lo'}.${frame}` : null;
      const img = end ? scene.add.image(row * TILE, c * TILE, 'cut', end).setOrigin(0, 0) : scene.add.image(row * TILE, c * TILE, 'tiles', frame).setOrigin(0, 0);
      stills.set(img, { floor: kind });
      things.push(img);
    }
  }
  return things;
}

/** A hull of `chassis` at (x, y) of the screen, heading up it: its battle view's root. */
function hull(chassis: ChassisId, x: number, y: number): Thing[] {
  const b = restoreBehemoth(practiceBehemoth({ chassis, addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }), 0, 0);
  const view = hullArt(chassis).view(scene as never, b);
  view.update(b, { x: -y, y: x, heading: 0, turret: 0 }, b.turrets.map((t) => t.angle), b.hardpoints.map((h) => h.angle), 0, 0, []);
  return [view.root as unknown as Thing];
}
/** A hull of `chassis` towing a trailer, heading up the screen: `at` moves the hull to (x, y) and gives its battle view's root and the trailer's; `back`, how far behind the hull's middle the trailer's is. */
function towing(chassis: ChassisId): { at: (x: number, y: number) => Thing[]; back: number } {
  const b = restoreBehemoth(practiceBehemoth({ chassis, addons: ['trailer'], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }), 0, 0);
  const view = hullArt(chassis).view(scene as never, b);
  const t = b.trailer!;
  const back = b.x - t.x;
  const towed = new TrailerView(scene as never, t);
  const now = new Interp();
  const at = (x: number, y: number) => {
    [b.x, b.y, t.x, t.y] = [-y, x, -y - back, x];
    view.update(b, { x: -y, y: x, heading: 0, turret: 0 }, b.turrets.map((r) => r.angle), b.hardpoints.map((h) => h.angle), 0, 0, []);
    towed.update(b, [], now, 0, 0);
    return [view.root, towed.root] as unknown as Thing[];
  };
  return { at, back };
}
/** A light tank as the units' view draws it, its body and turret two images, facing up the screen. */
function tank(x: number, y: number): Thing[] {
  const art = ENEMY_ART.lightTank;
  return [make('Image', x, y, art.body), make('Image', x, y, art.turret!.key)].map((o) => {
    (o as unknown as { rotation: number }).rotation = -Math.PI / 2;
    return o;
  });
}
const squad = (x: number, y: number): Thing[] => [make('Image', x, y, ENEMY_ART.infantry.body)];
/**
 * A boat on the water, going across the screen, said to be afloat as the units' view says a boat
 * is (`afloat` false: not said). The boats have no lit picture yet (drawn flat, standing nothing),
 * so a light tank's stands in for one: what is tested is that a thing afloat is not lifted.
 */
function boat(afloat: boolean) {
  return (x: number, y: number): Thing[] => {
    const art = ENEMY_ART.lightTank;
    return [make('Image', x, y, art.body), make('Image', x, y, art.turret!.key)].map((o) => {
      if (afloat) floating.add(o);
      return o;
    });
  };
}

function built(list: Thing[], x0: number, y0: number): HeightField {
  const field: HeightField = { w: W, h: W, data: new Uint32Array(W * W) };
  new FieldBuild(pilot as never, field).build(list, x0, y0);
  return field;
}
/** A pixel's top, in game pixels. */
const topPx = (v: number) => ((((v & 0xff) << 8) | (v >>> 24)) / FULL) * LIGHT.top;

/** The field with nothing standing on the cutting, made once for each place and deck. */
const bares = new Map<string, HeightField>();
function bare(cx: number, cy: number, deck: Deck | null, lay: Lay = {}): HeightField {
  const key = JSON.stringify([cx, cy, deck, lay]);
  let field = bares.get(key);
  if (!field) {
    const s = cutting(cx, cy, deck, lay);
    bares.set(key, (field = built(s.things, s.x0, s.y0)));
  }
  return field;
}

/** `units` at (cx, cy) over a cutting with `deck`: the field, and the pixels they stand on (where it is not as it is without them). */
function stood(units: (x: number, y: number) => Thing[], cx: number, cy: number, deck: Deck | null, lay: Lay = {}) {
  const s = cutting(cx, cy, deck, lay);
  const field = built([...s.things, ...units(cx, cy)], s.x0, s.y0);
  const empty = bare(cx, cy, deck, lay);
  const mine = Array.from({ length: W * W }, (_, i) => i).filter((i) => field.data[i] !== empty.data[i]);
  return { ...s, field, mine };
}
type Stood = ReturnType<typeof stood>;
const lowest = (s: Stood) => Math.min(...s.mine.map((i) => topPx(s.field.data[i]!)));

/** The tallest pixel of the deck in the field (one with open air under it, not the units'), in game pixels. */
function deckTop(s: Stood): number {
  const own = new Set(s.mine);
  let top = 0;
  s.field.data.forEach((v, i) => {
    if (!own.has(i) && ((v >>> 8) & 0xff) > ((v >>> 16) & 0xff)) top = Math.max(top, topPx(v));
  });
  return top;
}

/**
 * How bright each pixel is lit at `time` (the soft look, the battle's numbers), the mean of the
 * light's three channels. The sun and the moon throw their shadows at full and at low alike (low
 * lets fewer of the battle's own lights throw theirs), so one quality's casters stand for both.
 */
function lit(field: HeightField, x0: number, y0: number, time: TimeOfDay, look: 'soft' | 'stepped' = 'soft'): Float32Array {
  const { w, h } = field;
  const n = w * h;
  const [data, fine, under, below] = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
  for (let i = 0; i < n; i++) {
    const v = field.data[i]!;
    [data[i], under[i], below[i], fine[i]] = [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff, v >>> 24];
  }
  const sky = { area: { x: x0, y: y0, w, h }, top: LIGHT.top, margin: MARGIN, sun: sunOf(time), lights: [], casters: LIGHT.casters, least: time === 'night' ? LIGHT.nightLeast : LIGHT.least, steps: LIGHT.steps, shadow: LIGHT.shadow };
  const l = lightHeights({ w, h, data, fine, under, below }, sky, look);
  const ow = w - 2 * MARGIN;
  const out = new Float32Array(n);
  for (let y = 0; y < h - 2 * MARGIN; y++) {
    for (let x = 0; x < ow; x++) {
      const k = (y * ow + x) * 4;
      out[(y + MARGIN) * w + x + MARGIN] = (l[k]! + l[k + 1]! + l[k + 2]!) / 3;
    }
  }
  return out;
}

/**
 * The units' pixels darker (by more than two of the light picture's 255) than with the deck taken
 * away but for a ring two pixels wide round them (so the slope at their rim, which reads their
 * neighbours, is the same either way): what the deck's shadow darkens of them.
 */
function shaded(s: Stood, cx: number, cy: number, time: TimeOfDay, bed: Bed = 'cut'): number[] {
  const away = bare(cx, cy, null, { bed });
  const own = new Set(s.mine);
  const ring = new Set<number>();
  for (const i of s.mine) for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) ring.add(i + dy * W + dx);
  const without = Uint32Array.from(s.field.data, (v, i) => (own.has(i) || ring.has(i) ? v : away.data[i]!));
  const a = lit(s.field, s.x0, s.y0, time);
  const b = lit({ w: W, h: W, data: without }, s.x0, s.y0, time);
  return s.mine.filter((i) => a[i]! > 0 && a[i]! < b[i]! - 2);
}

const MID = BAND / 2;
/** Where a hull's middle stands across each of a deck's side edges, most of it over the floor. */
const across = (deck: Deck) => [SPAN[deck][0] - 8, SPAN[deck][1] + 8];
const DECKS: Deck[] = ['girder', 'light'];
/** Every kind of bridge's deck: a road bridge's (girder and light), a rail bridge's, a footbridge's. */
const EVERY: Deck[] = ['girder', 'light', 'rail', 'foot'];
const SUNS: TimeOfDay[] = ['morning', 'afternoon', 'night'];
const CHASSIS_IDS: ChassisId[] = ['class2', 'lance', 'strider', 'skimmer', 'dreadnought', 'carrier'];

const BEDS: Bed[] = ['cut', 'water'];
const over = (bed: Bed) => (bed === 'cut' ? 'a cutting' : 'a river');

/** How high a deck's plates stand over what it crosses, in game pixels (a rail bridge's are a road bridge's, under its sleepers and rails). */
const PLATE: Record<Deck, number> = { girder: bridgeDeck.girder.top, light: bridgeDeck.light.top, rail: bridgeDeck.girder.top, foot: footbridge.top };
/** How far over its plates a deck's own level may stand: a rail bridge's sleepers and rails lie on its plates. */
const PLATE_SLACK: Record<Deck, number> = { girder: 0.1, light: 0.1, rail: 0.7, foot: 0.1 };
/** A level street with no cutting in it, for what a thing stands and throws of itself where it is (its tracks' links lie as it has driven). */
const LEVEL: Lay = { level: true };

/**
 * What each pixel of the units stood at (cx, cy) stands on, in game pixels, with the world's row it
 * is in and how tall the unit is there of itself: its top, less its top at the same pixel of the
 * same picture on a level street, less the street.
 */
function footing(units: (x: number, y: number) => Thing[], cx: number, cy: number, s: Stood): { y: number; on: number; own: number }[] {
  const level = stood(units, cx, cy, null, LEVEL);
  const there = new Set(level.mine);
  return s.mine.filter((i) => there.has(i)).map((i) => {
    const own = topPx(level.field.data[i]!) - STREET;
    return { y: Math.floor(i / W) + s.y0, on: topPx(s.field.data[i]!) - own, own };
  });
}
/** The rows of the band where a deck's level is its plates' (past the half tile at each end where it meets the road's). */
const onPlates = (f: { y: number }) => f.y >= TILE / 2 && f.y < BAND - TILE / 2;

/** The units' shadow: the field's pixels darker for them (by more than 3 of the light picture's 255), not their own. */
function shadow(s: Stood, without: HeightField, time: TimeOfDay): number[] {
  const own = new Set(s.mine);
  const [a, b] = [lit(s.field, s.x0, s.y0, time), lit(without, s.x0, s.y0, time)];
  return Array.from({ length: W * W }, (_, i) => i).filter((i) => !own.has(i) && a[i]! > 0 && b[i]! - a[i]! > 3);
}
/** How far the furthest pixel of `from` is from the first pixel that is `to` on its way to the light, in pixels along that way; 0 if none meets one. */
function reach(from: readonly number[], to: (i: number) => boolean, time: TimeOfDay): number {
  const sun = sunOf(time);
  const [dx, dy] = [Math.sin(sun.bearing), -Math.cos(sun.bearing)];
  let most = 0;
  for (const i of from) {
    for (let t = 1; t <= 64; t++) {
      const [x, y] = [Math.floor((i % W) + 0.5 + dx * t), Math.floor(Math.floor(i / W) + 0.5 + dy * t)];
      if (x < 0 || y < 0 || x >= W || y >= W) break;
      if (to(y * W + x)) {
        most = Math.max(most, t);
        break;
      }
    }
  }
  return most;
}
/** How far the furthest pixel of `from` is from any pixel of `to` (or of one of `or`), in whole pixels (the larger of across and down), pixels numbered `stride` a row; 24 if none is that near. */
function far(from: Iterable<number>, to: ReadonlySet<number>, stride: number, ...or: ReadonlySet<number>[]): number {
  let most = 0;
  for (const k of from) {
    let r = 0;
    const near = (): boolean => {
      for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r && (to.has(k + dy * stride + dx) || or.some((set) => set.has(k + dy * stride + dx)))) return true;
      return false;
    };
    while (r < 24 && !near()) r++;
    most = Math.max(most, r);
  }
  return most;
}

describe("a bridge's deck never shades what is on it, over a cutting or a river (render/light/heights.ts `deckUnder`)", () => {
  it("every hull across either side edge of a girder, light, rail, or foot bridge, or on it, stands on the deck's plates at every pixel, over the floor or the water beside the deck too: never lower, and level (a low pixel beside a beam or a rail is raised clear of it, no more); with the deck a plain floor (as it was) it sagged toward the floor", () => {
    for (const bed of BEDS) {
      for (const chassis of CHASSIS_IDS) {
        const units = (cx: number, cy: number) => hull(chassis, cx, cy);
        for (const deck of EVERY) {
          for (const x of [...across(deck), (SPAN[deck][0] + SPAN[deck][1]) / 2]) {
            const where = `${chassis} on the ${deck} deck over ${over(bed)} at ${x}`;
            const feet = footing(units, x, MID, stood(units, x, MID, deck, { bed })).filter(onPlates);
            expect(Math.min(...feet.map((f) => f.on)), where).toBeGreaterThan(PLATE[deck] - 0.1);
            // What stands taller of itself than any part of a deck stands over its plates is on the plates exactly.
            expect(Math.max(...feet.filter((f) => f.own > 2.5).map((f) => f.on)), where).toBeLessThan(PLATE[deck] + PLATE_SLACK[deck]);
            // Nothing of it is raised more than a beam or a rail stands over the plates.
            expect(Math.max(...feet.map((f) => f.on)), where).toBeLessThan(PLATE[deck] + 2.6);
            // As it was, sagging toward the floor beside the deck.
            if (x === across(deck)[0]) expect(Math.min(...footing(units, x, MID, stood(units, x, MID, deck, { bed, kind: true })).filter(onPlates).map((f) => f.on)), `${where}, as it was`).toBeLessThan(PLATE[deck] - 1);
          }
        }
      }
    }
  }, 300_000);

  it('so by a morning sun, an afternoon sun, and the moon, at full and at low, no pixel of a hull across a side edge is darker for the deck; with the deck a plain floor (as it was) some were', () => {
    let before = 0;
    // The Class II over both decks over a cutting and a river, and the Skimmer (the lowest skirt of the hulls) over the girder's over a cutting.
    const cases: [ChassisId, Deck, Bed][] = [['class2', 'girder', 'cut'], ['class2', 'light', 'cut'], ['skimmer', 'girder', 'cut'], ['class2', 'girder', 'water'], ['class2', 'light', 'water']];
    for (const [chassis, deck, bed] of cases) {
      for (const x of across(deck)) {
        const s = stood((cx, cy) => hull(chassis, cx, cy), x, MID, deck, { bed });
        for (const time of SUNS) expect(shaded(s, x, MID, time, bed), `${chassis} on the ${deck} deck over ${over(bed)} at ${x}, ${time}`).toEqual([]);
        before += shaded(stood((cx, cy) => hull(chassis, cx, cy), x, MID, deck, { bed, kind: true }), x, MID, 'morning', bed).length;
      }
    }
    expect(before).toBeGreaterThan(0);
  }, 240_000);

  it('so a hull across a side edge is lit as on a deck under all of it: level, not sagging toward the floor or the water, its inside lit the same to within a few steps; with the deck a plain floor (as it was) it sagged and half of it was lit darker', () => {
    /** The light on the pixels of the hull whose every neighbour two pixels round is the hull's too (the slope at its rim reads what is beside it). */
    const inside = (s: Stood, time: TimeOfDay) => {
      const own = new Set(s.mine);
      const l = lit(s.field, s.x0, s.y0, time);
      return s.mine.filter((i) => [-2, -1, 0, 1, 2].every((dy) => [-2, -1, 0, 1, 2].every((dx) => own.has(i + dy * W + dx)))).map((i) => [i, l[i]!] as const);
    };
    /** A deck under the whole field, with the bridge's own beam or handrail where they are. */
    const WIDE: [number, number] = [-20 * TILE, 20 * TILE];
    let before = 0;
    for (const bed of BEDS) {
      for (const deck of DECKS) {
        for (const x of across(deck)) {
          const hulled = (lay: Lay) => stood((cx, cy) => hull('class2', cx, cy), x, MID, deck, { bed, ...lay });
          const [now, was, level] = [hulled({}), hulled({ kind: true }), hulled({ span: WIDE })];
          for (const time of SUNS) {
            const want = new Map(inside(level, time));
            // Within a few steps of the light: under the main gun the soft look blends the open air the hull keeps over the deck with its own, a step or a few either way.
            expect(inside(now, time).filter(([i, v]) => Math.abs(v - want.get(i)!) > 12), `on the ${deck} deck over ${over(bed)} at ${x}, ${time}`).toEqual([]);
            before += inside(was, time).filter(([i, v]) => v < want.get(i)! - 12).length;
          }
        }
      }
    }
    expect(before).toBeGreaterThan(2000);
  }, 240_000);

  it('a light tank (its body and turret apart) and a squad across a side edge stand on the deck the same way', () => {
    for (const bed of BEDS) {
      for (const [units, name] of [
        [tank, 'tank'],
        [squad, 'squad'],
      ] as const) {
        // Across the girder's left edge and the light bridge's right one.
        for (const [deck, x] of [['girder', SPAN.girder[0] - 2], ['light', SPAN.light[1] + 2]] as [Deck, number][]) {
          const s = stood(units, x, MID, deck, { bed });
          expect(Math.min(...footing(units, x, MID, s).map((f) => f.on)), `${name} on the ${deck} deck over ${over(bed)} at ${x}`).toBeGreaterThan(PLATE[deck] - 0.1);
          if (bed === 'cut') for (const time of SUNS) expect(shaded(s, x, MID, time), `${name} on the ${deck} deck at ${x}, ${time}`).toEqual([]);
        }
      }
    }
  }, 150_000);

  it("a hull wholly beside a deck stands as it would with no deck there, lower than the deck's tallest part, so the deck's shadow falls on it as the light gives it; and the deck and what is round it are to the light as they were", () => {
    for (const bed of BEDS) {
      for (const deck of DECKS) {
        // Its right side a pixel or two short of the deck's left edge.
        const x = SPAN[deck][0] - 21;
        const s = stood((cx, cy) => hull('class2', cx, cy), x, MID, deck, { bed });
        const was = stood((cx, cy) => hull('class2', cx, cy), x, MID, deck, { bed, kind: true });
        expect(s.mine.every((i) => s.field.data[i] === was.field.data[i])).toBe(true);
        expect(Array.from(bare(x, MID, deck, { bed }).data)).toEqual(Array.from(bare(x, MID, deck, { bed, kind: true }).data));
        expect(lowest(s)).toBeLessThan(deckTop(s));
      }
    }
  }, 150_000);

  it("a hull the sim has beside a deck, on the water or the floor (its ground box on no deck tile), with its picture reaching over the deck's edge, stands as wholly off a deck, as with the deck a plain floor: every pixel, so its shadow too by a low sun and the moon; it was lifted onto the deck's plates, shadow and all", () => {
    let reached = 0;
    for (const bed of BEDS) {
      for (const chassis of CHASSIS_IDS) {
        const units = (cx: number, cy: number) => hull(chassis, cx, cy);
        // The ground box's side (sim/behemoth.ts `groundFootprint`) a pixel or so short of the deck's edge, either side.
        const half = (CHASSIS[chassis].width * CHASSIS[chassis].ground.width) / 2;
        for (const deck of EVERY) {
          for (const x of [SPAN[deck][0] - Math.ceil(half) - 1, SPAN[deck][1] + Math.ceil(half) + 1]) {
            const where = `${chassis} beside the ${deck} deck over ${over(bed)} at ${x}`;
            const [now, was] = [stood(units, x, MID, deck, { bed }), stood(units, x, MID, deck, { bed, kind: true })];
            // Its picture reaches over the deck (where it was lifted onto it).
            if (!now.mine.some((i) => (i % W) + now.x0 >= SPAN[deck][0] && (i % W) + now.x0 < SPAN[deck][1])) continue;
            reached++;
            expect(now.field.data.every((v, i) => v === was.field.data[i]), where).toBe(true);
          }
        }
      }
    }
    // Every hull's picture is wider than its ground box: on most of them it reaches over the deck.
    expect(reached).toBeGreaterThan(2 * CHASSIS_IDS.length);
    // Its shadow by a low sun and the moon, on the water beside a girder bridge: as with the deck a plain floor, and not as lifted onto the plates.
    const x = SPAN.girder[0] - Math.ceil((CHASSIS.class2.width * CHASSIS.class2.ground.width) / 2) - 1;
    const units = (cx: number, cy: number) => hull('class2', cx, cy);
    const [now, was, lifted] = [stood(units, x, MID, 'girder', { bed: 'water' }), stood(units, x, MID, 'girder', { bed: 'water', kind: true }), stood(units, x + 2, MID, 'girder', { bed: 'water' })];
    for (const time of ['morning', 'night'] as const) {
      expect(shadow(now, bare(x, MID, 'girder', { bed: 'water' }), time), time).toEqual(shadow(was, bare(x, MID, 'girder', { bed: 'water', kind: true }), time));
    }
    // Two pixels nearer, its ground box over the deck's edge, it stands across the side edge on the plates, as the ruling has it.
    expect(Math.min(...footing(units, x + 2, MID, lifted).filter(onPlates).map((f) => f.on))).toBeGreaterThan(PLATE.girder - 0.1);
  }, 300_000);

  it('a boat passing under a deck stays on the water, as it was: never lifted onto the deck over it (and would be, were it not said to be afloat)', () => {
    for (const deck of DECKS) {
      for (const x of [(SPAN[deck][0] + SPAN[deck][1]) / 2, SPAN[deck][0] - 4]) {
        const s = stood(boat(true), x, MID, deck, { bed: 'water' });
        const was = stood(boat(true), x, MID, deck, { bed: 'water', kind: true });
        expect(s.mine.length).toBeGreaterThan(0);
        expect(Array.from(s.field.data), `a boat under the ${deck} deck at ${x}`).toEqual(Array.from(was.field.data));
        // Across the deck's side edge, where a thing on the deck stands higher than the water's level gives.
        if (x !== (SPAN[deck][0] + SPAN[deck][1]) / 2) expect(Array.from(stood(boat(false), x, MID, deck, { bed: 'water' }).field.data)).not.toEqual(Array.from(was.field.data));
      }
    }
  }, 30_000);

  it("up the road onto a deck, across it, and off it the hull rises and falls with the road's own level, a little a pixel and never a step, over a river (its deck's end 1.9 px over the bank's road) as over a cutting (its deck's ends coming down to the street); it stepped up 4.1 px as its front reached the deck, and down as it left", () => {
    /** The biggest rise or fall, in game pixels, of the hull's middle as it drives up the screen a pixel at a time from wholly on the road below the band to wholly on the road above it. */
    const step = (bed: Bed) => {
      const x = (SPAN.girder[0] + SPAN.girder[1]) / 2;
      let [was, most] = [NaN, 0];
      for (let y = BAND + 44; y >= -44; y--) {
        const s = stood((cx, cy) => hull('class2', cx, cy), x, y, 'girder', { bed, ends: true });
        const here = topPx(s.field.data[(y - s.y0) * W + x - s.x0]!);
        if (!Number.isNaN(was)) most = Math.max(most, Math.abs(here - was));
        was = here;
      }
      return most;
    };
    for (const bed of BEDS) {
      const most = step(bed);
      expect(most, over(bed)).toBeGreaterThan(0);
      expect(most, over(bed)).toBeLessThan(0.2);
    }
  }, 300_000);
});

describe("a hull's shadow over a bridge changes at the deck's edge, in space, not at a moment (render/light/heights.ts `Footing.decked`)", () => {
  const MIDDLE = (SPAN.girder[0] + SPAN.girder[1]) / 2;
  const class2 = (cx: number, cy: number) => hull('class2', cx, cy);
  /** The Class II set 18 px off the field's middle toward the light, so the field holds the whole of its shadow (38 px of room, where a low sun's reaches 21 on level ground and 30 past a deck's edge). */
  const toLight = (time: TimeOfDay) => (time === 'morning' ? 18 : -18);
  const aside = (time: TimeOfDay) => (cx: number, cy: number) => hull('class2', cx + toLight(time), cy);

  it("on a deck's plates, a girder 6 px from its side, the hull stands as on any level ground and throws the same shadow, to a pixel, by a morning sun, an afternoon sun, and the moon (it stood at the beam's height, 2 px over the plates, its shadow 3 to 5 px longer)", () => {
    /** A deck under the whole field, its girders where the bridge's are. */
    const WIDE: [number, number] = [-20 * TILE, 20 * TILE];
    for (const bed of BEDS) {
      for (const time of SUNS) {
        // Its shadow falling away from the girder, onto plain plates.
        const x = (time === 'morning' ? SPAN.girder[0] - 26 : SPAN.girder[1] + 26) - toLight(time);
        const units = aside(time);
        const [on, level] = [stood(units, x, MID, 'girder', { bed, span: WIDE }), stood(units, x, MID, null, LEVEL)];
        for (const f of footing(units, x, MID, on).filter(onPlates)) expect(Math.abs(f.on - PLATE.girder)).toBeLessThan(0.05);
        // Its shadow on the rows of the deck whose light passes only what stands on the plates (the moon's comes 16 px down the screen).
        const rows = (i: number) => Math.floor(i / W) + on.y0 >= TILE / 2 + 16 && Math.floor(i / W) + on.y0 < BAND - TILE / 2;
        const [here, there] = [shadow(on, bare(x, MID, 'girder', { bed, span: WIDE }), time), shadow(level, bare(x, MID, null, LEVEL), time)];
        expect(here.filter(rows).length, `${over(bed)}, ${time}`).toBeGreaterThan(100);
        expect(Math.max(far(here.filter(rows), new Set(there), W), far(there.filter(rows), new Set(here), W)), `${over(bed)}, ${time}`).toBeLessThanOrEqual(1);
      }
    }
  }, 300_000);

  /**
   * A rig driven up the road from its nose 12 px short of a girder bridge to its tail 12 px past it,
   * `v` pixels a frame, the field following it: the furthest its shadow (the stepped look's, hard to
   * the pixel: the world's pixels darker for the rig, not its own) is from the last frame's at any
   * frame, in pixels. A pixel beside what the deck itself shades is not far: the rig's shadow runs on
   * under the deck's own, where it does not show, and comes out the far side of it a pixel at a
   * time. Nor is one at the rig's own foot: the light on a pixel reads the heights two pixels round
   * it. `len`: the hull's length; `tail`: how far the rig reaches behind the hull.
   */
  function drive(at: (x: number, y: number) => Thing[], bed: Bed, time: TimeOfDay, v: number, len: number, tail = 0): number {
    // Room for the shadow on the side it falls to (44 px across by a low sun, 16 down), in a field no larger than it must be.
    const [w, h] = [136, 136 + tail];
    const x0 = MIDDLE - (time === 'morning' ? 88 : 48);
    const top = (y: number) => Math.round(y) - 60;
    const [from, to] = [BAND + len / 2 + 12, -len / 2 - tail - 12];
    const [y0, y1] = [top(to), top(from) + h];
    const lay: Lay = { bed, ends: bed === 'cut' };
    const road = (deck: Deck | null) => laid(x0 - 2 * TILE, y0 - 2 * TILE, w + 4 * TILE, y1 - y0 + 4 * TILE, deck, lay);
    // The road with no rig on it, lit once; and what the deck itself shades of it (darker than with no deck there).
    const over = (deck: Deck | null): HeightField => {
      const whole: HeightField = { w, h: y1 - y0, data: new Uint32Array(w * (y1 - y0)) };
      new FieldBuild(pilot as never, whole).build(road(deck), x0, y0);
      return whole;
    };
    const whole = over('girder');
    const without = lit(whole, x0, y0, time, 'stepped');
    const open = lit(over(null), x0, y0, time, 'stepped');
    const shade = new Set(Array.from({ length: without.length }, (_, i) => i).filter((i) => open[i]! - without[i]! > 3));
    const things = road('girder');
    const field: HeightField = { w, h, data: new Uint32Array(w * h) };
    const build = new FieldBuild(pilot as never, field);
    let last: Set<number> | null = null;
    let most = 0;
    for (let y = from; y >= to; y -= v) {
      const fy = top(y);
      build.build([...things, ...at(MIDDLE, y)], x0, fy);
      const l = lit(field, x0, fy, time, 'stepped');
      const [now, own] = [new Set<number>(), new Set<number>()];
      // Kept clear of the field's own edge, which moves with the rig.
      for (let j = MARGIN + 3; j < h - MARGIN - 3; j++) {
        for (let i = MARGIN; i < w - MARGIN; i++) {
          const [k, wk] = [j * w + i, (j + fy - y0) * w + i];
          if (field.data[k] !== whole.data[wk]) own.add(wk);
          else if (without[wk]! - l[k]! > 3) now.add(wk);
        }
      }
      if (last) most = Math.max(most, far(now, last, w, shade, own), far(last, now, w, shade, own));
      last = now;
    }
    return most;
  }
  const speed = CHASSIS.class2.speed;

  it("driving on along the road, across, and off, frame by frame, the hull and its trailer by a morning sun: no frame's shadow, anywhere, is further from the last frame's than the rig moved (a pixel more for the shadow's own edge); it jumped 13 px as the hull's front reached the deck", () => {
    const rig = towing('class2');
    // At its cruise over a cutting, at its top speed over a river.
    expect(drive(rig.at, 'cut', 'morning', speed.cruise / 60, CHASSIS.class2.length, 72)).toBeLessThanOrEqual(2);
    expect(drive(rig.at, 'water', 'morning', speed.top / 60, CHASSIS.class2.length, 72)).toBeLessThanOrEqual(3);
  }, 600_000);

  it('the same by an afternoon sun and the moon, the hull alone at its top speed', () => {
    for (const bed of BEDS) for (const time of ['afternoon', 'night'] as const) expect(drive(class2, bed, time, speed.top / 60, CHASSIS.class2.length), `${over(bed)}, ${time}`).toBeLessThanOrEqual(3);
  }, 600_000);

  it("across a side edge the hull's shadow on the lower ground beside the deck lies as much further out than on level ground as the deck's own plates throw their shadow there (8 px by a low sun, 3 by the moon; by a low sun it lay 5 px further still, thrown from the beam's height)", () => {
    for (const bed of BEDS) {
      for (const time of SUNS) {
        // The edge its shadow falls past: the left by a morning sun, the right by an afternoon sun and the moon.
        const left = time === 'morning';
        const x = across('girder')[left ? 0 : 1]! - toLight(time);
        const units = aside(time);
        const s = stood(units, x, MID, 'girder', { bed });
        const own = new Set(s.mine);
        const lower = (i: number) => Math.floor(i / W) + s.y0 >= 0 && Math.floor(i / W) + s.y0 < BAND && ((i % W) + s.x0 < SPAN.girder[0] || (i % W) + s.x0 >= SPAN.girder[1]);
        const low = reach(shadow(s, bare(x, MID, 'girder', { bed }), time).filter(lower), (i) => own.has(i), time);
        // On level ground, the same part of its shadow.
        const level = stood(units, x, MID, null, LEVEL);
        const there = new Set(level.mine);
        const flat = reach(shadow(level, bare(x, MID, null, LEVEL), time).filter(lower), (i) => there.has(i), time);
        // The plates' own shadow on the lower ground: a deck that ends in plain plates a tile short of the girder, and the same ground with none.
        const span: [number, number] = left ? [SPAN.girder[0] + TILE, SPAN.girder[1]] : [SPAN.girder[0], SPAN.girder[1] - TILE];
        const edge = span[left ? 0 : 1];
        const [plain, none] = [bare(edge, MID, 'girder', { bed, span }), bare(edge, MID, null, { bed })];
        const [ex, ey] = [edge - W / 2, MID - W / 2];
        const [a, b] = [lit(plain, ex, ey, time), lit(none, ex, ey, time)];
        const deck = (i: number) => Math.floor(i / W) + ey >= 0 && Math.floor(i / W) + ey < BAND && (i % W) + ex >= span[0] && (i % W) + ex < span[1];
        const plates = reach(Array.from({ length: W * W }, (_, i) => i).filter((i) => !deck(i) && a[i]! > 0 && b[i]! - a[i]! > 3), deck, time);
        expect(plates, `${over(bed)}, ${time}`).toBeGreaterThan(2);
        expect(Math.abs(low - flat - plates), `${over(bed)}, ${time}: ${low} on the lower ground, ${flat} on level ground, the plates' own ${plates}`).toBeLessThanOrEqual(2);
      }
    }
  }, 300_000);

  it("the trailer the same, behind a hull coming off a deck: across a side edge it stands on the plates, level, and nothing of the deck shades it", () => {
    const rig = towing('class2');
    /** The trailer alone, its middle at (x, y). */
    const trailer = (x: number, y: number) => [rig.at(x, y - rig.back)[1]!];
    for (const bed of BEDS) {
      for (const x of across('girder')) {
        const s = stood(trailer, x, MID, 'girder', { bed });
        const feet = footing(trailer, x, MID, s).filter(onPlates);
        expect(feet.length).toBeGreaterThan(200);
        expect(Math.min(...feet.map((f) => f.on)), `over ${over(bed)} at ${x}`).toBeGreaterThan(PLATE.girder - 0.1);
        expect(Math.max(...feet.filter((f) => f.own > 2.5).map((f) => f.on)), `over ${over(bed)} at ${x}`).toBeLessThan(PLATE.girder + 0.1);
        for (const time of SUNS) expect(shaded(s, x, MID, time, bed), `over ${over(bed)} at ${x}, ${time}`).toEqual([]);
      }
    }
  }, 300_000);

  it('wholly off a deck (on the road more than half a tile short of it or past it, on the floor or the water beside it) a hull and a trailer stand exactly as with the deck a plain floor, as they did: every pixel of the field the same, so their shadows too', () => {
    const rig = towing('class2');
    const both = (x: number, y: number) => rig.at(x, y);
    for (const bed of BEDS) {
      // The rig's tail 10 px past the deck's far end, the hull's nose 10 px short of its near end, and the hull's side 2 px short of its left edge.
      for (const [units, x, y] of [[both, MIDDLE, -32 - 10 - rig.back - 24], [class2, MIDDLE, BAND + 32 + 10], [class2, SPAN.girder[0] - 21, MID]] as const) {
        for (const ends of [false, true]) {
          const [now, was] = [stood(units, x, y, 'girder', { bed, ends }), stood(units, x, y, 'girder', { bed, ends, kind: true })];
          expect(now.mine.length).toBeGreaterThan(1000);
          expect(now.field.data.every((v, i) => v === was.field.data[i]), `over ${over(bed)} at ${x}, ${y}`).toBe(true);
        }
      }
    }
  }, 300_000);
});

/** An overpass's deck: three columns up the screen from y = 0 (its high column on top), over the street (1.6 px) everywhere. */
const OV = 3 * TILE;
/** The deck's span across the screen: an end tile at each curb and four between. */
const OV_SPAN: [number, number] = [2 * TILE, 8 * TILE];
const ovSheet = ovPieces('temperate', look);
sheets.ov = ovSheet;

/** The street round (cx, cy) with an overpass's deck across it (drawn at the terrain view's deck depth, said 'over'), or none. */
function overpassScene(cx: number, cy: number, deck: boolean): { things: Thing[]; x0: number; y0: number } {
  const [x0, y0] = [Math.round(cx) - W / 2, Math.round(cy) - W / 2];
  const gw = W + 4 * TILE;
  const [gx, gy] = [x0 - 2 * TILE, y0 - 2 * TILE];
  const ground = make('Image', gx, gy);
  stills.set(ground, { floor: true, heights: new Float32Array(gw * gw).fill(STREET), width: gw });
  const things = [ground];
  if (!deck) return { things, x0, y0 };
  const roles = ['hi', 'mid', 'lo'] as const;
  for (let x = OV_SPAN[0]; x < OV_SPAN[1]; x += TILE) {
    for (let c = 0; c < 3; c++) {
      const role = roles[c]!;
      const k = role === 'lo' ? 'x0' : role === 'hi' ? '0x' : '00';
      const frame = x === OV_SPAN[0] ? ovFrame.end(role, 'w', k, 'i') : x + TILE === OV_SPAN[1] ? ovFrame.end(role, 'e', k, 'i') : ovFrame.deck(role, '0');
      const img = scene.add.image(x, c * TILE, 'ov', frame).setOrigin(0, 0);
      (img as unknown as { depth: number }).depth = DECK_DEPTH;
      stills.set(img, { floor: 'over' });
      things.push(img);
    }
  }
  return { things, x0, y0 };
}

/** `units` at (cx, cy), drawn at `depth`, over the street with an overpass's deck (or none): the field, and the pixels they stand on. */
function underOrOver(units: (x: number, y: number) => Thing[], cx: number, cy: number, depth: number, deck = true) {
  const s = overpassScene(cx, cy, deck);
  const mine = units(cx, cy);
  for (const o of mine) (o as unknown as { depth: number }).depth = depth;
  const field = built([...s.things, ...mine], s.x0, s.y0);
  const empty = built(overpassScene(cx, cy, deck).things, s.x0, s.y0);
  return { ...s, field, empty, mine: Array.from({ length: W * W }, (_, i) => i).filter((i) => field.data[i] !== empty.data[i]) };
}
/** Whether a field's pixel is the deck's: open air under it. */
const open = (v: number) => ((v >>> 8) & 0xff) > ((v >>> 16) & 0xff);

describe("an overpass's deck over the units that pass under it, under the hull (render/light/heights.ts `Placing.overpass`)", () => {
  const MIDDLE = (OV_SPAN[0] + OV_SPAN[1]) / 2;
  it('a light tank and a squad wholly under the deck stand at street level in its open air: the deck over them as it stands, nothing of them up through it, not lifted onto it', () => {
    for (const [units, name] of [[tank, 'tank'], [squad, 'squad']] as const) {
      const s = underOrOver(units, MIDDLE, OV / 2, 3);
      const alone = underOrOver(units, MIDDLE, OV / 2, 3, false);
      expect(s.mine.length, name).toBeGreaterThan(0);
      for (const i of s.mine) {
        const [v, was] = [s.field.data[i]!, s.empty.data[i]!];
        // The deck's top and its underside as they were; the unit stands under them, on the street, as it would with no deck there.
        expect(topPx(v), `${name} ${i}`).toBe(topPx(was));
        expect((v >>> 8) & 0xff).toBe((was >>> 8) & 0xff);
        expect(open(v)).toBe(true);
        // Its own top in the air beneath (a level either way for the fine part's rounding), held under the underside.
        expect(Math.abs(((v >>> 16) & 0xff) - Math.min(alone.field.data[i]! & 0xff, ((was >>> 8) & 0xff) - 1))).toBeLessThanOrEqual(1);
      }
    }
  });

  it('half under, the part out from under the deck stands as it would with no deck there, and the part under it stays under', () => {
    const edge = OV; // The deck's low edge on the screen: the tank's middle there.
    const s = underOrOver(tank, MIDDLE, edge, 3);
    const alone = underOrOver(tank, MIDDLE, edge, 3, false);
    const out = s.mine.filter((i) => Math.floor(i / W) + s.y0 >= OV);
    const under = s.mine.filter((i) => Math.floor(i / W) + s.y0 < OV);
    expect(out.length).toBeGreaterThan(0);
    expect(under.length).toBeGreaterThan(0);
    for (const i of out) expect(s.field.data[i]).toBe(alone.field.data[i]);
    for (const i of under) expect(topPx(s.field.data[i]!)).toBe(topPx(s.empty.data[i]!));
  });

  it("the hull drawn over the deck where the two meet covers it, standing on its own ground: not lifted onto the deck, nothing of it beneath the deck, as it stands with no deck there", () => {
    for (const chassis of ['class2', 'dreadnought', 'skimmer'] as ChassisId[]) {
      // Its prow under the deck's low edge, and wholly across it.
      for (const y of [OV + 20, OV / 2]) {
        const s = underOrOver((cx, cy) => hull(chassis, cx, cy), MIDDLE, y, 5);
        const alone = underOrOver((cx, cy) => hull(chassis, cx, cy), MIDDLE, y, 5, false);
        const met = s.mine.filter((i) => open(s.empty.data[i]!));
        expect(met.length, `${chassis} at ${y}`).toBeGreaterThan(0);
        // Its top the same at every pixel to within a level's fine part, and its underside (what lies beneath a solid pixel the light never reads).
        for (const i of s.mine) {
          const [v, was] = [s.field.data[i]!, alone.field.data[i]!];
          expect(Math.abs(topPx(v) - topPx(was)), `${chassis} at ${y}, ${i}`).toBeLessThan(LIGHT.top / 255);
          expect((v >>> 8) & 0xff).toBe((was >>> 8) & 0xff);
        }
      }
    }
  }, 30_000);

  it('a deck said as an overpass changes nothing of a field with no unit near it but its own pixels; with no overpass in the window, no footing has one', () => {
    const s = underOrOver(squad, MIDDLE, 100, 3);
    expect(s.mine.every((i) => !open(s.empty.data[i]!))).toBe(true);
    const alone = underOrOver(squad, MIDDLE, 100, 3, false);
    for (const i of s.mine) expect(s.field.data[i]).toBe(alone.field.data[i]);
  });
});
