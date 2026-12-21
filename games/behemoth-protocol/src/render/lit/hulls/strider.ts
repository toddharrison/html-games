import type { LitFamily } from '../family';

/**
 * The Strider as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/strider.ts `textures`). Nothing redrawn yet: `pending` is everything it is to
 * redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hull-strider',
  title: 'The Strider',
  pending: ['st_*'],
  exempt: {},
};
