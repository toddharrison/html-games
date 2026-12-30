import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { lightHeights } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION } from '../../src/config';
import type { ByStrength } from '../../src/content/modes';
import { LIGHT, TERRAIN_GEN } from '../../src/content/tuning';
import { demoCommand } from '../../src/input/demoBot';
import { NOTHING_DRAWN, type Drawn } from '../../src/render/light/drawn';
import { underMonolith } from '../../src/render/light/lamps';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { searchLights } from '../../src/render/light/searchlights';
import { startLight } from '../../src/render/light/lightSwitch';
import { LitBuildings } from '../../src/render/light/litBuildings';
import { hullHalf, MONO } from '../../src/render/oldPictures/monolithArt';
import { lampSpots, Searchlights, wallSpots, type Searchlight } from '../../src/render/light/searchLamps';
import { SearchlightView } from '../../src/render/light/searchlightView';
import { StreetPosts } from '../../src/render/light/streetLamps';
import { TILE } from '../../src/render/views/tileFrames';
import { createDemoWorld, demoClip, prerollDemo } from '../../src/scenes/demo';
import { battleWorldOptions } from '../../src/sim/battleSetup';
import { destroyEnemy } from '../../src/sim/enemies';
import { SIM_DT } from '../../src/sim/loop';
import { createMonolith, destroyMonolith, pursuitLead } from '../../src/sim/monolith';
import { objectiveLost, stepObjective } from '../../src/sim/objective';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';

/**
 * The searchlights (SPEC §11.5 "The lights" *Searchlights*; docs/features/12-searchlights.md
 * "Searchlights"; render/light/searchLamps.ts, render/light/searchlights.ts, render/light/searchlightView.ts):
 * the Monolith's three and a Breach wall's, where they stand and how many; the wander, the find, the
 * hold, and the loss; what puts one out and how it goes; the lever and the night; the lens; and that
 * every other light handed, and the sim, are what they were without them.
 */

// The pilot and the lens's view are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
const S = LIGHT.search;
const RAD = Math.PI / 180;
/** The most a beam may turn in a sim step. */
const TURN = S.turn * RAD * SIM_DT + 1e-9;
/** The most a place may move in a frame (60 a second). */
const STEP = DT / LIGHT.fade.seconds + 1e-9;
const MONO_TEETH = MONO.teeth;

function standInImageData(): void {
  vi.stubGlobal(
    'ImageData',
    class {
      readonly data: Uint8ClampedArray;
      constructor(
        readonly width: number,
        readonly height: number,
      ) {
        this.data = new Uint8ClampedArray(width * height * 4);
      }
    },
  );
}

async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

function battleLight(w: World, time: BattleLight['time'] = 'night'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false }, cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** A battle of seed 4's run on temperate open ground, on the game's 21-tile field: by night unless said. */
function battle(mode: 'pursuit' | 'breach' | 'assault', o: { seed?: number; strength?: keyof ByStrength; condition?: 'night' | 'storm' | null } = {}): World {
  const condition = o.condition === undefined ? 'night' : o.condition;
  return createWorld(battleWorldOptions(newRun(o.seed ?? 4, 'class2'), 324, 21, { recipe: { biome: 'temperate', approach: null }, mode, ...(o.strength ? { strength: o.strength } : {}), ...(condition ? { condition } : {}) }));
}

/** The height picture's corner the battle would hand for the hull where it is (as tests/render/lamps.test.ts). */
const corner = (w: World) => [-104, Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104] as const;

function frame(light: BattleLight, w: World, drawn: Partial<Drawn> = {}): void {
  const [x0, y0] = corner(w);
  light.light(x0, y0, w, DT, { ...NOTHING_DRAWN, ...drawn });
}

const searchKeys = (light: BattleLight) => light.lastKeys.lights.filter((k) => k.startsWith('search:'));
const placeOf = (light: BattleLight, key: string) => light.fade.stateOf(key)?.place ?? 0;
/** What the light hands, but the searchlights: keys, lights, lines, and casters. */
const rest = (light: BattleLight) => {
  const keep = light.lastKeys.lights.map((k) => !k.startsWith('search:'));
  return JSON.stringify([light.lastKeys.lights.filter((_, i) => keep[i]), light.last!.lights!.filter((_, i) => keep[i]), light.last!.lines]);
};
/** Its lamps by key. */
const lampOf = (s: Searchlights, key: string) => s.lamps.find((l) => l.key === key)!;
/** The bearing (sim) from a lamp to a point. */
const bearing = (l: Searchlight, x: number, y: number) => Math.atan2(y - l.y, x - l.x);
const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

/** The wall placed as the frame comes to it (`stepObjective`), the hull left where it is. */
function placeWall(w: World): void {
  const f = w.objective.fortress!;
  w.frame.left = f.x - w.frame.config.width;
  stepObjective(w, SIM_DT);
  expect(w.objective.fortress).toBeNull();
}
/** The unit standing on a wall lamp's position. */
const unitOn = (w: World, key: string) => {
  const spot = wallSpots(w)[Number(key.split(':')[2])]!;
  return w.enemies.find((e) => e.alive && e.x === spot.x && e.y === spot.y)!;
};
/** `seconds` of the follower alone, the sim's clock moved on by hand, the hull where the test puts it. */
function follow(w: World, s: Searchlights, seconds: number, each?: (i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / SIM_DT); i++) {
    w.time += SIM_DT;
    each?.(i);
    s.step(w);
  }
}

