// The open layer's demo (dev only): a stretch of open country seen from straight above, as a picture of colours and a
// picture of heights, lit by a sun at three times of day or a moon, with a blast, a beam, or many lights at once. Flat
// ground and a dirt track, a gabled roof (a sloped top), low crates and a bunker, a mast (tall and thin) on its base,
// fence posts, trees, and a round hill; and, when asked, a head on four thin legs with open air under it (or the same
// built solid); and, by its spotlights, a vehicle with a lamp either side of its prow and one on its turret, a squad
// and a jeep ahead of it. Nothing in the colours is shaded: the light does all of it. The lights may add their own colour.
// `window.openDemo` drives it for scripts/shots.mjs. The numbers (the sun's, the lights', the steps) are the demo's own.

import {
  createOpenLayer, decodeLight, encodeLight, type Heights, lightHeights, LONGEST_SHADOW, type OpenFrame, type OpenLight, type OpenLine, type OpenLook, shadowCasters, stackHeight,
  type Sun,
} from '../src/webgl/index.ts';

const WW = 640;
const WH = 520;
/** What a full height stands for, in world pixels. */
const TOP = 48;
/** How many times over the light picture is shown. */
const SHOW = 3;

/** A hash in [0, 1) for drawing. */
function rh(x: number, y: number, k = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2147483647)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number, k = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const e = (t: number) => t * t * (3 - 2 * t);
  const fx = e(x - ix);
  const fy = e(y - iy);
  return (rh(ix, iy, k) * (1 - fx) + rh(ix + 1, iy, k) * fx) * (1 - fy) + (rh(ix, iy + 1, k) * (1 - fx) + rh(ix + 1, iy + 1, k) * fx) * fy;
}

// ---- The world: a colour and a height (0 to 255 of TOP) for each pixel ----
const height = new Uint8Array(WW * WH);
/** The same heights before they are rounded to levels, in world pixels: what the finer heights (F) are made from. */
const tall = new Float32Array(WW * WH);
const color = new Uint8ClampedArray(WW * WH * 4);
const put = (x: number, y: number, h: number, c: readonly [number, number, number]) => {
  if (x < 0 || y < 0 || x >= WW || y >= WH) return;
  const i = y * WW + x;
  height[i] = Math.round((Math.min(h, TOP) / TOP) * 255);
  tall[i] = Math.min(h, TOP);
  color.set([c[0], c[1], c[2], 255], i * 4);
};
const vary = (c: readonly [number, number, number], x: number, y: number, k: number): [number, number, number] => {
  const t = 0.93 + 0.14 * rh(x, y, k);
  return [c[0] * t, c[1] * t, c[2] * t];
};
for (let y = 0; y < WH; y++) {
  for (let x = 0; x < WW; x++) {
    const n = noise(x / 23, y / 23, 1);
    const grass: [number, number, number] = [86 + 30 * n, 118 + 14 * n, 60 + 8 * n];
    const track = Math.abs(y - (262 + 34 * Math.sin(x / 70))) < 6 + 2 * noise(x / 9, y / 9, 2);
    put(x, y, 0, vary(track ? [148, 122, 88] : grass, x, y, 3));
  }
}
const box = (x0: number, y0: number, w: number, h: number, high: number, c: readonly [number, number, number]) => {
  for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) put(x, y, high, vary(c, x, y, 4));
};
// A house with a gabled roof, its ridge east to west: 9 at the eaves, 19 at the ridge.
for (let y = 160; y < 190; y++) for (let x = 190; x < 236; x++) put(x, y, 9 + 10 * (1 - Math.abs(y + 0.5 - 175) / 15), vary([152, 72, 58], x, y, 5));
// Crates, a shed, a bunker.
box(268, 176, 10, 10, 7, [150, 112, 66]);
box(280, 180, 8, 8, 5, [150, 112, 66]);
box(270, 188, 7, 7, 9, [128, 98, 60]);
box(196, 300, 18, 12, 10, [116, 112, 104]);
box(330, 318, 32, 20, 8, [146, 146, 136]);
// The mast on its base: tall and thin.
box(296, 236, 11, 11, 5, [104, 104, 110]);
box(300, 240, 3, 3, 44, [84, 86, 96]);
// Fence posts along the track.
for (let x = 372; x <= 452; x += 8) put(x, 224, 8, [110, 88, 62]);
// Trees: round crowns.
for (const [cx, cy, r, high] of [[238, 226, 7, 15], [252, 232, 6, 12], [410, 170, 8, 16], [178, 250, 7, 14], [440, 340, 6, 13], [222, 350, 7, 15]] as const) {
  for (let y = cy - r; y <= cy + r; y++) {
    for (let x = cx - r; x <= cx + r; x++) {
      const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / r;
      if (d < 1) put(x, y, high * Math.sqrt(1 - d * d * 0.85), vary([50 + 10 * noise(x / 3, y / 3, 6), 90, 44], x, y, 7));
    }
  }
}
// A round hill, gently sloped, and rocks.
for (let y = 270; y < 350; y++) {
  for (let x = 380; x < 460; x++) {
    const d = Math.hypot(x + 0.5 - 420, y + 0.5 - 300) / 34;
    if (d < 1) put(x, y, 16 * (1 - d) * (1 - d) * (3 - 2 * (1 - d)),vary([98, 120, 64], x, y, 8));
  }
}
for (const [cx, cy, r] of [[350, 200, 3], [356, 204, 2], [214, 270, 3], [460, 250, 2]] as const) {
  for (let y = cy - r; y <= cy + r; y++) for (let x = cx - r; x <= cx + r; x++) if (Math.hypot(x + 0.5 - cx, y + 0.5 - cy) < r) put(x, y, 4, vary([132, 128, 120], x, y, 9));
}

