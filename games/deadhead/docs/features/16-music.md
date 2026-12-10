# Features: the band

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Design: [SPEC 18.5](../spec/18-presentation.md). The numbers *(tuning)* are `MUSIC` in `src/content/music.ts` and the levels in `src/platform/music.ts`. Read [packages/sound/CLAUDE.md](../../../../packages/sound/CLAUDE.md) before changing any of it.

## §132. The band and its tunes
`f95d15e · SPEC 18.5 · the user, 2026-12-05 ("create some simple background western style music")`
- **The tunes**, `src/content/music.ts` (pure data, no imports): `TUNES` (`berth`, `lane`, `trail`), each `{ moods, tempo, beats, phrase, parts, form }`. A part is a voice, a gain, and `phrase` bars of notation (`shift` gives a line to a lower voice); a form entry is who plays in one pass, and optionally which bars (`from`, `to`). `MUSIC`: the gaps and fades.
- **The sim's word**, `src/sim/hearing.ts`: `Hearing.music` `{ mood: 'berth' | 'lane', hush }`.
- **The band**, `src/platform/music.ts`:
  - `pieceOf(tune)` lays every part out bar by bar through the whole form as one level of a sound-package `Piece` (silent bars where a part sits out), so the tune plays through once with no director hysteresis; it throws if a part isn't `phrase` bars or the form names no part. `tuneSeconds`.
  - The instruments, a note at a time: `guitar` (a picked-string wave through a low-pass that mellows in 0.6 s while the note rings on, and a tick of noise for the pick), `bass` (a triangle and its octave), `whistle` (a sine that slides up into pitch or from the note before, a waver once settled, breath round it), `harp` (two reeds a hair apart, bent in, a hand's flutter). `bandOf(random)`: seats (the guitar's box and the mouth organ's tin as `eq` inserts, the whistle's `echo`), the open-air tail (`sky`, `bandedTail`), `MUSIC_LEVEL` 0.075.
  - `playTune(ctx, out, tune, random, at)` returns `{ tick, fadeOut, stop, over }`. `musicBox(ctx, out, random, start?)` is who decides: `update(music, now)` once a frame on the audio clock (no timers), `setOn`, `playing`.
  - `tuneMidi`, `GM`.
- **Live**, `src/platform/sound.ts`: `liveSound` makes the box beside the ship's sound on the same context and `dice()`; `setMusic`. `renderTune(id, seed)`: a seeded offline render.
- **The switch**: `deadhead/music` (`platform/storage.ts`), *Music: on / off* at the log's head (`ui/hud.ts`).
- **Dev hook**: `window.deadhead.renderMusic(id, seed)`.
- **`npm run music [-- <tune...>] [--seed N]`** (`scripts/music.mjs`): each tune to `renders/music/<id>.wav`, `.png`, `.mid`, with its level, peak, and bands; non-zero if one clips, holds a NaN, or two renders of a seed differ.
- **Measured** (seed 1): berth 120 s, −36.1 dB RMS, peak −16.4; lane 131 s, −38.4, −18.0; trail 114 s, −35.9, −17.1. The ship for comparison: −50.7 docked, −34.6 under way. Checked in a browser: the waltz starts about 10 s after the first click in port, the switch fades it and is kept, no page errors.
- **Gotcha:** `playBar` rolls twice a note and the pick's noise and the sky are rolled once a context, so a render repeats only on a seeded `roll`; `renderTune` seeds it for the whole render, as `renderShip` does (a game playing in the same page would roll the same dice meanwhile: render with the game still).
- **Gotcha:** nobody has listened to it yet but the numbers. The balance (the whistle 0.34, the mouth organ 0.7) and the tunes themselves wait on the user's ear.
- Tests: `tests/music.test.ts` (12, and the guard reads `content/music.ts`: the tunes parse, their length, every voice's reach, the form, a choice a mood, MIDI, the words; the sim's mood and hush; the conductor with a stand-in band: first tune, the gap, no repeat, hush, casting off, the switch).
- *Left:* more tunes; a tune for a place (a rich port, a ghost port) or a moment (paid off); a volume, not just a switch; the bar's own band heard from the bar tab.

### The band in a DAW (2026-12-09, `uncommitted`)
`band/Band.cpp` is the four instruments, their seats, the sky, and `bandOf`'s levels ported to C++ by hand for the sound package's plugin (Bandstand: the package's FEATURES §23), so each plays from a MIDI track; `band/README.md` has each part's voice and gain for playing a tune's `.mid` through it.
- **Measured** against a render of each player alone by the game's own instruments (the same notes, each note's length known): within 0.2 dB RMS and 1 dB in each octave band.
- **A keyboard doesn't know a note's length.** The guitar and bass ring for a time worked out from it (the plugin's *Note length* gives it); the whistle and mouth organ ease down over it (over a second, from a keyboard).
- **Gotcha:** a second copy of the band. A change to `platform/music.ts` is owed there too.

