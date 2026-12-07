// The Hackney (SPEC 8.9.1), drawn 2026-12-06 (the user: "twin hulls side by side might be interesting for
// one"): a passenger packet, 24 x 27 m, fourteen berths, in two hulls side by side with open sky between
// their bows. To port, the passenger hull, slim as a railway carriage: the saloon in her bow, then five
// cabins off a side passage (four doubles and a single). To starboard, the freight hull, a tile wider: the
// sensor bay in her bow, the suit locker and the airlock (the collar to starboard, where the cargo hatches
// are), the mail room, and a small hold. Above, the bridge deck joins them: the bridge thrust forward over
// the gap, a cross passage with a ladder down into each hull and the head at its port end, then the captain's
// cabin, the mess, the hands' quarters, and the medbay. At the stern the hulls meet in the engine section: a
// drive in line with each hull, the workshop round the port one, the plant round the starboard one, the
// reactor between. Outside: one belly tank slung between the hulls, radiators on the hulls' roofs and over
// the reactor, lift engines outboard, short wings at the quarters.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// upper (frame x from 3):
//  2      #######
//  3    s%#.PPP.#%a
//  4      #EP.P.#
//  5 ########+#########
//  6 #W.+H......H.....#
//  7 ##+####+####+##+##
//  8 #d..#CC.SS#l.l#.m#
//  9 #...#.....#...#..#
// 10 #..l#F.TT.#N.N#.M#
// 11 #BB.#F.TT.#N.N#.M#
// 12 ##################
// 13  rrrr      rrrr c
// 14  rrrr      rrrr c
// 15  rrrr      rrrr c
// 16  rrrr      rrrr c
// 17  rrrr      rrrr c
// 18            rrrr c
// 19   b
// 20
// 21       rrrrrr
// 22       rrrrrr
// 23       rrrrrr
// lower (frame x from 0):
//  0    hhhhhh    hhhhhhhh
//  1   t######    ########t
//  2    #TT..#    #.IGI..#
//  3 LL%#TT..#    #......#%LL
//  4 LL #....#    #+###### LL
//  5    ####+#    #.#U#K.#
//  6    #Nl#H#    #H+.+..Ojj
//  7    #N.+.#    #.######
//  8    ####.#    #.#.lll#
//  9    #N.+.#    #.+....#
// 10    #Nl#.#    #.#....#
// 11    ####.#    #+######
// 12    #N.+.#    #......#
// 13    #Nl#.#ffff#g.....#
// 14    ####.#ffff#.....J#
// 15    #N.+.#ffff#......O
// 16 LL%#Nl#.#    #......O
// 17 LL ####.#    #.....i#
// 18    #l.+.#    #....GG#%LL
// 19    #NN#.#    #....GG# LL
// 20   v####+########+####v
// 21  vv#wwR.k#QQRR#V.YYY#vv
// 22 vvv#.....+....+.....#vvv
// 23 vvv#.DDDG#XXX.#.DDD.#vvv
// 24 eee#.DDDG#XXX.#.DDDA#eee
// 25   t##DDD########DDD##t
// 26      uuu        uuu

