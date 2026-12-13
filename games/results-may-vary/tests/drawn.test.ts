import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/index.ts';
import { caseCells, CASE_IDS, CASES, inCase, mountsOf, OUTSIDE, OUTSIDE_IDS, type CaseId, type OutsideId, type Side } from '../src/content/bench.ts';
import { benchSpots, workSpot, flashing, FLASH_TICKS, harmPose, LUNGE_TICKS, lungeOf } from '../src/render/bodies.ts';
import { caseLoops, deviceShape, drawDevice, drawLying, LEVELS_PX, SCALE, type DeviceLook } from '../src/render/bodies/device.ts';
import { caseOutlineAt, drawCase, drawConduit, drawLid, drawPiece } from '../src/ui/bench/draw.ts';
import type { Build, Piece, Source } from '../src/sim/hook/types.ts';
import { benchTip, drawHuman, type HumanAct } from '../src/render/bodies/human.ts';
import type { Pen } from '../src/render/bodies/pen.ts';
import { drawnSize } from '../src/render/bodies/size.ts';
import type { Frame } from '../src/render/draw.ts';
import { CHANGE_TICKS, changeShown } from '../src/render/effects.ts';
import { boxOf, type Body } from '../src/sim/body.ts';
import { health } from '../src/ui/strip.ts';
import { testState } from './helpers.ts';

describe('a body drawn by its mass', () => {
  it('draws a grown rat larger and a shrunk one smaller', () => {
    const natural = drawnSize('rat', 300);
    expect(drawnSize('rat', 450).len).toBeGreaterThan(natural.len);
    expect(drawnSize('rat', 200).len).toBeLessThan(natural.len);
    expect(drawnSize('rat', 450).h).toBeGreaterThan(natural.h);
  });

  it('rises with mass and never jumps, across the magnified range and out of it', () => {
    let last = 0;
    for (let g = 20; g <= 200_000; g = Math.ceil(g * 1.05)) {
      const { len } = drawnSize('rat', g);
      expect(len).toBeGreaterThan(last);
      if (last > 0) expect(len / last).toBeLessThan(1.1);
      last = len;
    }
  });

  it('keeps every body inside its box, but for a quarter of a cell on one between half a cell and a cell', () => {
    for (const species of ['rat', 'boar', 'human'] as const) {
      for (let g = 50; g <= 5_000_000; g = Math.ceil(g * 1.2)) {
        const box = boxOf(species, g);
        const d = drawnSize(species, g);
        const over = box.w === 1 && !box.shares ? 0.25 : 1e-9;
        expect(d.len).toBeLessThanOrEqual(box.w + over);
        expect(d.h).toBeLessThanOrEqual(box.h + over);
      }
    }
  });

  it('draws the scientist and the boar true to size', () => {
    expect(drawnSize('human', 70_000).h).toBeCloseTo(1.8);
    expect(drawnSize('boar', 100_000)).toEqual({ len: 2, h: 0.9 });
  });

  it('draws a lab rat three times true size, to read at the zoomed view', () => {
    expect(drawnSize('rat', 300).len).toBeCloseTo(0.75);
  });
});

describe('harm drawn and said (SPEC 7.7, 19.1)', () => {
  const at = (harm: number, motion: Body['motion'] = 'still'): Body => ({ ...testState().bodies[0]!, harm, motion });

  it('maps each state to its pose: a look standing, lying when down, the spiral when down, the sheet when dead', () => {
    expect(harmPose(at(0))).toEqual({ look: 'well', lying: false, dazed: false, dead: false });
    expect(harmPose(at(30))).toEqual({ look: 'hurt', lying: false, dazed: false, dead: false });
    expect(harmPose(at(60))).toEqual({ look: 'badly', lying: false, dazed: false, dead: false });
    expect(harmPose(at(90, 'down'))).toEqual({ look: 'well', lying: true, dazed: true, dead: false });
    expect(harmPose(at(100, 'down'))).toEqual({ look: 'well', lying: true, dazed: false, dead: true });
  });

  it('says how the scientist is in one line for each state, by name, with no number', () => {
    const s = testState();
    s.applicant = 'E. Varga';
    const lines: Record<string, string> = {};
    for (const [harm, state] of [[0, 'well'], [30, 'hurt'], [60, 'badly'], [90, 'down'], [100, 'dead']] as const) {
      s.bodies[0]!.harm = harm;
      const h = health(s);
      expect(h.state).toBe(state);
      expect(h.line).toBe(say(`scientist.strip.health.${state}`, { name: 'E. Varga' }));
      expect(h.line.startsWith('E. Varga ')).toBe(true);
      expect(h.line).not.toMatch(/\d/);
      lines[state] = h.line;
    }
    expect(new Set(Object.values(lines)).size).toBe(5);
  });

  it('reads the body the scientist’s mind is in', () => {
    const s = testState();
    s.scientist.body = 1;
    s.bodies[1]!.harm = 60;
    expect(health(s).state).toBe('badly');
  });
});

