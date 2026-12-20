// A nose that is nobody's (SPEC 12.8): drawn in the seventh round, for any head.
//
// How a part is written: `@html-games/faces` (its parts.ts). The characters: colours.ts.

import type { Part } from '@html-games/faces';
import { HEADS } from './heads.ts';

export const NOSE: Record<string, Part> = {
  // A small button nose, a little turned up: three rows where the others are four to six, and six wide at the
  // nostrils where they are ten. The bridge dips above it (the row over it lays the head's own lit bridge level), so
  // the tip is a round light of its own with nothing leading down to it; under the tip the nostrils show, as they
  // do on a nose that turns up, with its underside in shade between them. Its swell is the tip, standing off the
  // face a row above the nostrils; over it the head's own bridge is left as it is, low, and still over the cheeks.
  button: {
    fits: HEADS,
    shape: [{ slot: 'nose', at: [0, -3], rows: ['....33....', '...3223...', '..421124..', '..374473..'] }],
    swells: [{ slot: 'nose', at: [2, -2], rows: ['.2552.', '.3883.', '136631'] }],
  },
};
