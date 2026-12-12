import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { sourceFiles } from '@html-games/core/guard';
import { describe, expect, it } from 'vitest';
import { say } from '../src/content/text/index.ts';
import { benchGrips, flashing, FLASH_TICKS, harmPose, LUNGE_TICKS, lungeOf } from '../src/render/bodies.ts';
import { HELD } from '../src/render/bodies/device.ts';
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
  /** A device lying at a grip covers this much of the bench, from its bulb to its emitter, in cells. */
  const span = (x: number) => [x - 0.47 * HELD, x + 0.84 * HELD] as const;
  const work = { x: 1.2, y: 0.4 };

  it('lays a lone finished device where the fever works, and every one of several where its core shows', () => {
    expect(benchGrips(1, false)).toEqual([work]);
    for (const n of [2, 3, 4]) {
      const g = benchGrips(n, false);
      expect(g).toHaveLength(n);
      for (let i = 1; i < n; i++) expect(g[i]!.x - g[i - 1]!.x, `${n} devices`).toBeGreaterThanOrEqual(0.16);
      for (const d of g) {
        expect(span(d.x)[0]).toBeGreaterThan(0);
        expect(span(d.x)[1]).toBeLessThan(2);
      }
    }
  });

  it('never lays a finished device over the fever under way', () => {
    for (const n of [1, 2, 3, 4]) {
      for (const d of benchGrips(n, true)) {
        const [a, b] = span(d.x);
        const [wa, wb] = span(work.x);
        expect(d.y === work.y && a < wb && b > wa, `${n} devices: ${JSON.stringify(d)}`).toBe(false);
      }
    }
  });
});
