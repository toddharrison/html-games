import { describe, expect, it, vi } from 'vitest';
import { LIGHT } from '../../../src/content/tuning';
import { levelsOf, LEVEL, markOf, place, type HeightField, type HeightPicture } from '../../../src/render/light/heights';
import { FieldBuild, type Thing } from '../../../src/render/light/pilot';
import { litPicture, type LitPicture } from '../../../src/render/lit';
import { matches } from '../../../src/render/lit/family';
import { HEIGHTS } from '../../../src/render/lit/heights';
import { FAMILY } from '../../../src/render/lit/monolith';
import { hashOf, oldArt } from '../../../src/render/lit/old';
import { MONO, MONO_BAY, MONO_LAMPS, TREAD_RUN } from '../../../src/render/oldPictures/monolithArt';
import { PAL } from '../../../src/render/palette';
import { hexOf, noCyan, opaque, top } from './support';

/** The Monolith as lit pictures (render/lit/monolith.ts), and the pilot's tiled and covering pictures it needs (render/light/). */

vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

const M = HEIGHTS.monolith;
const T = HEIGHTS.monolithTread;
const KEYS = ['mono_body', 'mono_tread', 'mono_track', 'mono_bay'];
const pic = (key: string): LitPicture => litPicture(key)!;
const z = (p: LitPicture, x: number, y: number) => p.height[y * p.w + x]!;
const MID = MONO.w / 2;
const CREST = 38;
const DECK = CREST + 5;

