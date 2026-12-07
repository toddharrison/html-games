// The worn look's colours (SPEC 18.1): warm lamp light inside, cold dark outside, steel that has been
// painted more than once. Every band also has a shape (bandMark), so colour is never the only signal.

import type { RoomKind } from '../content/ships/format.ts';
import type { Band } from '../content/tuning.ts';

export const SPACE = '#07090c';
export const SPACE_DUST = 'rgba(150, 170, 200, 0.35)';
export const HULL = '#181b1f';
export const WALL = '#33373b';
export const WALL_LIGHT = '#4a4f54';
export const WALL_DARK = '#1f2225';
export const RIVET = '#5b6166';
export const SEAM = 'rgba(0, 0, 0, 0.32)';
export const SCUFF = 'rgba(235, 225, 200, 0.10)';
export const OIL = 'rgba(12, 9, 6, 0.38)';
export const HAZARD_A = '#c9a227';
export const HAZARD_B = '#1b1a17';
export const PAINT = 'rgba(232, 214, 160, 0.42)';
export const LAMP = 'rgba(255, 196, 120, 0.20)';
export const LAMP_EDGE = 'rgba(0, 0, 0, 0.30)';
export const SCREEN = '#9fd08a';
export const SCREEN_DIM = '#3d5a35';
export const AMBER = '#f0a43a';
export const RED = '#d9503f';
export const CAPTAIN_COAT = '#a8743a';
export const CAPTAIN_CAP = '#3d4a5c';
export const SKIN = '#d8b48a';
/** Inspectors aboard (SPEC 13.4): the harbour's grey coat and cap, a pale clipboard. */
export const INSPECTOR_COAT = '#4f86d8';
export const INSPECTOR_CAP = '#f2efe4';
export const CLIPBOARD = '#fffaf0';
/** The ring under an inspector's feet (M4b): they read at the fitted view. */
export const INSPECTOR_RING = '#f4d35e';
export const SELECT = 'rgba(240, 200, 120, 0.85)';
export const HOVER = 'rgba(255, 240, 200, 0.55)';
export const PATH = 'rgba(255, 230, 170, 0.45)';
export const MACHINE = '#4b4f4a';
export const MACHINE_DARK = '#2c2f2c';
export const MACHINE_LIGHT = '#6c716a';
export const RUST = 'rgba(140, 70, 30, 0.55)';
export const PATCH = '#7d8a90';
/** A cargo bay's painted edge (SPEC 8.2). */
export const BAY_LINE = 'rgba(201, 162, 39, 0.38)';

/** Floor plates by room: [base, alternate panel] as RGB. */
export const FLOOR: Record<RoomKind, [number, number, number][]> = {
  bridge: [[78, 84, 90], [88, 92, 86]],
  engine: [[70, 68, 62], [84, 76, 60]],
  hold: [[92, 86, 70], [78, 80, 74]],
  galley: [[96, 84, 70], [84, 88, 84]],
  quarters: [[88, 76, 66], [76, 78, 80]],
  cabin: [[94, 80, 64], [80, 80, 76]],
  medbay: [[96, 98, 94], [84, 90, 92]],
  workshop: [[76, 74, 68], [90, 82, 64]],
  airlock: [[74, 78, 82], [90, 86, 70]],
  corridor: [[80, 80, 78], [92, 86, 72]],
  plant: [[72, 80, 76], [86, 84, 74]],
  stores: [[84, 80, 72], [74, 76, 78]],
  mess: [[98, 84, 66], [86, 86, 80]],
  gallery: [[74, 76, 72], [86, 80, 66]],
  head: [[88, 96, 96], [80, 86, 88]],
  sensorBay: [[72, 78, 84], [86, 86, 80]],
  suitRoom: [[80, 80, 76], [92, 84, 66]],
  stateroom: [[92, 78, 66], [78, 78, 76]],
  mailRoom: [[86, 80, 68], [76, 76, 74]],
  brig: [[70, 72, 74], [80, 80, 78]],
  magazine: [[66, 66, 64], [84, 78, 62]],
};

/** Outside plating: the roof of a lower deck (SPEC 8.1), dimmer than inside, and the struts. */
export const ROOF = [46, 50, 54] as [number, number, number];
export const ROOF_SEAM = 'rgba(0, 0, 0, 0.45)';
export const SUPER = '#3a3e42';
export const SUPER_DARK = '#24272a';
/** The dark below an open tile. */
export const DEPTH = 'rgba(4, 6, 10, 0.62)';
export const RAIL = '#b59a4a';

/** A band's colour and its mark: the shape drawn beside the word. */
export const BAND_STYLE: Record<Band, { colour: string; mark: string }> = {
  good: { colour: '#9fc28a', mark: '●' },
  worn: { colour: '#d9c56c', mark: '◐' },
  rough: { colour: '#e0913d', mark: '▲' },
  failing: { colour: '#e0573d', mark: '✕' },
  dead: { colour: '#8a8a8a', mark: '■' },
};

export function rgb([r, g, b]: [number, number, number], shade = 0): string {
  const f = (v: number) => Math.max(0, Math.min(255, Math.round(v + shade)));
  return `rgb(${f(r)}, ${f(g)}, ${f(b)})`;
}

/** Painted and printed headings: wood type (ui/style.css `--stencil`). */
export const STENCIL = 'Superclarendon, "Clarendon BT", "Clarendon LT Std", Clarendon, Rockwell, "Roboto Slab", "Bookman Old Style", "Big Caslon", Georgia, serif';
export const TYPEWRITER = '"American Typewriter", "Courier Prime", "Courier New", ui-monospace, monospace';
