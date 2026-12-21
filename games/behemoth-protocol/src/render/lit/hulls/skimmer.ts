import type { LitFamily } from '../family';

/**
 * The Skimmer as lit pictures (SPEC §11.5): every texture its own art paints
 * (render/hulls/skimmer.ts `textures`). Nothing redrawn yet: `pending` is everything it is to
 * redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hull-skimmer',
  title: 'The Skimmer',
  pending: ['sk_*'],
  exempt: {},
};
