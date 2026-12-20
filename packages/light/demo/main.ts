// The light demo (dev only): a small Deep to judge the light in. A timbered gallery from the left, a side passage
// north to a fork, a bend lined with pale flowstone that turns south, and a chamber with columns, a still pool,
// glow-worms on its north roof, and a crystal in its east wall. The hireling carries a torch, a lantern (hooded or
// not), or a bullseye that aims at the mouse, and can leave candles; F fills the chamber with fog, smoke, or a gas.
// Two figures stand in the gallery to cast shadows. `window.lightDemo` drives it for scripts/shots.mjs. A placeholder
// place, laid out by hand: the games make theirs from their own history.

import { lightField, type LightGrid, type LightSource, visibleFrom } from '../src/index.ts';
import { checkAgreement, createLightLayer, distanceAt, flickerOf, type LayerFrame, type LayerLight, makeRelief, rockField } from '../src/webgl/index.ts';

const W = 60;
const H = 36;
/** Pixels of art a tile, and how many times over it is drawn. */
const ART = 16;
const PPT = 48;
const SEE = 20;
const EXPOSURE = 620;

/** A hash in [0, 1) for drawing (not the sim). */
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

// ---- The place ----
const opaque = new Uint8Array(W * H).fill(1);
const reflect = new Uint8Array(W * H).fill(25);
const kind = new Uint8Array(W * H); // 0 rock, 1 floor, 2 gallery floor, 3 flowstone wall, 4 water, 5 column
const at = (x: number, y: number) => y * W + x;
const open = (x: number, y: number, k = 1) => {
  if (x < 0 || y < 0 || x >= W || y >= H) return;
  opaque[at(x, y)] = 0;
  reflect[at(x, y)] = 12;
  kind[at(x, y)] = k;
};
for (let x = 1; x <= 30; x++) for (let y = 8; y <= 9; y++) open(x, y, 2);
for (let y = 2; y <= 7; y++) open(15, y, 2);
for (let x = 12; x <= 18; x++) open(x, 2, 2);
for (let y = 8; y <= 21; y++) for (let x = 29; x <= 30; x++) open(x, y, 1);
for (let x = 30; x <= 34; x++) for (let y = 20; y <= 21; y++) open(x, y, 1);
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x - 44) / 12;
    const dy = (y - 22) / 9;
    if (dx * dx + dy * dy < 1 - rh(x, y, 3) * 0.18) open(x, y, 1);
  }
}
for (let y = 0; y < H; y++) {
  for (let x = 0; x < W; x++) {
    const dx = (x - 47) / 5;
    const dy = (y - 25) / 2.6;
    if (dx * dx + dy * dy < 1) {
      open(x, y, 4);
      reflect[at(x, y)] = 70;
    }
  }
}
for (const [x, y] of [[38, 19], [41, 26], [51, 18], [36, 24]] as const) {
  opaque[at(x, y)] = 1;
  kind[at(x, y)] = 5;
  reflect[at(x, y)] = 45;
}
// The bend's outer walls are pale flowstone: they throw the light back round the corner.
const pale = (x: number, y: number) => {
  if (!opaque[at(x, y)]) return;
  reflect[at(x, y)] = 65;
  kind[at(x, y)] = 3;
};
for (let y = 6; y <= 23; y++) for (const x of [28, 31]) pale(x, y);
for (let x = 26; x <= 33; x++) for (const y of [7, 22]) pale(x, y);

const grid: LightGrid = { w: W, h: H, opaque, reflect };
// Glow-worms on the chamber's north roof; a crystal in its east wall.
const WORM: LayerLight['color'] = [0.08, 0.36, 0.34];
const glows: LayerLight[] = [];
for (let y = 13; y <= 17; y++) {
  for (let x = 36; x <= 50; x++) if (!opaque[at(x, y)] && rh(x, y, 9) < 0.32) glows.push({ x: x + 0.5, y: y + 0.5, power: 40, radius: 2, color: WORM, soft: true });
}
const worms = glows.flatMap((s, i) => Array.from({ length: 5 }, (_, k) => [s.x - 0.5 + rh(i, k, 41), s.y - 0.5 + rh(i, k, 83), rh(i, k, 127)] as const));
let cx = W - 2;
while (opaque[at(cx, 21)]) cx--;
const crystal = { x: cx + 0.95, y: 21.5 };
glows.push({ x: cx + 0.5, y: 21.5, power: 60, radius: 3, color: [0.5, 0.36, 1], soft: true });

