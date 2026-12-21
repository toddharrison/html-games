// Light for an open scene: no tiles and no sim field, only a picture of heights (what stands how high at each of its
// pixels) over a rectangle of the world, a sun (or a moon), lights placed anywhere, and lights along a line. What the
// open layer (open-layer.ts) is handed, and what of it is pure: which lights throw shadows under the cap, how long a
// shadow is, the steps of the stepped look, how the light picture is encoded, how one thing's heights stack on
// another's, and the stepped and soft looks themselves worked on the CPU (`lightHeights`), the reference the shader
// follows. No WebGL here, so it is tested in Node.
//
// Lengths are in the height picture's pixels ("texels") inside the layer; the frame is given in the game's own world
// units and the layer divides by the size of a texel. Heights are measured up from the ground, in world units.

/** A colour, linear, 0 to 1 each. */
export type Rgb = readonly [number, number, number];

/**
 * Light from one direction over the whole picture. A moon is the same with the game's other numbers (faint and cool,
 * a dark sky).
 */
export interface Sun {
  /** Where it stands, in radians clockwise from up the picture: 0 north (up), π/2 east (right), π south, 3π/2 west. */
  bearing: number;
  /** How high in the sky, in radians: low throws long shadows (`shadowLength`). At or under 0 it gives no direct light. */
  elevation: number;
  color: Rgb;
  /** What its light on level ground in the open multiplies a surface's own colour by (1: the colour as drawn). */
  strength: number;
  /** The light of the sky, everywhere, in shadow or not: what fills shadows. Colour times strength, as a multiplier. */
  sky: Rgb;
}

/** A light placed anywhere: a blast, a muzzle flash, a lamp. */
export interface OpenLight {
  /** Where it is, in world units. */
  x: number;
  y: number;
  /** Its height over the ground, in world units (as the heights): keep it over what it stands on, or that shades it all. */
  z: number;
  color: Rgb;
  /** What it multiplies a surface's colour by where it is strongest, square under it, before the slope. */
  strength: number;
  /** How far it reaches over the ground, in world units: its light falls smoothly to nothing there. */
  reach: number;
  /**
   * How much of its own colour it lays over what it falls on, besides brightening it (default 0: none): its light ×
   * `add` is added, under the same reach, slope, and shadows, going toward white where that is over 1 (`addedOf`). A
   * yellow blast on green grass then goes hot toward its heart, not lime. The sun and the moon add nothing.
   */
  add?: number;
  /** Whether it throws shadows (if under the cap: `shadowCasters`). */
  shadows: boolean;
  /**
   * How much of its shadow it throws, 0 to 1 (left out, 1): where it is shaded, the light taken away is the frame's
   * `shadow` × `shade` of it. 1 is its whole shadow, as before; 0 none, drawn as if it threw none; between, a shadow
   * that deep, so a shadow can fade in or out over a few frames. Held to 0 to 1. It counts only for a light that
   * throws shadows (`shadows`, and among the frame's casters: `shadowCasters`, which it does not enter); what the
   * light adds is shaded by it alike.
   */
  shade?: number;
  /** A spotlight: its light thrown one way only (left out, all round). */
  spot?: Spot;
}

/**
 * Which way a spotlight throws its light, seen from above: a wedge of the ground from the light's place, full light
 * inside, none outside, fading across a soft edge. Everything else about the light (its height, reach, fall, colour,
 * shadows, what it adds) is as any other's.
 */
export interface Spot {
  /** Which way it points, in radians clockwise from up the picture, as the sun's `bearing`. */
  bearing: number;
  /** How wide the wedge is, in radians, across its middle: half the light at `spread` / 2 either side of `bearing`. */
  spread: number;
  /** How wide its soft edge is, in radians: from full light at (`spread` − `edge`) / 2 off the bearing to none at (`spread` + `edge`) / 2. */
  edge: number;
}

/**
 * A spotlight's way and edge as the shader and `lightHeights` take it: the way it points over the ground (x east, y
 * south), then the cosines off that way where its light ends and where it is full (never the same, so the fade is
 * defined).
 */
