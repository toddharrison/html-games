// The seasons on the things that stand on the ground (2026-11-28): snow lying on whatever is drawn (a
// tree's tiers, a rock's top, a log, a bush), and leaves turning in the autumn. Each works on a finished
// drawing and is cached per drawing and amount, so every tree and rock gets it without being drawn anew.

import { rh } from './tiles.ts';

const capped = new WeakMap<HTMLCanvasElement, HTMLCanvasElement[]>();
const turned = new WeakMap<HTMLCanvasElement, HTMLCanvasElement>();

/**
 * A drawing with snow lying on it, `level` 1 (a little on the tops) to 3 (heavy): white along every edge
 * that faces up (a pixel with nothing over it), deeper the more there is, a little blue on the lower
 * pixels; on a level-3 conifer, some on the tiers inside the crown too.
 */
export function snowCap(src: HTMLCanvasElement, level: number): HTMLCanvasElement {
  if (level <= 0) return src;
  let list = capped.get(src);
  if (!list) capped.set(src, (list = []));
  const hit = list[level];
  if (hit) return hit;
  const W = src.width;
  const H = src.height;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, W, H);
  const d = img.data;
  const out = new Uint8ClampedArray(d);
  const alpha = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? 0 : d[(y * W + x) * 4 + 3]!);
  const lum = (x: number, y: number) => {
    const o = (y * W + x) * 4;
    return d[o]! + d[o + 1]! + d[o + 2]!;
  };
  const deep = [0, [0.5, 0], [0.85, 0.45], [1, 0.8, 0.35]][level] as number[];
  for (let x = 0; x < W; x++) {
    for (let y = 0; y < H; y++) {
      if (alpha(x, y) < 120) continue;
      // How far down from an edge open to the sky (or, heavy, from a dark gap between tiers).
      let k = 0;
      while (k < 3 && y - k - 1 >= -1 && alpha(x, y - k - 1) >= 120 && !(level === 3 && k === 0 && lum(x, y - 1) + 90 < lum(x, y))) k++;
      if (k >= deep.length) continue;
      const p = deep[k]!;
      if (rh(x, y, 610 + level) >= p) continue;
      const o = (y * W + x) * 4;
      const [r, gg, b] = k === 0 ? [240, 244, 243] : [214, 224, 232];
      out[o] = r;
      out[o + 1] = gg;
      out[o + 2] = b;
    }
  }
  img.data.set(out);
  g.putImageData(img, 0, 0);
  list[level] = c;
  return c;
}

/** A drawing with its green leaves turned for the autumn: red and rust and brown, the rest as it was. */
export function autumn(src: HTMLCanvasElement): HTMLCanvasElement {
  const hit = turned.get(src);
  if (hit) return hit;
  const c = document.createElement('canvas');
  c.width = src.width;
  c.height = src.height;
  const g = c.getContext('2d')!;
  g.drawImage(src, 0, 0);
  const img = g.getImageData(0, 0, c.width, c.height);
  const d = img.data;
  for (let o = 0; o < d.length; o += 4) {
    const r = d[o]!;
    const gg = d[o + 1]!;
    const b = d[o + 2]!;
    if (d[o + 3]! < 40 || gg <= r || gg <= b) continue;
    // Green turns: brighter greens to red and rust, darker ones to brown.
    const bright = (r + gg + b) / 3;
    const n = rh(o, 0, 620);
    d[o] = Math.min(255, bright * (n < 0.4 ? 1.4 : n < 0.75 ? 1.25 : 1.05) + 12);
    d[o + 1] = bright * (n < 0.4 ? 0.62 : n < 0.75 ? 0.82 : 0.78);
    d[o + 2] = bright * (n < 0.75 ? 0.45 : 0.55);
  }
  g.putImageData(img, 0, 0);
  turned.set(src, c);
  return c;
}

/** A tile's snow cover (0–1) as a level for `snowCap`: 0 none, 1 a little, 2, 3 heavy. */
export function snowLevel(cover: number): number {
  return cover < 0.2 ? 0 : cover < 0.5 ? 1 : cover < 0.8 ? 2 : 3;
}
