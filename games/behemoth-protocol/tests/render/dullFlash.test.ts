import { describe, expect, it, vi } from 'vitest';
import { ARMOR_ARCS, CHASSIS, type ChassisId } from '../../src/content/chassis';
import { HIT_FLASH } from '../../src/content/tuning';
import { HudSchematic } from '../../src/render/hud/hudSchematic';
import { hullArt } from '../../src/render/hulls';
import { FLASH_SECONDS, flashGrey, Plate } from '../../src/render/hulls/compositor';
import type { HullView } from '../../src/render/hulls/types';
import { practiceBehemoth } from '../../src/sim/practice';
import { restoreBehemoth } from '../../src/sim/run';

/**
 * A hit the armor bore flashes duller (SPEC §5.7, kinds of armor section 3): a plate at `HIT_FLASH.dull`
 * (screened with its grey) where a plain hit fills it white, for the same time; the whole hull's flash
 * for a hit from above the same; the reactor's strobe always white; the HUD schematic's part grey where
 * a plain hit draws it white. Read off the tints the parts are given, through stand-ins.
 */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { MULTIPLY: 0, FILL: 1, SCREEN: 4 } } }));

const FILL = 1;
const SCREEN = 4;
const MULTIPLY = 0;
const GREY = flashGrey(HIT_FLASH.dull);

interface Look {
  tint: number | null;
  mode: number;
}

/**
 * Anything Phaser would hand back: every call and every property it doesn't keep gives another such
 * thing (0 as a number, empty as a list), and what it is tinted is kept in `look`.
 */
function thing(): unknown {
  const look: Look = { tint: null, mode: MULTIPLY };
  const kept: Record<string | symbol, unknown> = {};
  const self: unknown = new Proxy(function () {}, {
    get(_, k) {
      if (k === 'look') return look;
      if (k in kept) return kept[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === Symbol.iterator) return function* () {};
      if (k === 'then') return undefined;
      if (k === 'setTint') return (c: number) => ((look.tint = c), self);
      if (k === 'setTintMode') return (m: number) => ((look.mode = m), self);
      if (k === 'clearTint') return () => ((look.tint = null), self);
      return thing();
    },
    set(_, k, v) {
      kept[k] = v;
      return true;
    },
    apply: () => thing(),
  });
  return self;
}

const lookOf = (part: unknown): Look => ({ ...(part as { look: Look }).look });
const white: Look = { tint: 0xffffff, mode: FILL };
const dull: Look = { tint: GREY, mode: SCREEN };
const none: Look = { tint: null, mode: MULTIPLY };

describe('the figure', () => {
  it('is about half: a dull flash screens with a mid grey, so a pixel goes half way to white', () => {
    expect(HIT_FLASH.dull).toBe(0.5);
    expect(GREY).toBe(0x808080);
    expect(flashGrey(1)).toBe(0xffffff);
  });
});

describe('a plate', () => {
  const plate = () => {
    const parts = [thing(), thing()];
    const wear = thing();
    return { p: new Plate(parts as never, wear as never, 'x'), all: [...parts, wear] };
  };
  const looks = (all: unknown[]) => all.map(lookOf);

  it("flashes at the figure on a dull hit, white on a plain one, for the same time, then its own colors", () => {
    for (const [hit, seen] of [
      [true, dull],
      [false, white],
    ] as const) {
      const { p, all } = plate();
      p.hit(hit);
      p.update(1, 0.01, 0, 0, 0);
      expect(looks(all)).toEqual([seen, seen, seen]);
      p.update(1, FLASH_SECONDS - 0.02, 0, 0, 0);
      expect(looks(all)).toEqual([seen, seen, seen]);
      p.update(1, 0.02, 0, 0, 0);
      expect(looks(all)).toEqual([none, none, none]);
    }
  });

  it('a dull hit never dims a plain flash still showing; a plain one lights a dull one white', () => {
    const a = plate();
    a.p.hit(false);
    a.p.hit(true);
    a.p.update(1, 0.01, 0, 0, 0);
    expect(lookOf(a.all[0])).toEqual(white);
    const b = plate();
    b.p.hit(true);
    b.p.hit(false);
    b.p.update(1, 0.01, 0, 0, 0);
    expect(lookOf(b.all[0])).toEqual(white);
  });

  it("takes the whole hull's flash at its strength, and the brighter of the two", () => {
    const { p, all } = plate();
    p.update(1, 0.01, 0, HIT_FLASH.dull, 0);
    expect(lookOf(all[0])).toEqual(dull);
    p.update(1, 0.01, 0, 1, 0);
    expect(lookOf(all[0])).toEqual(white);
    p.hit(false);
    p.update(1, 0.01, 0, HIT_FLASH.dull, 0);
    expect(lookOf(all[0])).toEqual(white);
  });
});

