// The Palfrey (SPEC 8.9.1), drawn 2026-12-06: a government's dispatch boat and official yacht, 21 x 29 m, six
// berths, one deck. She is a teardrop: a round bow, her full width at the shoulders just behind it, and a
// hull that narrows in steps to one large bell. The bow and its view are the passenger's: the stateroom, with
// a bed for two, a table, and a shelf. Behind it at the shoulders, the bridge to port, with no bow to look
// out of, and to starboard the captain's cabin and the mail room, where the government's own mail is locked
// up. Then the mess to port and the quarters to starboard; then the head and the medbay to port, the suit
// room and the airlock to starboard (the collar there); then the hold across her, with a hatch to port;
// then the engine room, one drive on the centreline. One passage runs from the stateroom's door to the hold.
// Outside: lift engines on the shoulders and beside the engine room, a radiator under each shoulder, fuel on
// the flanks, small fins at the stern.

import type { DeckPlanData } from './format.ts';

// The drawing, written by the ship builder from the data below (which is what counts). Glyphs: FIXTURE_GLYPH
// in format.ts; the roof surface is not drawn here, being derived.
// main (frame x from 0):
//  0        hhhhhhh
//  1       t#######t
//  2     s###lNNNl###a
//  3    b##.........##
//  4    ##p......TT..##
//  5    #######+#######
//  6  LL#.PP.P#.+.d.BB#LL
//  7  LL#.P..P#.#....l#LL
//  8    #.....+.#######
//  9    #E.II.#.+..lll#
// 10    #######+#######
// 11    r#CCSS#.#llNN#r
// 12    r#....+.+....#r
// 13    r#F.TT#.#l..N#r
// 14     ######+######
// 15    ff#W..+.#U#K#
// 16    ff#####.+.+.Ojj
// 17    ff#MMm+.#U#.#
// 18    ff#####+#####ff
// 19      #J.......R#ff
// 20      O.........#ff
// 21      #i........#ff
// 22     t#####+#####t
// 23     LL#G.....G#LL
// 24     LL#..DDD.Q#LL
// 25     vv#XXDDD.Y#vv
// 26   vvvv#XXDDD.V#vvvv
// 27   eeee#########eeee
// 28         uuuuu

