# @html-games/sound

The sound engine the games share, built in five steps out of what Behemoth Protocol's and Snowline's sound systems each do best (what is still open: [docs/TODO.md](docs/TODO.md)). **It holds the tooling** (rendering a game's sound offline, measuring it, comparing two renders, benchmarking what it costs), **the core both games' sound stands on** (noise, the reverb tail, placement, the master chain and the mix's layers, the interval scheduler, a live context's life, held sounds that rest when they can't be heard, the layered one-shot voice, and the pool that says which voices play), **and music** (scores as data, the director, the bus, the player, MIDI export, and a piece out to a composer's DAW and back: `src/music/`, imported as `@html-games/sound/music`). **It also holds the sound desk** (`src/desk/`, imported as `@html-games/sound/desk`; [docs/FEATURES.md](docs/FEATURES.md) §25): a page for working on a game's music while it plays, general for any game, with a game's own pieces, tables, and controls as its content.

This is a workspace in the html-games monorepo, beside the games. The repo-wide rules are in the root [CLAUDE.md](../../CLAUDE.md). **Paths here are relative to `packages/sound/`.**

## Starting a session
1. [docs/TODO.md](docs/TODO.md): the hand-off notes and what is still open, by what each item waits on. What the benchmark has shown is in [docs/FEATURES.md](docs/FEATURES.md) §6.
2. The [docs/FEATURES.md](docs/FEATURES.md) entries for what you touch: code pointers and gotchas.
3. The game's own sound docs for whichever game you are porting (Behemoth: `docs/features/13-sound.md`, `13-music.md`, and "Offline audio rendering" in `01-dev-tools.md`; Snowline: `docs/spec/12-sound.md` and `docs/FEATURES.md` §21).

## What goes here, and what stays in a game
- **Here:** what any game's sound needs: the context and buses, noise and impulses, voices and their placement, held sounds, scheduling, the music engine, and the tools to render and measure all of it.
- **In the game:** what its sound *is*: recipes, instruments, scores, recordings, mix levels, and the pure code that decides what is heard (Behemoth's `cues.ts` and `music/heat.ts`, Snowline's `sim/hearing.ts`).
- **The sound desk is general.** What it shows comes from a game's `DeskContent`; nothing in `src/desk/` names a game or one of its voices. A game's numbers reach it as tables the game's own code reads when a note is played.
- The package never imports from a game.

## The DAW plugin
`plugin/` is **Bandstand**: the games' instruments as a VST3 and an Audio Unit ([plugin/README.md](plugin/README.md): building, using, checking, adding a band; [docs/FEATURES.md](docs/FEATURES.md) §23). It is C++, apart from everything else here: nothing in `src/` or `scripts/` knows of it, and `npm` doesn't build it.
- **A band is a game's instruments ported to C++ by hand, and it lives in the game:** `games/<slug>/band/Band.cpp`. The plugin's build finds every one (`games/*/band/*.cpp`) and each adds itself; nothing in `plugin/` names a game.
- **A change to a game's instruments, seats, hall, or band needs the same change in its band**, then the measurement in the plugin's README. A change to `src/music/engine.ts`, `inserts.ts`, or `patch.ts` that changes the sound needs it in `plugin/src/dsp/` (`Engine`, `Patch.h`, `Bus`).
- `plugin/src/dsp/` is portable C++17 with no framework or platform calls (it has to build on Windows, which can't be tried from this Mac: the *Bandstand plugin* workflow does). Only `plugin/src/plugin/` uses JUCE.
- **Measured, not heard:** a port is right when `band-render` measures like the game's own render, voice by voice.

## Rules
- **Written to Snowline's stricter TypeScript rules**, so both games can use the source as it is: imports carry the `.ts` extension, erasable syntax only (no enums, namespaces, or constructor parameter properties), no third-party runtime dependencies. Node runs any module directly.
- **`src/` is what a page loads; `scripts/` is Node tooling.** Keep `src/wav.ts`, `stats.ts`, `random.ts`, and `bench.ts`'s arithmetic pure (no browser or Node API), so scripts and tests use the same code the page does.
- **Everything that makes sound takes a `BaseAudioContext`**, so the same graph plays live and renders offline. A live-only path can't be rendered, measured, or compared.
- **Every roll goes through a `dice()`, never `Math.random`.** Live it is `Math.random`; a render seeds it. This is what makes two renders of the same code the same sound.
- **Time is the audio clock.** No `setTimeout` or `setInterval` for anything a render has to reproduce (a voice's end, the next bar): a render runs many times faster than the wall clock. A timer may only *call* something that reads the audio clock (the music player's `run` ticks it; a render ticks it from its steps).
- **Schedule just ahead, never a whole piece up front.** A graph holding every pending note renders four times slower.
- **Measure before and after.** A change meant to leave the sound alone: render before, render after, `scripts/compare.mjs`. A change meant to make it cheaper: `npm run bench:sound` in the game, before and after. Claude can't hear the result; the numbers stand in until the user listens.

## Lessons the engine is built on
Each was learned the hard way in one of the games. A new piece of the engine has to honor them.

| Lesson | Rule |
|---|---|
| A ramp after a plain `.value =` ramps from time 0 | Anchor every ramp with `setValueAtTime` first; envelopes come from helpers, not raw ramps |
| A `StereoPanner` treats a mono input and a stereo one differently (3 dB) | Channel inputs are forced to two channels |
| A convolver normalises its impulse by RMS, so the reverb's loudness follows the impulse's length | Reverbs are levelled to a target, not by ear after a length change |
| LFOs and loops never stop on their own | Every running source belongs to something that stops it |
| A 4-second noise loop can be heard coming round; one loud event in a loop comes round like a clock | Long loops with folded ends, levelled and crest-limited |
| Filtered noise at a steady level is static | Nothing holds a level or keeps time: wandering values (`Drift`, `Gusts`) are first-class |
| Hard-left and hard-right copies cancel in mono | Width is added as a side signal; check `correlation` |
| A whole sound's spectrum hides its attack | Measure the first tenth of a second on its own (`slice`) |
| A part turned down in the mix went dull with it | Tone follows how hard a sound is played, level follows the mix |
| Ducking under rapid small sounds pumps | Only big sounds duck the music |
| Sudden changes sound wrong ("rain much too sudden") | Every parameter move is smoothed |
| A loop left running at zero gain is still worked out sample by sample: a valley of them cost a tenth of a core in silence | A held sound rests when it has faded to nothing (`Layer`), and wakes where it would have been |
| A delay or filter whose only input goes away drops to one channel, and a browser resets it when its channel count changes: a lone shot's echo was cut | Anything with a tail that many voices feed (delays, their filters) is held at two channels (`channelCountMode: 'explicit'`) |
| The music's bars were planned by a timer in play and by hand in each render: three copies of one clock | One thing keeps the bars coming, driven by a tick from whatever has one (`MusicPlayer`) |
| "It rings on in the shared delay lines regardless" was reasoned, not measured, and was wrong | A claim that something is inaudible or unchanged is checked by rendering it both ways (Behemoth's `letGoCheck`) |

## Commands
- `npm test -w @html-games/sound`, `npm run typecheck -w @html-games/sound`. The root `npm test` and `npm run typecheck` include them; there is nothing to build.
- `node packages/sound/scripts/stats.mjs file.wav [--from S] [--first S]`: a WAV's numbers.
- `node packages/sound/scripts/compare.mjs before.wav after.wav` (or two folders): whether a change altered the sound.
- In a game: `npm run bench:sound` (what its sound costs; Behemoth's takes `-- --music` for the music part by part), and its render scripts (Behemoth `npm run render:music`, Snowline `npm run listen`).

## Task tracking
As in the games: [docs/TODO.md](docs/TODO.md) holds open work and the hand-off between sessions; [docs/FEATURES.md](docs/FEATURES.md) lists what's built, with gotchas. Move a task from one to the other when it's done. Work that changes a game is also recorded in that game's own TODO and FEATURES.