// ---- The demo's numbers ----
const DEG = Math.PI / 180;
const TIMES: Record<string, Sun> = {
  morning: { bearing: 95 * DEG, elevation: 14 * DEG, color: [1, 0.84, 0.62], strength: 0.78, sky: [0.26, 0.3, 0.4] },
  noon: { bearing: 165 * DEG, elevation: 62 * DEG, color: [1, 0.98, 0.92], strength: 0.72, sky: [0.3, 0.32, 0.38] },
  evening: { bearing: 262 * DEG, elevation: 12 * DEG, color: [1, 0.68, 0.42], strength: 0.85, sky: [0.24, 0.22, 0.34] },
  night: { bearing: 220 * DEG, elevation: 38 * DEG, color: [0.6, 0.7, 1], strength: 0.24, sky: [0.05, 0.07, 0.12] },
};
type TimeName = 'morning' | 'noon' | 'evening' | 'night';
const BLAST: OpenLight = { x: 262, y: 206, z: 6, color: [1, 0.72, 0.38], strength: 2.4, reach: 110, shadows: true };
// From just off the mast's top, which it would otherwise be inside of, to the far side of the hill.
const BEAM: OpenLine = { x0: 306, y0: 245, x1: 452, y1: 330, z: 12, color: [1, 0.3, 0.22], strength: 1.6, reach: 40, shadows: true };
const MANY: OpenLight[] = [
  { x: 250, y: 290, z: 5, color: [1, 0.7, 0.4], strength: 1.4, reach: 80, shadows: true },
  { x: 350, y: 220, z: 5, color: [1, 0.85, 0.6], strength: 2.2, reach: 90, shadows: true },
  { x: 216, y: 210, z: 4, color: [1, 0.6, 0.3], strength: 1.0, reach: 60, shadows: true },
  { x: 400, y: 260, z: 6, color: [0.6, 0.8, 1], strength: 1.8, reach: 80, shadows: true },
  { x: 300, y: 330, z: 3, color: [1, 0.9, 0.5], strength: 0.8, reach: 50, shadows: true },
  { x: 440, y: 190, z: 8, color: [1, 0.5, 0.3], strength: 1.2, reach: 70, shadows: true },
];
const MANY_LINE: OpenLine = { x0: 180, y0: 330, x1: 260, y1: 360, z: 8, color: [0.4, 1, 0.5], strength: 1.3, reach: 30, shadows: true };
// A blast low on the ground west of the head on legs: its light reaches under the head.
const BLAST_UNDER: OpenLight = { x: 222, y: 291, z: 3, color: [1, 0.72, 0.38], strength: 2.2, reach: 90, shadows: true };
/**
 * A vehicle facing north with its lamps: its hull and turret, and small red things ahead of it (a squad and a jeep),
 * as boxes (x0, y0, x1, y1, height in world pixels, colour); stamped in only with its spotlights on.
 */
