import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyId } from '../../src/content/enemies';
import { enemyAt } from '../../src/content/enemyGens';
import { capturePose, Interp } from '../../src/render/interp';
import { startLight } from '../../src/render/light/lightSwitch';
import type { LightPilot } from '../../src/render/light/pilot';
import { litOverlays, litPicture, makeLitSet } from '../../src/render/lit';
import { BASE_FRAME } from '../../src/render/lit/family';
import { HEIGHTS } from '../../src/render/lit/heights';
import { oldArt } from '../../src/render/lit/old';
import { setOnce } from '../../src/render/lit/once';
import { GEN_BARS } from '../../src/render/oldPictures/placeholder';
import { PAL } from '../../src/render/palette';
import { genBarsKey, UnitViews } from '../../src/render/views/unitViews';
import { spawnEnemy, toGen } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { createWorld, type World } from '../../src/sim/world';

/**
 * A unit's generation bars (SPEC §8.2a): one bar for Gen 2, two for Gen 3, none at Gen 1; the old
 * picture and the lit one with its heights (render/oldPictures/placeholder.ts, render/lit/vehicles.ts),
 * and the units' view (render/views/unitViews.ts) making them only for a unit above Gen 1, keeping them
 * to the generation it has, going with it, hidden on a masked unit, and gone when it is.
 */

vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {} },
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scene: class {},
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

const KEYS = ['gen_bars_2', 'gen_bars_3'] as const;
const hex = (rgba: Uint8ClampedArray, i: number) => `#${[0, 1, 2].map((k) => rgba[i * 4 + k]!.toString(16).padStart(2, '0')).join('')}`;
/** The rows of a picture that hold a pale bar pixel. */
const barRows = (rgba: Uint8ClampedArray, w: number, h: number) => Array.from({ length: h }, (_, y) => y).filter((y) => Array.from({ length: w }, (_, x) => hex(rgba, y * w + x)).includes(PAL.amberHot));

describe('the picture of a unit’s generation', () => {
  it('is none at Gen 1, one bar at Gen 2, two at Gen 3, for every kind', () => {
    for (const id of Object.keys(ENEMIES) as EnemyId[]) {
      expect(genBarsKey(enemyAt(id)), id).toBeNull();
      expect(genBarsKey(enemyAt(id, 1)), id).toBeNull();
      expect(genBarsKey(enemyAt(id, 2)), id).toBe('gen_bars_2');
      expect(genBarsKey(enemyAt(id, 3)), id).toBe('gen_bars_3');
    }
  });

  it('follows a unit whose generation is set after it is made (a gun truck put on guard)', () => {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21 });
    const e = spawnEnemy(w, 'gunTruck', w.behemoth.x + 150, w.behemoth.y);
    expect(genBarsKey(e.def)).toBeNull();
    toGen(e, 3);
    expect(genBarsKey(e.def)).toBe('gen_bars_3');
  });
});

describe('the bars, in both sets', { timeout: 30_000 }, () => {
  it('are old pictures: one pale bar in a dark edge, and two', () => {
    for (const [key, bars] of [['gen_bars_2', 1], ['gen_bars_3', 2]] as const) {
      const p = oldArt().get(key)!;
      expect([p.w, p.h], key).toEqual([GEN_BARS.w, GEN_BARS.h[key === 'gen_bars_2' ? 2 : 3]]);
      expect(barRows(p.rgba, p.w, p.h), key).toHaveLength(bars);
      // A dark edge all round: the corners and the outer rows and columns are the outline.
      for (const i of [0, p.w - 1, (p.h - 1) * p.w, p.w * p.h - 1]) expect(hex(p.rgba, i), `${key} ${i}`).toBe(PAL.outline);
    }
  });

  it('are lit pictures the old ones’ size and footprint, the bars standing over the edge, a low plate', () => {
    for (const key of KEYS) {
      const old = oldArt().get(key)!;
      const lit = litPicture(key)!;
      expect([lit.w, lit.h], key).toEqual([old.w, old.h]);
      expect(barRows(lit.rgba, lit.w, lit.h), key).toEqual(barRows(old.rgba, old.w, old.h));
      for (let i = 0; i < lit.w * lit.h; i++) {
        expect(lit.rgba[i * 4 + 3]! > 0, `${key} ${i} painted`).toBe(old.rgba[i * 4 + 3]! > 0);
        expect(lit.height[i], `${key} ${i}`).toBeCloseTo(hex(lit.rgba, i) === PAL.amberHot ? HEIGHTS.genBars.bar : HEIGHTS.genBars.edge);
      }
      expect(lit.under, key).toBeUndefined();
    }
    expect(HEIGHTS.genBars.bar).toBeGreaterThan(HEIGHTS.genBars.edge);
    expect(HEIGHTS.genBars.bar).toBeLessThanOrEqual(1);
  });

  it('are lit once for quality off: new colours, the same size and heights', () => {
    const once = setOnce(makeLitSet(), litOverlays());
    for (const key of KEYS) {
      const lit = litPicture(key)!;
      const off = once.get(key)?.get(BASE_FRAME);
      expect(off, key).toBeDefined();
      expect([off!.w, off!.h], key).toEqual([lit.w, lit.h]);
      expect(off!.height, key).toEqual(lit.height);
      expect(off!.rgba.join(), key).not.toBe(lit.rgba.join());
    }
  });
});

