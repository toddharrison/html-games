// `@html-games/light`: the pure part, safe in a game's sim: the grid, sight by symmetric shadowcasting, and the
// light field with its bounce. No browser or Node API; it passes core's determinism rules (tests/guard.test.ts).
// The drawing is `@html-games/light/webgl`.

export { blocks, gridFromRows, inGrid, tileIndex, type LightGrid } from './grid.ts';
export { canSee, fieldOfView, visibleFrom, type Visit } from './fov.ts';
export {
  addDirect,
  BOUNCE,
  bounceOf,
  falloff,
  inBeam,
  lightAt,
  lightField,
  type Beam,
  type Bounce,
  type LightField,
  type LightSource,
} from './field.ts';
