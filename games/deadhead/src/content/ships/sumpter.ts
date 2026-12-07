// The Sumpter (SPEC 8.9.1), drawn 2026-12-06 (v2, the user: "a forward and an aft section. with a narrow
// connection. move the fuel tanks"): a two-deck hauler between the Dray and the Bullock, 25 x 31 m, seven
// berths, in two hulls joined by a neck. Forward, the house, blunt-bowed under her heat shield: above, the
// bridge between the head and the medbay, a cross passage, the cabin and the quarters; below, the airlock,
// the suit room, and the sensor bay in the bow, then the workshop and the mess, which everyone going aft walks
// through. The neck is one passage wide, with the fuel in saddle tanks slung either side of it. Aft, the
// body, one deck: the hold under a flat roof (the derrick down its middle, a radiator either side), then the
// plant, the engine room with the drive on her centreline, and the reactor in a room of its own. Outside:
// lift engines on the house's flanks and the body's quarters, wings aft, the collar at the port bow.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// upper (frame x from 4):
//  1   #############
//  2 s%#WW#.PPP.#MM#%a
//  3   #..#EP.P.#.m#
//  4   #+####+###+##
//  5   #.....H.....#
//  6   ###+####+####
//  7   #BB.d#N....N#
//  8   #l...#NlNNlN#
//  9   #############
// 10
// 11
// 12         b
// 13
// 14
// 15
// 16   rrrr  c  rrrr
// 17   rrrr  c  rrrr
// 18   rrrr  c  rrrr
// 19   rrrr  c  rrrr
// 20   rrrr  c  rrrr
// 21   rrrr  c  rrrr
// 22   rrrr  c  rrrr
// 23   rrrr  c  rrrr
// lower (frame x from 0):
//  0       hhhhhhhhhhhhh
//  1      t#############t
//  2       #K.#UUU.#IGI#
//  3     jjO..+....+...#
//  4       ######+######
//  5       #wwR#.HCC.SS#
//  6    LL%#...+.......#%LL
//  7    LL #...#F..TTT.# LL
//  8       #kRR#F..TTT.#
//  9       ######+######
// 10          ff#.#ff
// 11          ff#.#ff
// 12          ff#.#ff
// 13          ff#.#ff
// 14    t########+########t
// 15     #GG...........GG#
// 16     #GG...........GG#
// 17     #J.............J#
// 18     O...............O
// 19     O.......g.......O
// 20     #i.............i#
// 21   vv#...............#vv
// 22  vvv#...............#vvv
// 23 vvvv#...............#vvvv
// 24 vvvv#...............#vvvv
// 25 eeee########+########eeee
// 26  LL%#YYY#.......+...#%LL
// 27  LL #...+..DDD.Q#XXX# LL
// 28     #VVA#..DDD.Q#XXX#
// 29    t#######DDD#######t
// 30           uu uu

