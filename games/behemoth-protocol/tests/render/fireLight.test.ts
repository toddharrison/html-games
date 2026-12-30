import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { shadowCasters, type OpenFrame, type OpenLight } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { FLAME_RAMP } from '../../src/render/effects/flameField';
import type { FireLight } from '../../src/render/light/fires';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { lightQuality, startLight } from '../../src/render/light/lightSwitch';
import { PAL } from '../../src/render/palette';
import { TILE } from '../../src/render/views/tileFrames';
import { groundBox } from '../../src/sim/behemoth';
import { devFire, devPlasma, devWreck } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { fireKey } from '../../src/sim/fire';
import { closestInBox } from '../../src/sim/math';
import { spawnPool } from '../../src/sim/pools';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';
import { hush } from '../sim/hush';

/** What burns, as light (SPEC §11.5 "The lights"; render/light/fires.ts, `BattleLight.light`): fire and plasma, gathered, bounded, steady. */

// The pilot is Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => vi.unstubAllGlobals());

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
/** How far a gathered light may move, and its strength and reach change, from one frame to the next with nothing else happening (60 a second). */
const STEADY = { move: 1.6, strength: 0.02, reach: 1.6, z: LIGHT.fire.climb / 60 + 1e-9 };

/** Node has no ImageData: one that holds a size. */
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

/** The page at a quality, its light layer stood in for (none at off). */
async function at(quality: 'full' | 'low' | 'off'): Promise<void> {
  const pilot = { look: 'soft', layer: quality === 'off' ? null : { render: () => {} } } as unknown as LightPilot;
  await startLight(quality, async () => ({ makeLight: () => pilot }));
}

/** A clear battle, nothing coming, the hull's guns quiet. */
function battle(seed = 1, condition?: 'night'): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  hush(w);
  return w;
}

function battleLight(w: World, time: BattleLight['time'] = 'noon'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** The height picture's corner as the battle's camera puts it: the field's left, the hull a quarter up the view, a shadow's length further out; `ahead` px further up the field. */
const corner = (w: World, ahead = 0) => ({ x: -104, y: Math.floor(viewY(w.behemoth.x + ahead) - 0.75 * LAYOUT.height) - 104 });

/** One frame of the light, `dt` on: what the layer was handed. */
function frame(light: BattleLight, w: World, dt = DT, ahead = 0): OpenFrame {
  const c = corner(w, ahead);
  light.light(c.x, c.y, w, dt);
  return light.last!;
}

const firesOf = (f: OpenFrame): FireLight[] => f.lights!.filter((l): l is FireLight => 'key' in l);
const fireAt = (w: World, col: number, row: number, extra: { fuel?: number; smokes?: boolean } = {}) => w.fires.set(fireKey(col, row), { col, row, age: 0, ...extra });
/** A tile ahead of the hull, in view: `ahead` tiles before its nose's tile, `side` tiles off its line. */
const tileAhead = (w: World, ahead: number, side = 0) => ({ col: Math.floor(w.behemoth.x / 16) + ahead, row: Math.floor(w.behemoth.y / 16) + side });
const viewOf = (col: number, row: number) => ({ x: (row + 0.5) * 16, y: -(col + 0.5) * 16 });
/** The light nearest a point of the view. */
const nearest = (ls: readonly OpenLight[], x: number, y: number) => [...ls].sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0];
/** Run `frames` frames, keeping each frame's fire lights. */
function run(light: BattleLight, w: World, frames: number, each?: (i: number) => number | void): FireLight[][] {
  const out: FireLight[][] = [];
  for (let i = 0; i < frames; i++) out.push(firesOf(frame(light, w, DT, (each?.(i) as number | undefined) ?? 0)).map((l) => ({ ...l })));
  return out;
}
/** With the breath held still, for what is measured against size. */
function still<T>(fn: () => T): T {
  const [f, p] = [LIGHT.fire.breath, LIGHT.plasma.breath];
  (LIGHT.fire as { breath: number }).breath = 0;
  (LIGHT.plasma as { breath: number }).breath = 0;
  try {
    return fn();
  } finally {
    (LIGHT.fire as { breath: number }).breath = f;
    (LIGHT.plasma as { breath: number }).breath = p;
  }
}
const isFire = (l: OpenLight) => l.color[0] > 0.9 && l.color[1] > 0.4 && l.color[1] < 0.72 && l.color[2] < 0.25;
const isPlasma = (l: OpenLight) => l.color[2] === 1 && l.color[0] > l.color[1];

