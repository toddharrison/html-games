import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import type { MaterialId } from '../../src/content/terrain';
import { Effects } from '../../src/render/effects/effects';
import { EFFECTS, type EffectContext } from '../../src/render/effects/eventEffects';
import { capturePose, Interp } from '../../src/render/interp';
import { shownPictures } from './boot';
import { BOAT, ENEMY_ART, GUNBOAT, HT, SIEGE, type EnemyArt } from '../../src/render/oldPictures/placeholder';
import { UnitViews } from '../../src/render/views/unitViews';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { Tile } from '../../src/sim/terrain/tile';
import { createWorld, type World } from '../../src/sim/world';
import { viewAngle } from '../../src/viewTransform';

/**
 * The gunboat, drawn (SPEC §W4, the river's section 3): its pictures painted by hand (old pictures, kept), larger and
 * heavier than the patrol boat's and the heavy tank's; its wake while under way; its turret turned
 * as any unit's; its dimming under a bridge's deck; and its death, always in deep water: it goes
 * down, bigger and slower than the patrol boat, and leaves nothing. The unit itself is the sim's
 * (`ENEMIES.gunboat`); nothing here needs it: a unit is made up from the patrol boat's definition
 * under the gunboat's id, with a deep draft.
 */

// The boot's painters, the effects, and the views are Phaser code; nothing here draws.
vi.mock('phaser', () => ({
  default: {
    Textures: { CanvasTexture: class {} },
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Scene: class {},
    Cameras: { Scene2D: { Events: { FLASH_COMPLETE: 'cameraflashcomplete' } } },
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

const ID = 'gunboat' as EnemyId;
/** The gunboat's art, by its id (read loosely: the id is the sim's to add to `EnemyId`). */
const ART = (ENEMY_ART as Record<string, EnemyArt>)[ID]!;
/** A made-up gunboat: the patrol boat's definition under the gunboat's id, its size, and a deep draft. */
const GUNBOAT_DEF = { ...ENEMIES.patrolBoat, id: ID, name: 'Gunboat', radius: 10, targetClass: 'heavy', obstacle: 'medium', boat: { draft: 'deep', pace: 0.5 } } as unknown as EnemyDef;

const art = shownPictures();
const pixels = (key: string) => art.get(key)!.rgba;
const size = (key: string) => [art.get(key)!.w, art.get(key)!.h];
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
const same = (a: string, b: string) => pixels(a).length === pixels(b).length && pixels(a).every((v, i) => v === pixels(b)[i]);

describe("the gunboat's pictures", () => {
  it('are textures the boot makes, every one its art names', () => {
    const keys = [ART.body, ART.turret?.key, ART.wreck, ART.afloat?.way, ...(ART.afloat?.wake ?? [])];
    expect(keys).toEqual(['gunboat_body', 'gunboat_turret', 'gunboat_wreck', 'gunboat_way', 'gunboat_wake_a', 'gunboat_wake_b']);
    for (const key of keys) expect(art.has(key!), key!).toBe(true);
    expect(ART.turret).toEqual({ key: 'gunboat_turret', pivotX: GUNBOAT.pivotX, w: GUNBOAT.turret.w });
    expect(size('gunboat_turret')).toEqual([GUNBOAT.turret.w, GUNBOAT.turret.h]);
    expect(ART.afloat).toMatchObject({ stride: GUNBOAT.wake.stride, stern: GUNBOAT.body.w / 2 });
  });

  it("are larger than the heavy tank's and smaller than the siege tank's, longer than broad, and in the enemy's red", () => {
    for (const key of ['gunboat_body', 'gunboat_way', 'gunboat_wreck']) expect(size(key), key).toEqual([GUNBOAT.body.w, GUNBOAT.body.h]);
    const [w, h] = size('gunboat_body') as [number, number];
    expect(w).toBeGreaterThan(HT.body.w);
    expect(h).toBeGreaterThan(HT.body.h);
    expect(w).toBeLessThan(SIEGE.body.w);
    expect(h).toBeLessThan(SIEGE.body.h);
    expect(w).toBeGreaterThan(h);
    // Its middle is the frame's middle: odd on both sides, as the patrol boat's 15 by 11.
    expect([w % 2, h % 2]).toEqual([1, 1]);
    expect(measure('gunboat_body').painted).toBeGreaterThan(measure('ht_body').painted);
    expect(measure('gunboat_body').painted).toBeGreaterThan(2 * measure('boat_body').painted);
    expect(red('gunboat_body')).toBeGreaterThan(0.4 * measure('gunboat_body').painted);
    expect(red('gunboat_turret')).toBeGreaterThan(0);
  });

  it("are neither the patrol boat's nor a tank's, and its gun is a heavy one", () => {
    expect(same('gunboat_body', 'boat_body')).toBe(false);
    expect(same('gunboat_turret', 'boat_turret')).toBe(false);
    expect(same('gunboat_turret', 'ht_turret')).toBe(false);
    // A heavy gun: its turret as long as the heavy tank's and broader, far heavier than the patrol boat's ring mount.
    expect(GUNBOAT.turret.w).toBeGreaterThanOrEqual(HT.turret.w);
    expect(GUNBOAT.turret.h).toBeGreaterThan(HT.turret.h);
    expect(measure('gunboat_turret').painted).toBeGreaterThan(measure('ht_turret').painted);
    expect(measure('gunboat_turret').painted).toBeGreaterThan(3 * measure('boat_turret').painted);
  });

  it("under way is the hull at rest with a bow wave added; its wake has two frames that differ, broader than the patrol boat's", () => {
    const [rest, way] = [pixels('gunboat_body'), pixels('gunboat_way')];
    for (let i = 0; i < rest.length; i += 4) if (rest[i + 3]) expect([...way.slice(i, i + 4)]).toEqual([...rest.slice(i, i + 4)]);
    expect(measure('gunboat_way').painted).toBeGreaterThan(measure('gunboat_body').painted);
    const [a, b] = GUNBOAT.wake.frames;
    expect(same(a!, b!)).toBe(false);
    for (const key of GUNBOAT.wake.frames) {
      expect(size(key)).toEqual([GUNBOAT.wake.w, GUNBOAT.wake.h]);
      expect(BOAT.wake.frames).not.toContain(key);
      expect(measure(key).painted).toBeGreaterThan(measure(BOAT.wake.frames[0]!).painted);
    }
    // Heavier and slower: a frame for more of the way than the patrol boat's.
    expect(GUNBOAT.wake.stride).toBeGreaterThan(BOAT.wake.stride);
  });

  it('its wreck lies lower and darker, as other wrecks are', () => {
    expect(measure('gunboat_wreck').painted).toBeLessThan(measure('gunboat_body').painted);
    expect(measure('gunboat_wreck').light).toBeLessThan(measure('gunboat_body').light);
  });

  it("goes down bigger and slower than the patrol boat; the patrol boat's own is as it was", () => {
    expect(ART.afloat?.sink).toBeGreaterThan(1);
    expect(ENEMY_ART.patrolBoat.afloat?.sink).toBeUndefined();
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
/** The last call of `name` a picture had. */
const last = (o: Noted, name: string) => o.calls.filter((c) => c.startsWith(`${name}(`)).at(-1);

describe('the gunboat as the units view draws it', () => {
  function field(): { w: World; e: Enemy } {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    const e = spawnEnemy(w, 'hovercraft', w.behemoth.x + 140, w.behemoth.y + 40);
    e.def = GUNBOAT_DEF;
    return { w, e };
  }
  function frame(views: UnitViews, w: World, ip: Interp, dt = 1 / 60) {
    for (const e of w.enemies) capturePose(ip, e, e.turret);
    views.update(w, ip, dt, w.frame.left - 64);
  }

  it("shows its bow wave and its own wake only while under way, the wake's frames stepping as it goes", () => {
    const { w, e } = field();
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    e.vx = e.vy = 0;
    frame(views, w, ip);
    const body = scene.made.find((o) => o.key === 'gunboat_body')!;
    const wake = scene.made.find((o) => o.key === GUNBOAT.wake.frames[0])!;
    expect(scene.made.some((o) => o.key.startsWith('boat_'))).toBe(false);
    expect(last(body, 'setTexture')).toBe('setTexture(gunboat_body)');
    expect(last(wake, 'setVisible')).toBe('setVisible(false)');
    // Under way at 20 a second (slower than the patrol boat): the bow wave, and the wake shown.
    e.vx = 20;
    const seen = new Set<string>();
    for (let f = 0; f < 60; f++) {
      frame(views, w, ip);
      seen.add(last(wake, 'setTexture')!);
    }
    expect(last(body, 'setTexture')).toBe('setTexture(gunboat_way)');
    expect(last(wake, 'setVisible')).toBe('setVisible(true)');
    expect([...seen].sort()).toEqual(GUNBOAT.wake.frames.map((k) => `setTexture(${k})`));
    e.vx = 0;
    frame(views, w, ip);
    expect(last(body, 'setTexture')).toBe('setTexture(gunboat_body)');
    expect(last(wake, 'setVisible')).toBe('setVisible(false)');
  });

  it('turns its turret to its gun, apart from its hull, as any unit does', () => {
    const { w, e } = field();
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    e.heading = 0.3;
    e.turret = 1.9;
    frame(views, w, ip);
    frame(views, w, ip);
    const body = scene.made.find((o) => o.key === 'gunboat_body')!;
    const turret = scene.made.find((o) => o.key === 'gunboat_turret')!;
    expect(turret.calls[0]).toBe(`setOrigin(${GUNBOAT.pivotX / GUNBOAT.turret.w}, 0.5)`);
    expect(last(body, 'setRotation')).toBe(`setRotation(${viewAngle(0.3)})`);
    expect(last(turret, 'setRotation')).toBe(`setRotation(${viewAngle(1.9)})`);
  });

  it("is dimmed under a bridge's deck, and whole on open water", () => {
    const { w, e } = field();
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    e.vx = 20;
    const open = vi.spyOn(w.terrain, 'tileAt').mockReturnValue({ mat: 'water', state: 'intact', hp: 1, variant: 0 } as Tile);
    frame(views, w, ip);
    const parts = ['gunboat_body', 'gunboat_turret', GUNBOAT.wake.frames[0]].map((k) => scene.made.find((o) => o.key === k)!);
    for (const o of parts) expect(last(o, 'setAlpha')).toBe('setAlpha(1)');
    for (const deck of ['bridge', 'lightBridge'] as const) {
      open.mockReturnValue({ mat: deck, under: 'water', state: 'intact', hp: 1, variant: 0 } as Tile);
      frame(views, w, ip);
      for (const o of parts) expect(last(o, 'setAlpha'), deck).toBe('setAlpha(0.45)');
    }
  });
});

describe("the gunboat's death", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** The calls a unit's death makes on the scene's views, on a tile of `mat` (over `under`, a bridge's; `sunk`, a fallen span's). */
  function down(enemy: EnemyId, mat: MaterialId, opts: { under?: MaterialId; sunk?: MaterialId; type?: 'enemyDestroyed' | 'enemyBurned' } = {}): string[] {
    const log: string[] = [];
    const view = (name: string, gives: Record<string, unknown> = {}) =>
      new Proxy({}, { get: (_t, p: string) => (...args: unknown[]) => (log.push(`${name}.${p}(${args.map((a) => (typeof a === 'number' ? Math.round(a * 1000) / 1000 : JSON.stringify(a))).join(', ')})`), gives[p]) });
    const tile = { mat, state: 'intact', hp: 1, variant: 0, ...(opts.under ? { under: opts.under } : {}), ...(opts.sunk ? { sunk: opts.sunk } : {}) };
    const c = {
      world: { terrain: { tileAt: () => tile } },
      cam: { width: 1, zoom: 1, shake: (ms: number, i: number) => log.push(`cam.shake(${ms}, ${i})`) },
      fx: view('fx'),
      units: view('units', { enemyHeading: 0.7 }),
      wet: () => mat === 'water' || mat === 'shallows',
    } as unknown as EffectContext;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    const type = opts.type ?? 'enemyDestroyed';
    if (type === 'enemyDestroyed') EFFECTS.enemyDestroyed({ type, id: 2, enemy, x: 5, y: 6, cause: 'shot' }, c);
    else EFFECTS.enemyBurned({ type, id: 2, enemy, x: 5, y: 6 } as never, c);
    return log;
  }
  const S = ART.afloat!.sink!;
  const SANK = [`fx.splash(5, 6, ${24 * S})`, 'units.enemyHeading(2)', `fx.sink("gunboat_wreck", 5, 6, 0.7, ${S})`, 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)'];

  it('in open water, under a bridge over it, or on a fallen span, goes down with a big splash and leaves no wreck', () => {
    expect(down(ID, 'water')).toEqual(SANK);
    for (const deck of ['bridge', 'lightBridge', 'railBridge', 'footbridge'] as const) expect(down(ID, deck, { under: 'water' }), deck).toEqual(SANK);
    for (const sunk of ['bridge', 'lightBridge'] as const) expect(down(ID, 'water', { sunk }), sunk).toEqual(SANK);
    expect(down(ID, 'water', { type: 'enemyBurned' })).toEqual(SANK);
    for (const line of down(ID, 'water')) expect(line).not.toMatch(/addDecal/);
  });

  it("the patrol boat's death and any other unit's are as they were", () => {
    expect(down('patrolBoat', 'water')).toEqual(['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'fx.sink("boat_wreck", 5, 6, 0.7)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
    expect(down('patrolBoat', 'shallows')).toEqual(['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'units.addDecal("boat_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
    expect(down('hovercraft', 'water')).toEqual(['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'units.addDecal("hover_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
    expect(down('heavyTank', 'ground')).toEqual(['units.addDecal("scorch", 5, 6, 3.142, 1.5)', 'units.enemyHeading(2)', 'units.addDecal("ht_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
  });

  it("going down takes longer, with more bubbles, by its size; the patrol boat's as it was", () => {
    const sink = (size?: number) => {
      const log: string[] = [];
      const hull = new Proxy({}, { get: () => () => hull });
      const scene = {
        add: { image: () => hull },
        tweens: { add: (t: { scale: number; alpha: number; duration: number }) => log.push(`tween(scale ${t.scale}, alpha ${t.alpha}, ${t.duration} ms)`) },
        time: { delayedCall: (ms: number) => log.push(`bubbles at ${Math.round(ms)} ms`) },
      };
      Effects.prototype.sink.call({ scene, spray: { explode: () => undefined } } as never, 'gunboat_wreck', 5, 6, 0, size);
      return log;
    };
    expect(sink()).toEqual(['tween(scale 0.7, alpha 0, 1400 ms)', 'bubbles at 350 ms', 'bubbles at 700 ms', 'bubbles at 1050 ms']);
    expect(sink(1)).toEqual(sink());
    const big = sink(S);
    expect(big[0]).toBe(`tween(scale 0.7, alpha 0, ${1400 * S} ms)`);
    expect(big.length - 1).toBe(Math.round(3 * S));
  });
});
