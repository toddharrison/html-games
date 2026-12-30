import { afterEach, describe, expect, it, vi } from 'vitest';
import { ENEMIES, type EnemyDef } from '../../src/content/enemies';
import { capturePose, Interp, type Pose } from '../../src/render/interp';
import { startLight } from '../../src/render/light/lightSwitch';
import type { LightPilot } from '../../src/render/light/pilot';
import { jumpTrooper } from '../../src/render/lit/heights/troops';
import { ENEMY_ART, JUMP_TROOPER } from '../../src/render/oldPictures/placeholder';
import { DRAWN_AS_ANY, drawsOf, firstDraw, KIND_DRAWS, type KindDraws } from '../../src/render/views/kindDraws';
import { boarderRide } from '../../src/render/views/sapperView';
import { MAST } from '../../src/render/views/scramblerView';
import { UnitViews } from '../../src/render/views/unitViews';
import { IDLE_COMMAND } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import type { Enemy } from '../../src/sim/entities';
import { holdJump } from '../../src/sim/jumpTroops';
import { UNIT_KINDS } from '../../src/sim/unitKinds';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewAngle } from '../../src/viewTransform';
import { hush } from '../sim/hush';

vi.mock('phaser', () => ({
  default: {
    BlendModes: { ADD: 1 },
    TintModes: { FILL: 1, MULTIPLY: 0 },
    Math: { Clamp: (v: number, min: number, max: number) => Math.max(min, Math.min(max, v)) },
  },
}));

/**
 * The unit kinds as drawn (render/views/kindDraws.ts): its rows and its lines of kinds that draw as
 * any unit does cover the sim's kinds between them, its rows are in the sim's order, each hook is
 * the kind's drawing rule, and the units' view (render/views/unitViews.ts) reaches a unit's kinds
 * through it, each hook as often as the test of a block it stands for was asked.
 */

/** Each row's hooks, and the function each one is. */
const HOOKS: Record<keyof typeof KIND_DRAWS, Partial<Record<keyof KindDraws, string>>> = {
  masked: { covers: 'underCover' },
  jump: { made: 'jumpMade', rides: 'jumpRide', looks: 'jumpDrawn' },
  sappers: { rides: 'sapperRide', squad: 'sapperDrawn' },
  bomb: { strobes: 'bombStrobes' },
  radar: { turns: 'radarDish' },
  scrambler: { turns: 'scramblerMast' },
};

/** A picture in the scene that notes every call made on it. */
interface Noted {
  calls: string[];
  originX: number;
  rotation: number;
  scene: Scene;
  [method: string]: unknown;
}
interface Scene {
  made: Noted[];
  add: { image(x: number, y: number, key: string): Noted };
}
function sceneOf(): Scene {
  const scene: Scene = { made: [], add: { image: (x, y, key) => image(scene, x, y, key) } };
  return scene;
}
function image(scene: Scene, x: number, y: number, key: string): Noted {
  const o: Noted = { calls: [`add(${x}, ${y}, ${key})`], originX: 0.5, rotation: 0, scene };
  for (const name of ['setDepth', 'setOrigin', 'setRotation', 'setTexture', 'setPosition', 'setScale', 'setTint', 'setTintMode', 'clearTint', 'setAlpha', 'setVisible', 'setBlendMode', 'destroy']) {
    o[name] = (...args: unknown[]) => {
      o.calls.push(`${name}(${args.join(', ')})`);
      if (name === 'setOrigin') o.originX = args[0] as number;
      if (name === 'setRotation') o.rotation = args[0] as number;
      return o;
    };
  }
  scene.made.push(o);
  return o;
}
/** A noted picture where the drawing takes one of Phaser's. */
const asImage = (o: Noted) => o as never;

/** A field with nothing on it but what a test puts there, the hull's guns quiet. */
function field(): World {
  const w = createWorld({ seed: 3, frameWidth: 324, fieldRows: 21 });
  w.encounter.off = true;
  hush(w);
  w.enemies = [];
  return w;
}
const put = (w: World, id: keyof typeof ENEMIES, dx = 140, dy = 40): Enemy => spawnEnemy(w, id, w.behemoth.x + dx, w.behemoth.y + dy);
const still: Pose = { x: 0, y: 0, heading: 0, turret: 0 };