const VEHICLE = [
  [264, 350, 278, 362, 6, [96, 100, 88]],
  [268, 354, 274, 360, 9, [84, 88, 78]],
  [267, 311, 269, 313, 3, [170, 40, 36]],
  [273, 308, 275, 310, 3, [170, 40, 36]],
  [279, 314, 281, 316, 3, [170, 40, 36]],
  [250, 288, 256, 292, 4, [150, 50, 40]],
] as const;
/** The lamps: two at the prow's corners, over its top, throwing ahead; one at the turret's front, over its top, where the turret points. */
const LAMP = { color: [0.86, 0.92, 1] as const, shadows: true };
const PROW: OpenLight[] = [
  { ...LAMP, x: 266, y: 350, z: 7, strength: 1.6, reach: 150, spot: { bearing: 0, spread: 44 * DEG, edge: 14 * DEG } },
  { ...LAMP, x: 276, y: 350, z: 7, strength: 1.6, reach: 150, spot: { bearing: 0, spread: 44 * DEG, edge: 14 * DEG } },
];
const TURRET = { x: 271, y: 357, z: 10, out: 3.5, strength: 2, reach: 170, spread: 26 * DEG, edge: 10 * DEG };
function turretLamp(bearing: number): OpenLight {
  const { x, y, z, out, strength, reach, spread, edge } = TURRET;
  return { ...LAMP, x: x + out * Math.sin(bearing), y: y - out * Math.cos(bearing), z, strength, reach, spot: { bearing, spread, edge } };
}
type LightsName = 'none' | 'blast' | 'beam' | 'many' | 'under' | 'spots';
/** How much of each kind of light is added over the surface, with G on. */
const ADD = { blast: 0.45, beam: 0.4, many: 0.35, spots: 0.3 };
/** The head on legs: its box, its top and underside (levels of TOP), and legs 2 across at its corners. */
const LEGS = { x0: 236, y0: 284, x1: 252, y1: 296, top: 128, under: 96, color: [92, 96, 108] as const };
type LegsName = 'none' | 'open' | 'solid';
const isLeg = (x: number, y: number) => (x < LEGS.x0 + 2 || x >= LEGS.x1 - 2) && (y < LEGS.y0 + 2 || y >= LEGS.y1 - 2);
const LEAST = 0.12;
const STEPS = 6;
const SHADOW = 0.7;

const state = {
  time: 'noon' as TimeName,
  lights: 'none' as LightsName,
  look: 'soft' as OpenLook,
  colors: true,
  /** Whether the lights add their own colour. */
  add: false,
  legs: 'none' as LegsName,
  /** Where the turret's lamp points, in radians clockwise from north. */
  swing: 0,
  /** Finer heights: the tops to a 256th of a level, the finer part in the height picture's alpha. */
  fine: false,
  /** The heights picture's corner in the world, its size, and its margin (the light picture is the inside). */
  x: 60,
  y: 40,
  w: 2 * LONGEST_SHADOW + 320,
  h: 2 * LONGEST_SHADOW + 240,
  margin: LONGEST_SHADOW,
  /** Shadow-throwing lights at once: 2 with many lights, to show the cap. */
  casters: 4,
};

// ---- The view ----
const view = document.getElementById('view') as HTMLCanvasElement;
const marks = document.getElementById('marks') as HTMLCanvasElement;
const status = document.getElementById('status')!;
const layer = createOpenLayer(view);
if (!layer) status.textContent = 'This browser has no WebGL2: the light can\'t be drawn.';

