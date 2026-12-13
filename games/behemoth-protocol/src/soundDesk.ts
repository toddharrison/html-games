import { openDesk } from '@html-games/sound/desk';
import { DESK } from './audio/desk';

// The sound desk's page (sound.html; FEATURES §13 "The sound desk"): the game's music on the sound
// package's desk, for working on it with it playing. Apart from the game: no Phaser, no battle.
// `desk` in the browser's console is the desk itself, for looking at what it holds.
Object.assign(window, { desk: openDesk(document.body, DESK) });
