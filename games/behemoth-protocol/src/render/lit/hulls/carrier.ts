import type { LitFamily } from '../family';

/**
 * The Carrier as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/carrier.ts `textures`). Nothing redrawn yet: `pending` is everything it is to
 * redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hull-carrier',
  title: 'The Carrier',
  pending: ['cv_*'],
  exempt: {},
};
