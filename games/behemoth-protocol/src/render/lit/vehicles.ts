import type { LitFamily } from './family';

/**
 * The enemy's vehicles as lit pictures (SPEC §11.5): the heavy tank, APC, missile launcher, mobile
 * radar, the siege tank and its variants, the mobile command post, hauler, mine layer, gun truck,
 * hovercraft, bomb truck, spider walker, and the point-defense mounts. Nothing redrawn yet:
 * `pending` is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'vehicles',
  title: 'The enemy’s vehicles',
  pending: [
    'ht_*',
    'apc_*',
    'siege_*',
    'mpost_*',
    'ml_*',
    'radar_*',
    'haul_*',
    'layer_*',
    'guntruck_*',
    'hover_*',
    'bombtruck_*',
    'walker_*',
    'pd_mount',
    'pd_laser_mount',
  ],
  exempt: {},
};
