// The grid light moves through: a width, a height, and per tile whether it stops light and how much of the light
// falling on it it throws back. Tiles are numbered row by row (`y * w + x`). Outside the grid counts as opaque.

export interface LightGrid {
  w: number;
  h: number;
  /** Non-zero where a tile stops light (rock, a closed door). */
  opaque: ArrayLike<number>;
  /** Per tile, the share of the light falling on it that it throws back, in percent (0 to 100): pale and wet rock, water. */
  reflect: ArrayLike<number>;
}

export function inGrid(g: LightGrid, x: number, y: number): boolean {
  return x >= 0 && y >= 0 && x < g.w && y < g.h;
}

export function tileIndex(g: LightGrid, x: number, y: number): number {
  return y * g.w + x;
}

/** Does (x, y) stop light? Outside the grid does. */
export function blocks(g: LightGrid, x: number, y: number): boolean {
  return !inGrid(g, x, y) || (g.opaque[y * g.w + x] ?? 0) !== 0;
}

/** A grid with nothing in it but `opaque` tiles; every tile throws back `reflect` percent. For tests and demos. */
export function gridFromRows(rows: readonly string[], wall = '#', reflect = 0): LightGrid {
  const h = rows.length;
  const w = rows.reduce((m, r) => (r.length > m ? r.length : m), 0);
  const opaque = new Uint8Array(w * h);
  const refl = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const c = rows[y]![x] ?? wall;
      opaque[y * w + x] = c === wall ? 1 : 0;
      refl[y * w + x] = reflect;
    }
  }
  return { w, h, opaque, reflect: refl };
}
