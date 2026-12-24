/**
 * What the light falls on and what it must never touch (SPEC §11.5 "What light must never do"), by
 * the order things are drawn in. The light is one picture laid over the battlefield at
 * `LIGHT_DEPTH`, and the colour the lights add laid over that (`ADDED_DEPTH`): what is drawn under
 * them is lit, what is drawn over them is not. The ground, what
 * stands on it, decals, wrecks, units, and the hull are pictures at depths under it already. A
 * telegraph, a label, or a glow drawn down among them has to come up over it, so with the light on
 * each keeps its place among its own kind but is drawn over everything lit.
 */

/** Where the light picture is drawn: over the hull (5), boarders on it (5.6), and troops in the air (5.7); under the weather's veil (5.8), mine rings, and rounds in flight (6). */
export const LIGHT_DEPTH = 5.75;

/** Where the colour the lights add is drawn: straight over the light picture, and under every mark and glow brought up over it (5.755 and on). */
export const ADDED_DEPTH = LIGHT_DEPTH + 0.002;

/** What is drawn in lines, shapes, and letters, never as a picture of a thing: marks on the field (a lane, a ring, the extraction line and its label). */
const MARKS = new Set(['Graphics', 'BitmapText', 'Text', 'Arc', 'Rectangle', 'Line', 'Ellipse', 'Triangle', 'Polygon', 'Star', 'Curve']);

/** One thing in the scene's drawing order, as much of it as the order needs. */
export interface Drawn {
  /** What kind of thing draws it (Phaser's `type`). */
  type: string;
  depth: number;
  /** Drawn by adding its light to what is under it (a glow, a flash). */
  glows: boolean;
}

/** Whether the light must not touch it: a mark or a glow. Everything else is a picture of a thing, and lit. */
export function overLight(o: Drawn): boolean {
  return o.glows || MARKS.has(o.type);
}

/**
 * The depth a thing is drawn at with the light on. What the light must not touch, where it would
 * lie under the light, comes up just over it, in the order it had (and still under the weather's
 * veil, which it was under before). Everything else stays where it is.
 */
export function litDepth(o: Drawn): number {
  return overLight(o) && o.depth < LIGHT_DEPTH ? LIGHT_DEPTH + 0.005 * (1 + Math.max(0, o.depth)) : o.depth;
}

/**
 * Where an effect drawn over the light on a clear day (a puff of smoke or dust, debris, spray: render/effects/effects.ts) is drawn by
 * night and in a storm with the light worked, so the moon or the overcast and what is alight light it and nothing of it reads as lit by a clear day:
 * just under the light, over the drones (5.72), keeping the order its day depth (6 to 9) gave it among its kind.
 */
export function underLight(depth: number): number {
  return LIGHT_DEPTH - 0.02 + 0.006 * (Math.max(6, Math.min(9, depth)) - 6);
}
