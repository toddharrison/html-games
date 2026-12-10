# Snowline's music as a band

`Band.cpp` is the two voices of [src/platform/music.ts](../src/platform/music.ts) (`line` and `drone`) and the line's echo, ported to C++ by hand for the sound package's DAW plugin ([packages/sound/plugin](../../../packages/sound/plugin/README.md): how to build it, use it, and check it).

**Keep it in step.** A change to a voice, a level, or the echo in `music.ts` needs the same change here, then the check in the plugin's README.

Playing a piece from a DAW:

- Both voices are shaped by a note's length (the line fades for 1.4 times it; the held note falls away the whole of it), so set **Note length** for the part: a beat or two for the line, the whole piece for the held note (7 to 10 seconds).
- The echo is three quarters of a beat of the DAW's tempo. The pieces' beats are 0.55 s (*fire*), 0.6 s (*view*), 0.7 s (*snow*), and 0.5 s (*rescue*): tempos of 109, 100, 86, and 120.
- **Part gain** at 1 is the game's own level.
- The game plays each piece from a root in whole Hz, a hair off concert pitch (*snow* by 2 cents); the plugin plays at concert pitch.