describe('a fight read on screen (SPEC 16.1)', () => {
  const frame = (alpha = 0): Frame => ({ alpha, now: 0, still: alpha === 0, hover: null });

  it('lunges toward the target for a few ticks after each strike, out and back', () => {
    const s = testState();
    const boar = s.bodies[7]!;
    boar.fight.strike = { tick: 40, target: 0, hit: true };
    s.tick = 40;
    expect(lungeOf(s, boar, frame())).toBeNull();
    s.tick = 41;
    expect(lungeOf(s, boar, frame())).toEqual({ k: 0, target: 0 });
    s.tick = 44;
    expect(lungeOf(s, boar, frame())!.k).toBeCloseTo(1);
    s.tick = 41 + LUNGE_TICKS - 1;
    expect(lungeOf(s, boar, frame())!.k).toBeGreaterThan(0);
    s.tick = 41 + LUNGE_TICKS;
    expect(lungeOf(s, boar, frame())).toBeNull();
  });

  it('flashes the outline on and off after a hit, then not', () => {
    const s = testState();
    const me = s.bodies[0]!;
    expect(flashing(s, me, frame())).toBe(false);
    me.fight.hitAt = 40;
    const lit: boolean[] = [];
    for (let t = 40; t <= 41 + FLASH_TICKS; t++) {
      s.tick = t;
      lit.push(flashing(s, me, frame()));
    }
    expect(lit).toEqual([false, true, true, false, false, true, true, false, false, false]);
  });
});

describe('a cell seen changing (SPEC 10.4)', () => {
  it('shows its change in full for a third of the span after the tick it changed, then fades out', () => {
    const s = testState();
    const still: Frame = { alpha: 0, now: 0, still: true, hover: null };
    s.tick = 100;
    expect(changeShown(s, 100, still)).toBe(0);
    s.tick = 101;
    expect(changeShown(s, 100, still)).toBe(1);
    s.tick = 101 + CHANGE_TICKS / 3;
    expect(changeShown(s, 100, still)).toBe(1);
    s.tick = 101 + CHANGE_TICKS - 5;
    const late = changeShown(s, 100, still);
    expect(late).toBeGreaterThan(0);
    expect(late).toBeLessThan(0.5);
    s.tick = 101 + CHANGE_TICKS;
    expect(changeShown(s, 100, still)).toBe(0);
  });
});

describe('what the drawing reads', () => {
  it('never reads what landed and when it ends (hook.effects, hook.pending, hook.cells)', () => {
    const dir = resolve(import.meta.dirname, '../src/render');
    for (const file of sourceFiles(dir)) {
      const text = readFileSync(file, 'utf8').replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/.*$/gm, ' ');
      expect(text.match(/\.\s*(effects|pending)\b|hook\s*\.\s*cells\b|\b(pending|effects)\s*[,}]\s*=/g) ?? [], file).toEqual([]);
    }
  });
});

/**
 * A stand-in canvas that draws nothing and keeps the highest point anything reached (the least y, after every
 * transform), a stroke's half-width included: enough to say whether a figure stays under a ceiling.
 */
