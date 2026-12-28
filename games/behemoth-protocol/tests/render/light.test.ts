import { describe, expect, it, vi } from 'vitest';
import { LIGHT } from '../../src/content/tuning';
import { TRAIN_CARS } from '../../src/content/trainCars';
import { BLOCK, FULL, LEVEL, levelsOf, markOf, place, Still, within, type Affine, type HeightField, type HeightPicture } from '../../src/render/light/heights';
import { FieldBuild, type Thing } from '../../src/render/light/pilot';
import { BattleLights, beamLines, DAY_TIMES, headlights, lampLights, onArc, sunOf, testLights, timeOfDay } from '../../src/render/light/lights';
import { ADDED_DEPTH, LIGHT_DEPTH, litDepth, overLight } from '../../src/render/light/order';
import { litOverlays, litPicture, makeLitSet } from '../../src/render/lit';
import { ENEMY_ART, HEDGEHOG, PD_MOUNT } from '../../src/render/oldPictures/placeholder';
import { HEIGHTS } from '../../src/render/lit/heights';
import { VEIL_DEPTH } from '../../src/render/effects/weatherView';
import { ENEMIES } from '../../src/content/enemies';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { destroyEnemy, spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import type { LaserLane } from '../../src/sim/entities';
import { createWorld, stepWorld } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

/** The light pilot's pure side (render/light/; SPEC §11.5): the picture of heights, the battle's lights, the time of day, and the drawing order. */

// The weather view (for the veil's depth) and the pilot are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const FLAT: Affine = [1, 0, 0, 1, 0, 0];
const field = (w: number, h: number): HeightField => ({ w, h, data: new Uint32Array(w * h) });
/** A picture from heights in whole levels (the field holds 256ths of one: `LEVEL`). */
const pic = (w: number, h: number, levels: number[], unders?: number[]): HeightPicture => {
  const fine = (list: number[]) => Uint16Array.from(list, (v) => v * LEVEL);
  return { w, h, levels: fine(levels), ...(unders ? { unders: fine(unders) } : {}) };
};
/** A pixel of the field as the light reads it: the top of the highest thing (a whole level here), its underside, and the top of what stands under it. */
const stack = (v: number) => [v & 0xff, (v >>> 8) & 0xff, (v >>> 16) & 0xff];
/** A pixel's top in levels, with its finer part. */
const topAt = (f: HeightField, x: number, y: number) => {
  const v = f.data[y * f.w + x]!;
  return (v & 0xff) + (v >>> 24) / LEVEL;
};
/** The field's rows as lists, for reading a failure. */
const rows = (f: HeightField) => Array.from({ length: f.h }, (_, y) => Array.from(f.data.subarray(y * f.w, (y + 1) * f.w)));
/** Where the field holds anything: [x, y, level]. */
const standing = (f: HeightField) => Array.from(f.data).flatMap((v, i) => (v ? [[i % f.w, Math.floor(i / f.w), v]] : []));

describe('the picture of heights', () => {
  it('heights become 256ths of a level of the top: the ground 0, anything standing at least 1, the top and all over it 255 levels', () => {
    expect(Array.from(levelsOf([0, 0.01, 14, 28, 40], 28))).toEqual([0, 23, 127.5 * LEVEL, FULL, FULL]);
    expect(Array.from(levelsOf([0.00001], 28))).toEqual([1]);
    expect(FULL).toBe(255 * LEVEL);
  });

  it('a height between two levels is kept: the level in the low byte, the rest in the high one, as the light reads finer heights', () => {
    const f = field(2, 1);
    place(f, { w: 2, h: 1, levels: Uint16Array.from([3 * LEVEL + 77, 200]) }, FLAT);
    expect(Array.from(f.data, (v) => [v & 0xff, v >>> 24])).toEqual([
      [3, 77],
      [0, 200],
    ]);
    // The taller of two in one level is on top, whichever is placed first.
    place(f, { w: 2, h: 1, levels: Uint16Array.from([3 * LEVEL + 76, 201]) }, FLAT);
    expect([topAt(f, 0, 0), topAt(f, 1, 0)]).toEqual([3 + 77 / LEVEL, 201 / LEVEL]);
  });

  it('a picture lands where it is placed, and the field is flat where there is none', () => {
    const f = field(6, 5);
    place(f, pic(2, 2, [1, 2, 3, 4]), within(FLAT, 3, 2, 0, 1, 1));
    expect(rows(f)).toEqual([
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 0, 0, 0],
      [0, 0, 0, 1, 2, 0],
      [0, 0, 0, 3, 4, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
  });

  it('a turned picture lands on the pixels its colours are drawn on', () => {
    // A row of three, turned a quarter (x to down the screen) about (5, 5): it runs down the column left of 5.
    const f = field(10, 10);
    place(f, pic(3, 1, [10, 20, 30]), within(FLAT, 5, 5, Math.PI / 2, 1, 1));
    expect(standing(f)).toEqual([
      [4, 5, 10],
      [4, 6, 20],
      [4, 7, 30],
    ]);
  });

  it('a picture drawn about its origin inside a turned, moved parent lands as Phaser draws it', () => {
    // A part 2 wide, its origin at its middle, 3 ahead in a container at (10, 20) turned a quarter: its middle is at (10, 23).
    const f = field(20, 30);
    const container = within(FLAT, 10, 20, Math.PI / 2, 1, 1);
    const part = within(container, 3, 0, 0, 1, 1);
    place(f, pic(2, 2, [1, 2, 3, 4]), within(part, -1, -1, 0, 1, 1));
    // The picture's x runs down the screen, its y to the left.
    expect(standing(f)).toEqual([
      [9, 22, 3],
      [10, 22, 1],
      [9, 23, 4],
      [10, 23, 2],
    ]);
  });

  it('a mirrored picture is mirrored, and a scaled one covers the pixels it is drawn over', () => {
    const f = field(8, 3);
    place(f, pic(3, 1, [10, 20, 30]), within(FLAT, 5, 1, 0, -1, 1));
    expect(rows(f)[1]).toEqual([0, 0, 30, 20, 10, 0, 0, 0]);
    const g = field(6, 4);
    place(g, pic(2, 1, [7, 9]), within(FLAT, 1, 1, 0, 2, 2));
    expect(rows(g)).toEqual([
      [0, 0, 0, 0, 0, 0],
      [0, 7, 7, 9, 9, 0],
      [0, 7, 7, 9, 9, 0],
      [0, 0, 0, 0, 0, 0],
    ]);
  });

  it('the taller wins, whichever is placed first, and a picture with nothing somewhere leaves what is there', () => {
    const f = field(3, 1);
    place(f, pic(3, 1, [50, 50, 50]), FLAT);
    place(f, pic(3, 1, [20, 90, 0]), FLAT);
    expect(rows(f)[0]).toEqual([50, 90, 50]);
    const g = field(3, 1);
    place(g, pic(3, 1, [20, 90, 0]), FLAT);
    place(g, pic(3, 1, [50, 50, 50]), FLAT);
    expect(rows(g)[0]).toEqual([50, 90, 50]);
  });

  it('a thing with open air under it keeps its underside, and what stands beneath it, whichever is placed first', () => {
    // A head (top 200, underside 150) over: the ground, a tank (60), one of its own legs (150), and something that pokes up into it (170).
    const head = pic(4, 1, [200, 200, 200, 200], [150, 150, 150, 150]);
    const under = pic(4, 1, [0, 60, 150, 170]);
    const want = [
      [200, 150, 0],
      [200, 150, 60],
      // A leg reaches the head's underside: no air between them (the underside is not over what is beneath), so solid to the top.
      [200, 150, 150],
      // What pokes up into the head: solid.
      [200, 0, 0],
    ];
    const f = field(4, 1);
    place(f, under, FLAT);
    place(f, head, FLAT);
    expect(Array.from(f.data, stack)).toEqual(want);
    const g = field(4, 1);
    place(g, head, FLAT);
    place(g, under, FLAT);
    expect(Array.from(g.data, stack)).toEqual(want);
  });

  it('something taller than a thing on legs stands over it, solid', () => {
    const f = field(1, 1);
    place(f, pic(1, 1, [200], [150]), FLAT);
    place(f, pic(1, 1, [240]), FLAT);
    expect(stack(f.data[0]!)).toEqual([240, 0, 0]);
  });

  it('a wear overlay reads the top alone of what it lies on, and leaves what is beneath that', () => {
    const f = field(2, 1);
    // A head over a low thing, and a plate standing in the open air under a head.
    place(f, pic(2, 1, [200, 200], [150, 150]), FLAT);
    place(f, pic(2, 1, [60, 0]), FLAT);
    // Far under the head's top: not the overlay's own part, so the overlay gives way.
    place(f, pic(2, 1, [40, 40]), FLAT, { sink: 8 * LEVEL });
    expect(Array.from(f.data, stack)).toEqual([
      [200, 150, 60],
      [200, 150, 0],
    ]);
    // On its own part, a dent takes the top down and nothing else.
    const g = field(1, 1);
    place(g, pic(1, 1, [44], [20]), FLAT);
    place(g, pic(1, 1, [40]), FLAT, { sink: 8 * LEVEL });
    expect(stack(g.data[0]!)).toEqual([40, 20, 0]);
  });

  it('a picture off the field, or half off it, is cut at the edge', () => {
    const f = field(4, 4);
    place(f, pic(3, 3, Array(9).fill(5)), within(FLAT, -2, 2, 0, 1, 1));
    place(f, pic(3, 3, Array(9).fill(5)), within(FLAT, 40, -40, 0.3, 1, 1));
    expect(rows(f)).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
      [5, 0, 0, 0],
      [5, 0, 0, 0],
    ]);
  });

  it('a wear overlay keeps its own height over its plate, dents and all, and gives way to something taller', () => {
    // A plate at 40 with a turret at 120 on it; the wear sheet over them is 40 with a dent to 33.
    const f = field(4, 1);
    place(f, pic(4, 1, [40, 40, 120, 40]), FLAT);
    place(f, pic(4, 1, [40, 33, 33, 0]), FLAT, { sink: 8 * LEVEL });
    expect(rows(f)[0]).toEqual([40, 33, 120, 40]);
    // Without the overlay's rule the dent would be lost under the plate.
    const g = field(4, 1);
    place(g, pic(4, 1, [40, 40, 120, 40]), FLAT);
    place(g, pic(4, 1, [40, 33, 33, 0]), FLAT);
    expect(rows(g)[0]).toEqual([40, 40, 120, 40]);
  });

  it("the hull's wear sheets are named as overlays, by keys the lit set has", () => {
    const set = makeLitSet();
    expect(litOverlays().size).toBeGreaterThan(0);
    for (const key of litOverlays()) expect(set.has(key), key).toBe(true);
  });

  it('nothing in the lit set stands over the top, which has room for a city block; and a third of a pixel is hundreds of steps of height', () => {
    let tallest = 0;
    for (const frames of makeLitSet().values()) for (const p of frames.values()) for (const h of p.height) tallest = Math.max(tallest, h);
    expect(LIGHT.top).toBeGreaterThanOrEqual(tallest);
    expect(LIGHT.top).toBeGreaterThanOrEqual(50);
    // A shadow is cut at 96 px: nothing taller than that could show for it.
    expect(LIGHT.top).toBeLessThanOrEqual(96);
    expect(levelsOf([1 / 3], LIGHT.top)[0]!).toBeGreaterThan(300);
    // An underside is held to a whole level: the main gun's is still clear of the deck under it.
    const levels = (px: number) => Math.round((px / LIGHT.top) * 255);
    expect(levels(HEIGHTS.behemoth.barrelUnder)).toBeGreaterThan(levels(HEIGHTS.behemoth.spine) + 4);
  });
});

describe('a thing stands on what is under it', () => {
  const W = 96;
  const H = 80;
  /** A flat picture `w` × `h`, every pixel `level` levels high (with its underside, for a thing held up). */
  const slab = (w: number, h: number, level: number, under?: number): HeightPicture => pic(w, h, Array(w * h).fill(level), under === undefined ? undefined : Array(w * h).fill(under));
  const at = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
  /** A world of ground `level` levels high from (x0, y0) to (x1, y1), and 0 elsewhere. */
  const raised = (still: Still, x0: number, y0: number, x1: number, y1: number, level: number) => still.set({}, { pic: slab(x1 - x0, y1 - y0, level), m: at(x0, y0), kind: 'ground' });

  it('a thing on raised ground stands its own height over that ground, and beside it the ground is the ground\'s', () => {
    const still = new Still(W, H);
    // A plateau 10 levels up over the left of the world, far wider than what is stood on it.
    raised(still, -200, -200, 48, 200, 10);
    const f = field(W, H);
    const on = still.frame(f, 0, 0);
    expect([topAt(f, 20, 40), topAt(f, 80, 40)]).toEqual([10, 0]);
    // A soldier 20 levels tall, well onto the plateau, and another on the low ground.
    place(f, slab(3, 3, 20), at(10, 40), { on });
    place(f, slab(3, 3, 20), at(84, 40), { on });
    expect([topAt(f, 11, 41), topAt(f, 85, 41)]).toEqual([30, 20]);
    // Beside each, the ground as it was.
    expect([topAt(f, 9, 41), topAt(f, 13, 41), topAt(f, 83, 41)]).toEqual([10, 10, 0]);
    // Solid down to the ground it stands on: no open air under it.
    expect(stack(f.data[41 * W + 11]!)).toEqual([30, 0, 0]);
  });

  it('what the terrain stands on the ground stands over it too, and the taller of two things there is still on top', () => {
    const still = new Still(W, H);
    raised(still, -200, -200, 300, 200, 10);
    // A tree 60 levels tall on the plateau.
    still.set({}, { pic: slab(6, 6, 60), m: at(30, 30), kind: 'standing' });
    const f = field(W, H);
    const on = still.frame(f, 0, 0);
    expect(topAt(f, 32, 32)).toBe(70);
    // A soldier under its crown is under it; one beside it stands on the ground.
    place(f, slab(3, 3, 20), at(31, 31), { on });
    place(f, slab(3, 3, 20), at(40, 31), { on });
    expect([topAt(f, 32, 32), topAt(f, 41, 32)]).toEqual([70, 30]);
  });

  it('a thing stands on the ground\'s level, not on each ripple of it: a flat deck stays flat, and beside it the ripples are the ground\'s', () => {
    const still = new Still(W, H);
    // Ripples two pixels across, 0 and 8 levels by turns, over the whole world: their level is 4.
    const ripples: HeightPicture = { w: 400, h: 400, levels: Uint16Array.from({ length: 160000 }, (_, i) => ((i % 400) & 2 ? 8 * LEVEL : 0)) };
    still.set({}, { pic: ripples, m: at(-200, -200), kind: 'ground' });
    const f = field(W, H);
    const on = still.frame(f, 0, 0);
    place(f, slab(12, 6, 20), at(40, 40), { on });
    for (let x = 40; x < 52; x++) expect(topAt(f, x, 42), `${x}`).toBe(24);
    expect([topAt(f, 38, 42), topAt(f, 39, 42), topAt(f, 52, 42), topAt(f, 54, 42)]).toEqual([8, 8, 0, 8]);
    // A thing lower than a ripple's crest: the crest shows through it, the trough is covered.
    place(f, slab(4, 1, 2), at(60, 20), { on });
    expect([topAt(f, 60, 20), topAt(f, 61, 20), topAt(f, 62, 20), topAt(f, 63, 20)]).toEqual([6, 6, 8, 8]);
  });

  it('a thing on a deck stands on the deck, and the open air under the deck stays', () => {
    const still = new Still(W, H);
    // Water at 2 levels; a deck over it, 12 levels over the water at its top and 8 at its underside, three tiles wide.
    raised(still, -200, -200, 300, 200, 2);
    still.set({}, { pic: slab(48, 400, 12, 8), m: at(16, -200), kind: 'floor' });
    const f = field(W, H);
    const on = still.frame(f, 0, 0);
    expect(stack(f.data[40 * W + 40]!)).toEqual([14, 10, 2]);
    expect(stack(f.data[40 * W + 80]!)).toEqual([2, 0, 0]);
    // A tank 20 levels tall in the deck's middle: on the deck, with the light still passing under the deck.
    place(f, slab(5, 5, 20), at(38, 38), { on });
    expect(stack(f.data[40 * W + 40]!)).toEqual([34, 10, 2]);
    // And troops on the tank, said to ride its height: on top of it, the air under the deck kept.
    place(f, slab(2, 2, 6), at(39, 39), { on, ride: 20 * LEVEL });
    expect(stack(f.data[40 * W + 40]!)).toEqual([40, 10, 2]);
    expect(stack(f.data[40 * W + 42]!)).toEqual([34, 10, 2]);
    // Beside the tank, the deck as it was.
    expect(stack(f.data[40 * W + 36]!)).toEqual([14, 10, 2]);
  });

  it('a thing held up off the ground (a head on its mast) keeps its own open air, over the ground it stands on', () => {
    const still = new Still(W, H);
    raised(still, -200, -200, 300, 200, 10);
    const f = field(W, H);
    const on = still.frame(f, 0, 0);
    place(f, slab(4, 4, 100, 80), at(30, 30), { on });
    expect(stack(f.data[31 * W + 31]!)).toEqual([110, 90, 10]);
    // A tank driven under the head stands on the same ground, in the head's open air.
    place(f, slab(2, 2, 20), at(31, 31), { on });
    expect(stack(f.data[31 * W + 31]!)).toEqual([110, 90, 30]);
  });

  it('a thing said to ride higher stands that much higher, lower that much lower, and never under the ground or over the top', () => {
    const f = field(6, 1);
    place(f, pic(1, 1, [20]), at(0, 0));
    place(f, pic(1, 1, [20]), at(1, 0), { ride: 12 * LEVEL + 64 });
    place(f, pic(1, 1, [20]), at(2, 0), { ride: -5 * LEVEL });
    place(f, pic(1, 1, [20]), at(3, 0), { ride: -90 * LEVEL });
    place(f, pic(1, 1, [20]), at(4, 0), { ride: 250 * LEVEL });
    // A thing held up rides with its underside.
    place(f, pic(1, 1, [20], [10]), at(5, 0), { ride: 30 * LEVEL });
    expect(Array.from({ length: 5 }, (_, x) => topAt(f, x, 0))).toEqual([20, 32.25, 15, 1 / LEVEL, 255]);
    expect(stack(f.data[5]!)).toEqual([50, 40, 0]);
  });
});

describe('what never moves is worked once (Still)', () => {
  const W = 160;
  const H = 128;
  const at = (x: number, y: number): Affine => [1, 0, 0, 1, x, y];
  const tree = (level: number): HeightPicture => {
    const levels = Uint16Array.from({ length: 100 }, () => level * LEVEL);
    return { w: 10, h: 10, levels, mark: markOf(levels) };
  };
  /** A wood: a tree every 16 px over the world round the field, each on its own key. */
  function wood(still: Still) {
    const keys = new Map<string, object>();
    for (let y = -64; y < H + 64; y += 16) {
      for (let x = -64; x < W + 64; x += 16) {
        const key = {};
        keys.set(`${x},${y}`, key);
        still.set(key, { pic: tree(40), m: at(x + 3, y + 3), kind: 'standing' });
      }
    }
    return keys;
  }

  it('a frame with nothing changed places nothing, however much stands; one thing changed is right in the next frame, and only what is by it is worked', () => {
    const still = new Still(W, H);
    const keys = wood(still);
    expect(still.size).toBeGreaterThan(200);
    const f = field(W, H);
    still.frame(f, 0, 0);
    expect(topAt(f, 20, 20)).toBe(40);
    expect(topAt(f, 30, 20)).toBe(0);
    const first = [still.placed, still.pixels];
    expect(first[0]!).toBeGreaterThan(100);
    for (let i = 0; i < 10; i++) still.frame(f, 0, 0);
    expect([still.placed, still.pixels]).toEqual(first);
    // One tree run over: lower, the frame it changed.
    still.set(keys.get('16,16')!, { pic: tree(5), m: at(19, 19), kind: 'standing' });
    still.frame(f, 0, 0);
    expect(topAt(f, 20, 20)).toBe(5);
    expect(topAt(f, 36, 20)).toBe(40);
    // It lies in one block: that block's things alone are placed again.
    expect(still.placed - first[0]!).toBeLessThanOrEqual(2);
    expect(still.pixels - first[1]!).toBeLessThanOrEqual(2 * BLOCK * BLOCK);
    // And one blown away.
    const before = still.placed;
    still.set(keys.get('32,16')!, undefined);
    still.frame(f, 0, 0);
    expect(topAt(f, 36, 20)).toBe(0);
    expect(topAt(f, 20, 20)).toBe(5);
    expect(still.placed - before).toBeLessThanOrEqual(1);
  });

  it('a thing set again as it is, or with another picture of the same heights (a frame flipped for movement), costs nothing', () => {
    const still = new Still(W, H);
    const keys = wood(still);
    const f = field(W, H);
    still.frame(f, 0, 0);
    const worked = [still.placed, still.pixels];
    const key = keys.get('16,16')!;
    for (let i = 0; i < 6; i++) {
      // Another picture each time, of the same heights.
      still.set(key, { pic: tree(40), m: at(19, 19), kind: 'standing' });
      still.frame(f, 0, 0);
    }
    expect([still.placed, still.pixels]).toEqual(worked);
    // The same picture somewhere else is a change.
    still.set(key, { pic: tree(40), m: at(21, 19), kind: 'standing' });
    still.frame(f, 0, 0);
    expect(still.placed).toBeGreaterThan(worked[0]!);
    expect([topAt(f, 19, 20), topAt(f, 30, 20)]).toEqual([0, 40]);
  });

  it('the camera moving a little works nothing, and moving on works only the ground come into the window; either way the field is what a fresh one would be', () => {
    /** Ground that varies, a deck, and a wood: everything a frame can hold. */
    const ground: HeightPicture = { w: 700, h: 900, levels: new Uint16Array(630000).map((_, i) => ((i % 700) * 7 + Math.floor(i / 700) * 13) % 1900) };
    const deck: HeightPicture = { w: 40, h: 300, levels: new Uint16Array(12000).fill(9 * LEVEL), unders: new Uint16Array(12000).fill(7 * LEVEL) };
    const world = (still: Still) => {
      still.set({}, { pic: ground, m: at(-300, -600), kind: 'ground' });
      still.set({}, { pic: deck, m: at(60, -200), kind: 'floor' });
      for (let y = -560; y < 260; y += 16) for (let x = -280; x < 380; x += 16) if ((x * 3 + y * 5) % 7 < 3) still.set({}, { pic: tree(30 + ((x + y) & 15)), m: at(x + (y & 3), y + 2), kind: 'standing' });
    };
    const still = new Still(W, H);
    world(still);
    const f = field(W, H);
    still.frame(f, 0, 0);
    const start = still.placed;
    // A shaking camera: a few pixels each way.
    for (const [x, y] of [[2, -3], [-4, 1], [3, 3], [0, 0], [-5, -5]] as const) still.frame(f, x, y);
    expect(still.placed).toBe(start);
    // Driving on up the field, a pixel or two a frame, with a jump, a step back, and a sidestep.
    let y = 0;
    let x = 0;
    const steps = [...Array(70).fill([0, -2]), [0, -37], [0, 5], [9, -1], [-23, -3], ...Array(20).fill([1, -1])] as [number, number][];
    let moves = 0;
    let last = still.placed;
    for (const [dx, dy] of steps) {
      x += dx;
      y += dy;
      still.frame(f, x, y);
      if (still.placed !== last) moves++;
      last = still.placed;
      const fresh = new Still(W, H);
      world(fresh);
      const g = field(W, H);
      fresh.frame(g, x, y);
      expect(f.data.every((v, i) => v === g.data[i]), `at ${x},${y}`).toBe(true);
    }
    // Most frames place nothing: the window moves a few blocks at a time.
    expect(moves).toBeLessThan(steps.length / 4);
    // And all of it together is far less than making each frame afresh would be.
    const one = new Still(W, H);
    world(one);
    one.frame(field(W, H), 0, 0);
    expect(still.placed - start).toBeLessThan(one.placed * 3);
  }, 20_000);
});

describe("a battle's picture of heights, frame by frame (FieldBuild)", () => {
  const W = 96;
  const H = 80;
  const frames = new Map<object, HeightPicture & { overlay: boolean }>();
  const stills = new Map<object, { floor: boolean; heights?: Float32Array; width?: number }>();
  const rides = new Map<object, number>();
  const beneath = new Map<object, Thing>();
  const reader = {
    heightsOf: (frame: object) => frames.get(frame),
    vary: () => undefined,
    stillOf: (o: object) => stills.get(o),
    rideOf: (o: object) => rides.get(o) ?? 0,
    coversOf: () => false,
    drawnUnderOf: (o: object) => beneath.get(o),
    groundOf: (said: { heights?: Float32Array; width?: number }) => (said.heights && said.width ? { w: said.width, h: said.heights.length / said.width, levels: levelsOf(said.heights, LIGHT.top) } : undefined),
  } as unknown as ConstructorParameters<typeof FieldBuild>[0];
  /** A frame of a texture whose lit picture is `w` × `h` and `px` game pixels high all over. */
  const frame = (w: number, h: number, px: number, overlay = false) => {
    const f = {};
    const levels = levelsOf(Array(w * h).fill(px), LIGHT.top);
    frames.set(f, { w, h, levels, mark: markOf(levels), overlay });
    return f as Thing['frame'];
  };
  /** A frame with no lit picture (an old one). */
  const old = () => ({}) as Thing['frame'];
  const image = (x: number, y: number, f: Thing['frame'], more: Partial<Thing> = {}): Thing => ({ type: 'Image', depth: 3, scrollFactorX: 1, x, y, rotation: 0, scaleX: 1, scaleY: 1, frame: f, displayOriginX: 0, displayOriginY: 0, ...more });
  const px = (b: FieldBuild, x: number, y: number) => (topAt(b.field, x, y) / 255) * LIGHT.top;
  const build = () => new FieldBuild(reader, field(W, H));

  it('a thing a view says rides higher stands that much higher than its picture says; one it says nothing of stands as its picture says', () => {
    const b = build();
    const squad = frame(3, 3, 5);
    const [walking, riding, lower] = [image(10, 10, squad), image(20, 10, squad), image(30, 10, squad)];
    rides.set(riding, 8);
    rides.set(lower, -2);
    b.build([walking, riding, lower], 0, 0);
    expect(px(b, 11, 11)).toBeCloseTo(5, 2);
    expect(px(b, 21, 11)).toBeCloseTo(13, 2);
    expect(px(b, 31, 11)).toBeCloseTo(3, 2);
    // Said again, it changes at once; taken back, it stands as drawn.
    rides.set(riding, 2);
    rides.delete(lower);
    b.build([walking, riding, lower], 0, 0);
    expect([px(b, 21, 11), px(b, 31, 11)]).toEqual([expect.closeTo(7, 2), expect.closeTo(5, 2)]);
  });

  it("a carrier's riders ride with it: a container's parts each by the container's ride and their own", () => {
    const b = build();
    const part = frame(2, 2, 4);
    const turret = image(4, 0, part);
    const hull: Thing = { type: 'Container', depth: 5, scrollFactorX: 1, x: 40, y: 40, rotation: 0, scaleX: 1, scaleY: 1, list: [image(0, 0, part), turret] };
    rides.set(hull, 3);
    rides.set(turret, 1.5);
    b.build([hull], 0, 0);
    expect(px(b, 40, 40)).toBeCloseTo(7, 2);
    expect(px(b, 44, 40)).toBeCloseTo(8.5, 2);
    expect(b.moved).toBe(2);
  });

  it("a part drawn under another of its container (a barrel under its turret) stands nothing where that one is drawn, and stands as ever past it", () => {
    const b = build();
    // A turret 10 wide at 11.5, and a barrel 20 long at 13 with open air under it from 11.9, its root 4 px inside the turret, as a gun rig draws them.
    const barrelFrame = {} as Thing['frame'];
    const levels = levelsOf(Array(20 * 4).fill(13), LIGHT.top);
    const unders = levelsOf(Array(20 * 4).fill(11.9), LIGHT.top);
    frames.set(barrelFrame!, { w: 20, h: 4, levels, unders, mark: markOf(levels, unders), overlay: false });
    const barrel = image(6, 3, barrelFrame);
    const turret = image(0, 0, frame(10, 10, 11.5));
    const rig: Thing = { type: 'Container', depth: 5, scrollFactorX: 1, x: 30, y: 30, rotation: 0, scaleX: 1, scaleY: 1, list: [barrel, turret] };
    b.build([rig], 0, 0);
    // Not said: the barrel stands over the turret's roof where the turret is drawn over it.
    expect(px(b, 37, 34)).toBeCloseTo(13, 1);
    beneath.set(barrel, turret);
    b.build([rig], 0, 0);
    expect(px(b, 37, 34)).toBeCloseTo(11.5, 1);
    expect(stack(b.field.data[34 * W + 37]!)[1]).toBe(0);
    // Past the turret it is the barrel, with its open air.
    expect(px(b, 45, 34)).toBeCloseTo(13, 1);
    expect(stack(b.field.data[34 * W + 45]!)[1]).toBe(Math.round((11.9 / LIGHT.top) * 255));
    // Turned with its rig, the same.
    rig.rotation = Math.PI / 2;
    b.build([rig], 0, 0);
    expect(px(b, 26, 37)).toBeCloseTo(11.5, 1);
    expect(px(b, 26, 45)).toBeCloseTo(13, 1);
    // The turret not drawn: the barrel stands whole.
    rig.rotation = 0;
    turret.visible = false;
    b.build([rig], 0, 0);
    expect(px(b, 37, 34)).toBeCloseTo(13, 1);
    beneath.delete(barrel);
  });

  it('what the terrain says never moves is placed once, and a frame after that places only what moves', () => {
    const b = build();
    const crown = frame(10, 10, 14);
    const trees = Array.from({ length: 18 }, (_, i) => image((i % 6) * 16 + 3, Math.floor(i / 6) * 16 + 3, crown, { depth: 0.5 }));
    for (const t of trees) stills.set(t, { floor: false });
    const tank = image(40, 70, frame(4, 4, 4.5));
    b.build([...trees, tank], 0, 0);
    expect(px(b, 8, 8)).toBeCloseTo(14, 2);
    expect(px(b, 41, 71)).toBeCloseTo(4.5, 2);
    const placed = b.still.placed;
    expect(placed).toBeGreaterThanOrEqual(18);
    for (let i = 0; i < 5; i++) {
      tank.y -= 2;
      b.build([...trees, tank], 0, 0);
      expect(b.moved).toBe(1);
    }
    expect(b.still.placed).toBe(placed);
    expect(px(b, 41, 61)).toBeCloseTo(4.5, 2);
    expect(px(b, 41, 71)).toBe(0);
  });

  it('a still thing changed (its frame, its place, shown or not, gone) is right in the frame it changed', () => {
    const b = build();
    const [crown, fallen] = [frame(10, 10, 14), frame(10, 10, 1.25)];
    const trees = Array.from({ length: 12 }, (_, i) => image((i % 6) * 16 + 3, Math.floor(i / 6) * 16 + 3, crown, { depth: 0.5 }));
    for (const t of trees) stills.set(t, { floor: false });
    b.build(trees, 0, 0);
    const placed = b.still.placed;
    // Run over: another frame on the same picture.
    trees[0]!.frame = fallen;
    b.build(trees, 0, 0);
    expect(px(b, 8, 8)).toBeCloseTo(1.25, 2);
    expect(px(b, 24, 8)).toBeCloseTo(14, 2);
    expect(b.still.placed - placed).toBeLessThanOrEqual(2);
    // Turned over in place and moved a pixel (a rock tile given another stone is turned over): right where it now is.
    trees[1]!.flipX = true;
    trees[1]!.x += 1;
    b.build(trees, 0, 0);
    expect([px(b, 19, 8), px(b, 20, 8), px(b, 29, 8), px(b, 30, 8)]).toEqual([0, expect.closeTo(14, 2), expect.closeTo(14, 2), 0]);
    // Hidden, then gone from the scene.
    trees[2]!.visible = false;
    b.build(trees, 0, 0);
    expect(px(b, 40, 8)).toBe(0);
    b.build(trees.slice(4), 0, 0);
    expect([px(b, 8, 8), px(b, 56, 8)]).toEqual([0, 0]);
    expect(px(b, 8, 24)).toBeCloseTo(14, 2);
    expect(b.still.size).toBe(8);
  });

  it('a frame that flips for movement alone (water on its beat) makes nothing be worked again', () => {
    const b = build();
    // Two frames of one height each, and two with no lit picture at all.
    const [ripple0, ripple1] = [frame(16, 16, 0.5), frame(16, 16, 0.5)];
    const [plain0, plain1] = [old(), old()];
    const water = Array.from({ length: 20 }, (_, i) => image((i % 5) * 16, Math.floor(i / 5) * 16, i < 10 ? ripple0 : plain0, { depth: 0 }));
    for (const t of water) stills.set(t, { floor: true });
    b.build(water, 0, 0);
    const worked = [b.still.placed, b.still.pixels];
    for (let beat = 0; beat < 8; beat++) {
      water.forEach((t, i) => (t.frame = (beat + i) % 2 ? (i < 10 ? ripple1 : plain1) : i < 10 ? ripple0 : plain0));
      b.build(water, 0, 0);
    }
    expect([b.still.placed, b.still.pixels]).toEqual(worked);
    expect(b.moved).toBe(0);
    expect(px(b, 8, 8)).toBeCloseTo(0.5, 2);
  });

  it("the painted ground's heights are the ground: things stand over them, a road lies on them, and they are the ground's own beside", () => {
    const b = build();
    // A chunk of ground 1.5 px up all over, with a rut a third of a pixel deep down column 50.
    const heights = new Float32Array(200 * 200).fill(1.5);
    for (let y = 0; y < 200; y++) heights[y * 200 + 50] = 1.5 - 1 / 3;
    const ground = image(-50, -60, old(), { depth: -0.5 });
    stills.set(ground, { floor: true, heights, width: 200 });
    const road = image(16, 16, frame(16, 16, 0.5), { depth: 0 });
    stills.set(road, { floor: true });
    const house = image(48, 16, frame(16, 16, 8), { depth: 0 });
    stills.set(house, { floor: false });
    const soldier = image(70, 50, frame(3, 3, 3.9));
    b.build([ground, road, house, soldier], 0, 0);
    expect(px(b, 80, 70)).toBeCloseTo(1.5, 2);
    // The rut, to well under a level of the top (a level is a quarter of a pixel).
    expect(px(b, 0, 70)).toBeCloseTo(1.5 - 1 / 3, 2);
    expect(px(b, 24, 24)).toBeCloseTo(2, 2);
    expect(px(b, 56, 24)).toBeCloseTo(9.5, 1);
    expect(px(b, 71, 51)).toBeCloseTo(5.4, 1);
    // The ground painted again (a wood gone): a new picture in its place, the old one gone from the scene.
    const again = image(-50, -60, old(), { depth: -0.5 });
    stills.set(again, { floor: true, heights: new Float32Array(200 * 200).fill(3), width: 200 });
    b.build([again, road, house, soldier], 0, 0);
    expect(px(b, 80, 70)).toBeCloseTo(3, 2);
    expect(px(b, 56, 24)).toBeCloseTo(11, 1);
    expect(px(b, 71, 51)).toBeCloseTo(6.9, 1);
  });

  it('the top changed (the console\'s tweak) makes every height again, to the new top', () => {
    const b = build();
    const tree = image(10, 10, frame(4, 4, 14), { depth: 0.5 });
    stills.set(tree, { floor: false });
    b.build([tree], 0, 0);
    expect(topAt(b.field, 11, 11)).toBeCloseTo((14 / LIGHT.top) * 255, 1);
    const top = LIGHT.top;
    try {
      (LIGHT as { top: number }).top = 32;
      // As the pilot does: the pictures' levels are made again for the new top.
      frames.set(tree.frame!, { w: 4, h: 4, levels: levelsOf(Array(16).fill(14), 32), overlay: false });
      b.build([tree], 0, 0);
      expect(topAt(b.field, 11, 11)).toBeCloseTo((14 / 32) * 255, 1);
    } finally {
      (LIGHT as { top: number }).top = top;
    }
  });
});

describe('the time of day', () => {
  it('is the same every time for a seed, and one of the three by day', () => {
    for (let seed = 0; seed < 200; seed++) {
      const time = timeOfDay(seed);
      expect(DAY_TIMES).toContain(time);
      expect(timeOfDay(seed)).toBe(time);
    }
  });

  it('comes to all three over a spread of seeds, none of them rare', () => {
    const count = { morning: 0, noon: 0, afternoon: 0 };
    for (let seed = 1; seed <= 600; seed++) count[timeOfDay(seed * 7919)]++;
    for (const n of Object.values(count)) expect(n).toBeGreaterThan(120);
  });

  it(
    "takes nothing from the sim's streams: a battle stepped with the roll made every step is the battle stepped without it",
    () => {
      for (const seed of [1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233]) {
        const opts = { seed, frameWidth: 324, fieldRows: 36 };
        const plain = createWorld(opts);
        const rolled = createWorld(opts);
        timeOfDay(rolled.seed);
        for (let i = 0; i < 240; i++) {
          stepWorld(plain, { ...IDLE_COMMAND });
          timeOfDay(rolled.seed);
          stepWorld(rolled, { ...IDLE_COMMAND });
        }
        expect(rolled.tick).toBe(240);
        expect(rolled, `seed ${seed}`).toEqual(plain);
      }
    },
    30_000,
  );

  const DEG = Math.PI / 180;
  /** A sun's direction: toward the right of the screen, up it (ahead), and up off the ground. */
  const toward = (time: keyof typeof LIGHT.sun) => {
    const { bearing, elevation } = sunOf(time);
    return [Math.sin(bearing) * Math.cos(elevation), Math.cos(bearing) * Math.cos(elevation), Math.sin(elevation)] as const;
  };

  it('the sun at noon stands due ahead, well short of overhead: a shadow straight down the screen about as long as the thing is tall', () => {
    const [right, ahead, up] = toward('noon');
    expect(right).toBeCloseTo(0, 9);
    expect(ahead).toBeGreaterThan(0);
    expect(sunOf('noon').elevation / DEG).toBeGreaterThanOrEqual(45);
    expect(sunOf('noon').elevation / DEG).toBeLessThanOrEqual(50);
    expect(sunOf('noon').elevation / DEG).toBeCloseTo(LIGHT.arc.noon, 9);
    // A shadow's length for a thing 1 tall.
    expect(ahead / up).toBeGreaterThan(0.8);
    expect(ahead / up).toBeLessThan(1.05);
  });

  it('it rises on the right and sets on the left: low from the upper right in the morning, low from the upper left in the afternoon', () => {
    expect(onArc(-90).bearing).toBeCloseTo(90, 9);
    expect(onArc(-90).height).toBeCloseTo(0, 9);
    expect(onArc(90).bearing).toBeCloseTo(270, 9);
    expect(onArc(90).height).toBeCloseTo(0, 9);
    const [morning, afternoon] = [toward('morning'), toward('afternoon')];
    expect(morning[0]).toBeGreaterThan(0.5);
    expect(afternoon[0]).toBeLessThan(-0.5);
    for (const time of ['morning', 'afternoon'] as const) {
      expect(toward(time)[1], time).toBeGreaterThan(0);
      expect(sunOf(time).elevation / DEG, time).toBeGreaterThanOrEqual(20);
      expect(sunOf(time).elevation / DEG, time).toBeLessThanOrEqual(25);
    }
    // The afternoon is the morning mirrored: as far past noon as the morning is before it.
    expect(afternoon[0]).toBeCloseTo(-morning[0], 9);
    expect(afternoon.slice(1)).toEqual(morning.slice(1).map((v) => expect.closeTo(v, 9)));
  });

  it('morning, noon, afternoon, and the moon are four places on one arc, in that order across the sky', () => {
    // The arc is a great circle: every place on it is square to the one line through the sky that the arc turns about.
    const top = LIGHT.arc.noon * DEG;
    const axis = [0, -Math.sin(top), Math.cos(top)] as const;
    for (const time of Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]) {
      const at = toward(time);
      expect(at[0] * axis[0] + at[1] * axis[1] + at[2] * axis[2], time).toBeCloseTo(0, 9);
    }
    expect(LIGHT.sun.morning.along).toBeLessThan(LIGHT.sun.noon.along);
    expect(LIGHT.sun.noon.along).toBeLessThan(LIGHT.sun.afternoon.along);
    expect(Math.abs(LIGHT.sun.night.along)).toBeLessThan(90);
  });

  it("the arc's numbers are read each time: changed, the sun stands somewhere else at once", () => {
    const arc = LIGHT.arc as { noon: number };
    const morning = LIGHT.sun.morning as { along: number };
    const [noon, along] = [arc.noon, morning.along];
    try {
      arc.noon = 30;
      expect(sunOf('noon').elevation / DEG).toBeCloseTo(30, 9);
      morning.along = -90;
      expect(sunOf('morning').elevation).toBeCloseTo(0, 9);
    } finally {
      arc.noon = noon;
      morning.along = along;
    }
    expect(sunOf('noon').elevation / DEG).toBeCloseTo(noon, 9);
  });

  it('every sun and the moon stand up the screen, so shadows fall back over ground the battle has already made', () => {
    // Terrain is generated ahead of the view and little behind it: a sun down the screen would have its casters missing.
    for (const time of Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]) {
      const sun = sunOf(time);
      expect(Math.cos(sun.bearing), time).toBeGreaterThan(0.2);
      expect(sun.elevation).toBeGreaterThan(0);
      expect(sun.elevation).toBeLessThan(Math.PI / 2);
    }
  });
});

