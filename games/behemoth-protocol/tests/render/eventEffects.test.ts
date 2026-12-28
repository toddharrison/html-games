import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHASSIS } from '../../src/content/chassis';
import { LIGHT } from '../../src/content/tuning';
import { WEAPONS, type DamageKind } from '../../src/content/weapons';
import { DRAWS_NOTHING, drawEvent, EFFECTS, type EffectContext } from '../../src/render/effects/eventEffects';
import { MONOLITH_BLAST } from '../../src/render/effects/effects';
import { applyHit, createBehemoth, mountPosition } from '../../src/sim/behemoth';
import { Rng } from '../../src/sim/rng';
import type { SimEvent } from '../../src/sim/events';
import eventsSource from '../../src/sim/events.ts?raw';

/**
 * What each sim event draws (render/effects/eventEffects.ts): the table and the draws-nothing list between
 * them, the calls a handler makes on the scene's views, in order, and how many times it rolls
 * `Math.random` (no picture can be pinned, so the count is what says a roll was not dropped or added).
 */

// The effects and the light's switch are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {}, Cameras: { Scene2D: { Events: { FLASH_COMPLETE: 'cameraflashcomplete' } } } } }));
// The light's quality is the page's; here each test says what it is.
const page = vi.hoisted(() => ({ light: 'off' }));
vi.mock('../../src/render/light/lightSwitch', async (original) => ({ ...(await original<typeof import('../../src/render/light/lightSwitch')>()), lightQuality: () => page.light }));

const c2 = CHASSIS.class2;
/** A Class II at (100, 50), heading 0: its magazine at (92, 50), its reactor at (81, 50). */
const hull = () => createBehemoth(c2, Object.fromEntries(Object.entries(c2.loadout).map(([slot, id]) => [slot, WEAPONS[id]])), 100, 50);

interface Setup {
  wet?: boolean;
  trailer?: boolean;
  /** Whether the Monolith's prow has been seen; left out, there is no Monolith. */
  seen?: boolean;
  hud?: boolean;
  light?: boolean;
  /** What the hull's view gives for a ring gun's muzzle. */
  muzzle?: { x: number; y: number; angle: number } | null;
}

/**
 * A stand-in for the scene's views: every call on one is written to `log` as text, in order, with
 * a function it was handed kept in `handed` (a getter for a later frame). The camera is 1 px wide
 * at zoom 1, so a shake's intensity reads as its game pixels.
 */
function stand(s: Setup = {}) {
  const log: string[] = [];
  const handed: (() => unknown)[] = [];
  const b = hull();
  // In tow at (60, 50): only its place is read here.
  if (s.trailer) Object.assign(b, { trailer: { x: 60, y: 50, heading: 0, def: { bays: [] } } });
  const show = (v: unknown): string => {
    if (typeof v === 'function') return (handed.push(v as () => unknown), 'fn');
    if (v === b) return 'hull';
    if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
    if (v && typeof v === 'object' && 'id' in v) return String(v.id);
    return v === undefined ? 'undefined' : JSON.stringify(v);
  };
  const view = (name: string, has: Record<string, unknown> = {}, gives: Record<string, unknown> = {}) =>
    new Proxy(has, {
      get: (t, p: string) => (p in t ? t[p] : (...args: unknown[]) => (log.push(`${name}.${p}(${args.map(show).join(', ')})`), gives[p])),
      set: (t, p: string, v) => (log.push(`${name}.${p} = ${show(v)}`), (t[p] = v), true),
    });
  const trailer = s.trailer ? view('trailer', { wreckKey: 'trailer_wreck', heading: 0.3 }) : null;
  const c = {
    world: { behemoth: b, terrain: { tileSize: 8, height: 160 }, enemies: [], drones: [] },
    cam: view('cam', { width: 1, zoom: 1, scrollY: -400, flashEffect: view('sheet', { alpha: 1 }) }),
    interp: {},
    fx: view('fx'),
    hull: view('hull', {}, { muzzle: s.muzzle ?? null, drawnMuzzle: { x: 21, y: 22, angle: 0.5 }, radomeAt: { x: 31, y: 32 } }),
    trailer,
    units: view('units', {}, { enemyHeading: 0.7, pdMuzzle: { x: 41, y: 42 } }),
    monolith: s.seen === undefined ? null : { seen: s.seen },
    lasers: view('lasers'),
    rails: view('rails'),
    pinned: view('pinned'),
    fires: view('fires'),
    salvage: view('salvage'),
    light: s.light ? { lights: view('lights') } : null,
    hud: s.hud === false ? null : view('hud'),
    wet: () => s.wet ?? false,
    boltSlot: null,
  } as unknown as EffectContext;
  return { c, log, handed, b };
}

/** The calls one event makes. */
function calls(ev: SimEvent, s: Setup = {}): string[] {
  const { c, log } = stand(s);
  drawEvent(ev, c);
  return log;
}

const at = { x: 5, y: 6 };
const scorch = (scale: number) => `units.addDecal("scorch", 5, 6, ${Math.round(Math.PI * 1000) / 1000}, ${scale})`;