describe('where they stand, and how many', () => {
  it("a Pursuit has three on the Monolith's body: on its crest, behind its prow line, between its treads, left, middle, and right", () => {
    const w = battle('pursuit');
    const m = w.monolith!;
    const s = new Searchlights(w);
    expect(s.lamps.map((l) => l.key)).toEqual(['search:mono:0', 'search:mono:1', 'search:mono:2']);
    const field = w.terrain.height;
    s.lamps.forEach((l, i) => {
      expect(l.on).toBe('mono');
      expect(l.x).toBe(m.x - S.mono.back);
      expect(l.y).toBe(field / 2 + (i - 1) * S.mono.side);
      expect(underMonolith(m, field, viewX(l.x, l.y), viewY(l.x))).toBe(true);
      expect(Math.abs(l.y - field / 2)).toBeLessThan(hullHalf(field) - 4);
      expect(l.z).toBe(S.mono.z);
    });
    // They move with the prow.
    stepWorld(w, demoCommand(w));
    s.step(w);
    for (const l of s.lamps) expect(l.x).toBe(w.monolith!.x - S.mono.back);
  });

  it('which positions of a wall carry one: one for every two, rounded up, at least one, three at most, spread, never neighbours while it has others to give', () => {
    expect(lampSpots(1, 0)).toEqual([]);
    expect(lampSpots(1, 1)).toEqual([0]);
    expect(lampSpots(1, 3)).toEqual([0, 2]);
    expect(lampSpots(1, 5)).toEqual([0, 2, 4]);
    for (let seed = 1; seed <= 40; seed++) {
      for (let n = 1; n <= 7; n++) {
        const got = lampSpots(seed, n);
        expect(got.length).toBe(Math.min(3, Math.max(1, Math.ceil(n / 2))));
        expect(new Set(got).size).toBe(got.length);
        for (let i = 1; i < got.length; i++) expect(got[i]! - got[i - 1]!, `${n}: ${got}`).toBeGreaterThan(1);
        // Spread: one in each of as many equal stretches of the wall as it has lamps.
        got.forEach((v, i) => expect(Math.floor((v * got.length) / n)).toBe(i));
      }
      expect(lampSpots(seed, 4)).toEqual(lampSpots(seed, 4));
    }
    // A wall of four: the seed picks among the sets that are spread and apart.
    expect(new Set(Array.from({ length: 40 }, (_, i) => lampSpots(i + 1, 4).join())).size).toBeGreaterThan(1);
  });

  it("a Breach wall of each strength by night has the rule's number, on its positions' fronts, at what each was planned to hold; none in a Pursuit or an Assault have a wall's", () => {
    for (const strength of ['normal', 'strong', 'objective'] as const) {
      for (let seed = 1; seed <= 6; seed++) {
        const w = battle('breach', { seed, strength });
        const spots = wallSpots(w);
        expect(spots.length, strength).toBe({ normal: 3, strong: 4, objective: 5 }[strength]);
        expect(spots.map((p) => p.unit)).toEqual(w.objective.fortress!.guns.map((g) => g.id));
        const s = new Searchlights(w);
        const picked = lampSpots(w.seed, spots.length);
        expect(s.lamps.map((l) => l.key)).toEqual(picked.map((i) => `search:wall:${i}`));
        s.lamps.forEach((l, k) => {
          const spot = spots[picked[k]!]!;
          expect([l.x, l.y]).toEqual([spot.x - S.wall.front, spot.y]);
          expect(l.z).toBe((S.wall.z as Record<string, number>)[spot.unit!]);
        });
      }
    }
    expect(new Searchlights(battle('assault')).lamps).toEqual([]);
    expect(new Searchlights(battle('pursuit')).lamps.every((l) => l.on === 'mono')).toBe(true);
  });

  it('a follower made after the wall is placed knows the positions by what stands on them, and one with nothing there is dark', () => {
    const w = battle('breach', { strength: 'objective' });
    const before = new Searchlights(w);
    placeWall(w);
    const after = new Searchlights(w);
    expect(after.lamps.map((l) => [l.key, l.z, l.level])).toEqual(before.lamps.map((l) => [l.key, l.z, 1]));
    const gone = unitOn(w, after.lamps[0]!.key);
    destroyEnemy(w, gone, 'shot');
    w.enemies = w.enemies.filter((e) => e.alive);
    const late = new Searchlights(w);
    expect(late.lamps.map((l) => l.level)).toEqual(after.lamps.map((_, i) => (i === 0 ? 0 : 1)));
  });
});

