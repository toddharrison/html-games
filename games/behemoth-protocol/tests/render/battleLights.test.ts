import type Phaser from 'phaser';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fnv1a } from '@html-games/core';
import { MAX_LIGHTS, MAX_LINES, type OpenFrame, type OpenLight, type OpenLine } from '@html-games/light/webgl';
import { battleLayout, RESOLUTION } from '../../src/config';
import { LIGHT } from '../../src/content/tuning';
import { WEAPONS } from '../../src/content/weapons';
import { demoCommand } from '../../src/input/demoBot';
import { FLAME_RAMP, HOT_RAMP } from '../../src/render/effects/flameField';
import { LaserView } from '../../src/render/views/laserView';
import { NOTHING_DRAWN, type BeamKind, type Drawn, type DrawnBeam } from '../../src/render/light/drawn';
import { rampColor } from '../../src/render/light/lights';
import { BattleLight, type LightPilot } from '../../src/render/light/pilot';
import { startLight } from '../../src/render/light/lightSwitch';
import { PAL } from '../../src/render/palette';
import { PinnedLines } from '../../src/render/effects/pinnedLines';
import { TILE } from '../../src/render/views/tileFrames';
import { igniteReactor } from '../../src/sim/behemoth';
import { devEmp, devFire, devLasers } from '../../src/sim/dev';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld, stepWorld, type World } from '../../src/sim/world';
import { viewX, viewY } from '../../src/viewTransform';
import { hush } from '../sim/hush';

/**
 * The battle's own lights (SPEC §11.5 "The lights"; docs/features/12-battle-lights.md "The battle's own
 * lights, and no light that pops"): every beam a line of light, the reactor's glow, the EMP's
 * pulse, the detonation, what section 3 left unlit, and the fade every light goes through.
 */

// The pilot and the views are Phaser code; nothing here draws.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, GameObjects: { Image: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const LAYOUT = battleLayout(RESOLUTION, TILE);
const DT = 1 / 60;
/** The most a place or a shade may move in a frame (60 a second). */
const STEP = DT / LIGHT.fade.seconds + 1e-9;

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

/** A clear battle (or a night one), nothing coming, the hull's guns quiet. */
function battle(seed = 1, condition?: 'night'): World {
  const w = createWorld({ frameWidth: 324, fieldRows: 21, seed, behemoth: newRun(seed, 'class2').behemoth, ...(condition ? { condition } : {}) });
  w.encounter.off = true;
  hush(w);
  return w;
}

function battleLight(w: World, time: BattleLight['time'] = 'noon'): BattleLight {
  standInImageData();
  const scene = { textures: { exists: () => false }, cameras: { main: { scrollX: 0, scrollY: 0 } }, children: { list: [] } } as unknown as Phaser.Scene;
  const light = new BattleLight({ look: 'soft', layer: { render: () => {} } } as unknown as LightPilot, scene, LAYOUT, w);
  light.time = time;
  return light;
}

/** The height picture's corner as the battle's camera puts it (as tests/render/fireLight.test.ts). */
const corner = (w: World) => ({ x: -104, y: Math.floor(viewY(w.behemoth.x) - 0.75 * LAYOUT.height) - 104 });

/** One frame of the light, `dt` on, with what the views drew: what the layer was handed. */
function frame(light: BattleLight, w: World, drawn: Drawn = NOTHING_DRAWN, dt = DT): OpenFrame {
  const c = corner(w);
  light.light(c.x, c.y, w, dt, drawn);
  return light.last!;
}

/** Each light and line handed, by its name. */
function named(light: BattleLight): { lights: Map<string, OpenLight>; lines: Map<string, OpenLine> } {
  const f = light.last!;
  return { lights: new Map(light.lastKeys.lights.map((k, i) => [k, f.lights![i]!])), lines: new Map(light.lastKeys.lines.map((k, i) => [k, f.lines![i]!])) };
}

/** A Phaser graphics object stood in for: it takes every call and draws nothing. */
function standInScene(): Phaser.Scene {
  const g: Record<string, unknown> = {};
  for (const m of ['setDepth', 'setBlendMode', 'clear', 'lineStyle', 'lineBetween', 'beginPath', 'moveTo', 'lineTo', 'strokePath']) g[m] = () => g;
  return { add: { graphics: () => g } } as unknown as Phaser.Scene;
}
const fx = { laserSpark: () => {}, arcSparks: () => {}, airburstAt: () => {} } as never;

const rgb = (hex: string | number) => {
  const n = typeof hex === 'number' ? hex : Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 0xff, (n >> 8) & 0xff, n & 0xff].map((v) => Math.round((v / 255) * 1000) / 1000);
};

