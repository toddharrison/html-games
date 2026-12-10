# The battle orchestra as a band

`Band.cpp` is the battle orchestra of [src/audio/music/orchestra.ts](../src/audio/music/orchestra.ts) ported to C++ by hand, for the sound package's DAW plugin ([packages/sound/plugin](../../../packages/sound/plugin/README.md): how to build it, use it, and check it). The sixteen voices, their seats, the hall, and the bus's levels (`BAND`), under the game's own names (`renders/music/voices.txt`).

**Keep it in step.** A change to an instrument, a seat, the hall, or `BAND` in `orchestra.ts` needs the same change here, then the check in the plugin's README ("Checking a band against its game"). Each voice in `Band.cpp` is laid out like the instrument it mirrors.

## Writing the music in a DAW

`npm run music:export` writes each piece as a MIDI file made to be changed and sent back, with [a guide for a composer](../docs/composer.md) (FEATURES §13 "Out to a DAW and back"). Each track is set up by picking its part in the plugin's **Part** menu, which is `Parts.inc`: every part of every piece with its voice and gain, written from the scores by `npm run band:parts`. **Run it after changing a score** (a test fails until you do), and rebuild the plugin.

## Playing the game's rendered MIDI

`npm run render:music` writes a `.mid` beside each piece's demo, a whole run of the piece as a battle plays it, a track per layer: for listening, not for sending back. The Part menu doesn't suit these files (their velocities are levels, not dynamics). For each track: an instance of the plugin, **Velocity is** set to *the level*, and the voice and **Part gain** below (they are `layer(voice, gain, …)` in [scores.ts](../src/audio/music/scores.ts), which is the source if this table has fallen behind; as of 2026-12-09).

| Layer | Voice | Part gain | Pieces |
|---|---|---|---|
| `pulse` | legno | 0.8 (0.75 in *Foundry* and *Mirage*) | all |
| `drone` | tremolo | 0.15 | all |
| `ground`, `siegeTank.ground` | strings | 0.22 | all |
| `high` | strings | 0.3 | *Advance*, *Whiteout*, *Foundry* |
| `bass` | basses | 0.22 | all |
| `timpani` (`drum` in *Mirage*) | timpani | 0.45 (0.4) | all |
| `snare` | snare | 0.35 (0.3 in *Mirage*) | *Advance*, *Foundry*, *Mirage* |
| `brass` | brass | 0.5 (0.35 in *Ashes*) | *Advance*, *Foundry*, *Ashes* |
| `answer` | horn (lowBrass in *Foundry*, reed in *Mirage*) | 0.3 (0.28 in *Whiteout*) | all |
| `harmony` | lowBrass (choir in *Whiteout* and *Ashes*) | 0.22 (0.28) | all but *Mirage* |
| `horns` | horn (lowBrass in *Ashes*) | 0.35 | *Whiteout*, *Mirage*, *Ashes* |
| `choir` | choir | 0.5 | *Whiteout*, *Ashes* |
| `reed` | reed | 0.5 | *Mirage* |
| `glint` | bells | 0.35 | *Whiteout* |
| `toll` | bells | 0.45 | *Ashes* |
| `hammer` | anvil | 0.5 | *Foundry* |
| `tamtam` | tamtam | 0.4 | all |
| `cymbal` | cymbal | 0.3 | all |
| `swell` | swell | 0.3 | all |
| `siegeTank.march` | lowBrass | 0.6 | all |
| `siegeTank.treads` | timpani | 0.38 | all |
| `lastStand.gallop` | legno | 0.8 | all |
| `lastStand.drums` | timpani | 0.4 | all |
| `lastStand.snare` | snare | 0.3 | all |
| `lastStand.fanfare` | brass | 0.5 | all |
| `lastStand.fanfare.low` | lowBrass | 0.3 | all |
| `lastStand.crash` | cymbal | 0.3 | all |

The stingers' parts (`siegeTank.0` and so on) are in `scores.ts` too.

Two voices need a second setting, because the export writes the unpitched voices as General MIDI drums (a fixed key, a short fixed length):

- **anvil:** exported at G#3, struck in the game at D5. Set **Transpose** to +18.
- **swell:** it grows for the note's length, which the export doesn't keep. Set **Note length** to the written length: in *Advance* 2 beats into bar 9 (0.87 s) and 3 into bar 1 (1.30 s), 2 beats in *Ashes* (1.36 s), 3 in *Whiteout* (1.36 s) and *Foundry* (1.02 s), 4 eighths in *Mirage* (0.91 s). The last stand's stinger rolls for a whole bar.
