import type { LitFamily } from '../family';

/**
 * Roads and what stands along them, as lit pictures (SPEC §11.5): every road frame and road bend,
 * walls, bridges, rail bridges, sunk bridges, footbridges, and cars. Nothing redrawn yet: `pending`
 * is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'roads',
  title: 'Roads, walls, bridges, and cars',
  pending: [
    'tiles#road0',
    'tiles#road1',
    'tiles#r.*',
    'clumps#bend.road.*',
    'tiles#w.*',
    'tiles#wall_*',
    'tiles#b.*',
    'tiles#rb.*',
    'tiles#sunk_*',
    'tiles#fb.*',
    'clumps#c.*',
  ],
  exempt: {},
};
