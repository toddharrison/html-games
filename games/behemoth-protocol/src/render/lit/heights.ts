import * as addons from './heights/addons';
import * as behemoth from './heights/behemoth';
import * as buildings from './heights/buildings';
import * as carrier from './heights/carrier';
import * as city from './heights/city';
import * as cutting from './heights/cutting';
import * as dreadnought from './heights/dreadnought';
import * as emplacements from './heights/emplacements';
import * as enemies from './heights/enemies';
import * as ground from './heights/ground';
import * as hazards from './heights/hazards';
import * as lance from './heights/lance';
import * as monolith from './heights/monolith';
import * as overpass from './heights/overpass';
import * as posts from './heights/posts';
import * as roads from './heights/roads';
import * as rock from './heights/rock';
import * as skimmer from './heights/skimmer';
import * as strider from './heights/strider';
import * as trains from './heights/trains';
import * as trenches from './heights/trenches';
import * as troops from './heights/troops';
import * as vehicles from './heights/vehicles';
import * as woods from './heights/woods';

/**
 * How tall everything in the lit pictures stands, in game pixels above the ground (one game pixel
 * is one unit of the world; the art's scale is about half a metre a pixel). First guesses, to be
 * judged under the light: every picture reads its heights from here, so changing one number
 * changes that thing everywhere. A part on a vehicle is given as its height over the ground, not
 * over the part under it.
 *
 * Put together from one file a family in render/lit/heights/, named as the family's module is:
 * every group a file exports (`export const trees = { … } as const`) is a group here, under its
 * own name (`HEIGHTS.trees`). No two files may export the same name (tests/render/litPictures.test.ts).
 */
export const HEIGHTS = {
  ...behemoth,
  ...addons,
  ...lance,
  ...strider,
  ...skimmer,
  ...dreadnought,
  ...carrier,
  ...enemies,
  ...vehicles,
  ...troops,
  ...emplacements,
  ...trains,
  ...monolith,
  ...ground,
  ...woods,
  ...rock,
  ...buildings,
  ...city,
  ...roads,
  ...cutting,
  ...overpass,
  ...posts,
  ...hazards,
  ...trenches,
} as const;
