// The Dray (SPEC 8.9), v5 of ships.md: a squat two-deck hauler, 25 x 27 m with her superstructure, six
// berths, the hold two decks high at its after end under the gallery. Upper deck: the bridge, cabins, the
// mess opening onto the gallery, radiators on the roof over the engine section. Lower deck: the sensor bay
// in the nose, workshop, suits and the airlock, the hold, the plant room, the engine room. Outside: wings,
// lift engines in four sponsons, thrusters, saddle tanks, the derrick, masts, the collar, twin drive bells.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// upper (frame x from 2):
//  1         #####
//  2        ##PPP##
//  3   b%%%%#.P.P.#%a
//  4        #E....#
//  5    ######+########
//  6 t%%#BB.d#.#NN..NN#%%t
//  7 t%%#....+.+......#%%t
//  8    #l...#H#l....l#
//  9    ######.########
// 10    #MM.m+.#WW#...#
// 11    #....#.+..#.BB#
// 12  c%######+####+###
// 13  c #CCSS.......FF#
// 14  c #......TTT....#
// 15  c #......TTT....#
// 16  c #============H#
// 17  c #~~~~~~~~~~~~=#%s
// 18    #~~~~~~~~~~~~=#
// 19    #~~~~~~~~~~~~g#
// 20    ###############
// 21      rrr%rrr%rrr
// 22      rrr%rrr%rrr
// 23      rrr%rrr%rrr
// 24      rrr%rrr%rrr
// 25          %%%
// lower (frame x from 0):
//  0           hhhhh
//  1           #####
//  2           #IGI#
//  3        t%##...##%t   ff
//  4      ######+########%ff
//  5   ff #wwRR#.#UUU#K.# ff
//  6   ff%#....+.+...+..Ojj
//  7   ff #k..R#.#...#..#
//  8      ######H########
//  9   LL%######+########%LL
// 10   LL #J...........J# LL
// 11      O.............O
// 12      O.............O
// 13    vv#.............#vv
// 14   vvv#i...........i#vvv
// 15  vvvv#.............#vvvv
// 16 tvvvv#............H#vvvvt
// 17  eeee#.............#eeee
// 18      #GG.........GG#
// 19   LL #GG.........GG# LL
// 20   LL%####+#####+####%LL
// 21      #YYY.#XXX..QQ.#
// 22    t%#....#XX......#%t
// 23      #VVAA#...DDD..#
// 24      ######...DDD..#
// 25           ####DDD###
// 26              uu uu

