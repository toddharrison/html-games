# TODO

Open work on the shared sound engine and the hand-off between sessions. See [../CLAUDE.md](../CLAUDE.md) for the rules. **Only open items live here:** what is built is in [FEATURES.md](FEATURES.md).

## Hand-off notes
- **Bandstand's releases are automated (`96597b6`; FEATURES §23 "Releases are a tag", the plugin's README "Releasing"):** a tag `bandstand-vX.Y.Z` builds and publishes the pre-release; `scripts/bandstand.mjs status` says when one is owed; Behemoth's `music:kit` fetches the newest release's Windows build and warns when it is behind. **Bandstand 0.2.1** (2026-12-16, tag `bandstand-v0.2.1`: *Juggernaut* in the Part list) is the first release made this way.
- **What the composer's first sessions on the desk asked for is built (2026-12-16, `e751dcd`, released with Behemoth Protocol 0.22.0; FEATURES §18–§21, §24–§26):** the user brought five points back from using Behemoth's desk with him. (1) A MIDI file with tracks the score doesn't have now comes in playing, each new track on a voice from its name or the game's default, split into a new layer and new stinger parts by where its notes are, with switches for levels and themes. (2) **Recordings**: a WAV or MP3 beside the notes, locked to the bar clock, following the tempo (speed, or keeping its pitch), faded in and out, placed like a layer. (3) *Save everything to send*: one zip of the session, the list in words, the sound files, and the changed pieces' MIDI. (4) What each stinger silences can be set. (5) **The fall has a fade bar**: a level holds one more bar and what is leaving fades over its second half; this changes every game's music on the way down (Behemoth is the only one with levels). Behemoth's renders are the same before and after except at the falls. Checked in a headless browser and by offline measurement; **not heard by anyone.** **Next:** the user's and the composer's use of it (Behemoth's PLAYTEST); my calls are provisional (Behemoth's SPEC §15 "The sound desk", Q68).
- **The sound desk is built (2026-12-12, `369b9c0`, released with Behemoth Protocol 0.17.0; FEATURES §25):** the user's request for a sound dashboard to work with Behemoth's composer. `src/desk/` is the desk, general for any game; Behemoth's content is `games/behemoth-protocol/src/audio/desk.ts`, on its page `sound.html`, and its battles read the saved session behind `?desk`. For it the engine got `retune()`, the player `onBar`, `only`, `cue`, `rebuild`, and a tempo read each bar (§20, §21), with Behemoth's renders the same before and after. Tried in a headless browser only. **Next:** the user's and the composer's use of it (Behemoth's PLAYTEST); my calls about it are provisional (Behemoth's SPEC §15 "The sound desk").
- **A composer is to revise the music as MIDI (the user, 2026-12-10): Reaper on Windows, Behemoth's pieces first.** Built for it (`7b5f76b`, released as Bandstand 0.2.0, tag `bandstand-v0.2.0`): the round trip (FEATURES §24: a piece out as a MIDI file of named tracks and back as notation), notation that carries any velocity and can be written from notes (§18), a MIDI reader (§22), the plugin's Part picker (§23), and in Behemoth the scripts, the composer's guide, and the kit (`npm run music:export` writes `renders/composer/`; its FEATURES §13 "Out to a DAW and back"). The Mac plugin is rebuilt and installed with the picker and the fix below. **Next: the user sends him the kit** (`npm run music:kit -- --plugin <the Windows Bandstand.vst3>` in Behemoth zips it with the plugin; the Windows build is the *Bandstand plugin* workflow's, and is on the release). When a file comes back: `npm run music:import -- <file>` in the game.
- **The plugin is given out under JUCE's own licence at its free tier (the user's choice, 2026-12-10: "let's use the free tier for now"),** so nothing here is open-sourced and the repo stays all rights reserved. He had first said the sound library could be open-sourced instead; that would have taken the AGPLv3 for all the plugin is built from (`plugin/` and each game's `band/`). The free tier's limit is yearly revenue ($20,000 when read, 2026-12-09); the plugin's README says so.
- **Fixed 2026-12-10: a click in the plugin's voice list didn't show until the window was reopened** (FEATURES §23's gotcha).
- **Bandstand, the DAW plugin, is built (2026-12-09, `ec2ae4e`; FEATURES §23, [plugin/README.md](../plugin/README.md)):** the games' instruments as a VST3 and an Audio Unit, with a band for each game that has music (each game's port is its own: `games/<slug>/band/`): Behemoth's orchestra, Deadhead's four players, Snowline's two voices. Built and installed on the user's Mac (`~/Library/Audio/Plug-Ins/VST3` and `Components`), measured against the game's render, passed by `auval`. Built for Windows by the *Bandstand plugin* workflow, where it passes its self-test (which, since the first builds came out with no voices in them, opens the built plugin itself: FEATURES §23's first gotcha). **Not yet heard by the user, and not yet opened in a DAW by anyone, on either system.** "Bandstand" is a name I gave it; the user hasn't chosen one.
- **Crackle on a slow Mac (2026-12-07):** a friend on an old Intel Mac heard Behemoth's sound crackle and some sounds break up; Snowline played clean. The bench now reports the busiest 0.1 s (FEATURES §6). This Mac: Behemoth's skirmish averages 12.6% of a core but peaks at 35% (music alone 10% / 20%), Snowline's busiest scene 9.4% / 20%. Fixed in the game: the master limiter left on Phaser's output after every battle (`762df00`), and a larger output buffer (`latencyHint: 'playback'`, `8de057d`; released in Behemoth 0.13.1). If a slow machine still crackles, the next step is a lighter sound there (Behemoth TODO, "Known bugs").
- **The five-step plan is finished (2026-11-29):** the tooling, the core, held sounds that rest, one-shots and the voice pool, and music are all the package's, and both games run on them (FEATURES §1–§22). Committed (`b6ede6c`, `0a486cc`, `975018d`, `612567c`), and released with Behemoth Protocol 0.10.0 and Snowline 0.6.1 (2026-11-29).
- **Since the plan:** the music player's tempo can follow the game (`pace`, FEATURES §21; `73441e4`, in the same release). Behemoth uses it for its speed and its last stand.
- **Nothing is owed.** What is left is the list below. Most of it waits on the user's ear or on a second game wanting it; the first thing worth doing unasked is the dice carried by the engine instance.
- **Waiting for the user's ear, in the games' playtest queues:** Snowline's held sounds resting, and its sound stopping in a hidden tab; Behemoth no longer dropping sounds at the cap, what the cap does when it is reached, its held weapon sounds after a rest, and its music after the move.
- **What the benchmark has shown** is in FEATURES §6. Run it before and after anything meant to change a cost, with nothing else busy.
- **The rule that has caught two mistakes:** anything said to be inaudible or unchanged gets rendered both ways before it's believed. It caught the voice-cap fix cutting a lone shot's echo, and the first rest check comparing a render with itself.

