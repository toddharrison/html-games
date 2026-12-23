// The picture desk (pictures.html; docs/features/01-previews-lab-and-desk.md "The picture desk"): the lit pictures on the
// light package's desk, beside the old ones, under a sun and a lamp moved by hand. A dev page only: the build
// leaves it out.
//
//   npm run desk:pictures
//
// Starts Vite on the game's folder and prints the page's address. Ctrl-C stops it.

import { resolve } from 'node:path';
import { serve } from '@html-games/sound/tools';

const game = await serve(resolve(import.meta.dirname, '..'));
console.log(`The picture desk: ${new URL('pictures.html', game.url)}`);
console.log('Ctrl-C stops it.');