// ---- The ground: its colours, and the shape the light works on ----
const rock = rockField(W, H, opaque, 8, (x, y) => (kind[at(Math.floor(x), Math.floor(y))] === 2 ? 0.3 : 1) * (noise(x * 1.2, y * 1.2, 5) - 0.5) * 2.4);
const pool = rockField(W, H, kind.map((k) => (k === 4 ? 1 : 0)), 8, (x, y) => (noise(x, y, 6) - 0.5) * 1.5);
const world = document.createElement('canvas');
world.width = W * ART;
world.height = H * ART;
const wg = world.getContext('2d')!;
const shape = new Float32Array(world.width * world.height);
const stand = new Float32Array(shape.length);
const gloss = new Float32Array(shape.length);
{
  const img = wg.createImageData(world.width, world.height);
  for (let py = 0; py < world.height; py++) {
    for (let px = 0; px < world.width; px++) {
      const x = (px + 0.5) / ART;
      const y = (py + 0.5) / ART;
      const i = py * world.width + px;
      const d = distanceAt(rock, x, y);
      const edge = distanceAt(pool, x, y);
      const n = noise(x * 1.5, y * 1.5, 7) * 0.6 + noise(x * 5, y * 5, 8) * 0.4;
      const k = kind[at(Math.floor(x), Math.floor(y))]!;
      let c: [number, number, number] = k === 2 ? [106, 86, 64] : [138, 126, 108];
      shape[i] = 0.16 * n;
      if (d < 0) {
        const back = k === 3 || k === 5 ? 0 : Math.min(1, Math.max(0, (-d - 0.3) / 0.4));
        c = k === 3 || k === 5 ? [220, 202, 166] : [146 - 122 * back, 134 - 112 * back, 116 - 94 * back];
        shape[i] = 0.75 * Math.min(1, -d / 0.6) + 0.3 * n;
        gloss[i] = k === 3 || k === 5 ? 0.6 : 0;
      } else if (edge < 0) {
        c = [150, 146, 122];
        stand[i] = 0.06 + 0.85 * Math.min(1, -edge / 1.6);
        gloss[i] = 1;
      } else {
        gloss[i] = 0.55 * Math.max(0, 1 - edge / 1.5);
        if (edge < 0.2) c = [206, 192, 162];
      }
      const tone = 0.8 + 0.4 * n + 0.1 * (rh(px, py) - 0.5);
      for (const j of [0, 1, 2] as const) img.data[i * 4 + j] = c[j] * tone;
      img.data[i * 4 + 3] = 255;
    }
  }
  wg.putImageData(img, 0, 0);
  /** Something round that stands up, `high` tiles of it. */
  const mound = (x: number, y: number, r: number, high: number, tint: string) => {
    for (let py = Math.floor((y - r) * ART); py <= (y + r) * ART; py++) {
      for (let px = Math.floor((x - r) * ART); px <= (x + r) * ART; px++) {
        const e = Math.hypot((px + 0.5) / ART - x, (py + 0.5) / ART - y) / r;
        if (e >= 1) continue;
        const i = py * world.width + px;
        stand[i] = high * (1 - e) ** 0.7;
        shape[i] = stand[i]! * 0.8;
        gloss[i] = 0.4;
        wg.fillStyle = tint;
        wg.fillRect(px, py, 1, 1);
      }
    }
  };
  for (let y = 0; y < H; y++) {
    for (let x = 33; x < W; x++) {
      const n = rh(x, y, 21);
      if (kind[at(x, y)] === 1 && n < 0.07) mound(x + 0.5, y + 0.5, 0.2 + n * 2.4, 0.4 + n * 6, '#d8ccb0');
    }
  }
  for (let x = 3; x <= 28; x += 4) for (const y of [8.1, 9.9]) mound(x + 0.5, y, 0.16, 0.95, '#6b4a2c');
}
const relief = makeRelief(ART, world.width, world.height, shape, stand, gloss);

// ---- The view ----
const view = document.getElementById('view') as HTMLCanvasElement;
const status = document.getElementById('status')!;
const layer = createLightLayer(view);
if (!layer) status.textContent = ' — this browser has no WebGL2: the light can\'t be drawn.';
const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d')!;
};
const COLS = view.width / PPT;
const ROWS = view.height / PPT;
const sg = sheet(COLS * ART, ROWS * ART);
const eg = sheet(COLS * ART, ROWS * ART);
const ag = sheet(COLS * 4, ROWS * 4);

