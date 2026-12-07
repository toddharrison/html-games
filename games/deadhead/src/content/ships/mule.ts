// The Mule (SPEC 8.9.1), drawn 2026-12-06: a tug and yard tender, 27 x 21 m, four berths, one deck, and
// wider than she is long. She is a yoke: the hull in the middle and a drive out on an arm either side, so
// that what she tows rides astern between the two flames. In the hull, bow to stern: the bridge, with the
// airlock opening off it to port and the sensors in a nook to starboard; the cabin and the quarters either
// side of a passage; the galley and the head; the engine room right across her, the reactor in it, with a
// crawlway out along each arm to a nacelle that is all drive; then a little hold with the belly hatch and
// the towing winch, and the tow hitch on the stern. Outside: lift engines on the hull's flanks and the
// nacelles' noses, her fuel in the crook of each arm ahead of it and a stub of wing behind, a radiator down
// each nacelle's outer side.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// main (frame x from 0):
//  0         hhhhhhhhhhh
//  1        t###########t
//  2         #U#.PPP.#I#s
//  3       jjOK+EP.P.+.#
//  4         #####+#####a
//  5        b#BBd#.#N.N#
//  6       LL#l..+.+.lN#LL
//  7   LL  LL#####.#####LL  LL
//  8   LL    #SSp#.#mWW#    LL
//  9  #####ff#T..+.+...#ff#####
// 10 r#GGV#ff#####+#####ff#AGG#r
// 11 r#...####QQ....YYY####...#r
// 12 r#...+..+.........+..+...#r
// 13  #DDD####XXX.....R####DDD#
// 14 t#DDD#vv#XXX...kww#vv#DDD#t
// 15  #DDD#vv#####+#####vv#DDD#
// 16   uuu ee#..zz.....#ee uuu
// 17         #...xxx...#
// 18         ###########
// 19             yyy
// 20             y y