/** A picture in the scene that notes what is done to it. */
interface Noted {
  key: string;
  x: number;
  y: number;
  width: number;
  height: number;
  visible: boolean;
  destroyed: boolean;
  texture: { key: string };
  scene: unknown;
  [method: string]: unknown;
}

function sceneOf(made: Noted[]): { add: { image(x: number, y: number, key: string): Noted } } {
  const scene = {
    add: {
      image: (x: number, y: number, key: string) => {
        const o = { key, x, y, width: 16, height: 16, visible: true, destroyed: false, texture: { key }, scene } as Noted;
        for (const name of ['setDepth', 'setOrigin', 'setRotation', 'setScale', 'setTint', 'setTintMode', 'clearTint', 'setAlpha', 'setBlendMode']) o[name] = () => o;
        o.setTexture = (k: string) => ((o.texture = { key: k }), o);
        o.setPosition = (px: number, py: number) => Object.assign(o, { x: px, y: py });
        o.setVisible = (v: boolean) => Object.assign(o, { visible: v });
        o.destroy = () => void (o.destroyed = true);
        made.push(o);
        return o;
      },
    },
  };
  return scene;
}

describe('the bars on the field', () => {
  const rides = new Map<object, number>();
  afterEach(() => rides.clear());

  async function drawn(make: (w: World) => Enemy[]) {
    const pilot = { layer: { render: () => {} }, rides: (o: object, px: number) => rides.set(o, px), still: () => {} } as unknown as LightPilot;
    await startLight('full', async () => ({ makeLight: () => pilot }));
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    const units = make(w);
    const made: Noted[] = [];
    const views = new UnitViews(sceneOf(made) as never);
    const ip = new Interp();
    const frame = () => {
      for (const e of w.enemies) capturePose(ip, e, e.turret);
      views.update(w, ip, 1 / 60, w.frame.left - 64);
    };
    frame();
    const bars = () => made.filter((o) => o.texture.key.startsWith('gen_bars_') && !o.destroyed);
    const bodyOf = (e: Enemy) => (views as unknown as { enemies: Map<number, { body: Noted }> }).enemies.get(e.id)!.body;
    return { w, units, made, bars, frame, bodyOf };
  }

  it('are made for no unit at Gen 1: a field of them makes the same pictures as before, and no bars', async () => {
    const { made, bars } = await drawn((w) => (['lightTank', 'heavyTank', 'infantry', 'apc', 'gunTruck'] as EnemyId[]).map((id, i) => spawnEnemy(w, id, w.behemoth.x + 120 + 30 * i, w.behemoth.y)));
    expect(bars()).toEqual([]);
    expect(made.some((o) => o.key.startsWith('gen_bars_'))).toBe(false);
  });

  it('are made for a unit above Gen 1, beside it and clear of its picture, riding as it rides; a regiment’s riflemen each carry them', async () => {
    const { units, bars, bodyOf } = await drawn((w) => [spawnEnemy(w, 'heavyTank', w.behemoth.x + 150, w.behemoth.y, 2), spawnEnemy(w, 'lightTank', w.behemoth.x + 150, w.behemoth.y + 60), spawnEnemy(w, 'infantryRegiment', w.behemoth.x + 220, w.behemoth.y, 3)]);
    const tank = units[0]!;
    expect(bars().map((o) => o.key).sort()).toEqual(['gen_bars_2', ...Array<string>(ENEMIES.infantryRegiment.regiment!.size).fill('gen_bars_3')].sort());
    const one = bars().find((o) => o.key === 'gen_bars_2')!;
    const body = bodyOf(tank);
    // Up and to the left of the tank on screen, past the round of its picture.
    expect(one.x).toBeLessThan(body.x);
    expect(one.y).toBeLessThan(body.y);
    expect(Math.hypot(one.x - body.x, one.y - body.y)).toBeGreaterThan(Math.max(body.width, body.height) / 2);
    expect(rides.get(one)).toBe(rides.get(body));
  });

  it('follow a generation set after the view is made, and go when the unit does', async () => {
    const { w, units, bars, frame } = await drawn((w) => [spawnEnemy(w, 'gunTruck', w.behemoth.x + 150, w.behemoth.y)]);
    expect(bars()).toEqual([]);
    toGen(units[0]!, 2);
    frame();
    expect(bars().map((o) => o.key)).toEqual(['gen_bars_2']);
    toGen(units[0]!, 3);
    frame();
    expect(bars().map((o) => o.key)).toEqual(['gen_bars_3']);
    units[0]!.alive = false;
    w.enemies = w.enemies.filter((e) => e.alive);
    frame();
    expect(bars()).toEqual([]);
  });

  it('are hidden while a masked unit is drawn as what it pretends to be, and shown once its cover is off', async () => {
    const { units, bars, frame } = await drawn((w) => {
      const car = spawnEnemy(w, 'trainAmbushCar', w.behemoth.x + 150, w.behemoth.y);
      toGen(car, 2);
      return [car];
    });
    expect(bars()).toHaveLength(1);
    expect(units[0]!.ai.mask?.masked).toBe(true);
    expect(bars()[0]!.visible).toBe(false);
    units[0]!.ai.mask!.masked = false;
    frame();
    expect(bars()[0]!.visible).toBe(true);
  });
});
