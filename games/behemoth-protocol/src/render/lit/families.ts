import { FAMILY as addons } from './addons';
import { FAMILY as behemoth } from './behemoth';
import { FAMILY as emplacements } from './emplacements';
import { FAMILY as enemies } from './enemies';
import type { LitFamily } from './family';
import { FAMILY as carrier } from './hulls/carrier';
import { FAMILY as dreadnought } from './hulls/dreadnought';
import { FAMILY as lance } from './hulls/lance';
import { FAMILY as skimmer } from './hulls/skimmer';
import { FAMILY as strider } from './hulls/strider';
import { FAMILY as monolith } from './monolith';
import { FAMILY as buildings } from './terrain/buildings';
import { FAMILY as city } from './terrain/city';
import { FAMILY as cutting } from './terrain/cutting';
import { FAMILY as ground } from './terrain/ground';
import { FAMILY as hazards } from './terrain/hazards';
import { FAMILY as overpass } from './terrain/overpass';
import { FAMILY as posts } from './terrain/posts';
import { FAMILY as roads } from './terrain/roads';
import { FAMILY as trenches } from './terrain/trenches';
import { FAMILY as rock } from './terrain/rock';
import { FAMILY as woods } from './terrain/woods';
import { FAMILY as trains } from './trains';
import { FAMILY as troops } from './troops';
import { FAMILY as vehicles } from './vehicles';

/**
 * Every family of lit pictures, in the order they are shown (the contact sheets, the proof's table,
 * the picture desk): the player's machine, the enemy, the ground. A new family is a module
 * exporting its `FAMILY` (render/lit/family.ts) and a line here.
 */
export const FAMILIES: readonly LitFamily[] = [
  behemoth,
  addons,
  lance,
  strider,
  skimmer,
  dreadnought,
  carrier,
  enemies,
  vehicles,
  troops,
  emplacements,
  trains,
  monolith,
  ground,
  woods,
  rock,
  buildings,
  city,
  roads,
  cutting,
  overpass,
  posts,
  hazards,
  trenches,
];

/**
 * Whether the redrawing is still under way. While it is, a picture a battle draws with no lit one passes the
 * proof (tests/render/litProof.test.ts) if a family's `pending` names it; once this is false, any
 * `pending` at all fails it. Stage 2 closed it (every picture a battle can draw is lit or exempt
 * with its reason); a later stage that adds pictures to redraw opens it again on purpose.
 */
export const STAGE_OPEN: boolean = false;
