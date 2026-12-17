# Bandstand

The games' own instruments as a plugin for a DAW: a VST3 on Windows and macOS, and an Audio Unit on macOS (GarageBand and Logic load only those). Pick a voice of a game's band, play it from a MIDI track, and it sounds as it does in the game: the same patch, in the same seat, through the same hall and music bus.

![The control window](docs/window.png)

A game's instruments are code in the game (each builds a note out of Web Audio nodes), so the plugin plays a port of them to C++: a *band* for each game that has music.

| Band | Voices |
|---|---|
| [Behemoth Protocol](../../../games/behemoth-protocol/band/README.md): the battle orchestra | legno, strings, tremolo, basses, brass, lowBrass, horn, timpani, snare, tamtam, cymbal, swell, bells, choir, anvil, reed |
| [Don't Be a Deadhead](../../../games/deadhead/band/README.md): four players in the open air | guitar, bass, whistle, harp |
| [Snowline](../../../games/snowline/band/README.md): a line over a held note | line, drone |

"Bandstand" is a working name: it is `kPluginName` in `src/plugin/Processor.h` and `PRODUCT_NAME` in `CMakeLists.txt`.

## Getting it

**macOS.** Needs Xcode's command line tools and git. CMake is used if it's installed (`brew install cmake`); without it, `uvx` is used to run it, if that's installed.

    ./build.sh --install

That builds `Bandstand.vst3`, `Bandstand.component` (the Audio Unit), and `Bandstand.app` (it runs alone, for trying a voice without a DAW) in `build/cmake/Bandstand_artefacts/Release/`, and copies the two plugins into `~/Library/Audio/Plug-Ins/`. Restart the DAW. In GarageBand: a software instrument track, then the instrument slot, *AU Instruments > html-games > Bandstand*.

**Windows.** Needs Visual Studio 2022 or later with "Desktop development with C++" (it brings CMake) and git. In PowerShell:

    .\build.ps1

Then copy the `Bandstand.vst3` folder it names into `C:\Program Files\Common Files\VST3` and rescan plugins in the DAW (`.\build.ps1 -Install` from an administrator's PowerShell does the copy).

**Without a compiler:** the *Bandstand plugin* workflow (`.github/workflows/plugin.yml`) builds both on GitHub and keeps them as downloads on the run's page. It runs when the plugin or a band changes on `main` or on a branch named `plugin/...`, or by hand from the Actions tab. A released build is on the repository's Releases page ("Releasing", below). A Mac build downloaded that way is unsigned: clear its quarantine once with `xattr -dr com.apple.quarantine Bandstand.vst3` (or build it on the Mac, which needs nothing).

The first build fetches JUCE (the framework that makes it a VST3 and an Audio Unit) into `build/`, which git ignores. JUCE is licensed under the AGPLv3 or JUCE's own licence, and nothing of it is in this repository. **The plugin is built and given out under JUCE's own licence, at its free tier** (the owner's choice, 2026-12-10), not under the AGPLv3, which would mean giving the plugin's source out under it too. The free tier has a limit on yearly revenue ($20,000 when it was read, 2026-12-09): read JUCE's `LICENSE.md` and the licence it links before that changes, or before anyone else builds and gives the plugin out. There is no VST2: Steinberg no longer licenses it.

## Using it

One instance plays one voice: put one on each track. Every control is labelled in the window with what it does, and one the picked voice doesn't use says so. A host's own lists (automation lanes) show the same names, under *The note* and *The bus*.

**The note** is what a score decides note by note.

| Control | What it does |
|---|---|
| Voice | On the left: the bands at the top (click one to open it), and under them the open band's voices by the game's own names. |
| Part | At the top right, for a band whose game lists its pieces' parts (Behemoth's does): the pieces, each with its layers and its stingers' parts. Picking one sets the track up to play it: the voice, Part gain, *Velocity is the dynamic*, Transpose at 0, and Note length for a voice shaped by it. It shows the part until the voice or the gain is changed. |
| Velocity | A note's *dynamic*, which shapes its tone as well as its level: ghost (0.4) is velocity 80, plain (0.7) is 106, an accent (1) is 125 and up. The window says what a harder note does to the picked voice. |
| Part gain | The part's gain in the score (a layer's `gain`). A note's level is its dynamic times this; its tone doesn't change. |
| Velocity is | *The dynamic* for playing and writing. *The level* for a game's exported `.mid` files (below). |
| Slur joined notes | A note that starts as the one before it ends (or while it is still held), on another pitch, unaccented, and not part of a chord, gets no new attack: strings glide, a reed and a choir slide, brass only soft-tongues. |
| Transpose | Semitones added to every key. |
| Touch | How far each note's level strays from the last. 100% is the game's (Behemoth: 6 parts in a hundred either way). |
| Looseness | How late an entry may land. 100% is the voice's own raggedness in the game (a string section's 12 ms, a drummer's 2). |
| Attack | For bowed and sung voices: how much of a long note's swell-in is used. See "What isn't the game" below. |
| Note length | For a voice the game shapes by the note's length (Behemoth's cymbal swell grows for it; Deadhead's guitar rings by it; both of Snowline's voices fade by it): the seconds to take a note to last. |

