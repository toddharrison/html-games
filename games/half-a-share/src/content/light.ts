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
  candle: { power: 360, radius: 4, color: [1, 0.66, 0.32], held: 0.7, set: 0.2, size: 0.05, wild: 0.45, smoke: 0.4 },
} as const satisfies Record<string, FlameKind>;

export const GLOWS = {
  /** Per glow-worm on a tile's ceiling (1 to 3). */
  worm: { power: 14, radius: 2, color: [0.08, 0.36, 0.34] },
  /** The crystal at rest, before it has drunk any light. */
  crystal: { power: 40, radius: 3, color: [0.5, 0.36, 1] },
  /** The light the crystal has drunk, given back (SPEC 8.7): at its fullest; it gives what it holds (content/flames.ts `CRYSTAL`). */
  held: { power: 300, radius: 3, color: [0.55, 0.78, 1] },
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

/**
 * How a flame is drawn by how it is held and how it burns: the drawing's own numbers, never the sim's (its power and
 * reach are `FLAMES` and content/flames.ts). Heights are in tiles; leans in art pixels; the rest shares. All tuning.
 */
export const FLAME_LOOK = {
  /** A held flame's height, times its kind's `held`: carried is as it always was. */
  raised: { low: 0.5, carried: 1, high: 1.5 },
  /** A lantern on the belt's hook: its height, and where it hangs (tiles to the right of the body, and back). */
  hook: { z: 0.45, side: 0.3, back: 0.06 },
  /** The drawn flame's size by a lantern's wick. */
  wick: { down: 0.7, ordinary: 1, up: 1.3 },
  /**
   * Seen from above (SPEC 12.1): in still air a round flame, its radius in art pixels (a lantern shut to a slit shows
   * less); in moving air it streams downwind, its tongue this many art pixels longer at the strongest (in proportion
   * below). A lantern's glass keeps its flame round.
   */
  round: { torch: 2.4, lantern: 1.1, slit: 0.6, candle: 1.2 },
  stream: { torch: 9, lantern: 0, candle: 4.5 },
  /**
   * Carried, a flame trails behind the step: the air it feels is the draught and the wind of its own carrying, this
   * share of the strongest draught at a step a turn (0: no trailing; provisional). It eases to the new air over `ease` ms.
   */
  trail: 0.6,
  ease: 180,
  /** Tiles a second the draught at its strongest carries a flame's smoke and sparks toward the way out. */
  carry: 0.9,
  /** Each flame's share of its drawn light when one body holds more than one, so two by the body don't burn it white. */
  together: 0.7,
  /** Guttering, at its very end: the share of its height left, how much redder, how deep and how often it dips (ms). */
  gutter: { small: 0.45, red: 0.35, dip: 0.55, every: 1400 },
  /** Shaking hands (fear at shaking or more): a held flame drawn as guttering at least this far, swinging this far (tiles). */
  shaking: { gutter: 45, swing: 0.06 },
} as const;

/** Rings round a body standing in shallow water: how long since the step in they are drawn for a picture or for reduced motion (ms). */
export const RINGS = { still: 1300 } as const;

/**
 * A fight as it is drawn (SPEC 10.5's "seen and told"): the drawing's own numbers, never the sim's. A blow: how far
 * (tiles) the striker lunges toward its mark and the one it lands on flinches back, and how long it takes (ms). A
 * wound's mark and a binding's colour (screen). A hurt leg: the share of its swing it keeps, and how far (tiles) the
 * body dips toward it in the stride. Moths feeding on a flame: how far out from it (tiles) they are drawn; the angle
 * (radians) those round a held one are fanned over, on its far side from its holder, and how wide the fan may grow
 * (each side) when it must; how far (radians) they keep from the tongue the air draws the flame into, and from anyone
 * else standing within `near` tiles of it. All tuning.
 */
export const FIGHT_LOOK = {
  lunge: 0.24,
  flinch: 0.1,
  ms: 300,
  wound: [120, 16, 14],
  bound: [190, 178, 150],
  limp: { swing: 0.3, dip: 0.04 },
  moth: { ring: 0.6, fan: 2.1, widest: 2, tongue: 1.2, near: 1.3, body: 0.5 },
} as const;

/**
 * The draw as it is drawn (SPEC 9.7): a flame drawn on is drawn this much smaller at shrunk 100 (in proportion
 * below), and leans toward whoever draws on it as a draught of this strength (0–1) would lean it; the thread from it
 * to the staff's head (screen colour, its strongest alpha). The spill's and the pale's light (linear colour, height
 * in tiles) and how each is drawn: the streak's colour, the ring's colour and radius (tiles). A fed moth's ember:
 * the layer's colour for its light, and the dot's. All tuning.
 */
export const CAST_LOOK = {
  small: 0.6,
  lean: 0.8,
  thread: { color: [255, 238, 196], alpha: 0.95 },
  spill: { color: [0.8, 0.9, 1], z: 0.8, streak: [236, 244, 255] },
  pale: { color: [0.72, 0.82, 0.9], z: 0.15, ring: [222, 234, 242], radius: 1.45 },
  ember: { color: [1, 0.42, 0.12], dot: [255, 150, 64] },
} as const;

/**
 * The strips' pictures (SPEC 12.7): the drawing's own numbers, never the sim's. The bearer: every colour at `quiet`
 * of the figures' own, so the strip stays quiet beside the light; with no blood left the figure is `pale` of the way
 * to `ashen`, and dead `dead.grey` of the way to grey at `dead.dark`. Where a hand is (rows from the picture's top)
 * with a flame held high, carried, or low: `grip` one held from below (a torch, a candle), `bail` one that hangs from
 * the hand (a lantern). A flame at its full size, wide and tall in art pixels, flickering every `flicker` ms. A
 * shaking figure trembles every `shake` ms. A drop falls from a bleeding wound over `drip` ms. The faces: a blink once
 * in about `blink.every` ms lasting `blink.lasts`; once in about `glance.every` ms the eyes may go aside for
 * `glance.lasts`; the mouth of whoever's order stands opens and shuts every `speak` ms; a face seen struck flinches
 * for `flinch` ms; with a grave wound its skin is `wan` of the way to its own ash (`ashen` brought to that skin's own
 * lightness, then `blanch` times lighter: so a dark skin goes grey, not pale as a light one); someone down sits `sunk` rows lower;
 * a face is set for a fight while a creature they see is within `foe` tiles of them. All tuning.
 */
export const STRIP_LOOK = {
  quiet: 0.85,
  pale: 0.5,
  ashen: [206, 204, 196],
  dead: { grey: 0.8, dark: 0.7 },
  grip: { high: 18, carried: 23, low: 28 },
  bail: { high: 7, carried: 13, low: 19 },
  flame: { torch: [4, 5], candle: [2, 3], lantern: [3, 3] },
  flicker: 110,
  shake: 33,
  drip: 900,
  blink: { every: 4200, lasts: 140 },
  glance: { every: 3400, lasts: 900 },
  speak: 320,
  flinch: 380,
  wan: 0.4,
  blanch: 1.12,
  sunk: 2,
  foe: 4,
} as const;

/**
 * The light on the party's faces (SPEC 12.7; ui/pictures.ts, by the light library's `lightSprite`): how high a face
 * is over the floor, in tiles, standing and down (a carried torch is at 1.15, so it falls a little from above); the
 * least an open eye's glint shows, lit or dark, as a share of its own colour; how much of a light's tint steel sheds
 * (the library's metal marking: 0.8 keeps a fifth of a torch's warmth, so a cap stays cool grey beside skin); and each
 * open eye's catchlight, from the strongest light falling straight on them: to one side of the eye when that light is
 * further aside of straight ahead than `side` (the sine of the angle: 0.5 is 30°), in the middle otherwise, at
 * `strength` × that light on their tile over `EXPOSURE`, in its colour (its strongest channel at most the screen's
 * white). Drawing only. All tuning.
 */
export const FACE_LIGHT = { z: 0.85, down: 0.2, glint: 0.25, steel: 0.8, catchlight: { side: 0.5, strength: 1 } } as const;

/**
 * What hangs from the roof (SPEC 12.1 "what is overhead is drawn overhead"): the caps of the timber sets and the soda
 * straws, drawn over everyone beneath. How high it hangs over the floor (tiles: over a torch held high), and how
 * solid it is where someone is beneath it, so nobody is quite hidden (1: solid; elsewhere it is always solid). The
 * page's `?overhead=<0 to 100>` sets that last as a percent, remembered (render/overhead.ts `overheadSolid`). All tuning.
 */
export const OVERHEAD = { z: 2, solid: 0.85 } as const;

/**
 * Nobody stands stock still (SPEC 12.1): a body on its feet and not stepping breathes, and now and then shifts its
 * weight, looks about, or does what it does by habit, each in its own time. Breath: once every `every` ms (each body
 * a little off it, by `spread`), the coat and shoulders swelling `swell` (the figure's own tiles: about an art pixel);
 * winded, `winded.pace` times as quick and `winded.deep` as deep; each step of fear shown (0–3) quicker by
 * `fear.pace` and shallower by `fear.deep`; out cold, `cold` as deep. A shift: once in about `every` ms (each body
 * off it by `spread`), lasting `lasts` ms, a sway of the body over its feet (`sway`, own tiles), a look about (`look`,
 * radians the head turns), or a habit, by these shares. The habits, at their fullest: the hireling eases the pack
 * (moved ahead and aside, own tiles); Aldith's left hand goes to her hilt (ahead and out); Bram settles his shield
 * (back and out); Ivaine turns her staff about her hand (radians). The tapper's legs flex with its breath, drawn in
 * this share of the way they are lying. All tuning; drawing only.
 */
export const IDLE = {
  breath: { every: 3000, spread: 0.12, swell: 0.05, winded: { pace: 2, deep: 0.6 }, fear: { pace: 0.25, deep: 0.15 }, cold: 0.4 },
  shift: { every: 7000, spread: 0.3, lasts: 1800, sway: 0.05, look: 0.6, shares: { sway: 0.4, look: 0.35, habit: 0.25 } },
  habit: { pack: [0.05, 0.04], hilt: [0.1, 0.07], shield: [-0.04, -0.05], staff: 0.32 },
  tapper: 0.12,
} as const;
