import { ADDONS } from '../../content/addons';
import { ARMOR_ARCS, type ArmorArc, type ChassisId } from '../../content/chassis';
import { component, fraction, type BehemothState } from '../../sim/behemoth';
import type { Box } from '../depotProfile/raster';
import { CARRIER_ART } from './carrier';
import { CLASS2_ART } from './class2';
import { DREADNOUGHT_ART } from './dreadnought';
import { LANCE_ART } from './lance';
import { SKIMMER_ART } from './skimmer';
import { STRIDER_ART } from './strider';
import type { HullArt, Schematic } from './types';

/** Each hull's art, by chassis id (one file per hull in this folder). */
const ART: Record<ChassisId, HullArt> = {
  class2: CLASS2_ART,
  lance: LANCE_ART,
  strider: STRIDER_ART,
  skimmer: SKIMMER_ART,
  dreadnought: DREADNOUGHT_ART,
  carrier: CARRIER_ART,
};

/** The art that draws a chassis. */
export function hullArt(id: ChassisId): HullArt {
  return ART[id];
}

/**
 * Where a schematic may draw, local to its origin: the room the HUD's right panel keeps for it at
 * every resolution (480×270's panel is the narrowest), between the callsign above and the
 * readout below. Centered on x 18, as the Class II is; it uses x -6 to 42.
 */
export const SCHEMATIC_BOX: Box = { x: -24, y: -4, w: 84, h: 88 };

/** The hull's centerline in every schematic. */
export const SCHEMATIC_MID = 18;

/**
 * A trailer's bed on a schematic, in its units: spread across the panel under the tow bar, its bays
 * side by side (the front bay at the left), each `w` by `h` so what it holds can be drawn in it,
 * `gap` apart and `margin` in from the bed's rim. A longer trailer is a wider bed.
 */
const TRAILER_BED = { w: 10, h: 10, gap: 2, margin: 3 } as const;
/** The most bays a trailer has: the widest bed a schematic leaves room for. */
const TRAILER_BAYS_MAX = Math.max(...Object.values(ADDONS).map((a) => (a.kind === 'trailer' ? a.bays.length : 0)));

/** The bed and the bays of a trailer of `count` bays, towed by `bar`. */
export function trailerBoxes(bar: Box, count: number): { body: Box; bays: Box[] } {
  const { w, h, gap, margin } = TRAILER_BED;
  const width = count * w + (count - 1) * gap + 2 * margin;
  const x = SCHEMATIC_MID - width / 2;
  const y = bar.y + bar.h;
  const bays = Array.from({ length: count }, (_, i) => ({ x: x + margin + i * (w + gap), y: y + margin, w, h }));
  return { body: { x, y, w: width, h: h + 2 * margin }, bays };
}

/** Every box a schematic can draw: its body, every part and refit, and its trailer at its widest. */
export function schematicBoxes(s: Schematic): Box[] {
  const refits = Object.values(s.refits ?? {}).flatMap((r) => Object.values(r).flat());
  return [...s.body, ...Object.values(s.parts).flat(), ...refits, ...(s.trailer ? [s.trailer.bar, trailerBoxes(s.trailer.bar, TRAILER_BAYS_MAX).body] : [])];
}

/** The box round `boxes`. */
export function boundsOf(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return { x, y, w: Math.max(...boxes.map((b) => b.x + b.w)) - x, h: Math.max(...boxes.map((b) => b.y + b.h)) - y };
}

/**
 * How many pixels the HUD draws a schematic's unit as, in a panel `panelW` wide with `room` pixels
 * of height for it: 2 where the hull's whole drawing (every add-on, and its trailer) fits at that
 * size, else 1. It goes by the hull and the screen, never the fit, so a machine is the same size
 * in every battle. The drawing is centered on the hull's centerline (x 18).
 */
export function schematicScale(s: Schematic, panelW: number, room: number): number {
  const all = boundsOf(schematicBoxes(s));
  const half = Math.max(SCHEMATIC_MID - all.x, all.x + all.w - SCHEMATIC_MID);
  return 2 * (2 * half) <= panelW - 4 && 2 * all.h <= room ? 2 : 1;
}

/** A part the HUD draws on the schematic: its boxes, filled by its integrity, or outlined (`frac` null) for an empty slot. */
export interface SchematicMark {
  id: string;
  boxes: readonly Box[];
  frac: number | null;
}

const isArc = (id: string): id is ArmorArc => (ARMOR_ARCS as readonly string[]).includes(id);

/**
 * What the HUD draws of a schematic for this Behemoth, in the schematic's order: every part it
 * names that the Behemoth has (an armor arc, or anything `component` finds), in the boxes a fitted
 * refit gives it. Nothing for a part the Behemoth lacks.
 */
export function schematicMarks(s: Schematic, b: BehemothState): SchematicMark[] {
  const marks: SchematicMark[] = [];
  const refits = Object.entries(s.refits ?? {}).filter(([when]) => component(b, when) !== null);
  for (const [id, own] of Object.entries(s.parts)) {
    const boxes = refits.find(([, swap]) => swap[id])?.[1][id] ?? own;
    if (isArc(id)) {
      marks.push({ id, boxes, frac: fraction(b.armor[id]) });
      continue;
    }
    const h = b.hardpoints.find((hp) => hp.slot.id === id);
    if (h) {
      marks.push({ id, boxes, frac: h.weapon ? fraction(h.integrity) : null });
      continue;
    }
    const integrity = component(b, id);
    if (integrity) marks.push({ id, boxes, frac: fraction(integrity) });
    // An add-on with no integrity of its own (the amphibious kit): whole while it's fitted.
    else if (b.addons.some((a) => a.def.id === id)) marks.push({ id, boxes, frac: 1 });
  }
  return marks;
}