describe('lit by night only, as every lamp', () => {
  it('a Pursuit and a Breach: none by day or in a storm by day; all whose beams reach the screen by night and in a storm under ?sun=night', async () => {
    await at('full');
    for (const mode of ['pursuit', 'breach'] as const) {
      for (const [condition, time, on] of [
        [null, 'noon', false],
        [null, 'morning', false],
        ['storm', 'noon', false],
        ['night', 'night', true],
        ['storm', 'night', true],
      ] as const) {
        const w = battle(mode, { strength: 'objective', condition });
        // The hull up to the wall, its lamps within reach of the screen.
        if (mode === 'breach') w.behemoth.x = w.objective.fortress!.x - 200;
        const s = new Searchlights(w);
        const light = battleLight(w, time);
        for (let i = 0; i < 30; i++) frame(light, w, { search: s });
        expect(searchKeys(light).length, `${mode} ${condition} ${time}`).toBe(on ? s.lamps.length : 0);
      }
    }
  });

  it("a beam is offered only while it could reach the view: a Monolith's from under the frame's foot before the prow shows", async () => {
    await at('full');
    const w = battle('pursuit');
    const m = w.monolith!;
    const s = new Searchlights(w);
    const light = battleLight(w);
    frame(light, w, { search: s });
    // As the battle opens the prow is under the screen's foot, making its entrance, and its beams are lit already.
    const [, y0] = corner(w);
    const foot = y0 + 104 + LAYOUT.height;
    expect(viewY(m.x) - MONO_TEETH).toBeGreaterThan(foot);
    expect(searchKeys(light).length).toBe(3);
    // Lamps just within their reach of the view are offered (the three stand in one row); just past it, none.
    const view = { x: 0, y: 0, w: w.terrain.height, h: 300 };
    m.x = -(view.h + S.mono.reach - 1) + S.mono.back;
    s.step(w);
    expect(searchLights(s, view).map((o) => o.key)).toEqual(['search:mono:0', 'search:mono:1', 'search:mono:2']);
    m.x -= 2;
    s.step(w);
    expect(searchLights(s, view)).toEqual([]);
  });
});

describe('the wander', () => {
  /** A Pursuit whose hull is far out of every beam's reach, 60 s of the follower: each beam's aim each step. */
  function wandering(seed: number): number[][] {
    const w = battle('pursuit', { seed });
    w.behemoth.x += 1e5;
    const s = new Searchlights(w);
    const aims: number[][] = [[], [], []];
    follow(w, s, 60, () => s.lamps.forEach((l, i) => aims[i]!.push(l.aim)));
    return aims;
  }

  it('never turns past `turn` in a step, keeps to its own arc, never aims more than `most` off ahead', () => {
    const aims = wandering(4);
    aims.forEach((a, i) => {
      const mid = (i - 1) * S.mono.apart * RAD;
      for (let k = 1; k < a.length; k++) expect(off(a[k]!, a[k - 1]!)).toBeLessThanOrEqual(TURN);
      expect(Math.max(...a.map((v) => Math.abs(v)))).toBeLessThanOrEqual(S.mono.most * RAD + 1e-9);
      expect(Math.max(...a.map((v) => Math.abs(v - mid)))).toBeLessThanOrEqual(S.mono.half * RAD + 0.02);
      // It sweeps most of its arc.
      expect(Math.max(...a) - Math.min(...a)).toBeGreaterThan(1.4 * S.mono.half * RAD);
    });
  });

  it('reads as searching: it rests, turns back at uneven times, sweeps across in several seconds; the three are not in step', () => {
    for (const seed of [1, 2, 3, 4]) {
      const aims = wandering(seed);
      const rates = aims.map((a) => a.slice(1).map((v, k) => (v - a[k]!) / SIM_DT / RAD));
      for (const r of rates) {
        // Resting (turning under a degree a second) a fair share of the time, never most of it.
        const still = r.filter((v) => Math.abs(v) < 1).length / r.length;
        expect(still).toBeGreaterThan(0.15);
        expect(still).toBeLessThan(0.6);
        // Turn-backs: how long between them varies (no pendulum), and is a few seconds on average.
        const backs: number[] = [];
        let [sign, last] = [0, -1];
        r.forEach((v, k) => {
          if (Math.abs(v) < 1) return;
          if (sign !== 0 && Math.sign(v) !== sign) {
            if (last >= 0) backs.push((k - last) * SIM_DT);
            last = k;
          }
          sign = Math.sign(v);
        });
        const mean = backs.reduce((a, b) => a + b, 0) / backs.length;
        const sd = Math.sqrt(backs.reduce((a, b) => a + (b - mean) ** 2, 0) / backs.length);
        expect(backs.length).toBeGreaterThan(6);
        expect(mean).toBeGreaterThan(2);
        expect(sd / mean).toBeGreaterThan(0.25);
      }
      // Not in step: each pair's turning hardly goes together (correlation of their rates), and all three turn the same way at once seldom.
      const corr = (a: number[], b: number[]) => {
        const [ma, mb] = [a.reduce((x, y) => x + y) / a.length, b.reduce((x, y) => x + y) / b.length];
        let [n, da, db] = [0, 0, 0];
        a.forEach((v, k) => ((n += (v - ma) * (b[k]! - mb)), (da += (v - ma) ** 2), (db += (b[k]! - mb) ** 2)));
        return n / Math.sqrt(da * db);
      };
      for (const [i, j] of [[0, 1], [1, 2], [0, 2]] as const) expect(Math.abs(corr(rates[i]!, rates[j]!)), `seed ${seed}`).toBeLessThan(0.4);
      const together = rates[0]!.filter((v, k) => [v, rates[1]![k]!, rates[2]![k]!].every((x) => Math.abs(x) >= 1 && Math.sign(x) === Math.sign(v))).length / rates[0]!.length;
      expect(together).toBeLessThan(0.2);
    }
  });

  it('the same battle gives the same beams twice, played and paused alike; over a played battle no beam turns past `turn` in a step', () => {
    const play = () => {
      const w = battle('pursuit');
      const s = new Searchlights(w);
      const out: string[] = [];
      for (let i = 0; i < 40 * 60; i++) {
        stepWorld(w, demoCommand(w));
        const before = s.lamps.map((l) => l.aim);
        s.step(w);
        w.events.length = 0;
        s.lamps.forEach((l, k) => expect(off(l.aim, before[k]!)).toBeLessThanOrEqual(TURN));
        if (i % 30 === 0) out.push(s.lamps.map((l) => `${l.aim.toFixed(9)} ${l.held} ${l.level}`).join('|'));
      }
      return out;
    };
    const a = play();
    expect(a.length).toBe(80);
    expect(play()).toEqual(a);
  }, 30_000);

  it("the attract battle's run-ahead gives a wall's beams as the same steps played with the follower beside them", () => {
    const clip = demoClip(2, 1002);
    expect(clip.mode).toBe('breach');
    const TS = TERRAIN_GEN.tileSize;
    const ahead = () => {
      const w = createDemoWorld(clip, RESOLUTION.height, Math.ceil(RESOLUTION.width / TS));
      const posts = new StreetPosts(w.terrain);
      const s = new Searchlights(w);
      prerollDemo(w, clip, posts, new LitBuildings(w.terrain, posts.ground), s);
      return s;
    };
    const beside = () => {
      const w = createDemoWorld(clip, RESOLUTION.height, Math.ceil(RESOLUTION.width / TS));
      const s = new Searchlights(w);
      w.encounter.alert.next = Math.min(w.encounter.alert.next, clip.preroll + 3);
      s.step(w);
      for (let t = 0; t < clip.preroll && !w.behemoth.destroyed && w.extractedAt === null; t += SIM_DT) {
        stepWorld(w, demoCommand(w));
        s.step(w);
        w.events.length = 0;
      }
      return s;
    };
    const facts = (s: Searchlights) => s.lamps.map((l) => [l.key, l.aim, l.held, l.level]);
    const a = ahead();
    expect(a.lamps.length).toBeGreaterThan(0);
    expect(facts(ahead())).toEqual(facts(a));
    expect(facts(beside())).toEqual(facts(a));
  }, 30_000);
});