describe('colours: as the flames and the pools are drawn', () => {
  const rgb = (hex: number) => [(hex >> 16) & 0xff, (hex >> 8) & 0xff, hex & 0xff].map((v) => Math.round((v / 255) * 1000) / 1000);
  it("fire's orange and amber are the flames' own bands; plasma's violet is the pools'", () => {
    expect(LIGHT.fire.color).toEqual(rgb(FLAME_RAMP.find((s) => s.heat === 104)!.color));
    expect(LIGHT.fire.big).toEqual(rgb(FLAME_RAMP.find((s) => s.heat === 142)!.color));
    expect(LIGHT.plasma.color).toEqual(rgb(Number.parseInt(PAL.plasma.slice(1), 16)));
  });
});

describe('what burns is a light, of its colour, at its place', () => {
  /** Each kind set up on its own in a clear battle, and the light found where it burns after two seconds. */
  const kinds: { name: string; plasma: boolean; set: (w: World) => { x: number; y: number } }[] = [
    {
      name: 'a burning tile',
      plasma: false,
      set: (w) => {
        const t = tileAhead(w, 8, 3);
        fireAt(w, t.col, t.row);
        return viewOf(t.col, t.row);
      },
    },
    {
      name: 'a burning wreck',
      plasma: false,
      set: (w) => {
        const t = tileAhead(w, 8, -3);
        fireAt(w, t.col, t.row, { fuel: 7, smokes: true });
        return viewOf(t.col, t.row);
      },
    },
    {
      name: 'a burning unit',
      plasma: false,
      set: (w) => {
        const e = spawnEnemy(w, 'lightTank', w.behemoth.x + 120, w.behemoth.y + 50);
        e.burn = { dps: 0, left: 99, spec: WEAPONS.heavyCannon.projectile as never };
        return { x: viewX(e.x, e.y), y: viewY(e.x) };
      },
    },
    {
      name: 'a plasma pool',
      plasma: true,
      set: (w) => {
        const spec = WEAPONS.plasmaThrower.projectile as Extract<typeof WEAPONS.plasmaThrower.projectile, { kind: 'shell' }>;
        const [x, y] = [w.behemoth.x + 110, w.behemoth.y - 60];
        spawnPool(w, x, y, spec, { ...spec.pool!, duration: 99 });
        return { x: viewX(x, y), y: viewY(x) };
      },
    },
    {
      name: "plasma burning on the hull's treads",
      plasma: true,
      set: (w) => {
        const b = w.behemoth;
        const spec = WEAPONS.plasmaThrower.projectile as Extract<typeof WEAPONS.plasmaThrower.projectile, { kind: 'shell' }>;
        // Beside the hull's middle, reaching under its side.
        const [x, y] = [b.x, b.y + 22];
        spawnPool(w, x, y, spec, { ...spec.pool!, duration: 99 });
        const on = closestInBox(groundBox(b), x, y);
        return { x: viewX(on.x, on.y), y: viewY(on.x) };
      },
    },
  ];

  for (const quality of ['full', 'low'] as const) {
    for (const kind of kinds) {
      it(`${kind.name} (${quality})`, async () => {
        await at(quality);
        const w = battle();
        const where = kind.set(w);
        const light = battleLight(w);
        const frames = run(light, w, 120);
        const l = nearest(frames.at(-1)!, where.x, where.y)!;
        expect(l, 'no light').toBeDefined();
        expect(Math.hypot(l.x - where.x, l.y - where.y)).toBeLessThan(0.5);
        expect(kind.plasma ? isPlasma(l) : isFire(l), `colour ${l.color}`).toBe(true);
        expect(l.strength).toBeGreaterThan(0.05);
      });
    }
  }

  it('at off none is worked: nothing is handed to the layer, and what burns is lit afresh when the light comes back', async () => {
    await at('off');
    expect(lightQuality()).toBe('off');
    const w = battle();
    for (const kind of kinds) kind.set(w);
    const light = battleLight(w);
    const render = vi.fn();
    (light.pilot as unknown as { layer: { render: () => void } }).layer = { render };
    for (let i = 0; i < 120; i++) light.update(DT, w);
    expect(light.last).toBeNull();
    expect(render).not.toHaveBeenCalled();
    // Back at full: from nothing, not from where it stood.
    await at('full');
    const first = firesOf(frame(light, w));
    for (const l of first) expect(l.strength).toBeLessThan(0.01);
  });
});