describe('the Monolith as lit pictures', () => {
  it('holds a picture for each of its four old textures, at the old size and footprint: its pending list is empty', () => {
    expect(FAMILY.pending).toEqual([]);
    const old = [...oldArt().keys()].filter((k) => matches('mono_*', k));
    expect(old.sort()).toEqual([...KEYS].sort());
    expect(FAMILY.pictures!().map(([k]) => k).sort()).toEqual([...KEYS].sort());
    for (const key of KEYS) {
      const [mine, was] = [pic(key), oldArt().get(key)!];
      expect([mine.w, mine.h], key).toEqual([was.w, was.h]);
      expect(opaque(mine).join() === opaque(was).join(), key).toBe(true);
    }
    expect([pic('mono_body').w, pic('mono_body').h, pic('mono_tread').w, pic('mono_track').w, pic('mono_track').h, pic('mono_bay').w, pic('mono_bay').h]).toEqual([448, 400, 72, TREAD_RUN, 8, 26, 31]);
  });

  it('stands its deck highest, near the top and never over it, with only its cupolas, doors, and rivets over the deck', () => {
    const body = pic('mono_body');
    // A plain plate of the deck.
    expect(z(body, MID + 100, DECK + 200)).toBe(M.deck);
    expect(M.deck + M.foot).toBeGreaterThan(50);
    for (const key of KEYS) expect(top(pic(key)) + M.foot, key).toBeLessThanOrEqual(LIGHT.top);
    // Nothing ahead of the deck stands over it, and nothing of the treads or the mouth does.
    for (let y = 0; y < DECK; y++) for (let x = 0; x < body.w; x++) expect(z(body, x, y)).toBeLessThanOrEqual(M.deck);
    for (const key of ['mono_tread', 'mono_track', 'mono_bay']) expect(top(pic(key)), key).toBeLessThan(M.deck);
    // The cupolas stand over it, and are the tallest of all.
    expect(top(body)).toBe(z(body, MID + 80, DECK + 84));
    expect(z(body, MID - 80, DECK + 84)).toBeGreaterThan(M.deck + 4);
  });

  it('keeps its ram teeth lowest, at the ground, and its glacis between, climbing from the bumper to the crest', () => {
    const body = pic('mono_body');
    const lows = opaque(body).filter((i) => Math.floor(i / body.w) >= MONO.teeth).map((i) => body.height[i]!);
    const teeth: number[] = [];
    // The teeth, clear of the bay frames.
    for (let y = 0; y < MONO.teeth; y++) for (let x = 0; x < 100; x++) if (body.rgba[(y * body.w + x) * 4 + 3]) teeth.push(z(body, x, y));
    expect(teeth.length).toBeGreaterThan(100);
    const highest = teeth.reduce((a, b) => Math.max(a, b), 0);
    expect(highest).toBeLessThan(lows.reduce((a, b) => Math.min(a, b), Infinity));
    expect(highest).toBeLessThan(3);
    // Down a column clear of the ports, lamps, and mouths: the bumper, then a glacis climbing every row to the crest, then the deck.
    const x = MID + 36;
    const glacis = Array.from({ length: CREST - MONO.teeth - 8 }, (_, k) => z(body, x, MONO.teeth + 8 + k));
    for (let k = 1; k < glacis.length; k++) expect(glacis[k]!).toBeGreaterThan(glacis[k - 1]!);
    expect(glacis[0]!).toBeGreaterThan(Math.max(...Array.from({ length: 8 }, (_, k) => z(body, x, MONO.teeth + k))));
    expect(glacis.at(-1)!).toBeLessThan(M.deck);
    for (let y = CREST; y < DECK; y++) expect(z(body, x, y)).toBeGreaterThan(glacis.at(-1)!);
  });

  it('sinks the links’ run between the tread’s guards, the run rounding over at the front', () => {
    const tread = pic('mono_tread');
    const link = pic('mono_track');
    const t = MONO.tread;
    const guards = [t.margin, t.margin + 1, t.margin + t.outer + TREAD_RUN + 1].map((x) => z(tread, x, 200));
    expect(top(link)).toBeLessThan(Math.min(...guards));
    expect(Math.min(...Array.from(link.height))).toBeGreaterThan(T.run - 1);
    // The run's front, over the first rows, rises to the links' height.
    const run = t.margin + t.outer + 10;
    expect(z(tread, run, 0)).toBeLessThan(z(tread, run, 2));
    expect(z(tread, run, 2)).toBeLessThanOrEqual(T.run + T.grouser);
    // Behind its front the run is left clear for the moving links, but where a brace crosses.
    expect(tread.rgba[(100 * tread.w + run) * 4 + 3]).toBe(0);
    expect(z(tread, run, CREST + 2)).toBeGreaterThan(Math.max(...guards) - 0.01);
  });

  it('opens a bay as a mouth lower than the glacis round it, its ramp running down to the ground at the bumper’s lip', () => {
    const [bay, body] = [pic('mono_bay'), pic('mono_body')];
    for (const at of MONO_BAY.at) {
      const x0 = MID + at - MONO_BAY.w / 2;
      // From the glacis's foot back, every pixel of it under the shut doors it opens, and far under the glacis beside it.
      for (let y = MONO.teeth + 8; y < MONO_BAY.h - 2; y++) {
        for (let x = 2; x < MONO_BAY.w - 2; x++) {
          expect(z(bay, x, y), `${x},${y}`).toBeLessThan(z(body, x0 + x, y) - 2);
          expect(z(bay, x, y), `${x},${y}`).toBeLessThan(z(body, x0 - 3, y) - 2);
        }
      }
      // The glacis just outside it is taller still, where the mouth is deepest.
      expect(z(body, x0 - 3, MONO_BAY.h - 4)).toBeGreaterThan(z(bay, MONO_BAY.w / 2, MONO_BAY.h - 4) + 20);
    }
    const ramp = Array.from({ length: MONO_BAY.h - 2 }, (_, y) => z(bay, 6, y));
    expect(ramp[0]!).toBeLessThan(1);
    // Rising row on row (its ribs every four rows aside) to the bay's floor at the back.
    for (let y = 4; y < ramp.length; y++) expect(ramp[y]!).toBeGreaterThan(ramp[y - 4]!);
    expect(ramp.at(-1)!).toBeGreaterThan(HEIGHTS.monolithBay.floor - 1);
  });

  it('is the enemy’s, in its rust gone dark: each picture’s main tone is one of its own, and none of the player’s cyan', () => {
    const own = new Set<string>([PAL.monoDeep, PAL.monoDark, PAL.mono, PAL.monoMid, PAL.monoHi, PAL.monoLip, PAL.enemyDark, PAL.enemyTread, PAL.treadLink]);
    for (const key of KEYS) {
      expect(own.has(hexOf(pic(key)).dominant), `${key}: ${hexOf(pic(key)).dominant}`).toBe(true);
      expect(noCyan(pic(key)), key).toBe(true);
    }
    // The rust band, the deck doors' ends, and the running lamps' lenses stay in the colours.
    const body = pic('mono_body');
    const at = (x: number, y: number) => hexOf({ ...body, rgba: body.rgba.slice((y * body.w + x) * 4, (y * body.w + x) * 4 + 4), w: 1, h: 1, height: new Float32Array(1) }).dominant;
    expect(at(MID + 36, CREST - 5)).toBe(PAL.enemyDark);
    expect(at(MONO_LAMPS[0]!.x, MONO_LAMPS[0]!.y)).toBe(PAL.lampOff);
    // No lit band: the crest is one tone across.
    expect(new Set(Array.from({ length: DECK - CREST }, (_, k) => at(MID + 36, CREST + k)))).toEqual(new Set([PAL.mono]));
  });

  it('is the same bytes every time', () => {
    const [a, b] = [FAMILY.pictures!(), FAMILY.pictures!()];
    for (let k = 0; k < a.length; k++) {
      const [p, q] = [a[k]![1] as LitPicture, b[k]![1] as LitPicture];
      expect(hashOf(p.rgba, new Uint8Array(p.height.buffer))).toBe(hashOf(q.rgba, new Uint8Array(q.height.buffer)));
    }
  });
});

