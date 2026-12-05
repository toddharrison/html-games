// Run before every test file. `DEADHEAD_CHECK_GAMES=1 npm test` makes every game again that would have been a
// copy of one already made (sim/newGame.ts `gameCache`) and fails where the two differ: a test that changes a
// table of numbers before making a game must call `forgetGames()`.

import { gameCache } from '../src/sim/newGame.ts';

gameCache.check = process.env.DEADHEAD_CHECK_GAMES === '1';
