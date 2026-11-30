// The Bullock (SPEC 8.9), v1 of ships.md: a three-deck bulk freighter, 27 x 29 m with her superstructure,
// nine berths. The hold is two decks high under a ring gallery with crane controls on both sides; twin
// derricks, six lift engines, stub fins, four drive bells, two reactors, radiators on the top deck's plan
// over the middle deck's roof. Not played until M3 (yards).

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// top (frame x from 4):
//  1       #######
//  2      ##PPPPP##
//  3      #.P.P.P.#
//  4    b%#E.....E#%a
//  5    ######+######
//  6 t%%#BBd.#.#NN..#%%t
//  7 t%%#....+.+...l#%%t
//  8    #l...#H#NN..#
//  9    ######+######
// 10    #CCSS....FF.#
// 11    #...........#
// 12    #WW.TTTT....#
// 13    #############
// 14
// 15
// 16    rrr%rrr%rrr%r
// 17    rrr%rrr%rrr%r
// 18    rrr%rrr%rrr%r
// 19    rrr%rrr%rrr%r
// 20    rrr%rrr%rrr%r
// 21    rrr%rrr%rrr%r
// 22    rrr%rrr%rrr%r
// 23    rrr%rrr%rrr%r
// 24
// 25         %s%
// middle (frame x from 3):
//  5   #################
//  6   #NN..NN#.#MM.m..#
//  7   #......+.+......#
//  8   #l....l#H########
//  9   #wwwRR.#.#RRRRRR#
// 10   #k.....+.+......#
// 11   ########+########
// 12 c%#===============#%c
// 13 c #=~~~~~~~~~~~~~=# c
// 14 c #=~~~~~~~~~~~~~=# c
// 15 c #g~~~~~~~~~~~~~g# c
// 16 c #=~~~~~~~~~~~~~=# c
// 17 c #=~~~~~~~~~~~~~=# c
// 18 c #=~~~~~~~~~~~~~=# c
// 19   #=~~~~~~~~~~~~~=#
// 20   #=~~~~~~~~~~~~~H#
// 21   #===============#
// 22   ########+########
// 23   #YYY.VVV...AAA.Y#
// 24   #YYY.VVVH..AAA.Y#
// 25   ##.............##
// 26    ###############
// bottom (frame x from 0):
//  0            hhhhh
//  1           #######
//  2           #IIGII#
//  3        t%##.....##%t
//  4         ####+######
//  5   ff #UUU..#.#RRRRRR# ff
//  6   ff%#.....+.+......#%ff
//  7   ff ##+####.#RR..RR# ff
//  8     jO.K####.H########
//  9    ##########+##########
// 10 LL%#...................#%LL
// 11 LL%#...................#%LL
// 12    #J.................J#
// 13    O...................O
// 14    O...................O
// 15    #i.................i#
// 16 LL%#...................#%LL
// 17 LL%#...................#%LL
// 18   e#GG...............GG#e
// 19  ee#GG...............GG#ee
// 20 tee#GG..............H..#eet
// 21    #GG.................#
// 22    ##########+##########
// 23    #XXX..QQ.........XXX#
// 24 LL%#XXX......HDDDD..XXX#%LL
// 25 LL%#..........DDDD.....#%LL
// 26    ###........DDDD...###
// 27      #########DDDD#####
// 28               uuuu

