import { fringeRise, groundLevel } from './ground';
import { road } from './roads';

/**
 * A city's overpass across the boulevard: how tall each part stands, in game pixels over the street
 * beside it (the level it stands on: the painted ground under the road, its apron, and the road's
 * surface, `street` over the lowest the ground goes). Set by what passes under it (SPEC §4.6
 * "Bridges that fall in a city", part 3, Q108): about a storey of clear air, plainly lower than a
 * midrise. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/** The street beside an overpass: a road on its apron over open ground (1.6 over the lowest ground), what its heights are over. */
const street = groundLevel.open + fringeRise.apron + road.surface;

/**
 * The overpass: its deck's road (`top`) on a slab with open air under it down to the street
 * (`under`); a parapet along its outer sides, its coping's outer pixel `parapet` over the road and
 * its inner one flush with the road (a step any higher shades the road beside it, a dark kerb line
 * by a low sun); the median a kerbed strip `median` over the road; a pier
 * cap at each corner of an abutment (`pier`). A ramp rises from the street's road (`foot`, its
 * surface) to `top`, its walls' coping the parapet over its road, tapering to nothing at the foot;
 * where one column's road stands over its neighbour's, a low wall `step` over its road. A ramp shot
 * down is a heap of its embankment at `heap` of its height, `rubble` at the least; plowed and crushed,
 * `crushed`. A fallen span's abutment stands to `top` at its broken end, broken down by up to `broken`.
 */
export const overpass = {
  street,
  top: 11,
  under: 8,
  parapet: 1.3,
  median: 0.35,
  pier: 1.8,
  foot: road.surface,
  step: 0.9,
  heap: 0.4,
  rubble: 0.5,
  crushed: 0.4,
  broken: 2.5,
} as const;