/** The heights and colours of the picture's rectangle (the head on legs stamped in with `stackHeight`, if asked for). */
function cut(): { heights: Heights; hImg: ImageData; cImg: ImageData } {
  const { x, y, w, h } = state;
  const data = new Uint8Array(w * h);
  const under = new Uint8Array(w * h);
  const below = new Uint8Array(w * h);
  const part = new Uint8Array(w * h);
  // Stamped with the finer parts when they are on (the boxes and the head stand at whole levels: 0).
  const whole = state.fine ? 0 : undefined;
  const hImg = new ImageData(w, h);
  const cImg = new ImageData(w, h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const wx = x + i;
      const wy = y + j;
      const o = j * w + i;
      if (wx < 0 || wy < 0 || wx >= WW || wy >= WH) continue;
      const v16 = Math.round((tall[wy * WW + wx]! / TOP) * 255 * 256);
      const v = state.fine ? v16 >> 8 : height[wy * WW + wx]!;
      let px = v | (v << 8) | (v << 16) | (state.fine ? (v16 & 0xff) << 24 : 0);
      cImg.data.set(color.subarray((wy * WW + wx) * 4, (wy * WW + wx) * 4 + 4), o * 4);
      if (state.lights === 'spots') {
        for (const [x0, y0, x1, y1, high, c] of VEHICLE) {
          if (wx < x0 || wx >= x1 || wy < y0 || wy >= y1) continue;
          px = stackHeight(px, Math.round((high / TOP) * 255), 0, whole);
          cImg.data.set([...c, 255], o * 4);
        }
      }
      if (state.legs !== 'none' && wx >= LEGS.x0 && wx < LEGS.x1 && wy >= LEGS.y0 && wy < LEGS.y1) {
        px = stackHeight(px, LEGS.top, state.legs === 'solid' || isLeg(wx, wy) ? 0 : LEGS.under, whole);
        cImg.data.set([...LEGS.color, 255], o * 4);
      }
      data[o] = px & 0xff;
      under[o] = (px >>> 8) & 0xff;
      below[o] = (px >>> 16) & 0xff;
      part[o] = px >>> 24;
      hImg.data.set([data[o]!, under[o]!, below[o]!, state.fine ? part[o]! : 255], o * 4);
    }
  }
  return { heights: { w, h, data, under, below, ...(state.fine ? { fine: part } : {}) }, hImg, cImg };
}

function frameOf(c: ReturnType<typeof cut>): OpenFrame {
  const adds = <T extends OpenLight | OpenLine>(l: T, k: number): T => (state.add ? { ...l, add: k } : l);
  const lights =
    state.lights === 'blast' ? [adds(BLAST, ADD.blast)]
    : state.lights === 'under' ? [adds(BLAST_UNDER, ADD.blast)]
    : state.lights === 'many' ? MANY.map((l) => adds(l, ADD.many))
    : state.lights === 'spots' ? [...PROW, turretLamp(state.swing)].map((l) => adds(l, ADD.spots))
    : [];
  const lines = state.lights === 'beam' ? [adds(BEAM, ADD.beam)] : state.lights === 'many' ? [adds(MANY_LINE, ADD.many)] : [];
  return {
    heights: c.hImg,
    fine: state.fine,
    colors: state.colors ? c.cImg : null,
    look: state.look,
    area: { x: state.x, y: state.y, w: state.w, h: state.h },
    top: TOP,
    margin: state.margin,
    sun: TIMES[state.time]!,
    lights,
    lines,
    casters: state.lights === 'many' ? 2 : state.casters,
    least: LEAST,
    steps: STEPS,
    shadow: SHADOW,
    // The light alone with the lights adding: the added picture below it, as a game would ask for it.
    added: !state.colors && state.add,
  };
}