function topOf(draw: (c: CanvasRenderingContext2D) => void): number {
  type M = [number, number, number, number, number, number];
  let m: M = [1, 0, 0, 1, 0, 0];
  const stack: M[] = [];
  let path: { x: number; y: number }[] = [];
  let top = Infinity;
  let lineWidth = 1;
  const at = (x: number, y: number) => ({ x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] });
  const mul = (a: number, b: number, cc: number, d: number, e: number, f: number) => {
    m = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * cc + m[2] * d, m[1] * cc + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]];
  };
  const scaleOf = () => Math.hypot(m[2], m[3]);
  const round = (x: number, y: number, rx: number, ry: number, rot = 0) => {
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const px = rx * Math.cos(a);
      const py = ry * Math.sin(a);
      path.push(at(x + px * Math.cos(rot) - py * Math.sin(rot), y + px * Math.sin(rot) + py * Math.cos(rot)));
    }
  };
  const close = (pad: number) => {
    for (const p of path) top = Math.min(top, p.y - pad);
  };
  const c = {
    set lineWidth(w: number) {
      lineWidth = w;
    },
    get lineWidth() {
      return lineWidth;
    },
    fillStyle: '',
    strokeStyle: '',
    lineCap: '',
    lineJoin: '',
    save: () => stack.push([...m]),
    restore: () => {
      m = stack.pop()!;
    },
    translate: (x: number, y: number) => mul(1, 0, 0, 1, x, y),
    scale: (x: number, y: number) => mul(x, 0, 0, y, 0, 0),
    rotate: (a: number) => mul(Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0),
    beginPath: () => {
      path = [];
    },
    closePath: () => {},
    moveTo: (x: number, y: number) => path.push(at(x, y)),
    lineTo: (x: number, y: number) => path.push(at(x, y)),
    quadraticCurveTo: (cx: number, cy: number, x: number, y: number) => path.push(at(cx, cy), at(x, y)),
    arc: (x: number, y: number, r: number) => round(x, y, r, r),
    ellipse: (x: number, y: number, rx: number, ry: number, rot: number) => round(x, y, rx, ry, rot),
    fill: () => close(0),
    stroke: () => close((lineWidth * scaleOf()) / 2),
    fillRect: (x: number, y: number, w: number, h: number) => {
      for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) top = Math.min(top, at(px, py).y);
    },
    strokeRect: (x: number, y: number, w: number, h: number) => {
      for (const [px, py] of [[x, y], [x + w, y], [x, y + h], [x + w, y + h]] as const) top = Math.min(top, at(px, py).y - (lineWidth * scaleOf()) / 2);
    },
  };
  draw(c as unknown as CanvasRenderingContext2D);
  return top;
}

describe('a figure too tall for the room, at a station (SPEC 7.1)', () => {
  const pen: Pen = { px: 1 / 32, t: 0, still: true, detail: true, col: (hex) => hex };
  const pose = (act: HumanAct, kneel: number | null) => ({ act, walked: 0, climbed: 0, fever: true, heldFast: false, device: null, harm: 'well' as const, aim: null, carry: null, kneel });

  it('kneels to work the bench and the console under the ceiling, a cell lower than it, at any height that crawls', () => {
    for (const h of [2.01, 2.2, 2.5, 2.8, 3, 3.5, 4]) {
      const room = Math.ceil(h) - 1;
      for (const act of ['work', 'console'] as const) {
        let box = { top: 0 };
        const top = topOf((c) => {
          box = drawHuman(c, pen, h, pose(act, room));
        });
        expect(top, `${act} at ${h}`).toBeGreaterThan(-room);
        expect(box.top, `${act} at ${h}: its box's top is its head's`).toBeCloseTo(top, 1);
      }
    }
  });

  it('stands at the bench at its own height, reaching above where it kneels', () => {
    const standing = topOf((c) => drawHuman(c, pen, 1.8, pose('work', null)));
    const kneeling = topOf((c) => drawHuman(c, pen, 2.2, pose('work', 1)));
    expect(standing).toBeLessThan(-1.6);
    expect(kneeling).toBeGreaterThan(standing);
  });

  it('touches the iron to the bench top kneeling as standing, so the sparks fly there', () => {
    const standing = benchTip(1.8, null);
    for (const h of [2.01, 2.4, 2.8, 3]) {
      const tip = benchTip(h, Math.ceil(h) - 1);
      expect(Math.abs(tip.x - standing.x), `at ${h}`).toBeLessThan(0.05);
      expect(Math.abs(tip.y - standing.y), `at ${h}`).toBeLessThan(0.05);
    }
  });
});

