import type { LitFamily } from '../family';

/**
 * The tiles that are the ground's own surface, as lit pictures (SPEC §11.5): water, shallows, ice,
 * thin ice, wadi, and glass, with their rounded-corner frames. Nothing redrawn yet: `pending` is
 * everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'ground',
  title: 'Water, ice, wadi, and glass',
  pending: ['tiles#water*', 'tiles#shallows*', 'tiles#ice*', 'tiles#thinIce_*', 'tiles#wadi*', 'tiles#glass*'],
  exempt: {},
};