describe("the battle's lights", () => {
  it('an explosion is a light where it went off, reaching by its size, for as long as its fireball and a fade after', () => {
    const lights = new BattleLights();
    lights.blast(100, 30, 20, 0.24);
    const [l] = lights.lights();
    expect(lights.lights()).toHaveLength(1);
    expect(l).toMatchObject({ x: viewX(100, 30), y: viewY(100), z: LIGHT.blast.z, strength: LIGHT.blast.strength, add: LIGHT.blast.add, reach: 20 * LIGHT.blast.reach, shadows: true });
    expect(l!.color).toEqual(LIGHT.blast.color);
    lights.step(0.2);
    expect(lights.lights()[0]!.strength).toBe(LIGHT.blast.strength);
    // Half way through the fade.
    lights.step(0.04 + LIGHT.blast.after / 2);
    expect(lights.lights()[0]!.strength).toBeCloseTo(LIGHT.blast.strength / 2, 5);
    // What it adds of its own colour is a share of its strength, so that fades with it.
    expect(lights.lights()[0]!.add).toBe(LIGHT.blast.add);
    lights.step(LIGHT.blast.after / 2);
    expect(lights.lights()).toEqual([]);
  });

  it('a small explosion still reaches the least an explosion does, and a bigger one reaches further', () => {
    const lights = new BattleLights();
    lights.blast(0, 0, 1, 0.1);
    lights.blast(0, 0, 40, 0.1);
    const reaches = lights.lights().map((l) => l.reach);
    expect(reaches).toEqual([LIGHT.blast.min, 40 * LIGHT.blast.reach]);
  });

  it('a muzzle flash is a light at the muzzle for as long as the flash is drawn, by the size of the gun', () => {
    const lights = new BattleLights();
    lights.flash(50, -20, 'big', 0.07);
    lights.flash(60, 10, 'small', 0.04);
    lights.flash(70, 10, 'rifle', 0.03);
    const now = lights.lights();
    // The strongest first: the light package takes only so many.
    expect(now.map((l) => l.reach)).toEqual([LIGHT.flash.big.reach, LIGHT.flash.small.reach, LIGHT.flash.rifle.reach]);
    expect(now[0]).toMatchObject({ x: viewX(50, -20), y: viewY(50), z: LIGHT.flash.z, strength: LIGHT.flash.big.strength, add: LIGHT.flash.add, shadows: true });
    lights.step(0.035);
    expect(lights.lights().map((l) => l.reach)).toEqual([LIGHT.flash.big.reach, LIGHT.flash.small.reach]);
    lights.step(0.01);
    expect(lights.lights().map((l) => l.reach)).toEqual([LIGHT.flash.big.reach]);
    lights.step(0.03);
    expect(lights.lights()).toEqual([]);
  });

  it('a held frame (no time passing) keeps its lights', () => {
    const lights = new BattleLights();
    lights.flash(0, 0, 'small', 0.04);
    for (let i = 0; i < 100; i++) lights.step(0);
    expect(lights.lights()).toHaveLength(1);
  });

  const lane = (over: Partial<LaserLane>): LaserLane => ({ id: 1, x0: 200, y0: 50, sx: 150, sy: 50, x1: 50, y1: 50, half: 8, phase: 'beam', t: 0.5, span: 1, beam: 1, d: 30, struck: [], tile: -1, ...over });

  it("the laser tower's beam is a light along its length, from clear of its emitter to where it touches now", () => {
    const [line, ...more] = beamLines([lane({})]);
    expect(more).toEqual([]);
    // The lane runs back down the field from the tower (sim -x): the beam has raked 30 past the strike point.
    expect(line).toMatchObject({ x0: viewX(200 - LIGHT.beam.clear, 50), y0: viewY(200 - LIGHT.beam.clear), x1: viewX(120, 50), y1: viewY(120), z: LIGHT.beam.z, reach: LIGHT.beam.reach, strength: LIGHT.beam.strength, add: LIGHT.beam.add, shadows: true });
    expect(line!.color).toEqual(LIGHT.beam.color);
    expect(beamLines([lane({ d: 60 })])[0]).toMatchObject({ x1: viewX(90, 50), y1: viewY(90) });
  });

  it('there is no light from the targeting laser, nor from a beam that is over', () => {
    expect(beamLines([lane({ phase: 'aim' })])).toEqual([]);
    expect(beamLines([lane({ done: true })])).toEqual([]);
    expect(beamLines([])).toEqual([]);
    expect(beamLines([lane({ phase: 'aim' }), lane({ id: 2 }), lane({ id: 3, done: true })])).toHaveLength(1);
  });

  it('the test lights are eight that throw shadows, in a ring round the point', () => {
    const ring = testLights(100, -400);
    expect(ring).toHaveLength(8);
    for (const l of ring) {
      expect(l.shadows).toBe(true);
      expect(Math.hypot(l.x - 100, l.y + 400)).toBeCloseTo(LIGHT.test.ring, 6);
    }
    expect(LIGHT.casters).toBeGreaterThanOrEqual(8);
  });

  it("each kind of the battle's lights adds its own colour by a number of its own, and none at its heart on level ground goes past white", () => {
    const kinds = [LIGHT.blast, { ...LIGHT.flash, ...LIGHT.flash.big }, LIGHT.beam, LIGHT.test];
    for (const k of kinds) {
      expect(k.add).toBeGreaterThan(0);
      // What is laid over level ground at the light's heart, as a share of the light's colour: over 1 it starts toward white.
      expect(k.add * k.strength).toBeLessThanOrEqual(1);
    }
    expect(testLights(0, 0)[0]!.add).toBe(LIGHT.test.add);
  });
});