## Open work

### Needs the user's ear
Each changes what is heard: render it both ways and let the user choose.
- [ ] **Behemoth's held noise onto long folded stereo loops.** Its weather, holds, and engine rumble loop 2 s of mono noise; Snowline's 5/7/9 s folded stereo loops are the better kind for anything held.
- [ ] **Snowline's valley reverb onto the banded tail** (its impulse is noise that darkens as it goes; the banded tail lets the lows roll on longer). Only if the user wants the valley to sound different.
- [ ] **Snowline's `burst` and `blip` onto the layered voice.** Their envelopes are another shape (exponential up and down), so every effect and call would change a little. The solo clips before and after are the comparison.
- [ ] **Fewer copies where the ear can't tell:** Snowline's rain plays ten loops and its swarm seven, and they are most of what a busy scene costs.
- [ ] **Behemoth's music made cheaper, only if its cost ever matters.** It is honest work (the notes), so cheaper means different. What each could save: fewer sawtooths to a string note (strings are 2.2 of the 10 points), a shorter hall (about 2 points for all of it), `detune` at k-rate (0.6). Rendering a piece's layers to loops when a battle loads would trade the notes' cost for memory and a wait; not measured.
- [ ] **Snowline's music back on** (`MUSIC_ON` in its `audio.ts`): the user switched it off (2026-11-28). The pieces play as they did.

### The sound desk (FEATURES §25)
- [ ] **A recording in a shipped piece.** Recordings play from the desk's session only (the desk, and a battle with `?desk`). The first one that goes into a game's score needs the file among the game's assets, a loader that decodes it when the music starts (the player takes `recordings(file)`), and the same in the game's offline renders (Node has no decoder: a WAV can be read with `src/wav.ts`; an MP3 would have to be converted, or the render run in the browser as Behemoth's are). Build it when the first session with a recording comes back.
- [ ] **Bandstand doesn't know the fade bar or recordings**, and needn't: it plays one voice from a DAW's notes. Nothing is owed there unless the composer wants to hear the fall in the DAW.
- [ ] If keeping pitch matters for rhythmic material: stretches cut at the recording's own zero crossings, or a granular stretch. Now it is for washes (FEATURES §20's measurement).
- [ ] A new stinger part is known by its number, which follows the file's track order (FEATURES §24's gotcha). If the composer's exports reorder tracks, key the desk's edits for new parts by track name.
- [ ] **From a session into the source.** A session's changes are put into a game's scores and tables by hand, from the desk's list (*What I changed*, or a saved file opened on the desk). If sessions come back often, a script that prints a saved file's `report` in Node (or writes the notation into the score) is the next thing; not built, not asked for.
- [ ] **The other games' music on it.** Snowline's and Deadhead's instruments hold their numbers in code; each would need them in tables first, and a `DeskContent`. Only if the user wants it.
- [ ] **Used once by the user and the composer (2026-12-16), which is where the five points above came from.** What was built for them has only been driven by a headless browser, which can't hear: their next session is the test.

