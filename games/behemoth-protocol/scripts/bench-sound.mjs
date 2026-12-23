// What the battle's sound costs to play (src/audio/soundBench.ts, packages/sound/src/bench.ts): the
// machine idling, the rotary guns firing without a break, and a scripted skirmish (its sound effects,
// its music, and both), each rendered offline in headless Chromium the way the battle scene plays it and
// timed. Per second of sound: the audio thread's work as a share of one core, and the main thread's in
// milliseconds. And what the 48-voice cap refused, and whether letting a voice go when its own sound
// has ended cuts anything still to be heard, and whether a baked note of each bakeable voice is the live one and the
// change from live to baked is clean (`bakeCheck`; exits 1 if either fails). Its last rows, `two threads: …`
// (`twoThreads`), are the skirmish and the last stand at each tier (44.1 kHz with the col legno baked; 32 kHz
// with every struck voice baked) as the effects alone, the music alone, and both: what each of two contexts
// would carry against the one thread that carries both today. (`npm run bench` is the autopilot's, with no sound.)
//
//   npm run bench:sound [-- --runs 3 --only "two rotary guns,the machine idling"]   -> prints a table; renders/bench-sound.txt
//   npm run bench:sound -- --only "two threads: the last stand at 32 kHz: effects,two threads: the last stand at 32 kHz: music,two threads: the last stand at 32 kHz: both"
//                                     -> one of the two-thread groups alone (a name holds no comma)
//   npm run bench:sound -- --music    -> where the music's cost goes, part by part; renders/bench-music.txt
//   npm run bench:sound -- --busiest [--runs 1]
//                                     -> the music at its busiest, before the composer's revisions and now:
//                                        the piece with the most notes at the top level and in the last
//                                        stand, with its recording; renders/bench-busiest.txt
//   npm run bench:sound -- --where [--runs 3] [--only "as played,kHz"]
//                                     -> where the busiest music's cost is now, voice by voice, and what a
//                                        context at 32 or 24 kHz, the col legno baked (a battle's default), each
//                                        further struck voice baked (`?bake=`), or a shorter hall would save; then
//                                        what each voice's bake costs for each piece (time, memory);
//                                        renders/bench-where.txt
//
// Read the rows against each other, and against the last run's: it's one machine's numbers, not a promise.

import { resolve } from 'node:path';
import { reportBench } from '@html-games/sound/tools';
import { openBrowser, serve } from '@html-games/tools';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const flag = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? fallback : args[i + 1];
};
const runs = Number(flag('runs', '3'));
const only = flag('only', '').split(',').filter(Boolean);

const server = await serve(root);
const b = await openBrowser({ name: 'behemoth' });
try {
  // Any same-origin page will do; this one doesn't boot the game.
  await b.goto(`${server.url}src/audio/soundBench.ts`);
  if (args.includes('--busiest')) {
    // The scores as they were are a test fixture, brought into the page beside the bench.
    const results = await b.evaluate(
      `Promise.all([import('/src/audio/soundBench.ts'), import('/tests/audio/fixtures/scores-before.ts')]).then(([m, f]) => m.busiest(f.SCORES_BEFORE, ${runs}))`,
    );
    reportBench(root, 'Behemoth Protocol music at its busiest', runs, results, [], 'bench-busiest.txt');
  } else if (args.includes('--where')) {
    const results = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.where(${runs}, ${JSON.stringify(only)}))`);
    const bakes = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.bakeCosts())`);
    reportBench(root, 'Behemoth Protocol music, where its cost is', runs, results, bakes, 'bench-where.txt');
  } else if (args.includes('--music')) {
    const results = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.musicParts(${runs}))`);
    reportBench(root, 'Behemoth Protocol music', runs, results, [], 'bench-music.txt');
  } else {
    const letGo = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.letGoCheck())`);
    const baked = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.bakeCheck())`);
    if (!letGo.ok || !baked.ok) process.exitCode = 1;
    const results = await b.evaluate(`import('/src/audio/soundBench.ts').then((m) => m.run(${runs}, ${JSON.stringify(only)}))`);
    reportBench(root, 'Behemoth Protocol', runs, results, [letGo.line, ...baked.lines]);
  }
  if (b.errors.length) {
    console.log(b.errors.join('\n'));
    process.exitCode = 1;
  }
} finally {
  await b.close();
  await server.close();
}
