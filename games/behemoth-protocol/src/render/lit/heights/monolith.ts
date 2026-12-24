import { groundLevel } from './ground';

/**
 * The Monolith: how tall each part stands, in game pixels above the ground. A land fortress, the
 * tallest thing in any battle: its deck stands near `LIGHT.top` (64) with its cupolas over it and
 * nothing over the top; a city's tallest block is some 50. Its front climbs from ram teeth at the
 * ground, over a bumper, up a steep glacis to a rounded crest and the deck; its two treads' housings
 * stand lower than the deck at the field's edges, the links' run sunk between their guards. Each
 * group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */

/**
 * The hull (`mono_body`). `foot`: what it stands on, the open ground's level over still water; it
 * covers what it is over and stands there whatever the ground under it does (render/views/monolithView.ts).
 *
 * - `toothTip`, `toothRoot`: a ram tooth's ridge at its point and where it meets the bumper; its
 *   edges stand `toothEdge` under its ridge.
 * - `bumperEdge`, `bumper`: the bumper's rounded bar, at its front and back edges and along its top;
 *   `groove` under the lower of what it parts, the seam between it and the glacis.
 * - `glacisFoot`, `glacisTop`: the glacis plate, one plane from over the bumper to the crest.
 * - `deck`: the deck's plates; the crest rounds the glacis over into it. `seam` the plates' seams cut
 *   in, `rivet` a rivet or bolt proud.
 * - `port`: a gun port's housing proud of the glacis, its slit `slit` let in, its stub barrel
 *   `barrel` proud, laid along the plate (no open air under it). `lamp`: a running lamp's housing
 *   proud of the glacis, its lens `lens`.
 * - `lip`: a shut bay door's foot at the ground, rising to meet the bumper; the leaves stand `leaf`
 *   under the hull's face round them, their frame `frame` over it.
 * - `coaming`: a deck door's frame over the deck, its leaves `doorLeaf` over the deck, ribs and
 *   hinges `rib` and `hinge` over the leaves.
 * - `cupolaFoot`, `cupola`: a gun cupola's ring and the top of its dome; its stub barrel `cupolaGun`.
 */
export const monolith = {
  foot: groundLevel.open,
  toothTip: 1,
  toothRoot: 2.6,
  toothEdge: 0.5,
  bumperEdge: 3.6,
  bumper: 6,
  groove: 0.6,
  glacisFoot: 8,
  glacisTop: 52,
  deck: 56,
  seam: 0.4,
  rivet: 0.35,
  port: 1.6,
  slit: 1,
  barrel: 2,
  lamp: 0.8,
  lens: 0.6,
  lip: 1.2,
  leaf: 0.3,
  frame: 0.5,
  coaming: 0.8,
  doorLeaf: 0.3,
  rib: 0.3,
  hinge: 1.2,
  cupolaFoot: 57,
  cupola: 61.5,
  cupolaGun: 59.6,
} as const;

/**
 * A tread (`mono_tread`, `mono_track`): the fender outside the field, the outer guard, the heavy inner
 * rail against the hull, and the braces across the run, all lower than the deck. `run` is the top of
 * the links' run, sunk between the guards; a link's grouser bar and pins stand `grouser` over it, its
 * guide horns `horn`, and the gap to the next link `gap` under it. The run and the guards round over
 * at the front, the run in `frontRows` rows and the guards in `guardRows`, from `nose` of their
 * height at the front edge. A bolt stands `rivet` proud of its brace or rail.
 */
export const monolithTread = {
  fender: 42,
  outer: 44,
  inner: 46,
  brace: 47,
  run: 38,
  grouser: 0.8,
  horn: 1.6,
  gap: 0.6,
  frontRows: 4,
  guardRows: 6,
  nose: 0.45,
  rivet: 0.35,
} as const;

/**
 * A bay mouth standing open (`mono_bay`): looking down through the glacis onto the ramp, which runs
 * from the bay's floor (`floor`, at the mouth's back) down to the ground at the bumper's lip
 * (`lip`), ribbed (`rib` proud) with a rail down each side (`rail` proud). The doors drawn back into
 * its sides and the lintel at its back stand at the hull's face there.
 */
export const monolithBay = { floor: 9, lip: 0.3, rib: 0.4, rail: 0.7 } as const;
