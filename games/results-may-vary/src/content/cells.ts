// The cell kinds (SPEC 5.1, 5.3): what a cell of the cutaway is, as a small integer code. One name each, used
// everywhere (the grid holds the code; text and drawing look it up by name). No other kinds in this build.
// A cell is solid unless it is air or sea. The island never makes `heldAir` or `heldSea`: they are air and sea
// water a device has held solid (sim/hook/ray.ts), until it passes.

/** Every kind, in code order: `CELL_KINDS[code]` is its name. */
export const CELL_KINDS = [
  'air',
  'sea',
  'sand',
  'soil',
  'ash',
  'scoria',
  'clinker',
  'coral',
  'pillowBasalt',
  'basalt',
  'dike',
  'magma',
  'rubble',
  'wall',
  'heldAir',
  'heldSea',
] as const;
export type CellName = (typeof CELL_KINDS)[number];

/** Each kind's code, by name: `CELL.basalt` is 9. */
export const CELL = {
  air: 0,
  sea: 1,
  sand: 2,
  soil: 3,
  ash: 4,
  scoria: 5,
  clinker: 6,
  coral: 7,
  pillowBasalt: 8,
  basalt: 9,
  dike: 10,
  magma: 11,
  rubble: 12,
  wall: 13,
  heldAir: 14,
  heldSea: 15,
} as const satisfies Record<CellName, number>;
export type CellKind = (typeof CELL)[CellName];

/** Is a cell of this kind solid? Everything is but air and sea. */
export function solidKind(k: number): boolean {
  return k !== CELL.air && k !== CELL.sea;
}
