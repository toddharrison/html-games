import type { LitFamily } from '../family';

/**
 * The Dreadnought as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/dreadnought.ts `textures`). Nothing redrawn yet: `pending` is everything it is to
 * redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hull-dreadnought',
  title: 'The Dreadnought',
  pending: ['dn_*'],
  exempt: {},
};