describe("the Behemoth's spotlights (lampLights)", () => {
  const RAD = Math.PI / 180;
  const L = LIGHT.lamps;
  /** A stock Class II at (100, 50) of the sim, heading up the screen, its turret dead ahead. */
  const hull = () => {
    const b = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth }).behemoth;
    Object.assign(b, { x: 100, y: 50, heading: 0 });
    b.turrets[0]!.angle = 0;
    return b;
  };
  const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

  it("two on the prow's shoulders, either side of the centerline and turned a little outward, and one on the turret beside the barrel", () => {
    const b = hull();
    const [left, right, top] = lampLights(b, null);
    const front = b.chassis.length / 2 - L.prow.inset;
    // Up the screen is the sim's forward; the right of the screen its +y.
    expect([left!.x, left!.y]).toEqual([viewX(100 + front, 50 - L.prow.side), viewY(100 + front)]);
    expect([right!.x, right!.y]).toEqual([viewX(100 + front, 50 + L.prow.side), viewY(100 + front)]);
    expect(right!.x - left!.x).toBeCloseTo(2 * L.prow.side);
    expect(left!.spot!.bearing).toBeCloseTo(-L.prow.splay * RAD);
    expect(right!.spot!.bearing).toBeCloseTo(L.prow.splay * RAD);
    const pivot = b.turrets[0]!.def.pivot;
    expect(top!.x).toBeCloseTo(viewX(0, 50 + pivot.y + L.turret.side));
    expect(top!.y).toBeCloseTo(viewY(100 + pivot.x + L.turret.forward));
    expect(top!.spot!.bearing).toBeCloseTo(0);
    // Off the barrel's line by more than half the barrel's width, and over everything of the hull.
    expect(L.turret.side).toBeGreaterThan(3);
    expect(top!.z).toBeGreaterThan(HEIGHTS.behemoth.ring);
    expect(left!.z).toBeGreaterThan(HEIGHTS.behemoth.deck);
    for (const l of [left!, right!, top!]) expect(l.shadows).toBe(true);
    expect([left!.spot!.spread, top!.spot!.spread]).toEqual([L.prow.spread * RAD, L.turret.spread * RAD]);
    expect([left!.spot!.edge, top!.spot!.edge]).toEqual([L.prow.edge * RAD, L.turret.edge * RAD]);
  });

  it('the prow lamps turn with the hull, and the turret lamp with the turret, about its pivot', () => {
    const b = hull();
    b.heading = 0.4;
    b.turrets[0]!.angle = 1.2;
    const [left, right, top] = lampLights(b, null);
    expect(turned(left!.spot!.bearing - 0.4)).toBeCloseTo(-L.prow.splay * RAD);
    expect(turned(right!.spot!.bearing - 0.4)).toBeCloseTo(L.prow.splay * RAD);
    expect(top!.spot!.bearing).toBeCloseTo(1.6);
    // Still as far from the hull's middle as it was, and as far from the turret's pivot.
    const front = b.chassis.length / 2 - L.prow.inset;
    expect(Math.hypot(left!.x - viewX(0, 50), left!.y - viewY(100))).toBeCloseTo(Math.hypot(front, L.prow.side));
    const pivot = b.turrets[0]!.def.pivot;
    const at = { x: 100 + pivot.x * Math.cos(0.4) - pivot.y * Math.sin(0.4), y: 50 + pivot.x * Math.sin(0.4) + pivot.y * Math.cos(0.4) };
    expect(Math.hypot(top!.x - viewX(at.x, at.y), top!.y - viewY(at.x))).toBeCloseTo(Math.hypot(L.turret.forward, L.turret.side));
    // The beam points the way the lamp stands from the pivot, but for its step to the side.
    const way = Math.atan2(top!.x - viewX(at.x, at.y), -(top!.y - viewY(at.x)));
    expect(turned(way - 1.6)).toBeCloseTo(Math.atan2(L.turret.side, L.turret.forward));
  });

  it('a pale, slightly cool white, adding little of itself: three overlapping stay short of white', () => {
    const [r, g, b] = L.color;
    expect(r!).toBeGreaterThan(0.8);
    expect(g!).toBeGreaterThanOrEqual(r!);
    expect(b!).toBeGreaterThanOrEqual(g!);
    expect(L.add).toBeLessThanOrEqual(0.2);
    expect(3 * L.add * L.strength).toBeLessThan(0.5);
    for (const l of lampLights(hull(), null)) expect([l.color, l.strength, l.add]).toEqual([L.color, L.strength, L.add]);
  });

  it('no beam carries past what the sim lets the player see: by night its reach stops at the edge of sight, and without a limit it is its own', () => {
    const b = hull();
    expect(lampLights(b, null).map((l) => l.reach)).toEqual([L.prow.reach, L.prow.reach, L.turret.reach]);
    const sight = 140;
    for (const l of lampLights(b, sight)) {
      const out = Math.hypot(l.x - viewX(100, 50), l.y - viewY(100));
      expect(out + l.reach).toBeLessThanOrEqual(sight + 1e-9);
      expect(l.reach).toBeGreaterThan(sight - 40);
    }
    // A sight shorter than the hull leaves a lamp nothing to speak of, never a reach below nothing.
    for (const l of lampLights(b, 5)) expect(l.reach).toBe(1);
  });

  it('a lamp goes out with what carries it: the turret\'s with the turret, all three with the hull or its reactor', () => {
    const b = hull();
    const main = b.hardpoints.find((h) => h.slot.id === b.turrets[0]!.def.slot)!;
    main.integrity.hp = 0;
    const left = lampLights(b, null);
    expect(left.length).toBe(2);
    expect(left.every((l) => Math.abs(l.spot!.bearing) === L.prow.splay * RAD)).toBe(true);
    main.integrity.hp = 1;
    expect(lampLights(b, null).length).toBe(3);
    b.reactor.hp = 0;
    expect(lampLights(b, null)).toEqual([]);
    b.reactor.hp = 1;
    b.destroyed = true;
    expect(lampLights(b, null)).toEqual([]);
  });
});

