import type { LitFamily } from './family';

/**
 * The Monolith as lit pictures (SPEC §11.5): its body, its treads and their links, and an open bay.
 * Nothing redrawn yet: `pending` is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'monolith',
  title: 'The Monolith',
  pending: ['mono_*'],
  exempt: {},
};