describe('colours: as each thing is drawn', () => {
  it("each beam's colour is its picture's, the reactor's and the EMP's their cyan, the flames' the fire's and the enemy's torch blue", () => {
    const B = LIGHT.beams;
    // The pulse laser and the heavy laser in their cyan glow; the beam laser and point defence in their pale line; the bolts in their cyan.
    for (const k of [B.pulse, B.heavy, B.arc, B.tesla]) expect(k.color).toEqual(rgb(PAL.glow));
    for (const k of [B.beam, B.pd]) expect(k.color).toEqual(rgb(PAL.glowHot));
    expect(LIGHT.reactor.color).toEqual(rgb(PAL.glow));
    expect(LIGHT.emp.color).toEqual(rgb(PAL.glow));
    expect(LIGHT.flames.color).toEqual(rgb(FLAME_RAMP.find((s) => s.heat === 104)!.color));
    expect(LIGHT.flames.hot).toEqual(rgb(HOT_RAMP.find((s) => s.heat === 142)!.color));
  });

  it('a beam is narrow: about a tile to either side, a little more where it lands', () => {
    for (const kind of ['pulse', 'beam', 'heavy', 'pd', 'arc', 'tesla'] as const) {
      const k = LIGHT.beams[kind];
      expect(k.reach).toBeGreaterThanOrEqual(10);
      expect(k.reach).toBeLessThanOrEqual(24);
      expect(k.add * k.strength).toBeLessThanOrEqual(1);
    }
    expect(LIGHT.beams.end.reach).toBeGreaterThan(1);
    expect(LIGHT.beams.end.reach).toBeLessThan(2);
  });
});

