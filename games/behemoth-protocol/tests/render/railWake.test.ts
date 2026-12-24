import { describe, expect, it } from 'vitest';
import { makeWake, paintWake, SNAP, splatWake, WAKE_LOOKS, WAKE_RAMP, wakeDone, wakeTable, type Wake, type WakeLook } from '../../src/render/effects/railWake';
import { Rng } from '../../src/sim/rng';

const W = 80;
const H = 260;
/** A slug fired straight up the screen from (40, 240) to (40, 20). */
const shot = (look: WakeLook, seed = 7): Wake => {
  const rng = new Rng(seed);
  return makeWake(40, 240, 40, 20, look, () => rng.next());
};

function at(w: Wake, age: number, frames = 10): Uint16Array {
  const field = new Uint16Array(W * H);
  w.age = age;
  w.frames = frames;
  splatWake(w, field, W, H, 0, 0);
  return field;
}

const total = (f: Uint16Array) => f.reduce((s, v) => s + (v === SNAP.heat ? 0 : v), 0);
/** Cells thick enough to be drawn. */
const drawn = (f: Uint16Array) => f.reduce((n, v) => n + (v >= WAKE_RAMP[0]!.heat ? 1 : 0), 0);
/** How wide the drawn cloud is, on average, across the rows it covers. */
function width(f: Uint16Array): number {
  let cells = 0;
  let rows = 0;
  for (let y = 0; y < H; y++) {
    let n = 0;
    for (let x = 0; x < W; x++) if (f[y * W + x]! >= WAKE_RAMP[0]!.heat) n++;
    if (n) [cells, rows] = [cells + n, rows + 1];
  }
  return rows ? cells / rows : 0;
}
/** Mean x of the cloud's density. */
function centerX(f: Uint16Array): number {
  let s = 0;
  let m = 0;
  for (let i = 0; i < f.length; i++) [s, m] = [s + (i % W) * f[i]!, m + f[i]!];
  return s / m;
}

describe('railgun wake', () => {
  it('covers the whole path, swells, and thins away over about a second', () => {
    const w = shot(WAKE_LOOKS.rail);
    const early = at(w, 0.05);
    // Drawn from the muzzle to where the slug stopped.
    let top = H;
    let bottom = 0;
    for (let i = 0; i < early.length; i++) if (early[i]! >= WAKE_RAMP[0]!.heat) [top, bottom] = [Math.min(top, Math.floor(i / W)), Math.max(bottom, Math.floor(i / W))];
    expect(top).toBeLessThan(26);
    expect(bottom).toBeGreaterThan(236);
    // It widens, and there's less of it as it goes.
    expect(width(at(w, 0.5))).toBeGreaterThan(width(early) * 1.5);
    expect(total(at(w, 0.9))).toBeLessThan(total(at(w, 0.3)));
    // Still there at a second (a few wisps); all gone by its life.
    expect(drawn(at(w, 1.0))).toBeGreaterThan(0);
    w.age = 1.2;
    expect(wakeDone(w)).toBe(true);
    expect(drawn(at(w, 1.2))).toBe(0);
  });

  it('stays where it was made, drifting only a little', () => {
    const w = shot(WAKE_LOOKS.rail);
    const x = centerX(at(w, 0.8));
    expect(Math.abs(x - 40)).toBeLessThan(8);
  });

  it("the coilgun's is thinner and gone sooner", () => {
    const rail = shot(WAKE_LOOKS.rail);
    const coil = shot(WAKE_LOOKS.coil);
    expect(total(at(coil, 0.1))).toBeLessThan(total(at(rail, 0.1)) * 0.6);
    expect(width(at(coil, 0.3))).toBeLessThan(width(at(rail, 0.3)));
    expect(drawn(at(coil, 0.3))).toBeGreaterThan(0);
    expect(drawn(at(coil, 0.6))).toBe(0);
    expect(WAKE_LOOKS.coil.life).toBeLessThan(WAKE_LOOKS.rail.life);
  });

  it('draws the snap (the one straight bright line) for its first frames only, never more than two', () => {
    const table = wakeTable();
    for (const look of Object.values(WAKE_LOOKS)) {
      expect(look.snapFrames).toBeLessThanOrEqual(2);
      const w = shot(look);
      for (let frame = 0; frame < 6; frame++) {
        const field = at(w, frame / 60, frame);
        const out = new Uint32Array(W * H);
        paintWake(field, out, table);
        expect(out.includes(table.snap)).toBe(frame < look.snapFrames);
      }
    }
  });

  it('is pale and see-through: a few flat bands from cold grey-blue to near-white, none opaque', () => {
    expect(WAKE_RAMP.length).toBeLessThanOrEqual(4);
    for (const s of WAKE_RAMP) {
      const [r, g, b] = [(s.color >> 16) & 0xff, (s.color >> 8) & 0xff, s.color & 0xff];
      expect(Math.min(r, g, b)).toBeGreaterThanOrEqual(0x70);
      expect(b).toBeGreaterThanOrEqual(r);
      expect(s.alpha).toBeLessThanOrEqual(0.6);
    }
    // However thick it piles up, the cloud is never painted in the snap's color.
    const field = new Uint16Array(4).fill(SNAP.heat - 1);
    const out = new Uint32Array(4);
    const table = wakeTable();
    paintWake(field, out, table);
    expect(out.includes(table.snap)).toBe(false);
  });
});
