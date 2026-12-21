import type { LitFamily } from './family';

/**
 * The enemy's fixed positions as lit pictures (SPEC §11.5): the gun emplacement, the howitzer pit
 * and its gun (which the train's howitzer car shares), the weapon tower, the rocket bunker, the
 * command post, the field battery, and the hedge gun. Nothing redrawn yet: `pending` is everything
 * it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'emplacements',
  title: 'The enemy’s fixed positions',
  pending: ['emp_*', 'pit_*', 'train_howitzer_gun', 'tower_*', 'bunker_*', 'post_*', 'battery_*', 'hedgegun_*'],
  exempt: {},
};