describe('the pilot: a tiled picture, and a picture that covers what it is over', () => {
  const W = 64;
  const H = 64;
  const frames = new Map<object, HeightPicture & { overlay: boolean }>();
  const stills = new Map<object, { floor: boolean; heights?: Float32Array; width?: number }>();
  const rides = new Map<object, number>();
  const covering = new Set<object>();
  const reader = {
    heightsOf: (frame: object) => frames.get(frame),
    vary: () => undefined,
    stillOf: (o: object) => stills.get(o),
    rideOf: (o: object) => rides.get(o) ?? 0,
    coversOf: (o: object) => covering.has(o),
    drawnUnderOf: () => undefined,
    groundOf: (said: { heights?: Float32Array; width?: number }) => (said.heights && said.width ? { w: said.width, h: said.heights.length / said.width, levels: levelsOf(said.heights, LIGHT.top) } : undefined),
  } as unknown as ConstructorParameters<typeof FieldBuild>[0];
  /** A frame whose lit picture is `w` × `h`, each pixel `at(x, y)` game pixels high. */
  const frame = (w: number, h: number, at: (x: number, y: number) => number) => {
    const f = {};
    const levels = levelsOf(Array.from({ length: w * h }, (_, i) => at(i % w, Math.floor(i / w))), LIGHT.top);
    frames.set(f, { w, h, levels, mark: markOf(levels), overlay: false });
    return f as Thing['frame'];
  };
  const image = (x: number, y: number, f: Thing['frame'], more: Partial<Thing> = {}): Thing => ({ type: 'Image', depth: 3, scrollFactorX: 1, x, y, rotation: 0, scaleX: 1, scaleY: 1, frame: f, displayOriginX: 0, displayOriginY: 0, ...more });
  const field = (): HeightField => ({ w: W, h: H, data: new Uint32Array(W * H) });
  const px = (f: HeightField, x: number, y: number) => {
    const v = f.data[y * f.w + x]!;
    return (((v & 0xff) + (v >>> 24) / LEVEL) / 255) * LIGHT.top;
  };

  it('stands a tile sprite’s picture repeated down its whole length, moving with its tiling', () => {
    const b = new FieldBuild(reader, field());
    // A link 4 wide and 5 long, each row a height of its own (1 to 5 px).
    const link = frame(4, 5, (_x, y) => y + 1);
    const run: Thing = { ...image(10, 6, link), type: 'TileSprite', width: 4, height: 40, tilePositionX: 0, tilePositionY: 0 };
    b.build([run], 0, 0);
    for (let y = 0; y < 40; y++) expect(px(b.field, 11, 6 + y), `row ${y}`).toBeCloseTo((y % 5) + 1, 2);
    expect([px(b.field, 11, 5), px(b.field, 11, 46), px(b.field, 14, 20)]).toEqual([0, 0, 0]);
    // The run moves on two rows: each row of the area shows the link's row two on.
    run.tilePositionY = 2;
    b.build([run], 0, 0);
    for (let y = 0; y < 40; y++) expect(px(b.field, 11, 6 + y), `row ${y}`).toBeCloseTo(((y + 2) % 5) + 1, 2);
    // Twice as tall a tiling: each row of the link two rows of the area.
    run.tilePositionY = 0;
    run.tileScaleY = 2;
    b.build([run], 0, 0);
    expect([0, 1, 2, 3, 9, 10].map((y) => Math.round(px(b.field, 11, 6 + y)))).toEqual([1, 1, 2, 2, 5, 1]);
  });

  it('places a frame with no tile sprite and nothing covering exactly as each picture placed alone on the ground would be', () => {
    const b = new FieldBuild(reader, field());
    const things = [image(3, 4, frame(6, 5, (x, y) => 2 + x * 0.3 + y)), image(6, 6, frame(4, 4, () => 4.5)), image(30, 30, frame(7, 3, (x) => 1 + x), { flipX: true })];
    rides.set(things[1]!, 2);
    b.build(things, 0, 0);
    const want = field();
    for (const o of things) {
      const s = frames.get(o.frame!)!;
      place(want, s, [o.flipX ? -1 : 1, 0, 0, 1, o.flipX ? o.x + s.w : o.x, o.y], { on: b.footing!, ride: Math.round(((rides.get(o) ?? 0) / LIGHT.top) * 255 * LEVEL) });
    }
    expect(Array.from(b.field.data)).toEqual(Array.from(want.data));
  });

  it('a covering thing is alone where it is drawn: nothing under it lifts it or shows through it, and what is drawn over it stands on it', () => {
    const b = new FieldBuild(reader, field());
    // Ground 3 px up all over, a house 20 high standing on it, and a tank 9 high driving.
    const ground = image(0, 0, undefined, { depth: 0 });
    stills.set(ground, { floor: true, heights: new Float32Array(W * H).fill(3), width: W });
    const house = image(12, 20, frame(8, 8, () => 20), { depth: 1 });
    stills.set(house, { floor: false });
    const tank = image(30, 22, frame(6, 6, () => 9), { depth: 5 });
    // The prow: 4 high over its own foot of 1.2, drawn over both, listed before them; a drone 30 high flying over it.
    const prow = image(16, 16, frame(30, 20, (x) => (x < 2 ? 0 : 4)), { depth: 5.5 });
    covering.add(prow);
    rides.set(prow, 1.2);
    const drone = image(40, 26, frame(3, 3, () => 30), { depth: 5.7 });
    b.build([drone, prow, ground, house, tank], 0, 0);
    // Over the house, the tank, and the bare ground alike: its own 4 over its foot, not over the ground's 3.
    for (const [x, y] of [[19, 22], [31, 23], [44, 34], [19, 17]] as const) expect(px(b.field, x, y), `${x},${y}`).toBeCloseTo(5.2, 1);
    // Where it has no pixel, what is there shows; past it, the ground and what stands on it as ever.
    expect([px(b.field, 16, 30), px(b.field, 16, 22), px(b.field, 13, 22), px(b.field, 50, 50)]).toEqual([expect.closeTo(3, 1), expect.closeTo(23, 1), expect.closeTo(23, 1), expect.closeTo(3, 1)]);
    // The drone over it stands on its own ground as ever, and is the taller.
    expect(px(b.field, 41, 27)).toBeGreaterThan(30);
  });
});