### The composer's round trip (FEATURES §24)
- [ ] **Reaper, on Windows:** nobody has imported a piece's file there, loaded Bandstand on its tracks, or exported it again. The exchange rests on Reaper naming tracks from the file and writing the names back; the guide's steps for it (Behemoth's `docs/composer.md`) are written from what Reaper is known to do, not from trying it. The first file that comes back is the test.
- [ ] **Applying a returned file to the scores.** The import prints changed parts as notation; putting them into a game's score is by hand. Decide when the first file is back and it is clear how much changes: for Behemoth, whether a part changed in one piece that is built from shared code (the siege tank's, the last stand's) is split off for that piece.
- [ ] If setting up forty tracks by hand is too slow: the plugin could offer the part its track is named for (JUCE's `updateTrackProperties`, if Reaper sends VST3 track names), or the export could write a Reaper project. Neither can be tried on this Mac.
- [ ] Flats in written notation where a score is in a flat key (`notate` writes `C#` and `F#`: FEATURES §18's gotcha), if the scores that come back read badly.
- [ ] Deadhead's and Snowline's pieces out the same way, when the composer gets to them: each needs its own scripts and its band's `parts` (their scores aren't `Piece`s as written: Deadhead lays its out with `pieceOf`).

- [ ] The kit is 30 MB zipped (`npm run music:kit` in Behemoth), most of it the six renders as MP3s and the plugin: too big for mail (it went out as a file on a GitHub release both times). Shorter renders or a lower bit rate if that gets in the way.

### The DAW plugin (FEATURES §23)
- [ ] **The user's ear and a DAW:** load it in GarageBand (and on Windows), play the voices, and say what is off. Nothing but measurements stand behind it so far.
- [ ] **Windows, in a DAW:** the workflow's build passes its self-test, but nobody has loaded the VST3 in a Windows DAW or seen its window there. `plugin/build.ps1` itself has only run on GitHub's runner.
- [ ] **A voices render in Deadhead and Snowline** (each player alone, as Behemoth's `render:music -- --voices`), so their bands can be measured again after a change. They were measured once, by a scratch script.
- [ ] A name, if "Bandstand" isn't it (`kPluginName`, `PRODUCT_NAME`, the bundle id and the four-letter codes in `plugin/CMakeLists.txt`: changing the codes makes it a different plugin to a host).
- [ ] If matching the game's mix in a full arrangement matters: a mode where one instance plays the whole band (MIDI channel picks the voice), so the glue compressor works on the sum as it does in the game.

### Worth doing unasked
None of these should change a sample: render before and after.
- [ ] **The dice carried by the engine instance, not a module:** Snowline's `Kit` gets its own `random`, and `random.during` (FEATURES §4) goes away. (`Drift`, `Gusts`, `Loop`, `Every`, and the music's `Band` already take theirs.)
- [ ] **Behemoth's `Hold` and its engine, reactor, weather, and train loops built on `Layer` and `Loop`.** They are hand-built graphs with their own channels; `Layer` would need to take a channel it's given. Its weather and train loops would then rest when silent, as its `Hold`s do (each exists only in a battle that has one, so there is little to save).
- [ ] **Behemoth's channels moved after they're made by `channel.move`, sends included** (its train loops are made at a nominal distance to work round the fixed cab send).

### Measure first
- [ ] **Recordings decoded on first use**, not all 58 on Snowline's first click. Measure the memory before deciding (by arithmetic about 68 MB decoded: FEATURES §6).

### When a second game wants it
Each has one user now; a second is what would shape it.
- [ ] Where volumes and mute are kept (Snowline's settings store, Behemoth's `mute.ts`), behind one small interface the game supplies.
- [ ] Snowline's `Held` (a recording in copies, each coming and going).
- [ ] Behemoth's `crackle` and Snowline's textures as one "many small events" generator.
- [ ] Behemoth's instrument helpers that roll (`burst`, its noise source) into `src/music/patch.ts`: they need the band's dice passed in.
- [ ] Snowline's one-shots through a voice pool: it has no cap at all, and nothing has shown it needs one.

## Later, if wanted
- Sound captions for Behemoth from its cues, as Snowline has from its hearing.
- An AudioWorklet for one thing only, if the benchmark ever shows a need (a noise source, a many-partial struck-metal voice). Not as the engine: the browser's own nodes are compiled code.