export function spotCone(spot: Spot): [number, number, number, number] {
  const inner = Math.cos(Math.min(Math.max((spot.spread - spot.edge) / 2, 0), Math.PI));
  const outer = Math.min(Math.cos(Math.min(Math.max((spot.spread + spot.edge) / 2, 0), Math.PI)), inner - 1e-4);
  return [Math.sin(spot.bearing), -Math.cos(spot.bearing), outer, inner];
}

/** How much of a spotlight's light reaches (vx, vy) from it, over the ground (`spotCone`'s numbers): 0 to 1, a smoothstep across the edge. */
function coneAt(c: readonly number[], vx: number, vy: number): number {
  const d = Math.hypot(vx, vy);
  const cos = d > 0 ? (vx * c[0]! + vy * c[1]!) / d : 1;
  const t = Math.min(Math.max((cos - c[2]!) / (c[3]! - c[2]!), 0), 1);
  return t * t * (3 - 2 * t);
}

/** Light along a line from (x0, y0) to (x1, y1), at height `z`: a laser, an energy beam. Each point is lit from the nearest point of the line. */
export interface OpenLine {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
  z: number;
  color: Rgb;
  strength: number;
  /** How far from the line it reaches, in world units. */
  reach: number;
  /**
   * How much of its own colour it lays over what it falls on, besides brightening it (default 0: none): its light ×
   * `add` is added, under the same reach, slope, and shadows, going toward white where that is over 1 (`addedOf`). A
   * yellow blast on green grass then goes hot toward its heart, not lime. The sun and the moon add nothing.
   */
  add?: number;
  shadows: boolean;
  /**
   * How much of its shadow it throws, 0 to 1 (left out, 1): where it is shaded, the light taken away is the frame's
   * `shadow` × `shade` of it. 1 is its whole shadow, as before; 0 none, drawn as if it threw none; between, a shadow
   * that deep, so a shadow can fade in or out over a few frames. Held to 0 to 1. It counts only for a light that
   * throws shadows (`shadows`, and among the frame's casters: `shadowCasters`, which it does not enter); what the
   * light adds is shaded by it alike.
   */
  shade?: number;
}

/** All of a frame but its pictures: what the light is. */
export interface OpenScene {
  /**
   * The rectangle of the world the height picture (and the colour picture) covers, in world units; a texel of the
   * height picture is `w` over its width. Its corner is taken to the nearest whole texel: a game that scrolls by less
   * snaps it there and lays the light picture down at the snapped place.
   */
  area: { x: number; y: number; w: number; h: number };
  /** What a full height value (255) stands for, in world units. */
  top: number;
  /**
   * Pixels of the height picture round each edge that are there only to throw shadows into the rest: the light
   * picture leaves them out. `LONGEST_SHADOW` of them and every pixel of the light depends only on the world inside
   * the picture. Default 0.
   */
  margin?: number;
  sun: Sun;
  lights?: readonly OpenLight[];
  lines?: readonly OpenLine[];
  /** How many placed and line lights throw shadows at most; over it, the strongest do (`shadowCasters`). */
  casters: number;
  /** The least light: nothing falls below it, in any channel, in shadow or at night. A multiplier, as the light. */
  least: number;
  /** How many steps a surface's own colour is divided into, in the stepped look. */
  steps: number;
  /** How much of a light's direct light a shadow takes away: 1 leaves only the sky and the other lights. */
  shadow: number;
  /**
   * Give back the added light (`OpenLight.add`) as a second picture below the light, when there is no colour picture:
   * the canvas twice as tall (default false: the light alone, what the lights add left out).
   */
  added?: boolean;
}

/** The light picture holds light over 0 to `LIGHT_MAX`: 255 is twice a surface's own colour, 128 the colour itself. */
export const LIGHT_MAX = 2;
/** How far a shadow is traced, in texels of the height picture: a shadow longer than this is cut off. */
export const LONGEST_SHADOW = 96;
/** Placed lights and lines past these are left out (the game hands over those near the view). */
export const MAX_LIGHTS = 32;
export const MAX_LINES = 8;
/** The soft look looks this far either side of the way to a light, in texels, and this much further a texel along. */
export const SOFT_SIDE = 1 / 3;
export const SOFT_SPREAD = 0.03;
/** A slope square to a light takes at most this many times the light on level ground. */
export const SLOPE_MOST = 2;
/** A way that comes this near a texel's corner, in texels, goes through it (so the shader and the CPU take it alike). */
export const CORNER = 0.001;
/** Two neighbours' heights further apart than this, in texels, are a step (an edge), not a slope. */
export const EDGE = 1;