export const BULLOCK: DeckPlanData = {
  id: 'bullock',
  decks: [
    {
      id: 'top',
      x: 5,
      y: 1,
      rows: [
        '     #######     ', //  1
        '    ##.....##    ', //  2
        '    #.......#    ', //  3
        '   %#.......#%   ', //  4
        '  ######+######  ', //  5
        '%%#....#.#....#%%', //  6
        '%%#....+.+....#%%', //  7
        '  #....#H#....#  ', //  8
        '  ######+######  ', //  9
        '  #...........#  ', // 10
        '  #...........#  ', // 11
        '  #...........#  ', // 12
        '  #############  ', // 13
        '                 ', // 14
        '                 ', // 15
        '     %   %   %   ', // 16
        '     %   %   %   ', // 17
        '     %   %   %   ', // 18
        '     %   %   %   ', // 19
        '     %   %   %   ', // 20
        '     %   %   %   ', // 21
        '     %   %   %   ', // 22
        '     %   %   %   ', // 23
        '                 ', // 24
        '       % %       ', // 25
      ],
    },
    {
      id: 'middle',
      x: 4,
      y: 5,
      rows: [
        ' ################# ', //  5
        ' #......#.#......# ', //  6
        ' #......+.+......# ', //  7
        ' #......#H######## ', //  8
        ' #......#.#......# ', //  9
        ' #......+.+......# ', // 10
        ' ########+######## ', // 11
        '%#===============#%', // 12
        ' #=~~~~~~~~~~~~~=# ', // 13
        ' #=~~~~~~~~~~~~~=# ', // 14
        ' #=~~~~~~~~~~~~~=# ', // 15
        ' #=~~~~~~~~~~~~~=# ', // 16
        ' #=~~~~~~~~~~~~~=# ', // 17
        ' #=~~~~~~~~~~~~~=# ', // 18
        ' #=~~~~~~~~~~~~~=# ', // 19
        ' #=~~~~~~~~~~~~~H# ', // 20
        ' #===============# ', // 21
        ' ########+######## ', // 22
        ' #...............# ', // 23
        ' #.......H.......# ', // 24
        ' ##.............## ', // 25
        '  ###############  ', // 26
      ],
    },
    {
      id: 'bottom',
      x: 2,
      y: 1,
      rows: [
        '        #######        ', //  1
        '        #.....#        ', //  2
        '      %##.....##%      ', //  3
        '      ####+######      ', //  4
        '   #.....#.#......#    ', //  5
        '  %#.....+.+......#%   ', //  6
        '   ##+####.#......#    ', //  7
        '   O..####.H########   ', //  8
        ' ##########+########## ', //  9
        '%#...................#%', // 10
        '%#...................#%', // 11
        ' #...................# ', // 12
        ' O...................O ', // 13
        ' O...................O ', // 14
        ' #...................# ', // 15
        '%#...................#%', // 16
        '%#...................#%', // 17
        ' #...................# ', // 18
        ' #...................# ', // 19
        ' #................H..# ', // 20
        ' #...................# ', // 21
        ' ##########+########## ', // 22
        ' #...................# ', // 23
        '%#.........H.........#%', // 24
        '%#...................#%', // 25
        ' ###...............### ', // 26
        '   #########....#####  ', // 27
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 10, y: 2, w: 7, h: 3 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 8, y: 6, w: 4, h: 3 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 13, y: 6, w: 1, h: 3 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 15, y: 6, w: 4, h: 3 },
    { id: 'mess', kind: 'mess', deck: 0, x: 8, y: 10, w: 11, h: 3 },
    { id: 'crewQuarters', kind: 'quarters', deck: 1, x: 6, y: 6, w: 6, h: 3 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 6, y: 9, w: 6, h: 2 },
    { id: 'midCorridor', kind: 'corridor', deck: 1, x: 13, y: 6, w: 1, h: 5 },
    { id: 'medbay', kind: 'medbay', deck: 1, x: 15, y: 6, w: 6, h: 2 },
    { id: 'stores', kind: 'stores', deck: 1, x: 15, y: 9, w: 6, h: 2 },
    { id: 'gallery', kind: 'gallery', deck: 1, x: 6, y: 12, w: 15, h: 10 },
    { id: 'plant', kind: 'plant', deck: 1, x: 6, y: 23, w: 15, h: 3 },
    { id: 'sensorBay', kind: 'sensorBay', deck: 2, x: 11, y: 2, w: 5, h: 2 },
    { id: 'suitRoom', kind: 'suitRoom', deck: 2, x: 6, y: 5, w: 5, h: 2 },
    { id: 'lowCorridor', kind: 'corridor', deck: 2, x: 12, y: 5, w: 1, h: 4 },
    { id: 'lowStores', kind: 'stores', deck: 2, x: 14, y: 5, w: 6, h: 3 },
    { id: 'airlock', kind: 'airlock', deck: 2, x: 6, y: 8, w: 2, h: 1 },
    { id: 'hold', kind: 'hold', deck: 2, x: 4, y: 10, w: 19, h: 12 },
    { id: 'engineRoom', kind: 'engine', deck: 2, x: 4, y: 23, w: 19, h: 5 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 11, y: 2, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 13, y: 2, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'sensorsConsole', kind: 'console', deck: 0, x: 14, y: 2, shape: ['XX', '.o'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'breakersPort', kind: 'breakers', deck: 0, x: 10, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'breakersStar', kind: 'breakers', deck: 0, x: 16, y: 4, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'power' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 8, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 10, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 8, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'bunkFwd', kind: 'bunk', deck: 0, x: 15, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkAft', kind: 'bunk', deck: 0, x: 15, y: 8, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'quartersLocker', kind: 'locker', deck: 0, x: 18, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 8, y: 10, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 10, y: 10, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 16, y: 10, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'table', kind: 'table', deck: 0, x: 11, y: 12, shape: ['XXXX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: 4, y: 0, facing: 'w' }, { x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }, { x: 3, y: -1, facing: 's' }] },
    { id: 'head', kind: 'head', deck: 0, x: 8, y: 12, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 7, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 19, y: 4, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'thrusterFwdPort', kind: 'thruster', deck: 0, x: 4, y: 6, shape: ['X', 'X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterFwdStar', kind: 'thruster', deck: 0, x: 22, y: 6, shape: ['X', 'X'], use: [], component: 'thrusters', external: true },
    { id: 'radiator1', kind: 'radiator', deck: 0, x: 7, y: 16, shape: ['XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'radiator2', kind: 'radiator', deck: 0, x: 11, y: 16, shape: ['XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'radiator3', kind: 'radiator', deck: 0, x: 15, y: 16, shape: ['XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX', 'XXX'], use: [], component: 'cooling', external: true },
    { id: 'radiator4', kind: 'radiator', deck: 0, x: 19, y: 16, shape: ['X', 'X', 'X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cooling', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 13, y: 25, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'bunkPort', kind: 'bunk', deck: 1, x: 6, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'bunkStar', kind: 'bunk', deck: 1, x: 10, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 1, x: 6, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'lockerStar', kind: 'locker', deck: 1, x: 11, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'bench', kind: 'bench', deck: 1, x: 6, y: 9, shape: ['ooo'], use: [{ x: 1, y: 0, facing: 'n' }] },
    { id: 'racks', kind: 'racks', deck: 1, x: 9, y: 9, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'toolChest', kind: 'toolChest', deck: 1, x: 6, y: 10, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'cot', kind: 'cot', deck: 1, x: 15, y: 6, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }, { x: 0, y: 0, facing: 'w' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 1, x: 18, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'stores', kind: 'racks', deck: 1, x: 15, y: 9, shape: ['XXXXXX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'cranePort', kind: 'crane', deck: 1, x: 6, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'craneStar', kind: 'crane', deck: 1, x: 20, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'scrubbers', kind: 'scrubber', deck: 1, x: 6, y: 23, shape: ['XXX', 'XXX'], use: [{ x: 1, y: 2, facing: 'n' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 1, x: 10, y: 23, shape: ['XXX', 'XXX'], use: [{ x: 1, y: 2, facing: 'n' }], component: 'lifeSupport' },
    { id: 'airPlant', kind: 'airPlant', deck: 1, x: 16, y: 23, shape: ['XXX', 'XXX'], use: [{ x: 1, y: 2, facing: 'n' }], component: 'lifeSupport' },
    { id: 'scrubbersAft', kind: 'scrubber', deck: 1, x: 20, y: 23, shape: ['X', 'X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'lifeSupport' },
    { id: 'derrickPort', kind: 'derrick', deck: 1, x: 3, y: 12, shape: ['X', 'X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cargoGear', external: true },
    { id: 'derrickStar', kind: 'derrick', deck: 1, x: 23, y: 12, shape: ['X', 'X', 'X', 'X', 'X', 'X', 'X'], use: [], component: 'cargoGear', external: true },
    { id: 'sensorsPort', kind: 'sensorRack', deck: 2, x: 11, y: 2, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'noseGear', kind: 'gearWell', deck: 2, x: 13, y: 2, shape: ['X'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'landingGear' },
    { id: 'sensorsStar', kind: 'sensorRack', deck: 2, x: 14, y: 2, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }], component: 'sensors' },
    { id: 'suits', kind: 'suits', deck: 2, x: 6, y: 5, shape: ['XXX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'lock', kind: 'lock', deck: 2, x: 7, y: 8, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'storesFwd', kind: 'racks', deck: 2, x: 14, y: 5, shape: ['XXXXXX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'storesPort', kind: 'racks', deck: 2, x: 14, y: 7, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'storesStar', kind: 'racks', deck: 2, x: 18, y: 7, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'hatchPort', kind: 'hatch', deck: 2, x: 4, y: 12, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'hatch', kind: 'hatch', deck: 2, x: 22, y: 12, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }], component: 'cargoGear' },
    { id: 'tiedownsPort', kind: 'tiedown', deck: 2, x: 4, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'tiedowns', kind: 'tiedown', deck: 2, x: 22, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 2, x: 4, y: 18, shape: ['XX', 'XX', 'XX', 'XX'], use: [{ x: 2, y: 0, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 2, x: 21, y: 18, shape: ['XX', 'XX'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'reactorPort', kind: 'reactor', deck: 2, x: 4, y: 23, shape: ['XXX', 'XXX'], use: [{ x: 3, y: 0, facing: 'w' }, { x: 1, y: 2, facing: 'n' }], component: 'reactor' },
    { id: 'engine', kind: 'board', deck: 2, x: 9, y: 23, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'power' },
    { id: 'drive', kind: 'drive', deck: 2, x: 14, y: 24, shape: ['XXXX', 'XXXX', 'XXXX', 'XXXX'], use: [{ x: 1, y: -1, facing: 's' }, { x: -1, y: 1, facing: 'e' }, { x: 4, y: 0, facing: 'w' }, { x: 4, y: 1, facing: 'w' }], component: 'drive' },
    { id: 'reactorStar', kind: 'reactor', deck: 2, x: 20, y: 23, shape: ['XXX', 'XXX'], use: [{ x: -1, y: 0, facing: 'e' }, { x: 1, y: 2, facing: 'n' }], component: 'reactor' },
    { id: 'heatShield', kind: 'heatShield', deck: 2, x: 11, y: 0, shape: ['XXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 2, x: 7, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 2, x: 19, y: 3, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 2, x: 2, y: 5, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 2, x: 22, y: 5, shape: ['XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'collar', kind: 'collar', deck: 2, x: 4, y: 8, shape: ['X'], use: [], component: 'dockingCollar', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 2, x: 0, y: 10, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 2, x: 25, y: 10, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftMidPort', kind: 'liftEngine', deck: 2, x: 0, y: 16, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftMidStar', kind: 'liftEngine', deck: 2, x: 25, y: 16, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'finPort', kind: 'elevon', deck: 2, x: 1, y: 18, shape: ['.X', 'XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'finStar', kind: 'elevon', deck: 2, x: 24, y: 18, shape: ['X.', 'XX', 'XX'], use: [], component: 'airframe', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 2, x: 0, y: 20, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 2, x: 26, y: 20, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 2, x: 0, y: 24, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 2, x: 25, y: 24, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'bell1', kind: 'bell', deck: 2, x: 14, y: 28, shape: ['X'], use: [], component: 'drive', external: true },
    { id: 'bell2', kind: 'bell', deck: 2, x: 15, y: 28, shape: ['X'], use: [], component: 'drive', external: true },
    { id: 'bell3', kind: 'bell', deck: 2, x: 16, y: 28, shape: ['X'], use: [], component: 'drive', external: true },
    { id: 'bell4', kind: 'bell', deck: 2, x: 17, y: 28, shape: ['X'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 9, y: 7 },
};