describe('every beam is a line of light of its colour, where it is drawn, for as long as it is drawn', () => {
  /** The beam's line as handed, and where its picture runs (view px), frame by frame. */
  interface Seen {
    drawn: DrawnBeam[];
    key: string | undefined;
    line: OpenLine | undefined;
  }
  /** Each kind fired once in a quiet battle by its own view, which draws it frame by frame from a muzzle at `from`. */
  const kinds: { name: string; kind: BeamKind; fire: (views: { lasers: LaserView; pinned: PinnedLines }, from: { x: number; y: number }) => void }[] = [
    { name: 'the pulse laser', kind: 'pulse', fire: ({ lasers }, p) => lasers.pulse('flankL', WEAPONS.pulseLaser, { x0: p.x, y0: p.y, x1: p.x + 90, y1: p.y + 10, hit: false }) },
    { name: 'the beam laser', kind: 'beam', fire: ({ lasers }, p) => lasers.pulse('prow', WEAPONS.beamLaser, { x0: p.x, y0: p.y, x1: p.x + 150, y1: p.y, hit: false }) },
    { name: 'the heavy laser', kind: 'heavy', fire: ({ lasers }, p) => lasers.pulse('turret', WEAPONS.heavyLaser, { x0: p.x, y0: p.y, x1: p.x + 200, y1: p.y - 20, hit: false }) },
    { name: 'point defence by laser', kind: 'pd', fire: ({ pinned }, p) => pinned.pdLine({ x: p.x + 50, y: p.y + 30 }, false, () => p, p) },
    { name: 'the arc projector', kind: 'arc', fire: ({ pinned }, p) => pinned.bolt([p, { x: p.x + 80, y: p.y }, { x: p.x + 110, y: p.y + 30 }], true, false, () => p) },
    { name: 'the tesla coil', kind: 'tesla', fire: ({ pinned }, p) => pinned.bolt([p, { x: p.x + 50, y: p.y + 10 }], false, false, () => p) },
  ];

  for (const quality of ['full', 'low'] as const) {
    for (const { name, kind, fire } of kinds) {
      it(`${name}, at ${quality}`, async () => {
        await at(quality);
        const w = battle(1, 'night');
        const light = battleLight(w, 'night');
        const scene = standInScene();
        const views = { lasers: new LaserView(scene, fx), pinned: new PinnedLines(scene, fx) };
        const from = { x: w.behemoth.x + 20, y: w.behemoth.y };
        // The muzzle as drawn: the slot's, pointing along the beam it fired.
        const muzzle = () => ({ x: from.x, y: from.y, angle: 0 });
        fire(views, from);
        const seen: Seen[] = [];
        for (let i = 0; i < 40; i++) {
          views.lasers.update(DT, (slot) => ({ ...muzzle(), angle: slot === 'flankL' ? Math.atan2(10, 90) : slot === 'turret' ? Math.atan2(-20, 200) : 0 }));
          views.pinned.update(DT);
          const drawn = [...views.lasers.drawn, ...views.pinned.drawn];
          frame(light, w, { ...NOTHING_DRAWN, beams: drawn });
          const [key, line] = [...named(light).lines][0] ?? [];
          seen.push({ drawn: drawn.map((d) => ({ ...d })), key, line });
        }
        // Drawn for some frames, then not: a line for exactly those frames.
        const drawnFor = seen.filter((s) => s.drawn.length > 0).length;
        expect(drawnFor).toBeGreaterThan(2);
        for (const s of seen) {
          expect(!!s.line, `drawn ${s.drawn.length}`).toBe(s.drawn.length > 0);
          if (!s.line) continue;
          const d = s.drawn.find((b) => b.key === s.key)!;
          expect(s.line.color).toEqual(LIGHT.beams[kind].color);
          expect(s.line.reach).toBe(LIGHT.beams[kind].reach);
          // From clear of the muzzle as drawn to where it ends as drawn.
          expect(Math.hypot(s.line.x0 - viewX(d.x0, d.y0), s.line.y0 - viewY(d.x0))).toBeCloseTo(LIGHT.beams.clear, 6);
          expect(s.line.x1).toBeCloseTo(viewX(d.x1, d.y1), 9);
          expect(s.line.y1).toBeCloseTo(viewY(d.x1), 9);
          // Its strength the picture's own as it holds and fades.
          expect(s.line.strength).toBeCloseTo(LIGHT.beams[kind].strength * d.strength, 9);
        }
        // From the frame it is first drawn: a beam is a flash, as its picture is.
        expect(seen[0]!.line?.strength).toBeCloseTo(LIGHT.beams[kind].strength, 9);
      });
    }
  }

  it("the laser tower's beam is a line as before (LIGHT.beam), eased in and out", async () => {
    await at('full');
    const w = battle();
    w.lanes.push({ id: 7, x0: w.behemoth.x + 200, y0: w.behemoth.y, sx: w.behemoth.x + 150, sy: w.behemoth.y, x1: w.behemoth.x, y1: w.behemoth.y, half: 8, phase: 'aim', t: 0.5, span: 1, beam: 1, d: 30, struck: [], tile: -1 });
    const light = battleLight(w);
    frame(light, w);
    expect(light.last!.lines).toEqual([]);
    w.lanes[0]!.phase = 'beam';
    const strengths: number[] = [];
    for (let i = 0; i < 20; i++) strengths.push(frame(light, w).lines![0]?.strength ?? 0);
    w.lanes[0]!.done = true;
    for (let i = 0; i < 20; i++) strengths.push(frame(light, w).lines![0]?.strength ?? 0);
    expect(Math.max(...strengths)).toBeCloseTo(LIGHT.beam.strength, 9);
    expect(light.last!.lines![0]?.reach ?? LIGHT.beam.reach).toBe(LIGHT.beam.reach);
    for (let i = 1; i < strengths.length; i++) expect(Math.abs(strengths[i]! - strengths[i - 1]!)).toBeLessThanOrEqual(LIGHT.beam.strength * STEP);
    expect(strengths.at(-1)).toBe(0);
  });

  it('a beam lands as a light of its own, wider than its line and as strong again there', async () => {
    await at('full');
    const w = battle();
    const light = battleLight(w);
    const b = w.behemoth;
    const beam: DrawnBeam = { key: 'laser:turret', kind: 'heavy', x0: b.x + 20, y0: b.y, x1: b.x + 200, y1: b.y, strength: 1 };
    frame(light, w, { ...NOTHING_DRAWN, beams: [beam] });
    const { lights, lines } = named(light);
    const line = lines.get('laser:turret')!;
    const end = lights.get('laser:turret:end')!;
    expect(end).toMatchObject({ x: line.x1, y: line.y1, reach: line.reach * LIGHT.beams.end.reach, strength: line.strength * LIGHT.beams.end.strength, shadows: false });
    expect(end.color).toEqual(line.color);
  });

  it('at off none is worked and nothing is handed', async () => {
    await at('off');
    const w = battle();
    const light = battleLight(w);
    const b = w.behemoth;
    light.update(DT, w, { ...NOTHING_DRAWN, beams: [{ key: 'laser:turret', kind: 'heavy', x0: b.x, y0: b.y, x1: b.x + 200, y1: b.y, strength: 1 }], reactor: { x: b.x, y: b.y } });
    light.lights.emp(b.x, b.y, 130, 0.42, 0.84);
    light.lights.detonation(b.x, b.y);
    light.update(DT, w);
    expect(light.last).toBeNull();
  });
});