export const HACKNEY: DeckPlanData = {
  id: 'hackney',
  decks: [
    {
      id: 'upper',
      x: 3,
      y: 2,
      rows: [
        '     #######      ', //  2
        '    %#.....#%     ', //  3
        '     #.....#      ', //  4
        '########+#########', //  5
        '#..+H......H.....#', //  6
        '##+####+####+##+##', //  7
        '#...#.....#...#..#', //  8
        '#...#.....#...#..#', //  9
        '#...#.....#...#..#', // 10
        '#...#.....#...#..#', // 11
        '##################', // 12
      ],
    },
    {
      id: 'lower',
      x: 0,
      y: 1,
      rows: [
        '   ######    ########   ', //  1
        '   #....#    #......#   ', //  2
        '  %#....#    #......#%  ', //  3
        '   #....#    #+######   ', //  4
        '   ####+#    #.#.#..#   ', //  5
        '   #..#H#    #H+.+..O   ', //  6
        '   #..+.#    #.######   ', //  7
        '   ####.#    #.#....#   ', //  8
        '   #..+.#    #.+....#   ', //  9
        '   #..#.#    #.#....#   ', // 10
        '   ####.#    #+######   ', // 11
        '   #..+.#    #......#   ', // 12
        '   #..#.#    #......#   ', // 13
        '   ####.#    #......#   ', // 14
        '   #..+.#    #......O   ', // 15
        '  %#..#.#    #......O   ', // 16
        '   ####.#    #......#   ', // 17
        '   #..+.#    #......#%  ', // 18
        '   #..#.#    #......#   ', // 19
        '   ####+########+####   ', // 20
        '   #.....#....#.....#   ', // 21
        '   #.....+....+.....#   ', // 22
        '   #.....#....#.....#   ', // 23
        '   #.....#....#.....#   ', // 24
        '   ##...########...##   ', // 25
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 9, y: 3, w: 5, h: 2 },
    { id: 'head', kind: 'head', deck: 0, x: 4, y: 6, w: 2, h: 1 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 7, y: 6, w: 13, h: 1 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 4, y: 8, w: 3, h: 4 },
    { id: 'mess', kind: 'mess', deck: 0, x: 8, y: 8, w: 5, h: 4 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 14, y: 8, w: 3, h: 4 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 18, y: 8, w: 2, h: 4 },
    { id: 'saloon', kind: 'gallery', deck: 1, x: 4, y: 2, w: 4, h: 3 },
    { id: 'portCorridor', kind: 'corridor', deck: 1, x: 7, y: 6, w: 1, h: 14 },
    { id: 'cabinA', kind: 'stateroom', deck: 1, x: 4, y: 6, w: 2, h: 2 },
    { id: 'cabinB', kind: 'stateroom', deck: 1, x: 4, y: 9, w: 2, h: 2 },
    { id: 'cabinC', kind: 'stateroom', deck: 1, x: 4, y: 12, w: 2, h: 2 },
    { id: 'cabinD', kind: 'stateroom', deck: 1, x: 4, y: 15, w: 2, h: 2 },
    { id: 'cabinE', kind: 'stateroom', deck: 1, x: 4, y: 18, w: 2, h: 2 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 1, x: 14, y: 2, w: 6, h: 2 },
    { id: 'starCorridor', kind: 'corridor', deck: 1, x: 14, y: 5, w: 1, h: 6 },
    { id: 'suits', kind: 'suitRoom', deck: 1, x: 16, y: 5, w: 1, h: 2 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 18, y: 5, w: 2, h: 2 },
    { id: 'mailRoom', kind: 'mailRoom', deck: 1, x: 16, y: 8, w: 4, h: 3 },
    { id: 'hold', kind: 'hold', deck: 1, x: 14, y: 12, w: 6, h: 8 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 4, y: 21, w: 5, h: 5 },
    { id: 'reactorRoom', kind: 'engine', deck: 1, x: 10, y: 21, w: 4, h: 4 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 15, y: 21, w: 5, h: 5 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 10, y: 3, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 12, y: 3, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 9, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'head', kind: 'head', deck: 0, x: 4, y: 6, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 4, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 6, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 4, y: 11, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 8, y: 8, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 11, y: 8, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 8, y: 10, shape: ['X', 'X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'table', kind: 'table', deck: 0, x: 10, y: 10, shape: ['XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }, { x: 2, y: 1, facing: 'w' }, { x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: -1, y: 1, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 14, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 16, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'bunkPort', kind: 'bunk', deck: 0, x: 14, y: 10, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 0, x: 16, y: 10, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'e' }, { x: 0, y: 1, facing: 'e' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 19, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'cot', kind: 'cot', deck: 0, x: 19, y: 10, shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }, { x: 0, y: 0, facing: 'e' }] },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 6, y: 3, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 16, y: 3, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 4, y: 13, shape: ['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 14, y: 13, shape: ['XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX', 'XXXX'], use: [], component: 'cooling', external: true },
    { id: 'derrick', kind: 'derrick', deck: 0, x: 19, y: 13, shape: ['X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cargoGear', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 5, y: 19, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'radiatorAft', kind: 'radiator', deck: 0, x: 9, y: 21, shape: ['XXXXXX', 'XXXXXX', 'XXXXXX'], use: [], component: 'cooling', external: true },
    { id: 'saloonTable', kind: 'table', deck: 1, x: 4, y: 2, shape: ['XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }, { x: 2, y: 1, facing: 'w' }, { x: 0, y: 2, facing: 'n' }, { x: 1, y: 2, facing: 'n' }] },
    { id: 'bunkA', kind: 'bunk', deck: 1, x: 4, y: 6, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'lockerA', kind: 'locker', deck: 1, x: 5, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'bunkB', kind: 'bunk', deck: 1, x: 4, y: 9, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'lockerB', kind: 'locker', deck: 1, x: 5, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'bunkC', kind: 'bunk', deck: 1, x: 4, y: 12, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'lockerC', kind: 'locker', deck: 1, x: 5, y: 13, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'bunkD', kind: 'bunk', deck: 1, x: 4, y: 15, shape: ['X', 'X'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 0, y: 1, facing: 'w' }] },
    { id: 'lockerD', kind: 'locker', deck: 1, x: 5, y: 16, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lockerE', kind: 'locker', deck: 1, x: 4, y: 18, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkE', kind: 'bunk', deck: 1, x: 4, y: 19, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 1, x: 15, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 1, x: 16, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 1, x: 17, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'suits', kind: 'suits', deck: 1, x: 16, y: 5, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 1, x: 18, y: 5, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'mailLockerPort', kind: 'locker', deck: 1, x: 17, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'mailLockerMid', kind: 'locker', deck: 1, x: 18, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'mailLockerStar', kind: 'locker', deck: 1, x: 19, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'crane', kind: 'crane', deck: 1, x: 14, y: 13, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'hatch', kind: 'hatch', deck: 1, x: 19, y: 14, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 1, x: 19, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearStar', kind: 'gearWell', deck: 1, x: 18, y: 18, shape: ['XX', 'XX'], use: [{ x: -1, y: 1, facing: 'e' }], component: 'landingGear' },
    { id: 'bench', kind: 'bench', deck: 1, x: 4, y: 21, shape: ['oo'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'racksAft', kind: 'racks', deck: 1, x: 6, y: 21, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 8, y: 21, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'drive', kind: 'drive', deck: 1, x: 5, y: 23, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }], component: 'drive' },
    { id: 'gearPort', kind: 'gearWell', deck: 1, x: 8, y: 23, shape: ['X', 'X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'landingGear' },
    { id: 'engine', kind: 'board', deck: 1, x: 10, y: 21, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'power' },
    { id: 'racks', kind: 'racks', deck: 1, x: 12, y: 21, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'reactor', kind: 'reactor', deck: 1, x: 10, y: 23, shape: ['XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 15, y: 21, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 17, y: 21, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'lifeSupport' },
    { id: 'driveStar', kind: 'drive', deck: 1, x: 16, y: 23, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }, { x: -1, y: 1, facing: 'e' }], component: 'drive' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 19, y: 24, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }], component: 'lifeSupport' },
    { id: 'heatShieldPort', kind: 'heatShield', deck: 1, x: 3, y: 0, shape: ['XXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'heatShieldStar', kind: 'heatShield', deck: 1, x: 13, y: 0, shape: ['XXXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 1, x: 2, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 1, x: 21, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 1, x: 0, y: 3, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 1, x: 22, y: 3, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'collar', kind: 'collar', deck: 1, x: 21, y: 6, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'tank', kind: 'fuelTank', deck: 1, x: 9, y: 13, shape: ['XXXX', 'XXXX', 'XXXX'], use: [], component: 'fuel', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 1, x: 0, y: 16, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 1, x: 22, y: 18, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'wingPort', kind: 'wing', deck: 1, x: 0, y: 20, shape: ['..X', '.XX', 'XXX', 'XXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 1, x: 21, y: 20, shape: ['X..', 'XX.', 'XXX', 'XXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 1, x: 0, y: 24, shape: ['XXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 1, x: 21, y: 24, shape: ['XXX'], use: [], component: 'airframe', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 1, x: 2, y: 25, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 1, x: 21, y: 25, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'bellPort', kind: 'bell', deck: 1, x: 5, y: 26, shape: ['XXX'], use: [], component: 'drive', external: true },
    { id: 'bellStar', kind: 'bell', deck: 1, x: 16, y: 26, shape: ['XXX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 5, y: 9 },
};