describe("the vehicles' headlights (headlights)", () => {
  const RAD = Math.PI / 180;
  const H = LIGHT.headlights;
  const world = () => {
    const w = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'class2').behemoth });
    w.encounter.off = true;
    return w;
  };

  /** Every vehicle the enemy drives that has a lit picture: the two of stage 1 and the vehicles family's (render/lit/vehicles.ts). */
  const VEHICLES = ['lightTank', 'commandJeep', 'heavyTank', 'apc', 'missileLauncher', 'mobileRadar', 'scrambler', 'siegeTank', 'twinSiegeTank', 'barrageTank', 'mobilePost', 'hauler', 'mineLayer', 'gunTruck', 'bombTruck', 'hovercraft', 'trainEngine', 'spiderWalker', 'hedgehog', 'scorcher'] as const;
  /** The ones given no lamps: the walker walks on its legs, a carapace with no front to carry a pair. */
  const DARK = ['spiderWalker'];
  /** The Hedgehog and the Scorcher as their pictures need them, made up (the units are the sim's to add): how each moves, and where the Hedgehog's mounts stand (pinned against the sim's word in tests/render/hedgehog.test.ts). */
  const MADE_UP: Partial<Record<string, { mobility: string }>> = { hedgehog: { mobility: 'tracked' }, scorcher: { mobility: 'tracked' } };
  const unitOf = (id: string) => MADE_UP[id] ?? ENEMIES[id as keyof typeof ENEMIES];
  const pivotOf = (id: (typeof VEHICLES)[number], i: number) => (id === 'hedgehog' ? HEDGEHOG.mounts[i]! : ENEMIES[id].turrets![i]!.pivot);

  /** A kind as drawn facing +x, each part's picture and where its origin is from the unit's middle (and how high it rides), as render/views/unitViews.ts places them. */
  const parts = (id: (typeof VEHICLES)[number]) => {
    const art = ENEMY_ART[id];
    const body = litPicture(art.body)!;
    const list = [{ pic: body, x: -body.w / 2, y: -body.h / 2, ride: 0 }];
    const turret = (key: string, pivotX: number, x: number, y: number) => {
      const pic = litPicture(key)!;
      list.push({ pic, x: x - pivotX, y: y - pic.h / 2, ride: 0 });
    };
    if (art.turret) turret(art.turret.key, art.turret.pivotX, 0, 0);
    (art.extra ?? []).forEach((t, i) => turret(t.key, t.pivotX, pivotOf(id, i).x, pivotOf(id, i).y));
    if (art.pd) {
      const pic = litPicture(art.pd.key ?? 'pd_mount')!;
      list.push({ pic, x: art.pd.x - (PD_MOUNT.pivotX + 0.5), y: -pic.h / 2, ride: HEIGHTS.pdRide[id as keyof typeof HEIGHTS.pdRide] });
    }
    return { body, list };
  };

  it('every vehicle but the ones chosen to have none has a pair, and every kind with them is an enemy vehicle with a lit picture', () => {
    expect(Object.keys(H.kinds).sort()).toEqual(VEHICLES.filter((id) => !DARK.includes(id)).sort());
    for (const id of Object.keys(H.kinds)) {
      expect(unitOf(id), id).toBeDefined();
      expect(unitOf(id).mobility, id).not.toBe('foot');
      expect(litPicture(ENEMY_ART[id as keyof typeof ENEMY_ART].body), id).toBeDefined();
    }
  });

  it("each kind's lamps are ahead of its picture's nose, on it either side, and over everything of it their beams reach, turret and point defense facing ahead included, so it shades none of its own light", () => {
    // How far off its bearing a headlight reaches (its wedge's soft edge included).
    const wide = Math.tan(((H.spread + H.edge) / 2) * RAD);
    for (const id of VEHICLES) {
      const at = (H.kinds as Partial<Record<string, { forward: number; side: number; z: number }>>)[id];
      if (!at) continue;
      const { body, list } = parts(id);
      let over = 0;
      for (const side of [-1, 1]) {
        // The nose on the lamp's row: the middle of the body's last pixel painted there.
        const row = Math.floor(body.h / 2 + side * at.side);
        let nose = -Infinity;
        for (let x = 0; x < body.w; x++) if (body.rgba[(row * body.w + x) * 4 + 3]! > 0) nose = x + 0.5 - body.w / 2;
        expect(at.forward, `${id}: ahead of its nose`).toBeGreaterThanOrEqual(nose);
        expect(nose, `${id}: on it`).toBeGreaterThan(0);
        // What stands in this lamp's beam: from a pixel behind it, out across its wedge (a pixel's width either side).
        for (const { pic, x, y, ride } of list) {
          for (let i = 0; i < pic.w * pic.h; i++) {
            const [dx, dy] = [x + (i % pic.w) + 0.5 - at.forward, y + Math.floor(i / pic.w) + 0.5 - side * at.side];
            if (pic.height[i]! > 0 && dx >= -1 && Math.abs(dy) <= Math.max(0, dx) * wide + 1) over = Math.max(over, pic.height[i]! + ride);
          }
        }
      }
      expect(at.z, `${id}: over what is in its beams`).toBeGreaterThan(over);
      expect(at.z - over, `${id}: and not far over it`).toBeLessThanOrEqual(2);
    }
  });

  it("the armored train's engine has a pair, on its plow ahead of its nose's sides and over the plow there, and no car behind it has any", () => {
    const engine = H.kinds.trainEngine;
    const body = litPicture(ENEMY_ART.trainEngine.body)!;
    // The nose on the lamp's row (the plow tapers to a point, so the middle of the engine reaches further).
    const row = Math.floor(body.h / 2 + engine.side);
    let nose = -Infinity;
    for (let x = 0; x < body.w; x++) if (body.rgba[(row * body.w + x) * 4 + 3]! > 0) nose = x + 0.5 - body.w / 2;
    expect(engine.forward).toBeGreaterThanOrEqual(nose);
    expect(engine.forward).toBeLessThan(body.w / 2 + 1);
    // Over the plow where the lamp is, and over nothing of the picture it could shade (the stack is behind it).
    const here = body.height[row * body.w + Math.floor(body.w / 2 + engine.forward)]!;
    expect(engine.z).toBeGreaterThan(here);
    for (const car of Object.values(TRAIN_CARS)) if (!car.engine) expect(Object.keys(H.kinds), car.enemy).not.toContain(car.enemy);
  });

  it('a soldier and the laser tower have none', () => {
    const w = world();
    const b = w.behemoth;
    spawnEnemy(w, 'infantry', b.x + 60, b.y);
    spawnEnemy(w, 'laserTower', b.x + 90, b.y + 40);
    expect(headlights(w.enemies, b, null, 8)).toEqual([]);
    spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    spawnEnemy(w, 'commandJeep', b.x + 100, b.y + 30);
    expect(headlights(w.enemies, b, null, 8).length).toBe(4);
  });

  it('a pair ahead of the vehicle, one either side of its middle, pointing the way it faces and turning with it', () => {
    const w = world();
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    const at = H.kinds.lightTank;
    tank.heading = 0;
    const [left, right] = headlights(w.enemies, b, null, 8);
    expect([left!.x, left!.y]).toEqual([viewX(tank.x + at.forward, tank.y - at.side), viewY(tank.x + at.forward)]);
    expect([right!.x, right!.y]).toEqual([viewX(tank.x + at.forward, tank.y + at.side), viewY(tank.x + at.forward)]);
    for (const l of [left!, right!]) expect([l.spot!.bearing, l.spot!.spread, l.spot!.edge, l.z, l.reach]).toEqual([0, H.spread * RAD, H.edge * RAD, at.z, H.reach]);
    // Turned to face the right of the screen: the pair is ahead of it that way, one above the other.
    tank.heading = Math.PI / 2;
    const [a, c] = headlights(w.enemies, b, null, 8);
    expect(a!.spot!.bearing).toBeCloseTo(Math.PI / 2);
    expect(a!.x).toBeCloseTo(viewX(0, tank.y + at.forward));
    expect(c!.x).toBeCloseTo(a!.x);
    expect(Math.abs(c!.y - a!.y)).toBeCloseTo(2 * at.side);
    // Clear of its own gun and turret.
    expect(at.z).toBeGreaterThan(HEIGHTS.lightTank.gun);
    expect(H.kinds.commandJeep.z).toBeGreaterThan(HEIGHTS.jeep.bonnet);
  });

  it("warmer, dimmer, and shorter than the hull's spotlights", () => {
    const L = LIGHT.lamps;
    expect(H.strength).toBeLessThan(L.strength);
    expect(H.reach).toBeLessThan(L.prow.reach / 2);
    expect(H.add * H.strength).toBeLessThan(L.add * L.strength);
    // Warm: more red than blue, where the spotlights are the other way.
    expect(H.color[0]!).toBeGreaterThan(H.color[2]! + 0.2);
    expect(L.color[2]!).toBeGreaterThan(L.color[0]!);
  });

  it('out when the vehicle is wrecked, while the sim hides it, and past what the sim lets the player see', () => {
    const w = world();
    const b = w.behemoth;
    const tank = spawnEnemy(w, 'lightTank', b.x + 80, b.y - 30);
    const jeep = spawnEnemy(w, 'commandJeep', b.x + 150, b.y + 30);
    expect(headlights(w.enemies, b, null, 8).length).toBe(4);
    // By night the hull sees 140: the jeep is past it.
    expect(headlights(w.enemies, b, 140, 8).length).toBe(2);
    jeep.hidden = true;
    expect(headlights(w.enemies, b, null, 8).length).toBe(2);
    destroyEnemy(w, tank, 'shot');
    expect(headlights(w.enemies, b, null, 8)).toEqual([]);
  });

  it("they come last for shadows: only as many throw any as the cap has room for, the nearest vehicle's first", () => {
    const w = world();
    const b = w.behemoth;
    const far = spawnEnemy(w, 'lightTank', b.x + 120, b.y - 30);
    const near = spawnEnemy(w, 'lightTank', b.x + 60, b.y + 20);
    spawnEnemy(w, 'commandJeep', b.x + 90, b.y + 30);
    const lit = headlights(w.enemies, b, null, 3);
    expect(lit.length).toBe(6);
    expect(lit.map((l) => l.shadows)).toEqual([true, true, true, false, false, false]);
    // Nearest first: the first pair is the near tank's, the last the far one's.
    expect(Math.hypot(lit[0]!.x - viewX(0, near.y), lit[0]!.y - viewY(near.x))).toBeLessThan(10);
    expect(Math.hypot(lit[5]!.x - viewX(0, far.y), lit[5]!.y - viewY(far.x))).toBeLessThan(10);
    // No room (a battle's blasts and the hull's lamps have the cap): every one glows without a shadow; none is left out.
    expect(headlights(w.enemies, b, null, 0).map((l) => l.shadows)).toEqual(Array(6).fill(false));
    expect(headlights(w.enemies, b, null, -2).every((l) => !l.shadows)).toBe(true);
    // The cap has room for the hull's three and some headlights when nothing else is alight.
    expect(LIGHT.casters - 3).toBeGreaterThan(0);
  });
});