describe('more beams than the layer takes lines: the strongest are lines, and none blinks', () => {
  /** `n` beams of the hull's, each its own strength (constant: a beam laser held), side by side. */
  const beams = (w: World, n: number, from = 0): DrawnBeam[] =>
    Array.from({ length: n }, (_, i) => ({ key: `beam:${from + i}`, kind: 'beam' as const, x0: w.behemoth.x + 20, y0: w.behemoth.y - 60 + 10 * i, x1: w.behemoth.x + 220, y1: w.behemoth.y - 60 + 10 * i, strength: 0.3 + 0.05 * (from + i) }));

  it('of a dozen, the eight strongest; a beam that starts or stops moves no other line by more than the fade allows, and one that gains or loses a line eases', async () => {
    await at('full');
    const w = battle();
    const light = battleLight(w);
    let drawn = beams(w, 12);
    frame(light, w, { ...NOTHING_DRAWN, beams: drawn });
    const kept = () => [...named(light).lines.keys()];
    expect(kept().length).toBe(MAX_LINES);
    expect(new Set(kept())).toEqual(new Set(drawn.slice(4).map((d) => d.key)));
    for (let i = 0; i < 30; i++) frame(light, w, { ...NOTHING_DRAWN, beams: drawn });
    // A stronger one starts (frame 0), and later the strongest stops (frame 40).
    const history: Map<string, OpenLine>[] = [named(light).lines];
    for (let i = 0; i < 90; i++) {
      if (i === 0) drawn = [...drawn, ...beams(w, 1, 20)];
      if (i === 40) drawn = drawn.filter((d) => d.key !== 'beam:20');
      frame(light, w, { ...NOTHING_DRAWN, beams: drawn });
      history.push(named(light).lines);
      expect(light.last!.lines!.length).toBeLessThanOrEqual(MAX_LINES);
    }
    for (let i = 1; i < history.length; i++) {
      for (const [key, l] of history[i]!) {
        if (key === 'beam:20') continue;
        const was = history[i - 1]!.get(key)?.strength ?? 0;
        const full = drawn.find((d) => d.key === key)?.strength ?? 1;
        expect(Math.abs(l.strength - was), `${key} at frame ${i}`).toBeLessThanOrEqual(LIGHT.beams.beam.strength * full * STEP + 1e-9);
      }
      // A line lost: it was nearly out the frame before.
      for (const [key, l] of history[i - 1]!) if (!history[i]!.has(key) && key !== 'beam:20') expect(l.strength, `${key} went at frame ${i}`).toBeLessThanOrEqual(LIGHT.beams.beam.strength * STEP + 1e-9);
    }
    // The newcomer took its line, the weakest gave up its own, and with the newcomer gone it came back.
    expect(history.slice(20, 40).every((h) => h.has('beam:20'))).toBe(true);
    expect(history[30]!.has('beam:4')).toBe(false);
    expect(history.at(-1)!.has('beam:4')).toBe(true);
  });
});

describe("the reactor's glow is a small light on the hull where it is drawn, following the picture", () => {
  it('of its colour, stronger with the charge, blazing on the fuse, out when the hull is not drawn, with no Math.random', async () => {
    await at('full');
    const w = battle(1, 'night');
    const light = battleLight(w, 'night');
    const b = w.behemoth;
    const at_ = { x: b.x - 15, y: b.y };
    const random = vi.spyOn(Math, 'random');
    const reactor = (drawn: Drawn = { ...NOTHING_DRAWN, reactor: at_ }) => {
      frame(light, w, drawn, 0);
      return named(light).lights.get('reactor');
    };
    const full = reactor()!;
    expect(full).toMatchObject({ x: viewX(at_.x, at_.y), y: viewY(at_.x), reach: LIGHT.reactor.reach, shadows: false });
    expect(full.color).toEqual(LIGHT.reactor.color);
    // Small: under the reactor's own number, never past a third of the noon sun.
    expect(full.strength).toBeLessThanOrEqual(LIGHT.reactor.strength);
    expect(full.strength).toBeLessThan(LIGHT.sun.noon.strength / 2);
    // Less charge, less glow (the slow pulse held still: no time passes).
    b.power.stored = b.power.max * 0.5;
    expect(reactor()!.strength).toBeLessThan(full.strength);
    // The fuse: a blaze, at full and wider.
    b.reactorFuse = 2;
    const blaze = reactor()!;
    expect(blaze.strength).toBeCloseTo(LIGHT.reactor.strength, 9);
    expect(blaze.reach).toBe(LIGHT.reactor.reach * LIGHT.reactor.blaze);
    b.reactorFuse = null;
    // The slow pulse, as time passes, never more than a frame's share of the pulse.
    const pulse: number[] = [];
    for (let i = 0; i < 120; i++) {
      w.time += DT;
      frame(light, w, { ...NOTHING_DRAWN, reactor: at_ });
      pulse.push(named(light).lights.get('reactor')!.strength);
    }
    expect(Math.max(...pulse) - Math.min(...pulse)).toBeGreaterThan(0.02);
    for (let i = 1; i < pulse.length; i++) expect(Math.abs(pulse[i]! - pulse[i - 1]!)).toBeLessThan(0.01);
    // The hull destroyed: its glow not drawn; the light eases out and is gone.
    const out: number[] = [];
    for (let i = 0; i < 20; i++) {
      frame(light, w, NOTHING_DRAWN);
      out.push(named(light).lights.get('reactor')?.strength ?? 0);
    }
    expect(out[0]).toBeGreaterThan(0);
    for (let i = 1; i < out.length; i++) expect(out[i]!).toBeLessThanOrEqual(out[i - 1]!);
    expect(out.at(-1)).toBe(0);
    expect(random).not.toHaveBeenCalled();
  });
});

