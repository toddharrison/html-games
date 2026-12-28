import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef, type EnemyId } from '../../src/content/enemies';
import type { MaterialId } from '../../src/content/terrain';
import { Effects } from '../../src/render/effects/effects';
import { EFFECTS, type EffectContext } from '../../src/render/effects/eventEffects';
import { capturePose, Interp } from '../../src/render/interp';
import { shownPictures } from './boot';
import { BOAT, ENEMY_ART, HOVER, type EnemyArt } from '../../src/render/oldPictures/placeholder';
import { DRAWN_AS_ANY } from '../../src/render/views/kindDraws';
import { UnitViews } from '../../src/render/views/unitViews';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import type { Tile } from '../../src/sim/terrain/tile';
import { createWorld, type World } from '../../src/sim/world';

/**
 * The patrol boat, drawn (SPEC §W4): its pictures painted by hand (old pictures, kept), its wake while under way, its
 * dimming under a bridge's deck, and its death: in deep water it goes down and leaves nothing, in
 * the shallows its wreck as a light vehicle's. The unit itself is the sim's (`ENEMIES.patrolBoat`);
 * nothing here needs it: a unit is made up from the hovercraft's definition under the boat's id.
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

const ID = 'patrolBoat' as EnemyId;
/** The boat's art, by its id (read loosely: the id is the sim's to add to `EnemyId`). */
const ART = (ENEMY_ART as Record<string, EnemyArt>)[ID]!;
/** A made-up boat: the hovercraft's definition under the boat's id, with the boat's block. */
const BOAT_DEF = { ...ENEMIES.hovercraft, id: ID, name: 'Patrol boat', boat: { draft: 'shallow' } } as unknown as EnemyDef;

const art = shownPictures();
const pixels = (key: string) => art.get(key)!.rgba;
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
const same = (a: string, b: string) => pixels(a).length === pixels(b).length && pixels(a).every((v, i) => v === pixels(b)[i]);

