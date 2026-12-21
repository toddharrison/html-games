import type { LitFamily } from './family';

/**
 * What a hull can carry or tow, as lit pictures (SPEC §11.5): the plow, hitch, blowout panels,
 * radome, and sponson housings; the trailer in every size and what its bays hold; the drones.
 * Nothing redrawn yet: `pending` is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'addons',
  title: 'Add-ons, the trailer, and drones',
  pending: [
    'bh_plow*',
    'bh_hitch',
    'bh_panel*',
    'bh_radome*',
    'bh_sponson',
    'tr_*',
    'drone',
    'drone_sentinel',
    'drone_hunter',
  ],
  exempt: {
    drone_shadow: 'a painted shadow: the light throws the drone’s own',
  },
};