describe('the find, the hold, and the loss', () => {
  /** A Pursuit with the Monolith held where it is, the hull put `ahead` px in front of the middle lamp and `across` to its side. */
  function held(ahead: number, across = 0) {
    const w = battle('pursuit');
    const s = new Searchlights(w);
    const mid = lampOf(s, 'search:mono:1');
    const b = w.behemoth;
    [b.x, b.y] = [mid.x + ahead, mid.y + across];
    return { w, s, mid, b };
  }

  it('a hull inside a beam\'s reach is held within about a second, the beam swung onto it', () => {
    const { w, s, mid, b } = held(0.5 * S.mono.reach, 60);
    let on = -1;
    follow(w, s, 3, (i) => {
      if (on < 0 && mid.held && off(mid.aim, bearing(mid, b.x, b.y)) < (S.mono.spread / 2) * RAD) on = i;
    });
    expect(on).toBeGreaterThan(0);
    expect(on * SIM_DT).toBeLessThan(1.25);
    expect(mid.held).toBe(true);
    expect(off(mid.aim, bearing(mid, b.x, b.y))).toBeLessThan(0.5 * RAD);
  });

  it('the held aim trails a moving hull by about `lag`, and closes on one that stops', () => {
    const { w, s, mid, b } = held(0.5 * S.mono.reach, -80);
    follow(w, s, 2);
    // Across the beam at 40 px a second for 3 s.
    const v = 40;
    follow(w, s, 3, () => (b.y += v * SIM_DT));
    const behind = (bearing(mid, b.x, b.y) - mid.aim) / RAD;
    expect(behind).toBeGreaterThan(0);
    // Where it points along the hull's way, in seconds of its movement behind it.
    const aimed = mid.y + Math.tan(mid.aim) * (b.x - mid.x);
    const trail = (b.y - aimed) / v;
    expect(trail).toBeGreaterThan(S.lag - 0.12);
    expect(trail).toBeLessThan(S.lag + 0.12);
    follow(w, s, 1.5);
    expect(off(mid.aim, bearing(mid, b.x, b.y))).toBeLessThan(0.1 * RAD);
  });

  it('a hull out of reach is not held and the beam goes back to its wander; one that comes back is found again', () => {
    const { w, s, mid, b } = held(0.4 * S.mono.reach, 40);
    // The same lamp searching alone: a twin whose hull is never near.
    const twinW = battle('pursuit');
    twinW.behemoth.x += 1e5;
    const twin = new Searchlights(twinW);
    const t = lampOf(twin, 'search:mono:1');
    const both = (seconds: number, each?: () => void) =>
      follow(w, s, seconds, () => {
        each?.();
        twinW.time = w.time;
        twin.step(twinW);
      });
    both(2);
    expect(mid.held).toBe(true);
    b.x = mid.x + 2 * S.mono.reach;
    both(SIM_DT);
    expect(mid.held).toBe(false);
    both(3);
    expect(mid.held).toBe(false);
    expect(off(mid.aim, t.aim)).toBeLessThan(0.5 * RAD);
    // Between `find` and `find + lose` of its reach: lost stays lost.
    b.x = mid.x + (S.mono.find[1]! + S.lose / 2) * S.mono.reach;
    both(1);
    expect(mid.held).toBe(false);
    b.x = mid.x + 0.4 * S.mono.reach;
    both(1.5);
    expect(mid.held).toBe(true);
    expect(off(mid.aim, bearing(mid, b.x, b.y))).toBeLessThan((S.mono.spread / 2) * RAD);
  });

  it('finds the hull at a third again the first distances (Dec 29, 2026): the middle at 333 px, the left at 288, the right at 252; a wall\'s as it was', () => {
    // A reach of 340 first (the middle at 252, the left at 218, the right at 190), twice it (680: 503, 435, 381), a quarter off that
    // (510: 377, 326, 286), then 450 at the user's word ("reduce a bit more to 450").
    expect(S.mono.reach).toBe(450);
    expect(S.mono.find.map((f) => Math.round(f * S.mono.reach))).toEqual([288, 333, 252]);
    // A wall's: 255 and 0.7 of it, 178, unchanged.
    expect([S.wall.reach, S.wall.find]).toEqual([255, 0.7]);
    // Held across the line at 333 straight ahead of the middle lamp, and kept to 0.1 of the reach (45 px) past it.
    for (const [ahead, is] of [[328, true], [338, false]] as const) {
      const { w, s, mid } = held(ahead);
      s.step(w);
      expect(mid.held, `${ahead} px`).toBe(is);
    }
    const { w, s, mid, b } = held(328);
    s.step(w);
    b.x = mid.x + 373;
    s.step(w);
    expect(mid.held).toBe(true);
    b.x = mid.x + 383;
    s.step(w);
    expect(mid.held).toBe(false);
  });

  it('a Class II run out to the lead\'s ceiling is let go by all three beams, which search, the middle by under a pixel', () => {
    const { w, s, b } = held(100);
    s.step(w);
    expect(s.lamps.every((l) => l.held)).toBe(true);
    // The prow at the ceiling behind the hull's rear, the hull on the field's middle line.
    const m = w.monolith!;
    const behind = b.x - (m.x + pursuitLead(w)!);
    m.x = b.x - behind - m.ceiling;
    s.step(w);
    expect(s.lamps.map((l) => l.held)).toEqual([false, false, false]);
    // The middle's margin on the middle line: the hull's middle 378.7 px from the lamp, its hold ending at 378.
    const mid = s.lamps[1]!;
    const past = Math.hypot(b.x - mid.x, b.y - mid.y) - (S.mono.find[1]! + S.lose) * S.mono.reach;
    expect(past).toBeGreaterThan(0);
    expect(past).toBeLessThan(1);
  });

  it('as the Monolith closes the middle beam finds the hull first, then the left, then the right', () => {
    const { w, s, b } = held(S.mono.reach);
    const found: string[] = [];
    // Closing at 45 px a second from the reach (450), to 90 px.
    follow(w, s, 8, () => {
      b.x -= 45 * SIM_DT;
      for (const l of s.lamps) if (l.held && !found.includes(l.key)) found.push(l.key);
    });
    expect(found).toEqual(['search:mono:1', 'search:mono:0', 'search:mono:2']);
  });

  it("a wall's lamp follows the hull through the wall and past it", () => {
    const w = battle('breach', { strength: 'objective' });
    placeWall(w);
    const s = new Searchlights(w);
    const l = s.lamps[1]!;
    const b = w.behemoth;
    [b.x, b.y] = [l.x - 120, l.y + 40];
    follow(w, s, 2);
    expect(l.held).toBe(true);
    // Up through the wall and on past it at 40 px a second.
    follow(w, s, 7, () => (b.x += 40 * SIM_DT));
    expect(b.x).toBeGreaterThan(l.x + 100);
    expect(l.held).toBe(true);
    expect(off(l.aim, bearing(l, b.x, b.y))).toBeLessThan((S.wall.spread / 2) * RAD);
    expect(Math.abs(l.aim)).toBeLessThan(Math.PI / 2);
  });
});