type Mode = 'torch' | 'lantern' | 'hooded' | 'bullseye' | 'none';
/** The air in the chamber. Gas lies low and thick; smoke hangs; fog is everywhere and thin. */
const AIRS = {
  clear: null,
  fog: { color: '168,184,194', thick: 0.3, r: 7 },
  smoke: { color: '128,120,112', thick: 1, r: 4.5 },
  gas: { color: '140,190,50', thick: 1, r: 4 },
} as const;
type AirName = keyof typeof AIRS;
const state = {
  hx: 3,
  hy: 8,
  mode: 'torch' as Mode,
  mouse: [0, 0] as [number, number],
  candles: [] as [number, number][],
  air: 'clear' as AirName,
  still: false,
};
const figures: [number, number][] = [[7, 9], [10, 8]];

function corner(): [number, number] {
  const snap = (v: number) => Math.round(v * ART) / ART;
  return [snap(Math.min(Math.max(state.hx + 0.5 - COLS / 2, 0), W - COLS)), snap(Math.min(Math.max(state.hy + 0.5 - ROWS / 2, 0), H - ROWS))];
}

/** The lights carried and left: the layer's, from which the sim's are taken. */
function flames(vx: number, vy: number, t: number): LayerLight[] {
  const out: LayerLight[] = [];
  const add = (seed: number, wild: number, l: Omit<LayerLight, 'flicker'>) => {
    const f = flickerOf(seed, t, state.still ? 0 : wild);
    out.push({ ...l, x: l.x + f.dx, y: l.y + f.dy, flicker: f.k });
  };
  const x = state.hx + 0.5;
  const y = state.hy + 0.5;
  if (state.mode === 'torch') add(1, 1, { x, y, z: 1.15, size: 0.13, color: [1, 0.56, 0.23], power: 1000, radius: 9 });
  if (state.mode === 'lantern') add(1, 0.3, { x, y, z: 0.6, size: 0.09, color: [1, 0.68, 0.34], power: 700, radius: 7 });
  if (state.mode === 'hooded') add(1, 0.3, { x, y, z: 0.6, size: 0.06, color: [1, 0.6, 0.28], power: 220, radius: 2 });
  if (state.mode === 'bullseye') {
    const mx = state.mouse[0] / PPT + vx - x;
    const my = state.mouse[1] / PPT + vy - y;
    const n = Math.hypot(mx, my) || 1;
    add(1, 0.2, { x, y, z: 0.7, size: 0.05, color: [1, 0.74, 0.44], power: 1400, radius: 13, beam: { dx: Math.round((mx / n) * 64), dy: Math.round((my / n) * 64), num: 9, den: 100 } });
  }
  state.candles.forEach(([a, b], i) => add(10 + i, 0.45, { x: a + 0.5, y: b + 0.5, z: 0.2, size: 0.05, color: [1, 0.66, 0.32], power: 360, radius: 4 }));
  return out;
}

const source = (l: LayerLight): LightSource => {
  const s = { x: Math.floor(l.x), y: Math.floor(l.y), power: l.power, radius: l.radius };
  return l.beam ? { ...s, beam: l.beam } : s;
};

function drawGlow(vx: number, vy: number, t: number, lit: readonly LayerLight[]): void {
  eg.clearRect(0, 0, eg.canvas.width, eg.canvas.height);
  const put = (x: number, y: number, w: number, h: number, c: string) => {
    eg.fillStyle = c;
    eg.fillRect(Math.round((x - vx) * ART), Math.round((y - vy) * ART), w, h);
  };
  for (const [x, y, k] of worms) put(x, y, 1, 1, `rgba(120,245,225,${0.5 + 0.4 * Math.sin(t * 0.0013 + k * 40)})`);
  for (const [dx, dy, s] of [[-0.3, -0.25, 5], [-0.1, 0.1, 7], [-0.25, 0.35, 4]] as const) {
    for (let j = 0; j < s; j++) put(crystal.x + dx + j / ART / 2, crystal.y + dy - j / ART, 2, 1, `rgba(150,112,255,${0.5 - 0.04 * j})`);
  }
  for (const l of lit) {
    put(l.x - 1 / ART, l.y - 2 / ART, 2, 3, '#ffb84e');
    put(l.x - 0.5 / ART, l.y - 3 / ART, 1, 3, '#fff0c0');
  }
}