/** Rings round the lights (a line light's at its middle, the line drawn thin): solid where one throws shadows, dashed where it glows without. */
function drawMarks(f: OpenFrame): void {
  const ox = f.area.x + (f.margin ?? 0);
  const oy = f.area.y + (f.margin ?? 0);
  const w = (f.area.w - 2 * (f.margin ?? 0)) * SHOW;
  const h = (f.area.h - 2 * (f.margin ?? 0)) * SHOW;
  marks.width = w;
  marks.height = h;
  const g = marks.getContext('2d')!;
  g.clearRect(0, 0, w, h);
  const lights = f.lights ?? [];
  const lines = f.lines ?? [];
  const throws = shadowCasters([...lights, ...lines], f.casters);
  g.lineWidth = 2;
  const ring = (x: number, y: number, casts: boolean) => {
    g.setLineDash(casts ? [] : [4, 4]);
    g.strokeStyle = casts ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.6)';
    g.beginPath();
    g.arc((x - ox) * SHOW, (y - oy) * SHOW, 11, 0, Math.PI * 2);
    g.stroke();
  };
  lights.forEach((l, i) => {
    ring(l.x, l.y, throws[i]!);
    if (!l.spot) return;
    // A spotlight's way: a short tick from its ring.
    g.setLineDash([]);
    g.beginPath();
    g.moveTo((l.x - ox) * SHOW, (l.y - oy) * SHOW);
    g.lineTo((l.x - ox + 9 * Math.sin(l.spot.bearing)) * SHOW, (l.y - oy - 9 * Math.cos(l.spot.bearing)) * SHOW);
    g.stroke();
  });
  for (const l of lines) {
    g.setLineDash([]);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo((l.x0 - ox) * SHOW, (l.y0 - oy) * SHOW);
    g.lineTo((l.x1 - ox) * SHOW, (l.y1 - oy) * SHOW);
    g.stroke();
  }
  g.lineWidth = 2;
  lines.forEach((l, i) => ring((l.x0 + l.x1) / 2, (l.y0 + l.y1) / 2, throws[lights.length + i]!));
  const names = [...lights.map((l) => `light ${l.strength}`), ...lines.map((l) => `line ${l.strength}`)];
  const said = names.length ? ` · throw shadows: ${names.filter((_, i) => throws[i]).join(', ') || 'none'}; glow only: ${names.filter((_, i) => !throws[i]).join(', ') || 'none'} (cap ${f.casters})` : '';
  const more = `${state.fine ? ' · finer heights' : ''}${state.add ? ' · lights add their colour' : ''}${state.legs !== 'none' ? ` · a head on legs, ${state.legs}` : ''}`;
  status.textContent = `${state.time} · ${state.look} · ${state.colors ? 'colours' : 'the light alone'}${f.added ? ' (and below it, what the lights add)' : ''} · view at ${ox}, ${oy}${said}${more}`;
}

let last: { c: ReturnType<typeof cut>; f: OpenFrame } | null = null;
function draw(): void {
  if (!layer) return;
  const c = cut();
  const f = frameOf(c);
  layer.render(f);
  // The light alone with the added picture below it is twice as tall: shown at half the size.
  const show = f.added ? SHOW / 2 : SHOW;
  const lh = state.h - 2 * state.margin;
  view.style.width = `${(state.w - 2 * state.margin) * show}px`;
  view.style.height = `${(f.added ? 2 * lh : lh) * show}px`;
  marks.style.display = f.added ? 'none' : '';
  drawMarks(f);
  last = { c, f };
}

const TIME_KEYS: Record<string, TimeName> = { Digit1: 'morning', Digit2: 'noon', Digit3: 'evening', Digit4: 'night' };
const LIGHT_KEYS: Record<string, LightsName> = { KeyB: 'blast', KeyL: 'beam', KeyM: 'many', KeyU: 'under', KeyP: 'spots', KeyN: 'none' };
const LOOKS: OpenLook[] = ['stepped', 'soft', 'smooth'];
const LEGS_BY: LegsName[] = ['none', 'open', 'solid'];
const MOVES: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
addEventListener('keydown', (e) => {
  const t = TIME_KEYS[e.code];
  if (t) state.time = t;
  const l = LIGHT_KEYS[e.code];
  if (l) state.lights = l;
  if (e.code === 'KeyV') state.look = LOOKS[(LOOKS.indexOf(state.look) + 1) % LOOKS.length]!;
  if (e.code === 'KeyC') state.colors = !state.colors;
  if (e.code === 'KeyG') state.add = !state.add;
  if (e.code === 'KeyF') state.fine = !state.fine;
  if (e.code === 'KeyR') state.swing = (state.swing + 30 * DEG) % (2 * Math.PI);
  if (e.code === 'KeyO') state.legs = LEGS_BY[(LEGS_BY.indexOf(state.legs) + 1) % LEGS_BY.length]!;
  const m = MOVES[e.code];
  if (m) {
    state.x += m[0];
    state.y += m[1];
    e.preventDefault();
  }
  draw();
});
draw();

/** The frame as it stands drawn as the light alone with the added light below it, read back; then drawn as it was. */
function lightAlone(): { px: Uint8Array; w: number; h: number } {
  draw();
  layer!.render({ ...last!.f, colors: null, added: true });
  const out = { px: layer!.read(), w: view.width, h: view.height / 2 };
  draw();
  return out;
}