describe('a light comes up with its fire and goes down as it dies', () => {
  it('never at full in its first frame, never gone in one; a building is more than a hedge; more fires brighter, never white', async () => {
    await at('full');
    still(() => {
      const w = battle();
      const t = tileAhead(w, 8, 3);
      const tile = w.terrain.tile(t.col, t.row)!;
      tile.mat = 'building';
      fireAt(w, t.col, t.row);
      const light = battleLight(w);
      const up = run(light, w, 240).map((ls) => ls[0]?.strength ?? 0);
      const full = up.at(-1)!;
      expect(full).toBeGreaterThan(0.1);
      expect(up[0]).toBeLessThan(full * 0.05);
      // Up over a second or two, never by much in a frame.
      for (let i = 1; i < up.length; i++) expect(up[i]! - up[i - 1]!).toBeLessThan(STEADY.strength);
      expect(up[30]!).toBeLessThan(full * 0.6);
      // It burns out: the sim forgets it at once; the light goes down over a second or two.
      w.fires.clear();
      const down = run(light, w, 240).map((ls) => ls[0]?.strength ?? 0);
      expect(down[0]!).toBeGreaterThan(full * 0.9);
      for (let i = 1; i < down.length; i++) expect(down[i - 1]! - down[i]!).toBeLessThan(STEADY.strength);
      expect(down[30]!).toBeGreaterThan(0.2 * full);
      expect(down.at(-1)!).toBe(0);

      // A hedge on the same tile, burning as long: less light.
      tile.mat = 'hedgerow';
      fireAt(w, t.col, t.row);
      const hedge = run(light, w, 240).at(-1)![0]!.strength;
      expect(hedge).toBeLessThan(full * 0.6);

      // Nine houses in the one square: brighter than one, short of white.
      w.fires.clear();
      run(light, w, 240);
      const sq = LIGHT.fire.cell / 16;
      const c0 = Math.ceil(t.col / sq) * sq;
      const r0 = Math.floor(t.row / sq) * sq;
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) fireAt(w, c0 + c, r0 + r);
      for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) w.terrain.tile(c0 + c, r0 + r)!.mat = 'building';
      const nine = run(light, w, 240).at(-1)!;
      expect(nine.length).toBe(1);
      expect(nine[0]!.strength).toBeGreaterThan(full * 1.3);
      expect(nine[0]!.strength).toBeLessThanOrEqual(LIGHT.fire.strength);
    });
  });

  it('a burning district never whites out: on level ground what every fire light adds stays well short of white', async () => {
    await at('full');
    const w = battle();
    const t = tileAhead(w, 4, -10);
    for (let c = 0; c < 25; c++) for (let r = 0; r < 20; r++) fireAt(w, t.col + c, t.row + r);
    const light = battleLight(w, 'night');
    const ls = run(light, w, 240).at(-1)!;
    expect(ls.length).toBe(LIGHT.fire.most);
    let most = { light: 0, added: 0 };
    for (let x = 0; x < 336; x += 4) {
      for (let y = corner(w).y + 104; y < corner(w).y + 104 + 324; y += 4) {
        // A light's share on level ground at most (its fall alone: square under it, a slope at most 1).
        const share = (l: OpenLight) => Math.max(0, 1 - ((l.x - x) ** 2 + (l.y - y) ** 2) / l.reach ** 2) ** 2;
        const sum = ls.reduce((s, l) => s + l.strength * share(l), 0);
        const added = ls.reduce((s, l) => s + (l.add ?? 0) * l.strength * share(l), 0);
        most = { light: Math.max(most.light, sum), added: Math.max(most.added, added) };
      }
    }
    expect(most.added).toBeGreaterThan(0.2);
    expect(most.added).toBeLessThan(0.75);
    expect(most.light).toBeLessThan(1);
  });
});