/** Each hook of every row wrapped to count its askings, put back after each test. */
const kept: [KindDraws, keyof KindDraws, unknown][] = [];
function listen(): Map<string, number> {
  const asked = new Map<string, number>();
  for (const [kind, row] of Object.entries(KIND_DRAWS) as [string, KindDraws][]) {
    for (const hook of Object.keys(row) as (keyof KindDraws)[]) {
      const fn = row[hook] as (...args: unknown[]) => unknown;
      kept.push([row, hook, fn]);
      (row as Record<string, unknown>)[hook] = (...args: unknown[]) => {
        asked.set(`${kind}.${hook}`, (asked.get(`${kind}.${hook}`) ?? 0) + 1);
        return fn(...args);
      };
    }
  }
  return asked;
}
afterEach(() => {
  for (const [row, hook, fn] of kept.splice(0)) (row as Record<string, unknown>)[hook] = fn;
});

describe('the drawing table (KIND_DRAWS)', () => {
  it("covers the sim's kinds with its rows and its lines of kinds drawn as any unit, none in both", () => {
    const rows = Object.keys(KIND_DRAWS);
    const plain = Object.keys(DRAWN_AS_ANY);
    expect([...rows, ...plain].sort()).toEqual(Object.keys(UNIT_KINDS).sort());
    expect(rows.filter((k) => plain.includes(k))).toEqual([]);
    for (const why of Object.values(DRAWN_AS_ANY)) expect(why.length).toBeGreaterThan(20);
  });

  it("has its rows in the sim's rows' order", () => {
    const order = Object.keys(UNIT_KINDS);
    const rows = Object.keys(KIND_DRAWS);
    expect(rows).toEqual(order.filter((k) => rows.includes(k)));
  });

  it('points each hook at its function, a declaration', () => {
    const named = Object.fromEntries(Object.entries(KIND_DRAWS).map(([k, row]) => [k, Object.fromEntries(Object.entries(row).map(([h, fn]) => [h, (fn as () => void).name]))]));
    expect(named).toEqual(HOOKS);
    for (const row of Object.values(KIND_DRAWS)) for (const fn of Object.values(row)) expect(Function.prototype.toString.call(fn)).toMatch(/^function /);
  });
});

describe("a unit's rows (drawsOf, firstDraw)", () => {
  it('are the rows of the blocks its definition carries: one for each kind with a row, none for any other unit', () => {
    for (const def of Object.values(ENEMIES)) {
      const want = (Object.keys(KIND_DRAWS) as (keyof typeof KIND_DRAWS)[]).filter((k) => def[k]).map((k) => KIND_DRAWS[k]);
      expect(drawsOf(def)).toEqual(want);
    }
    expect(drawsOf(ENEMIES.lightTank)).toEqual([]);
    expect(drawsOf(ENEMIES.trapdoorTeam)).toEqual([]);
    expect(drawsOf(ENEMIES.mobileRadar)).toEqual([KIND_DRAWS.radar]);
  });

  it("come in the table's order on a made-up unit of several kinds, and the first with a hook gives it", () => {
    const def = { ...ENEMIES.lightTank, radar: ENEMIES.mobileRadar.radar, sappers: ENEMIES.sappers.sappers, jump: ENEMIES.jumpTroops.jump } as EnemyDef;
    const rows = drawsOf(def);
    expect(rows).toEqual([KIND_DRAWS.jump, KIND_DRAWS.sappers, KIND_DRAWS.radar]);
    expect(firstDraw(rows, 'rides')).toBe(KIND_DRAWS.jump.rides);
    expect(firstDraw(rows, 'squad')).toBe(KIND_DRAWS.sappers.squad);
    expect(firstDraw(rows, 'covers')).toBeUndefined();
  });
});