describe('the devices on the workbench', () => {
  /** A ray's case with a barrel, a grip, a trigger, and a pack, set down at the bench's scale: its span either side of its middle. */
  const ray = deviceShape(build('ray', [['E', 'barrel'], ['S', 'grip'], ['S', 'trigger'], ['W', 'pack']]), SCALE.bench, true).box;
  const half = (ray.x1 - ray.x0) / 2;
  const work = { x: 1.3, y: 0.42 };

  it('stands a lone finished device where the fever works, and spreads several so each lid shows', () => {
    expect(benchSpots(1, false)).toEqual([work]);
    for (const n of [2, 3, 4]) {
      const g = benchSpots(n, false);
      expect(g).toHaveLength(n);
      for (let i = 1; i < n; i++) expect(g[i]!.x - g[i - 1]!.x, `${n} devices`).toBeGreaterThanOrEqual(0.2);
      for (const d of g) {
        expect(d.x - half).toBeGreaterThan(0);
        expect(d.x + half).toBeLessThan(2);
      }
    }
  });

  it('worked from its right-hand cell, mirrors the top and the work, left to right still, and keeps the shelf', () => {
    expect(workSpot(true).x).toBeCloseTo(2 - workSpot(false).x);
    for (const n of [1, 2, 3]) {
      const left = benchSpots(n, false);
      const right = benchSpots(n, false, true);
      expect(right.map((p) => p.x)).toEqual(left.map((p) => 2 - p.x).reverse());
      expect(benchSpots(n, true, true)).toEqual(benchSpots(n, true));
    }
  });

  it('never stands a finished device over the fever under way', () => {
    for (const n of [1, 2, 3, 4]) {
      for (const d of benchSpots(n, true)) expect(d.y, `${n} devices: ${JSON.stringify(d)}`).toBeGreaterThan(work.y + 0.3);
    }
  });
});

/** A build in `caseId` with these things on the first bare mount of each wall named, and nothing inside. */
function build(caseId: CaseId, things: [Side, OutsideId][]): Build {
  const mounts = mountsOf(caseId);
  const fitted: Build['fitted'] = [];
  for (const [side, thing] of things) {
    const mount = mounts.findIndex((m, i) => m.side === side && !fitted.some((f) => f.mount === i));
    fitted.push({ mount, thing });
  }
  return { case: caseId, placed: [], laid: [], fitted };
}

/** A stand-in canvas that draws nothing and writes down every call and setting, numbers rounded. */
function recorder(): { c: CanvasRenderingContext2D; log: string[] } {
  const log: string[] = [];
  const kept: Record<string, unknown> = {};
  const show = (v: unknown) => (typeof v === 'number' ? v.toFixed(3) : String(v));
  const gradient = { addColorStop: (at: number, col: string) => log.push(`stop ${show(at)} ${col}`) };
  const c = new Proxy(kept, {
    get: (_, key) => {
      if (typeof key !== 'string') return undefined;
      if (key in kept) return kept[key];
      return (...args: unknown[]) => {
        log.push(`${key}(${args.map(show).join(',')})`);
        return key.startsWith('create') ? gradient : undefined;
      };
    },
    set: (_, key, v) => {
      kept[String(key)] = v;
      log.push(`${String(key)}=${show(v)}`);
      return true;
    },
  });
  return { c: c as unknown as CanvasRenderingContext2D, log };
}

/** What drawing a device writes down, at `ppc` pixels a cell and scale `k`. */
function drawn(d: DeviceLook, ppc: number, k: number, opts: Parameters<typeof drawDevice>[4] = {}): string[] {
  const { c, log } = recorder();
  drawDevice(c, { px: 1 / ppc, t: 0, still: true, detail: ppc >= 10, col: (hex) => hex }, d, k, opts);
  return log;
}