export const PALFREY: DeckPlanData = {
  id: 'palfrey',
  decks: [
    {
      id: 'main',
      x: 0,
      y: 1,
      rows: [
        '       #######       ', //  1
        '     ###.....###     ', //  2
        '    ##.........##    ', //  3
        '   ##...........##   ', //  4
        '   #######+#######   ', //  5
        '   #.....#.+.....#   ', //  6
        '   #.....#.#.....#   ', //  7
        '   #.....+.#######   ', //  8
        '   #.....#.+.....#   ', //  9
        '   #######+#######   ', // 10
        '    #....#.#....#    ', // 11
        '    #....+.+....#    ', // 12
        '    #....#.#....#    ', // 13
        '    ######+######    ', // 14
        '     #...+.#.#.#     ', // 15
        '     #####.+.+.O     ', // 16
        '     #...+.#.#.#     ', // 17
        '     #####+#####     ', // 18
        '     #.........#     ', // 19
        '     O.........#     ', // 20
        '     #.........#     ', // 21
        '     #####+#####     ', // 22
        '      #.......#      ', // 23
        '      #.......#      ', // 24
        '      #.......#      ', // 25
        '      #.......#      ', // 26
        '      #########      ', // 27
      ],
    },
  ],
  rooms: [
    { id: 'stateroom', kind: 'stateroom', deck: 0, x: 5, y: 2, w: 11, h: 3 },
    { id: 'bridge', kind: 'bridge', deck: 0, x: 4, y: 6, w: 5, h: 4 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 12, y: 6, w: 5, h: 2 },
    { id: 'mailRoom', kind: 'mailRoom', deck: 0, x: 12, y: 9, w: 5, h: 1 },
    { id: 'corridor', kind: 'corridor', deck: 0, x: 10, y: 6, w: 1, h: 12 },
    { id: 'mess', kind: 'mess', deck: 0, x: 5, y: 11, w: 4, h: 3 },
    { id: 'quarters', kind: 'quarters', deck: 0, x: 12, y: 11, w: 4, h: 3 },
    { id: 'head', kind: 'head', deck: 0, x: 6, y: 15, w: 3, h: 1 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 6, y: 17, w: 3, h: 1 },
    { id: 'suitRoom', kind: 'suitRoom', deck: 0, x: 12, y: 15, w: 1, h: 3 },
    { id: 'airlock', kind: 'airlock', deck: 0, x: 14, y: 15, w: 1, h: 3 },
    { id: 'hold', kind: 'hold', deck: 0, x: 6, y: 19, w: 9, h: 3 },
    { id: 'engineRoom', kind: 'engine', deck: 0, x: 7, y: 23, w: 7, h: 4 },
  ],
  fixtures: [
    { id: 'helm', kind: 'helm', deck: 0, x: 5, y: 6, shape: ['XX', 'o.'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'helm' },
    { id: 'console', kind: 'console', deck: 0, x: 8, y: 6, shape: ['X', 'o'], use: [{ x: 0, y: 1, facing: 'n' }], component: 'comms' },
    { id: 'breakers', kind: 'breakers', deck: 0, x: 4, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'power' },
    { id: 'sensors', kind: 'sensorRack', deck: 0, x: 6, y: 9, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }], component: 'sensors' },
    { id: 'captainBed', kind: 'bed', deck: 0, x: 15, y: 6, shape: ['XX'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'desk', kind: 'desk', deck: 0, x: 13, y: 6, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'cabinLocker', kind: 'locker', deck: 0, x: 16, y: 7, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'mailLockerPort', kind: 'locker', deck: 0, x: 14, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'mailLockerMid', kind: 'locker', deck: 0, x: 15, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'mailLockerStar', kind: 'locker', deck: 0, x: 16, y: 9, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'counter', kind: 'counter', deck: 0, x: 5, y: 11, shape: ['XX'], use: [{ x: 0, y: 1, facing: 'n' }] },
    { id: 'stove', kind: 'stove', deck: 0, x: 7, y: 11, shape: ['XX'], use: [{ x: 1, y: 1, facing: 'n' }] },
    { id: 'coldStore', kind: 'coldStore', deck: 0, x: 5, y: 13, shape: ['X'], use: [{ x: 0, y: -1, facing: 's' }] },
    { id: 'table', kind: 'table', deck: 0, x: 7, y: 13, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }] },
    { id: 'lockerPort', kind: 'locker', deck: 0, x: 12, y: 11, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'lockerMid', kind: 'locker', deck: 0, x: 13, y: 11, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'bunk', kind: 'bunk', deck: 0, x: 14, y: 11, shape: ['XX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'lockerStar', kind: 'locker', deck: 0, x: 12, y: 13, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'bunkAft', kind: 'bunk', deck: 0, x: 15, y: 13, shape: ['X'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'head', kind: 'head', deck: 0, x: 6, y: 15, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'cot', kind: 'cot', deck: 0, x: 6, y: 17, shape: ['XX'], use: [{ x: 2, y: 0, facing: 'w' }, { x: 1, y: 0, facing: 'e' }] },
    { id: 'medCabinet', kind: 'medCabinet', deck: 0, x: 8, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'suitsFwd', kind: 'suits', deck: 0, x: 12, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'suitsAft', kind: 'suits', deck: 0, x: 12, y: 17, shape: ['o'], use: [{ x: 0, y: 0, facing: 's' }] },
    { id: 'lock', kind: 'lock', deck: 0, x: 14, y: 15, shape: ['o'], use: [{ x: 0, y: 0, facing: 'e' }] },
    { id: 'hatch', kind: 'hatch', deck: 0, x: 6, y: 19, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }], component: 'cargoGear' },
    { id: 'tiedowns', kind: 'tiedown', deck: 0, x: 6, y: 21, shape: ['o'], use: [{ x: 0, y: 0, facing: 'w' }] },
    { id: 'racks', kind: 'racks', deck: 0, x: 14, y: 19, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }] },
    { id: 'gearPort', kind: 'gearWell', deck: 0, x: 7, y: 23, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }], component: 'landingGear' },
    { id: 'gearStar', kind: 'gearWell', deck: 0, x: 13, y: 23, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'landingGear' },
    { id: 'reactor', kind: 'reactor', deck: 0, x: 7, y: 25, shape: ['XX', 'XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }], component: 'reactor' },
    { id: 'drive', kind: 'drive', deck: 0, x: 9, y: 24, shape: ['XXX', 'XXX', 'XXX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 2, y: -1, facing: 's' }], component: 'drive' },
    { id: 'engine', kind: 'board', deck: 0, x: 13, y: 24, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'power' },
    { id: 'scrubbers', kind: 'scrubber', deck: 0, x: 13, y: 25, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'lifeSupport' },
    { id: 'waterTanks', kind: 'waterTank', deck: 0, x: 13, y: 26, shape: ['X'], use: [{ x: -1, y: 0, facing: 'e' }], component: 'lifeSupport' },
    { id: 'stateBed', kind: 'bunk', deck: 0, x: 9, y: 2, shape: ['XXX'], use: [{ x: 0, y: 0, facing: 'w' }, { x: 2, y: 0, facing: 'e' }] },
    { id: 'stateLockerPort', kind: 'locker', deck: 0, x: 8, y: 2, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'stateLockerStar', kind: 'locker', deck: 0, x: 12, y: 2, shape: ['o'], use: [{ x: 0, y: 0, facing: 'n' }] },
    { id: 'stateShelf', kind: 'shelf', deck: 0, x: 5, y: 4, shape: ['X'], use: [{ x: 1, y: 0, facing: 'w' }] },
    { id: 'stateTable', kind: 'table', deck: 0, x: 12, y: 4, shape: ['XX'], use: [{ x: 0, y: -1, facing: 's' }, { x: 1, y: -1, facing: 's' }, { x: -1, y: 0, facing: 'e' }] },
    { id: 'heatShield', kind: 'heatShield', deck: 0, x: 7, y: 0, shape: ['XXXXXXX'], use: [], component: 'heatShield', external: true },
    { id: 'thrusterNosePort', kind: 'thruster', deck: 0, x: 6, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterNoseStar', kind: 'thruster', deck: 0, x: 14, y: 1, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'sensorMast', kind: 'sensorMast', deck: 0, x: 4, y: 2, shape: ['X'], use: [], component: 'sensors', external: true },
    { id: 'commsMast', kind: 'commsMast', deck: 0, x: 16, y: 2, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'beacon', kind: 'beacon', deck: 0, x: 3, y: 3, shape: ['X'], use: [], component: 'comms', external: true },
    { id: 'liftFwdPort', kind: 'liftEngine', deck: 0, x: 1, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftFwdStar', kind: 'liftEngine', deck: 0, x: 18, y: 6, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'radiatorPort', kind: 'radiator', deck: 0, x: 3, y: 11, shape: ['X', 'X', 'X'], use: [], component: 'cooling', external: true },
    { id: 'radiatorStar', kind: 'radiator', deck: 0, x: 17, y: 11, shape: ['X', 'X', 'X'], use: [], component: 'cooling', external: true },
    { id: 'tankPort', kind: 'fuelTank', deck: 0, x: 3, y: 15, shape: ['XX', 'XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'collar', kind: 'collar', deck: 0, x: 16, y: 16, shape: ['XX'], use: [], component: 'dockingCollar', external: true },
    { id: 'tankStar', kind: 'fuelTank', deck: 0, x: 16, y: 18, shape: ['XX', 'XX', 'XX', 'XX'], use: [], component: 'fuel', external: true },
    { id: 'thrusterAftPort', kind: 'thruster', deck: 0, x: 4, y: 22, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'thrusterAftStar', kind: 'thruster', deck: 0, x: 16, y: 22, shape: ['X'], use: [], component: 'thrusters', external: true },
    { id: 'liftAftPort', kind: 'liftEngine', deck: 0, x: 4, y: 23, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'liftAftStar', kind: 'liftEngine', deck: 0, x: 15, y: 23, shape: ['XX', 'XX'], use: [], component: 'liftEngines', external: true },
    { id: 'wingPort', kind: 'wing', deck: 0, x: 2, y: 25, shape: ['..XX', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'wingStar', kind: 'wing', deck: 0, x: 15, y: 25, shape: ['XX..', 'XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonPort', kind: 'elevon', deck: 0, x: 2, y: 27, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'elevonStar', kind: 'elevon', deck: 0, x: 15, y: 27, shape: ['XXXX'], use: [], component: 'airframe', external: true },
    { id: 'bell', kind: 'bell', deck: 0, x: 8, y: 28, shape: ['XXXXX'], use: [], component: 'drive', external: true },
  ],
  start: { deck: 0, x: 13, y: 7 },
};