describe("the EMP's pulse is a light rolling out with its ring", () => {
  it('moves out with the front frame by frame, is eased in and out, and is gone when the ring is', async () => {
    await at('full');
    const w = battle(1, 'night');
    const light = battleLight(w, 'night');
    const b = w.behemoth;
    const [sweep, linger, radius] = [0.42, 0.836, 130];
    frame(light, w);
    light.lights.emp(b.x, b.y, radius, sweep, linger);
    const [cx, cy] = [viewX(b.x, b.y), viewY(b.x)];
    const frames: { r: number; strength: number; n: number }[] = [];
    let t = 0;
    for (let i = 0; i < 100; i++) {
      light.lights.step(DT);
      t += DT;
      frame(light, w);
      const emp = [...named(light).lights].filter(([k]) => k.startsWith('emp:')).map(([, l]) => l);
      frames.push({ r: emp.length ? Math.hypot(emp[0]!.x - cx, emp[0]!.y - cy) : -1, strength: Math.max(0, ...emp.map((l) => l.strength)), n: emp.length });
      if (emp.length) {
        // On the ring's front as the picture draws it (a quadratic ease out over the sweep).
        const u = Math.min(1, t / sweep);
        expect(frames.at(-1)!.r).toBeCloseTo(radius * (0.05 + 0.95 * (1 - (1 - u) ** 2)), 6);
        for (const l of emp) expect(l.shadows).toBe(false);
        expect(emp[0]!.color).toEqual(LIGHT.emp.color);
      }
    }
    const lit = frames.filter((f) => f.n > 0);
    expect(lit[0]!.n).toBe(LIGHT.emp.lights);
    // Out with the front, never back.
    for (let i = 1; i < lit.length; i++) expect(lit[i]!.r).toBeGreaterThanOrEqual(lit[i - 1]!.r - 1e-9);
    // Eased in and out: never more than the fade allows from one frame to the next, from nothing and to nothing.
    const s = frames.map((f) => f.strength);
    for (let i = 1; i < s.length; i++) expect(Math.abs(s[i]! - s[i - 1]!), `frame ${i}`).toBeLessThanOrEqual(LIGHT.emp.strength * STEP);
    expect(s[0]).toBeLessThanOrEqual(LIGHT.emp.strength * STEP);
    // Gone when the ring is.
    const gone = frames.findIndex((f, i) => i > 0 && f.n === 0);
    expect(gone * DT).toBeGreaterThan(sweep + linger - 0.05);
    expect(gone * DT).toBeLessThan(sweep + linger + LIGHT.fade.seconds + 0.05);
  });
});

describe('the detonation is the biggest light in the game', () => {
  it("at the hull's last place, the strongest handed, first in the order and the first shadow from its first frame, cooling from white through the fireball's colours", async () => {
    await at('full');
    const w = battle(1, 'night');
    devFire(w);
    const light = battleLight(w, 'night');
    const b = w.behemoth;
    for (let i = 0; i < 120; i++) frame(light, w);
    light.lights.blast(b.x + 60, b.y, 20, 0.5);
    light.lights.detonation(b.x, b.y);
    const seen: OpenLight[] = [];
    for (let i = 0; i < 120; i++) {
      const f = frame(light, w);
      if (light.lastKeys.lights[0] !== 'detonation') break;
      const d = f.lights![0]!;
      seen.push(d);
      // The strongest through its white heat and the first third of its cooling (the hull's lamps outlast its last glow), and throwing its whole shadow every frame it is there.
      if (i * DT < LIGHT.detonation.hold + LIGHT.detonation.fall / 3) expect(Math.max(...f.lights!.slice(1).map((l) => l.strength))).toBeLessThanOrEqual(d.strength);
      expect(d.shadows).toBe(true);
      expect(d.shade).toBeUndefined();
      expect(d).toMatchObject({ x: viewX(b.x, b.y), y: viewY(b.x), reach: LIGHT.detonation.reach });
      light.lights.step(DT);
    }
    expect(seen.length * DT).toBeGreaterThan(LIGHT.detonation.hold + LIGHT.detonation.fall - 0.1);
    // Out-shines the noon sun at its height.
    expect(seen[0]!.strength).toBeGreaterThan(LIGHT.sun.noon.strength * 2);
    expect(seen[0]!.color).toEqual([1, 1, 1]);
    // Never a strobe: only ever down, never by much in a frame.
    for (let i = 1; i < seen.length; i++) {
      expect(seen[i]!.strength).toBeLessThanOrEqual(seen[i - 1]!.strength);
      expect(seen[i - 1]!.strength - seen[i]!.strength).toBeLessThan(0.05);
    }
    // Cooling: its blue goes first, then its green, through the fireball's own colours.
    for (let i = 1; i < seen.length; i++) for (const c of [1, 2]) expect(seen[i]!.color[c]).toBeLessThanOrEqual(seen[i - 1]!.color[c]! + 1e-9);
    const mid = seen[Math.floor(seen.length * 0.6)]!.color;
    expect(mid[0]).toBeGreaterThan(mid[1]);
    expect(mid[1]).toBeGreaterThan(mid[2]);
    for (const stop of FLAME_RAMP.slice(1)) expect(rampColor(stop.heat)).toEqual(rgb(stop.color).map((v) => expect.closeTo(v, 2)));
  });
});

