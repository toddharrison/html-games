import { describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId, type EnemyTurretDef } from '../../src/content/enemies';
import { WEAPONS } from '../../src/content/weapons';
import { capturePose, Interp } from '../../src/render/interp';
import { shownPictures } from './boot';
import { ENEMY_ART, HEDGEHOG, HT, SIEGE, type EnemyArt } from '../../src/render/oldPictures/placeholder';
import { PAL } from '../../src/render/palette';
import { UnitViews } from '../../src/render/views/unitViews';
import { gunPivot, spawnEnemy } from '../../src/sim/enemies';
import type { TurretGun } from '../../src/sim/entities';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { createWorld, stepWorld } from '../../src/sim/world';
import { viewAngle, viewX, viewY } from '../../src/viewTransform';
import { hush } from '../sim/hush';

/**
 * The Hedgehog, drawn (SPEC §7): a low, wide tracked hull with no main gun and eight small mounts
 * round its rim, twin guns and autocannons by turns, each turned to its own target. The unit itself
 * is the sim's (`ENEMIES.hedgehog`); nothing here needs it: a unit is made up from the siege tank's
 * definition under the Hedgehog's id, with the eight mounts the sim gives it (the seam between the
 * two: its id, its size, the mounts' order, pivots, and weapons).
 */

// The boot's painters and the views are Phaser code; nothing here draws.
vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {} },
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scene: class {},
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

const ID = 'hedgehog' as EnemyId;
/** Its art, by its id (read loosely: the id is the sim's to add to `EnemyId`). */
const ART = (ENEMY_ART as Record<string, EnemyArt>)[ID]!;
/** The sim's word on its mounts, in order (the seam): where each stands in hull space and its weapon. */
const SEAM = [
  { x: 9, y: 0, weapon: 'truckGun' },
  { x: 6.5, y: 6.5, weapon: 'apcAutocannon' },
  { x: 0, y: 9, weapon: 'truckGun' },
  { x: -6.5, y: 6.5, weapon: 'apcAutocannon' },
  { x: -9, y: 0, weapon: 'truckGun' },
  { x: -6.5, y: -6.5, weapon: 'apcAutocannon' },
  { x: 0, y: -9, weapon: 'truckGun' },
  { x: 6.5, y: -6.5, weapon: 'apcAutocannon' },
] as const;
const GUN = { truckGun: 'twin', apcAutocannon: 'auto' } as const;
/** A made-up Hedgehog: the siege tank's definition under its id and size, no main gun, its eight mounts. */
const HEDGEHOG_DEF = {
  ...ENEMIES.siegeTank,
  id: ID,
  name: 'Hedgehog',
  radius: 12,
  targetClass: 'heavy',
  weapon: null,
  turrets: SEAM.map((m): EnemyTurretDef => ({ ...ENEMIES.siegeTank.turrets![0]!, weapon: m.weapon, pivot: { x: m.x, y: m.y } })),
} as unknown as EnemyDef;

const art = shownPictures();
const pixels = (key: string) => art.get(key)!.rgba;
const size = (key: string) => [art.get(key)!.w, art.get(key)!.h];
const same = (a: string, b: string) => size(a).join() === size(b).join() && pixels(a).every((v, i) => v === pixels(b)[i]);
/** How many pixels are painted, and their mean brightness. */
function measure(key: string): { painted: number; light: number } {
  const p = pixels(key);
  let painted = 0;
  let sum = 0;
  for (let i = 0; i < p.length; i += 4) {
    if (!p[i + 3]) continue;
    painted++;
    sum += (p[i]! + p[i + 1]! + p[i + 2]!) / 3;
  }
  return { painted, light: sum / painted };
}
/** How many of a picture's painted pixels are the enemy's red (red well over green and blue). */
function red(key: string): number {
  const p = pixels(key);
  let n = 0;
  for (let i = 0; i < p.length; i += 4) if (p[i + 3] && p[i]! > p[i + 1]! + 40 && p[i]! > p[i + 2]! + 40) n++;
  return n;
}
/** The columns of a mount's picture with a pixel painted in a given row. */
const paintedIn = (key: string, row: number) => {
  const [w] = size(key) as [number, number];
  return Array.from({ length: w }, (_, x) => x).filter((x) => pixels(key)[(row * w + x) * 4 + 3]! > 0);
};

