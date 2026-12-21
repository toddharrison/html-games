import type { LitFamily } from '../family';

/**
 * The Lance as lit pictures (SPEC §11.5): every texture its own art paints (render/hulls/lance.ts
 * `textures`), a main gun on a mount of its own (the casemate) among them. Nothing redrawn yet:
 * `pending` is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hull-lance',
  title: 'The Lance',
  pending: [
    'ln_*',
    'wpn_heavyCannon*',
    'wpn_titanCannon*',
    'wpn_siegeHowitzer*',
    'wpn_heavyLaser*',
    'wpn_railgun*',
    'wpn_arcProjector*',
    'wpn_ballisticMissile*',
  ],
  exempt: {},
};
