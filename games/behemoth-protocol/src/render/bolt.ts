/**
 * Lightning and point-defense lines pinned to what fired them (SPEC §15 "The BFR and the railgun's
 * wake (Dec 7)"): no Phaser, so it's tested; `PinnedLines` draws them. A bolt's shape is fixed when
 * it's made (and once more, for flicker, at `BOLT.reshape`), as a sideways jag at each step along each
 * leg; every frame it's laid out again between its points, the first of which is the muzzle as drawn
 * that frame. Its far end and the leaps between units stay where they struck. Sim coordinates.
 */

export interface Pt {
  x: number;
  y: number;
}

export const BOLT = {
  /** Seconds at full strength (the shape is redrawn once at this point), then seconds to fade: arc projector (heavy), tesla coil. */
  reshape: 0.06,
  fade: { heavy: 0.22, light: 0.12 },
  /** Game px between jags along a leg, and how far a jag swings sideways (heavy, light). */
  step: 8,
  jag: { heavy: 7, light: 4 },
};

/** Seconds a point-defense laser's line shows. */
export const PD_LINE = 0.06;

/**
 * Fresh jags for a bolt through `points`: per leg, a sideways offset at each step, none at either
 * end. The number of steps is set by the leg's length now and kept as its root moves.
 */
export function makeJags(points: readonly Pt[], heavy: boolean, rand: () => number = Math.random): number[][] {
  const swing = heavy ? BOLT.jag.heavy : BOLT.jag.light;
  const legs: number[][] = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    const n = Math.max(2, Math.round(Math.hypot(b.x - a.x, b.y - a.y) / BOLT.step));
    legs.push(Array.from({ length: n + 1 }, (_, k) => (k === 0 || k === n ? 0 : (rand() - 0.5) * swing)));
  }
  return legs;
}

/** The bolt's legs as paths (sim coordinates), its first leg starting from `root`. */
export function boltLegs(points: readonly Pt[], root: Pt, jags: readonly (readonly number[])[]): Pt[][] {
  return jags.map((leg, i) => {
    const a = i === 0 ? root : points[i]!;
    const b = points[i + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const n = leg.length - 1;
    // Each step sideways off the line by its jag.
    return leg.map((jag, k) => ({ x: a.x + ((b.x - a.x) * k) / n - ((b.y - a.y) / len) * jag, y: a.y + ((b.y - a.y) * k) / n + ((b.x - a.x) / len) * jag }));
  });
}

/** A bolt's strength `age` seconds in: full until `BOLT.reshape`, then easing out (quad in); null once gone. */
export function boltAlpha(age: number, heavy: boolean): number | null {
  const u = (age - BOLT.reshape) / (heavy ? BOLT.fade.heavy : BOLT.fade.light);
  if (u >= 1) return null;
  return u <= 0 ? 1 : 1 - u * u;
}
