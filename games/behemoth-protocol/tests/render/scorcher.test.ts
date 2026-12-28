import { describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import { Effects } from '../../src/render/effects/effects';
import { FlameLayer } from '../../src/render/effects/flameLayer';
import { capturePose, Interp } from '../../src/render/interp';
import { shownPictures } from './boot';
import { ENEMY_ART, GUN_TRUCK, JEEP, SCORCHER, TRAIN_ART, type EnemyArt } from '../../src/render/oldPictures/placeholder';
import { hex, PAL } from '../../src/render/palette';
import { UnitViews } from '../../src/render/views/unitViews';
import { spawnEnemy } from '../../src/sim/enemies';
import { createWorld } from '../../src/sim/world';
import { viewAngle } from '../../src/viewTransform';

/**
 * The Scorcher, drawn (SPEC §7): a small open car with a fuel tank and a flame projector on a
 * swivel, a blue pilot light at its tip; its projector turned as any unit's turret; and its fuel
 * going up drawn as the game's fireballs are, in the blue flame's colours. The unit itself is the
 * sim's (`ENEMIES.scorcher`); nothing here needs it: a unit is made up from the gun truck's
 * definition under the Scorcher's id (the seam: its id, its size, one gun on its middle whose
 * muzzle is 5 ahead).
 */

// The boot's painters, the effects, and the views are Phaser code; nothing here draws.
vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {} },
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scene: class {},
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

const ID = 'scorcher' as EnemyId;
/** Its art, by its id (read loosely: the id is the sim's to add to `EnemyId`). */
const ART = (ENEMY_ART as Record<string, EnemyArt>)[ID]!;
/** `scorcherFlamer`'s muzzle, the sim's word (the seam): the nozzle's tip, ahead of the swivel. */
const MUZZLE = 5;
/** A made-up Scorcher: the gun truck's definition under its id and size. */
const SCORCHER_DEF = { ...ENEMIES.gunTruck, id: ID, name: 'Scorcher', radius: 5 } as unknown as EnemyDef;

const art = shownPictures();
const pixels = (key: string) => art.get(key)!.rgba;
const size = (key: string) => [art.get(key)!.w, art.get(key)!.h];
const same = (a: string, b: string) => size(a).join() === size(b).join() && pixels(a).every((v, i) => v === pixels(b)[i]);
/** The colour of a picture's pixel, as `#rrggbb` ('' where nothing is painted). */
const colourAt = (key: string, x: number, y: number) => {
  const [w] = size(key) as [number, number];
  const k = (y * w + x) * 4;
  const p = pixels(key);
  return p[k + 3] ? `#${[p[k]!, p[k + 1]!, p[k + 2]!].map((c) => c.toString(16).padStart(2, '0')).join('')}` : '';
};
/** Every pixel of a picture in one colour. */
const countOf = (key: string, colour: string) => {
  const [w, h] = size(key) as [number, number];
  let n = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (colourAt(key, x, y) === colour) n++;
  return n;
};

describe("the Scorcher's pictures", () => {
  it('are textures the boot makes, at their sizes, every one its art names: one gun, on its middle, no extra turrets', () => {
    expect([ART.body, ART.wreck]).toEqual(['scorcher_body', 'scorcher_wreck']);
    expect(ART.turret).toEqual({ key: 'scorcher_gun', pivotX: SCORCHER.gun.pivotX, w: SCORCHER.gun.w });
    expect(ART.extra).toBeUndefined();
    for (const key of ['scorcher_body', 'scorcher_wreck']) expect(size(key), key).toEqual([SCORCHER.body.w, SCORCHER.body.h]);
    expect(size('scorcher_gun')).toEqual([SCORCHER.gun.w, SCORCHER.gun.h]);
  });

  it("are about the gun truck's size, smaller than the command jeep's, and no other unit's", () => {
    const [w, h] = size('scorcher_body') as [number, number];
    expect(Math.abs(w - GUN_TRUCK.body.w)).toBeLessThanOrEqual(1);
    expect(h).toBe(GUN_TRUCK.body.h);
    expect(w * h).toBeLessThan(JEEP.w * JEEP.h);
    for (const key of ['scorcher_body', 'scorcher_wreck', 'scorcher_gun']) for (const other of art.keys()) if (other !== key) expect(same(key, other), `${key} is ${other}`).toBe(false);
  });

  it('carry its fuel tank in the warning yellow, and its pilot light at the nozzle’s tip, the engines’ flamer’s blue', () => {
    expect(countOf('scorcher_body', PAL.warn)).toBeGreaterThan(0);
    const { w, h, pivotX } = SCORCHER.gun;
    // The nozzle's last pixel, its middle at the muzzle, is the pilot light, and the only one.
    expect(w - 0.5 - pivotX).toBe(MUZZLE);
    expect(colourAt('scorcher_gun', w - 1, Math.floor(h / 2))).toBe(PAL.torchHot);
    expect(countOf('scorcher_gun', PAL.torchHot)).toBe(1);
    expect(colourAt('train_flamer', TRAIN_ART.flamer.w - 1, Math.floor(TRAIN_ART.flamer.h / 2))).toBe(PAL.torchHot);
    // Burnt out: no tank, no pilot light.
    expect(countOf('scorcher_wreck', PAL.warn)).toBe(0);
    expect(countOf('scorcher_wreck', PAL.ember)).toBeGreaterThan(0);
  });
});

