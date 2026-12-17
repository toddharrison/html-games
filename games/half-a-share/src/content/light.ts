// The game's light numbers (SPEC 9.1, 12.1): flames, what glows of itself, the air, the threshold to be seen, and the
// light that draws a thing at its own colour. All tuning. The light package holds none of these.

/** A source's power (light units at its own tile) and reach in tiles, and its drawn colour (linear, 0–1). */
export interface Glow {
  power: number;
  radius: number;
  color: readonly [number, number, number];
}

/** A flame as it is drawn, too: how high it is held and how high it stands set down (tiles), its width, its restlessness. */
export interface FlameKind extends Glow {
  held: number;
  set: number;
  size: number;
  /** 1 a torch's, 0 a flame that never stirs. */
  wild: number;
  /** Puffs of smoke a second. */
  smoke: number;
}

export const FLAMES = {
  torch: { power: 1000, radius: 9, color: [1, 0.56, 0.23], held: 1.15, set: 0.3, size: 0.13, wild: 1, smoke: 3 },
  lantern: { power: 700, radius: 7, color: [1, 0.68, 0.34], held: 0.6, set: 0.25, size: 0.09, wild: 0.3, smoke: 0 },
  hooded: { power: 220, radius: 2, color: [1, 0.6, 0.28], held: 0.6, set: 0.25, size: 0.06, wild: 0.3, smoke: 0 },
  candle: { power: 360, radius: 4, color: [1, 0.66, 0.32], held: 0.7, set: 0.2, size: 0.05, wild: 0.45, smoke: 0.4 },
} as const satisfies Record<string, FlameKind>;

export const GLOWS = {
  /** Per glow-worm on a tile's ceiling (1 to 3). */
  worm: { power: 14, radius: 2, color: [0.08, 0.36, 0.34] },
  /** The crystal at rest, before it has drunk any light. */
  crystal: { power: 40, radius: 3, color: [0.5, 0.36, 1] },
  /** What comes in at the adit's mouth: an overcast day, a little way. */
  day: { power: 520, radius: 7, color: [0.5, 0.7, 1] },
} as const satisfies Record<string, Glow>;

/** The crystal's split rays: how far they reach (tiles) and what it lets through. */
export const CRYSTAL_RAYS = { reach: 6, color: [0.95, 0.8, 1] } as const;

/**
 * The air as the light shows it (SPEC 12.1): what each cloud scatters (screen colour) and how thick it is at its
 * thickest (0–1). Drawn only: nothing in the sim reads it until the damps and fires of M2 (SPEC 8.4).
 */
export const AIR = {
  /** Over cold water in still air. */
  mist: { color: [150, 172, 184], thick: 0.17 },
  /** Off a torch. */
  smoke: { color: [112, 104, 98], thick: 0.48 },
  /** Kicked up off a dug floor. */
  dust: { color: [150, 124, 94], thick: 0.26 },
} as const;
/** Motes in the light, 0–1. */
export const MOTES = 0.4;

/** The light a tile needs to be seen. */
export const SEE = 20;
/** The light that draws a thing at its own colour. */
export const EXPOSURE = 620;