describe("the Hedgehog's pictures", () => {
  it('are textures the boot makes, at their sizes, every one its art names: no main gun, the eight mounts in the sim’s order, a twin gun’s or an autocannon’s by its weapon', () => {
    expect([ART.body, ART.wreck]).toEqual(['hedgehog_body', 'hedgehog_wreck']);
    expect(ART.turret).toBeNull();
    expect(HEDGEHOG.mounts.map((m) => ({ x: m.x, y: m.y }))).toEqual(SEAM.map((m) => ({ x: m.x, y: m.y })));
    expect(ART.extra).toEqual(SEAM.map((m) => ({ key: `hedgehog_${GUN[m.weapon]}`, pivotX: HEDGEHOG[GUN[m.weapon]].pivotX, w: HEDGEHOG[GUN[m.weapon]].w })));
    for (const key of ['hedgehog_body', 'hedgehog_wreck']) expect(size(key), key).toEqual([HEDGEHOG.body.w, HEDGEHOG.body.h]);
    expect(size('hedgehog_twin')).toEqual([HEDGEHOG.twin.w, HEDGEHOG.twin.h]);
    expect(size('hedgehog_auto')).toEqual([HEDGEHOG.auto.w, HEDGEHOG.auto.h]);
  });

  it("are low and wide: as broad as long, bigger than the heavy tank's and no bigger than the siege tank's, its middle the frame's, in the enemy's red", () => {
    const [w, h] = size('hedgehog_body') as [number, number];
    expect(w).toBe(h);
    expect(w).toBeGreaterThan(HT.body.w);
    expect(h).toBeGreaterThan(HT.body.h);
    expect(w).toBeLessThanOrEqual(SIEGE.body.w);
    expect(h).toBeLessThanOrEqual(SIEGE.body.h);
    // Its radius of 12 is its half-width: its middle on a pixel corner, even on both sides.
    expect([w / 2, h / 2]).toEqual([12, 12]);
    expect(measure('hedgehog_body').painted).toBeGreaterThan(measure('ht_body').painted);
    expect(red('hedgehog_body')).toBeGreaterThan(0.4 * measure('hedgehog_body').painted);
    for (const key of ['hedgehog_twin', 'hedgehog_auto']) expect(red(key), key).toBeGreaterThan(0);
  });

  it("are no other unit's, and tell the twin gun from the autocannon: two short barrels, one longer with a brake, each to its weapon's muzzle", () => {
    const keys = ['hedgehog_body', 'hedgehog_wreck', 'hedgehog_twin', 'hedgehog_auto'];
    for (const key of keys) for (const other of art.keys()) if (other !== key) expect(same(key, other), `${key} is ${other}`).toBe(false);
    for (const [gun, weapon] of [['twin', 'truckGun'], ['auto', 'apcAutocannon']] as const) {
      const { w, pivotX } = HEDGEHOG[gun];
      // The muzzle (`WeaponDef.muzzle`) is the middle of the barrel's last pixel.
      expect(w - 0.5 - pivotX, gun).toBe(WEAPONS[weapon].muzzle);
    }
    // Past the mount (from x 5): the twin gun's two barrels on rows 1 and 3 with ground between; the autocannon's one on row 2, its brake round the muzzle.
    expect([1, 2, 3].map((row) => paintedIn('hedgehog_twin', row).filter((x) => x >= 5))).toEqual([[5, 6, 7], [], [5, 6, 7]]);
    expect([1, 2, 3].map((row) => paintedIn('hedgehog_auto', row).filter((x) => x >= 5))).toEqual([[8, 9], [5, 6, 7, 8, 9], [8, 9]]);
  });

  it('its wreck is the same hull burnt: as big, darker, no red left on it but its embers', () => {
    expect(measure('hedgehog_wreck').painted).toBe(measure('hedgehog_body').painted);
    expect(measure('hedgehog_wreck').light).toBeLessThan(measure('hedgehog_body').light);
    const ember = [1, 3, 5].map((i) => parseInt(PAL.ember.slice(i, i + 2), 16));
    const p = pixels('hedgehog_wreck');
    let embers = 0;
    for (let i = 0; i < p.length; i += 4) if (p[i] === ember[0] && p[i + 1] === ember[1] && p[i + 2] === ember[2]) embers++;
    expect(embers).toBeGreaterThan(0);
    expect(red('hedgehog_wreck')).toBe(embers);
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

describe('the Hedgehog as the units view draws it', () => {
  it('draws its hull, no main turret, and each of its eight mounts at its own pivot, turned to its own angle', () => {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    const e = spawnEnemy(w, 'siegeTank', w.behemoth.x + 140, w.behemoth.y + 40);
    e.def = HEDGEHOG_DEF;
    e.weapon = null;
    e.heading = 0.4;
    // Eight different angles, as eight mounts each laid on its own target.
    const angles = SEAM.map((_, i) => -2.9 + i * 0.77);
    e.guns = HEDGEHOG_DEF.turrets!.map((def, i): TurretGun => ({ ...e.guns[0]!, def, weapon: WEAPONS[def.weapon], turret: angles[i]! }));
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    for (let f = 0; f < 2; f++) {
      capturePose(ip, e, e.turret);
      views.update(w, ip, 1 / 60, w.frame.left - 64);
    }
    const body = scene.made.find((o) => o.key === 'hedgehog_body')!;
    expect(last(body, 'setRotation')).toBe(`setRotation(${viewAngle(0.4)})`);
    expect(scene.made.some((o) => o.key === 'siege_turret' || o.key === 'siege_aux')).toBe(false);
    const mounts = scene.made.filter((o) => o.key === 'hedgehog_twin' || o.key === 'hedgehog_auto');
    expect(mounts.map((o) => o.key)).toEqual(ART.extra!.map((t) => t.key));
    mounts.forEach((o, i) => {
      const t = ART.extra![i]!;
      const p = gunPivot(e, SEAM[i]!);
      expect(o.calls[0], `mount ${i}`).toBe(`setOrigin(${t.pivotX / t.w}, 0.5)`);
      expect(last(o, 'setPosition'), `mount ${i}`).toBe(`setPosition(${viewX(p.x, p.y)}, ${viewY(p.x)})`);
      expect(last(o, 'setRotation'), `mount ${i}`).toBe(`setRotation(${viewAngle(angles[i]!)})`);
      expect(last(o, 'setVisible'), `mount ${i}`).toBe('setVisible(true)');
    });
    expect(new Set(mounts.map((o) => last(o, 'setRotation'))).size).toBe(8);
  });
});

describe('the Hedgehog turning, as the units view draws it', () => {
  it('its body and its mounts at their pivots follow the sim\'s heading as it spins, step by step', () => {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    hush(w);
    const b = w.behemoth;
    // The real Hedgehog, held 70 off the hull's side, in reach of it, so it turns.
    const e = spawnEnemy(w, 'hedgehog', b.x, b.y + 70);
    e.hp = 1e6;
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    const headings = new Set<number>();
    for (let f = 0; f < 90; f++) {
      e.x = b.x;
      e.y = b.y + 70;
      stepWorld(w, { ...IDLE_COMMAND, aimX: b.x + 200, aimY: b.y });
      w.events.length = 0;
      capturePose(ip, e, e.turret);
      views.update(w, ip, 1 / 60, w.frame.left - 64);
      headings.add(e.heading);
      const body = scene.made.find((o) => o.key === 'hedgehog_body')!;
      expect(last(body, 'setRotation'), `frame ${f}`).toBe(`setRotation(${viewAngle(e.heading)})`);
      const mounts = scene.made.filter((o) => o.key === 'hedgehog_twin' || o.key === 'hedgehog_auto');
      mounts.forEach((o, i) => {
        const p = gunPivot(e, SEAM[i]!);
        expect(last(o, 'setPosition'), `frame ${f} mount ${i}`).toBe(`setPosition(${viewX(p.x, p.y)}, ${viewY(p.x)})`);
        expect(last(o, 'setRotation'), `frame ${f} mount ${i}`).toBe(`setRotation(${viewAngle(e.guns[i]!.turret)})`);
      });
    }
    expect(headings.size).toBeGreaterThan(60);
  });
});
