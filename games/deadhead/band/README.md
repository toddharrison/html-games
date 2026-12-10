# The band as a band

`Band.cpp` is the four players of [src/platform/music.ts](../src/platform/music.ts) (guitar, bass, whistle, harp), where each sits, the open air they play in, and the bus's levels, ported to C++ by hand for the sound package's DAW plugin ([packages/sound/plugin](../../../packages/sound/plugin/README.md): how to build it, use it, and check it).

**Keep it in step.** A change to an instrument, a seat, the sky, or `bandOf` in `music.ts` needs the same change here, then the check in the plugin's README.

## Playing a tune's MIDI

`npm run music` writes a `.mid` beside each tune, a track per part. For each track: an instance of the plugin, **Velocity is** set to *the level*, and the voice and **Part gain** below (they are the parts in [content/music.ts](../src/content/music.ts), which is the source if this table has fallen behind; as of 2026-12-09).

| Part | Voice | Part gain | Tunes |
|---|---|---|---|
| `guitar` | guitar | 0.8 | all |
| `bass` | bass | 0.7 (0.6 in *lane*) | all |
| `air` | whistle | 0.6 (0.55 in *trail*) | all |
| `reeds` | harp | 0.32 | *berth* |
| `answer` | harp | 0.5 | *lane* |
| `reed` | harp | 0.5 | *trail* |

The guitar and the bass ring for a time the game works out from each note's length, which the plugin can't read ahead: set **Note length** to the part's usual note (a beat: 0.63 s in *berth*, 0.91 s in *lane*, 0.71 s in *trail*).
