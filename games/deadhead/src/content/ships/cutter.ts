// The Cutter (SPEC 8.9.1), drawn 2026-12-06: a patrol hull, 25 x 26 m, eight berths, one deck: the hull that
// chases her (SPEC 10.7). She is an arrowhead, and the hull itself is the wedge: four steps, each wider than
// the last, with one passage down her middle from the bridge to the engines. At the point, the bridge, three
// seats wide. Then the captain's cabin to port, the brig and the head to starboard. Then the boarding lock,
// two wide and the length of its step, with the ready room beside it (the collar to port), and the mess and
// the medbay to starboard. Then the quarters to port and a small hold to starboard, for what she takes off
// other ships. Across the stern, the engine room, with two drives and the reactor between them. Outside:
// lift engines on the second step's shoulders and at the quarters, her fuel on the third step's flanks, a
// radiator under each forward lift engine.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// main (frame x from 0):
//  0           hhhhh
//  1          t#####t
//  2           #PPP#
//  3           #P.P#
//  4          s#E.I#a
//  5         ####+####
//  6         #Bd#.#NN#
//  7       LL#B.#.+..#LL
//  8       LL#..+.####LL
//  9       rr#l.#.+.W#rr
// 10       ######+######
// 11      b#..#U#.#CCSS#
// 12       #K.#.#.+....#
// 13     jjO..+.+.#F.TT#ff
// 14     ff#..#.#.######ff
// 15     ff#..#U#.+.mMM#ff
// 16     ########+########
// 17     #NNNNNN#.#.....J#
// 18     #......+.+......O
// 19    v#l.l.l.#.#.....i#v
// 20   vv########+########vv
// 21   LL#...............#LL
// 22   LL#GDDD.QXXXY.DDDG#LL
// 23  eee#GDDDVQXXXYRDDDG#eee
// 24    t##DDD#######DDD##t
// 25       uuu       uuu

export const CUTTER: DeckPlanData = {
  id: 'cutter',
  decks: [
    {
      id: 'main',
      x: 0,
      y: 1,
      rows: [
        '          #####          ', //  1
        '          #...#          ', //  2
        '          #...#          ', //  3
        '          #...#          ', //  4
        '        ####+####        ', //  5
        '        #..#.#..#        ', //  6
        '        #..#.+..#        ', //  7
        '        #..+.####        ', //  8
        '        #..#.+..#        ', //  9
        '      ######+######      ', // 10
        '      #..#.#.#....#      ', // 11
        '      #..#.#.+....#      ', // 12
        '      O..+.+.#....#      ', // 13
        '      #..#.#.######      ', // 14
        '      #..#.#.+....#      ', // 15
        '    ########+########    ', // 16
        '    #......#.#......#    ', // 17
        '    #......+.+......O    ', // 18
        '    #......#.#......#    ', // 19
        '    ########+########    ', // 20
        '    #...............#    ', // 21
        '    #...............#    ', // 22
        '    #...............#    ', // 23
        '    ##...#######...##    ', // 24
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 11, y: 2, w: 3, h: 3 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 9, y: 6, w: 2, h: 4 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 12, y: 6, w: 1, h: 14 },
    { id: 'brig', kind: 'brig', deck: 0, x: 14, y: 6, w: 2, h: 2 },
    { id: 'head', kind: 'head', deck: 0, x: 14, y: 9, w: 2, h: 1 },
    { id: 'airlock', kind: 'airlock', deck: 0, x: 7, y: 11, w: 2, h: 5 },
    { id: 'readyRoom', kind: 'suitRoom', deck: 0, x: 10, y: 11, w: 1, h: 5 },
    { id: 'mess', kind: 'mess', deck: 0, x: 14, y: 11, w: 4, h: 3 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 14, y: 15, w: 4, h: 1 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 5, y: 17, w: 6, h: 3 },
    { id: 'hold', kind: 'hold', deck: 0, x: 14, y: 17, w: 6, h: 3 },
    { id: 'engineRoom', kind: 'engine', deck: 0, x: 5, y: 21, w: 15, h: 4 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 11, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'sensors', kind: 'sensorRack', deck: 0, x: 13, y: 4, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'sensors' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 9, y: 6, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 10, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 9, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'brigBunk', kind: 'bunk', deck: 0, x: 14, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'head', kind: 'head', deck: 0, x: 15, y: 9, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'lock', kind: 'lock', deck: 0, x: 7, y: 12, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'suitsFwd', kind: 'suits', deck: 0, x: 10, y: 11, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'suitsAft', kind: 'suits', deck: 0, x: 10, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 14, y: 11, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 16, y: 11, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 14, y: 13, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'table', kind: 'table', deck: 0, x: 16, y: 13, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 15, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'cot', kind: 'cot', deck: 0, x: 16, y: 15, shape: ['XX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkPort', kind: 'bunk', deck: 0, x: 5, y: 17, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkMid', kind: 'bunk', deck: 0, x: 7, y: 17, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 9, y: 17, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 5, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lockerMid', kind: 'locker', deck: 0, x: 7, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 9, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'hatch', kind: 'hatch', deck: 0, x: 19, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 0, x: 19, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 0, x: 5, y: 22, shape: ['X', 'X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'landingGear' },
    { id: 'drive', kind: 'drive', deck: 0, x: 6, y: 22, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: 3, y: 0, facing: 'w' }], component: 'drive' },
    { id: 'waterTanks', kind: 'waterTank', deck: 0, x: 9, y: 23, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'engine', kind: 'board', deck: 0, x: 10, y: 22, shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'power' },
    { id: 'reactor', kind: 'reactor', deck: 0, x: 11, y: 22, shape: ['XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'scrubbers', kind: 'scrubber', deck: 0, x: 14, y: 22, shape: ['X', 'X'], use: [{ x: 1, y: 0, facing: 'w' }], component: 'lifeSupport' },
    { id: 'racks', kind: 'racks', deck: 0, x: 15, y: 23, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'driveStar', kind: 'drive', deck: 0, x: 16, y: 22, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }], component: 'drive' },
    { id: 'gearStar', kind: 'gearWell', deck: 0, x: 19, y: 22, shape: ['X', 'X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'landingGear' },
    { id: 'heatShield', kind: 'heatShield', deck: 0, x: 10, y: 0, shape: ['XXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 0, x: 9, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 0, x: 15, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 9, y: 4, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 15, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 0, x: 6, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 0, x: 17, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 6, y: 9, shape: ['XX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 17, y: 9, shape: ['XX'], use: [], component: 'cooling', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 5, y: 11, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'collar', kind: 'collar', deck: 0, x: 4, y: 13, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 0, x: 4, y: 14, shape: ['XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 0, x: 19, y: 13, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'wingPort', kind: 'wing', deck: 0, x: 2, y: 19, shape: ['.X', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 0, x: 21, y: 19, shape: ['X.', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 0, x: 2, y: 21, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 0, x: 21, y: 21, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 0, x: 1, y: 23, shape: ['XXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 0, x: 21, y: 23, shape: ['XXX'], use: [], component: 'airframe', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 0, x: 3, y: 24, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 0, x: 21, y: 24, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'bellPort', kind: 'bell', deck: 0, x: 6, y: 25, shape: ['XXX'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 0, x: 16, y: 25, shape: ['XXX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 10, y: 7 },
};
