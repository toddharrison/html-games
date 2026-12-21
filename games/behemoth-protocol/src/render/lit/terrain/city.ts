import type { LitFamily } from '../family';

/**
 * The city's buildings and the works as lit pictures (SPEC §11.5): midrise, tower, capitol, office,
 * garage, shops, stadium, gas station, gasholder, warehouse, smokestack, cooling tower, the factory
 * halls, and the plain `factory_*` frames. Nothing redrawn yet: `pending` is everything it is to
 * redraw.
 */
export const FAMILY: LitFamily = {
  id: 'city',
  title: 'The city and the works',
  pending: [
    'tiles#s.midrise.*',
    'tiles#s.tower.*',
    'tiles#s.capitol.*',
    'tiles#s.office.*',
    'tiles#s.garage.*',
    'tiles#s.shops.*',
    'tiles#s.stadium.*',
    'tiles#s.gasStation.*',
    'tiles#s.gasholder.*',
    'tiles#s.warehouse.*',
    'tiles#s.smokestack.*',
    'tiles#s.coolingTower.*',
    'tiles#h.*',
    'tiles#factory_*',
  ],
  exempt: {},
};