// Every roll comes up a half: an angle is half a turn, and a scatter lands on its middle.
beforeEach(() => {
  page.light = 'off';
  vi.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => void vi.restoreAllMocks());

describe('the table and the draws-nothing list', () => {
  const types = [...new Set(Array.from(eventsSource.matchAll(/\{ type: '([a-zA-Z]+)'/g), (m) => m[1]!))].sort();

  it("cover the sim's event types between them, and no type is in both", () => {
    expect(types.length).toBeGreaterThan(90);
    expect([...Object.keys(EFFECTS), ...Object.keys(DRAWS_NOTHING)].sort()).toEqual(types);
    expect(Object.keys(EFFECTS).filter((type) => type in DRAWS_NOTHING)).toEqual([]);
  });

  it('every type that draws nothing says where it is read instead', () => {
    for (const [type, words] of Object.entries(DRAWS_NOTHING)) expect(words.trim().length, type).toBeGreaterThan(5);
  });

  it('a type that draws nothing calls nothing', () => {
    expect(calls({ type: 'lockOn', id: 1, x: 5, y: 6, time: 2 })).toEqual([]);
    expect(calls({ type: 'extracted' })).toEqual([]);
    expect(calls({ type: 'sighted', enemy: 'siegeTank', ...at })).toEqual([]);
    expect(calls({ type: 'objective', what: 'destroyed', enemy: 'hauler', ...at, done: true })).toEqual([]);
  });
});

describe('a shot', () => {
  const fire = (weapon: keyof typeof WEAPONS, owner: 'player' | 'enemy', slot?: string, s: Setup = {}) => calls({ type: 'fire', owner, weapon, ...at, angle: 0.3, ...(slot ? { slot } : {}) }, s);

  it("a main gun's flash is at its muzzle as the hull's view has it, with a jolt; at the event's place with no ring gun there", () => {
    expect(fire('heavyCannon', 'player', 'turret', { muzzle: { x: 11, y: 12, angle: 0.4 } })).toEqual(['hull.onFire("turret", "heavyCannon")', 'hull.muzzle(hull, "turret")', 'fx.muzzle(11, 12, 0.4, true)', 'cam.shake(80, 1)']);
    expect(fire('heavyCannon', 'player', 'turret')).toEqual(['hull.onFire("turret", "heavyCannon")', 'hull.muzzle(hull, "turret")', 'fx.muzzle(5, 6, 0.3, true)', 'cam.shake(80, 1)']);
    expect(fire('heavyCannon', 'player')).toEqual(['hull.onFire("", "heavyCannon")', 'fx.muzzle(5, 6, 0.3, true)', 'cam.shake(80, 1)']);
  });

  it('a lesser gun flashes small, a rifle pops, and an enemy gun tells the hull nothing', () => {
    expect(fire('autocannon', 'player', 'flankL')).toEqual(['hull.onFire("flankL", "autocannon")', 'fx.muzzle(5, 6, 0.3, false)']);
    expect(fire('lightTankGun', 'enemy')).toEqual(['fx.muzzle(5, 6, 0.3, false)']);
    expect(fire('rifle', 'enemy')).toEqual(['fx.riflePop(5, 6, 0.3)']);
  });

  it('a laser, a slug, and a bolt make no flash here: a main one jolts, a slug lights its barrel, a bolt leaves its slot for its arc', () => {
    expect(fire('heavyLaser', 'player', 'turret')).toEqual(['hull.onFire("turret", "heavyLaser")', 'cam.shake(50, 0.5)']);
    expect(fire('pulseLaser', 'player', 'pd')).toEqual(['hull.onFire("pd", "pulseLaser")']);
    expect(fire('railgun', 'player', 'turret')).toEqual(['hull.onFire("turret", "railgun")', 'cam.shake(120, 1.5)', 'rails.flash("turret", railgun)']);
    expect(fire('coilgun', 'player', 'spine')).toEqual(['hull.onFire("spine", "coilgun")', 'rails.flash("spine", coilgun)']);
    expect(fire('arcProjector', 'player', 'turret')).toEqual(['hull.onFire("turret", "arcProjector")', 'cam.shake(50, 0.5)']);
    expect(fire('towerLaser', 'enemy')).toEqual([]);
  });

  it('a flame and a pulse are drawn by their own events', () => {
    expect(fire('flamethrower', 'player', 'prow')).toEqual(['hull.onFire("prow", "flamethrower")']);
    expect(fire('empEmitter', 'player', 'prow')).toEqual(['hull.onFire("prow", "empEmitter")']);
    expect(fire('trainFlamer', 'enemy')).toEqual([]);
  });

  it('rockets and missiles leave in a puff of smoke; a ballistic missile and the BFR shake the ground', () => {
    expect(fire('rocketArtillery', 'player', 'spine')).toEqual(['hull.onFire("spine", "rocketArtillery")', 'fx.smokePuff(5, 6)']);
    expect(fire('jumpRocket', 'enemy')).toEqual(['fx.smokePuff(5, 6)']);
    expect(fire('missileRack', 'player', 'spine')).toEqual(['hull.onFire("spine", "missileRack")', 'fx.smokePuff(5, 6)']);
    expect(fire('ballisticMissile', 'player', 'spine')).toEqual(['hull.onFire("spine", "ballisticMissile")', 'fx.smokePuff(5, 6)', 'cam.shake(150, 1)']);
    expect(fire('bfr', 'player', 'bay0')).toEqual(['hull.onFire("bay0", "bfr")', 'fx.bfrLaunch(5, 6)', 'cam.shake(260, 3)']);
  });

  it("a bolt's arc starts at the barrel that fired it, as drawn each frame; with no fire before it, nowhere", () => {
    const { c, log, handed } = stand();
    drawEvent({ type: 'fire', owner: 'player', weapon: 'teslaCoil', ...at, angle: 0, slot: 'pd' }, c);
    expect(c.boltSlot).toBe('pd');
    drawEvent({ type: 'arc', weapon: 'teslaCoil', points: [at], hit: true }, c);
    expect(log).toEqual(['hull.onFire("pd", "teslaCoil")', 'pinned.bolt([{"x":5,"y":6}], false, true, fn)']);
    expect(handed[0]!()).toEqual({ x: 21, y: 22, angle: 0.5 });
    expect(log[2]).toBe('hull.drawnMuzzle(hull, "pd")');

    const bare = stand();
    drawEvent({ type: 'arc', weapon: 'arcProjector', points: [at], hit: false }, bare.c);
    expect(bare.log).toEqual(['pinned.bolt([{"x":5,"y":6}], true, false, fn)']);
    expect(bare.handed[0]!()).toBeNull();
  });

  it('point defense: a gun fires tracers, a laser a line from what fired it', () => {
    const shot = { type: 'intercept', x0: 1, y0: 2, x: 30, y: 4, hit: true } as const;
    expect(calls({ ...shot, weapon: 'pdGuns' })).toEqual(['fx.tracers(1, 2, 30, 4, true)']);
    expect(calls({ ...shot, weapon: 'convoyPd', hit: false })).toEqual(['fx.tracers(1, 2, 30, 4, false)']);
    // Nothing stands at (1, 2), so the line's root gives nothing.
    const far = stand();
    drawEvent({ ...shot, weapon: 'pdLaser' }, far.c);
    expect(far.log).toEqual(['pinned.pdLine({"x":30,"y":4}, true, fn, {"x":1,"y":2})']);
    expect(far.handed[0]!()).toBeNull();
    // From the hull's own mount: its muzzle as drawn.
    const own = stand();
    const mount = own.b.hardpoints.find((h) => h.slot.id === 'pd')!;
    mount.weapon = WEAPONS.pdLaser;
    const from = mountPosition(own.b, mount);
    drawEvent({ ...shot, weapon: 'pdLaser', x0: from.x, y0: from.y }, own.c);
    expect(own.handed[0]!()).toEqual({ x: 21, y: 22, angle: 0.5 });
    expect(own.log[1]).toBe('hull.drawnMuzzle(hull, "pd")');
  });

  it('the beams, jets, slugs, and pulses that have their own events', () => {
    expect(calls({ type: 'beam', weapon: 'beamLaser', x0: 1, y0: 2, x1: 3, y1: 4, hit: true, slot: 'spine' })[0]).toMatch(/^lasers\.pulse\("spine", beamLaser, \{"type":"beam"/);
    expect(calls({ type: 'flame', owner: 'player', ...at, angle: 1, reach: 40, cone: 0.2, slot: 'prow' })[0]).toMatch(/^fires\.jet\(\{"type":"flame"/);
    expect(calls({ type: 'rail', weapon: 'railgun', x0: 1, y0: 2, x1: 3, y1: 4, hits: [at] })).toEqual(['rails.wake(railgun, 1, 2, 3, 4)', 'fx.railHits([{"x":5,"y":6}], true)']);
    expect(calls({ type: 'rail', weapon: 'coilgun', x0: 1, y0: 2, x1: 3, y1: 4, hits: [] })[1]).toBe('fx.railHits([], false)');
    expect(calls({ type: 'emp', ...at, radius: 130, caught: 2, mines: 0 })).toEqual(['fx.empRing(5, 6, 130)', 'cam.shake(160, 2)']);
    expect(calls({ type: 'jammed', x0: 1, y0: 2, ...at })).toEqual(['fx.jam(1, 2, 5, 6, undefined)']);
    const own = stand();
    drawEvent({ type: 'jammed', x0: 1, y0: 2, ...at, own: true }, own.c);
    expect(own.log).toEqual(['fx.jam(1, 2, 5, 6, fn)']);
    expect(own.handed[0]!()).toEqual({ x: 31, y: 32 });
  });
});

describe('an explosion', () => {
  const blast = (radius: number, extra: { plasma?: boolean; fire?: boolean; huge?: true; hot?: true } = {}, s: Setup = {}) => calls({ type: 'explosion', ...at, radius, ...extra }, s);

  it('in a river only splashes, whatever it was', () => {
    for (const extra of [{}, { plasma: true }, { fire: true }, { huge: true as const }, { fire: true, hot: true as const }]) expect(blast(60, extra, { wet: true })).toEqual(['fx.splash(5, 6, 60)']);
  });

  it('on land: a blast and a scorch; from a ballistic missile up, the big one with a shake', () => {
    expect(blast(10)).toEqual(['fx.explosion(5, 6, 10)', scorch(1.5)]);
    expect(blast(39)).toEqual(['fx.explosion(5, 6, 39)', scorch(1.5)]);
    expect(blast(40)).toEqual(['fx.bigExplosion(5, 6)', 'fx.explosion(5, 6, 40)', 'cam.shake(400, 3)', scorch(1.5)]);
  });

  it('plasma bursts and a thermobaric round is a fireball, at any size', () => {
    expect(blast(60, { plasma: true })).toEqual(['fx.plasmaBurst(5, 6, 60)', scorch(1.5)]);
    expect(blast(60, { fire: true })).toEqual(['fx.fireball(5, 6, 60)', scorch(1.5)]);
  });

  it("a Scorcher's fuel going up (`hot`) is the same fireball in the blue flame's colours; a fireball without it as before", () => {
    expect(blast(12, { fire: true, hot: true })).toEqual(['fx.fireball(5, 6, 12, true)', scorch(1.5)]);
    expect(blast(12, { fire: true })).toEqual(['fx.fireball(5, 6, 12)', scorch(1.5)]);
  });

  it("the BFR's: its own blast, forty scorches (the first twelve close in and larger), the heaviest shake short of the reactor's", () => {
    const log = blast(90, { huge: true });
    expect(log[0]).toBe('fx.bfrBlast(5, 6, 90)');
    const marks = log.slice(1, 41);
    expect(marks.every((l) => l.startsWith('units.addDecal("scorch"'))).toBe(true);
    expect(marks.filter((l) => l.endsWith(', 1.5, 1.8)'))).toHaveLength(12);
    expect(marks.slice(12).every((l) => l.endsWith(', 1.5, 1)'))).toBe(true);
    expect(log.slice(41)).toEqual(['cam.shake(700, 8)', scorch(1.5)]);
  });
});

describe('a unit destroyed', () => {
  const down = (enemy: Extract<SimEvent, { type: 'enemyDestroyed' }>['enemy'], cause: 'shot' | 'crushed' = 'shot', s: Setup = {}) => calls({ type: 'enemyDestroyed', id: 2, enemy, ...at, cause }, s);

  it("a vehicle leaves a scorch and its wreck, lying as it faced, in a fireball; in a river a splash for the scorch", () => {
    expect(down('lightTank')).toEqual([scorch(1.5), 'units.enemyHeading(2)', 'units.addDecal("lt_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
    expect(down('lightTank', 'crushed').at(-1)).toBe('cam.shake(120, 1.5)');
    expect(down('heavyTank', 'shot', { wet: true })).toEqual(['fx.splash(5, 6, 24)', 'units.enemyHeading(2)', 'units.addDecal("ht_wreck", 5, 6, 0.7, 2)', 'fx.bigExplosion(5, 6)', 'cam.shake(120, 2.5)']);
  });

  it("a train's vehicle is a fireball alone: its wreck is the train view's", () => {
    expect(down('trainEngine')).toEqual(['fx.bigExplosion(5, 6)', 'cam.shake(140, 3)']);
    expect(down('trainBoxcar', 'crushed')).toEqual(['fx.bigExplosion(5, 6)', 'cam.shake(140, 2)']);
  });

  it('troops fall with a hit and a puff; a rifleman leaves his body, but not in a river', () => {
    expect(down('infantry')).toEqual(['fx.impact(5, 6)', 'fx.smokePuff(5, 6)']);
    expect(down('infantryRegiment')).toEqual(['fx.impact(5, 6)', 'fx.smokePuff(5, 6)', 'units.enemyHeading(2)', 'units.addDecal("rifle_down", 5, 6, 0.7, 1.6)']);
    expect(down('infantryRegiment', 'shot', { wet: true })).toEqual(['fx.impact(5, 6)', 'fx.smokePuff(5, 6)']);
    expect(calls({ type: 'riflemanDown', id: 2, ...at, cause: 'shot' })).toEqual(down('infantryRegiment'));
  });

  it("one a laser tower's beam killed goes up as any does", () => {
    expect(calls({ type: 'enemyBurned', id: 2, enemy: 'lightTank', ...at, cause: 'laser' })).toEqual(down('lightTank'));
    expect(calls({ type: 'enemyBurned', id: 2, enemy: 'infantry', ...at, cause: 'laser' })).toEqual(down('infantry'));
  });
});

describe('the ground', () => {
  // Tile (12, 5) of 8: its middle is (100, 44).
  const tile = (mat: Extract<SimEvent, { type: 'tileChanged' }>['mat'], state: Extract<SimEvent, { type: 'tileChanged' }>['state']) => calls({ type: 'tileChanged', col: 12, row: 5, state, mat });

  it('wood burns when destroyed and is flattened otherwise', () => {
    expect(tile('forest', 'destroyed')).toEqual(['fx.forestBurnt(100, 44)']);
    expect(tile('forest', 'flattened')).toEqual(['fx.forestFlattened(100, 44)']);
    expect(tile('hedgerow', 'damaged')).toEqual(['fx.forestFlattened(100, 44)']);
  });

  it('masonry, metal, and rock come down in a collapse once destroyed or flattened', () => {
    for (const mat of ['building', 'factory', 'rock'] as const) {
      expect(tile(mat, 'destroyed')).toEqual(['fx.buildingCollapse(100, 44)']);
      expect(tile(mat, 'flattened')).toEqual(['fx.buildingCollapse(100, 44)']);
      expect(tile(mat, 'damaged')).toEqual([]);
    }
  });

  it('thin ice breaks with a splash; a tile with no debris, and a bridge span (it has its own event), draw nothing', () => {
    expect(tile('thinIce', 'destroyed')).toEqual(['fx.splash(100, 44, 10)']);
    expect(tile('thinIce', 'flattened')).toEqual([]);
    expect(tile('ground', 'destroyed')).toEqual([]);
    expect(tile('bridge', 'destroyed')).toEqual([]);
    expect(tile('footbridge', 'destroyed')).toEqual([]);
  });

  it('a bridge comes down with a splash by its length and a jolt; a footbridge with a small splash and none', () => {
    expect(calls({ type: 'bridgeCollapse', ...at, tiles: 4, mat: 'bridge' })).toEqual(['fx.buildingCollapse(5, 6)', 'fx.splash(5, 6, 24)', 'cam.shake(220, 3)']);
    expect(calls({ type: 'bridgeCollapse', ...at, tiles: 4, mat: 'footbridge' })).toEqual(['fx.buildingCollapse(5, 6)', 'fx.splash(5, 6, 14)']);
  });

  it('a span that fell onto dry or frozen ground comes down and jolts as one into water does, with no splash', () => {
    expect(calls({ type: 'bridgeCollapse', ...at, tiles: 4, mat: 'bridge', dry: true })).toEqual(['fx.buildingCollapse(5, 6)', 'cam.shake(220, 3)']);
    expect(calls({ type: 'bridgeCollapse', ...at, tiles: 4, mat: 'lightBridge', dry: true })).toEqual(['fx.buildingCollapse(5, 6)', 'cam.shake(220, 3)']);
  });

  it('a ram throws debris, jolts the plow (or the trailer, with its row on the HUD), and shakes by what was hit', () => {
    expect(calls({ type: 'collision', obstacle: 'heavy', ...at })).toEqual(['fx.plow(5, 6, true)', 'hull.onRam()', 'cam.shake(140, 2.8)']);
    expect(calls({ type: 'collision', obstacle: 'light', ...at })).toEqual(['fx.plow(5, 6, false)', 'hull.onRam()', 'cam.shake(140, 0.525)']);
    expect(calls({ type: 'collision', obstacle: 'soft', ...at })).toEqual(['fx.plow(5, 6, false)', 'hull.onRam()']);
    expect(calls({ type: 'collision', obstacle: 'rock', ...at, trailer: true }, { trailer: true })).toEqual(['fx.plow(5, 6, true)', 'trailer.onHit()', 'hud.flash("trailerArmor")', 'cam.shake(140, 2.45)']);
  });

  it('lightning comes down from the top of the screen, lights where it struck, and scorches bare ground', () => {
    // The top edge is at sim x 400 (the camera's scroll): a strike below it starts there.
    expect(calls({ type: 'lightning', points: [at, { x: 9, y: 9 }], hit: false }, { light: true })).toEqual([
      'pinned.bolt([{"x":402,"y":6},{"x":5,"y":6},{"x":9,"y":9}], true, true)',
      'lights.strike([{"x":5,"y":6},{"x":9,"y":9}])',
      'units.addDecal("scorch", 5, 6, 3.142, 1.5, 0.6)',
      'cam.shake(140, 1.5)',
    ]);
    expect(calls({ type: 'lightning', points: [{ x: 500, y: 6 }], hit: true })).toEqual(['pinned.bolt([{"x":500,"y":6},{"x":500,"y":6}], true, true)', 'cam.shake(140, 1.5)']);
  });
});

describe('a train', () => {
  it('running into the hull: a collapse and a shake; led by an engine, the biggest fireball a train makes', () => {
    expect(calls({ type: 'trainStrike', ...at, raid: false, blast: null })).toEqual(['fx.buildingCollapse(5, 6)', 'cam.shake(300, 5)']);
    expect(calls({ type: 'trainStrike', ...at, raid: true, blast: 44 })).toEqual(['fx.buildingCollapse(5, 6)', 'fx.bigExplosion(5, 6)', 'fx.fireball(5, 6, 44)', ...Array<string>(8).fill('fx.sparks(5, 6)'), scorch(3), 'cam.shake(520, 8)']);
  });

  it('broken on the rails, piling in, sunk, plowing a wreck aside, scuttled', () => {
    const wreck = ['fx.bigExplosion(5, 6)', 'fx.fireball(5, 6, 26)', 'fx.buildingCollapse(5, 6)', 'units.addDecal("scorch", 5, 6, 0.4, 2)'];
    expect(calls({ type: 'trainBroken', ...at, heading: 0.4, behind: 0 })).toEqual(wreck);
    expect(calls({ type: 'trainBroken', ...at, heading: 0.4, behind: 3 })).toEqual([...wreck, 'cam.shake(260, 4)']);
    expect(calls({ type: 'trainDerail', ...at, heading: 0.4, first: true, sunk: false })).toEqual(['fx.bigExplosion(5, 6)', 'fx.fireball(5, 6, 30)', 'fx.buildingCollapse(5, 6)', ...Array<string>(4).fill('fx.sparks(5, 6)'), 'units.addDecal("scorch", 5, 6, 0.4, 2.2)', 'cam.shake(320, 5)']);
    expect(calls({ type: 'trainDerail', ...at, heading: 0.4, first: false, sunk: true })).toEqual(['fx.splash(5, 6, 30)', 'cam.shake(320, 5)']);
    expect(calls({ type: 'trainPlow', ...at, heading: 0, raid: false })).toEqual(['fx.plow(5, 6, true)', 'fx.buildingCollapse(5, 6)', ...Array<string>(5).fill('fx.sparks(5, 6)'), 'cam.shake(160, 2.5)']);
    expect(calls({ type: 'trainScuttle', ...at })).toEqual(['cam.shake(120, 2.5)']);
  });

  it("an ambush car's panels blow off toward its side", () => {
    expect(calls({ type: 'unmask', id: 1, ...at, heading: 0, side: 1 })).toEqual(['fx.smokePuff(-7, 16)', 'fx.sparks(-7, 22)', 'fx.smokePuff(5, 16)', 'fx.sparks(5, 22)', 'fx.smokePuff(17, 16)', 'fx.sparks(17, 22)', 'fx.plow(5, 20, false)', 'cam.shake(120, 2)']);
  });
});

describe('the hull', () => {
  it('a hit flinches the hull, sparks where it landed, and flashes its arc on the HUD (none in the attract mode)', () => {
    expect(calls({ type: 'behemothHit', arc: 'rear', damage: 14, ...at })).toEqual(['hull.onHit("rear", false)', 'fx.hullHit(5, 6, 14)', 'hud.flash("rear", false)']);
    expect(calls({ type: 'behemothHit', arc: 'top', damage: 14, ...at }, { hud: false })).toEqual(['hull.onHit("top", false)', 'fx.hullHit(5, 6, 14)']);
    expect(calls({ type: 'componentDamaged', component: 'sensors', amount: 3 })).toEqual(['hud.flash("sensors")']);
    expect(calls({ type: 'reloaded', slot: 'turret' })).toEqual(['hud.flash("turret")']);
  });

  it('a hit the armor bore (as the sim noted it: its own kind, on a zone with armor) reaches the hull and the HUD as dull; any other as plain', () => {
    /** The `behemothHit` the sim pushes for 10 points of `kind` on the rear of a face-hardened hull with `left` armor there. */
    const dealt = (kind: DamageKind, left?: number) => {
      const b = hull();
      b.upgrades.armorFit = { gen: 1, kind: 'faceHardened' };
      if (left !== undefined) b.armor.rear.hp = left;
      const events: SimEvent[] = [];
      applyHit(b, 'rear', 10, new Rng(1), events, at.x, at.y, kind);
      return events.find((e) => e.type === 'behemothHit')!;
    };
    const drawn = (dull: boolean) => [`hull.onHit("rear", ${dull})`, 'fx.hullHit(5, 6, 10)', `hud.flash("rear", ${dull})`];
    expect(calls(dealt('kinetic'))).toEqual(drawn(true));
    expect(calls(dealt('kinetic', 0))).toEqual(drawn(false));
    expect(calls(dealt('blast'))).toEqual(drawn(false));
    // The same fields, not the sim's own event: plain.
    expect(calls({ ...dealt('kinetic') })).toEqual(drawn(false));
  });

  it('the trailer: a hit, cut loose, and gone in a ring of scorch with its burnt-out bed', () => {
    expect(calls({ type: 'trailerHit', damage: 9, ...at }, { trailer: true })).toEqual(['trailer.onHit()', 'fx.hullHit(5, 6, 9)', 'hud.flash("trailerArmor")']);
    expect(calls({ type: 'trailerHit', damage: 9, ...at })).toEqual(['fx.hullHit(5, 6, 9)', 'hud.flash("trailerArmor")']);
    expect(calls({ type: 'trailerLost', how: 'jettisoned', mine: 4 }, { trailer: true })).toEqual(['trailer.onJettison(4)']);
    expect(calls({ type: 'trailerLost', how: 'wrecked', ...at }, { trailer: true })).toEqual([]);
    const gone = calls({ type: 'trailerBlast', ...at, radius: 60, mine: null, kills: 0 }, { trailer: true });
    expect(gone.slice(0, 3)).toEqual(['units.addDecal("trailer_wreck", 5, 6, 0.3, 2)', 'trailer.onGone()', 'fx.bigExplosion(5, 6)']);
    expect(gone.slice(3, 27).every((l) => l.startsWith('units.addDecal("scorch"') && l.endsWith(', 1.5)'))).toBe(true);
    expect(gone.slice(27)).toEqual(['cam.shake(500, 9)']);
    expect(calls({ type: 'trailerBlast', ...at, radius: 60, mine: 3, kills: 0 })[0]).toBe('fx.bigExplosion(5, 6)');
  });

  it('a part destroyed blows up where it sits; the magazine vents through the deck or tears the hull open', () => {
    expect(calls({ type: 'componentDestroyed', component: 'reactor' })).toEqual(['fx.bigExplosion(81, 50)', 'cam.shake(200, 4)']);
    // Of the treads' six pods, the roll picks the fourth.
    expect(calls({ type: 'componentDestroyed', component: 'treads' })).toEqual(['fx.bigExplosion(100, 64.5)', 'cam.shake(200, 4)']);
    expect(calls({ type: 'componentDestroyed', component: 'trailer' }, { trailer: true })).toEqual(['fx.bigExplosion(60, 50)', 'cam.shake(200, 4)']);
    expect(calls({ type: 'cookOff', damage: 80, vented: true })).toEqual(['fx.vent(92, 50)', 'cam.shake(300, 5)', 'hud.flash("magazine")']);
    const torn = calls({ type: 'cookOff', damage: 80, vented: false });
    expect(torn[0]).toBe(`fx.cookOff(92, 50, ${JSON.stringify(Array(10).fill({ x: 100, y: 50 }))})`);
    expect(torn.slice(1)).toEqual(['cam.shake(900, 10)', 'hud.flash("magazine")']);
  });

  it("a set charge's blast on the deck, the drones' revive, the reactor going critical, the stop", () => {
    expect(calls({ type: 'chargeBlast', component: 'reactor', ...at, destroyed: false })).toEqual(['fx.explosion(5, 6, 14)', 'fx.hullHit(5, 6, 30)', 'hull.onHit("top", false)', 'cam.shake(250, 4)']);
    expect(calls({ type: 'revived', ...at })).toEqual([...Array<string>(12).fill('fx.sparks(5, 6)'), 'cam.flash(200, 120, 255, 230)', 'cam.shake(300, 4)']);
    expect(calls({ type: 'reactorCritical', fuse: 2.5 })).toEqual(['cam.shake(2500, 2)']);
    expect(calls({ type: 'immobilized' })).toEqual(['cam.shake(400, 5)']);
  });

  it("the reactor's detonation: the fireball, a crater of seventy scorches (twenty close in and larger), the white flash, the heaviest shake", () => {
    const log = calls({ type: 'detonation', ...at, radius: 200, kills: 3 });
    expect(log[0]).toBe('fx.detonation(5, 6, 200)');
    const crater = log.slice(1, 71);
    expect(crater.every((l) => l.startsWith('units.addDecal("scorch"'))).toBe(true);
    expect(crater.filter((l) => l.endsWith(', 1.5, 2)'))).toHaveLength(20);
    expect(crater.slice(20).every((l) => l.endsWith(', 1.5, 1)'))).toBe(true);
    expect(log.slice(71)).toEqual(['cam.flash(250, 255, 255, 255)', 'cam.shake(900, 14)']);
  });

  it("with the light worked, the detonation's white sheet is thin until the flash is over", () => {
    page.light = 'full';
    const { c, log, handed } = stand();
    drawEvent({ type: 'detonation', ...at, radius: 200, kills: 0 }, c);
    expect(log.slice(71)).toEqual([`sheet.alpha = ${LIGHT.detonation.sheet}`, 'cam.once("cameraflashcomplete", fn)', 'cam.flash(250, 255, 255, 255)', 'cam.shake(900, 14)']);
    handed[0]!();
    expect(log.at(-1)).toBe('sheet.alpha = 1');
  });

  it('a shake is given to the camera as a fraction of its size on screen', () => {
    const { c, log } = stand();
    Object.assign(c.cam, { width: 480, zoom: 3 });
    drawEvent({ type: 'immobilized' }, c);
    expect(log.at(-1)).toBe(`cam.shake(400, ${Math.round((5 / 1440) * 1000) / 1000})`);
  });
});

describe('the rest of the field', () => {
  it("the Monolith's self-destruct is seen if its prow has been, and felt if not", () => {
    const B = MONOLITH_BLAST;
    const seen = calls({ type: 'monolithDestroyed', x: 40, y: 80 }, { seen: true });
    expect(seen[0]).toBe('fx.monolithBlast(40, 160)');
    expect(seen.slice(1, 31)).toEqual(Array<string>(30).fill('units.addDecal("scorch", 65, 80, 3.142, 1.5, 1.5)'));
    expect(seen.slice(31)).toEqual([`cam.flash(${B.flash}, 255, 255, 255)`, `cam.shake(${B.shakeMs}, ${B.shakePx})`]);
    const felt = [`cam.flash(${B.feltFlash}, 255, 190, 120)`, `cam.shake(${B.feltShakeMs}, ${B.feltShakePx})`];
    expect(calls({ type: 'monolithDestroyed', x: 40, y: 80 }, { seen: false })).toEqual(felt);
    expect(calls({ type: 'monolithDestroyed', x: 40, y: 80 })).toEqual(felt);
  });

  it('salvage flies from where it was banked', () => {
    expect(calls({ type: 'salvage', ...at, amount: 12, source: 'unit' })).toEqual(['salvage.add(5, 6, 12, "unit")']);
  });

  it('small moments: hits, sparks, puffs, and dust', () => {
    expect(calls({ type: 'impact', ...at })).toEqual(['fx.impact(5, 6)']);
    expect(calls({ type: 'groundHit', ...at })).toEqual(['fx.groundHit(5, 6)']);
    expect(calls({ type: 'facingHit', facing: 'rear', ...at })).toEqual(['fx.weakSpot(5, 6, true)']);
    expect(calls({ type: 'facingHit', facing: 'flank', ...at })).toEqual(['fx.weakSpot(5, 6, false)']);
    expect(calls({ type: 'plasmaBurn', ...at })).toEqual(['fx.plasmaBurn(5, 6)']);
    expect(calls({ type: 'scrape', ...at })).toEqual(['fx.scrape(5, 6)']);
    expect(calls({ type: 'mineFried', ...at })).toEqual(['fx.sparks(5, 6)', 'units.addDecal("mine_dud", 5, 6, 0, 0.5)']);
    expect(calls({ type: 'droneLost', ...at })).toEqual(['fx.explosion(5, 6, 6)', 'fx.smokePuff(5, 6)']);
    expect(calls({ type: 'oilIgnite', ...at, radius: 20 })).toEqual(['fx.fireball(5, 6, 26)']);
    expect(calls({ type: 'shieldBlock', ...at })).toEqual(['fx.sparks(5, 6)', 'fx.impact(5, 6)']);
    expect(calls({ type: 'chargeFried', ...at })).toEqual(['fx.sparks(5, 6)']);
    expect(calls({ type: 'mineFlung', x0: 1, y0: 2, ...at, flight: 1 })).toEqual(['fx.smokePuff(1, 2)']);
    expect(calls({ type: 'postRunning', id: 1, ...at, objective: true })).toEqual(Array<string>(6).fill('fx.treadDust(5, 6)'));
    expect(calls({ type: 'civilian', what: 'crushed', ...at })).toEqual([scorch(0.8)]);
    expect(calls({ type: 'civilian', what: 'flees', ...at })).toEqual([]);
    for (const type of ['mineLaid', 'lidOpen', 'lidDuck'] as const) expect(calls({ type, id: 1, ...at })).toEqual(['fx.smokePuff(5, 6)']);
    expect(calls({ type: 'chargeLaid', id: 1, charge: 2, ...at })).toEqual(['fx.smokePuff(5, 6)']);
    for (const type of ['sapperClear', 'sapperFell', 'jumpLand'] as const) expect(calls({ type, id: 1, ...at })).toEqual(['fx.treadDust(5, 6)']);
    expect(calls({ type: 'jumpTakeOff', id: 1, ...at, toX: 9, toY: 9, time: 1 })).toEqual(['fx.treadDust(5, 6)']);
    expect(calls({ type: 'apcDrop', id: 1, ...at, heading: 0, riders: 2 })).toEqual(['fx.treadDust(5, 6)']);
    expect(calls({ type: 'apcUnload', id: 1, unit: 'infantry', team: 3, ...at })).toEqual(['fx.treadDust(5, 6)']);
  });

  it("an enemy flamethrower on the armor: its blue flame, and an ember three times in ten", () => {
    expect(calls({ type: 'hullBurn', ...at })).toEqual(['fx.flame(5, 6, true)']);
    vi.mocked(Math.random).mockReturnValue(0.29);
    expect(calls({ type: 'hullBurn', ...at })).toEqual(['fx.flame(5, 6, true)', 'fx.ember(5, 6)']);
  });

  it('a view is read as the event is handled, not when the context was made', () => {
    const { c, log } = stand({ trailer: true });
    const live = { ...c, trailer: null as EffectContext['trailer'] };
    drawEvent({ type: 'trailerHit', damage: 9, ...at }, live);
    live.trailer = c.trailer;
    drawEvent({ type: 'trailerHit', damage: 9, ...at }, live);
    expect(log.filter((l) => l === 'trailer.onHit()')).toHaveLength(1);
    expect(log[0]).toBe('fx.hullHit(5, 6, 9)');
  });
});

/**
 * How many times one event rolls `Math.random`, for every type with a handler (a new handler needs
 * a row here to typecheck). The numbers are the old switch's cases', counted before the handlers
 * were cut from them (Dec 23, 2026); a `for` of n with k rolls in it is written n * k.
 */
const ROLLS: { [K in keyof typeof EFFECTS]: readonly (readonly [rolls: number, ev: Extract<SimEvent, { type: K }>, setup?: Setup])[] } = {
  fire: [
    [0, { type: 'fire', owner: 'player', weapon: 'heavyCannon', ...at, angle: 0, slot: 'turret' }],
    [0, { type: 'fire', owner: 'enemy', weapon: 'rifle', ...at, angle: 0 }],
    [0, { type: 'fire', owner: 'player', weapon: 'bfr', ...at, angle: 0 }],
  ],
  intercept: [
    [0, { type: 'intercept', weapon: 'pdGuns', x0: 1, y0: 2, ...at, hit: true }],
    [0, { type: 'intercept', weapon: 'pdLaser', x0: 1, y0: 2, ...at, hit: false }],
  ],
  jammed: [[0, { type: 'jammed', x0: 1, y0: 2, ...at, own: true }]],
  beam: [[0, { type: 'beam', weapon: 'heavyLaser', x0: 1, y0: 2, x1: 3, y1: 4, hit: true, slot: 'turret' }]],
  plasmaBurn: [[0, { type: 'plasmaBurn', ...at }]],
  flame: [[0, { type: 'flame', owner: 'enemy', ...at, angle: 0, reach: 30, cone: 0.2, slot: 'a' }]],
  emp: [[0, { type: 'emp', ...at, radius: 130, caught: 0, mines: 0 }]],
  mineFried: [[0, { type: 'mineFried', ...at }]],
  rail: [[0, { type: 'rail', weapon: 'railgun', x0: 1, y0: 2, x1: 3, y1: 4, hits: [at] }]],
  arc: [[0, { type: 'arc', weapon: 'arcProjector', points: [at], hit: true }]],
  // The sky's slant; and the scorch's turn where it struck bare ground.
  lightning: [
    [1, { type: 'lightning', points: [at], hit: true }],
    [2, { type: 'lightning', points: [at], hit: false }],
  ],
  // The scorch's turn; none in a river; the BFR's forty scorches at three rolls each before it.
  explosion: [
    [0, { type: 'explosion', ...at, radius: 10 }, { wet: true }],
    [0, { type: 'explosion', ...at, radius: 90, huge: true }, { wet: true }],
    [1, { type: 'explosion', ...at, radius: 10 }],
    [1, { type: 'explosion', ...at, radius: 40 }],
    [1, { type: 'explosion', ...at, radius: 30, plasma: true }],
    [1, { type: 'explosion', ...at, radius: 30, fire: true }],
    [1, { type: 'explosion', ...at, radius: 12, fire: true, hot: true }],
    [40 * 3 + 1, { type: 'explosion', ...at, radius: 90, huge: true }],
  ],
  impact: [[0, { type: 'impact', ...at }]],
  groundHit: [[0, { type: 'groundHit', ...at }]],
  facingHit: [[0, { type: 'facingHit', facing: 'rear', ...at }]],
  behemothHit: [[0, { type: 'behemothHit', arc: 'rear', damage: 5, ...at }]],
  componentDamaged: [[0, { type: 'componentDamaged', component: 'treads', amount: 5 }]],
  // Which of the part's places; none for a part on the trailer, which has one place.
  componentDestroyed: [
    [1, { type: 'componentDestroyed', component: 'treads' }],
    [1, { type: 'componentDestroyed', component: 'reactor' }],
    [0, { type: 'componentDestroyed', component: 'trailer' }, { trailer: true }],
  ],
  // Ten rounds going up across the hull, two rolls a place; none when vented.
  cookOff: [
    [0, { type: 'cookOff', damage: 50, vented: true }],
    [10 * 2, { type: 'cookOff', damage: 50, vented: false }],
  ],
  trailerHit: [[0, { type: 'trailerHit', damage: 5, ...at }, { trailer: true }]],
  trailerLost: [
    [0, { type: 'trailerLost', how: 'jettisoned', mine: 1 }, { trailer: true }],
    [0, { type: 'trailerLost', how: 'wrecked', ...at }],
  ],
  trailerBlast: [
    [24 * 3, { type: 'trailerBlast', ...at, radius: 60, mine: null, kills: 0 }, { trailer: true }],
    [24 * 3, { type: 'trailerBlast', ...at, radius: 60, mine: 2, kills: 0 }],
  ],
  reloaded: [[0, { type: 'reloaded', slot: 'turret' }]],
  droneLost: [[0, { type: 'droneLost', ...at }]],
  revived: [[12 * 2, { type: 'revived', ...at }]],
  // Thirty scorches ahead of the prow at four rolls each, when it is seen.
  monolithDestroyed: [
    [30 * 4, { type: 'monolithDestroyed', x: 40, y: 80 }, { seen: true }],
    [0, { type: 'monolithDestroyed', x: 40, y: 80 }, { seen: false }],
    [0, { type: 'monolithDestroyed', x: 40, y: 80 }],
  ],
  reactorCritical: [[0, { type: 'reactorCritical', fuse: 2 }]],
  detonation: [[70 * 3, { type: 'detonation', ...at, radius: 200, kills: 0 }]],
  // A wreck's scorch on land.
  enemyBurned: [
    [1, { type: 'enemyBurned', id: 1, enemy: 'lightTank', ...at, cause: 'laser' }],
    [0, { type: 'enemyBurned', id: 1, enemy: 'lightTank', ...at, cause: 'laser' }, { wet: true }],
    [0, { type: 'enemyBurned', id: 1, enemy: 'infantry', ...at, cause: 'laser' }],
  ],
  enemyDestroyed: [
    [1, { type: 'enemyDestroyed', id: 1, enemy: 'heavyTank', ...at, cause: 'shot' }],
    [0, { type: 'enemyDestroyed', id: 1, enemy: 'heavyTank', ...at, cause: 'shot' }, { wet: true }],
    [0, { type: 'enemyDestroyed', id: 1, enemy: 'trainEngine', ...at, cause: 'shot' }],
    [0, { type: 'enemyDestroyed', id: 1, enemy: 'infantry', ...at, cause: 'crushed' }],
    [0, { type: 'enemyDestroyed', id: 1, enemy: 'infantryRegiment', ...at, cause: 'shot' }],
  ],
  riflemanDown: [[0, { type: 'riflemanDown', id: 1, ...at, cause: 'shot' }]],
  tileChanged: [
    [0, { type: 'tileChanged', col: 1, row: 1, state: 'destroyed', mat: 'forest' }],
    [0, { type: 'tileChanged', col: 1, row: 1, state: 'destroyed', mat: 'building' }],
    [0, { type: 'tileChanged', col: 1, row: 1, state: 'destroyed', mat: 'thinIce' }],
  ],
  bridgeCollapse: [
    [0, { type: 'bridgeCollapse', ...at, tiles: 4, mat: 'bridge' }],
    [0, { type: 'bridgeCollapse', ...at, tiles: 4, mat: 'bridge', dry: true }],
  ],
  civilian: [
    [1, { type: 'civilian', what: 'crushed', ...at }],
    [0, { type: 'civilian', what: 'flees', ...at }],
  ],
  collision: [
    [0, { type: 'collision', obstacle: 'heavy', ...at }],
    [0, { type: 'collision', obstacle: 'light', ...at, trailer: true }, { trailer: true }],
  ],
  scrape: [[0, { type: 'scrape', ...at }]],
  immobilized: [[0, { type: 'immobilized' }]],
  mineLaid: [[0, { type: 'mineLaid', ...at }]],
  lidOpen: [[0, { type: 'lidOpen', id: 1, ...at }]],
  lidDuck: [[0, { type: 'lidDuck', id: 1, ...at }]],
  salvage: [[0, { type: 'salvage', ...at, amount: 5, source: 'tile' }]],
  // Eight sparks at two rolls each and the scorch's turn, when an engine went up.
  trainStrike: [
    [8 * 2 + 1, { type: 'trainStrike', ...at, raid: false, blast: 40 }],
    [0, { type: 'trainStrike', ...at, raid: false, blast: null }],
  ],
  trainPlow: [[5 * 2, { type: 'trainPlow', ...at, heading: 0, raid: false }]],
  unmask: [[0, { type: 'unmask', id: 1, ...at, heading: 0, side: -1 }]],
  // Whether an ember flies.
  hullBurn: [[1, { type: 'hullBurn', ...at }]],
  mineFlung: [[0, { type: 'mineFlung', x0: 1, y0: 2, ...at, flight: 1 }]],
  trainScuttle: [[0, { type: 'trainScuttle', ...at }]],
  trainBroken: [
    [0, { type: 'trainBroken', ...at, heading: 0, behind: 2 }],
    [0, { type: 'trainBroken', ...at, heading: 0, behind: 0 }],
  ],
  trainDerail: [
    [4 * 2, { type: 'trainDerail', ...at, heading: 0, first: false, sunk: false }],
    [0, { type: 'trainDerail', ...at, heading: 0, first: false, sunk: true }],
  ],
  oilIgnite: [[0, { type: 'oilIgnite', ...at, radius: 20 }]],
  shieldBlock: [[0, { type: 'shieldBlock', ...at }]],
  postRunning: [[6 * 2, { type: 'postRunning', id: 1, ...at, objective: false }]],
  chargeBlast: [[0, { type: 'chargeBlast', component: 'reactor', ...at, destroyed: true }]],
  chargeLaid: [[0, { type: 'chargeLaid', id: 1, charge: 1, ...at }]],
  chargeFried: [[0, { type: 'chargeFried', ...at }]],
  sapperClear: [[0, { type: 'sapperClear', id: 1, ...at }]],
  sapperFell: [[0, { type: 'sapperFell', id: 1, ...at }]],
  jumpTakeOff: [[0, { type: 'jumpTakeOff', id: 1, ...at, toX: 9, toY: 9, time: 1 }]],
  jumpLand: [[0, { type: 'jumpLand', id: 1, ...at }]],
  apcDrop: [[0, { type: 'apcDrop', id: 1, ...at, heading: 0, riders: 0 }]],
  apcUnload: [[0, { type: 'apcUnload', id: 1, unit: 'sappers', team: 2, ...at }]],
};

describe("an event's rolls", () => {
  const rows = Object.values(ROLLS).flat() as (readonly [number, SimEvent, Setup?])[];

  it.each(rows.map(([rolls, ev, setup]) => [ev.type, rolls, JSON.stringify({ ...ev, type: undefined, ...setup }), ev, setup] as const))('%s rolls %i times: %s', (_type, rolls, _what, ev, setup) => {
    for (const light of ['off', 'full']) {
      page.light = light;
      vi.mocked(Math.random).mockClear();
      drawEvent(ev, stand(setup).c);
      expect(Math.random).toHaveBeenCalledTimes(rolls);
    }
  });

  it('a type that draws nothing rolls none', () => {
    drawEvent({ type: 'lastStand' }, stand().c);
    drawEvent({ type: 'chargeDead', charge: 1, ...at }, stand().c);
    expect(Math.random).not.toHaveBeenCalled();
  });

  it('the rows cover every handler', () => {
    expect(Object.keys(ROLLS).sort()).toEqual(Object.keys(EFFECTS).sort());
    for (const [type, list] of Object.entries(ROLLS)) expect(list.length, type).toBeGreaterThan(0);
  });
});
