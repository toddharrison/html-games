import type { LitFamily } from './family';

/**
 * The enemy's troops as lit pictures (SPEC §11.5): riflemen, the heavy weapons team, sappers and
 * their charges, jump troops, ski troops, and the trapdoor team. Nothing redrawn yet: `pending` is
 * everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'troops',
  title: 'The enemy’s troops',
  pending: ['rifle_*', 'hwt_*', 'sap_*', 'sapx_*', 'jt_*', 'ski_*', 'trap_*'],
  exempt: {},
};