describe('what puts one out', () => {
  it("a wall's lamp goes out when its position is destroyed, through the fade over `LIGHT.fade.seconds` and never in one frame, and stays out; its neighbour, and a position lost, stay lit", async () => {
    await at('full');
    const w = battle('breach', { strength: 'objective' });
    const s = new Searchlights(w);
    placeWall(w);
    const b = w.behemoth;
    b.x = s.lamps[0]!.x - 150;
    const light = battleLight(w);
    const lit = () => {
      s.step(w);
      w.events.length = 0;
      light.lights.step(DT);
      frame(light, w, { search: s });
    };
    for (let i = 0; i < 30; i++) lit();
    const [first, second, third] = s.lamps;
    for (const l of s.lamps) expect(placeOf(light, l.key)).toBe(1);
    destroyEnemy(w, unitOn(w, first!.key), 'shot');
    const strength = (key: string) => {
      const i = light.lastKeys.lights.indexOf(key);
      return i < 0 ? 0 : light.last!.lights![i]!.strength;
    };
    const full = strength(first!.key);
    let prev = full;
    let frames = 0;
    while (strength(first!.key) > 0 || frames === 0) {
      lit();
      frames++;
      const now = strength(first!.key);
      expect(prev - now).toBeLessThanOrEqual(full * STEP + 1e-9);
      prev = now;
      if (frames > 60) break;
    }
    expect(frames).toBeGreaterThan(1);
    expect(frames).toBeLessThanOrEqual(Math.ceil(LIGHT.fade.seconds / DT) + 1);
    expect(first!.level).toBe(0);
    for (let i = 0; i < 60; i++) lit();
    expect(first!.level).toBe(0);
    expect(searchKeys(light)).not.toContain(first!.key);
    expect(second!.level).toBe(1);
    expect(placeOf(light, second!.key)).toBe(1);
    // A position left behind the frame is lost, not destroyed: its lamp stays.
    objectiveLost(w, unitOn(w, third!.key));
    for (let i = 0; i < 30; i++) lit();
    expect(third!.level).toBe(1);
  });

  it("a dead Monolith's go out over their slower fall and stay out", () => {
    const w = battle('pursuit');
    const s = new Searchlights(w);
    follow(w, s, 1);
    destroyMonolith(w);
    const levels: number[] = [];
    follow(w, s, 2 * S.mono.fall, () => levels.push(s.lamps[1]!.level));
    const fallen = levels.findIndex((v) => v === 0);
    expect(fallen * SIM_DT).toBeGreaterThan(0.9 * S.mono.fall);
    expect(fallen * SIM_DT).toBeLessThan(1.1 * S.mono.fall);
    for (let k = 1; k < levels.length; k++) expect(levels[k - 1]! - levels[k]!).toBeLessThanOrEqual(SIM_DT / S.mono.fall + 1e-9);
    for (const l of s.lamps) expect(l.level).toBe(0);
  });

  it("a wall's lamp under the Monolith is not lit; the Monolith's own, behind its prow line, are", async () => {
    await at('full');
    const w = battle('breach', { strength: 'objective' });
    w.monolith = createMonolith(w, { lead: 100 });
    const s = new Searchlights(w);
    const walls = s.lamps.filter((l) => l.on === 'wall');
    expect(walls.length).toBe(3);
    w.behemoth.x = walls[0]!.x + 150;
    // The prow 20 px past the wall's lamps: they are under its body.
    w.monolith.x = walls[0]!.x + 20;
    s.step(w);
    const light = battleLight(w);
    for (let i = 0; i < 30; i++) frame(light, w, { search: s });
    expect(searchKeys(light).sort()).toEqual(['search:mono:0', 'search:mono:1', 'search:mono:2']);
    // Clear of it again, they ease in.
    w.monolith.x = walls[0]!.x - 60;
    s.step(w);
    frame(light, w, { search: s });
    expect(placeOf(light, walls[0]!.key)).toBeGreaterThan(0);
    expect(placeOf(light, walls[0]!.key)).toBeLessThanOrEqual(STEP);
  });

  it("no light of a Monolith beam falls on its deck behind its lamp, aimed ahead or at its widest", () => {
    const w = battle('pursuit');
    const s = new Searchlights(w);
    const lamp = s.lamps[0] as Searchlight & { aim: number };
    // A deck 56 over a foot of 1.2 from the lamp's row back, the glacis falling away ahead: a picture round the lamp.
    const [x0, y0, W, H] = [Math.round(viewX(lamp.x, lamp.y)) - 60, Math.round(viewY(lamp.x)) - 60, 120, 120];
    const data = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) data[j * W + i] = Math.round((Math.max(0, Math.min(57.2, 57.2 - 1.76 * (60 - j))) / LIGHT.top) * 255);
    const sun = { bearing: 0, elevation: 0.5, color: [0.2, 0.2, 0.3] as [number, number, number], strength: 0.3, sky: [0.1, 0.1, 0.15] as [number, number, number] };
    const scene = (lights: ReturnType<typeof searchLights>) => lightHeights({ w: W, h: H, data }, { area: { x: x0, y: y0, w: W, h: H }, top: LIGHT.top, sun, lights: lights.map((o) => o.light), casters: 1, least: 0.05, steps: 5, shadow: 0.6 }, 'soft');
    const bare = scene([]);
    for (const aim of [0, -S.mono.most * RAD, S.mono.most * RAD]) {
      lamp.aim = aim;
      const lit = scene(searchLights({ lamps: [lamp] }, { x: x0, y: y0, w: W, h: H }));
      for (let j = 61; j < H; j++) for (let i = 0; i < W; i++) for (let c = 0; c < 3; c++) expect(lit[(j * W + i) * 4 + c]).toBe(bare[(j * W + i) * 4 + c]);
      // Ahead of it, its beam does fall.
      let more = 0;
      for (let j = 0; j < 58; j++) for (let i = 0; i < W; i++) more = Math.max(more, lit[(j * W + i) * 4]! - bare[(j * W + i) * 4]!);
      expect(more).toBeGreaterThan(10);
    }
  }, 30_000);
});