describe("the patrol boat's pictures", () => {
  it('are textures the boot makes, every one its art names', () => {
    const keys = [ART.body, ART.turret?.key, ART.wreck, ART.afloat?.way, ...(ART.afloat?.wake ?? [])];
    expect(keys).toEqual(['boat_body', 'boat_turret', 'boat_wreck', 'boat_way', 'boat_wake_a', 'boat_wake_b']);
    for (const key of keys) expect(art.has(key!), key!).toBe(true);
    expect(ART.turret).toEqual({ key: 'boat_turret', pivotX: BOAT.pivotX, w: BOAT.turret.w });
    expect(art.get('boat_turret')!.w).toBe(BOAT.turret.w);
  });

  it("are at the hovercraft's scale, and are neither the hovercraft's nor the light tank's", () => {
    for (const key of ['boat_body', 'boat_way', 'boat_wreck']) expect([art.get(key)!.w, art.get(key)!.h], key).toEqual([HOVER.body.w, HOVER.body.h]);
    expect(measure('boat_body').painted).toBeGreaterThan(0.5 * measure('hover_body').painted);
    expect(same('boat_body', 'hover_body')).toBe(false);
    expect(same('boat_body', 'lt_body')).toBe(false);
    expect(same('boat_turret', 'hover_turret')).toBe(false);
    // Slender: a hull 7 across in the hovercraft's 11, the bow a point.
    expect(measure('boat_body').painted).toBeLessThan(0.8 * measure('hover_body').painted);
  });

  it('under way is the hull at rest with a bow wave added, and its wake has two frames that differ', () => {
    const [rest, way] = [pixels('boat_body'), pixels('boat_way')];
    for (let i = 0; i < rest.length; i += 4) if (rest[i + 3]) expect([...way.slice(i, i + 4)]).toEqual([...rest.slice(i, i + 4)]);
    expect(measure('boat_way').painted).toBeGreaterThan(measure('boat_body').painted);
    expect(same(BOAT.wake.frames[0]!, BOAT.wake.frames[1]!)).toBe(false);
    for (const key of BOAT.wake.frames) expect([art.get(key)!.w, art.get(key)!.h]).toEqual([BOAT.wake.w, BOAT.wake.h]);
  });

  it('its wreck lies lower (its stern awash: less of it shows) and darker, as other wrecks are', () => {
    expect(measure('boat_wreck').painted).toBeLessThan(measure('boat_body').painted);
    expect(measure('boat_wreck').light).toBeLessThan(measure('boat_body').light);
    expect(measure('lt_wreck').light).toBeLessThan(measure('lt_body').light);
  });

  it('the boat kind draws as any unit does, by its art', () => {
    expect((DRAWN_AS_ANY as Record<string, string>).boat).toMatch(/EnemyArt\.afloat/);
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
/** The last argument of a picture's last call of `name`. */
const last = (o: Noted, name: string) => o.calls.filter((c) => c.startsWith(`${name}(`)).at(-1);

describe('the boat as the units view draws it', () => {
  function field(): { w: World; e: Enemy } {
    const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
    w.encounter.off = true;
    w.enemies = [];
    const e = spawnEnemy(w, 'hovercraft', w.behemoth.x + 140, w.behemoth.y + 40);
    e.def = BOAT_DEF;
    return { w, e };
  }
  function frame(views: UnitViews, w: World, ip: Interp, dt = 1 / 60) {
    for (const e of w.enemies) capturePose(ip, e, e.turret);
    views.update(w, ip, dt, w.frame.left - 64);
  }

  it('shows its bow wave and its wake only while under way, the wake churning as it goes', () => {
    const { w, e } = field();
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    e.vx = e.vy = 0;
    frame(views, w, ip);
    const body = scene.made.find((o) => o.key === 'boat_body')!;
    const wake = scene.made.find((o) => o.key === BOAT.wake.frames[0])!;
    expect(wake.calls[0]).toBe('setOrigin(1, 0.5)');
    expect(last(body, 'setTexture')).toBe('setTexture(boat_body)');
    expect(last(wake, 'setVisible')).toBe('setVisible(false)');
    // Under way at 40 a second: the bow wave, and the wake shown; its frame steps every `stride` units.
    e.vx = 40;
    const seen = new Set<string>();
    for (let f = 0; f < 30; f++) {
      frame(views, w, ip);
      seen.add(last(wake, 'setTexture')!);
    }
    expect(last(body, 'setTexture')).toBe('setTexture(boat_way)');
    expect(last(wake, 'setVisible')).toBe('setVisible(true)');
    expect([...seen].sort()).toEqual(BOAT.wake.frames.map((k) => `setTexture(${k})`));
    // Stopped again: neither.
    e.vx = 0;
    frame(views, w, ip);
    expect(last(body, 'setTexture')).toBe('setTexture(boat_body)');
    expect(last(wake, 'setVisible')).toBe('setVisible(false)');
  });

  it("is dimmed under a bridge's deck, and whole on open water", () => {
    const { w, e } = field();
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    e.vx = 40;
    const open = vi.spyOn(w.terrain, 'tileAt').mockReturnValue({ mat: 'water', state: 'intact', hp: 1, variant: 0 } as Tile);
    frame(views, w, ip);
    const body = scene.made.find((o) => o.key === 'boat_body')!;
    const turret = scene.made.find((o) => o.key === 'boat_turret')!;
    const wake = scene.made.find((o) => o.key === BOAT.wake.frames[0])!;
    for (const o of [body, turret, wake]) expect(last(o, 'setAlpha')).toBe('setAlpha(1)');
    open.mockReturnValue({ mat: 'bridge', under: 'water', state: 'intact', hp: 1, variant: 0 } as Tile);
    frame(views, w, ip);
    for (const o of [body, turret, wake]) expect(last(o, 'setAlpha')).toBe('setAlpha(0.45)');
  });

  it('draws any other unit as before, and makes it no wake', () => {
    const { w, e } = field();
    e.def = ENEMIES.hovercraft;
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const spy = vi.spyOn(w.terrain, 'tileAt');
    e.vx = 40;
    frame(views, w, new Interp());
    expect(scene.made.map((o) => o.key)).toEqual(['hover_body', 'hover_turret', 'glint']);
    expect(spy).not.toHaveBeenCalled();
    expect(last(scene.made[0]!, 'setAlpha')).toBe('setAlpha(1)');
  });
});

describe("the boat's death", () => {
  afterEach(() => void vi.restoreAllMocks());

  /** The calls a unit's death makes on the scene's views, on a tile of `mat` (over `under`, a bridge's). */
  function down(enemy: EnemyId, mat: MaterialId, under?: MaterialId): string[] {
    const log: string[] = [];
    const view = (name: string, gives: Record<string, unknown> = {}) =>
      new Proxy({}, { get: (_t, p: string) => (...args: unknown[]) => (log.push(`${name}.${p}(${args.map((a) => (typeof a === 'number' ? Math.round(a * 1000) / 1000 : JSON.stringify(a))).join(', ')})`), gives[p]) });
    const tile = { mat, state: 'intact', hp: 1, variant: 0, ...(under ? { under } : {}) };
    const c = {
      world: { terrain: { tileAt: () => tile } },
      cam: { width: 1, zoom: 1, shake: (ms: number, i: number) => log.push(`cam.shake(${ms}, ${i})`) },
      fx: view('fx'),
      units: view('units', { enemyHeading: 0.7 }),
      wet: () => mat === 'water' || mat === 'shallows',
    } as unknown as EffectContext;
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    EFFECTS.enemyDestroyed({ type: 'enemyDestroyed', id: 2, enemy, x: 5, y: 6, cause: 'shot' }, c);
    return log;
  }
  const SANK = ['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'fx.sink("boat_wreck", 5, 6, 0.7)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)'];
  const WRECKED = ['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'units.addDecal("boat_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)'];

  it('in deep water, or under a bridge over it, goes down with a splash and leaves no wreck', () => {
    expect(down(ID, 'water')).toEqual(SANK);
    for (const deck of ['bridge', 'lightBridge', 'railBridge', 'footbridge'] as const) expect(down(ID, deck, 'water'), deck).toEqual(SANK);
  });

  it('in the shallows, or under a bridge over them, leaves its wreck as a light vehicle does', () => {
    expect(down(ID, 'shallows')).toEqual(WRECKED);
    expect(down(ID, 'bridge', 'shallows')).toEqual(WRECKED);
  });

  it('any other unit dies as before, in deep water too', () => {
    expect(down('hovercraft', 'water')).toEqual(['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'units.addDecal("hover_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
    expect(down('lightTank', 'ground')).toEqual(['units.addDecal("scorch", 5, 6, 3.142, 1.5)', 'units.enemyHeading(2)', 'units.addDecal("lt_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
  });

  it('going down, its hull lies among the wrecks and shrinks and fades away, bubbles breaking over it, and is gone', () => {
    const log: string[] = [];
    let done: (() => void) | undefined;
    const hull = new Proxy({}, { get: (_t, p: string) => (...args: unknown[]) => (log.push(`hull.${p}(${args.map((a) => Math.round(Number(a) * 1000) / 1000).join(', ')})`), hull) });
    const scene = {
      add: { image: (_x: number, _y: number, key: string) => (log.push(`image(${key})`), hull) },
      tweens: {
        add: (t: { scale: number; alpha: number; duration: number; onComplete: () => void }) => {
          log.push(`tween(scale ${t.scale}, alpha ${t.alpha}, ${t.duration} ms)`);
          done = t.onComplete;
        },
      },
      time: { delayedCall: (ms: number) => log.push(`bubbles at ${Math.round(ms)} ms`) },
    };
    Effects.prototype.sink.call({ scene, spray: { explode: () => log.push('spray') } } as never, 'boat_wreck', 5, 6, 0);
    expect(log).toEqual(['image(boat_wreck)', 'hull.setRotation(-1.571)', 'hull.setDepth(2)', 'tween(scale 0.7, alpha 0, 1400 ms)', 'bubbles at 350 ms', 'bubbles at 700 ms', 'bubbles at 1050 ms']);
    done!();
    expect(log.at(-1)).toBe('hull.destroy()');
  });
});