describe('no light pops: a burning town by night as a blast, a beam, an EMP, and the detonation go off', () => {
  /** The village ahead (seed 37) alight by night, seven tanks' headlights near the hull, the hull's lamps; then the battle's own lights go off one after another. */
  async function town(quality: 'full' | 'low') {
    await at(quality);
    const w = battle(37, 'night');
    devFire(w);
    const b = w.behemoth;
    for (let i = 0; i < 7; i++) spawnEnemy(w, 'lightTank', b.x + 50 + 12 * i, b.y - 60 + 20 * i);
    for (const e of w.enemies) e.stunned = 99;
    const light = battleLight(w, 'night');
    const beam = (key: string, n: number): DrawnBeam => ({ key, kind: 'beam', x0: b.x + 20, y0: b.y + n * 6, x1: b.x + 160, y1: b.y + n * 6, strength: 1 });
    type Frame = { places: Map<string, { place: number; shade: number }>; lights: Map<string, OpenLight>; casters: number; shading: number; handed: number; lines: number };
    const frames: Frame[] = [];
    let beams: DrawnBeam[] = [];
    for (let i = 0; i < 480; i++) {
      if (i === 150) light.lights.blast(b.x + 80, b.y + 20, 14, 0.3);
      if (i === 170) beams = [beam('laser:prow', 0), beam('laser:sponsonL', 1)];
      if (i === 230) beams = [];
      if (i === 190) light.lights.emp(b.x, b.y, 130, 0.42, 0.836);
      if (i === 260) light.lights.detonation(b.x, b.y);
      light.lights.step(DT);
      const f = frame(light, w, { ...NOTHING_DRAWN, beams });
      const keys = [...light.lastKeys.lights, ...light.lastKeys.lines];
      frames.push({
        places: new Map(keys.map((k) => [k, light.fade.stateOf(k)!])),
        lights: named(light).lights,
        casters: f.casters,
        shading: [...f.lights!, ...f.lines!].filter((l) => l.shadows).length,
        handed: f.lights!.length,
        lines: f.lines!.length,
      });
    }
    return frames;
  }
  /** A flash (in at full in its own first frame) or a light that comes up from nothing by itself (a fire's). */
  const own = (key: string) => /^(blast|flash|detonation|laser|pd|arc)|^fire:/.test(key);

  for (const quality of ['full', 'low'] as const) {
    it(`no place or shade moves by more than the fade allows in a frame but a flash's first, and at rest the shadows are within the quality's number (${quality})`, async () => {
      const frames = await town(quality);
      const cap = quality === 'low' ? LIGHT.lowCasters : LIGHT.casters;
      for (let i = 1; i < frames.length; i++) {
        const [was, now] = [frames[i - 1]!, frames[i]!];
        expect(now.handed).toBeLessThanOrEqual(MAX_LIGHTS);
        expect(now.lines).toBeLessThanOrEqual(MAX_LINES);
        expect(now.casters).toBeGreaterThanOrEqual(now.shading);
        for (const [key, s] of now.places) {
          const p = was.places.get(key);
          if (!p) {
            // Come in: a flash or a fire's own light at once, anything else from nothing.
            if (!own(key)) expect(s.place, `${key} came in at frame ${i}`).toBeLessThanOrEqual(STEP);
            continue;
          }
          expect(Math.abs(s.place - p.place), `${key}'s place at frame ${i}`).toBeLessThanOrEqual(STEP);
          expect(Math.abs(s.shade - p.shade), `${key}'s shade at frame ${i}`).toBeLessThanOrEqual(STEP);
        }
        // Gone: what is eased had eased out first; a flash or a fire goes with its source (its own strength gone down first).
        for (const [key, p] of was.places) if (!now.places.has(key) && !own(key)) expect(p.place, `${key} went at frame ${i}`).toBeLessThanOrEqual(STEP);
        // The lamps and the headlights, which hold their own strength, change only as their place does.
        for (const [key, l] of now.lights) {
          if (!/^(lamp|head):/.test(key)) continue;
          const p = was.lights.get(key);
          const full = key.startsWith('lamp') ? LIGHT.lamps.strength : LIGHT.headlights.strength;
          expect(Math.abs(l.strength - (p?.strength ?? 0)), `${key}'s strength at frame ${i}`).toBeLessThanOrEqual(full * STEP + 1e-9);
        }
      }
      // At rest before anything goes off, and once everything is over, no more than the quality's number throw shadows.
      for (const i of [140, 479]) expect(frames[i]!.shading, `frame ${i}`).toBeLessThanOrEqual(cap);
      // Things did happen: the EMP's lights, the detonation's, and a shadow eased out where it switched before the fade.
      expect(frames.some((f) => [...f.places.keys()].some((k) => k.startsWith('emp:')))).toBe(true);
      expect(frames[262]!.places.has('detonation')).toBe(true);
      expect(frames.some((f) => [...f.places.values()].some((s) => s.shade > 0 && s.shade < 1))).toBe(true);
      // And places were given up and taken back: more wanted places than the layer has while the EMP rolls.
      expect(frames.some((f) => [...f.places].some(([k, s]) => /^(fire|head):/.test(k) && s.place > 0 && s.place < 1))).toBe(true);
    }, 20_000);
  }
});