export const SUMPTER: DeckPlanData = {
  id: 'sumpter',
  decks: [
    {
      id: 'upper',
      x: 5,
      y: 1,
      rows: [
        ' ############# ', //  1
        '%#..#.....#..#%', //  2
        ' #..#.....#..# ', //  3
        ' #+####+###+## ', //  4
        ' #.....H.....# ', //  5
        ' ###+####+#### ', //  6
        ' #....#......# ', //  7
        ' #....#......# ', //  8
        ' ############# ', //  9
      ],
    },
    {
      id: 'lower',
      x: 0,
      y: 1,
      rows: [
        '      #############      ', //  1
        '      #..#....#...#      ', //  2
        '      O..+....+...#      ', //  3
        '      ######+######      ', //  4
        '      #...#.H.....#      ', //  5
        '     %#...+.......#%     ', //  6
        '      #...#.......#      ', //  7
        '      #...#.......#      ', //  8
        '      ######+######      ', //  9
        '           #.#           ', // 10
        '           #.#           ', // 11
        '           #.#           ', // 12
        '           #.#           ', // 13
        '    ########+########    ', // 14
        '    #...............#    ', // 15
        '    #...............#    ', // 16
        '    #...............#    ', // 17
        '    O...............O    ', // 18
        '    O...............O    ', // 19
        '    #...............#    ', // 20
        '    #...............#    ', // 21
        '    #...............#    ', // 22
        '    #...............#    ', // 23
        '    #...............#    ', // 24
        '    ########+########    ', // 25
        '   %#...#.......+...#%   ', // 26
        '    #...+.......#...#    ', // 27
        '    #...#.......#...#    ', // 28
        '    #######...#######    ', // 29
      ],
    },
  ],
  rooms: [
    { id: 'head', kind: 'head', deck: 0, x: 7, y: 2, w: 2, h: 2 },
    { id: 'bridge', kind: 'bridge', deck: 0, x: 10, y: 2, w: 5, h: 2 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 16, y: 2, w: 2, h: 2 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 7, y: 5, w: 11, h: 1 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 7, y: 7, w: 4, h: 2 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 12, y: 7, w: 6, h: 2 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 7, y: 2, w: 2, h: 2 },
    { id: 'suits', kind: 'suitRoom', deck: 1, x: 10, y: 2, w: 4, h: 2 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 1, x: 15, y: 2, w: 3, h: 2 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 7, y: 5, w: 3, h: 4 },
    { id: 'mess', kind: 'mess', deck: 1, x: 11, y: 5, w: 7, h: 4 },
    { id: 'neck', kind: 'corridor', deck: 1, x: 12, y: 10, w: 1, h: 4 },
    { id: 'hold', kind: 'hold', deck: 1, x: 5, y: 15, w: 15, h: 10 },
    { id: 'plant', kind: 'plant', deck: 1, x: 5, y: 26, w: 3, h: 3 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 9, y: 26, w: 7, h: 4 },
    { id: 'reactorRoom', kind: 'engine', deck: 1, x: 17, y: 26, w: 3, h: 3 },
  ],
  fixtures: [
    { id: 'head', kind: 'head', deck: 0, x: 7, y: 2, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 10, y: 3, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'cot', kind: 'cot', deck: 0, x: 16, y: 2, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 17, y: 3, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 7, y: 7, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 10, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 7, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkPort', kind: 'bunk', deck: 0, x: 12, y: 7, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'bunkMid', kind: 'bunk', deck: 0, x: 14, y: 8, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 17, y: 7, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'e' }, { x: 0, y: 1, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 13, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 16, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 4, y: 2, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 20, y: 2, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 12, y: 12, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 6, y: 16, shape: ['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX'], use: [], component: 'cooling', external: true },
    { id: 'derrick', kind: 'derrick', deck: 0, x: 12, y: 16, shape: ['X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cargoGear', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 15, y: 16, shape: ['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX'], use: [], component: 'cooling', external: true },
    { id: 'lock', kind: 'lock', deck: 1, x: 7, y: 2, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'suits', kind: 'suits', deck: 1, x: 10, y: 2, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 1, x: 15, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 1, x: 16, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 1, x: 17, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'bench', kind: 'bench', deck: 1, x: 7, y: 5, shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'racksAft', kind: 'racks', deck: 1, x: 9, y: 5, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 7, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'racks', kind: 'racks', deck: 1, x: 8, y: 8, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'counter', kind: 'counter', deck: 1, x: 13, y: 5, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 1, x: 16, y: 5, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 1, x: 11, y: 7, shape: ['X', 'X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'table', kind: 'table', deck: 1, x: 14, y: 7, shape: ['XXX', 'XXX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }, { x: 3, y: 0, facing: 'w' }, { x: 3, y: 1, facing: 'w' }, { x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }] },
    { id: 'hatchPort', kind: 'hatch', deck: 1, x: 5, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'hatch', kind: 'hatch', deck: 1, x: 19, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'crane', kind: 'crane', deck: 1, x: 12, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 1, x: 5, y: 20, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'tiedownsStar', kind: 'tiedown', deck: 1, x: 19, y: 20, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 1, x: 5, y: 15, shape: ['XX', 'XX'], use: [{ x: 2, y: 1, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 1, x: 18, y: 15, shape: ['XX', 'XX'], use: [{ x: -1, y: 1, facing: 'e' }], component: 'landingGear' },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 5, y: 26, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 5, y: 28, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 7, y: 28, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'drive', kind: 'drive', deck: 1, x: 11, y: 27, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }], component: 'drive' },
    { id: 'engine', kind: 'board', deck: 1, x: 15, y: 27, shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'power' },
    { id: 'reactor', kind: 'reactor', deck: 1, x: 17, y: 27, shape: ['XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'heatShield', kind: 'heatShield', deck: 1, x: 6, y: 0, shape: ['XXXXXXXXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 1, x: 5, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 1, x: 19, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'collar', kind: 'collar', deck: 1, x: 4, y: 3, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 1, x: 3, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 1, x: 20, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 1, x: 9, y: 10, shape: ['XX', 'XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 1, x: 14, y: 10, shape: ['XX', 'XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'thrusterMidPort', kind: 'thruster', deck: 1, x: 3, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterMidStar', kind: 'thruster', deck: 1, x: 21, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'wingPort', kind: 'wing', deck: 1, x: 0, y: 21, shape: ['..XX', '.XXX', 'XXXX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 1, x: 21, y: 21, shape: ['XX..', 'XXX.', 'XXXX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 1, x: 0, y: 25, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 1, x: 21, y: 25, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 1, x: 1, y: 26, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 1, x: 22, y: 26, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 1, x: 3, y: 29, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 1, x: 21, y: 29, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'bellPort', kind: 'bell', deck: 1, x: 10, y: 30, shape: ['XX'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 1, x: 13, y: 30, shape: ['XX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 8, y: 8 },
};
