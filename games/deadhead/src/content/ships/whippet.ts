// The Whippet (SPEC 8.9), v1 of ships.md: a one-deck courier, 21 x 23 m with her long swept wings, three
// berths, a small hold with a belly hatch, wing tanks, wing-root lift engines, radiators aft. Not played
// until M3 (yards).

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// main (frame x from 0):
//  0          hhh
//  1         #####
//  2      b%##PPP##
//  3      t##.P.P.##t
//  4     s%#E......#%a
//  5      #####+#####
//  6      #BBd#.#NN.#
//  7      #l..+.+..l#
//  8      #####.#####
//  9     v#SS.+.#WW.#v
// 10  ffvv#T.p#.+...#vvff
// 11   vvv#####+#####vvv
// 12  vvLL#........R#LLvv
// 13 vvvLL#...zz....#LLvvv
// 14 tvvvv#...zz....#vvvvt
// 15  eeee#.GG....GG#eeee
// 16   eee#.GG....GG#eee
// 17      #+####+####
// 18  rr%%#U#XX....Y#%rr
// 19     jO.#XX.DDDY#%rr
// 20  rr%%#U#QQ.DDDY#%rr
// 21      ######DDD##
// 22           uuuuu

export const WHIPPET: DeckPlanData = {
  id: 'whippet',
  decks: [
    {
      id: 'main',
      x: 3,
      y: 1,
      rows: [
        '     #####    ', //  1
        '   %##...##   ', //  2
        '   ##.....##  ', //  3
        '  %#.......#% ', //  4
        '  #####+##### ', //  5
        '  #...#.#...# ', //  6
        '  #...+.+...# ', //  7
        '  #####.##### ', //  8
        '  #...+.#...# ', //  9
        '  #...#.+...# ', // 10
        '  #####+##### ', // 11
        '  #.........# ', // 12
        '  #.........# ', // 13
        '  #.........# ', // 14
        '  #.........# ', // 15
        '  #.........# ', // 16
        '  #+####+#### ', // 17
        '%%#.#.......#%', // 18
        '  O.#.......#%', // 19
        '%%#.#.......#%', // 20
        '  ######...## ', // 21
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 7, y: 2, w: 7, h: 3 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 6, y: 6, w: 3, h: 2 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 10, y: 6, w: 1, h: 5 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 12, y: 6, w: 3, h: 2 },
    { id: 'galley', kind: 'galley', deck: 0, x: 6, y: 9, w: 3, h: 2 },
    { id: 'head', kind: 'head', deck: 0, x: 12, y: 9, w: 3, h: 2 },
    { id: 'hold', kind: 'hold', deck: 0, x: 6, y: 12, w: 9, h: 5 },
    { id: 'airlock', kind: 'airlock', deck: 0, x: 6, y: 18, w: 1, h: 3 },
    { id: 'engineRoom', kind: 'engine', deck: 0, x: 8, y: 18, w: 7, h: 4 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 9, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 11, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 7, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 6, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 8, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 6, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunk', kind: 'bunk', deck: 0, x: 12, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'locker', kind: 'locker', deck: 0, x: 14, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 6, y: 9, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'table', kind: 'table', deck: 0, x: 6, y: 10, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'pantry', kind: 'shelf', deck: 0, x: 8, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'head', kind: 'head', deck: 0, x: 12, y: 9, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 14, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'racks', kind: 'racks', deck: 0, x: 14, y: 12, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'bellyHatch', kind: 'cargoHatch', deck: 0, x: 9, y: 13, shape: ['oo', 'oo'], use: [{ x: 0, y: 0, facing: 'n' }], component: 'cargoGear' },
    { id: 'gearPort', kind: 'gearWell', deck: 0, x: 7, y: 15, shape: ['XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 0, x: 13, y: 15, shape: ['XX', 'XX'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'suitsFwd', kind: 'suits', deck: 0, x: 6, y: 18, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'suitsAft', kind: 'suits', deck: 0, x: 6, y: 20, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lock', kind: 'lock', deck: 0, x: 6, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'reactor', kind: 'reactor', deck: 0, x: 8, y: 18, shape: ['XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }, { x: 2, y: 1, facing: 'w' }], component: 'reactor' },
    { id: 'engine', kind: 'board', deck: 0, x: 8, y: 20, shape: ['XX'], use: [{ x: 2, y: 0, facing: 'w' }], component: 'power' },
    { id: 'drive', kind: 'drive', deck: 0, x: 11, y: 19, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }], component: 'drive' },
    { id: 'scrubbers', kind: 'scrubber', deck: 0, x: 14, y: 18, shape: ['X', 'X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'lifeSupport' },
    { id: 'heatShield', kind: 'heatShield', deck: 0, x: 9, y: 0, shape: ['XXX'], use: [], component: 'heatShield', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 5, y: 2, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 0, x: 5, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 0, x: 15, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 4, y: 4, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 16, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'wingPort', kind: 'wing', deck: 0, x: 0, y: 9, shape: ['....X', '...XX', '..XXX', '.XX..', 'XXX..', '.XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 0, x: 16, y: 9, shape: ['X....', 'XX...', 'XXX..', '..XX.', '..XXX', 'XXXX.'], use: [], component: 'airframe', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 0, x: 1, y: 10, shape: ['XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 0, x: 18, y: 10, shape: ['XX'], use: [], component: 'fuel', external: true },
    { id: 'liftPort', kind: 'liftEngine', deck: 0, x: 3, y: 12, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftStar', kind: 'liftEngine', deck: 0, x: 16, y: 12, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'wingtipPort', kind: 'thruster', deck: 0, x: 0, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'wingtipStar', kind: 'thruster', deck: 0, x: 20, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 0, x: 1, y: 15, shape: ['XXXX', '.XXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 0, x: 16, y: 15, shape: ['XXXX', 'XXX.'], use: [], component: 'airframe', external: true },
    { id: 'radiatorPortFwd', kind: 'radiator', deck: 0, x: 1, y: 18, shape: ['XX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorPortAft', kind: 'radiator', deck: 0, x: 1, y: 20, shape: ['XX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 17, y: 18, shape: ['XX', 'XX', 'XX'], use: [], component: 'cooling', external: true },
    { id: 'collar', kind: 'collar', deck: 0, x: 4, y: 19, shape: ['X'], use: [], component: 'dockingCollar', external: true },
    { id: 'bellPort', kind: 'bell', deck: 0, x: 10, y: 22, shape: ['XX'], use: [], component: 'drive', external: true },
    { id: 'bellMid', kind: 'bell', deck: 0, x: 12, y: 22, shape: ['X'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 0, x: 13, y: 22, shape: ['XX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 7, y: 7 },
};