/**
 * Which lights throw shadows: those that may (`shadows`), the strongest first, at most `cap`. Of two the same
 * strength, the first in the list. Placed lights and lines are ranked together: pass `[...lights, ...lines]`.
 */
export function shadowCasters(list: readonly { strength: number; shadows: boolean }[], cap: number): boolean[] {
  const out = list.map(() => false);
  list
    .map((_, i) => i)
    .filter((i) => list[i]!.shadows)
    .sort((a, b) => list[b]!.strength - list[a]!.strength || a - b)
    .slice(0, Math.max(0, cap))
    .forEach((i) => (out[i] = true));
  return out;
}

/** How deep a light's shadow is drawn: its `shade` held to 0 to 1 (left out, 1) if it throws one (`casts`), else 0. */
function shadeOf(l: { shade?: number }, casts: boolean): number {
  if (!casts) return 0;
  const v = l.shade ?? 1;
  return v > 0 ? Math.min(v, 1) : 0;
}

/** What the open layer hands its shader of the placed lights and lines (open-shaders.ts's uniforms of those names). */
export interface LightUniforms {
  lightAt: Float32Array;
  lightColor: Float32Array;
  lightAdd: Float32Array;
  lightSpot: Float32Array;
  lineEnds: Float32Array;
  lineMore: Float32Array;
  lineColor: Float32Array;
  lineAdd: Float32Array;
}

/**
 * A frame's placed lights and lines packed into the layer's uniforms, in texels of `s` world units, and how many of
 * each: the first `MAX_LIGHTS` and `MAX_LINES`, written from the start of each array (what lies past them is left as
 * it was, and never read). The fourth number of a light's colour and the third of a line's `lineMore` is how deep its
 * shadow is drawn: 1 for a caster that says nothing of `shade`, 0 for a light that throws none.
 */
export function packLights(scene: Pick<OpenScene, 'lights' | 'lines' | 'casters'>, s: number, into: LightUniforms): [number, number] {
  const lights = (scene.lights ?? []).slice(0, MAX_LIGHTS);
  const lines = (scene.lines ?? []).slice(0, MAX_LINES);
  const throws = shadowCasters([...lights, ...lines], scene.casters);
  lights.forEach((l, i) => {
    into.lightAt.set([l.x / s, l.y / s, l.z / s, l.reach / s], i * 4);
    into.lightColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength, shadeOf(l, throws[i]!)], i * 4);
    into.lightAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
    into.lightSpot.set(l.spot ? spotCone(l.spot) : [0, 0, -2, -2], i * 4);
  });
  lines.forEach((l, i) => {
    into.lineEnds.set([l.x0 / s, l.y0 / s, l.x1 / s, l.y1 / s], i * 4);
    into.lineMore.set([l.z / s, l.reach / s, shadeOf(l, throws[lights.length + i]!), 0], i * 4);
    into.lineColor.set([l.color[0] * l.strength, l.color[1] * l.strength, l.color[2] * l.strength], i * 3);
    into.lineAdd.set([l.color[0], l.color[1], l.color[2], (l.add ?? 0) * l.strength], i * 4);
  });
  return [lights.length, lines.length];
}

/** How long a shadow a thing `height` tall throws under a sun `elevation` radians high (before `LONGEST_SHADOW` cuts it). */
export function shadowLength(height: number, elevation: number): number {
  return elevation <= 0 ? Infinity : height / Math.tan(elevation);
}

/** A light value to its step: the nearest of 0, 1/steps, 2/steps, … (1 the surface's own colour; on up past it). */
export function stepOf(v: number, steps: number): number {
  return Math.floor(v * steps + 0.5) / steps;
}