describe('bounded: however many burn, a few lights, and room for the others', () => {
  /** `n` fires in a block ahead of the hull, by night, with the battle's own lights alight. */
  function scene(n: number, extra: boolean): { w: World; light: BattleLight } {
    const w = battle(1, 'night');
    const t = tileAhead(w, 2, -10);
    for (let i = 0; i < n; i++) fireAt(w, t.col + Math.floor(i / 20), t.row + (i % 20));
    // A few vehicles, close, their headlights lit.
    const b = w.behemoth;
    for (let i = 0; i < 4; i++) spawnEnemy(w, 'lightTank', b.x + 60 + 15 * i, b.y - 45 + 30 * i);
    const light = battleLight(w, 'night');
    if (extra) {
      light.lights.blast(b.x + 90, b.y + 30, 12, 9);
      light.lights.flash(b.x + 60, b.y - 20, 'big', 9);
    }
    return { w, light };
  }

  for (const n of [1, 10, 100, 500]) {
    it(`${n} fires hand the layer no more than LIGHT.fire.most fire lights`, async () => {
      await at('full');
      const { w, light } = scene(n, false);
      const frames = run(light, w, 180);
      for (const f of frames) expect(f.length).toBeLessThanOrEqual(LIGHT.fire.most);
      const last = frames.at(-1)!.length;
      if (n === 1) expect(last).toBe(1);
      else if (n >= 100) expect(last).toBe(LIGHT.fire.most);
      else expect(last).toBeGreaterThan(1);
    });
  }

  it('a plasma pool in a burning town keeps its light: plasma has its own few', async () => {
    await at('full');
    const { w, light } = scene(500, false);
    const spec = WEAPONS.plasmaThrower.projectile as Extract<typeof WEAPONS.plasmaThrower.projectile, { kind: 'shell' }>;
    spawnPool(w, w.behemoth.x + 80, w.behemoth.y + 40, spec, { ...spec.pool!, duration: 99 });
    const ls = run(light, w, 180).at(-1)!;
    expect(ls.filter(isPlasma).length).toBe(1);
    expect(ls.filter(isFire).length).toBe(LIGHT.fire.most);
    expect(ls.length).toBeLessThanOrEqual(LIGHT.fire.most + LIGHT.plasma.most);
  });

  it("with 500 burning, a blast, a muzzle flash, the hull's lamps, and four vehicles' headlights are among the first 32, and the blast and the lamps throw their shadows as without the fire", async () => {
    await at('full');
    const lit = (f: OpenFrame) => f.lights!.slice(0, 32);
    const throws = (f: OpenFrame) => {
      const first = lit(f);
      const t = shadowCasters([...first, ...f.lines!], f.casters);
      return first.map((l, i) => ({ l, throws: t[i]! })).filter(({ l }) => !('key' in l));
    };
    const burning = scene(500, true);
    run(burning.light, burning.w, 180);
    const f = burning.light.last!;
    const none = scene(0, true);
    run(none.light, none.w, 180);
    const g = none.light.last!;
    // Everything of today's is there in the first 32: the blast, the flash, the hull's three lamps, eight headlights.
    expect(lit(f).filter((l) => !('key' in l)).length).toBe(2 + 3 + 8);
    expect(f.lights!.length).toBeLessThanOrEqual(32);
    // The blast's, the flash's, and the lamps' shadows are as without the fire.
    const own = (list: ReturnType<typeof throws>) => list.filter(({ l }) => !(l.spot && l.reach === LIGHT.headlights.reach)).map(({ throws }) => throws);
    expect(own(throws(f))).toEqual(own(throws(g)));
    expect(own(throws(f)).every(Boolean)).toBe(true);
  });
});