describe("each kind's drawing", () => {
  it("a jump trooper turns about his body, and his shadow is his own frame, black, on the body's origin", () => {
    const scene = sceneOf();
    const body = image(scene, 0, 0, 'jt_ground');
    const shadow = KIND_DRAWS.jump.made!(scene as never, ENEMY_ART.jumpTroops, asImage(body)) as unknown as Noted;
    expect(body.calls).toEqual(['add(0, 0, jt_ground)', `setOrigin(${JUMP_TROOPER.cx / JUMP_TROOPER.w}, 0.5)`]);
    expect(shadow.calls).toEqual(['add(0, 0, jt_ground)', `setOrigin(${JUMP_TROOPER.cx / JUMP_TROOPER.w}, 0.5)`, 'setTint(0)', 'setTintMode(1)']);
  });

  it('a jump trooper rides at what he stands on, lowered in the air by how far short of the top of the leap he is', () => {
    const w = field();
    const [a, b] = [put(w, 'jumpTroops'), w.enemies[1]!];
    holdJump(w, a, 'air');
    holdJump(w, b!, 'ground');
    for (let i = 0; i < 90; i++) stepWorld(w, IDLE_COMMAND);
    expect(KIND_DRAWS.jump.rides!(b!, w, 4)).toBe(4);
    expect(KIND_DRAWS.jump.rides!(a, w, 4)).toBe(4);
    a.air = 0.25;
    expect(KIND_DRAWS.jump.rides!(a, w, 4)).toBe(4 + jumpTrooper.air * (0.25 - 1));
  });

  it("a sapper team rides as high as the hull it is climbing or crossing, and off it at what it stands on", () => {
    const w = field();
    const e = put(w, 'sappers');
    expect(KIND_DRAWS.sappers.rides!(e, w, 3)).toBe(3);
    for (const phase of ['climb', 'deck', 'set'] as const) {
      e.ai.sap = { phase, charge: true, t: 0.4, hx: 0, hy: 8, target: null };
      expect(KIND_DRAWS.sappers.rides!(e, w, 3)).toBe(boarderRide(e.ai.sap, w.behemoth.chassis.id));
    }
  });

  it('a bomb truck is one that strobes', () => {
    const w = field();
    expect(KIND_DRAWS.bomb.strobes!(put(w, 'bombTruck'))).toBe(true);
  });

  it('an ambush car is drawn as its boxcar while masked, and as itself after', () => {
    const w = field();
    const e = put(w, 'trainAmbushCar', 300);
    const body = image(sceneOf(), 0, 0, 'train_ambush');
    expect(e.ai.mask?.masked).toBe(true);
    expect(KIND_DRAWS.masked.covers!(e, asImage(body))).toBe(true);
    delete e.ai.mask?.masked;
    expect(KIND_DRAWS.masked.covers!(e, asImage(body))).toBe(false);
    expect(body.calls.slice(1)).toEqual([`setTexture(${ENEMY_ART.trainAmbushCar.masked})`, `setTexture(${ENEMY_ART.trainAmbushCar.body})`]);
  });

  it("a radar's dish turns toward the hull while it tracks, sweeps without a track, and holds while stunned", () => {
    const w = field();
    const e = put(w, 'mobileRadar');
    const turret = image(sceneOf(), 0, 0, 'radar_dish');
    const at = { ...still, x: e.x, y: e.y };
    (e.ai.radar ??= {}).track = true;
    const toHull = Math.atan2(w.behemoth.y - e.y, w.behemoth.x - e.x);
    const tracked = KIND_DRAWS.radar.turns!(asImage(turret), toHull + 0.01, e, w, at, 1);
    expect(tracked).toBeCloseTo(toHull, 12);
    expect(turret.rotation).toBe(viewAngle(tracked));
    (e.ai.radar ??= {}).track = false;
    expect(KIND_DRAWS.radar.turns!(asImage(turret), 0, e, w, at, 0.1)).not.toBe(0);
    e.stunned = 1;
    expect(KIND_DRAWS.radar.turns!(asImage(turret), 0.5, e, w, at, 0.1)).toBe(0.5);
  });

  it("a scrambler's mast turns its bars steadily, faster while it takes or holds a lock, and holds them while stunned", () => {
    const w = field();
    const e = put(w, 'scrambler');
    const turret = image(sceneOf(), 0, 0, 'scrambler_mast');
    const at = { ...still, x: e.x, y: e.y };
    const turn = (from: number, dt = 0.1) => KIND_DRAWS.scrambler.turns!(asImage(turret), from, e, w, at, dt);
    expect(turn(0)).toBeCloseTo(MAST.idle * 0.1, 12);
    const turned = turn(0.2);
    expect(turret.rotation).toBe(viewAngle(turned));
    // The same each frame: steady, whatever the hull does.
    expect(turn(1) - 1).toBeCloseTo(turn(2) - 2, 12);
    (e.ai.scrambler ??= { lock: null, held: false }).lock = 0.4;
    expect(turn(0)).toBeCloseTo(MAST.busy * 0.1, 12);
    e.ai.scrambler.held = true;
    e.ai.scrambler.lock = 2;
    expect(turn(0)).toBeCloseTo(MAST.busy * 0.1, 12);
    expect(MAST.busy).toBeGreaterThan(MAST.idle);
    e.stunned = 1;
    expect(turn(0.5)).toBe(0.5);
  });
});

