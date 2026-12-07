// The Tun (SPEC 8.9.1), drawn 2026-12-06: a tanker, 25 x 31 m, five berths, and no hold to walk: her cargo
// is in six casks lying across a spine, three a side, and what she carries she pumps. In the bow, a small
// pod under the heat shield: the sensor bay and the nose gear. The spine is one passage wide and fifteen long,
// the casks hung either side of it and a long radiator laid down its back. Aft, the house on two decks, the
// way a tanker carries it: above, the bridge looking forward over the casks, between the head and the medbay,
// a cross passage with the ladder, then the cabin, the mess, and the quarters; below, the pump room where the
// spine comes in, the workshop to port and the suits and the airlock to starboard, then the plant and the
// engine room. Outside: lift engines at the bow and the house's shoulders, wings on the house's flanks, her
// own fuel in two small tanks at the stern, one great bell.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// upper (frame x from 5):
//  2      s   a
//  3        b
//  4
//  5       rrr
//  6       rrr
//  7       rrr
//  8       rrr
//  9       rrr
// 10       rrr
// 11       rrr
// 12       rrr
// 13       rrr
// 14       rrr
// 15       rrr
// 16       rrr
// 17       rrr
// 18       rrr
// 19       rrr
// 20 ###############
// 21 #WW.#.PPP.#mMM#
// 22 #...#EP.P.#...#
// 23 ##+####+####+##
// 24 #......H......#
// 25 ##+####+####+##
// 26 #d.l#CC.SS#l.l#
// 27 #...#.....#N.N#
// 28 #BB.#F.TT.#N.N#
// 29 ###############
// lower (frame x from 0):
//  0          hhhhhhh
//  1         t#######t
//  2       LL%#.IGI.#%LL
//  3       LL #.....# LL
//  4          ###+###
//  5      nnnnnn#.#nnnnnn
//  6      nnnnnn#.#nnnnnn
//  7      nnnnnn#.#nnnnnn
//  8      nnnnnn#.#nnnnnn
//  9            #.#
// 10      nnnnnn#.#nnnnnn
// 11      nnnnnn#.#nnnnnn
// 12      nnnnnn#.#nnnnnn
// 13      nnnnnn#.#nnnnnn
// 14            #.#
// 15      nnnnnn#.#nnnnnn
// 16      nnnnnn#.#nnnnnn
// 17      nnnnnn#.#nnnnnn
// 18      nnnnnn#.#nnnnnn
// 19            #.#
// 20    LL#######+#######LL
// 21    LL#wwRR#q.q#UU#K#LL
// 22      #....+...+..+.Ojj
// 23     v#k.R.#...#..#.#v
// 24    vv#######H#######vv
// 25   vvv#YYY.#G..G..QQ#vvv
// 26 tvvvv#....+........#vvvvt
// 27  eeee#....#DDD..XXX#eeee
// 28    ff#VVAA#DDD..XXX#ff
// 29    ff######DDD######ff
// 30            uuu

