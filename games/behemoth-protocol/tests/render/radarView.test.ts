import { describe, expect, it } from 'vitest';
import { DISH, TRACE, TRACE_DEPTH, dishTurn, traceDots, traceEnd } from '../../src/render/views/radarView';
import { AIR_DEPTH } from '../../src/render/views/jumpView';

describe("a mobile radar's dish (dishTurn)", () => {
  it('sweeps round at its own pace while it holds no track', () => {
    expect(dishTurn(0, null, 0.5)).toBeCloseTo(DISH.sweep * 0.5);
    expect(dishTurn(1, null, 0)).toBe(1);
  });

  it('turns toward the hull while it tracks, no faster than its turn, and holds there', () => {
    expect(dishTurn(0, 2, 0.1)).toBeCloseTo(DISH.turn * 0.1);
    expect(dishTurn(0, -2, 0.1)).toBeCloseTo(-DISH.turn * 0.1);
    // Close enough: on the hull, and it stays on it.
    expect(dishTurn(1.95, 2, 0.1)).toBe(2);
    expect(dishTurn(2, 2, 1)).toBe(2);
    // The short way round, across the wrap.
    expect(Math.sin(dishTurn(3, -3, 0.05) - 3)).toBeGreaterThan(0);
  });
});

describe("a radar's trace (traceEnd, traceDots)", () => {
  // A hull 64 long and 40 wide, nose up the screen (its sim heading 0 is a screen angle of -90°).
  const hull = { x: 0, y: 0, angle: -Math.PI / 2, halfLength: 32, halfWidth: 20 };

  it("ends just short of the hull's edge, on the line from the dish to its middle", () => {
    // From its right side: the hull's half-width out, and the gap.
    const side = traceEnd(100, 0, hull)!;
    expect(side.x).toBeCloseTo(hull.halfWidth + TRACE.gap);
    expect(side.y).toBeCloseTo(0);
    // From ahead (up the screen): its half-length out.
    const ahead = traceEnd(0, -150, hull)!;
    expect(ahead.y).toBeCloseTo(-(hull.halfLength + TRACE.gap));
    // At an angle: on the line from the dish to the middle.
    const e = traceEnd(90, -120, hull)!;
    expect(e.x / e.y).toBeCloseTo(90 / -120);
  });

  it('shows nothing from a dish too near the hull to draw a line', () => {
    expect(traceEnd(hull.halfWidth + TRACE.gap + TRACE.start - 1, 0, hull)).toBeNull();
    expect(traceEnd(0, 0, hull)).toBeNull();
  });

  it('is a dotted line from just off the dish to its end, faint, with pulses running toward the hull', () => {
    const dots = traceDots(0, 0, 0, 120, 0);
    expect(dots.length).toBeGreaterThan(10);
    // Starts off the dish, ends no further than the end, a dot every few pixels.
    expect(dots[0]!.y).toBeCloseTo(TRACE.start, 0);
    expect(dots.at(-1)!.y).toBeLessThanOrEqual(120);
    expect(dots[1]!.y - dots[0]!.y).toBeCloseTo(TRACE.spacing, 0);
    for (const d of dots) {
      expect(d.x).toBe(0);
      expect(d.a).toBeGreaterThanOrEqual(TRACE.alpha.base - 1e-9);
      expect(d.a).toBeLessThanOrEqual(TRACE.alpha.peak + 1e-9);
    }
    // The brightest dot moves along the line, away from the dish, as time runs.
    const brightest = (t: number) => {
      const ds = traceDots(0, 0, 0, 120, t).filter((d) => d.y < TRACE.wave + TRACE.start);
      return ds.reduce((m, d) => (d.a > m.a ? d : m)).y;
    };
    expect(brightest(0.05)).toBeGreaterThan(brightest(0));
  });

  it('draws whole pixels', () => {
    for (const d of traceDots(3.4, 7.7, 81.2, 150.9, 0.3)) {
      expect(Number.isInteger(d.x)).toBe(true);
      expect(Number.isInteger(d.y)).toBe(true);
    }
  });

  it('is drawn over the night veil (5.8) and a storm, under the rounds in flight (6) and the locks (6.3)', () => {
    expect(TRACE_DEPTH).toBeGreaterThan(5.9);
    expect(TRACE_DEPTH).toBeLessThan(6);
    expect(TRACE_DEPTH).toBeGreaterThan(AIR_DEPTH);
  });
});