**The bus** is what a game changes while a piece plays, and its fixed mix.

| Control | What it does |
|---|---|
| Duck | Dips the music as the game does under a big sound effect: down fast, back slowly, at the band's own speeds. Automate it. |
| Music level | The whole bus's level. 100% is the game's own (Behemoth's is 0.34: its music sits under its sound effects). A game fades this for a pause or an ending. |
| Hall | The room the band plays in. 100% is the game's: the voice's send into the hall's return. |
| Stage | How far from the centre the voice sits. 100% is its seat in the game; 0% is the centre (to pan it in the DAW instead). |
| Output | A trim after everything, for a level that suits a DAW. |
| Low cut | The bus's high-pass, if the band has one. |
| Glue compressor | The bus's compressor, if the band has one. Off, its fixed make-up gain stays, so the level doesn't jump. |
| Output level | A meter: what the plugin is sending to the track. |

**The keyboard** at the bottom plays the voice. Lower on a key is harder.

### Writing a game's music in a DAW

A game can write each of its pieces as a MIDI file made to be changed and sent back (the sound package's `pieceMidi`; Behemoth: `npm run music:export`, and [its guide for a composer](../../../games/behemoth-protocol/docs/composer.md)): a track for every part, named `part (voice)`, the loop first and then each stinger. Give each track an instance and pick its part with **Part**. Velocity in these files is the dynamic, as the plugin plays it by default. The DAW's export of the project is read back by the game (`npm run music:import`), which says what changed.

### Playing a game's rendered MIDI

A game's renders also include `.mid` files of a whole run of a piece as a battle plays it (the sound package's `writeMidi`), a track per layer. They are for listening, not for sending back. To hear one as the game plays it, give each track an instance and set:

1. **Voice** to the layer's voice.
2. **Velocity is** to *the level*, and **Part gain** to the layer's gain. The export writes velocity from a note's level (its dynamic times the layer's gain), so the plugin needs the gain to get the dynamic back, and with it the tone.
3. For an unpitched voice, nothing more: the export puts those on channel 10 at a General MIDI drum key, and the voice ignores the key. Its notes are also written short, whatever their length, so a voice shaped by its length needs **Note length** set by hand.

What each layer's voice and gain are is the game's: each band's README lists them (the table above links them).

### What isn't the game

- **A keyboard doesn't know how long a note will be; a score does.** Behemoth shortens a bowed or sung note's attack to two-fifths of a short note's length, and grows a cymbal swell for exactly the note's length. Here the first is the Attack control and the second is Note length. Everything else that a game schedules for a note's end happens when the key is let go. What each band does about it is at the top of its `Band.cpp`.
- **An echo a game times by its piece's beat follows the DAW's tempo** (Snowline's line: three quarters of a beat). One a game fixes in seconds stays fixed (Deadhead's whistle).
- **The glue compressor works on one voice.** In the game it works on the whole band summed, which pulls a loud tutti down by a few dB; a track alone seldom reaches its threshold. A full arrangement of instances will come out a little louder and less held together than the game. The fixed make-up gain is the same.
- **The hall is one roll of the dice.** The game rolls its hall's echoes and tail afresh each time it loads. Every instance of the plugin uses the same roll, so all the tracks are in one room.
- **6 ms of latency** (the compressor's look-ahead), reported to the host, which lines the track up.
- **Tempo, which layers play, and when** are the DAW's now: the director, the heat, and the bar clock aren't here.

## Releasing

A release is a tag. The workflow does the rest.

1. Set the version: `project(Bandstand VERSION X.Y.Z ...)` in `CMakeLists.txt`.
2. Write what is new under `## X.Y.Z: a headline` in [RELEASES.md](RELEASES.md), for whoever uses the plugin. The headline goes in the release's title.
3. Commit, and get it to `main`.
4. `git tag bandstand-vX.Y.Z`, and push the tag.

The *Bandstand plugin* workflow then checks that the tag, the version, and the notes agree (in seconds, before anything is built), builds both systems, plays every voice through each built plugin, and makes a GitHub **pre-release** with `Bandstand-X.Y.Z-Windows-VST3.zip` and `Bandstand-X.Y.Z-macOS.zip` attached. It is never marked "Latest": that stays with a game's release. It takes about a quarter of an hour. If the check fails nothing is released: fix it, move the tag (`git tag -f`, `git push -f origin bandstand-vX.Y.Z`), and it runs again. Run again for a release that already exists, it replaces the two files and leaves the notes.

- `node packages/sound/scripts/bandstand.mjs status` says which release is the newest and what a build is made from that has changed since (the plugin's source and every game's `band/`). **A band changed with no release since means the released plugin is behind its game**: the composer's Part list lacked a whole piece for two days in December 2026 before anyone noticed.
- `check <tag>`, `title <version>`, and `notes <version>` are what the workflow runs; they can be tried here first.
- A game's composer kit (Behemoth's `npm run music:kit`) fetches the newest release's Windows build by itself, and says so when that release is behind.

## Checking a band against its game

Claude can't hear it, and no two of a game's renders are alike sample for sample (every note rolls its own detune and timing), so a port is checked by measuring. `band-render` plays the game's own audition of its instruments through the port, laid out like the game's render of it:

    build/cmake/band-render behemoth-protocol /tmp/port.wav
    node ../scripts/stats.mjs ../../../games/behemoth-protocol/renders/music/voices.wav --from 30 --first 7.5
    node ../scripts/stats.mjs /tmp/port.wav --from 30 --first 7.5

(each voice has a 7.5 s slot, in the order of `voices.txt`; that is the fifth, the brass). Only Behemoth renders such an audition itself (`npm run render:music -- --voices`). Deadhead's and Snowline's bands carry an audition of their own, and were measured against the same notes played by the game's instruments through the package's `MusicEngine` in a headless browser, by a script that wasn't kept: a render script in each game that plays its voices alone would make that repeatable. `--keys` plays the same notes as key presses and releases, the way a DAW sends them; `--rate 96000` renders at another sample rate; `--hall n` and `--seed n` roll the hall and the notes again, to see how much of a difference is only the dice. What the port measured when it was made is in [the package's FEATURES](../docs/FEATURES.md) §23.

Two more tools. `bandstand-selftest` plays every voice through the plugin's processor as a host would and reports its level and what it costs; with `--plugin <path to Bandstand.vst3>` it then opens that built plugin itself, as a DAW does, and checks that every voice of every band is in it and sounds (the build scripts and the workflow run it that way after every build). `bandstand-snapshot out.png [voice]` draws the control window to a PNG without opening it, picking the voice once the window exists, as a click does (`cmake --build build/cmake --target bandstand-snapshot`). On a Mac, `auval -v aumu Bnds Htmg` is Apple's own check of the Audio Unit.

## Adding a band

1. Write `games/<slug>/band/Band.cpp`: a `snd::Voice` for each instrument, built from `src/dsp/Primitives.h` (the Web Audio nodes' equivalents) and `src/dsp/Patch.h`; the seats; the hall; the bus's numbers; the game's audition if it has one; and one `BandEntry` at the end. Behemoth's is the model. The build finds it (`games/*/band/*.cpp`): nothing in this package names a game. (Because nothing names it, a linker would leave it out of a library: the build hands each band's object file to every program's own link, `with_bands` in `CMakeLists.txt`. A new program in the build has to call it.)
2. Build, run `band-render` against the game's own render, and fix what doesn't measure the same.
3. For the Part menu: write the game's pieces' parts to a file with the sound package's `bandParts`, include it in the band as its `parts` (Behemoth's `Parts.inc`, written by its `npm run band:parts`), and give the game a test that the file is what its scores make.

A change to a game's instruments needs the same change made in its band.

## Where things are

- `src/dsp/`: the sound, in portable C++17 with no framework: `Primitives` (oscillators, filters, envelopes, the panner, as Web Audio's nodes behave), `Patch.h` (what a note is patched from), `Bus` (the convolver, the compressor, the banded tail), `Band.h` (what a band supplies), `Engine` (one voice through the band's bus, from MIDI).
- `src/plugin/`: the JUCE plugin: `Processor` (parameters, MIDI, an engine for each band) and `Editor` (the window).
- `tools/`: `render.cpp`, `selftest.cpp`, `snapshot.cpp`.
