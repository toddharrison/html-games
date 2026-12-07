// The Mastiff (SPEC 8.9.1), drawn 2026-12-06: a gunboat for blockades and convoys (SPEC 6.9.8), 25 x 28 m,
// twelve berths, two decks. She is a lozenge, widest amidships, and armoured: her hull is two bulkheads thick
// all round, and thicker at the corners, so there is less room inside her than her size promises. Above, the
// citadel: the bridge across the front, then the captain's cabin and the mess to port and the quarters and
// the medbay to starboard of one passage, with a small berth and the head aft. Below: the sensor bay in the
// bow, the magazine behind it, then a small hold under a belly hatch and the plant to port, and the suits,
// the airlock (the collar in a notch cut in her armour), and the workshop to starboard; the engine room in
// the stern, the reactor in it, narrowing to one drive in her tail. Four hardpoints with nothing on them: one
// on the foredeck, one on the afterdeck, one on each beam. Outside: lift engines in the four corners her
// steps leave, wings and her fuel on the quarters, radiators on the afterdeck.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// upper (frame x from 0):
//  1            ooo
//  2          s ooo a
//  3            ooo
//  4          b
//  5       #############
//  6       #############
//  7       ##...PPP.P.##
//  8       ##E..P.P.P.##
//  9     ########+########
// 10     ####d..#.#NNl####
// 11     ##BB...#.#...NN##
// 12     ##l....+.+.....##
// 13     ########H#.....##
// 14     ##CC.SS#.#NN.NN##
// 15     ##.....+.########
// 16     ##.....#.+...MM##
// 17     ##F.TTT#.#m....##
// 18     ########+########
// 19     ####NN.#.#.WW####
// 20       ##...+.+...##
// 21       ##N.l#.#...##
// 22       #############
// 23       #############
// 24         rr ooo rr
// 25         rr ooo rr
// 26         rr ooo rr
// lower (frame x from 0):
//  0         hhhhhhhhh
//  1        t#########t
//  2         #########
//  3         ##.IGI.##
//  4         ##.....##
//  5       ######+######
//  6       ####l...l####
//  7     LL##.........##LL
//  8     LL##l.......l##LL
//  9     ########+########
// 10     ####...#.#UUU####
// 11     ##GG...#.+...#.##
// 12     ##.....+.#...+KOjj
// 13     ##.zz..#H########
// 14   oo##izz..#.#ww.RR##oo
// 15   oo########.+.....##oo
// 16   oo##YYY..+.#.....##oo
// 17     ##V...A#.#R...k##
// 18     ########+########
// 19     ####........Q####
// 20     LL##XXX.....Q##LL
// 21     LL##XXX....GG##LL
// 22     vv####.....####vv
// 23     vv####.....####vv
// 24     eeff##.DDD.##ffee
// 25       ff##.DDD.##ff
// 26       ff###DDD###ff
// 27          t uuu t