describe('a device drawn as it was built (SPEC 10.1)', () => {
  const pistol = build('ray', [['E', 'barrel'], ['S', 'grip'], ['S', 'trigger'], ['W', 'pack']]);
  const emitter = build('box', [['N', 'dish'], ['W', 'vial'], ['S', 'trigger'], ['N', 'vial']]);

  it('draws every case and every thing that screws on, on every wall it suits, at every size it is drawn', () => {
    for (const caseId of CASE_IDS) {
      for (const thing of OUTSIDE_IDS) {
        for (const side of OUTSIDE[thing].walls) {
          const d = { build: build(caseId, [[side, thing]]), core: 'violetCrystal', on: true };
          for (const ppc of [7, 32]) {
            for (const k of Object.values(SCALE)) {
              for (const lead of [false, true]) expect(drawn(d, ppc, k, { lead }).length, `${caseId} ${thing} ${side} ${ppc} ${k}`).toBeGreaterThan(5);
            }
          }
          expect(drawn(d, 1, 0.1).length).toBeGreaterThan(5); // the hand's tag
          expect(drawn(d, 32, SCALE.bench, { built: 0.5, pieces: [] }).length).toBeGreaterThan(5); // the fever's work
          const { c } = recorder();
          drawLying(c, { px: 1 / 32, t: 0, still: true, detail: true, col: (hex) => hex }, d);
        }
      }
    }
  });

  it('reads only its build, its core, and whether it is on: the same build draws the same, two builds two ways', () => {
    const device = { n: 3, core: 'violetCrystal', mods: ['copperCoil'], build: pistol, ends: [], on: false, where: 'hand', at: null, dial: 1 } as const;
    const other = { ...device, n: 9, mods: [], where: 'floor', at: { x: 4, y: 4 }, dial: 3, build: structuredClone(pistol) } as const;
    for (const ppc of [7, 32]) {
      expect(drawn(other, ppc, SCALE.hand)).toEqual(drawn(device, ppc, SCALE.hand));
      expect(drawn({ ...device, build: emitter }, ppc, SCALE.hand)).not.toEqual(drawn(device, ppc, SCALE.hand));
      expect(drawn({ ...device, build: build('long', [['E', 'barrel'], ['S', 'grip'], ['S', 'trigger'], ['W', 'pack']]) }, ppc, SCALE.hand)).not.toEqual(drawn(device, ppc, SCALE.hand));
    }
    expect(drawn({ ...device, core: 'redPrism' }, 32, SCALE.hand)).not.toEqual(drawn(device, 32, SCALE.hand));
  });

  it('draws an emitter switched on differently from one switched off, lying and on the tag', () => {
    for (const ppc of [7, 32]) expect(drawn({ build: emitter, core: 'jadeDisc', on: true }, ppc, SCALE.floor)).not.toEqual(drawn({ build: emitter, core: 'jadeDisc', on: false }, ppc, SCALE.floor));
    expect(drawn({ build: emitter, core: 'jadeDisc', on: true }, 1, 0.1)).not.toEqual(drawn({ build: emitter, core: 'jadeDisc', on: false }, 1, 0.1));
  });

  it('turned to aim, leads with the wall its barrels are on: every barrel’s mouth ahead of the case', () => {
    for (const side of ['N', 'E', 'S', 'W'] as const) {
      // The back has one mount; the other walls take two barrels here.
      const n = side === 'W' ? 1 : 2;
      const shape = deviceShape(build('ray', Array.from({ length: n }, () => [side, 'barrel'] as [Side, OutsideId])), SCALE.hand, true);
      expect(shape.muzzles).toHaveLength(n);
      for (const m of shape.muzzles) expect(m.x, side).toBeGreaterThan(shape.front.x);
      expect(shape.front.x, side).toBeGreaterThan(0);
    }
    expect(deviceShape(emitter, SCALE.hand, true).muzzles).toEqual([]);
    expect(deviceShape(emitter, SCALE.hand, true).dish).not.toBeNull();
  });
});

/** Is (x, y) inside these loops (even-odd, so a hole is outside)? */
function insideLoops(loops: readonly (readonly { x: number; y: number }[])[], x: number, y: number): boolean {
  let n = 0;
  for (const loop of loops) {
    for (let i = 0; i < loop.length; i++) {
      const a = loop[i]!;
      const b = loop[(i + 1) % loop.length]!;
      if (a.y > y !== b.y > y && x < a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y)) n++;
    }
  }
  return n % 2 === 1;
}