describe('their place among the lights, the lever, and the qualities', () => {
  it('claim a shadow after the hull\'s spotlights and before what burns, a held beam before a wandering one; handed after the hull\'s and before the reactor', async () => {
    await at('full');
    const w = battle('pursuit');
    const s = new Searchlights(w);
    follow(w, s, 1);
    const light = battleLight(w);
    for (let i = 0; i < 30; i++) frame(light, w, { search: s });
    const keys = light.lastKeys.lights;
    expect(keys.slice(0, 6)).toEqual(['lamp:0', 'lamp:1', 'lamp:2', 'search:mono:0', 'search:mono:1', 'search:mono:2']);
    const offers = searchLights(s, { x: -1e4, y: -1e4, w: 2e4, h: 2e4 });
    for (const o of offers) {
      expect(o.cast).toBeGreaterThan(1 + 1 / (1 + 1e-6));
      expect(o.cast).toBeLessThan(2);
    }
    const held = offers.filter((o) => s.lamps.find((l) => l.key === o.key)!.held);
    const wandering = offers.filter((o) => !s.lamps.find((l) => l.key === o.key)!.held);
    expect(held.length).toBeGreaterThan(0);
    for (const h of held) for (const o of wandering) expect(h.cast).toBeLessThan(o.cast);
  });

  it('the lever: off puts them out through the fade and no other kind; on lights them by day and in a storm by day; as battle is no lever', async () => {
    await at('full');
    const w = battle('pursuit');
    const s = new Searchlights(w);
    const [plain, lever] = [battleLight(w), battleLight(w)];
    for (let i = 0; i < 30; i++) for (const l of [plain, lever]) frame(l, w, { search: s });
    lever.lamps.levers.search = 'battle';
    for (let i = 0; i < 5; i++) {
      for (const l of [plain, lever]) frame(l, w, { search: s });
      expect(JSON.stringify(lever.last)).toBe(JSON.stringify(plain.last));
    }
    // Off: each eases out by no more than a frame's share, and every other light is as with no searchlights at all.
    const none = battleLight(w);
    for (let i = 0; i < 30; i++) frame(none, w);
    lever.lamps.levers.search = 'off';
    const before = s.lamps.map((l) => placeOf(lever, l.key));
    frame(lever, w, { search: s });
    frame(none, w);
    s.lamps.forEach((l, i) => {
      expect(placeOf(lever, l.key)).toBeLessThan(before[i]!);
      expect(before[i]! - placeOf(lever, l.key)).toBeLessThanOrEqual(STEP);
    });
    for (let i = 0; i < 30; i++) [frame(lever, w, { search: s }), frame(none, w)];
    expect(searchKeys(lever)).toEqual([]);
    expect(rest(lever)).toBe(rest(none));
    // On, by day and in a storm by day.
    for (const condition of [null, 'storm'] as const) {
      const d = battle('pursuit', { condition });
      const ds = new Searchlights(d);
      const day = battleLight(d, 'noon');
      frame(day, d, { search: ds });
      expect(searchKeys(day)).toEqual([]);
      day.lamps.levers.search = 'on';
      frame(day, d, { search: ds });
      expect(placeOf(day, 'search:mono:1')).toBeGreaterThan(0);
      expect(placeOf(day, 'search:mono:1')).toBeLessThanOrEqual(STEP);
      for (let i = 0; i < 30; i++) frame(day, d, { search: ds });
      expect(searchKeys(day).length).toBe(3);
      expect(day.lastKeys.lights.some((k) => k.startsWith('lamp:'))).toBe(false);
    }
  }, 30_000);

  it('at low the same searchlights, with shadows by `LIGHT.lowCasters`; at off nothing offered and no lens', async () => {
    const handed = async (quality: 'full' | 'low', hull: 'battle' | 'off') => {
      await at(quality);
      const w = battle('pursuit');
      const s = new Searchlights(w);
      const light = battleLight(w);
      light.lamps.levers.hull = hull;
      for (let i = 0; i < 40; i++) frame(light, w, { search: s });
      return { keys: searchKeys(light), shadows: light.last!.lights!.filter((l) => l.shadows).length };
    };
    const full = await handed('full', 'battle');
    const low = await handed('low', 'battle');
    expect(low.keys).toEqual(full.keys);
    expect(full.shadows).toBe(6);
    expect(low.shadows).toBe(LIGHT.lowCasters);
    expect((await handed('low', 'off')).shadows).toBe(LIGHT.lowCasters);
    await at('off');
    const w = battle('pursuit');
    const s = new Searchlights(w);
    const light = battleLight(w);
    const offered = vi.spyOn(light, 'light');
    for (let i = 0; i < 10; i++) light.update(DT, w, { ...NOTHING_DRAWN, search: s });
    expect(offered).not.toHaveBeenCalled();
    for (const l of s.lamps) expect(placeOf(light, l.key)).toBe(0);
  });

  it('the lens: drawn at each lamp when its beam is lit, at its eased strength, the Monolith\'s on its prow as drawn; not otherwise', () => {
    const w = battle('pursuit');
    const s = new Searchlights(w);
    const rects: { x: number; y: number; alpha: number }[] = [];
    let alpha = 0;
    const g = { setDepth: () => g, setBlendMode: () => g, clear: () => ((rects.length = 0), g), fillStyle: (_c: number, a: number) => ((alpha = a), g), fillRect: (x: number, y: number) => (rects.push({ x, y, alpha }), g) };
    const view = new SearchlightView({ add: { graphics: () => g } } as unknown as Phaser.Scene, s);
    const prow = w.monolith!.x - 2.5;
    view.update(prow, () => 0);
    expect(rects).toEqual([]);
    view.update(prow, (k) => (k === 'search:mono:1' ? 0.5 : 0));
    const mid = lampOf(s, 'search:mono:1');
    expect(rects).toEqual([
      { x: mid.y - 2, y: Math.round(viewY(prow) + S.mono.back) - 2, alpha: 0.2 },
      { x: mid.y - 1, y: Math.round(viewY(prow) + S.mono.back) - 1, alpha: 0.5 },
    ]);
    view.update(prow, () => 1);
    expect(rects.length).toBe(6);
    // A lamp gone out shows its lens at its level, to nothing.
    (mid as { level: number }).level = 0.25;
    view.update(prow, () => 1);
    expect(rects.filter((r) => r.x === mid.y - 1).map((r) => r.alpha)).toEqual([0.25]);
  });
});