/** A light value to the byte the light picture holds for it. */
export function encodeLight(v: number): number {
  return Math.round((Math.min(Math.max(v, 0), LIGHT_MAX) / LIGHT_MAX) * 255);
}

/** A byte of the light picture back to the light it stands for. */
export function decodeLight(b: number): number {
  return (b / 255) * LIGHT_MAX;
}

/** Heights as numbers: 0 to 255 per pixel, row by row, `top` for 255 (the height picture's red, green, and blue). */
export interface Heights {
  w: number;
  h: number;
  /** The top. */
  data: ArrayLike<number>;
  /**
   * The top's finer part, 0 to 255 per pixel: 256ths of a level, added to `data` (the height picture's alpha, when the
   * frame says `fine`). Left out, none: the top is `data` alone, as before.
   */
  fine?: ArrayLike<number>;
  /** The underside of the thing on top, and the top of what stands under it: open air between where `under` is over `below`. Left out, solid. */
  under?: ArrayLike<number>;
  below?: ArrayLike<number>;
}

/**
 * One pixel of a picture of heights with one more thing stamped into it, packed as a game holds an `ImageData`'s
 * pixel in a `Uint32Array` (little-endian, as every browser's machine is: red the low byte, then green, then blue;
 * alpha kept as it was). `top` is the thing's top and `under` its underside (0 for a thing standing on the ground),
 * levels 0 to 255. The pixel keeps the top of the highest thing and its underside, and under that the top of the
 * highest thing beneath it, so open air is left between: a head on a mast over the ground, or a tank under it, in
 * either order. Where things overlap in height, solid. A picture stamped only with `under` 0 is red alone, as before.
 *
 * `fine`, for a picture of finer heights (`OpenFrame.fine`): the finer part of the thing's top, 0 to 255 (256ths of
 * a level). Given (0 for a thing whose top is a whole level), the pixel's alpha is read as the finer part of the top
 * there, the two tops are compared with their finer parts, and the alpha is left holding the finer part of whichever
 * is on top. Undersides and what is beneath stay whole levels: what goes beneath is kept to the level at or under its
 * top where it is stood on, and at or over it where it stands in open air. Left out, exactly as before.
 */
export function stackHeight(there: number, top: number, under: number, fine?: number): number {
  const r = there & 0xff;
  const g = (there >>> 8) & 0xff;
  const b = (there >>> 16) & 0xff;
  const a = fine === undefined ? 0 : there >>> 24;
  const f = fine ?? 0;
  const pack = (t: number, u: number, l: number, part: number) => (((fine === undefined ? there >>> 24 : part) << 24) | (l << 16) | (u << 8) | t) >>> 0;
  if (top <= 0 && f <= 0) return there >>> 0;
  if (top > r || (top === r && f > a)) return under > r || (under === r && a === 0) ? pack(top, under, r, f) : pack(top, 0, 0, f);
  // Lower than what is there: in its open air, it stands there; poking into it above, the air is gone.
  if (g <= b) return there >>> 0;
  return top < g || (top === g && f === 0) ? pack(r, g, Math.max(b, f > 0 ? top + 1 : top), a) : pack(r, 0, 0, a);
}

/** What a light lays over the surface where its added light is `k` (add × strength × its share there): its colour, toward white over 1. */
export function addedOf(c: Rgb, k: number): [number, number, number] {
  const w = Math.max(k - 1, 0);
  return [c[0] * k + w * (1 - c[0]), c[1] * k + w * (1 - c[1]), c[2] * k + w * (1 - c[2])];
}

/** The light picture's size for a height picture `w` × `h` (in the stepped look; the smooth one is finer). */
export function lightSize(w: number, h: number, margin = 0): [number, number] {
  return [Math.max(1, w - 2 * margin), Math.max(1, h - 2 * margin)];
}

/**
 * The stepped look's light picture (or the soft look's) worked on the CPU, as the layer draws it without a colour
 * picture: RGBA, the light encoded (`encodeLight`), alpha 255, `lightSize` of the heights; with `scene.added`, the
 * added light below it (twice as tall, 0 to 1 as is). The reference the shader follows (on the demo's shots, to
 * within a byte or so at every pixel: floats against doubles), for tests and for lighting a picture once without
 * WebGL. Worked in world texels from the picture's corner, so moving `area` by whole texels leaves every pixel that
 * stays in the picture (and at least `LONGEST_SHADOW` from its edge) the same.
 */
