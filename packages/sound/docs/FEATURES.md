# Features

What's built in `@html-games/sound`, by part. See [../CLAUDE.md](../CLAUDE.md) for the rules and [TODO.md](TODO.md) for what's next. Tag line: step · commit or `uncommitted` · tests.

## Contents
1. [The package](#1-the-package)
2. [WAV](#2-wav)
3. [Measuring a sound](#3-measuring-a-sound)
4. [Seeded randomness](#4-seeded-randomness)
5. [Stepping an offline render](#5-stepping-an-offline-render)
6. [Benchmark](#6-benchmark)
7. [Node tools](#7-node-tools)
8. [Noise](#8-noise)
9. [Impulses](#9-impulses)
10. [Placement](#10-placement)
11. [The master chain and the mix's layers](#11-the-master-chain-and-the-mixs-layers)
12. [Scheduling](#12-scheduling)
13. [A live context's life](#13-a-live-contexts-life)

## 1. The package
`step 1` · `uncommitted` · n/a

A workspace at `packages/sound`, named `@html-games/sound` (root `package.json` workspaces: `games/*`, `packages/*`). Each game lists it in `devDependencies` (`"*"`: npm links the folder); Vite bundles what a game imports, so no game gains a third-party runtime dependency.
- Two entry points (`exports`): `@html-games/sound` → `src/index.ts` (what a page loads), `@html-games/sound/tools` → `scripts/tools.mjs` (Node).
- The source is consumed as TypeScript, not built. A game's `tsc` type-checks what it imports under the game's own options, so Behemoth's `tsconfig.json` has `allowImportingTsExtensions`.
- The root `build` runs `--if-present`: the package has no build. `scripts/build-site.mjs` reads `games/` only.
- **Gotcha:** Node refuses to strip types from files under `node_modules`, but the workspace link resolves to the real path under `packages/`, so `scripts/*.mjs` importing `../src/*.ts` works (checked on Node 26; CI doesn't run the scripts).

## 2. WAV
`step 1` · `uncommitted` · `tests/wav.test.ts` (7)

`src/wav.ts`: `encodeWav(channels, rate)` (16-bit PCM), `decodeWav(bytes)` → `Pcm { channels, rate }`, `mono(pcm)`, `toBase64(bytes)`. Replaces the two encoders in the games (Behemoth's `render.ts`, Snowline's `listenHook.ts`) and the reader in Snowline's `soundstats.mjs`.
- Written at 32767 to full scale and truncated, read at 32768, exactly as the games' own did: old and new files and numbers compare.
- `decodeWav` skips chunks it doesn't know (ffmpeg writes a `LIST` before the data) and reads a `Buffer` slice correctly (it honors `byteOffset`).
- **Gotcha:** a `NaN` sample is written as 0. Check a render for `NaN` on the float data in the page (`flaws`), not on the file.

## 3. Measuring a sound
`step 1` · `uncommitted` · `tests/stats.test.ts` (16)

`src/stats.ts`, pure:
- `soundStats(pcm)` → `rms`, `peak` (dB, of the channels mixed to one), `correlation` (the two sides; null for mono), and per octave band from 125 Hz to 8 kHz: `level`, `swell` (the spread of quarter-second frames: how far it moves over seconds), `events` (how far loud 6 ms frames stand above the usual: about 5 for steady noise). From Snowline's `soundstats.mjs`, numbers unchanged. `summaryLine`, `statLines` print them.
- `correlation(left, right, from?, to?)`: 1 a point, 0 unrelated, below 0 cancels in mono. Behemoth's reviews found "nearly mono" (0.95–1.0) and "anti-correlated strings" (−0.12) with this measure by hand.
- `rmsDb(channels, from?, to?)`: a window's level, every channel together (Behemoth's audibility report uses it).
- `slice(pcm, from, to)`: a stretch by seconds; `soundStats(slice(pcm, t, t + 0.1))` is a sound's attack.
- `flaws(channels)` → `{ nan, clipped }`.
- `difference(a, b)` and `same(d)`: two renders sample by sample (how many differ, the first, the largest, the difference's level beside the sound's own). `same`: nothing differs by more than 2.5 steps of a 16-bit file.
- **Gotcha:** the bands are gentle (a second-order band-pass, Q 1.41): a pure tone reads 14.6 dB down two octaves away. Compare bands with each other and with a real recording measured the same way, not with a spectrum analyser.
- **Gotcha:** a sound shorter than a frame has no swell or events: they read 0, not `NaN`.

## 4. Seeded randomness
`step 1` · `uncommitted` · `tests/random.test.ts` (8)

`src/random.ts`: `seeded(seed)` (mulberry32, the generator Behemoth's scripted battle already used; pinned by a test) and `dice()`: a function that rolls `Math.random` until `use(source)` swaps in another, with `during(source, fn)` for the length of one synchronous call.
- **In the games:** Behemoth `src/audio/random.ts` and Snowline `src/platform/synth.ts` each export one `random = dice()`, and every roll in their sound code goes through it (57 `Math.random()` calls replaced). In play nothing is seeded: the sound is as varied as before.
- **Renders are seeded.** Behemoth: `repeatable()` in `music/render.ts` seeds each render from its start. Snowline: `Sound.render` gives the render's own `Sound` a seeded run and rolls it only while that render's code runs (`during`), because the game is playing in the same page and shares the dice.
- **Measured (2026-11-29):** two renders of the same code are the same sound. Behemoth's whole sound-effects audition (289 s): 2,922 of 25.5 million samples differ, each by one 16-bit step. Snowline, four scenes of 16 s: one byte-identical, the others 12 to 104 samples of 1.4 million one step apart. That last step is rounding inside the browser's audio engine, not the games' code.
- **Gotcha:** `during` covers only what runs before `fn` returns. Code that goes on after an `await` or in a `.then` needs its own `during` (Snowline's `Sound.start` wraps the part that runs once the recordings are decoded).
- **Gotcha:** anything that orders itself by which promise finished first breaks a seeded render. Snowline's `Samples.load` pushed each recording as it was decoded, so "variant 2" was a different file from run to run; it now keeps the files' order.

## 5. Stepping an offline render
`step 1` · `uncommitted` · `tests/offline.test.ts` (8)

`src/offline.ts`: `pauseAt(ctx, seconds, fn, watch?)` pauses an `OfflineAudioContext` render on the next render quantum (128 frames) to run `fn`, then resumes; `everyStep(ctx, every, fn(t, dt), { from, watch })` does it through the whole render. Replaces four hand-written suspend/resume loops (three in Behemoth's `render.ts`, one in Snowline's `Sound.render`).
- Everything asked for on one quantum shares one pause, in the order asked (a browser rejects a second `suspend` at the same frame).
- If `fn` throws, the render still resumes, and the error surfaces as a page error. Before, a throwing step left the render paused forever and the script hung.
- A `Stopwatch` (`stopwatch()`) counts the milliseconds spent in `fn` and the pauses, for the benchmark.
- **Gotcha:** a time worked out from a frame (`frame / rate`) can come back a hair over it; `quantumFrame` allows for that, or the pause would land a quantum late.
- **Gotcha:** `everyStep` stops a step short of the end, as Behemoth's loops did. Snowline's used to step right to the end: its renders now get no update in the last 35 ms.

## 6. Benchmark
`step 1` · `uncommitted` · `tests/bench.test.ts` (6)

`src/bench.ts`: `bench(name, seconds, make, { runs })` renders a staged scene offline several times and times it; `summarize` reports the middle run as the audio thread's share of one core (`dsp`) and the main thread's milliseconds per second of sound (`control`), plus `setupMs` (building the graph before any sound: the first click's hitch). `pauseCost()` measures what one pause of a render costs by itself, on an empty render, so it can be taken off. `benchLines` prints the table.
- **In the games:** `npm run bench:sound` in each (Behemoth `src/audio/soundBench.ts` + `scripts/bench-sound.mjs`; Snowline `__snowlineSoundBench` in `src/platform/listenHook.ts` + `scripts/bench-sound.mjs`). Each writes `renders/bench-sound.txt`. The first numbers are in [TODO.md](TODO.md).
- A render is a fair measure only if it is stepped as the game steps it, with sounds scheduled just ahead (Behemoth's notes: a whole piece scheduled up front took four times as long).
- **Gotcha:** the split is by where the work happens in the render: `control` is the time inside the step callbacks (building nodes, moving parameters), everything else is `dsp`. Live, `control` lands on the main thread and `dsp` on the audio thread.
- **Gotcha:** it is one machine's numbers on one core. Compare rows with each other and with the last run, and run it with nothing else busy.

## 7. Node tools
`step 1` · `uncommitted` · n/a (run by hand)

`scripts/`, imported as `@html-games/sound/tools`:
- `browser.mjs`: `openBrowser({ width, height, args, name })` (headless Chromium over the DevTools protocol; Playwright's cached shell or `CHROME_HEADLESS`), `findShell`, `sleep`. From Snowline's `scripts/browser.mjs`, which is now a wrapper that adds `clearNotes`; Behemoth's `render-music.mjs` had its own copy.
- `tools.mjs`: `serve(root)` (a Vite dev server on a game), `spectrogram(file)` (ffmpeg, if installed), `describeWav(bytes)`, and `reportBench(root, game, runs, results)` (prints a benchmark's table and keeps it in the game's `renders/bench-sound.txt`). Only what needs Node is here: a script imports the pure functions (`decodeWav`, `soundStats`, `benchLines`...) from `@html-games/sound`, as a page does.
- `stats.mjs` and `compare.mjs`: the two commands (see [../CLAUDE.md](../CLAUDE.md)).
- **Gotcha:** what `evaluate` returns comes back as one message; a long render's bytes are too big for it and the call never returns. Keep renders in the page and fetch them one at a time.
- **Gotcha:** Behemoth's `scripts/playtest.mjs` still launches its own browser (it needs WebGL flags). Not sound; left alone.

## 8. Noise
`step 2` · `uncommitted` · `tests/noise.test.ts` (6)

`src/noise.ts`: `fillNoise(colour, random, out, over?)` (white, pink by Paul Kellet's filter, brown; one roll a sample), `foldLoop(d, over)` (the run past the end fades out over the start fading in), `noiseBuffer(ctx, colour, { seconds, channels, fold, random })`. Replaces three copies of the same generators (Behemoth's `bank` and its music engine's noise, Snowline's `noiseBuffers`).
- Each game still asks for what it had: Behemoth one channel, 2 s, no fold; Snowline two channels, 5, 7, and 9 s, 2,048 samples folded. The tests hold the games' original loops as fixtures and require the same samples.
- **Not unified on purpose.** Snowline's long folded stereo loops are the better ones for anything held (its first 4 s loops could be heard coming round), and Behemoth's held sounds (weather, the holds, the engine's rumble) still loop 2 s of mono. Moving them over changes the samples, so it needs the user's ear: listed in TODO.
- Behemoth's `crackle` and Snowline's textures (bubbles, drops) are still in the games.

## 9. Impulses
`step 2` · `uncommitted` · `tests/impulse.test.ts` (3)

`src/impulse.ts`: `bandedTail(d, rate, spec, random)` fills one channel of an impulse response with noise in three bands, each falling 60 dB over its own time, after a pre-delay and a fade-in. It is the shared core of Behemoth's outdoor reverb (`outdoorImpulse` in `synth.ts`) and its music's hall (`hall` in `music/engine.ts`), which were the same loop with different numbers; each still adds its own early reflections after it. Exact: the tests hold both originals as fixtures.
- **Gotcha:** the bands are split by one-pole filters, so the slow low band leaks upward: at 8 kHz the tail falls about 35 dB in a second where the high band alone would fall 120.
- Not on it: Behemoth's cab (a box with its own resonances) and Snowline's valley (noise that darkens as it goes). Putting the valley on the banded tail would be a change in the sound.

## 10. Placement
`step 2` · `uncommitted` · `tests/place.test.ts` (7)

`src/place.ts`: `channel(ctx, out, { level?, cutoff?, q?, pan, sends?, wide? })` → a level, a distance low-pass, and a pan into a bus, with a gain for each send (taken after the pan, or before it with `beforePan`) and an optional second way in that skips the pan (`wide`). Only the stages asked for are made. `move({ level, cutoff, pan }, tc)` eases it somewhere else; `release()` disconnects what it made.
- **In the games:** Behemoth's `channel()` in `synth.ts` (all five stages, sends to the reverb, the echoes, and the cab) and Snowline's `dest`, `placed`, and `Layer` in `platform/synth.ts`.
- **Gotcha:** only release a channel whose own sound has ended, and hold anything with a tail that many channels feed at two channels (see CLAUDE.md, and Behemoth's `letGoCheck`).
- **Gotcha:** `move` does not touch the sends: how much goes to a reverb at a given distance is the game's to say. Behemoth's cab send is still set once, when a channel is made.

## 11. The master chain and the mix's layers
`step 2` · `uncommitted` · `tests/mix.test.ts` (5)

`src/mix.ts`: `master(ctx, to, { level, trim, limiter })` (a level, a limiter, a trim; `fade(level, tc)`) and `bus(ctx, { to, reverb, level })` (a layer of the mix: what goes straight out and what goes to the reverb follow one volume; `set(level, tc)`).
- **In the games:** Behemoth's battle bus (`Synth`: the level is its pause fade, the trim 0.9) and Snowline's master and its four layers (`Sound.start`).
- Still in the games: where the volumes are kept (Snowline's settings, Behemoth's mute), Snowline's tone on the way out (the snow low-pass and the high shelf), and the music engine's own chain.

## 12. Scheduling
`step 2` · `uncommitted` · `tests/schedule.test.ts` (6)

`src/schedule.ts`: `Every(random, ahead = 0.12)`: things at intervals (drips, crackles, calls), topped up from the frame loop and scheduled on the audio clock a little ahead. From Snowline's `ambience.ts`, where nine of them now come from here.
- After half a second with nothing scheduled (a hidden tab), it starts afresh and doesn't cram in what was missed. At most 40 at once, none closer than 4 ms.
- Not yet on it: Behemoth's music player (a 50 ms timer that plans a bar 0.3 s ahead) and the two places its renders plan bars by hand. With the music, in step 5.

## 13. A live context's life
`step 2` · `uncommitted` · `tests/life.test.ts` (5) · `playtest: pending` (Snowline)

`src/life.ts`: `quietWhenHidden(ctx)` suspends a live context while the page is hidden and resumes it when it's seen again (only if it was the one that stopped it). Snowline's `Sound.start` uses it; Phaser already does the same for Behemoth.
- Why: a running context costs what its graph costs whether or not anyone is listening (about 13% of a core for Snowline), and a hidden page's game has stopped. Before, the last moment's sound played on in a background tab.
- Checked in headless Chromium (2026-11-29): running, then suspended with its clock stopped while hidden, then running again; no page errors.