describe('every other light handed, and the sim, are what they were', () => {
  function bytes(t: string): string {
    return fnv1a(t);
  }
  /** `seconds` of a battle driven by the standard bot, its posts and buildings beside it, the light worked every frame: a hash run over every frame's lights handed (keys, lights, lines, casters). `follower`: the searchlights handed, with their lever at `lever`. */
  async function driven(quality: 'full' | 'low', make: () => World, seconds: number, follower: boolean, lever?: 'off') {
    await at(quality);
    const w = make();
    const posts = new StreetPosts(w.terrain);
    const buildings = new LitBuildings(w.terrain, posts.ground);
    const search = follower ? new Searchlights(w) : null;
    const light = battleLight(w);
    if (lever) light.lamps.levers.search = lever;
    let handed = '';
    let any = 0;
    for (let i = 0; i < seconds * 60; i++) {
      stepWorld(w, demoCommand(w));
      posts.step(w);
      buildings.step(w);
      search?.step(w);
      w.events.length = 0;
      light.lights.step(DT);
      frame(light, w, { street: posts, buildings, search });
      any = Math.max(any, searchKeys(light).length);
      handed = bytes(handed + JSON.stringify([light.lastKeys, light.last!.lights!, light.last!.lines, light.last!.casters]));
    }
    return { handed, any };
  }

  it('in a battle with neither the Monolith nor a wall, frame for frame the same with the searchlights as with none, at full and low', async () => {
    for (const quality of ['full', 'low'] as const) {
      const none = await driven(quality, () => battle('assault'), 30, false);
      const with_ = await driven(quality, () => battle('assault'), 30, true);
      expect(with_.any).toBe(0);
      expect(with_.handed, quality).toBe(none.handed);
    }
  }, 60_000);

  it('in a Pursuit and a Breach by night, frame for frame the same with their lever off as with no searchlights, at full and low; lit, they are handed', async () => {
    // Compared run against run in this test, never a hash written down: the deploy's x64 runner plays a long seeded battle differently from an arm64 Mac.
    for (const [make, seconds] of [
      [() => battle('pursuit'), 40],
      [() => battle('breach', { strength: 'objective' }), 90],
    ] as const) {
      for (const quality of ['full', 'low'] as const) {
        const none = await driven(quality, make, seconds, false);
        const off = await driven(quality, make, seconds, true, 'off');
        expect(off.any).toBe(0);
        expect(off.handed, quality).toBe(none.handed);
        expect((await driven(quality, make, seconds, true)).any).toBeGreaterThan(1);
      }
    }
  }, 120_000);

  it("the sim's state hash for a night Pursuit and a night Breach is the same at full, low, and off, the lever in any state, as the sim alone", async () => {
    /** The battle played with the light worked every step at `quality` (none at off) and its followers beside it; `bare`, the sim alone. */
    const played = async (make: () => World, seconds: number, quality: 'full' | 'low' | 'off' | 'bare', lever?: 'on' | 'off') => {
      if (quality !== 'bare') await at(quality);
      const w = make();
      const posts = quality === 'bare' ? null : new StreetPosts(w.terrain);
      const buildings = posts && new LitBuildings(w.terrain, posts.ground);
      const search = posts && new Searchlights(w);
      const light = quality === 'off' || quality === 'bare' ? null : battleLight(w);
      if (light && lever) light.lamps.levers.search = lever;
      for (let i = 0; i < seconds * 60; i++) {
        stepWorld(w, demoCommand(w));
        posts?.step(w);
        buildings?.step(w);
        search?.step(w);
        w.events.length = 0;
        if (light) {
          light.lights.step(DT);
          frame(light, w, { street: posts, buildings, search });
        }
      }
      const b = w.behemoth;
      return fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.vx, b.vy, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp, e.heading]), w.projectiles.length, w.monolith && [w.monolith.x, w.monolith.alive], w.objective.destroyed, w.objective.lost]));
    };
    for (const [make, seconds] of [
      [() => battle('pursuit'), 60],
      [() => battle('breach', { strength: 'objective' }), 90],
    ] as const) {
      const bare = await played(make, seconds, 'bare');
      expect(await played(make, seconds, 'off')).toBe(bare);
      expect(await played(make, seconds, 'full')).toBe(bare);
      expect(await played(make, seconds, 'full', 'off')).toBe(bare);
      expect(await played(make, seconds, 'low', 'on')).toBe(bare);
    }
  }, 120_000);
});