describe("every hull's view", () => {
  const HULLS = Object.keys(CHASSIS) as ChassisId[];
  const pose = { x: 0, y: 0, heading: 0 };

  function view(id: ChassisId) {
    const b = restoreBehemoth(practiceBehemoth({ chassis: id, addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }), 0, 0);
    const v = hullArt(id).view(thing() as never, b);
    const inside = v as unknown as { hull: unknown; plates: Record<string, { parts: unknown[] }> };
    const step = (time = 0, dt = 0.01) => v.update(b, pose as never, b.turrets.map(() => 0), b.hardpoints.map(() => 0), dt, time, []);
    return { b, v: v as HullView, hull: () => lookOf(inside.hull), plate: (arc: string) => lookOf(inside.plates[arc]!.parts[0]), step };
  }

  for (const id of HULLS) {
    it(`the ${id}: a dull hit on a plate flashes that plate at the figure, a plain one white; a dull hit from above the whole hull; the strobe white`, () => {
      const h = view(id);
      h.v.onHit('frontLeft', true);
      h.v.onHit('rear', false);
      h.step();
      expect(h.plate('frontLeft')).toEqual(dull);
      expect(h.plate('rear')).toEqual(white);
      expect(h.plate('frontRight')).toEqual(none);
      expect(h.hull()).toEqual(none);
      h.step(0, FLASH_SECONDS);
      expect(ARMOR_ARCS.map((a) => h.plate(a))).toEqual(ARMOR_ARCS.map(() => none));

      h.v.onHit('top', true);
      h.step();
      expect(h.hull()).toEqual(dull);
      expect(ARMOR_ARCS.map((a) => h.plate(a))).toEqual(ARMOR_ARCS.map(() => dull));
      h.step(0, FLASH_SECONDS);
      expect(h.hull()).toEqual(none);

      // The reactor's fuse burning: its strobe (on at time 0) is white, a dull hit from above or not.
      h.b.reactorFuse = 2;
      h.v.onHit('top', true);
      h.step(0);
      expect(h.hull()).toEqual(white);
      expect(h.plate('rear')).toEqual(white);
    });
  }
});

describe("the HUD's schematic", () => {
  /** The colors the schematic fills a part's pixels with, by the Graphics it is handed: the last fill on each pixel. */
  function drawn(flashes: Map<string, { dull: boolean }>) {
    const b = restoreBehemoth(practiceBehemoth({ chassis: 'class2', addons: [], bays: null, weapons: {}, shells: {}, grades: {}, mods: {} }), 0, 0);
    const pixels = new Map<string, number>();
    let color = 0;
    const g = {
      fillStyle: (c: number) => ((color = c), g),
      fillRect: (x: number, y: number, w: number, h: number) => {
        for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) pixels.set(`${x + i},${y + j}`, color);
        return g;
      },
    };
    new HudSchematic(hullArt('class2').schematic, 2).draw(g as never, 0, 0, b, [], 0, flashes, []);
    return pixels;
  }
  const colors = (m: Map<string, number>) => new Set(m.values());

  it('draws a part grey on a dull flash and white on a plain one, and nothing else differs', () => {
    const quiet = drawn(new Map());
    const plain = drawn(new Map([['frontLeft', { dull: false }]]));
    const dimmed = drawn(new Map([['frontLeft', { dull: true }]]));
    expect(colors(quiet).has(GREY)).toBe(false);
    const changed = [...plain.keys()].filter((k) => plain.get(k) !== quiet.get(k));
    expect(changed.length).toBeGreaterThan(0);
    expect(changed.every((k) => plain.get(k) === 0xffffff)).toBe(true);
    // The same pixels, grey for white; every other pixel as the quiet schematic draws it.
    expect([...dimmed.keys()].filter((k) => dimmed.get(k) !== quiet.get(k)).sort()).toEqual(changed.sort());
    expect(changed.every((k) => dimmed.get(k) === GREY)).toBe(true);
  });
});