describe("the units' view asks a unit's rows through the table", () => {
  /** Draws `w` for `frames` frames, one sim step each. */
  function draw(w: World, frames: number): Scene {
    const scene = sceneOf();
    const views = new UnitViews(scene as never);
    const ip = new Interp();
    for (let f = 0; f < frames; f++) {
      for (const e of w.enemies) capturePose(ip, e, e.turret);
      stepWorld(w, IDLE_COMMAND);
      views.update(w, ip, 1 / 60, w.frame.left - 64);
    }
    return scene;
  }

  it("asks nothing of a unit of no kind, nor of a kind with a line instead of a row", () => {
    const w = field();
    put(w, 'lightTank');
    put(w, 'infantryRegiment', 160, -60);
    const asked = listen();
    draw(w, 5);
    expect([...asked]).toEqual([]);
  });

  it("asks each hook of a unit's own row as often as the test of its block was: `made` once a unit, each other once a frame", async () => {
    const pilot = { layer: null, rides: () => {}, still: () => {} } as unknown as LightPilot;
    await startLight('off', async () => ({ makeLight: () => pilot }));
    const w = field();
    put(w, 'mobileRadar');
    put(w, 'bombTruck', 200, -60);
    put(w, 'sappers', 120, 70);
    put(w, 'trainAmbushCar', 300, -90);
    put(w, 'scrambler', 160, 90);
    const pair = put(w, 'jumpTroops', 100, -40);
    expect(w.enemies.filter((e) => e.def.jump)).toHaveLength(2);
    const asked = listen();
    draw(w, 6);
    // Every unit is still alive and drawn every frame (the hull's guns are quiet).
    expect(w.enemies.every((e) => e.alive)).toBe(true);
    expect(pair.alive).toBe(true);
    expect(Object.fromEntries(asked)).toEqual({
      'radar.turns': 6,
      'scrambler.turns': 6,
      'bomb.strobes': 6,
      'sappers.rides': 6,
      'sappers.squad': 6,
      'masked.covers': 6,
      'jump.made': 2,
      'jump.rides': 12,
      'jump.looks': 12,
    });
  });

  it("draws a jump trooper by his kind's look each frame, his shadow made with him", () => {
    const w = field();
    put(w, 'jumpTroops', 100, -40);
    const scene = draw(w, 3);
    // Each soldier: his body and his shadow, made one after the other, the shadow black.
    const shadows = scene.made.filter((o) => o.calls.includes('setTint(0)'));
    expect(shadows).toHaveLength(2);
    for (const s of shadows) expect(s.calls.filter((c) => c.startsWith('setScale(')).length).toBe(3);
  });
});