export function lightHeights(heights: Heights, scene: OpenScene, look: 'stepped' | 'soft' = 'stepped'): Uint8ClampedArray {
  const { w, h, data } = heights;
  const under = heights.under;
  const below = heights.below;
  const fine = heights.fine;
  const m = scene.margin ?? 0;
  const [ow, oh] = lightSize(w, h, m);
  const s = scene.area.w / w;
  const ox = Math.round(scene.area.x / s);
  const oy = Math.round(scene.area.y / s);
  const top = scene.top / s;
  const soft = look === 'soft';
  /** A world texel's top, underside, and what is below it, in texels; nothing off the picture. */
  const cellAt = (x: number, y: number): [number, number, number] => {
    const i = x - ox;
    const j = y - oy;
    if (i < 0 || j < 0 || i >= w || j >= h) return [0, 0, 0];
    const k = j * w + i;
    const t = ((fine ? data[k]! + fine[k]! / 256 : data[k]!) / 255) * top;
    return [t, under ? (under[k]! / 255) * top : t, below ? (below[k]! / 255) * top : t];
  };
  const hAt = (x: number, y: number) => cellAt(x, y)[0];
  /** Between texels' centres (the soft look). */
  const cellBetween = (x: number, y: number): [number, number, number] => {
    const qx = x - 0.5;
    const qy = y - 0.5;
    const bx = Math.floor(qx);
    const by = Math.floor(qy);
    const fx = qx - bx;
    const fy = qy - by;
    const a = cellAt(bx, by);
    const b = cellAt(bx + 1, by);
    const c = cellAt(bx, by + 1);
    const d = cellAt(bx + 1, by + 1);
    const mix = (u: number, v: number, f: number) => u * (1 - f) + v * f;
    return [0, 1, 2].map((n) => mix(mix(a[n]!, b[n]!, fx), mix(c[n]!, d[n]!, fx), fy)) as [number, number, number];
  };
  const lights = (scene.lights ?? []).slice(0, MAX_LIGHTS);
  const lines = (scene.lines ?? []).slice(0, MAX_LINES);
  const throws = shadowCasters([...lights, ...lines], scene.casters);
  const shades = [...lights, ...lines].map((l, i) => shadeOf(l, throws[i]!));
  const cones = lights.map((l) => (l.spot ? spotCone(l.spot) : undefined));
  const sun = scene.sun;
  const ce = Math.cos(sun.elevation);
  const toSun = [Math.sin(sun.bearing) * ce, -Math.cos(sun.bearing) * ce, Math.sin(sun.elevation)] as const;
  const sunFlat = Math.hypot(toSun[0], toSun[1]) || 1;
  const sunRise = sun.elevation > 0 ? Math.tan(sun.elevation) : 0;

  // What stands less than a height level over the line to the light shades nothing: a surface's own top, as stored.
  const level = top / 255;
  /**
   * How much of the light along (dx, dy) (a unit vector), rising `rise` a texel, reaches the point (px, py) at z0,
   * looking `far` texels. Stepped, all or nothing: a walk through every texel the way crosses, from the next on, each
   * tested at the lowest the way is over it (where it comes in, rising; where it goes out, falling). Soft, sampled a
   * texel apart between texels' centres, softer the further off what stands in the way.
   */
  const reaches = (px: number, py: number, z0: number, dx: number, dy: number, rise: number, far: number): number => {
    if (soft) {
      let vis = 1;
      for (let t = 1; t <= LONGEST_SHADOW && t < far; t++) {
        const ray = z0 + rise * t;
        if (rise > 0 && ray > top) break;
        // Across the way too, wider further off: a shadow's sides as soft as its end.
        const qx = px + dx * t;
        const qy = py + dy * t;
        const r = SOFT_SIDE + SOFT_SPREAD * t;
        const w2 = 0.4 + 0.12 * t;
        const block = (blockOf(cellBetween(qx, qy), ray, w2) + blockOf(cellBetween(qx - dy * r, qy + dx * r), ray, w2) + blockOf(cellBetween(qx + dy * r, qy - dx * r), ray, w2)) / 3;
        vis = Math.min(vis, 1 - block);
        if (vis <= 0) return 0;
      }
      return vis;
    }
    let cx = Math.floor(px);
    let cy = Math.floor(py);
    const sx = dx > 0 ? 1 : -1;
    const sy = dy > 0 ? 1 : -1;
    const ax = Math.abs(dx);
    const ay = Math.abs(dy);
    const stepX = ax > 0 ? 1 / ax : Infinity;
    const stepY = ay > 0 ? 1 / ay : Infinity;
    let nextX = ax > 0 ? (dx > 0 ? cx + 1 - px : px - cx) / ax : Infinity;
    let nextY = ay > 0 ? (dy > 0 ? cy + 1 - py : py - cy) / ay : Infinity;
    for (let k = 0; k < 2 * LONGEST_SHADOW; k++) {
      const t = Math.min(nextX, nextY);
      if (t >= far || t > LONGEST_SHADOW) break;
      let ray = z0 + rise * t;
      if (Math.abs(nextX - nextY) < CORNER) {
        // Through a corner: either cell beside it shades, then on to the one across.
        if (blocks(cellAt(cx + sx, cy), ray, level) || blocks(cellAt(cx, cy + sy), ray, level)) return 0;
        cx += sx;
        cy += sy;
        nextX += stepX;
        nextY += stepY;
      } else if (nextX < nextY) {
        cx += sx;
        nextX += stepX;
      } else {
        cy += sy;
        nextY += stepY;
      }
      if (rise < 0) ray = z0 + rise * Math.min(nextX, nextY, far);
      if (rise > 0 && ray > top) break;
      if (blocks(cellAt(cx, cy), ray, level)) return 0;
    }
    return 1;
  };
  /** The brightest channel to the nearest step, the colour scaled with it (the stepped look). */
  const stepped = (v: number[]) => {
    const most = Math.max(v[0]!, v[1]!, v[2]!);
    const k = most > 0 ? stepOf(most, scene.steps) / most : 0;
    return soft ? v : v.map((c) => c * k);
  };

  const out = new Uint8ClampedArray(ow * oh * 4 * (scene.added ? 2 : 1));
  for (let y = 0; y < oh; y++) {
    for (let x = 0; x < ow; x++) {
      const wx = x + m + ox;
      const wy = y + m + oy;
      const px = wx + 0.5;
      const py = wy + 0.5;
      const z0 = hAt(wx, wy);
      const gx = slopeAcross(hAt(wx - 2, wy), hAt(wx - 1, wy), z0, hAt(wx + 1, wy), hAt(wx + 2, wy));
      const gy = slopeAcross(hAt(wx, wy - 2), hAt(wx, wy - 1), z0, hAt(wx, wy + 1), hAt(wx, wy + 2));
      const nl = Math.hypot(gx, gy, 1);
      const n = [-gx / nl, -gy / nl, 1 / nl] as const;
      const slope = (l: readonly [number, number, number]) => Math.min(Math.max((n[0] * l[0] + n[1] * l[1] + n[2] * l[2]) / Math.max(l[2], 0.25), 0), SLOPE_MOST);
      const sum = [sun.sky[0], sun.sky[1], sun.sky[2]];
      const added = [0, 0, 0];
      const add = (c: Rgb, k: number) => {
        sum[0]! += c[0] * k;
        sum[1]! += c[1] * k;
        sum[2]! += c[2] * k;
      };
      if (sun.elevation > 0) {
        const lit = reaches(px, py, z0, toSun[0] / sunFlat, toSun[1] / sunFlat, sunRise, Infinity);
        add(sun.color, sun.strength * slope(toSun) * (1 - scene.shadow * (1 - lit)));
      }
      /** A light at (lx, ly, lz) in texels, its reach in texels. */
      const point = (lx: number, ly: number, lz: number, reach: number, l: OpenLight | OpenLine, shade: number, cone?: readonly number[]) => {
        const vx = lx - px;
        const vy = ly - py;
        const d = Math.hypot(vx, vy);
        if (d >= reach) return;
        const aim = cone ? coneAt(cone, -vx, -vy) : 1;
        if (aim <= 0) return;
        const f = 1 - (d * d) / (reach * reach);
        const vz = lz - z0;
        const vl = Math.hypot(vx, vy, vz) || 1;
        const lit = shade <= 0 || d < 1 ? 1 : reaches(px, py, z0, vx / d, vy / d, vz / d, d);
        let share = f * f * slope([vx / vl, vy / vl, vz / vl]) * (1 - scene.shadow * shade * (1 - lit));
        if (cone) share *= aim;
        add(l.color, l.strength * share);
        if (l.add) addedOf(l.color, l.add * l.strength * share).forEach((v, c) => (added[c]! += v));
      };
      lights.forEach((l, i) => point(l.x / s, l.y / s, l.z / s, l.reach / s, l, shades[i]!, cones[i]));
      lines.forEach((l, i) => {
        const [cx, cy] = nearestOnLine(l.x0 / s, l.y0 / s, l.x1 / s, l.y1 / s, px, py);
        point(cx, cy, l.z / s, l.reach / s, l, shades[lights.length + i]!);
      });
      const light = stepped(sum);
      const glow = stepped(added);
      const o = (y * ow + x) * 4;
      for (let c = 0; c < 3; c++) out[o + c] = encodeLight(Math.max(light[c]!, scene.least));
      out[o + 3] = 255;
      if (scene.added) {
        const a = o + ow * oh * 4;
        for (let c = 0; c < 3; c++) out[a + c] = Math.round(Math.min(Math.max(glow[c]!, 0), 1) * 255);
        out[a + 3] = 255;
      }
    }
  }
  return out;
}