describe('the drawing order under the light', () => {
  const picture = (depth: number) => ({ type: 'Image', depth, glows: false });
  const mark = (depth: number, type = 'Graphics') => ({ type, depth, glows: false });

  it('pictures of things under the light stay where they are: lit', () => {
    for (const depth of [-0.5, 0, 1, 2, 3, 3.2, 4.2, 4.5, 5, 5.6, 5.7]) {
      expect(overLight(picture(depth))).toBe(false);
      expect(litDepth(picture(depth))).toBe(depth);
      expect(litDepth({ type: 'Container', depth, glows: false })).toBe(depth);
      expect(litDepth({ type: 'Sprite', depth, glows: false })).toBe(depth);
    }
  });

  it('a mark, a label, or a glow drawn down among them comes up over the light, and stays under the veil', () => {
    for (const o of [mark(1.5), mark(1.5, 'BitmapText'), mark(2.2), mark(4.4), mark(5), mark(0, 'Rectangle'), { type: 'Image', depth: 1.95, glows: true }, { type: 'ParticleEmitter', depth: 2.3, glows: true }]) {
      expect(overLight(o)).toBe(true);
      expect(litDepth(o)).toBeGreaterThan(LIGHT_DEPTH);
      expect(litDepth(o)).toBeLessThan(VEIL_DEPTH);
    }
  });

  it('those that come up keep the order they had among themselves', () => {
    const depths = [-0.5, 0, 1.5, 1.95, 2.2, 2.3, 4.4, 5, 5.7];
    const up = depths.map((d) => litDepth(mark(d)));
    // Under the ground's own depth there is nothing to order: they share a place.
    for (let i = 2; i < up.length; i++) expect(up[i]!).toBeGreaterThan(up[i - 1]!);
  });

  it('what is over the light already is left alone, and the pass can be made every frame', () => {
    for (const depth of [LIGHT_DEPTH, 5.85, 5.9, 5.96, 6, 7, 90]) expect(litDepth(mark(depth))).toBe(depth);
    for (const depth of [1.5, 4.4, 5]) {
      const once = litDepth(mark(depth));
      expect(litDepth(mark(once))).toBe(once);
    }
  });

  it('the light lies under the veil, and what the lights add lies straight over it, under every mark that came up', () => {
    expect(LIGHT_DEPTH).toBeLessThan(VEIL_DEPTH);
    expect(ADDED_DEPTH).toBeGreaterThan(LIGHT_DEPTH);
    for (const depth of [-0.5, 0, 1.5, 5, 5.7]) expect(litDepth(mark(depth))).toBeGreaterThan(ADDED_DEPTH);
    expect(litDepth({ type: 'Image', depth: 0, glows: true })).toBeGreaterThan(ADDED_DEPTH);
  });
});