export const MASTIFF: DeckPlanData = {
  id: 'mastiff',
  decks: [
    {
      id: 'upper',
      x: 0,
      y: 5,
      rows: [
        '      #############      ', //  5
        '      #############      ', //  6
        '      ##.........##      ', //  7
        '      ##.........##      ', //  8
        '    ########+########    ', //  9
        '    ####...#.#...####    ', // 10
        '    ##.....#.#.....##    ', // 11
        '    ##.....+.+.....##    ', // 12
        '    ########H#.....##    ', // 13
        '    ##.....#.#.....##    ', // 14
        '    ##.....+.########    ', // 15
        '    ##.....#.+.....##    ', // 16
        '    ##.....#.#.....##    ', // 17
        '    ########+########    ', // 18
        '    ####...#.#...####    ', // 19
        '      ##...+.+...##      ', // 20
        '      ##...#.#...##      ', // 21
        '      #############      ', // 22
        '      #############      ', // 23
      ],
    },
    {
      id: 'lower',
      x: 0,
      y: 1,
      rows: [
        '        #########        ', //  1
        '        #########        ', //  2
        '        ##.....##        ', //  3
        '        ##.....##        ', //  4
        '      ######+######      ', //  5
        '      ####.....####      ', //  6
        '      ##.........##      ', //  7
        '      ##.........##      ', //  8
        '    ########+########    ', //  9
        '    ####...#.#...####    ', // 10
        '    ##.....#.+...#.##    ', // 11
        '    ##.....+.#...+.O     ', // 12
        '    ##.....#H########    ', // 13
        '    ##.....#.#.....##    ', // 14
        '    ########.+.....##    ', // 15
        '    ##.....+.#.....##    ', // 16
        '    ##.....#.#.....##    ', // 17
        '    ########+########    ', // 18
        '    ####.........####    ', // 19
        '      ##.........##      ', // 20
        '      ##.........##      ', // 21
        '      ####.....####      ', // 22
        '      ####.....####      ', // 23
        '        ##.....##        ', // 24
        '        ##.....##        ', // 25
        '        ###...###        ', // 26
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 8, y: 7, w: 9, h: 2 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 6, y: 10, w: 5, h: 3 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 12, y: 10, w: 1, h: 12 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 14, y: 10, w: 5, h: 5 },
    { id: 'mess', kind: 'mess', deck: 0, x: 6, y: 14, w: 5, h: 4 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 14, y: 16, w: 5, h: 2 },
    { id: 'quartersAft', kind: 'quarters', deck: 0, x: 8, y: 19, w: 3, h: 3 },
    { id: 'head', kind: 'head', deck: 0, x: 14, y: 19, w: 3, h: 3 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 1, x: 10, y: 3, w: 5, h: 2 },
    { id: 'magazine', kind: 'magazine', deck: 1, x: 8, y: 6, w: 9, h: 3 },
    { id: 'hold', kind: 'hold', deck: 1, x: 6, y: 10, w: 5, h: 5 },
    { id: 'lowCorridor', kind: 'corridor', deck: 1, x: 12, y: 10, w: 1, h: 8 },
    { id: 'suits', kind: 'suitRoom', deck: 1, x: 14, y: 10, w: 3, h: 3 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 18, y: 11, w: 1, h: 2 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 14, y: 14, w: 5, h: 4 },
    { id: 'plant', kind: 'plant', deck: 1, x: 6, y: 16, w: 5, h: 2 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 8, y: 19, w: 9, h: 8 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 7, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 7, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'signals', kind: 'console', deck: 0, x: 15, y: 7, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 8, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'desk', kind: 'desk', deck: 0, x: 8, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 6, y: 11, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 6, y: 12, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkFwd', kind: 'bunk', deck: 0, x: 14, y: 10, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'locker', kind: 'locker', deck: 0, x: 16, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 17, y: 11, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkPortAft', kind: 'bunk', deck: 0, x: 14, y: 14, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkStarAft', kind: 'bunk', deck: 0, x: 17, y: 14, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 6, y: 14, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 9, y: 14, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 6, y: 17, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'table', kind: 'table', deck: 0, x: 8, y: 17, shape: ['XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 14, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'cot', kind: 'cot', deck: 0, x: 17, y: 16, shape: ['XX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkAft', kind: 'bunk', deck: 0, x: 8, y: 19, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkSingle', kind: 'bunk', deck: 0, x: 8, y: 21, shape: ['X'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'lockerAft', kind: 'locker', deck: 0, x: 10, y: 21, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'head', kind: 'head', deck: 0, x: 15, y: 19, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'hardpointBow', kind: 'hardpoint', deck: 0, x: 11, y: 1, shape: ['XXX', 'XXX', 'XXX'], use: [], external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 9, y: 2, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 15, y: 2, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 9, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 8, y: 24, shape: ['XX', 'XX', 'XX'], use: [], component: 'cooling', external: true },
    { id: 'hardpointStern', kind: 'hardpoint', deck: 0, x: 11, y: 24, shape: ['XXX', 'XXX', 'XXX'], use: [], external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 15, y: 24, shape: ['XX', 'XX', 'XX'], use: [], component: 'cooling', external: true },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 1, x: 11, y: 3, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 1, x: 12, y: 3, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 1, x: 13, y: 3, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'shellLockerPort', kind: 'locker', deck: 1, x: 10, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'shellLockerStar', kind: 'locker', deck: 1, x: 14, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'chargeLockerPort', kind: 'locker', deck: 1, x: 8, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'chargeLockerStar', kind: 'locker', deck: 1, x: 16, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 1, x: 6, y: 11, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'bellyHatch', kind: 'cargoHatch', deck: 1, x: 7, y: 13, shape: ['oo', 'oo'], use: [{ x: 0, y: 0, facing: 'n' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 1, x: 6, y: 14, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'suits', kind: 'suits', deck: 1, x: 14, y: 10, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 1, x: 18, y: 12, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'bench', kind: 'bench', deck: 1, x: 14, y: 14, shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'racks', kind: 'racks', deck: 1, x: 17, y: 14, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'racksAft', kind: 'racks', deck: 1, x: 14, y: 17, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 18, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 6, y: 16, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 6, y: 17, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }], component: 'lifeSupport' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 10, y: 17, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'lifeSupport' },
    { id: 'reactor', kind: 'reactor', deck: 1, x: 8, y: 20, shape: ['XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'engine', kind: 'board', deck: 1, x: 16, y: 19, shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'power' },
    { id: 'gearStar', kind: 'gearWell', deck: 1, x: 15, y: 21, shape: ['XX'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'drive', kind: 'drive', deck: 1, x: 11, y: 24, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: 3, y: 0, facing: 'w' }], component: 'drive' },
    { id: 'heatShield', kind: 'heatShield', deck: 1, x: 8, y: 0, shape: ['XXXXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 1, x: 7, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 1, x: 17, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 1, x: 4, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 1, x: 19, y: 7, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'collar', kind: 'collar', deck: 1, x: 20, y: 12, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'hardpointPort', kind: 'hardpoint', deck: 1, x: 2, y: 14, shape: ['XX', 'XX', 'XX'], use: [], external: true },
    { id: 'hardpointStar', kind: 'hardpoint', deck: 1, x: 21, y: 14, shape: ['XX', 'XX', 'XX'], use: [], external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 1, x: 4, y: 20, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 1, x: 19, y: 20, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'wingPort', kind: 'wing', deck: 1, x: 4, y: 22, shape: ['XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 1, x: 19, y: 22, shape: ['XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 1, x: 4, y: 24, shape: ['XX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 1, x: 19, y: 24, shape: ['XX'], use: [], component: 'airframe', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 1, x: 6, y: 24, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 1, x: 17, y: 24, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 1, x: 9, y: 27, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'bell', kind: 'bell', deck: 1, x: 11, y: 27, shape: ['XXX'], use: [], component: 'drive', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 1, x: 15, y: 27, shape: ['X'], use: [], component: 'thrusters', external: true },
  ],
  start: { deck: 0, x: 9, y: 11 },
};