/** Whether a texel's heights (top, underside, below) stop a way at height `ray`: what stands more than `level` over it; open air under a thing lets it by. */
function blocks(c: readonly [number, number, number], ray: number, level: number): boolean {
  if (c[1] > c[2]) return c[2] > ray + level || (ray >= c[1] && c[0] > ray + level);
  return c[0] > ray + level;
}

/** How much of a way at height `ray` a texel's heights stop, softly over `w` (the soft look's `blocks`). */
function blockOf(c: readonly [number, number, number], ray: number, w: number): number {
  const smooth = (e0: number, e1: number, v: number) => {
    const t = Math.min(Math.max((v - e0) / (e1 - e0), 0), 1);
    return t * t * (3 - 2 * t);
  };
  if (c[1] > c[2]) return Math.max(smooth(0, w, c[2] - ray), smooth(0, w, c[0] - ray) * smooth(-w, 0, ray - c[1]));
  return smooth(0, w, c[0] - ray);
}

/**
 * The slope across a point at height c, from the heights two and one texels before it and one and two after: over
 * all four steps where none is an edge (two steps more than `EDGE` apart), so a gentle slope stored a height level
 * every few texels still reads as one; else over the two steps beside it, their mean on a slope, at an edge the
 * smaller step, and level at a peak or a pit, so the ground beside a box, a box's flat top, and a post's top are level.
 */
function slopeAcross(a2: number, a1: number, c: number, b1: number, b2: number): number {
  const a = c - a1;
  const b = b1 - c;
  if (Math.max(a1 - a2, a, b, b2 - b1) - Math.min(a1 - a2, a, b, b2 - b1) <= EDGE) return (b2 - a2) / 4;
  if (Math.abs(a - b) <= EDGE) return (a + b) / 2;
  return a * b <= 0 ? 0 : Math.abs(a) < Math.abs(b) ? a : b;
}

/** The point of the line from (ax, ay) to (bx, by) nearest (px, py). */
function nearestOnLine(ax: number, ay: number, bx: number, by: number, px: number, py: number): [number, number] {
  const ex = bx - ax;
  const ey = by - ay;
  const ee = ex * ex + ey * ey;
  const t = ee > 0 ? Math.min(Math.max(((px - ax) * ex + (py - ay) * ey) / ee, 0), 1) : 0;
  return [ax + ex * t, ay + ey * t];
}
