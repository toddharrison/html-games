# @html-games/sound

The sound engine shared by the games in this repository, built from the two sound systems already written, [Behemoth Protocol](../../games/behemoth-protocol/)'s (layered one-shots placed by distance, adaptive music) and [Snowline](../../games/snowline/)'s (a valley's ambience driven by the simulation, recordings with synthesized stand-ins).

It holds the core both games' sound is built on (`src/noise.ts`, `impulse.ts`, `place.ts`, `mix.ts`, `schedule.ts`, `life.ts`, `held.ts`: held sounds that rest while they can't be heard, `voice.ts` and `voices.ts`: layered one-shots and the pool that says which play), music (`src/music/`: scores written as text, a director that plans each bar from the game's state, a bus of the game's own instruments, a player, MIDI export), and the tools both games use to work on sound nobody at the keyboard can hear:

- **Render** a game's sound offline, stepped the way the game steps it live, into WAV files (`src/offline.ts`, `src/wav.ts`).
- **Measure** a render: level, peak, how alike the two sides are, and per octave band how loud it is, how much it swells, and how much it is made of separate events (`src/stats.ts`, `scripts/stats.mjs`).
- **Compare** two renders sample by sample. Renders are seeded, so the same code gives the same sound and any difference is a real change (`src/random.ts`, `scripts/compare.mjs`).
- **Benchmark** what a game's sound costs: the audio thread's share of a core and the main thread's milliseconds, per second of sound (`src/bench.ts`).

A game imports the page-side code from `@html-games/sound`, music from `@html-games/sound/music`, and the Node tools for sound from `@html-games/sound/tools` (the headless browser a render runs in is `@html-games/tools`').

[plugin/](plugin/README.md) is apart from the rest: the games' instruments as a VST3 and Audio Unit for a DAW, in C++.

Rules and what is left to do are in [CLAUDE.md](CLAUDE.md) and [docs/TODO.md](docs/TODO.md).
