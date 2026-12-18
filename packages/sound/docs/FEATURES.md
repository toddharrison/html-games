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
14. [Held sounds, and resting](#14-held-sounds-and-resting)
15. [One-shots: the layered voice](#15-one-shots-the-layered-voice)
16. [The voice pool](#16-the-voice-pool)
17. [Variation and spacing](#17-variation-and-spacing)
18. [Music: scores as data](#18-music-scores-as-data)
19. [Music: the director](#19-music-the-director)
20. [Music: the engine, inserts, and what instruments are made of](#20-music-the-engine-inserts-and-what-instruments-are-made-of)
21. [Music: the player and its bar clock](#21-music-the-player-and-its-bar-clock)
22. [Music: MIDI export](#22-music-midi-export)
23. [Bandstand: the games' instruments as a DAW plugin](#23-bandstand-the-games-instruments-as-a-daw-plugin)
24. [Music: out to a DAW and back](#24-music-out-to-a-daw-and-back)
25. [The sound desk](#25-the-sound-desk)
26. [A zip archive, written and read](#26-a-zip-archive-written-and-read)

## 1. The package
`step 1` · `b6ede6c` · n/a

A workspace at `packages/sound`, named `@html-games/sound` (root `package.json` workspaces: `games/*`, `packages/*`). Each game lists it in `devDependencies` (`"*"`: npm links the folder); Vite bundles what a game imports, so no game gains a third-party runtime dependency.
- Three entry points (`exports`): `@html-games/sound` → `src/index.ts` (what a page loads), `@html-games/sound/music` → `src/music/index.ts` (music, §18–§22: its own entry because its names are common ones, `Layer`, `filter`, `osc`), `@html-games/sound/tools` → `scripts/tools.mjs` (Node).
- A fourth since: `@html-games/sound/desk` → `src/desk/index.ts` (the sound desk, §25: a page's worth of DOM, so nothing else imports it).
- The source is consumed as TypeScript, not built. A game's `tsc` type-checks what it imports under the game's own options, so Behemoth's `tsconfig.json` has `allowImportingTsExtensions`.
- The root `build` runs `--if-present`: the package has no build. `scripts/build-site.mjs` reads `games/` only.
- **Gotcha:** Node refuses to strip types from files under `node_modules`, but the workspace link resolves to the real path under `packages/`, so `scripts/*.mjs` importing `../src/*.ts` works (checked on Node 26; CI doesn't run the scripts).

## 2. WAV
`step 1` · `b6ede6c` · `tests/wav.test.ts` (7)

`src/wav.ts`: `encodeWav(channels, rate)` (16-bit PCM), `decodeWav(bytes)` → `Pcm { channels, rate }`, `mono(pcm)`, `toBase64(bytes)`. Replaces the two encoders in the games (Behemoth's `render.ts`, Snowline's `listenHook.ts`) and the reader in Snowline's `soundstats.mjs`.
- Written at 32767 to full scale and truncated, read at 32768, exactly as the games' own did: old and new files and numbers compare.
- `decodeWav` skips chunks it doesn't know (ffmpeg writes a `LIST` before the data) and reads a `Buffer` slice correctly (it honors `byteOffset`).
- **Gotcha:** a `NaN` sample is written as 0. Check a render for `NaN` on the float data in the page (`flaws`), not on the file.

## 3. Measuring a sound
`step 1` · `b6ede6c` · `tests/stats.test.ts` (16)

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
`step 1` · `b6ede6c` · `tests/random.test.ts` (8)

`src/random.ts`: `seeded(seed)` (mulberry32, the generator Behemoth's scripted battle already used; pinned by a test) and `dice()`: a function that rolls `Math.random` until `use(source)` swaps in another, with `during(source, fn)` for the length of one synchronous call.
- **In the games:** Behemoth `src/audio/random.ts` and Snowline `src/platform/synth.ts` each export one `random = dice()`, and every roll in their sound code goes through it (57 `Math.random()` calls replaced). In play nothing is seeded: the sound is as varied as before.
- **Renders are seeded.** Behemoth: `repeatable()` in `music/render.ts` seeds each render from its start. Snowline: `Sound.render` gives the render's own `Sound` a seeded run and rolls it only while that render's code runs (`during`), because the game is playing in the same page and shares the dice.
- **Measured (2026-11-29):** two renders of the same code are the same sound. Behemoth's whole sound-effects audition (289 s): 2,922 of 25.5 million samples differ, each by one 16-bit step. Snowline, four scenes of 16 s: one byte-identical, the others 12 to 104 samples of 1.4 million one step apart. That last step is rounding inside the browser's audio engine, not the games' code.
- **Gotcha:** `during` covers only what runs before `fn` returns. Code that goes on after an `await` or in a `.then` needs its own `during` (Snowline's `Sound.start` wraps the part that runs once the recordings are decoded).
- **Gotcha:** anything that orders itself by which promise finished first breaks a seeded render. Snowline's `Samples.load` pushed each recording as it was decoded, so "variant 2" was a different file from run to run; it now keeps the files' order.

## 5. Stepping an offline render
`step 1` · `b6ede6c` · `tests/offline.test.ts` (8)

`src/offline.ts`: `pauseAt(ctx, seconds, fn, watch?)` pauses an `OfflineAudioContext` render on the next render quantum (128 frames) to run `fn`, then resumes; `everyStep(ctx, every, fn(t, dt), { from, watch })` does it through the whole render. Replaces four hand-written suspend/resume loops (three in Behemoth's `render.ts`, one in Snowline's `Sound.render`).
- Everything asked for on one quantum shares one pause, in the order asked (a browser rejects a second `suspend` at the same frame).
- If `fn` throws, the render still resumes, and the error surfaces as a page error. Before, a throwing step left the render paused forever and the script hung.
- A `Stopwatch` (`stopwatch()`) counts the milliseconds spent in `fn` and the pauses, for the benchmark.
- **Gotcha:** a time worked out from a frame (`frame / rate`) can come back a hair over it; `quantumFrame` allows for that, or the pause would land a quantum late.
- **Gotcha:** `everyStep` stops a step short of the end, as Behemoth's loops did. Snowline's used to step right to the end: its renders now get no update in the last 35 ms.

## 6. Benchmark
`step 1` · `b6ede6c` · `tests/bench.test.ts` (6)

`src/bench.ts`: `bench(name, seconds, make, { runs })` renders a staged scene offline several times and times it; `summarize` reports the middle run as the audio thread's share of one core (`dsp`) and the main thread's milliseconds per second of sound (`control`), plus `setupMs` (building the graph before any sound: the first click's hitch). `pauseCost()` measures what one pause of a render costs by itself, on an empty render, so it can be taken off. `benchLines` prints the table.
- **The busiest tenth of a second** (`peak`, `peakShare`; `762df00`, 2026-12-07): the stopwatch keeps each stretch the render ran between pauses (`Stopwatch.chunks`, `ranFrom`), and the bench reports the audio thread's share over the busiest 0.1 s beside the average. A live context has to finish every few milliseconds of sound in time, so the peaks are what crackle on a slow machine. Snowline's render (`Sound.render`) reports it too. It is noisier than the average: compare scenes, not single runs.
- **In the games:** `npm run bench:sound` in each (Behemoth `src/audio/soundBench.ts` + `scripts/bench-sound.mjs`; Snowline `__snowlineSoundBench` in `src/platform/listenHook.ts` + `scripts/bench-sound.mjs`). Each writes `renders/bench-sound.txt`. Behemoth's takes `-- --music` for the music part by part (`renders/bench-music.txt`).
- A render is a fair measure only if it is stepped as the game steps it, with sounds scheduled just ahead (Behemoth's notes: a whole piece scheduled up front took four times as long).
- **Gotcha:** the split is by where the work happens in the render: `control` is the time inside the step callbacks (building nodes, moving parameters), everything else is `dsp`. Live, `control` lands on the main thread and `dsp` on the audio thread.
- **Gotcha:** it is one machine's numbers on one core. Compare rows with each other and with the last run, and run it with nothing else busy: a run made while tests and a build were using the machine read 2 to 3 points high. One run differs from the next by about half a point.
- **What it has shown** (2026-11-29, this Mac; the audio thread's share of one core, before the five steps and after):

  | Game | Scene | Before | After |
  |---|---|---|---|
  | Snowline | Nothing to hear at all | 12.7% | 0.7% |
  | Snowline | A still meadow | 13.2% | 4.5% |
  | Snowline | Forest in rain | 13.6% | 5.7% |
  | Snowline | Dusk by the water (insects, fire, birds) | 15.1% | 9.7% |
  | Snowline | Thunderstorm by the falls | 13.9% | 7.8% |
  | Behemoth | The machine idling | 2.3% | 2.4% |
  | Behemoth | Two rotary guns, never letting up | 5.1% | 4.3% |
  | Behemoth | A skirmish: effects | 3.9% | 4.0% |
  | Behemoth | A skirmish: music | 10.8% | 10.6% |
  | Behemoth | A skirmish: both | 13.9% | 13.6% |

  - **Snowline paid for silence**, and resting its held sounds was the one large saving in either game (§14). What a busy scene costs now is what is sounding, most of it recordings in several copies.
  - **The main thread's share is small everywhere** (under 5 ms a second, so under 0.1 ms a frame). Snowline's 150 to 200 parameter writes a frame looked expensive on paper and aren't: don't spend effort throttling them.
  - **Behemoth's sound effects are cheap, built from scratch or not:** 751 shots in 20 s cost 3 ms a second of main thread and under 3% of a core. Pre-rendering rapid-fire sounds would save little.
  - **Behemoth's music is three quarters of its cost, and nearly three quarters of that is the notes themselves** (the notes alone 7.3 of 10.1 points, the strings 2.2 and no other instrument over 1.2; the hall about 2; the inserts about half a point; the bus with no notes sounding 0.7). It follows how many oscillators are sounding, and there is nothing cheap to fix (Behemoth FEATURES "Sound benchmark" has the table).
  - **The benchmark found a bug nobody had heard:** Behemoth's voice cap was refusing a tenth of a heavy fight's sounds (§16).
  - Moving code into the package (steps 2, 4, and 5) changed no cost.
- **Not measured:** memory. By arithmetic Snowline holds about 68 MB of decoded recordings (352 s, mono, at 48 kHz) and 21 MB of generated noise and textures, and building all of it takes about 140 ms before the first sound.

## 7. Node tools
`step 1` · `b6ede6c` · n/a (run by hand)

`scripts/`, imported as `@html-games/sound/tools`:
 Besides `goto`, `evaluate`, `waitFor`, `key`, `screenshot`, `errors`, and `close`, it returns `send(method, params)` (the DevTools protocol itself, on the page) and `on(listener)` (every event the page sends, as it comes: console lines of any kind, exceptions), added Dec 15, 2026 (`933ac83`) so Behemoth's playtest and text audit could stop launching browsers of their own. `keyEvent(code)` is what `key()` sends: `code`, the key's real name (`Enter`, `ArrowLeft`, `Shift`; a letter in lower case), and `windowsVirtualKeyCode`, which a page reading `keyCode` needs (Phaser does). `close()` waits for the browser to exit before it removes the profile. From Snowline's `scripts/browser.mjs`, which is now a wrapper that adds `clearNotes`; Behemoth's `render-music.mjs` had its own copy.
 `openBrowser({ missingFiles: true })` (added 2026-12-18 for Half a Share's tour, screen, and play scripts): a request for a file that isn't there (a status of 400 or more, or a failed request) goes into `errors` as `missing file: 404 <url>` (a failure's reason in place of the status); off, nothing changes. A dev server serves its page in place of a missing file unless it is started with `appType: 'mpa'`.
- `tools.mjs`: `serve(root)` (a Vite dev server on a game), `spectrogram(file)` (ffmpeg, if installed), `describeWav(bytes)`, and `reportBench(root, game, runs, results, after, file)` (prints a benchmark's table and keeps it in the game's `renders/bench-sound.txt`, or `file`). Only what needs Node is here: a script imports the pure functions (`decodeWav`, `soundStats`, `benchLines`...) from `@html-games/sound`, as a page does.
- `stats.mjs` and `compare.mjs`: the two commands (see [../CLAUDE.md](../CLAUDE.md)).
- `bandstand.mjs` (2026-12-16, `96597b6`): the DAW plugin's releases (§23 "Releases are a tag"). `tools.mjs` gives a game `fetchWindowsPlugin(into)`, `newestRelease()`, and `behindLines(tag)` from it. Plain JavaScript with nothing imported but Node, because the plugin's workflow runs it on a bare runner.
- **Gotcha:** what `evaluate` returns comes back as one message; a long render's bytes are too big for it and the call never returns. Keep renders in the page and fetch them one at a time.
- **Gotcha:** before Dec 15, 2026 `key()` sent named keys in lower case (`arrowleft`) and no `windowsVirtualKeyCode`. A page that reads `code` sees no difference; one that reads `key` now gets what a real keyboard gives.

## 8. Noise
`step 2` · `b6ede6c` · `tests/noise.test.ts` (6)

`src/noise.ts`: `fillNoise(colour, random, out, over?)` (white, pink by Paul Kellet's filter, brown; one roll a sample), `foldLoop(d, over)` (the run past the end fades out over the start fading in), `noiseBuffer(ctx, colour, { seconds, channels, fold, random })`. Replaces three copies of the same generators (Behemoth's `bank` and its music engine's noise, Snowline's `noiseBuffers`).
- Each game still asks for what it had: Behemoth one channel, 2 s, no fold; Snowline two channels, 5, 7, and 9 s, 2,048 samples folded. The tests hold the games' original loops as fixtures and require the same samples.
- **Not unified on purpose.** Snowline's long folded stereo loops are the better ones for anything held (its first 4 s loops could be heard coming round), and Behemoth's held sounds (weather, the holds, the engine's rumble) still loop 2 s of mono. Moving them over changes the samples, so it needs the user's ear: listed in TODO.
- Behemoth's `crackle` and Snowline's textures (bubbles, drops) are still in the games.

## 9. Impulses
`step 2` · `b6ede6c` · `tests/impulse.test.ts` (3)

`src/impulse.ts`: `bandedTail(d, rate, spec, random)` fills one channel of an impulse response with noise in three bands, each falling 60 dB over its own time, after a pre-delay and a fade-in. It is the shared core of Behemoth's outdoor reverb (`outdoorImpulse` in `synth.ts`) and its music's hall (`hall` in `music/engine.ts`), which were the same loop with different numbers; each still adds its own early reflections after it. Exact: the tests hold both originals as fixtures.
- **Gotcha:** the bands are split by one-pole filters, so the slow low band leaks upward: at 8 kHz the tail falls about 35 dB in a second where the high band alone would fall 120.
- Not on it: Behemoth's cab (a box with its own resonances) and Snowline's valley (noise that darkens as it goes). Putting the valley on the banded tail would be a change in the sound.

## 10. Placement
`step 2` · `b6ede6c` · `tests/place.test.ts` (7)

`src/place.ts`: `channel(ctx, out, { level?, cutoff?, q?, pan, sends?, wide? })` → a level, a distance low-pass, and a pan into a bus, with a gain for each send (taken after the pan, or before it with `beforePan`) and an optional second way in that skips the pan (`wide`). Only the stages asked for are made. `move({ level, cutoff, pan }, tc)` eases it somewhere else; `release()` disconnects what it made.
- **In the games:** Behemoth's `channel()` in `synth.ts` (all five stages, sends to the reverb, the echoes, and the cab) and Snowline's `dest`, `placed`, and `Layer` in `platform/synth.ts`.
- **Gotcha:** only release a channel whose own sound has ended, and hold anything with a tail that many channels feed at two channels (see CLAUDE.md, and Behemoth's `letGoCheck`).
- **Gotcha:** `move` does not touch the sends: how much goes to a reverb at a given distance is the game's to say. Behemoth's cab send is still set once, when a channel is made.

## 11. The master chain and the mix's layers
`step 2` · `b6ede6c` · `tests/mix.test.ts` (5)

`src/mix.ts`: `master(ctx, to, { level, trim, limiter })` (a level, a limiter, a trim; `fade(level, tc)`), `compressor(ctx, spec)` (the limiter by itself: the music engine's glue is one), and `bus(ctx, { to, reverb, level })` (a layer of the mix: what goes straight out and what goes to the reverb follow one volume; `set(level, tc)`).
- **In the games:** Behemoth's battle bus (`Synth`: the level is its pause fade, the trim 0.9) and Snowline's master and its four layers (`Sound.start`).
- Still in the games: where the volumes are kept (Snowline's settings, Behemoth's mute) and Snowline's tone on the way out (the snow low-pass and the high shelf). (The music engine's chain is §20: its level sits after its compressor, so it shares `compressor` and not `master`.)

## 12. Scheduling
`step 2` · `b6ede6c` · `tests/schedule.test.ts` (6)

`src/schedule.ts`: `Every(random, ahead = 0.12)`: things at intervals (drips, crackles, calls), topped up from the frame loop and scheduled on the audio clock a little ahead. From Snowline's `ambience.ts`, where nine of them now come from here.
- After half a second with nothing scheduled (a hidden tab), it starts afresh and doesn't cram in what was missed. At most 40 at once, none closer than 4 ms.
- Not yet on it: Behemoth's music player (a 50 ms timer that plans a bar 0.3 s ahead) and the two places its renders plan bars by hand. With the music, in step 5.

## 13. A live context's life
`step 2` · `b6ede6c` · `tests/life.test.ts` (5) · `playtest: pending` (Snowline)

`src/life.ts`: `quietWhenHidden(ctx)` suspends a live context while the page is hidden and resumes it when it's seen again (only if it was the one that stopped it). Snowline's `Sound.start` uses it; Phaser already does the same for Behemoth.
- Why: a running context costs what its graph costs whether or not anyone is listening (about 13% of a core for Snowline), and a hidden page's game has stopped. Before, the last moment's sound played on in a background tab.
- Checked in headless Chromium (2026-11-29): running, then suspended with its clock stopped while hidden, then running again; no page errors.

## 14. Held sounds, and resting
`step 3` · `0a486cc` · `tests/held.test.ts` (14) · `playtest: pending` (Snowline)

`src/held.ts`: what goes on for as long as something is so, its level and tone moved from moment to moment.
- `Drift(random, lo, hi, every, ease)` (a wandering value) and `Gusts(random)` (a swell, flurries on it, buffeting): from Snowline, exact (the tests hold the originals as fixtures).
- `Loop(ctx, buffer, random, rate)`: a looping buffer that can be stopped and started again. It first starts at a rolled place; each later `start()` picks up where the loop would have been by then, to the frame. `tune(rate, tc, live)` moves its rate.
- `Layer(ctx, out, make, { filters, pan, sends, rests })`: a source through filters into a level and a pan. `make` makes and starts the source and returns `{ node, stop() }` (plus anything the owner wants to reach, e.g. its oscillators): it is `layer.live` while it sounds. `set(level, tc)`, `panTo`, `tune(n, freq)`.
- **A layer rests.** Once it has been asked for nothing for ten time constants of its fade (87 dB down), its source is stopped; `set` above nothing makes a new one. It is "born resting": `make` is called once in the constructor, so whatever it rolls is rolled where it always was, and stopped at once.
- **In Snowline:** every held sound (`Layer` in `platform/synth.ts` is this one bound to a layer of the mix; `looped` returns a `Loop`; the insects' oscillator groups and the aspens' two loops are `make` functions in `ambience.ts`). `TUNE.rest` (true) turns resting off to compare.
- **Measured (2026-11-29, `npm run bench:sound` in Snowline, alone):**

  | Scene | Before | Resting |
  |---|---|---|
  | Nothing to hear | 12.7% | 0.9% |
  | A still meadow | 13.2% | 4.7% |
  | Forest in rain | 13.6% | 6.1% |
  | Dusk by the water | 15.1% | 9.8% |
  | Thunderstorm by the falls | 13.9% | 8.0% |

  In play, of 78 sources made when the sound starts, 72 are stopped at once.
- **It changes nothing heard, checked three ways.** With resting off, sixteen solo clips render the same as before the port. With it on, the same sixteen are still the same (in each, what is silent stays silent, so nothing wakes). And `npm run bench:sound` ends with a scene that changes (rain, nothing, dusk insects, nothing, rain again) rendered resting and never resting: the same samples until something has rested and woken, and after that every octave band as loud in both within 0.06 dB (it fails over 0.5).
- **Gotcha: after a wake the two renders are not the same samples, and can't be.** Three causes, each found by taking it away: an oscillator starts at phase 0 (the swarm's twelve beat differently); a loop played off its natural speed picks up within a frame of where it would have been, not on it (a browser starts a buffer on a whole frame); a filter's eased frequency starts from where it was when its node stopped being worked out. At a rate of 1 a loop's restart is exact.
- **Gotcha:** anything with a tail that held sounds and one-shots feed must be held at two channels, or it is emptied when the last of them rests: Snowline's reverb pre-delay and the two filters on its way out are (`channelCountMode: 'explicit'`). Before resting, the always-running layers kept them fed by accident.
- **Gotcha:** a source's own knobs (an oscillator's frequency, a loop's rate) are reached through `layer.live`, which is null while it rests. Work out the value first (it may step a `Drift`, and those rolls must happen whether or not the layer is awake), then set it if there is something to set.
- **Gotcha:** two renders compared for a knob must be made one after the other. The rest check first started both at once, both read the knob the same way, and it reported a perfect match.
- Still Snowline's own: `Held` (a recording in copies, each coming and going) in `ambience.ts`, built on `Layer`. Behemoth's `Hold` and its loops are not on `Layer` yet (step 4).

## 15. One-shots: the layered voice
`step 4` · `975018d` · `tests/voice.test.ts` (12)

`src/voice.ts`: `Voice(kit, t, out, { wide, pitch, near, width })` builds one play of a sound from layers, each with its own envelope, starting at `t` on the audio clock. From Behemoth's `synth.ts`, moved as it was (same nodes, same rolls in the same order).
- `noise({ color, rate, type, f, f1, glide, q, wide, ...shape })`, `tone({ type, f, f1, glide, filter, ...shape })`, `modes(base, ratios, peak, decay, delay)` (struck metal: a tone for each inharmonic partial), `filter(spec, t0, dest)` for a recipe that builds nodes of its own. A shape is `peak`, `attack`, `decay` (seconds to fall 60 dB), `delay`, `dest`, and `am` or `rough`.
- `driven` (a soft-clipper shared by the voice's loud layers), `wide` (a second, unrelated copy added to one ear and taken from the other, scaled by `near` and `width`), one `pitch` factor for every frequency and noise rate, and `end` (when its last layer is over).
- A `VoiceKit` is what voices draw on, made once per context: `{ ctx, random, noise: { white, brown, ...colours }, drive }`.
- **In Behemoth:** its `Voice` extends this one with the placed channel's sends (`send`, `echo()`); every recipe builds on it. The effects audition rendered before and after is the same.
- **Not in Snowline yet.** Its `burst` and `blip` shape a sound differently (exponential ramps up and down, where a voice's layer rises in a line and falls by a time constant), so moving them onto `Voice` would change every effect and call. That needs the user's ear: in TODO.
- **Gotcha:** a quiet layer sent to `driven` is crushed by the sub tone it shares the clipper with: body layers go straight out, and need a peak of 4 to 6 because band-passed pink noise is quiet.
- **Gotcha:** `modes` rolls for every partial, including one too high to sound, which it then leaves out. Don't "fix" that: the rolls after it would move.

## 16. The voice pool
`step 4` · `975018d` · `tests/voices.test.ts` (8) · `playtest: pending` (Behemoth)

`src/voices.ts`: `Voices(max)` holds what is sounding. `room(now, weight)` says whether a sound may play; `add({ end, weight, release, cut })` gives it a place; `sweep(now)` lets go of every voice whose time is up. It counts `refused`, `cut`, and `most`.
- **On the audio clock.** The pool keeps no timers: the caller sweeps with the context's time (Behemoth: every frame in `Synth.update`, and before every play). A render lets voices go exactly when play does, so Behemoth's renders no longer lift the cap or pretend to be running, and the benchmark needs no clock of its own (three workarounds gone).
- **At the cap, by loudness.** The quietest voice playing is cut short (a 10 ms fade, let go 50 ms later) if the new sound is louder; a sound no louder than everything playing is refused; a sound of weight `Infinity` always plays and is never cut. Before, the newest sound was dropped, whatever it was.
- **In Behemoth:** weight is the sound's gain at the listener times its size; `VITAL` in `cues.ts` (the cab's warnings, a component blown, immobilized, the detonation) is what must be heard. **Measured** (`a barrage past the cap` in its benchmark: a blast every twentieth of a second for ten seconds, the main gun every two, an alarm in the middle): of 181 sounds, 4 quiet blasts refused and 23 cut short, the gun and the alarm always sounding. In every other scene the cap is not reached (26 voices at most in the heaviest).
- **Gotcha:** only let a voice go once its own sound has ended, and keep the echoes' delays at two channels (FEATURES §10, CLAUDE.md): Behemoth's `letGoCheck` renders it both ways.

## 17. Variation and spacing
`step 4` · `975018d` · `tests/vary.test.ts` (4)

`src/vary.ts`, pure: `pitchSpread(roll, semitones)` (even in semitones), `levelSpread(roll, fraction)`, and `Spacing(gaps)` (`allow(id, now)`: two starts of the same sound at least its gap apart). Behemoth's `pitchFactor`, `levelFactor`, and `CueLimiter` in `cues.ts` are built on them; its own tests of those are untouched and pass.

## 18. Music: scores as data
`step 5` · `612567c` · `tests/music/score.test.ts` (7)

`src/music/score.ts`, pure: a piece is looping layers written in a text notation, plus stingers (one-off phrases on a downbeat) and themes (the music of something present: a stinger when it arrives, its own layers while it stays, a resolution when it ends). From Behemoth, moved as it was.
- Notation, a string per layer: bars split by `|`; a pitch (`C3`, `Eb4`), a chord (`C3+G3`), a rest (`.`), a tie (`-`), `%` (repeat the last bar); then `:dur` in beats (`1`, `1/3`; carried to the next token), `*n`, and `!` (accent) or `'` (ghost). `parse` throws if a bar doesn't fill the meter.
- `layer(voice, gain, src, beatsPerBar)`, `transpose`, `midi('C4')`, `barSeconds(piece)`, and `voicesOf(piece)` (every voice its layers and stingers call on).
- **Any dynamic, as a MIDI velocity** (2026-12-10, `7b5f76b`, for §24): a token may end `@v` (1 to 127) instead of `!` or `'`. `dynamicOf(velocity)` is its square, with the three written dynamics at their own velocities (80 a ghost, 106 plain, 125 and up an accent, as the plugin hears them); `velocityOf` is its inverse.
- **`notate(bars, beatsPerBar)` writes notation back from notes** (the inverse of `parse`; tests in `tests/music/exchange.test.ts`): each bar says its first length so it reads alone, a note over a bar line is tied, a bar like the last is `%`, four or more of one stroke are counted (`*n`). It throws, naming the bar, for what one line can't hold: a note starting while another sounds, a chord of different lengths or dynamics, a note past the last bar, a length on no grid. `rebar` puts each note in the bar it starts in (Behemoth's `fanfare` writes strokes past a bar's end); `pitchName` is `midi`'s inverse.
- **Gotcha:** pitches are written `C#`, `Eb`, `F#`, `Ab`, `Bb`, whatever the score they came from spelled them: a MIDI key has no spelling.
- **A recording** (2026-12-16, `e751dcd`, the composer's request: a WAV or MP3 beside the notes): `piece.recordings` names sound files, each a `Recording`: `file`, `gain`, `bars` (how many of the piece's bars it holds; it comes round after them), and optionally `tempo` (what it was recorded at, the piece's unless given), `lead` (seconds into the file of its first downbeat), `fadeIn` and `fadeOut` (seconds, `RECORDING_FADE` 2 unless given), and `keeps` (`'time'`, the default: its speed follows the tempo, and its pitch with it; `'pitch'`: it plays at its own speed and each bar starts where that bar is in the file). **Its name is used like a layer's**: in `piece.levels`, in a theme's `layers`, in a stinger's `mutes`. It has no notes, so nothing that reads `piece.layers` sees it.
- **A voice is only a name here.** `Piece<Voice>`, `Layer<Voice>`, and the rest take the game's own list of instrument names; what each sounds like is the game's (§20).
- **In the games:** Behemoth's five battle pieces (`src/audio/music/scores.ts`; its `score.ts` is now its voice names and the types in terms of them). Snowline's four short pieces (`src/platform/music.ts`), each one long bar played once. Deadhead's three tunes (`src/content/music.ts`: phrases a part and a form, laid out by `pieceOf` in `src/platform/music.ts` as one level played through once).

## 19. Music: the director
`step 5` · `612567c` (`cue`: `369b9c0`) · `tests/music/director.test.ts` (20)

`src/music/director.ts`, pure: `Director.next(input)` once a bar turns the game's state into the bar's plan (its level, which layers play, which stingers start); `barEvents(piece, plan)` gives the plan's notes; `timeline(piece, inputs)` runs a scripted list of bars (for renders and MIDI).
- `MusicInput` is `{ heat, themes, ended }`: how hot things are (0 to 1), the names present that have a theme, and which of those gone since the last bar came to an end (only those play a resolution). **Renamed in the move** from Behemoth's `bosses` and `downed`, which were its own words.
- It rises to a level at once and falls one level at a time; a theme holds a floor; a stinger mutes the layers it names while it plays; `rises` names a stinger for the bar a level is reached.
- **The way down has a bar to fade in** (2026-12-16, `e751dcd`, the user's and the composer's request: "heat level should hold an additional bar after it diminishes. It should fade out toward the end of the bar"). The first bar below its level is played whole, as before. The second (`HOLD_BARS`, 2) used to be a level down; now it is still at the level, and its plan names what is `leaving` (the layers and recordings the level below doesn't have, of those playing). The third is one level down, and counts as nothing towards the next fall, so each further level lasts three bars. The heat coming back in the fade bar leaves it faded and the level kept. `barEvents` marks a leaving layer's notes `fades`; the engine and the player fade them from `FADE_FROM` (0.5) of the bar to the bar line (§20, §21). **`BarPlan.leaving` is required**: a plan made by hand needs `leaving: []`.
- `barRecordings(piece, plan)`: the recordings among a plan's layers. `barEvents` passes them over, and any name with no layer.
- **Gotcha:** the way down now takes three bars a level, not two, so a scripted run that ended as the music reached its lowest level ends a level higher (Behemoth's demo script was given three more bars).
- A note carries `dyn` (its own dynamic, for its tone), `vel` (that times its part's gain, for its level), and `slur` (it follows straight on from another pitch in a single line, and from how far).

## 20. Music: the engine, inserts, and what instruments are made of
`step 5` · `612567c` (`retune`: `369b9c0`) · `tests/music/engine.test.ts` (17)

`src/music/engine.ts`: `MusicEngine(ctx, out, band, voices?)` is the music bus: a channel per voice (its insert, its pan, its send) into a dry path and a hall, a low cut, a glue compressor, the level, and the duck. `playBar(notes, start, beatSeconds)`, `fade`, `silenceUntil(until)` (cut now, back at `until`, never ducked again: a finale), `duck({ depth, hold })` (a deeper or longer duck takes over), `destroy`.
- **`playBar(notes, start, beatSeconds, fade?)`**: with `fade` (`{ from, to }` on the audio clock), a note marked `fades` goes through a gain of its voice's, made for that bar, that runs from 1 at `from` to 0 at `to`, and on into the voice's channel. Notes not marked are untouched, so a voice two layers share fades only the one leaving. A bar with nothing leaving builds nothing.
- **Recordings** (2026-12-16, `e751dcd`): `playRecording(id, buffer, stretch)` plays one stretch of a sound file (`Stretch`: `start`, `seconds`, `offset` into the file, `rate`, the file's own `loop` bounds, `fresh`) through a fader of that recording's and into the dry path (no seat, no hall send: a recording brings its own room). `recordingLevel(id, level, at, seconds)` eases its fader (`setTargetAtTime`, a quarter of `seconds` as the time constant, so it is nearly there by the end); `recordingFall(id, from, to)` is the fade bar's straight line; `stopRecordings(at)` (called by `silenceUntil` and `destroy`).
- **A stretch is a bar's worth, and each overlaps the next by `SEAM` (8 ms), fading as the next fades in**, so a change of tempo at a bar line is a new stretch at a new rate with no gap. The source loops over the recording's own bars, so the overlap at the loop's turn reads the start of the file, as a seamless loop needs. A `fresh` stretch (the first after silence) has no fade-in: it would eat its own downbeat.
- **Measured** (offline, a four-bar file of a steady tone with a click on every bar line and half bar, through every seam): keeping time, the tone holds level at a steady tempo and at 6% fast (0.00 dB), and within 0.04 dB with the tempo moving every bar; the clicks land on the bar clock at every pace, the downbeat at 0.83 to 0.87 of its 0.9. Keeping pitch at another tempo, the seams join two different places in the file: 0.2 dB down at 6% fast, and a dip of up to 10 dB for 8 ms at 8% slow, depending on the phase. **Keeping pitch is for a wash, not a rhythm**; a hit exactly on a bar line is softened there.
- **Gotcha:** a file shorter than the bars it is said to hold doesn't loop (the engine won't loop past the file's end): its tail is silence, and the desk's list says how long the file is against what its bars need.
- **A game supplies its `Band`:** `level`, `seats` (per voice: `level`, `pan`, `wet`, `loose` seconds of raggedness, an `insert`), `instruments` (per voice, a function that builds one note's nodes into its channel), and optionally `hall` (`impulse(ctx)` and `wet`), `lowCut` (Hz, two stages), `glue` (a `LimiterSpec`), `duck` (attack and release), `touch` (how far a note's level strays, 0.06 unless given), and its `random`. Whatever is left out isn't built.
- `src/music/inserts.ts`, a channel's fixed processing, built once: `eq(...bands)` (a body, a vowel), `ensemble(mix)` (three swept delay lines: what makes three sawtooths a section), `lean(k)` (a wide part's sides leaned together so it sums), `echo(time, feedback, mix)`, and `chain(...)`.
- `src/music/patch.ts`, what an instrument is patched from: `osc`, `filter`, `hit` (a struck envelope), `vibrato` (blooms once a note has settled), `tune` (a scoop or a slide), `wave` and `phased` (waveforms made once per context), `hz`.
- **Only the voices given get a channel** (`voicesOf(piece)`; the player does this). An insert runs whether or not its voice ever plays. **Measured** on Behemoth's temperate piece, which has no part for four of its sixteen voices: the bus with no notes sounding costs 0.7% of a core, against 1.0% with a channel for every voice. With the notes playing the difference is inside what one run differs from the next. A note for a voice with no channel throws.
- **In the games:** Behemoth's orchestra (`src/audio/music/orchestra.ts`: sixteen instruments, their seats, the hall, `BAND`). Snowline's two voices and an echo (`src/platform/music.ts`). Deadhead's band of four (`src/platform/music.ts`: guitar, bass, whistle, mouth organ, an open-air tail).
- **Gotcha:** channels are made in the order of the band's `seats`, whichever are wanted, so the same parts always sum in the same order (a render compares the same).
- **Gotcha:** `playBar` rolls twice for every note (its raggedness, its touch), even at a `loose` or `touch` of 0, so the rolls after it don't move.
- **`retune()`** (for the sound desk, §25) takes up the band's settings as they stand now, each eased over 0.03 s: the level (left alone while a fade or a finale's silence is running), the hall's send, the low cut, the glue, and every seat's level, pan, and send. What is built once (an insert, the hall's impulse, which voices have a channel) takes a new engine: `MusicPlayer.rebuild`. Nothing calls it in a game, and a render with it never called is the same as before (Behemoth's renders, before and after).
- **Gotcha:** the inserts' LFOs never stop on their own; `destroy()` stops them.

## 21. Music: the player and its bar clock
`step 5` · `612567c` (the tempo: `73441e4`; what the desk needed: `369b9c0`) · `tests/music/player.test.ts` (24)

`src/music/player.ts`: `MusicPlayer(ctx, out, band, piece, input, { at, ahead })` makes the engine (with the piece's voices) and a director, and on each `tick(now)` plans every bar whose downbeat is within `ahead` (0.3 s) of now: it asks `input()` for the state, plans the bar, and schedules its notes on the audio clock.
- **One bar clock for play and for renders.** `tick` doesn't care what calls it: `run(everyMs)` ticks it from a timer in a live game; a render ticks it from its own steps. Before, Behemoth's live player kept one clock and its renders and benchmark planned bars by hand in three places.
- At a steady tempo bar `n`'s downbeat is `at + n × bar` exactly (multiplied, not added up, so nothing drifts); a change of tempo starts the count again from its own downbeat. Left behind by a slow timer, it starts again on a fresh downbeat and doesn't cram in what was missed.
- **The tempo can follow the game:** `pace` (an option) is asked exactly once for each bar as it is planned, and gives that bar's tempo against the written one (1.06: six parts in a hundred quicker). The change lands on the bar line; how fast it may change is the game's to say in what it answers (Behemoth: its speed, smoothed, 2.5% a bar at most). Without it every bar is as written, and the downbeats are where they were before it existed. `last.pace` is the last bar's.
- `input()` returning null says the piece is over (a scripted render's last bar; a piece played once). `last` is the last bar planned and what from (a debug overlay); `playing` says whether bars are still coming.
- `duck`, `setPaused` (fades only: the bar clock runs on underneath, so it comes back mid-phrase), `finale(stinger, delay)` (stop dead, a silence, then the stinger with nothing ducking it), `fadeOut(seconds)`, `destroy()` (a quick fade, then the engine is taken apart: a wall-clock timer, for a live game's scene ending).
- **In the games:** Behemoth's battle music (`battleAudio.ts`: `.run()`, `finale('finale', 3)` at the detonation) and its renders and benchmark (`scripted` in `render.ts`: fed a list of bars, first downbeat at 0, ticked every step). Snowline's pieces (one bar, ticked once). Deadhead's `musicBox` (`src/platform/music.ts`): a tune now and then, each its own player, ticked from the frame with the audio clock and taken apart by it.
- **Checked:** Behemoth's two auditions, five demo pieces, and five battle mixes rendered before and after the move are the same, and the demos' MIDI files are byte for byte the same. Snowline's four pieces rendered the old way and the new are the same.
- **For the sound desk (§25):** `onBar(bar)` (an option) is told each bar as it is planned (`PlannedBar`: the input, the plan, the pace, the downbeat, the bar's length); `only(note)` (an option) says which of a bar's notes are played (mute and solo: the director still plans them all); the piece's tempo is read at every bar, so a piece changed in place is heard from the next one; `cue(stinger)` plays a stinger on the next bar as an arrival would (`Director.cue`); `rebuild(ringOut)` makes a new engine from the band as it stands and lets the old one ring out before it is taken apart (a wall-clock timer: live only), keeping a pause.
- **Recordings and the fade bar** (2026-12-16, `e751dcd`): the option `recordings(file)` gives a recording's decoded sound, or nothing if it isn't ready (asked every bar, so one that arrives late joins on the next bar line, in step: bar `n` always plays from `lead + (n mod bars)` bars into the file). Each bar the player plays a stretch of every recording that is on or still fading, at `own bar ÷ this bar` (its recorded bar's length against the bar being played) or at 1 for one that keeps its pitch; a recording coming in or going out is faded over its `fadeIn` or `fadeOut`, and one that has faded out rests (no source is made for it). A stinger's `mutes` take it out and bring it back as they do a layer, by the same fades. In a fade bar the player hands `playBar` the bar's second half as the fade, and a leaving recording falls with it. `rebuild` puts the recordings' levels back on the new engine. `PlayerOptions` is exported; `only` is now given the part (`{ track }`), so a recording can be muted and soloed too.
- **Checked:** Behemoth's voices render, its sound effects, and its six last-stand renders are the same before and after all of this (`compare.mjs`: differences at −125 dB and under). Its demos differ only where the level falls, as meant.
- **Gotcha:** a render's bars come out the same only if the player is ticked at the same point in each step as before (in Behemoth's battle render, before the effects), because music and effects roll the same dice.

## 22. Music: MIDI export
`step 5` · `612567c` · `tests/music/midi.test.ts` (4)

`src/music/midi.ts`, pure: `writeMidi(notes, piece, gm)` writes a type 1 Standard MIDI File (a conductor track, then a track per layer or stinger part) so a score opens in any notation program or DAW. `gm` is the game's General MIDI stand-in for each voice: `{ program }` or, for a drum, `{ drum }` (its key on channel 10). An eighth-note meter (`beatUnit: 8`) is written as n/8 with the tempo in quarters.
- **A MIDI file as data, both ways** (2026-12-10, `7b5f76b`, for §24; `tests/music/exchange.test.ts`): `encodeMidi(file)` writes named tracks of notes at their own pitch and length with markers, and `readMidi(bytes)` reads a type 0 or 1 file back as the same `MidiFile` (running status, a note-on of no velocity as a note-off; controllers, pitch bend, and programs passed over; `changes` counts tempos and meters set after the start).

## 23. Bandstand: the games' instruments as a DAW plugin
`after the plan` · `ec2ae4e` · `plugin/tools/` (`band-render` against a game's render, `bandstand-selftest`, `auval`); not in `npm test`

The user's request (2026-12-09): a VST or VST3 that runs in a DAW, with a control window to switch between the sounds a game's music uses and a labelled control for whatever changes over a piece; for Windows and macOS (Windows first if only one); general for this package, with Behemoth as its first band, and then the other games' (Deadhead's four players, Snowline's two voices). **Unheard by the user, and not yet opened in a DAW on either system** ([TODO.md](TODO.md)). How to build, use, check, and extend it is in [plugin/README.md](../plugin/README.md).
- **`plugin/src/dsp/`** (portable C++17, no framework): `Primitives` are the Web Audio nodes as Chromium implements them (band-limited oscillator tables three to the octave scaled to their peak, a biquad whose low-pass Q is in dB, the AudioParam timeline as `Param`, `hit`, the stereo panner's two laws). `Patch.h` is what a note is patched from (`Burst`, `Partial`, `Vibrato`, `tuned`). `Bus` is the room and the glue: `bandedTail` (impulse.ts), a partitioned convolver levelled as a ConvolverNode levels its impulse, and Chromium's DynamicsCompressor (soft knee, adaptive release, 6 ms look-ahead, fixed make-up gain). `Band.h` is what a band supplies (`Voice`, `Shot`, `VoiceInfo`, `Seat`, `Band`, `BandEntry`). `Engine` is `MusicEngine` for one voice from MIDI: the channel (level, lean, eq, ensemble, echo, pan, send), hall, low cut, glue, level, duck (whatever a band leaves out isn't run); `playBar`'s raggedness and touch; the director's slur rule, read from the keys.
- **A band lives in its game** (`games/<slug>/band/Band.cpp`) and adds itself with a `BandEntry`; the build globs for them. Three so far: Behemoth's orchestra (sixteen voices; its FEATURES §13 "The battle orchestra as a band"), Deadhead's band (four; its FEATURES §132), Snowline's line and held note (its FEATURES §21).
- **An echo a game times by its piece's beat** (`Seat::echoBeats`: Snowline's, three quarters of a beat) follows the host's tempo; one fixed in seconds (Deadhead's whistle) doesn't.
- **Every band comes out equally late:** a band with no compressor is held back by the 6 ms another's looks ahead (`Engine::prepare`'s `align`), so the latency the plugin reports is right whichever band a track plays.
- **`plugin/src/plugin/`** (JUCE 9, fetched by the build scripts into `plugin/build/`, never committed): `Processor` (16 parameters: the voice, and two groups, *The note* and *The bus*; an `Engine` for each band; the voice saved by name, `band/voice`, so a session survives the list changing) and `Editor` (the bands at the top left, always in sight, and the open band's voices under them; the picked voice's description and seat, a cell for each control with its name, value, and a caption, greyed with the reason when the voice doesn't use it; an output meter; a keyboard). Every default is "as the game": where the game's value differs by band or voice (level, touch, looseness, hall, stage) the control is a percentage of it. *Note length* runs to 16 s (Snowline's held note lasts a whole piece).
- **The Part picker** (2026-12-10, `7b5f76b`): a band can list the parts of its game's pieces (`snd::Part`, `Band::parts`: written from the scores by `bandParts`, §24). *PART*, at the top right of the picked voice's panel, opens them by piece (layers, then stingers' parts); picking one sets the voice, Part gain, *Velocity is the dynamic*, no transposing, and Note length for a voice shaped by it (`Processor::applyPart`). The picker shows the part for as long as the voice and gain are still its own, and a session keeps it (the state's `part`). A band with no parts has no picker. `bandstand-selftest` sets a track up as each of Behemoth's 212 and checks every control; the menu itself can't be drawn by `bandstand-snapshot` and hasn't been seen.
- **A keyboard doesn't know a note's length; a score does.** What a game schedules for a note's end is scheduled by `Voice::release` when the key comes up. What it derives from the length is a control: *Attack* (the game takes `min(attack, 0.4 × length)`) and *Note length* (a swell grows for it). `Shot::dur`, given, plays the note exactly as the game schedules it: `band-render` does that, and `--keys` plays the same notes as key presses.
- **Velocity is the MIDI export's, read back:** level = (velocity / 127)², the inverse of `writeMidi`. For playing, that is the dynamic. For an exported `.mid`, *Velocity is the level* divides by *Part gain* to get the dynamic back; one from 0.96 up counts as an accent (127 steps can land an accent a hair under 1).
- **Formats:** VST3 and a standalone app on both systems, an Audio Unit on macOS (GarageBand, the only DAW on the user's Mac, loads nothing else). No VST2 (Steinberg no longer licenses it). `build.sh` (macOS; `--install` copies into `~/Library/Audio/Plug-Ins`), `build.ps1` (Windows), `.github/workflows/plugin.yml` (both, kept as downloads).
- **Releases are a tag** (2026-12-16, `96597b6`; the user: "should we automate that with the github builds?"). Pushing `bandstand-vX.Y.Z` makes the *Bandstand plugin* workflow check the tag against `CMakeLists.txt`'s version and [plugin/RELEASES.md](../plugin/RELEASES.md)'s notes (job `ready`), build both systems as on any push, and attach `Bandstand-X.Y.Z-Windows-VST3.zip` and `Bandstand-X.Y.Z-macOS.zip` to a pre-release (job `release`, the only one that may write). The steps are in the plugin's README, "Releasing". `scripts/bandstand.mjs` is what the jobs run (`check`, `title`, `notes`) and what says whether a release is owed (`status`; `changedSince(tag)` is a `git diff` of the workflow's own paths, Markdown left out). A game's kit fetches the newest release's Windows build with it (`fetchWindowsPlugin`, by `gh`, kept in the game's `renders/plugin/<tag>/`) and prints `behindLines`. **Why:** 0.2.0 was released by hand (wait for the run, download, zip, rename, attach), and when *Juggernaut* changed Behemoth's `band/Parts.inc` the workflow built it but nothing said a release was owed, so the released plugin lacked the piece. **Checked here:** the script's commands, the release job's shell lines against a downloaded Windows build (the zip is laid out as 0.2.0's), and the kit both ways. **The workflow itself ran first for `bandstand-v0.2.1`** (2026-12-16): all jobs passed and the pre-release was published with both zips.
- **Gotcha:** a `git` pathspec with a wildcard is matched against the whole path, not as a folder: `games/*/band` matches nothing, `games/*/band/*` matches every file under each.
- **Gotcha:** a release commit pushed to `main` and its tag pushed after it start two runs of the workflow (the branch's, since the version changed under `plugin/`, and the tag's). Only the tag's releases.
- **Measured** against Behemoth's `renders/music/voices.wav` (each voice's 7.5 s slot, `scripts/stats.mjs`; 44.1 kHz): all sixteen voices within 0.3 dB RMS (the worst: the cymbal) and 1 dB in every octave band from 125 Hz to 8 kHz, peaks within 1.0 dB (the worst: lowBrass, whose two-note chords peak by how their detunes fall), left/right correlation within 0.05 (the tam-tam). Played as key presses the numbers are the same to 0.1 dB. At 48, 96, and 192 kHz (where the hall is another roll): RMS within 0.7 dB, bands within 2 dB (the timpani's top two), peaks within 1.2 dB.
- **Measured, the other two bands** (no game render of their voices alone exists, so a scratch script played each band's audition through the game's own instruments and the package's `MusicEngine` in headless Chromium, in the same slots): Deadhead's four voices within 0.2 dB RMS, 1 dB in every band, peaks within 0.7 dB; Snowline's two within 0.1 dB in everything.
- **Cost:** a four-note chord on one instance is 1.1 to 1.7% of a core here (Behemoth), 1.3 to 2.4% (Deadhead), 0.2% (Snowline, which has no hall), hall included (`bandstand-selftest`, 48 kHz, blocks of 256); an instance nothing has played for longer than its hall rings costs nothing (`Engine::idle`).
- **On Windows** it is built by the *Bandstand plugin* workflow (MSVC, GitHub's runner; it can't be built on this Mac): the first run built it and passed the self-test, every voice at the Mac's levels to 0.1 dB (a four-note chord cost 4 to 12% of a core on that runner, a few times this Mac's). Nobody has loaded it in a DAW there.
- **Checked:** `bandstand-selftest --plugin` opens the built VST3 as a host does and finds all 22 voices in it, each sounding (the build scripts and the workflow run it after every build). `auval -v aumu Bnds Htmg` passes (renders from 11 to 192 kHz, parameters, MIDI). The selftest also plays every voice through the processor and restores a saved session. The window was looked at as drawn by `bandstand-snapshot` (Claude can't open it).
- **Gotcha: the first plugins built had no voices in them, and every check passed** (2026-12-09; the user found it: "the three are not appearing"). A band is named nowhere (it adds itself), the bands were in a library, and JUCE links each format's plugin from a library of its own: the linker dropped every band from the VST3, the Audio Unit, and the app, on both systems. The render tool, the selftest, and the snapshot are separate programs that were handed the bands' object files directly, so they had all of them: the measurements, the self-test, the pictures of the window, and `auval` (which is content with silence) all passed on plugins that were empty. Now each band's object file goes to every program's own link (`with_bands`), and the selftest opens the built plugin itself and counts. **What a tool linked another way shows is not what the plugin does: check the thing that ships.**
- **Gotcha: a click in the voice list didn't show until the window was closed and opened** (2026-12-09; the user found it). A parameter tells its newest listener first, so the window's `ParameterAttachment` heard of the click before the processor's own copy of the value (`getRawParameterValue`, behind `chosen()`) had changed, and the window redrew the voice picked before. The window now keeps the index its callback is given (`Editor`'s `picked`) and never asks the processor in a callback. No picture had shown it because `bandstand-snapshot` picked its voice before making the window; it now makes the window first, as a click finds it.
- **Gotcha: the browser reads its noise between samples.** A note starts between two of the audio clock's samples, so Chromium plays the game's looped noise buffer from a fractional position, by linear interpolation: every burst is the noise through its own two-point average. Without that (`Noise` in `Primitives.h`) every cymbal, swell, and snare measured 1 dB bright.
- **Gotcha: noise is rolled at 44.1 or 48 kHz whatever the host's rate.** White noise at 96 kHz puts half its power above hearing: the cymbals measured 1.5 to 2 dB thin until `Noise` rolled at half rate there.
- **Gotcha: the hall's roll shows in a few low sine partials and nowhere else.** Behemoth's tam-tam moved between −40.5 and −41.5 dB over four rolls of the hall (the game's seeded render: −40.9) while every other voice held. A difference like that isn't the port: roll again (`--hall n`) before chasing it.
- **Gotcha: the compressor dips as it wakes** (Chromium's detector starts at zero). The game's has settled long before the first bar; `Compressor::prepare` runs a second of silence through it.
- **Gotcha: a convolver has to gather a block before it can answer.** The wait is taken out of the impulse's pre-delay (the block is the largest power of two that fits in it), so the hall adds no latency; an impulse with no pre-delay would be late by a 64-sample block.
- **Gotcha: a layer's gain belongs in the note, not after it.** An envelope that falls to a fixed floor (`hit`'s 0.0003, Snowline's 0.0001) falls faster in dB the louder it starts. Snowline's line, with its gain applied on the channel instead, fell half as fast again as the game's and measured 1.4 dB low.
- **Gotcha: a filter's cutoff and an oscillator's pitch step every 8 samples** (`kTick`), and notes start on that grid; gains run straight between ticks. Not heard as different in the measurements; a patch with a very fast filter sweep might show it.
- **Limits:** one voice an instance, so the glue compressor works on a track alone, not on the band summed as in the game (a full arrangement comes out a little louder and less held together). Deadhead's and Snowline's measurements can't be taken again without rewriting the scratch script (TODO). The Voice parameter's choices are every band's voices in order of band id, so adding a band moves later ones for a host's recorded automation of it (a saved session is by name and isn't moved).

## 24. Music: out to a DAW and back
`after the plan` · `7b5f76b` · `tests/music/exchange.test.ts` (21), and in Behemoth `tests/audio/musicExchange.test.ts` (13)

The user's request (2026-12-10): a professional composer (Reaper, on Windows) is to revise the games' music as MIDI, played through Bandstand, Behemoth's first; what comes back has to be read in without retyping. `src/music/exchange.ts`, pure.
- **`layout(piece)`**: where everything in a piece goes in a file. A piece is looping layers and stingers, not a tune, so they are side by side: the loop first (as many bars as every layer needs to come round a whole number of times), every layer a track, a shorter one written out as often as it fits; then each stinger in bars of its own, a bar's rest before it. `Part`: a layer or one of a stinger's parts (`stinger.n`, the director's own name), with its voice, gain, when the game plays it in words, and the seconds its commonest note lasts.
- **`pieceMidi(piece)`** writes it: a track named `part (voice)`, every note at its own pitch and length (no General MIDI stand-ins), velocity the note's dynamic (`velocityOf`), 960 ticks to a quarter, a marker on each section. The part's gain is not in the file: it is the plugin's Part gain on that track.
- **`readPieceMidi(bytes, piece)`** reads a DAW's export against the piece: tracks matched by name (a voice changed in the brackets is `revoiced`; a track the score has no part for is a new layer), each part `changed` or not, and for a changed one its bars cut down to what they loop on and its `notation`. `missing` are parts the file has no track for (left alone); `tempo` is the file's if it differs. A file in another meter isn't read.
- **Made one line on the way in**, since that is what a part is: notes are moved to the grid (`snap`: one within 0.6 of the file's ticks of a twenty-fourth or thirty-second of a beat was drawn and stays; a played one goes to the coarsest line near it, the beat before the half before the third, within a thirty-second of a beat for a start and a sixteenth for an end), notes struck together become a chord of its longest length and loudest velocity, and a note still sounding when the next begins is ended there. `tidied` counts each; `problems` lists what couldn't be kept (a note held more than a quarter of its length and a tenth of a second under what follows is a second line and needs its own track; notes outside a part's own bars; two tracks of one name; a new track with no voice).
- **A track the composer added needs no special name** (2026-12-16, `e751dcd`; the composer's first files had tracks the desk refused, in red). Given the band's voices (`ReadOptions.voices`, and a `fallback`), a track new to the score always gets one: the voice in its brackets if the band has it, else one its name contains (`voiceNamed`: `Extra Timpani` is the timpani; the longest match), else the fallback, with a line in `tidied` saying which and why. Without `voices` (a script with no band to hand) a new track with no voice is still a problem.
- **A new track is split by where its notes are:** what it has in the loop's bars is a new layer of its name; what it has in a stinger's bars is a new part of that stinger, named as the director names them (`siegeTank.4`, after the score's own, in the file's order; `PartRead.kind` and `track` say which and from what). Notes in the bars of rest between sections are left out and listed.
- **Gotcha:** a new stinger part's number depends on the order of the new tracks in the file. A file exported again with its tracks in another order gives the same parts other numbers, and a gain set on the desk for `siegeTank.4` follows the number, not the track.
- **`partsTable(piece)`** is the tracks as text for the composer; **`bandParts(pieces, source)`** is every part of every piece as C++ for the plugin's Part menu (§23), which a game writes to a file its band includes and keeps in step with a test.
- **In Behemoth** (its FEATURES §13 "Out to a DAW and back"): `npm run music:export`, `music:import`, `band:parts`. Its five pieces are 41 to 43 parts and 26 bars each, and each reads back from its own file with nothing changed and nothing tidied.
- **Checked** end to end with a script standing in for the composer and the DAW (another tick count, a tempo track of the DAW's own, a horn call rewritten with played timing, velocities, and legato, a part moved to another voice, a new part, a new tempo): the import named exactly those, with the call as notation. **Not checked: Reaper itself.** Whether it names tracks from the file on import and writes them back on export is what the whole exchange rests on, and nobody has tried it.
- **Gotcha:** two grids of lines a twenty-fourth and a thirty-second apart are dense: at the first try a "drawn" note was one within 1/192 of a beat of either, which is half of everywhere, and a played triplet came back as thirty-seconds. Drawn is now within 0.6 of the file's own ticks.
- **Gotcha:** a part can't hold a note past its last bar (a tie needs a bar to be written in), so a note running over the end of the loop or of a stinger is ended there, and counted.
- **Limits:** applying what a file changed to a game's scores is by hand (the import prints each changed part as bars of notation to put in the score); a game whose scores are built by code, as Behemoth's siege tank and last stand are from one source for five pieces, has to decide where a change to one of them lives. A part's gain, the level a layer comes in at, and what a stinger silences aren't in a MIDI file and come back in words.

## 25. The sound desk
`after the plan` · `369b9c0` · `tests/desk/` (54: `settings`, `session`, `view`, `desk`), and in Behemoth `tests/audio/desk.test.ts` (14)

The user's request (2026-12-12), for work with Behemoth's composer: a sound dashboard, apart from the game's dev console, to pick a piece and play it, cause the events that drive it, see how the director chooses what plays, bring in the composer's MIDI files and hear them in the game, and change every setting of how the sound is made. `src/desk/`, imported as `@html-games/sound/desk`. **It is general:** a game brings what is on it (`DeskContent`) and opens the page (`openDesk(root, content)`); Behemoth is the first (its FEATURES §13 "The sound desk").
- **`content.ts`**: what a game gives. Its pieces; its `Band`; its **tables** (`DeskTable`: any object of numbers and booleans, however nested, with a label, a hint, slider ranges by leaf name, and what a change takes: `note` (read when the next note is played), `retune`, or `rebuild`); optionally a colour family for each voice, audition phrases, the heat a bump adds and how it cools, a `pace` (the tempo, if the game moves it), its own controls in sections (buttons, sliders, toggles), scripted runs (a list of bars, with a frame function for what goes with them), links into the game, and `start`/`frame` hooks for its own sound effects.
- **`settings.ts`** (pure): `Settings(tables)` lists every leaf of every table by dotted path, with the value it had when the desk opened; `set` writes the table in place (so the game's own code, which reads the table, plays the change); `overrides()` is what differs, and `apply(overrides)` puts a saved set back, returning what the tables no longer have.
- **`session.ts`** (pure): a `DeskSession` is the game's slug, the settings that differ, each piece's `PieceEdit` (tempo, thresholds, and by part: gain, voice, levels, notation), and a note. `revise(piece, edit)` makes the piece the edit describes (a new part plays at every level at `NEW_PART_GAIN` 0.3 unless told; a part on a voice the band lacks, or notation that won't parse, is skipped with a line saying so). `takeRead(edit, read)` folds a MIDI file's `PieceRead` (§24) into an edit: the file is the whole truth for notes, voices, and tempo; gains, levels, and thresholds set on the desk are kept. `report(session, pieces, settings)` is the session in words, for whoever puts it into a game's source. `storedSession(game)` reads it from `localStorage` `<slug>/sound-desk`: **this is what a game calls to play with the desk's changes.**
- **`desk.ts`**: `Desk`, the page's model, with no DOM in it (tested in Node with a stub context). It keeps the live piece (the shipped one revised by the session, changed in place so the player hears it at the next bar), the fight as set by hand (heat with the game's decay, themes present, tempo), the player, a history of the last 96 planned bars, mute and solo, and a running script. A setting changed calls `engine.retune()` or, for what is built once, `player.rebuild()` a quarter of a second after the last change. `importMidi(bytes, fileName)` reads a file against the shipped piece (named by the file, else the piece on the desk).
- **`view.ts`** (pure): `explain(piece, input, plan)` says in a sentence why a bar is at its level (the heat against the thresholds, a theme's floor, the hold on the way down); `preview` is what would play if started now; `rangeFor` gives a setting's slider range (the table's, by leaf name, else one worked out from the value); `words` and `partWords` turn ids into names.
- **`ui.ts`, `style.ts`**: the page, in the DOM with two canvases, no library. A top bar (the pieces, Play and Pause, a meter, the volume, *Bring in a file* (MIDI, a sound file, a session, a zip), *What I changed*); **the fight** on the left; **the score** in the middle (the why-line, a timeline of the history, a row for each part with mute, solo, voice, gain, levels, and undo, beside a roll of its notes, inked while it plays and pencilled while it rests, with the bar being played lit); **the sound** on the right (a tab for the piece and one for each table, its settings as sliders in groups, a search, *Hear it*). A `.mid` or a saved session's `.json` can be dropped anywhere. The space bar plays and stops.
- **What the first sessions with the composer asked for** (2026-12-16, `e751dcd`; the user's five points):
  - **New tracks come in playing.** `importMidi` gives the reader the band's voices and the game's `DeskContent.newVoice` (else the band's first), so a file with tracks the score doesn't have is listed with no red lines: each new part is a row marked new, on a voice from its name or the default, with the voice picker and a ✕ to drop it.
  - **Where a part plays is switches, levels and themes both.** Every layer's and recording's row has a switch for each level and one for each theme with layers of its own (its initials; `PartEdit.themes`, `placeOf`). A new layer plays at every level until its switches say otherwise; switched off everywhere and on for a theme, it is that theme's alone. A new part of a stinger needs no switches: it plays when its stinger does.
  - **Recordings.** A sound file brought in (`SOUND_FILE`: wav, mp3, ogg, opus, flac, m4a, aac; chosen or dropped) is decoded, kept in the browser (`recordings.ts`: `browserRecordings(game)`, IndexedDB database `<slug>/sound-desk`, by file name; `memoryRecordings()` where there is none), and becomes a recording of the piece on the desk named from the file (`recordingName`: `Low Drone v2.wav` is `lowDroneV2`), at `NEW_RECORDING_GAIN` 0.5, at every level, its bars worked out from its length at the piece's tempo. Its row has mute, solo, gain, and the switches; the roll shows its waveform against the bars; under *This piece* are its recorded tempo, bars, first downbeat, fades, and what it keeps. A file of the same name brought in again replaces the sound and keeps the settings. `RecordingEdit` is the `Recording`'s fields, its placement, and the file's `facts` (bytes, seconds, channels, SHA-256).
  - **What a stinger silences** is a dialog on the stinger's group (*Silences*): a box for every layer and recording, all or none, or as the score has it (`PieceEdit.stingers`, `Desk.editStinger`).
  - **Everything needed to put it into the game, in one file.** *Save everything to send* writes a zip (`Desk.bundle`, §26): `session.json`, `what-changed.txt` (the list), `recordings/<file>` for every sound file a session uses, and `midi/<piece>.mid` of each changed piece as the desk now has it. `openBundle` (or the zip dropped on the page) restores all of it on another machine. **The list** (`report`) now names each new part and whether it is a layer or a stinger's part, where each part plays (levels and themes), what each stinger silences against what the score has, and for a recording every number the score needs plus the file's size, length, channels, and SHA-256, ending with the sound files that go with it. *Save the session alone* is the old `.json`.
  - **The fade bar** shows on the timeline as a slope, and the why-line says what is fading out.
- **Checked** (2026-12-16) in a headless browser on Behemoth's content: a MIDI file with three tracks the score lacks (`Track 44`, `Extra Timpani` with a note in the siege tank's bars, `Synth pad (moog)`) came in with no red lines, as three layers and `siegeTank.4`; a theme switch gave one to the last stand; a WAV became a recording (4 bars at 138), was added to the siege tank's silences, played, and fell with the level (the fade bar, then one level down, then resting); the zip held the four kinds of file; after a reload the recording was decoded from the browser's store; a battle opened with `?desk` read the session and the file with nothing refused.
- **Gotcha:** `Desk.refresh` writes the revised piece over the live one in place (so the player hears it): it has to delete what the revised piece no longer has first. A removed last recording stayed on the live piece until this was found by a test.
- **Gotcha:** a decoded file is at the browser's sample rate whatever the file's, so the desk doesn't report one; the file's own is in its header, and the SHA-256 says which file was heard.
- **Checked** in a headless browser on Behemoth's content (dev server and the built site under its subpath): the page opens with no errors at 1600×1000 and 1280×720, a piece plays and climbs to level 3 with the heat, a theme and a scripted run play, settings changed while it plays are taken up (a mix level, a hall length that rebuilds the engine, a part's gain) with the music still running, a MIDI file goes in through the page's own file input and is listed, the session survives a reload, and the game opened with `?desk` plays with it.
- **Gotcha: tables are changed in place, so a game's instruments must read them when a note is played**, not copy a number out at load. Behemoth's orchestra was rewritten that way (its numbers moved into tables; the renders before and after are the same).
- **Gotcha:** the desk is live only: it uses timers and `requestAnimationFrame`, so nothing in it can be rendered offline. What it plays goes through the same player and engine a render uses.
- **Gotcha:** a rebuild starts a second engine while the first rings out for eight seconds: dragging a hall slider costs two halls for that long.
- **Limits:** one game's content so far; Snowline's and Deadhead's music could be put on it (each needs its numbers in tables first). The desk never writes a game's source: a session's changes go into the scores and tables by hand, from `report`. A recording plays in a game only from the desk's session (`?desk` in Behemoth): no game ships one yet, so no game has a loader for a shipped sound file, and no offline render plays one (the first recording put into a score needs both). No person has heard a recording through it, or the fade bar.

## 26. A zip archive, written and read
`after the plan` · `e751dcd` · `tests/zip.test.ts` (4)

`src/zip.ts`, pure apart from the browser's `DecompressionStream` on the way in: `zip(entries)` writes named files as a zip, stored, not compressed (sound files and MIDI gain little, and it needs no library), with UTF-8 names and a fixed date so the same files give the same bytes; `unzip(bytes)` reads one back, stored or deflated (so an archive a person re-zipped with their own tool still opens), passing over folders, and throws `not a zip archive` for anything else. `crc32`. For the sound desk's *Save everything to send* (§25).

