// The ground's shape, for the layer: which way each point of the picture faces, how high what stands on the floor
// is, and how wet it is. A game gives a height and a gloss for each pixel of its ground art; light then rakes across
// it, and what stands up shades what is behind it. No WebGL here: tested in Node.

export interface Relief {
  /** Pixels a tile, and the size in pixels. It covers the grid from its corner. */
  ppt: number;
  w: number;
  h: number;
  /** RGBA a pixel: the slope's x and y (128 is level), the height of what stands there, the gloss. */
  data: Uint8Array;
}

/** The tallest thing on a floor a relief can hold, in tiles. */
export const RELIEF_TALL = 1.5;

/**
 * Pack a relief. `shape` is the surface's height in tiles, read only for its slopes (rock faces included); `stand`
 * the height in tiles of what stands on an open floor and so casts a shadow (0 in the rock, whose shadows come from
 * its outline); `gloss` 0 dry to 1, and **standing water over 0.9**, which the layer ripples.
 */
export function makeRelief(ppt: number, w: number, h: number, shape: Float32Array, stand: Float32Array, gloss: Float32Array): Relief {
  const data = new Uint8Array(w * h * 4);
  const byte = (v: number) => (v < 0 ? 0 : v > 1 ? 255 : Math.round(v * 255));
  for (let y = 0; y < h; y++) {
    const up = (y > 0 ? y - 1 : y) * w;
    const dn = (y < h - 1 ? y + 1 : y) * w;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const gx = ((shape[y * w + Math.min(x + 1, w - 1)]! - shape[y * w + Math.max(x - 1, 0)]!) * ppt) / 2;
      const gy = ((shape[dn + x]! - shape[up + x]!) * ppt) / 2;
      const n = Math.sqrt(gx * gx + gy * gy + 1);
      data[i * 4] = Math.round(127.5 - (gx / n) * 127);
      data[i * 4 + 1] = Math.round(127.5 - (gy / n) * 127);
      data[i * 4 + 2] = byte(stand[i]! / RELIEF_TALL);
      data[i * 4 + 3] = byte(gloss[i]!);
    }
  }
  return { ppt, w, h, data };
}