/** The corners a recorded drawing rounded (`arcTo`'s corner points), as "x,y". */
function corners(log: string[]): string[] {
  return log.flatMap((l) => {
    const m = /^arcTo\(([-\d.]+),([-\d.]+),/.exec(l);
    return m ? [`${Number(m[1]).toFixed(1)},${Number(m[2]).toFixed(1)}`] : [];
  });
}

describe('a case drawn as its shape (SPEC 10.1)', () => {
  const NEW = ['pistol', 'bulbed', 'yoke'] as const;

  it("follows its cells: every cell inside its outline, lid off and lid on, and every cell of its box that isn't one outside", () => {
    for (const caseId of CASE_IDS) {
      const { w, h } = CASES[caseId];
      for (const grow of [0, 4, 16]) {
        const loops = caseLoops(caseId, grow);
        for (let y = 0; y < h; y++)
          for (let x = 0; x < w; x++) expect(insideLoops(loops, (x + 0.5) * 64, (y + 0.5) * 64), `${caseId} grown ${grow}: ${x},${y}`).toBe(inCase(caseId, x, y));
      }
    }
    // The yoke goes round its hole: two loops, the hole's inside the other.
    expect(caseLoops('yoke')).toHaveLength(2);
    expect(caseLoops('pistol')).toHaveLength(1);
  });

  it('draws the bench\'s case and its lid round the same outline, for each new case', () => {
    for (const caseId of NEW) {
      const off = recorder();
      drawCase(off.c, caseId);
      const lid = recorder();
      drawLid(lid.c, caseId, 'Device 1', 1, false);
      const walls = caseOutlineAt(caseId, 16).flat().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      const inside = caseOutlineAt(caseId, 0).flat().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      const cover = caseOutlineAt(caseId, 4).flat().map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`);
      expect(corners(off.log)).toEqual(expect.arrayContaining([...walls, ...inside]));
      expect(corners(lid.log)).toEqual(expect.arrayContaining(cover));
    }
  });

  it('draws a device in a new case round its outline, lid on and open, and holds one with no grip under its lowest cells', () => {
    for (const caseId of NEW) {
      const { w, h } = CASES[caseId];
      const d = { build: build(caseId, []), core: 'violetCrystal' };
      const at = (grow: number) => caseLoops(caseId, grow).flat().map((p) => `${(p.x - w * 32).toFixed(1)},${(p.y - h * 32).toFixed(1)}`);
      expect(corners(drawn(d, 32, 0.1))).toEqual(expect.arrayContaining([...at(16), ...at(4)]));
      expect(corners(drawn(d, 32, 0.1, { built: 0.5, pieces: [] }))).toEqual(expect.arrayContaining([...at(16), ...at(0)]));
      const hold = deviceShape(d.build, 1, false).hold;
      const low = caseCells(caseId).filter(([, y]) => y === h - 1);
      expect(hold.y).toBe(h * 32 + 16);
      expect(low.some(([x]) => hold.x >= x * 64 - w * 32 && hold.x <= (x + 1) * 64 - w * 32), caseId).toBe(true);
    }
  });
});

describe('a flipped piece drawn flipped (SPEC 10.1)', () => {
  /** A bar of three, its charge out east at its far end, a galvanic inlet north at its near end, a charge inlet south in its middle. */
  const bar: Piece = {
    id: 1,
    kind: 'violetCrystal',
    shape: 'bar3',
    fittings: [
      { x: 2, y: 0, side: 'E', type: 'charge', dir: 'out' },
      { x: 0, y: 0, side: 'N', type: 'galvanic', dir: 'in' },
      { x: 1, y: 0, side: 'S', type: 'charge', dir: 'in' },
    ],
    device: null,
    ruined: false,
  };
  /** Where each fitting's tab is drawn: every translate after the first (the block's middle, where the component is drawn). */
  const tabs = (log: string[]) => log.filter((l) => l.startsWith('translate(')).slice(1);

  it("mirrors the unflipped one's block, component, and fittings, at every turn", () => {
    for (const r of [0, 1, 2, 3] as const) {
      const plain = recorder();
      drawPiece(plain.c, bar, r, 0, 0);
      const flipped = recorder();
      drawPiece(flipped.c, bar, r, 0, 0, false, () => false, 0, true);
      const across = r % 2 === 0;
      const w = across ? 192 : 64;
      const h = across ? 64 : 192;
      const pts = (log: string[]) => tabs(log).map((l) => l.slice(10, -1).split(',').map(Number) as [number, number]);
      // Each tab of the flipped piece is a tab of the plain one mirrored across the piece (left to right as it lies).
      const mirror = ([x, y]: [number, number]) => (across ? [w - x, y] : [x, h - y]).map((v) => v.toFixed(1)).join(',');
      expect(pts(flipped.log).map((p) => p.map((v) => v.toFixed(1)).join(',')).sort(), `turn ${r}`).toEqual(pts(plain.log).map(mirror).sort());
      // The component drawn mirrored.
      expect(flipped.log).toContain('scale(-1.000,1.000)');
      expect(plain.log).not.toContain('scale(-1.000,1.000)');
    }
  });

  it('draws a length of conduit flipped with its openings mirrored', () => {
    const ends = (flip: boolean) => {
      const { c, log } = recorder();
      drawConduit(c, 'elbow', 0, 0, 0, () => null, 0, flip);
      return log.filter((l) => l.startsWith('lineTo(')).slice(0, 2);
    };
    // The elbow opens west and south; flipped, east and south.
    expect(ends(false)).toEqual(['lineTo(3.000,32.000)', 'lineTo(32.000,61.000)']);
    expect(ends(true)).toEqual(['lineTo(61.000,32.000)', 'lineTo(32.000,61.000)']);
  });
});

describe("a device's sources drawn at their levels (SPEC 10.1)", () => {
  const vialAt = (level: number, energy: Source['energy']): Source[] => [{ id: 1, thing: 'vial', shape: 'bulb', energy, level, device: 1 }];
  const fitted = build('ray', [['N', 'vial'], ['E', 'barrel']]);
  fitted.fitted[0]!.source = 1;

  it('shows a vial drawn down, and what it holds, where the device is drawn large enough; only whether it holds anything below that', () => {
    const d = (level: number, energy: Source['energy'] = 'caloric') => ({ build: fitted, core: 'violetCrystal', sources: vialAt(level, energy) });
    // At 64 px a cell in the hand, a case cell is about 4 px: levels show.
    expect(64 * 64 * SCALE.hand).toBeGreaterThanOrEqual(LEVELS_PX);
    expect(drawn(d(3), 64, SCALE.hand)).not.toEqual(drawn(d(9), 64, SCALE.hand));
    expect(drawn(d(3), 64, SCALE.hand)).not.toEqual(drawn(d(3, 'od'), 64, SCALE.hand));
    expect(drawn(d(0, null), 64, SCALE.hand)).not.toEqual(drawn(d(3), 64, SCALE.hand));
    // At 32 px a cell in the hand, under it: drawn full while it holds anything.
    expect(32 * 64 * SCALE.hand).toBeLessThan(LEVELS_PX);
    expect(drawn(d(3), 32, SCALE.hand)).toEqual(drawn(d(9), 32, SCALE.hand));
    expect(drawn(d(0, null), 32, SCALE.hand)).not.toEqual(drawn(d(3), 32, SCALE.hand));
  });

  it("shows the pack's and the grip's gauge at its level where the device is drawn large enough", () => {
    const pack = build('ray', [['W', 'pack'], ['S', 'grip']]);
    pack.fitted[0]!.source = 1;
    const at = (level: number, grip: number) => {
      const b = structuredClone(pack);
      b.fitted[1]!.level = grip;
      return { build: b, core: 'violetCrystal', sources: [{ id: 1, thing: 'pack', shape: null, energy: 'galvanic', level, device: 1 }] as Source[] };
    };
    expect(drawn(at(2, 0), 64, SCALE.hand)).not.toEqual(drawn(at(8, 0), 64, SCALE.hand));
    expect(drawn(at(2, 0), 64, SCALE.hand)).not.toEqual(drawn(at(2, 4), 64, SCALE.hand));
    expect(drawn(at(2, 0), 32, SCALE.hand)).toEqual(drawn(at(8, 4), 32, SCALE.hand));
  });
});