/** A picture in the scene that notes every call made on it. */
interface Noted {
  key: string;
  calls: string[];
  [method: string]: unknown;
}
function sceneOf() {
  const made: Noted[] = [];
  const image = (_x: number, _y: number, key: string): Noted => {
    const o: Noted = { key, calls: [] };
    for (const name of ['setDepth', 'setOrigin', 'setRotation', 'setTexture', 'setPosition', 'setScale', 'setTint', 'setTintMode', 'clearTint', 'setAlpha', 'setVisible', 'setBlendMode', 'destroy']) {
      o[name] = (...args: unknown[]) => (o.calls.push(`${name}(${args.join(', ')})`), o);
    }
    made.push(o);
    return o;
  };
  return { made, add: { image } };
}
const last = (o: Noted, name: string) => o.calls.filter((c) => c.startsWith(`${name}(`)).at(-1);

describe('the Scorcher as the units view draws it', () => {
  it('turns its projector to its gun, apart from its car, as any unit does', () => {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    const e = spawnEnemy(w, 'gunTruck', w.behemoth.x + 140, w.behemoth.y + 40);
    e.def = SCORCHER_DEF;
    e.heading = 0.3;
    e.turret = 1.9;
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    for (let f = 0; f < 2; f++) {
      capturePose(ip, e, e.turret);
      views.update(w, ip, 1 / 60, w.frame.left - 64);
    }
    const body = scene.made.find((o) => o.key === 'scorcher_body')!;
    const gun = scene.made.find((o) => o.key === 'scorcher_gun')!;
    expect(scene.made.some((o) => o.key.startsWith('guntruck_'))).toBe(false);
    expect(gun.calls[0]).toBe(`setOrigin(${SCORCHER.gun.pivotX / SCORCHER.gun.w}, 0.5)`);
    expect(last(body, 'setRotation')).toBe(`setRotation(${viewAngle(0.3)})`);
    expect(last(gun, 'setRotation')).toBe(`setRotation(${viewAngle(1.9)})`);
  });
});

describe("the Scorcher's fuel going up", () => {
  /** The calls a fireball makes on the flame layer, the emitters, and the scene, as text. */
  function fireball(...args: [number, number, number, boolean?]): string[] {
    const log: string[] = [];
    const noted = (name: string): unknown => new Proxy({}, { get: (_t, p: string) => (...a: unknown[]) => (log.push(`${name}.${p}(${a.join(', ')})`), noted(name)) });
    const self = { flames: noted('flames'), fire: noted('fire'), hotFire: noted('hotFire'), debris: noted('debris'), sparkBurst: noted('sparks'), embers: noted('embers'), scene: { add: noted('add'), tweens: { add: () => undefined } } };
    Effects.prototype.fireball.call(self as never, ...args);
    return log.filter((l) => !l.startsWith('add.set') && !l.includes('.set'));
  }

  it('is the fireball in the blue flame: its ball in the flame layer’s hot field, its burning fragments and its flash blue; debris, sparks, and embers as any', () => {
    const hot = fireball(5, 6, 12, true);
    const plain = fireball(5, 6, 12);
    expect(hot.find((l) => l.startsWith('flames.burst'))).toBe(`flames.burst(5, 6, ${12 * 0.8}, 0.55, true)`);
    expect(plain.find((l) => l.startsWith('flames.burst'))).toBe(`flames.burst(5, 6, ${12 * 0.8}, 0.55, false)`);
    // The burning fragments from the blue emitter, and none from the orange.
    expect(hot.some((l) => l.startsWith('hotFire.explode('))).toBe(true);
    expect(hot.some((l) => l.startsWith('fire.explode('))).toBe(false);
    expect(plain.some((l) => l.startsWith('hotFire.'))).toBe(false);
    expect(hot.find((l) => l.startsWith('add.circle'))).toContain(`, 12, ${hex(PAL.torchHot)}, 0.35)`);
    expect(plain.find((l) => l.startsWith('add.circle'))).toContain(`, 12, ${hex(PAL.ember)}, 0.35)`);
    // The rest the same, call for call.
    const rest = (log: string[]) => log.filter((l) => !/^(flames\.burst|hotFire\.|fire\.|add\.circle)/.test(l));
    expect(rest(hot)).toEqual(rest(plain));
  });

  it('feeds the flame layer’s hot field for its whole life, and a fireball without it the ordinary one, with the same draws', () => {
    const fed = (hot?: boolean) => {
      const spots: boolean[] = [];
      const layer = { bursts: [] as unknown[], spot: (_x: number, _y: number, _r: number, _heat: number, h = false) => spots.push(h), smoke: () => undefined };
      FlameLayer.prototype.burst.call(layer as never, 5, 6, 9.6, 0.55, ...(hot === undefined ? [] : [hot]));
      const rolls = vi.spyOn(Math, 'random');
      for (let f = 0; f < 40; f++) (FlameLayer.prototype as unknown as { stepBursts(dt: number): void }).stepBursts.call(layer, 1 / 60);
      const n = rolls.mock.calls.length;
      rolls.mockRestore();
      return { spots, rolls: n, left: layer.bursts.length };
    };
    const hot = fed(true);
    const plain = fed();
    expect(hot.spots.length).toBeGreaterThan(20);
    expect(hot.spots.every((h) => h)).toBe(true);
    expect(plain.spots.every((h) => !h)).toBe(true);
    expect(fed(false)).toEqual(plain);
    expect([hot.spots.length, hot.rolls, hot.left]).toEqual([plain.spots.length, plain.rolls, 0]);
  });
});