describe('steady: a burning district never jumps, flashes, or blinks', () => {
  /** Every light of each frame against the frame before, by its name: none moves or changes by more than `STEADY`, none comes or goes but from nothing. */
  function expectSteady(frames: FireLight[][]): void {
    for (let i = 1; i < frames.length; i++) {
      const before = new Map(frames[i - 1]!.map((l) => [l.key, l]));
      const now = new Map(frames[i]!.map((l) => [l.key, l]));
      for (const [key, l] of now) {
        const p = before.get(key);
        if (!p) {
          expect(l.strength, `${key} came in at frame ${i}`).toBeLessThan(STEADY.strength);
          continue;
        }
        expect(Math.hypot(l.x - p.x, l.y - p.y), `${key} moved at frame ${i}`).toBeLessThan(STEADY.move);
        expect(Math.abs(l.strength - p.strength), `${key}'s strength at frame ${i}`).toBeLessThan(STEADY.strength);
        expect(Math.abs(l.reach - p.reach), `${key}'s reach at frame ${i}`).toBeLessThan(STEADY.reach);
        expect(Math.abs(l.z - p.z), `${key}'s height at frame ${i}`).toBeLessThanOrEqual(STEADY.z);
      }
      for (const [key, p] of before) if (!now.has(key)) expect(p.strength, `${key} went at frame ${i}`).toBeLessThan(STEADY.strength);
    }
  }

  /** A district: two hundred fires in patches over a long stretch of the field ahead, more squares of them than the bound, and some pools. */
  function district(): World {
    const w = battle();
    const t = tileAhead(w, 4, -10);
    for (let c = 0; c < 60; c += 1) for (let r = 0; r < 20; r++) if (((c >> 2) + (r >> 2)) % 2 === 0 && (c * 7 + r * 3) % 5 !== 0) fireAt(w, t.col + c, t.row + r);
    const spec = WEAPONS.plasmaThrower.projectile as Extract<typeof WEAPONS.plasmaThrower.projectile, { kind: 'shell' }>;
    for (let i = 0; i < 4; i++) spawnPool(w, w.behemoth.x + 100 + 40 * i, w.behemoth.y + 70, spec, { ...spec.pool!, duration: 99 });
    return w;
  }

  it('as the view scrolls up past it (faster than the hull drives)', async () => {
    await at('full');
    const w = district();
    const light = battleLight(w);
    run(light, w, 120);
    // 1 px a frame for 12 s: 720 px, the whole district past and out of the view.
    const frames = run(light, w, 720, (i) => i);
    expectSteady(frames);
    const keys = new Set(frames.flatMap((ls) => ls.map((l) => l.key)));
    // Squares came into the few handed on and left them as it went.
    expect(keys.size).toBeGreaterThan(LIGHT.fire.most);
  });

  it('as one fire is added, and as one burns out, frame by frame over a few seconds', async () => {
    await at('full');
    const w = district();
    const light = battleLight(w);
    run(light, w, 180);
    const t = tileAhead(w, 4, -10);
    // One more catches at the edge of a patch, then another one burns out.
    const frames = run(light, w, 360, (i) => {
      if (i === 30) fireAt(w, t.col + 3, t.row + 4);
      if (i === 180) w.fires.delete(fireKey(t.col + 1, t.row + 1));
    });
    expectSteady(frames);
  });

  it("which fires throw shadows does not change from frame to frame with nothing else happening", async () => {
    await at('full');
    const w = district();
    const light = battleLight(w);
    run(light, w, 240);
    const frames = run(light, w, 300);
    const shadows = frames.map((ls) => ls.filter((l) => l.shadows).map((l) => l.key).sort().join(' '));
    expect(new Set(shadows).size).toBe(1);
    expect(shadows[0]!.split(' ').length).toBe(LIGHT.casters);
  });
});

describe('alive: it breathes, never a strobe', () => {
  it('a fire breathes within a fifth of itself, two side by side out of step; plasma steadier', async () => {
    expect(LIGHT.fire.breath).toBeLessThanOrEqual(0.2);
    expect(LIGHT.plasma.breath).toBeLessThan(LIGHT.fire.breath);
    await at('full');
    const w = battle();
    const t = tileAhead(w, 8, 0);
    const sq = LIGHT.fire.cell / 16;
    // Two fires a square apart: two lights.
    const c0 = Math.ceil(t.col / sq) * sq;
    for (const c of [c0, c0 + sq]) {
      fireAt(w, c, t.row);
      w.terrain.tile(c, t.row)!.mat = 'building';
    }
    const light = battleLight(w);
    run(light, w, 300);
    const byY = (ls: FireLight[]) => [...ls].sort((p, q) => p.y - q.y);
    const steady = still(() => byY(firesOf(frame(light, w, 0))).map((l) => l.strength));
    expect(steady.length).toBe(2);
    const frames = run(light, w, 1200);
    const series = [0, 1].map((i) => frames.map((ls) => byY(ls)[i]!.strength));
    for (const [i, s] of series.entries()) {
      const base = steady[i]!;
      for (const v of s) {
        expect(v).toBeLessThanOrEqual(base * (1 + LIGHT.fire.breath) + 1e-9);
        expect(v).toBeGreaterThanOrEqual(base * (1 - LIGHT.fire.breath) - 1e-9);
      }
      // It does move: more than a tenth of its breath.
      expect(Math.max(...s) - Math.min(...s)).toBeGreaterThan(base * LIGHT.fire.breath * 0.2);
    }
    // Out of step: how the two move together over twenty seconds.
    const mean = (s: number[]) => s.reduce((p, v) => p + v, 0) / s.length;
    const [ma, mb] = series.map(mean);
    const cov = series[0]!.reduce((p, v, i) => p + (v - ma!) * (series[1]![i]! - mb!), 0);
    const sd = series.map((s, j) => Math.sqrt(s.reduce((p, v) => p + (v - [ma, mb][j]!) ** 2, 0)));
    expect(Math.abs(cov / (sd[0]! * sd[1]!))).toBeLessThan(0.5);
  });
});