export const DRAY: DeckPlanData = {
  id: 'dray',
  decks: [
    {
      id: 'upper',
      x: 3,
      y: 1,
      rows: [
        '       #####       ', //  1
        '      ##...##      ', //  2
        '  %%%%#.....#%     ', //  3
        '      #.....#      ', //  4
        '  ######+########  ', //  5
        '%%#....#.#......#%%', //  6
        '%%#....+.+......#%%', //  7
        '  #....#H#......#  ', //  8
        '  ######.########  ', //  9
        '  #....+.#..#...#  ', // 10
        '  #....#.+..#...#  ', // 11
        ' %######+####+###  ', // 12
        '  #.............#  ', // 13
        '  #.............#  ', // 14
        '  #.............#  ', // 15
        '  #============H#  ', // 16
        '  #~~~~~~~~~~~~=#% ', // 17
        '  #~~~~~~~~~~~~=#  ', // 18
        '  #~~~~~~~~~~~~=#  ', // 19
        '  ###############  ', // 20
        '       %   %       ', // 21
        '       %   %       ', // 22
        '       %   %       ', // 23
        '       %   %       ', // 24
        '        %%%        ', // 25
      ],
    },
    {
      id: 'lower',
      x: 4,
      y: 1,
      rows: [
        '      #####      ', //  1
        '      #...#      ', //  2
        '    %##...##%    ', //  3
        ' ######+########%', //  4
        ' #....#.#...#..# ', //  5
        '%#....+.+...+..O ', //  6
        ' #....#.#...#..# ', //  7
        ' ######H######## ', //  8
        '%######+########%', //  9
        ' #.............# ', // 10
        ' O.............O ', // 11
        ' O.............O ', // 12
        ' #.............# ', // 13
        ' #.............# ', // 14
        ' #.............# ', // 15
        ' #............H# ', // 16
        ' #.............# ', // 17
        ' #.............# ', // 18
        ' #.............# ', // 19
        '%####+#####+####%', // 20
        ' #....#........# ', // 21
        '%#....#........#%', // 22
        ' #....#........# ', // 23
        ' ######........# ', // 24
        '      ####...### ', // 25
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 10, y: 2, w: 5, h: 3 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 6, y: 6, w: 4, h: 3 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 11, y: 6, w: 1, h: 6 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 13, y: 6, w: 6, h: 3 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 6, y: 10, w: 4, h: 2 },
    { id: 'head', kind: 'head', deck: 0, x: 13, y: 10, w: 2, h: 2 },
    { id: 'berth', kind: 'quarters', deck: 0, x: 16, y: 10, w: 3, h: 2 },
    { id: 'mess', kind: 'mess', deck: 0, x: 6, y: 13, w: 13, h: 3 },
    { id: 'gallery', kind: 'gallery', deck: 0, x: 6, y: 16, w: 13, h: 4 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 1, x: 11, y: 2, w: 3, h: 2 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 6, y: 5, w: 4, h: 3 },
    { id: 'lowCorridor', kind: 'corridor', deck: 1, x: 11, y: 5, w: 1, h: 4 },
    { id: 'suits', kind: 'suitRoom', deck: 1, x: 13, y: 5, w: 3, h: 3 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 17, y: 5, w: 2, h: 3 },
    { id: 'hold', kind: 'hold', deck: 1, x: 6, y: 10, w: 13, h: 10 },
    { id: 'plant', kind: 'plant', deck: 1, x: 6, y: 21, w: 4, h: 3 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 11, y: 21, w: 8, h: 5 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 10, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 6, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 9, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 6, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkPort', kind: 'bunk', deck: 0, x: 13, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 17, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 13, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 18, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'cot', kind: 'cot', deck: 0, x: 6, y: 10, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 9, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'head', kind: 'head', deck: 0, x: 13, y: 10, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'berthBed', kind: 'bed', deck: 0, x: 17, y: 11, shape: ['XX'], use: [{ x: 1, y: 0, facing: 'e' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 6, y: 13, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 8, y: 13, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 17, y: 13, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'table', kind: 'table', deck: 0, x: 12, y: 14, shape: ['XXX', 'XXX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }, { x: 3, y: 0, facing: 'w' }, { x: 3, y: 1, facing: 'w' }, { x: 1, y: -1, facing: 's' }, { x: 1, y: 2, facing: 'n' }] },
    { id: 'crane', kind: 'crane', deck: 0, x: 18, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 4, y: 3, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 17, y: 3, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'thrusterFwdPort', kind: 'thruster', deck: 0, x: 2, y: 6, shape: ['X', 'X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterFwdStar', kind: 'thruster', deck: 0, x: 22, y: 6, shape: ['X', 'X'], use: [], component: 'thrusters', external: true },
    { id: 'derrick', kind: 'derrick', deck: 0, x: 3, y: 12, shape: ['X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cargoGear', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 21, y: 17, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 7, y: 21, shape: ['XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorMid', kind: 'radiator', deck: 0, x: 11, y: 21, shape: ['XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 15, y: 21, shape: ['XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 1, x: 11, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 1, x: 12, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 1, x: 13, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'bench', kind: 'bench', deck: 1, x: 6, y: 5, shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'racks', kind: 'racks', deck: 1, x: 8, y: 5, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 6, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'racksAft', kind: 'racks', deck: 1, x: 9, y: 7, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'suits', kind: 'suits', deck: 1, x: 13, y: 5, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 1, x: 17, y: 5, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'hatch', kind: 'hatch', deck: 1, x: 18, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'hatchPort', kind: 'hatch', deck: 1, x: 6, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 1, x: 6, y: 14, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'tiedownsStar', kind: 'tiedown', deck: 1, x: 18, y: 14, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 1, x: 6, y: 18, shape: ['XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 1, x: 17, y: 18, shape: ['XX', 'XX'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 6, y: 21, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 6, y: 23, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 8, y: 23, shape: ['XX'], use: [{ x: 1, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'reactor', kind: 'reactor', deck: 1, x: 11, y: 21, shape: ['XXX', 'XX.'], use: [{ x: 3, y: 0, facing: 'w' }, { x: 2, y: 1, facing: 'w' }, { x: 1, y: 2, facing: 'n' }], component: 'reactor' },
    { id: 'engine', kind: 'board', deck: 1, x: 16, y: 21, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'power' },
    { id: 'drive', kind: 'drive', deck: 1, x: 14, y: 23, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: 3, y: 0, facing: 'w' }, { x: -1, y: 1, facing: 'e' }, { x: 3, y: 1, facing: 'w' }], component: 'drive' },
    { id: 'heatShield', kind: 'heatShield', deck: 1, x: 10, y: 0, shape: ['XXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 1, x: 7, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 1, x: 17, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 1, x: 21, y: 3, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 1, x: 2, y: 5, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'collar', kind: 'collar', deck: 1, x: 20, y: 6, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 1, x: 2, y: 9, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 1, x: 21, y: 9, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'wingPort', kind: 'wing', deck: 1, x: 1, y: 13, shape: ['..XX', '.XXX', 'XXXX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 1, x: 20, y: 13, shape: ['XX..', 'XXX.', 'XXXX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingtipPort', kind: 'thruster', deck: 1, x: 0, y: 16, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'wingtipStar', kind: 'thruster', deck: 1, x: 24, y: 16, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 1, x: 1, y: 17, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 1, x: 20, y: 17, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 1, x: 2, y: 19, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 1, x: 21, y: 19, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 1, x: 3, y: 22, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 1, x: 21, y: 22, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'bellPort', kind: 'bell', deck: 1, x: 13, y: 26, shape: ['XX'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 1, x: 16, y: 26, shape: ['XX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 8, y: 7 },
};
