// Prints the interesting places in a valley as JSON: [{ name, x, y }] (src/tools/places.ts picks them).
//
//   node scripts/places.ts [seed]

import { dealRules } from '../src/sim/rules.ts';
import { generateWorld } from '../src/sim/worldgen/index.ts';
import { interestingPlaces } from '../src/tools/places.ts';

const seed = process.argv[2] ?? 'first-light';
console.log(JSON.stringify(interestingPlaces(generateWorld(seed, dealRules(seed)))));
