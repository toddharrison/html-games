// The Dray (SPEC 8.9): a two-deck hauler, 38 m, six berths, a 60 t hold. Drawn bow up: deck 0 is the upper
// deck (bridge, cabins, galley, life support), deck 1 the lower (workshop, airlock, hold, engine room).
// Two ladders join them: forward in the corridor, aft by the plant room and the engine room.

import type { DeckPlanData } from './format.ts';

export const DRAY: DeckPlanData = {
  id: 'dray',
  decks: [
    {
      id: 'upper',
      rows: [
        '               ', //  0
        '      ###      ', //  1
        '     ##.##     ', //  2
        '    ##...##    ', //  3
        '   ##.....##   ', //  4
        '   #.......#   ', //  5
        '  ##.......##  ', //  6
        '  #.........#  ', //  7
        '  #.........#  ', //  8
        ' ######+###### ', //  9
        ' #....#.#....# ', // 10
        ' #....#.#....# ', // 11
        ' #....+.+....# ', // 12
        ' #....#.#....# ', // 13
        ' ######.###### ', // 14
        ' #....#.#....# ', // 15
        ' #....+.+....# ', // 16
        ' #....#.#....# ', // 17
        ' #....#H#....# ', // 18
        ' ######+###### ', // 19
        ' #...........# ', // 20
        ' #...........# ', // 21
        ' #...........# ', // 22
        ' #...........# ', // 23
        ' #...........# ', // 24
        ' ######+###### ', // 25
        ' #...........# ', // 26
        ' #...........# ', // 27
        ' #...........# ', // 28
        ' #...........# ', // 29
        ' #.H.........# ', // 30
        ' ##.........## ', // 31
        '  #.........#  ', // 32
        '  ###########  ', // 33
        '               ', // 34
        '               ', // 35
        '               ', // 36
        '               ', // 37
      ],
    },
    {
      id: 'lower',
      rows: [
        '               ', //  0
        '               ', //  1
        '               ', //  2
        '               ', //  3
        '               ', //  4
        '               ', //  5
        '               ', //  6
        '               ', //  7
        '               ', //  8
        ' ############# ', //  9
        ' #....#.#....# ', // 10
        ' #....#.#....O ', // 11
        ' #....#.+....# ', // 12
        ' #....#.#....# ', // 13
        ' #....+.###### ', // 14
        ' #....#.#....# ', // 15
        ' #....#.+....# ', // 16
        ' #....#.#....# ', // 17
        ' #....#H#....# ', // 18
        ' ######+###### ', // 19
        ' #...........# ', // 20
        ' #...........# ', // 21
        ' #...........# ', // 22
        ' #...........O ', // 23
        ' #...........O ', // 24
        ' #...........# ', // 25
        ' #...........# ', // 26
        ' #...........# ', // 27
        ' ######+###### ', // 28
        ' #...........# ', // 29
        ' #.H.........# ', // 30
        ' #...........# ', // 31
        ' #...........# ', // 32
        ' ##.........## ', // 33
        '  #.........#  ', // 34
        '  #.........#  ', // 35
        '  ###########  ', // 36
        '               ', // 37
      ],
    },
  ],
  rooms: [
    { id: 'bridge', kind: 'bridge', deck: 0, x: 3, y: 2, w: 9, h: 7 },
    { id: 'fwdCorridor', kind: 'corridor', deck: 0, x: 7, y: 10, w: 1, h: 9 },
    { id: 'cabin', kind: 'cabin', deck: 0, x: 2, y: 10, w: 4, h: 4 },
    { id: 'medbay', kind: 'medbay', deck: 0, x: 9, y: 10, w: 4, h: 4 },
    { id: 'portQuarters', kind: 'quarters', deck: 0, x: 2, y: 15, w: 4, h: 4 },
    { id: 'starQuarters', kind: 'quarters', deck: 0, x: 9, y: 15, w: 4, h: 4 },
    { id: 'galley', kind: 'galley', deck: 0, x: 2, y: 20, w: 11, h: 5 },
    { id: 'plant', kind: 'plant', deck: 0, x: 2, y: 26, w: 11, h: 7 },
    { id: 'workshop', kind: 'workshop', deck: 1, x: 2, y: 10, w: 4, h: 9 },
    { id: 'lowCorridor', kind: 'corridor', deck: 1, x: 7, y: 10, w: 1, h: 9 },
    { id: 'airlock', kind: 'airlock', deck: 1, x: 9, y: 10, w: 4, h: 4 },
    { id: 'stores', kind: 'stores', deck: 1, x: 9, y: 15, w: 4, h: 4 },
    { id: 'hold', kind: 'hold', deck: 1, x: 2, y: 20, w: 11, h: 8 },
    { id: 'engineRoom', kind: 'engine', deck: 1, x: 2, y: 29, w: 11, h: 7 },
  ],
  stations: [
    { id: 'helm', kind: 'helm', deck: 0, x: 7, y: 3, facing: 'n' },
    { id: 'console', kind: 'console', deck: 0, x: 10, y: 8, facing: 'e' },
    { id: 'desk', kind: 'desk', deck: 0, x: 2, y: 11, facing: 'w' },
    { id: 'berth1', kind: 'berth', deck: 0, x: 2, y: 13, facing: 'w' },
    { id: 'cot', kind: 'cot', deck: 0, x: 12, y: 11, facing: 'e' },
    { id: 'berth2', kind: 'berth', deck: 0, x: 2, y: 15, facing: 'w' },
    { id: 'berth3', kind: 'berth', deck: 0, x: 2, y: 16, facing: 'w' },
    { id: 'berth4', kind: 'berth', deck: 0, x: 2, y: 17, facing: 'w' },
    { id: 'berth5', kind: 'berth', deck: 0, x: 12, y: 15, facing: 'e' },
    { id: 'berth6', kind: 'berth', deck: 0, x: 12, y: 17, facing: 'e' },
    { id: 'stove', kind: 'stove', deck: 0, x: 2, y: 22, facing: 'w' },
    { id: 'bench', kind: 'bench', deck: 1, x: 2, y: 11, facing: 'w' },
    { id: 'lock', kind: 'lock', deck: 1, x: 12, y: 12, facing: 'e' },
    { id: 'tiedowns', kind: 'tiedown', deck: 1, x: 2, y: 22, facing: 'w' },
    { id: 'hatch', kind: 'hatch', deck: 1, x: 12, y: 23, facing: 'e' },
    { id: 'engine', kind: 'engine', deck: 1, x: 2, y: 32, facing: 'w' },
  ],
  components: [
    { id: 'helm', at: { deck: 0, x: 7, y: 2, w: 1, h: 1 }, work: { deck: 0, x: 7, y: 3, facing: 'n' } },
    { id: 'sensors', at: { deck: 0, x: 11, y: 7, w: 1, h: 1 }, work: { deck: 0, x: 10, y: 7, facing: 'e' } },
    { id: 'comms', at: { deck: 0, x: 11, y: 8, w: 1, h: 1 }, work: { deck: 0, x: 10, y: 8, facing: 'e' } },
    { id: 'lifeSupport', at: { deck: 0, x: 10, y: 26, w: 3, h: 3 }, work: { deck: 0, x: 9, y: 27, facing: 'e' } },
    { id: 'cargoGear', at: { deck: 1, x: 2, y: 26, w: 2, h: 2 }, work: { deck: 1, x: 4, y: 26, facing: 'w' } },
    { id: 'reactor', at: { deck: 1, x: 10, y: 29, w: 3, h: 2 }, work: { deck: 1, x: 11, y: 31, facing: 'n' } },
    { id: 'drive', at: { deck: 1, x: 5, y: 33, w: 5, h: 3 }, work: { deck: 1, x: 7, y: 32, facing: 's' } },
    { id: 'hull', at: null, work: null },
  ],
  start: { deck: 0, x: 4, y: 12 },
};