describe('the same battle gives the same lights', () => {
  async function played(): Promise<string[]> {
    await at('full');
    const w = battle(37, 'night');
    devFire(w);
    devWreck(w);
    devPlasma(w);
    const light = battleLight(w, 'night');
    const out: string[] = [];
    for (let i = 0; i < 600; i++) {
      stepWorld(w, demoCommand(w));
      out.push(JSON.stringify(firesOf(frame(light, w))));
    }
    return out;
  }

  it('stepped twice, frame for frame', async () => {
    const [one, two] = [await played(), await played()];
    expect(one.some((f) => f !== '[]')).toBe(true);
    expect(two).toEqual(one);
  }, 20_000);
});

describe('low: the same lights, fewer throwing shadows', () => {
  it("by LIGHT.lowCasters, by day; by night the hull's lamps keep theirs", async () => {
    const throwing = (f: OpenFrame) => shadowCasters([...f.lights!, ...f.lines!], f.casters).filter(Boolean).length;
    const fireShadows = (f: OpenFrame) => firesOf(f).filter((l) => l.shadows).length;
    const counts: Record<string, { all: number; fire: number; lights: number }> = {};
    for (const quality of ['full', 'low'] as const) {
      for (const time of ['noon', 'night'] as const) {
        await at(quality);
        const w = battle(1, time === 'night' ? 'night' : undefined);
        const t = tileAhead(w, 2, -10);
        for (let i = 0; i < 300; i++) fireAt(w, t.col + Math.floor(i / 20), t.row + (i % 20));
        const light = battleLight(w, time);
        run(light, w, 120);
        const f = light.last!;
        counts[`${quality} ${time}`] = { all: throwing(f), fire: fireShadows(f), lights: firesOf(f).length };
      }
    }
    expect(counts['full noon']).toEqual({ all: LIGHT.casters, fire: LIGHT.casters, lights: LIGHT.fire.most });
    expect(counts['low noon']).toEqual({ all: LIGHT.lowCasters, fire: LIGHT.lowCasters, lights: LIGHT.fire.most });
    // By night the hull's three spotlights throw theirs first.
    expect(counts['full night']).toEqual({ all: LIGHT.casters, fire: LIGHT.casters - 3, lights: LIGHT.fire.most });
    expect(counts['low night']).toEqual({ all: LIGHT.lowCasters, fire: Math.max(0, LIGHT.lowCasters - 3), lights: LIGHT.fire.most });
  });
});

describe('the sim is untouched by the light of what burns', () => {
  /** A battle with a village, a wreck, and a pool set burning by the dev hooks, stepped 15 s with the light worked every frame at `quality` (not at off): a hash of what the sim holds. */
  async function played(quality: 'full' | 'low' | 'off'): Promise<{ hash: string; fires: number; most: number }> {
    await at(quality);
    const w = battle(37, 'night');
    w.encounter.off = false;
    devFire(w);
    devWreck(w);
    devPlasma(w);
    const light = battleLight(w, 'night');
    let [fires, most] = [0, 0];
    for (let i = 0; i < 900; i++) {
      stepWorld(w, demoCommand(w));
      if (quality === 'off') light.update(DT, w);
      else most = Math.max(most, firesOf(frame(light, w)).length);
      fires = Math.max(fires, w.fires.size);
    }
    const b = w.behemoth;
    const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.reactor, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp]), [...w.fires.keys()], w.pools.map((p) => [p.x, p.y, p.age])]));
    return { hash, fires, most };
  }

  it('the same seeded battle with fire and plasma gives the same state hash at full, low, and off', async () => {
    const off = await played('off');
    const full = await played('full');
    expect(off.fires).toBeGreaterThan(5);
    expect(full.most).toBeGreaterThan(1);
    expect(full.hash).toBe(off.hash);
    expect((await played('low')).hash).toBe(off.hash);
  }, 30_000);
});