export const TUN: DeckPlanData = {
  id: 'tun',
  decks: [
    {
      id: 'upper',
      x: 5,
      y: 20,
      rows: [
        '###############', // 20
        '#...#.....#...#', // 21
        '#...#.....#...#', // 22
        '##+####+####+##', // 23
        '#......H......#', // 24
        '##+####+####+##', // 25
        '#...#.....#...#', // 26
        '#...#.....#...#', // 27
        '#...#.....#...#', // 28
        '###############', // 29
      ],
    },
    {
      id: 'lower',
      x: 0,
      y: 1,
      rows: [
        '         #######         ', //  1
        '        %#.....#%        ', //  2
        '         #.....#         ', //  3
        '         ###+###         ', //  4
        '           #.#           ', //  5
        '           #.#           ', //  6
        '           #.#           ', //  7
        '           #.#           ', //  8
        '           #.#           ', //  9
        '           #.#           ', // 10
        '           #.#           ', // 11
        '           #.#           ', // 12
        '           #.#           ', // 13
        '           #.#           ', // 14
        '           #.#           ', // 15
        '           #.#           ', // 16
        '           #.#           ', // 17
        '           #.#           ', // 18
        '           #.#           ', // 19
        '     #######+#######     ', // 20
        '     #....#...#..#.#     ', // 21
        '     #....+...+..+.O     ', // 22
        '     #....#...#..#.#     ', // 23
        '     #######H#######     ', // 24
        '     #....#........#     ', // 25
        '     #....+........#     ', // 26
        '     #....#........#     ', // 27
        '     #....#........#     ', // 28
        '     ######...######     ', // 29
      ],
    },
  ],
  rooms: [
    { id: 'head', kind: 'head', deck: 0, x: 6, y: 21, w: 3, h: 2 },
    { id: 'bridge', kind: 'bridge', deck: 0, x: 10, y: 21, w: 5, h: 2 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 16, y: 21, w: 3, h: 2 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 6, y: 24, w: 13, h: 1 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 6, y: 26, w: 3, h: 3 },
    { id: 'mess', kind: 'mess', deck: 0, x: 10, y: 26, w: 5, h: 3 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 16, y: 26, w: 3, h: 3 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 1, x: 10, y: 2, w: 5, h: 2 },
    { id: 'spine', kind: 'corridor', deck: 1, x: 12, y: 5, w: 1, h: 15 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 6, y: 21, w: 4, h: 3 },
    { id: 'pumpRoom', kind: 'plant', deck: 1, x: 11, y: 21, w: 3, h: 3 },
    { id: 'suits', kind: 'suitRoom', deck: 1, x: 15, y: 21, w: 2, h: 3 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 18, y: 21, w: 1, h: 3 },
    { id: 'plant', kind: 'plant', deck: 1, x: 6, y: 25, w: 4, h: 4 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 11, y: 25, w: 8, h: 5 },
  ],
  fixtures: [
    { id: 'head', kind: 'head', deck: 0, x: 6, y: 21, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 21, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 21, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 10, y: 22, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'cot', kind: 'cot', deck: 0, x: 17, y: 21, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 16, y: 21, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 6, y: 26, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 8, y: 26, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 6, y: 28, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 10, y: 26, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 13, y: 26, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 10, y: 28, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'table', kind: 'table', deck: 0, x: 12, y: 28, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: 2, y: 0, facing: 'w' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 16, y: 26, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 18, y: 26, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'bunkPort', kind: 'bunk', deck: 0, x: 16, y: 27, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 18, y: 27, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'e' }, { x: 0, y: 1, facing: 'e' }] },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 10, y: 2, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 14, y: 2, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 12, y: 3, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'radiator', kind: 'radiator', deck: 0, x: 11, y: 5, shape: ['XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 1, x: 11, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 1, x: 12, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 1, x: 13, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'bench', kind: 'bench', deck: 1, x: 6, y: 21, shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'racks', kind: 'racks', deck: 1, x: 8, y: 21, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 6, y: 23, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'racksAft', kind: 'racks', deck: 1, x: 8, y: 23, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'pumpPort', kind: 'pump', deck: 1, x: 11, y: 21, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'cargoGear' },
    { id: 'pumpStar', kind: 'pump', deck: 1, x: 13, y: 21, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'cargoGear' },
    { id: 'suits', kind: 'suits', deck: 1, x: 15, y: 21, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 1, x: 18, y: 21, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 6, y: 25, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 6, y: 28, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 8, y: 28, shape: ['XX'], use: [{ x: 1, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'gearPort', kind: 'gearWell', deck: 1, x: 11, y: 25, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 1, x: 14, y: 25, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'engine', kind: 'board', deck: 1, x: 17, y: 25, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'power' },
    { id: 'drive', kind: 'drive', deck: 1, x: 11, y: 27, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: 3, y: 0, facing: 'w' }, { x: 3, y: 1, facing: 'w' }], component: 'drive' },
    { id: 'reactor', kind: 'reactor', deck: 1, x: 16, y: 27, shape: ['XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'heatShield', kind: 'heatShield', deck: 1, x: 9, y: 0, shape: ['XXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 1, x: 8, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 1, x: 16, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 1, x: 6, y: 2, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 1, x: 17, y: 2, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'caskPortFwd', kind: 'cargoTank', deck: 1, x: 5, y: 5, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'caskStarFwd', kind: 'cargoTank', deck: 1, x: 14, y: 5, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'caskPortMid', kind: 'cargoTank', deck: 1, x: 5, y: 10, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'caskStarMid', kind: 'cargoTank', deck: 1, x: 14, y: 10, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'caskPortAft', kind: 'cargoTank', deck: 1, x: 5, y: 15, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'caskStarAft', kind: 'cargoTank', deck: 1, x: 14, y: 15, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cargoGear', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 1, x: 3, y: 20, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 1, x: 20, y: 20, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'collar', kind: 'collar', deck: 1, x: 20, y: 22, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'wingPort', kind: 'wing', deck: 1, x: 1, y: 23, shape: ['...X', '..XX', '.XXX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 1, x: 20, y: 23, shape: ['X...', 'XX..', 'XXX.', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingtipPort', kind: 'thruster', deck: 1, x: 0, y: 26, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'wingtipStar', kind: 'thruster', deck: 1, x: 24, y: 26, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 1, x: 1, y: 27, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 1, x: 20, y: 27, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 1, x: 3, y: 28, shape: ['XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 1, x: 20, y: 28, shape: ['XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'bell', kind: 'bell', deck: 1, x: 11, y: 30, shape: ['XXX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 7, y: 27 },
};
