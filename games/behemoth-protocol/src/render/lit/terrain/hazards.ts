import type { LitFamily } from '../family';

/**
 * The rail line and the field's hazards as lit pictures (SPEC §11.5): rail, track, ballast and their
 * bends, tunnels, mines (a mine an EMP has killed among them), tank traps, the bunker tile, wreck
 * tiles, craters, and the tank and derrick pads with their overlays. Nothing redrawn yet: `pending`
 * is everything it is to redraw.
 */
export const FAMILY: LitFamily = {
  id: 'hazards',
  title: 'The rail line and hazards',
  pending: [
    'tiles#rail*',
    'tiles#track',
    'tiles#ballast',
    'clumps#bend.track.*',
    'clumps#bend.ballast.*',
    'tiles#tunnel_*',
    'tiles#mine',
    'mine_dud',
    'tiles#tankTrap_*',
    'tiles#bunker_*',
    'tiles#wreck_*',
    'tiles#cr.*',
    'tiles#tank_pad',
    'tiles#derrick_pad',
    'clumps#tank*',
    'clumps#derrick*',
  ],
  exempt: {},
};