describe('what section 3 left unlit: each gives its light and loses it eased', () => {
  /** A flame's light by its name over frames, eased in from nothing and out to nothing by no more than a small step a frame. */
  function expectEased(series: number[], what: string): void {
    expect(Math.max(...series), what).toBeGreaterThan(0.05);
    expect(series[0], what).toBeLessThan(0.02);
    expect(series.at(-1), what).toBe(0);
    for (let i = 1; i < series.length; i++) expect(Math.abs(series[i]! - series[i - 1]!), `${what} at frame ${i}`).toBeLessThan(0.02);
  }
  /** Run `on` frames with `set` holding, then `off` frames without; each frame the strength of the lights whose names `pick` takes, summed. */
  function run(light: BattleLight, w: World, set: () => Drawn, unset: () => void, pick: (key: string) => boolean): number[] {
    const out: number[] = [];
    for (let i = 0; i < 220; i++) {
      if (i === 100) unset();
      frame(light, w, i < 100 ? set() : NOTHING_DRAWN);
      out.push([...named(light).lights].filter(([k]) => pick(k)).reduce((s, [, l]) => s + l.strength, 0));
    }
    return out;
  }

  it("(a) an enemy vehicle at critical damage, at its place, warm", async () => {
    await at('full');
    const w = battle(1, 'night');
    const b = w.behemoth;
    const e = spawnEnemy(w, 'lightTank', b.x + 90, b.y + 30);
    e.stunned = 99;
    const light = battleLight(w, 'night');
    e.hp = e.def.hp * 0.1;
    const series = run(light, w, () => NOTHING_DRAWN, () => (e.hp = e.def.hp), (k) => k === `fire:vehicle:${e.id}`);
    expectEased(series, 'a damaged vehicle');
    e.hp = e.def.hp * 0.1;
    for (let i = 0; i < 60; i++) frame(light, w);
    const l = named(light).lights.get(`fire:vehicle:${e.id}`)!;
    expect(Math.hypot(l.x - viewX(e.x, e.y), l.y - viewY(e.x))).toBeLessThan(1);
    expect(l.color).toEqual(LIGHT.flames.color);
    expect(l.shadows).toBe(false);
  });

  it("(b) the hull's own burning parts, each where its flames come from", async () => {
    await at('full');
    const w = battle(1, 'night');
    const b = w.behemoth;
    const light = battleLight(w, 'night');
    b.sensors.hp = b.sensors.max * 0.1;
    expectEased(run(light, w, () => NOTHING_DRAWN, () => (b.sensors.hp = b.sensors.max), (k) => k.startsWith('fire:part:sensors')), 'the sensors burning');
  });

  it("(c) a flamethrower's stream, held as long as it is drawn, the enemy's in its blue", async () => {
    await at('full');
    const w = battle(1, 'night');
    const b = w.behemoth;
    const light = battleLight(w, 'night');
    const stream = (hot: boolean): Drawn => ({ ...NOTHING_DRAWN, streams: [{ slot: 'prow', x: b.x + 20, y: b.y, angle: 0, reach: 40, hot }] });
    expectEased(run(light, w, () => stream(false), () => {}, (k) => k === 'fire:stream:prow'), "the hull's stream");
    frame(light, w, stream(true));
    for (let i = 0; i < 60; i++) frame(light, w, stream(true));
    const l = named(light).lights.get('fire:stream:prow')!;
    expect(l.color).toEqual(LIGHT.flames.hot);
    expect(Math.hypot(l.x - viewX(b.x + 40, b.y), l.y - viewY(b.x + 40))).toBeLessThan(1);
  });

  it("(d) the Monolith's wreck along its face while its view burns it", async () => {
    await at('full');
    const w = battle(1, 'night');
    const b = w.behemoth;
    const light = battleLight(w, 'night');
    const wreck = (left: number): Drawn => ({ ...NOTHING_DRAWN, wreck: { x0: b.x - 140, x1: b.x - 70, y0: 0, y1: 324, left } });
    let left: number;
    for (const i of [0, 1, 2]) {
      left = 3;
      expectEased(run(light, w, () => wreck((left -= DT)), () => {}, (k) => k === `fire:wreck:${i}`), `the wreck's light ${i}`);
      for (let j = 0; j < 120; j++) frame(light, w);
    }
  });
});