function drawAir(vx: number, vy: number): void {
  ag.clearRect(0, 0, ag.canvas.width, ag.canvas.height);
  const a = AIRS[state.air];
  if (!a) return;
  for (const [x, y, k] of [[41, 21, 1], [46, 20, 0.9], [44, 25, 1], [38, 23, 0.7]] as const) {
    const g = ag.createRadialGradient((x - vx) * 4, (y - vy) * 4, 0, (x - vx) * 4, (y - vy) * 4, a.r * 4);
    g.addColorStop(0, `rgba(${a.color},${a.thick * k * 0.7})`);
    g.addColorStop(1, `rgba(${a.color},0)`);
    ag.fillStyle = g;
    ag.fillRect(0, 0, ag.canvas.width, ag.canvas.height);
  }
}

let frame: LayerFrame | null = null;
function draw(now: number): void {
  if (!layer) return;
  const t = state.still ? 4000 : now;
  const [vx, vy] = corner();
  sg.drawImage(world, -vx * ART, -vy * ART);
  for (const [x, y, c] of [...figures.map(([x, y]) => [x, y, '#4a3c3a'] as const), [state.hx, state.hy, '#46566e'] as const]) {
    sg.fillStyle = c;
    sg.beginPath();
    sg.arc((x - vx + 0.5) * ART, (y - vy + 0.5) * ART, 4.5, 0, Math.PI * 2);
    sg.fill();
  }
  const lit = flames(vx, vy, t);
  const lights = [...glows, ...lit];
  drawGlow(vx, vy, t, lit);
  drawAir(vx, vy);
  frame = {
    grid,
    lights,
    field: lightField(grid, lights.map(source)),
    see: SEE,
    exposure: EXPOSURE,
    view: { x: vx, y: vy, ppt: PPT },
    rock,
    relief,
    sight: visibleFrom(grid, state.hx, state.hy, W + H),
    eye: { x: state.hx + 0.5, y: state.hy + 0.5 },
    emissive: eg.canvas,
    air: ag.canvas,
    dust: 0.4,
    prisms: [{ ...crystal, reach: 6, color: [0.95, 0.8, 1], seed: 1 }],
    bodies: [...figures, [state.hx, state.hy] as const].map(([x, y]) => ({ x: x + 0.5, y: y + 0.5, r: 0.26 })),
    time: t,
    ease: state.still ? 0 : 90,
  };
  layer.render(sg.canvas, frame);
}

const KEYS: Record<string, [number, number]> = {
  KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0],
};
const MODES: Record<string, Mode> = { Digit1: 'torch', Digit2: 'lantern', Digit3: 'hooded', Digit4: 'bullseye', Digit5: 'none' };
addEventListener('keydown', (e) => {
  const step = KEYS[e.code];
  if (step) {
    const nx = state.hx + step[0];
    const ny = state.hy + step[1];
    if (!opaque[at(nx, ny)]) [state.hx, state.hy] = [nx, ny];
    e.preventDefault();
  }
  const mode = MODES[e.code];
  if (mode) state.mode = mode;
  if (e.code === 'KeyC') state.candles.push([state.hx, state.hy]);
  if (e.code === 'KeyF') {
    const names = Object.keys(AIRS) as AirName[];
    state.air = names[(names.indexOf(state.air) + 1) % names.length]!;
  }
  if (e.code === 'KeyK' && layer && frame) {
    const r = checkAgreement(layer, view, frame);
    status.textContent = ` — agreement: ${r.checked - r.mismatches.length}/${r.checked}`;
  }
});
view.addEventListener('mousemove', (e) => {
  const r = view.getBoundingClientRect();
  state.mouse = [e.clientX - r.left, e.clientY - r.top];
});

let running = true;
const loop = (t: number) => {
  if (running) draw(t);
  requestAnimationFrame(loop);
};
requestAnimationFrame(loop);

declare global {
  interface Window {
    lightDemo: unknown;
  }
}
window.lightDemo = {
  ready: !!layer,
  float: layer?.float ?? false,
  /** Stop the animation and draw once on demand (for shots). */
  hold(on: boolean) {
    running = !on;
    state.still = on;
  },
  set(p: Partial<typeof state>) {
    Object.assign(state, p);
    draw(0);
  },
  check: () => (layer && frame ? checkAgreement(layer, view, frame) : { checked: 0, mismatches: [] }),
  /** Milliseconds a frame takes, drawing and GPU together, over `n` frames as fast as they go. */
  time(n: number) {
    const t0 = performance.now();
    for (let i = 0; i < n; i++) draw(i * 16);
    layer?.probe([[0, 0]]);
    return (performance.now() - t0) / n;
  },
};
