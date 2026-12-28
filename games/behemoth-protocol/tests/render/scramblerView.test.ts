import { describe, expect, it, vi } from 'vitest';
import { CHASSIS, type ChassisId } from '../../src/content/chassis';
import { LASER_LIGHT } from '../../src/render/oldPictures/placeholder';
import { capturePose, Interp } from '../../src/render/interp';
import { hex, PAL } from '../../src/render/palette';
import { TRACE, TRACE_DEPTH } from '../../src/render/views/radarView';
import { LOCK_LINE, lockDots, MAST, mastTurn, ScramblerLines } from '../../src/render/views/scramblerView';
import { VEIL_DEPTH } from '../../src/render/effects/weatherView';
import { hullWidth } from '../../src/sim/behemoth';
import { spawnEnemy } from '../../src/sim/enemies';
import { newRun } from '../../src/sim/run';
import { createWorld, type World } from '../../src/sim/world';
import { viewAngle, viewX, viewY } from '../../src/viewTransform';

/** The scrambler as drawn (render/views/scramblerView.ts): its mast's turn, and its line to the hull while it takes or holds a lock. */

vi.mock('phaser', () => ({ default: { BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

describe("a scrambler's mast (mastTurn)", () => {
  it('turns steadily round, faster while it takes or holds a lock, and not at all with no time (stunned)', () => {
    expect(mastTurn(0, false, 0.5)).toBeCloseTo(MAST.idle * 0.5);
    expect(mastTurn(0, true, 0.1)).toBeCloseTo(MAST.busy * 0.1);
    expect(MAST.busy).toBeGreaterThan(MAST.idle * 3);
    expect(mastTurn(1, true, 0)).toBe(1);
    // Steady: the same step from any angle, and round past the wrap.
    expect(Math.sin(mastTurn(3.1, false, 0.1) - 3.1)).toBeCloseTo(Math.sin(MAST.idle * 0.1));
  });
});

describe("a scrambler's line (lockDots)", () => {
  /** Whole-pixel steps along a straight line down from the mast to an end 120 px off. */
  const line = (progress: number, held: boolean, time = 0) => lockDots(0, 0, 0, 120, progress, held, time);

  it('taking its lock: dots only out to the share of the way the warning has run, the front lit, nothing past it', () => {
    for (const p of [0, 0.25, 0.5, 0.9]) {
      const dots = line(p, false);
      const reach = TRACE.start + (120 - TRACE.start) * p;
      expect(dots[0]!.y).toBe(TRACE.start);
      for (const d of dots) expect(d.y, `${p}`).toBeLessThanOrEqual(Math.round(reach));
      expect(dots.at(-1)!.y, `${p}`).toBeGreaterThan(reach - LOCK_LINE.spacing - 1);
      // Faint, but its front.
      expect(dots.at(-1)!.a).toBe(LOCK_LINE.alpha.peak);
      for (const d of dots.slice(0, -1)) expect(d.a).toBe(LOCK_LINE.alpha.base);
    }
    expect(line(0.5, false).length).toBeLessThan(line(0.9, false).length);
    // Done: as far as the whole line.
    expect(line(1, false).at(-1)!.y).toBe(line(1, true).at(-1)!.y);
  });

  it('held: whole, from just off the mast to its end, a dot every few pixels, with pulses running along it toward the hull', () => {
    const dots = line(1, true);
    expect(dots[0]!.y).toBe(TRACE.start);
    expect(dots.at(-1)!.y).toBeGreaterThan(120 - LOCK_LINE.spacing - 1);
    expect(dots[1]!.y - dots[0]!.y).toBe(LOCK_LINE.spacing);
    // Denser than the radar's trace: not it recoloured.
    expect(LOCK_LINE.spacing).toBeLessThan(TRACE.spacing);
    for (const d of dots) {
      expect(d.x).toBe(0);
      expect(d.a).toBeGreaterThanOrEqual(LOCK_LINE.alpha.base - 1e-9);
      expect(d.a).toBeLessThanOrEqual(LOCK_LINE.alpha.peak + 1e-9);
    }
    // The brightest dot in the first stretch moves away from the mast as time runs.
    const brightest = (t: number) => line(1, true, t).filter((d) => d.y < TRACE.start + LOCK_LINE.wave).reduce((m, d) => (d.a > m.a ? d : m)).y;
    expect(brightest(0.02)).toBeGreaterThan(brightest(0));
    // Quicker than the radar's.
    expect(LOCK_LINE.speed).toBeGreaterThan(TRACE.speed);
  });

  it('draws whole pixels, taking or held', () => {
    for (const held of [false, true]) {
      for (const d of lockDots(3.4, 7.7, 81.2, 150.9, 0.6, held, 0.3)) {
        expect(Number.isInteger(d.x)).toBe(true);
        expect(Number.isInteger(d.y)).toBe(true);
      }
    }
  });
});

describe('the lines as drawn (ScramblerLines)', () => {
  /** A scene whose one Graphics notes its depth and every dot laid, with its colour. */
  function sceneOf() {
    const dots: { x: number; y: number; color: number; alpha: number }[] = [];
    let depth = 0;
    let fill = { color: 0, alpha: 0 };
    const g = {
      setDepth: (d: number) => ((depth = d), g),
      clear: () => ((dots.length = 0), g),
      fillStyle: (color: number, alpha: number) => ((fill = { color, alpha }), g),
      fillRect: (x: number, y: number) => (dots.push({ x, y, ...fill }), g),
    };
    return { scene: { add: { graphics: () => g } } as never, dots, depth: () => depth };
  }

  /** A battle on `chassis` with a scrambler `dx` ahead and `dy` aside of the hull, holding its lock or `progress` of the way through taking it. */
  function battle(chassis: ChassisId, dx: number, dy: number, held: boolean, progress = 1): { w: World; ip: Interp } {
    const w = createWorld({ seed: 1, frameWidth: 324, fieldRows: 21, behemoth: newRun(1, chassis).behemoth });
    w.encounter.off = true;
    w.enemies = [];
    const e = spawnEnemy(w, 'scrambler', w.behemoth.x + dx, w.behemoth.y + dy);
    e.ai.scrambler = { lock: progress * e.def.scrambler!.warning, held };
    if (held) w.switched = true;
    const ip = new Interp();
    capturePose(ip, w.behemoth);
    capturePose(ip, e);
    return { w, ip };
  }

  it("is drawn over the night's veil and a storm's rain (5.8, 5.9), under rounds in flight (6) and the lock marks (6.3), at the radar trace's depth", () => {
    const s = sceneOf();
    new ScramblerLines(s.scene);
    expect(s.depth()).toBe(TRACE_DEPTH);
    expect(TRACE_DEPTH).toBeGreaterThan(VEIL_DEPTH + 0.1);
    expect(TRACE_DEPTH).toBeLessThan(6);
  });

  it("is the scrambler's magenta over the radar trace's dark under-dot, and not the radar's green, the laser's pink, or plasma's violet", () => {
    const s = sceneOf();
    const lines = new ScramblerLines(s.scene);
    const { w, ip } = battle('class2', 120, 130, true);
    lines.update(w, ip, 0);
    const colours = new Set(s.dots.map((d) => d.color));
    expect([...colours].sort()).toEqual([hex(PAL.outline), hex(PAL.scrambler)].sort());
    for (const not of ['#9cf7a8', LASER_LIGHT, PAL.plasma, PAL.plasmaHot]) expect(colours.has(hex(not)), not).toBe(false);
    // Each magenta dot has its dark one a pixel down and to the right.
    const dark = new Set(s.dots.filter((d) => d.color === hex(PAL.outline)).map((d) => `${d.x},${d.y}`));
    for (const d of s.dots.filter((d) => d.color === hex(PAL.scrambler))) expect(dark.has(`${d.x + 1},${d.y + 1}`)).toBe(true);
  });

  it("ends short of the hull's turned box on every hull, from every side, nothing drawn on it", () => {
    for (const chassis of Object.keys(CHASSIS) as ChassisId[]) {
      for (const [dx, dy] of [[120, 130], [150, -110], [-60, 140], [200, 0]] as const) {
        const s = sceneOf();
        const lines = new ScramblerLines(s.scene);
        const { w, ip } = battle(chassis, dx, dy, true);
        lines.update(w, ip, 0.3);
        const b = w.behemoth;
        const [hx, hy, a] = [viewX(b.x, b.y), viewY(b.x), viewAngle(b.heading)];
        const [halfL, halfW] = [b.chassis.length / 2, hullWidth(b) / 2];
        const magenta = s.dots.filter((d) => d.color === hex(PAL.scrambler));
        expect(magenta.length, `${chassis} ${dx},${dy}`).toBeGreaterThan(10);
        for (const d of magenta) {
          // The dot's middle in the hull's own frame: outside its box (the gap less a pixel's rounding).
          const [rx, ry] = [d.x + 0.5 - hx, d.y + 0.5 - hy];
          const along = Math.abs(rx * Math.cos(a) + ry * Math.sin(a));
          const across = Math.abs(-rx * Math.sin(a) + ry * Math.cos(a));
          expect(along > halfL + TRACE.gap - 1.5 || across > halfW + TRACE.gap - 1.5, `${chassis} ${dx},${dy}: ${d.x},${d.y}`).toBe(true);
        }
      }
    }
  });

  it('fills in toward the hull while taking its lock: fewer dots part way', () => {
    const count = (progress: number) => {
      const s = sceneOf();
      const { w, ip } = battle('class2', 120, 130, false, progress);
      new ScramblerLines(s.scene).update(w, ip, 0);
      return s.dots.length;
    };
    expect(count(0.3)).toBeLessThan(count(0.6));
    expect(count(0.6)).toBeLessThan(count(1));
  });

  it('draws nothing from a scrambler at the hull, nor from one taking or holding no lock', () => {
    const s = sceneOf();
    const lines = new ScramblerLines(s.scene);
    const near = battle('class2', 4, 4, true);
    lines.update(near.w, near.ip, 0);
    expect(s.dots).toEqual([]);
    const idle = battle('class2', 120, 130, false);
    idle.w.enemies[0]!.ai.scrambler!.lock = null;
    lines.update(idle.w, idle.ip, 0);
    expect(s.dots).toEqual([]);
  });
});