export const MULE: DeckPlanData = {
  id: 'mule',
  decks: [
    {
      id: 'main',
      x: 0,
      y: 1,
      rows: [
        '        ###########        ', //  1
        '        #.#.....#.#        ', //  2
        '        O.+.....+.#        ', //  3
        '        #####+#####        ', //  4
        '        #...#.#...#        ', //  5
        '        #...+.+...#        ', //  6
        '        #####.#####        ', //  7
        '        #...#.#...#        ', //  8
        ' #####  #...+.+...#  ##### ', //  9
        ' #...#  #####+#####  #...# ', // 10
        ' #...####.........####...# ', // 11
        ' #...+..+.........+..+...# ', // 12
        ' #...####.........####...# ', // 13
        ' #...#  #.........#  #...# ', // 14
        ' #...#  #####+#####  #...# ', // 15
        '        #.........#        ', // 16
        '        #.........#        ', // 17
        '        ###########        ', // 18
      ],
    },
  ],
  rooms: [
    { id: 'airlock', kind: 'airlock', deck: 0, x: 9, y: 2, w: 1, h: 2 },
    { id: 'bridge', kind: 'bridge', deck: 0, x: 11, y: 2, w: 5, h: 2 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 0, x: 17, y: 2, w: 1, h: 2 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 9, y: 5, w: 3, h: 2 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 13, y: 5, w: 1, h: 5 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 15, y: 5, w: 3, h: 2 },
    { id: 'galley', kind: 'galley', deck: 0, x: 9, y: 8, w: 3, h: 2 },
    { id: 'head', kind: 'head', deck: 0, x: 15, y: 8, w: 3, h: 2 },
    { id: 'portNacelle', kind: 'engine', deck: 0, x: 2, y: 10, w: 3, h: 6 },
    { id: 'portBoom', kind: 'corridor', deck: 0, x: 6, y: 12, w: 2, h: 1 },
    { id: 'engineRoom', kind: 'engine', deck: 0, x: 9, y: 11, w: 9, h: 4 },
    { id: 'starBoom', kind: 'corridor', deck: 0, x: 19, y: 12, w: 2, h: 1 },
    { id: 'starNacelle', kind: 'engine', deck: 0, x: 22, y: 10, w: 3, h: 6 },
    { id: 'hold', kind: 'hold', deck: 0, x: 9, y: 16, w: 9, h: 2 },
  ],
  fixtures: [
    { id: 'suits', kind: 'suits', deck: 0, x: 9, y: 2, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 0, x: 9, y: 3, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'helm', kind: 'helm', deck: 0, x: 12, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 14, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 11, y: 3, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'sensors', kind: 'sensorRack', deck: 0, x: 17, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 9, y: 5, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 11, y: 5, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 9, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkTop', kind: 'bunk', deck: 0, x: 15, y: 5, shape: ['X'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunk', kind: 'bunk', deck: 0, x: 17, y: 5, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'e' }, { x: 0, y: 1, facing: 'e' }] },
    { id: 'locker', kind: 'locker', deck: 0, x: 16, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 9, y: 8, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'pantry', kind: 'shelf', deck: 0, x: 11, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'table', kind: 'table', deck: 0, x: 9, y: 9, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 15, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'head', kind: 'head', deck: 0, x: 16, y: 8, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 0, x: 2, y: 10, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'waterTanks', kind: 'waterTank', deck: 0, x: 4, y: 10, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'drive', kind: 'drive', deck: 0, x: 2, y: 13, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'drive' },
    { id: 'engine', kind: 'board', deck: 0, x: 9, y: 11, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'power' },
    { id: 'scrubbers', kind: 'scrubber', deck: 0, x: 15, y: 11, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'reactor', kind: 'reactor', deck: 0, x: 9, y: 13, shape: ['XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'racks', kind: 'racks', deck: 0, x: 17, y: 13, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 0, x: 15, y: 14, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'bench', kind: 'bench', deck: 0, x: 16, y: 14, shape: ['oo'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'airPlant', kind: 'airPlant', deck: 0, x: 22, y: 10, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'gearStar', kind: 'gearWell', deck: 0, x: 23, y: 10, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'driveStar', kind: 'drive', deck: 0, x: 22, y: 13, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'drive' },
    { id: 'bellyHatch', kind: 'cargoHatch', deck: 0, x: 11, y: 16, shape: ['oo'], use: [{ x: 1, y: 0, facing: 'n' }], component: 'cargoGear' },
    { id: 'winch', kind: 'winch', deck: 0, x: 12, y: 17, shape: ['XXX'], use: [{ x: 1, y: -1, facing: 's' }], component: 'cargoGear' },
    { id: 'heatShield', kind: 'heatShield', deck: 0, x: 8, y: 0, shape: ['XXXXXXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 0, x: 7, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 0, x: 19, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 19, y: 2, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'collar', kind: 'collar', deck: 0, x: 6, y: 3, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 19, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 7, y: 5, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 0, x: 6, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 0, x: 19, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 0, x: 2, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 0, x: 23, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 0, x: 6, y: 9, shape: ['XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 0, x: 19, y: 9, shape: ['XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 0, y: 10, shape: ['X', 'X', 'X'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 26, y: 10, shape: ['X', 'X', 'X'], use: [], component: 'cooling', external: true },
    { id: 'wingPort', kind: 'wing', deck: 0, x: 6, y: 14, shape: ['XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 0, x: 19, y: 14, shape: ['XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 0, x: 0, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 0, x: 26, y: 14, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 0, x: 6, y: 16, shape: ['XX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 0, x: 19, y: 16, shape: ['XX'], use: [], component: 'airframe', external: true },
    { id: 'bellPort', kind: 'bell', deck: 0, x: 2, y: 16, shape: ['XXX'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 0, x: 22, y: 16, shape: ['XXX'], use: [], component: 'drive', external: true },
    { id: 'towHitch', kind: 'towHitch', deck: 0, x: 12, y: 19, shape: ['XXX', 'X.X'], use: [], component: 'cargoGear', external: true },
  ],
  start: { deck: 0, x: 10, y: 6 },
};