describe('the same battle gives the same lights, and the sim is untouched', () => {
  /** A battle with the hull's lasers, an EMP, and the detonation, the sim's own events told to the light as the scene does; the light worked every frame at `quality`. */
  async function played(quality: 'full' | 'low' | 'off'): Promise<{ hash: string; frames: string[]; most: number }> {
    await at(quality);
    const w = battle(37, 'night');
    w.encounter.off = false;
    const b = w.behemoth;
    b.hardpoints.find((h) => h.slot.id === 'turret')!.weapon = WEAPONS.heavyLaser;
    b.hardpoints.find((h) => h.slot.id === 'flankL')!.weapon = WEAPONS.pulseLaser;
    devFire(w);
    for (let i = 0; i < 3; i++) spawnEnemy(w, 'lightTank', b.x + 110, b.y - 40 + 40 * i);
    const light = battleLight(w, 'night');
    const frames: string[] = [];
    let most = 0;
    let beams: DrawnBeam[] = [];
    for (let i = 0; i < 600; i++) {
      if (i % 60 === 10) devLasers(w);
      if (i === 200) devEmp(w);
      if (i === 400) igniteReactor(b, w.events);
      stepWorld(w, demoCommand(w));
      beams = beams.map((d) => ({ ...d, strength: d.strength - 0.2 })).filter((d) => d.strength > 0);
      for (const ev of w.events) {
        // One beam drawn a slot, as LaserView keeps them.
        if (ev.type === 'beam') beams = [...beams.filter((d) => d.key !== `laser:${ev.slot}`), { key: `laser:${ev.slot}`, kind: WEAPONS[ev.weapon].size === 'L' ? 'heavy' : 'pulse', x0: ev.x0, y0: ev.y0, x1: ev.x1, y1: ev.y1, strength: 1 }];
        if (ev.type === 'emp') light.lights.emp(ev.x, ev.y, ev.radius, 0.42, 0.836);
        if (ev.type === 'detonation') light.lights.detonation(ev.x, ev.y);
      }
      const drawn = { ...NOTHING_DRAWN, beams, reactor: b.destroyed ? null : { x: b.x - 15, y: b.y } };
      if (quality === 'off') light.update(DT, w, drawn);
      else {
        const f = frame(light, w, drawn);
        most = Math.max(most, f.lights!.length + f.lines!.length);
        frames.push(JSON.stringify([light.lastKeys, f.lights, f.lines, f.casters]));
      }
    }
    const hash = fnv1a(JSON.stringify([w.tick, w.stats, b.x, b.y, b.heading, b.destroyed, b.reactor, b.power, b.hardpoints.map((h) => h.integrity), w.enemies.map((e) => [e.def.id, e.alive, e.x, e.y, e.hp]), [...w.fires.keys()]]));
    return { hash, frames, most };
  }

  it('stepped twice, frame for frame', async () => {
    const [one, two] = [await played('full'), await played('full')];
    expect(one.frames.some((f) => f.includes('laser:turret'))).toBe(true);
    expect(one.frames.some((f) => f.includes('"emp:'))).toBe(true);
    expect(one.frames.some((f) => f.includes('detonation'))).toBe(true);
    expect(two.frames).toEqual(one.frames);
  }, 30_000);

  it('the same seeded battle with beams, an EMP, and a detonation gives the same state hash at full, low, and off', async () => {
    const off = await played('off');
    const full = await played('full');
    expect(full.most).toBeGreaterThan(5);
    expect(full.hash).toBe(off.hash);
    expect((await played('low')).hash).toBe(off.hash);
  }, 30_000);
});
