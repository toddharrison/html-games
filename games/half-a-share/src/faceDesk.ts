// The face desk's page (face-desk.html; SPEC 12.8, stage 2): the game's faces on the faces package's desk, for
// working on them by playing with every option directly. Apart from the game: no run, no state. `desk` in the
// browser's console is the desk itself (`FaceDesk`), for looking at what it holds.

import { openDesk } from '@html-games/faces/desk';
import { FACE_DESK } from './ui/desk.ts';

Object.assign(window, { desk: openDesk(document.body, FACE_DESK) });