describe('the sim knows nothing of the light', () => {
  /** Every source file under sim/ and content/, by its path, as text. */
  const pure = Object.entries(import.meta.glob<string>(['../../src/sim/**/*.ts', '../../src/content/**/*.ts'], { query: '?raw', import: 'default', eager: true }));
  const code = (text: string) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  const imports = (text: string) => [...code(text).matchAll(/(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);

  it('nothing under sim/ or content/ imports the light, the pilot, its params, or the light package', () => {
    // The layers test (tests/layers.test.ts) already holds sim/ and content/ to no package and nothing of render/ or config: this names the light's own.
    const problems: string[] = [];
    for (const [file, text] of pure) {
      for (const spec of imports(text)) if (/@html-games\/light|render\/|lightSwitch|\/config$/.test(spec)) problems.push(`${file} imports ${spec}`);
      if (/\b(qualityFrom|LightAsk|lightPilot|lightQuality|timeOfDay|sunOf)\b/.test(code(text))) problems.push(`${file} names a reader of the light`);
    }
    expect(pure.length).toBeGreaterThan(20);
    expect(pure.flatMap(([, text]) => imports(text)).length).toBeGreaterThan(50);
    expect(problems).toEqual([]);
  });

  it("the light's table is read by nothing under sim/, and by nothing else under content/", () => {
    const readers = pure.filter(([file, text]) => !file.endsWith('content/tuning.ts') && /\bLIGHT\b/.test(code(text)));
    expect(readers.map(([file]) => file)).toEqual([]);
    // And the table is there to be read.
    const tuning = pure.find(([file]) => file.endsWith('content/tuning.ts'));
    expect(code(tuning![1])).toMatch(/export const LIGHT\b/);
  });
});