declare global {
  interface Window {
    openDemo: unknown;
  }
}
window.openDemo = {
  ready: !!layer,
  set(p: Partial<typeof state>) {
    Object.assign(state, p);
    draw();
  },
  /**
   * Checks of the frame as it stands, on its light alone and the added light: how many channels of the light fall
   * under the least light; in the stepped and soft looks, how far each pixel of both is from the CPU's `lightHeights`;
   * and, a light pixel a texel, how far the game's way of laying them over the colours (a 2× multiply, then an add) is
   * from the layer's own scene lit.
   */
  check() {
    const { px, w, h } = lightAlone();
    const floor = encodeLight(LEAST);
    let below = 0;
    for (let i = 0; i < w * h * 4; i += 4) for (let c = 0; c < 3; c++) if (px[i + c]! < floor) below++;
    const out: { pixels: number; below: number; cpu?: { differ: number; overStep: number; most: number }; composite?: { differ: number; most: number } } = { pixels: w * h, below };
    if (!last) return out;
    const f = last.f;
    if (state.look !== 'smooth') {
      const cpu = lightHeights(last.c.heights, { ...f, added: true }, state.look === 'soft' ? 'soft' : 'stepped');
      let differ = 0;
      let overStep = 0;
      let most = 0;
      const step = 255 / 2 / STEPS + 1;
      for (let i = 0; i < px.length; i += 4) {
        let d = 0;
        for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(px[i + c]! - cpu[i + c]!));
        if (d > 1) differ++;
        if (d > step) overStep++;
        most = Math.max(most, d);
      }
      out.cpu = { differ, overStep, most };
      // The game's way: the colours, × 2 × the light (the 2× multiply), + the added light (an add), each clipped at 1.
      layer!.render({ ...f, colors: last.c.cImg });
      const lit = layer!.read();
      const col = last.c.cImg.data;
      const m = f.margin ?? 0;
      let cd = 0;
      let cmost = 0;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 4;
          const j = ((y + m) * state.w + x + m) * 4;
          let d = 0;
          for (let c = 0; c < 3; c++) {
            const game = Math.min(255, Math.round(Math.min(255, col[j + c]! * decodeLight(px[i + c]!)) + px[w * h * 4 + i + c]!));
            d = Math.max(d, Math.abs(game - lit[i + c]!));
          }
          if (d > 2) cd++;
          cmost = Math.max(cmost, d);
        }
      }
      out.composite = { differ: cd, most: cmost };
      draw();
    }
    return out;
  },
  /** Move the picture by (dx, dy) whole pixels and compare the light alone and the added light where the two pictures overlap; then move back. */
  moved(dx: number, dy: number) {
    const a = lightAlone();
    state.x += dx;
    state.y += dy;
    const b = lightAlone();
    state.x -= dx;
    state.y -= dy;
    draw();
    const fine = a.w / (state.w - 2 * state.margin);
    let shared = 0;
    let differ = 0;
    for (let half = 0; half < 2; half++) {
      for (let y = 0; y < a.h; y++) {
        for (let x = 0; x < a.w; x++) {
          const bx = x - dx * fine;
          const by = y - dy * fine;
          if (bx < 0 || by < 0 || bx >= b.w || by >= b.h) continue;
          shared++;
          const i = ((half * a.h + y) * a.w + x) * 4;
          const j = ((half * b.h + by) * b.w + bx) * 4;
          if (a.px[i] !== b.px[j] || a.px[i + 1] !== b.px[j + 1] || a.px[i + 2] !== b.px[j + 2]) differ++;
        }
      }
    }
    return { shared, differ };
  },
  /** Milliseconds a frame takes, uploads, drawing, and the GPU together, over `n` frames as fast as they go. */
  time(n: number) {
    if (!layer || !last) return 0;
    const f = last.f;
    layer.render(f);
    layer.read();
    const t0 = performance.now();
    for (let i = 0; i < n; i++) layer.render(f);
    layer.read();
    return (performance.now() - t0) / n;
  },
  /** Eight shadow-throwing lights, for timing; with `add`, each adds that much of itself and the added picture is asked for. */
  eight: (add = 0) => {
    const f = last!.f;
    const ox = f.area.x + f.area.w / 2;
    const oy = f.area.y + f.area.h / 2;
    const lights = Array.from({ length: 8 }, (_, i) => ({ ...BLAST, x: ox + 70 * Math.cos(i), y: oy + 60 * Math.sin(i * 1.7), strength: 1 + i * 0.1, add }));
    last = { ...last!, f: { ...f, casters: 8, lights, added: add > 0 && !f.colors } };
  },
};
