// A body's drawn size (SPEC 8.2, 19.1): its species' length and height grown by the cube root of its mass over its
// natural mass, so a grown body is drawn larger and a shrunk one smaller, by as much as its mass says. A body much
// under a cell is magnified so it reads beside the scientist (a lab rat would be a few pixels true to scale): three
// times up to 0.3 of a cell, then less and less, none from a cell and a half up. The magnifying never draws a
// larger body smaller. It keeps every body inside its box (sim/body.ts) but one whose largest dimension is between
// half a cell and a cell (a rat grown past 2.4 kg, a boar shrunk under 12.5 kg), which may reach a quarter of a cell
// past its one cell.

import { SPECIES, type SpeciesId } from '../../content/species.ts';

/** The drawn size of a body's largest dimension, in cells, from its true size. Continuous and rising. */
function magnified(cells: number): number {
  if (cells <= 0.3) return cells * 3;
  if (cells <= 1.5) return 0.9 + (cells - 0.3) * 0.5;
  return cells;
}

/** Length (nose to tail; a person front to back) and height, in cells, as drawn. */
export function drawnSize(species: SpeciesId, mass: number): { len: number; h: number } {
  const sp = SPECIES[species];
  const k = Math.cbrt(Math.max(1, mass) / sp.mass);
  const len = (sp.length / 1000) * k;
  const h = (sp.height / 1000) * k;
  const big = Math.max(len, h);
  const m = magnified(big) / big;
  return { len: len * m, h: h * m };
}
