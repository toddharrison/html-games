# TODO

Open work on the shared sound engine and the hand-off between sessions. See [../CLAUDE.md](../CLAUDE.md) for the rules. **Only open items live here:** when a step is done, move what was built to [FEATURES.md](FEATURES.md) and delete it here.

## Hand-off notes
- **Steps 1 to 3 are committed (`b6ede6c`, `0a486cc`); step 4 is built and uncommitted (2026-11-29).** Step 4: the layered one-shot voice, the voice pool (on the audio clock; at the cap the quietest is cut short for a louder sound), and variation and spacing are the package's (FEATURES §15–§17), and Behemoth's effects are on them. Its held weapon sounds rest once faded. 115 tests here; both games' tests, typecheck, and build pass; the effects audition renders the same before and after.
- **Waiting for the user's ear (the games' playtest queues):** Snowline's held sounds resting, and its sound stopping in a hidden tab; Behemoth no longer dropping sounds at the cap, and what the cap does when it is reached.
- **The exact next step: step 5, music.** First find where the music's 10.6% of a core goes, part by part (the hall's convolver, the ensemble inserts, the notes), before moving anything. Then the score notation, director, engine, player, ducking, and MIDI writer into the package, the instruments and scores staying in Behemoth.
- **The rule that has caught two mistakes:** anything said to be inaudible or unchanged gets rendered both ways before it's believed. It caught the voice-cap fix cutting a lone shot's echo, and the first rest check comparing a render with itself.

## What the benchmark says (2026-11-29, this Mac; `npm run bench:sound` in each game)
The plan below is ordered by these, not by the guesses made before measuring.

| Game | Scene | Audio thread (share of one core) | Main thread |
|---|---|---|---|
| Snowline | Nothing to hear at all | 12.7% | 1.6 ms/s |
| Snowline | A still meadow | 13.2% | 1.7 ms/s |
| Snowline | Forest in rain | 13.6% | 2.1 ms/s |
| Snowline | Dusk by the water (insects, fire, birds) | 15.1% | 2.7 ms/s |
| Snowline | Thunderstorm by the falls | 13.9% | 2.4 ms/s |
| Behemoth | The machine idling | 2.3% | 0.2 ms/s |
| Behemoth | Two rotary guns, never letting up | 5.1% | 3.1 ms/s |
| Behemoth | A skirmish: effects | 3.9% | 0.7 ms/s |
| Behemoth | A skirmish: music | 10.8% | 0.6 ms/s |
| Behemoth | A skirmish: both | 13.9% | 1.4 ms/s |

- **Snowline pays for silence.** Nine tenths of its cost is there when nothing can be heard: about 72 looping sources and their filters run from the first click, at zero gain when unheard. Resting them is the largest saving on offer in either game.
- **The main thread's share is small everywhere** (under 5 ms a second, so under 0.1 ms a frame). Snowline's 150–200 parameter writes a frame looked expensive on paper and aren't. Don't spend effort throttling them.
- **Behemoth's sound effects are cheap, built from scratch or not.** 751 shots in 20 s cost 3 ms a second of main thread and under 3% of a core. Pre-rendering ("baking") rapid-fire sounds would save little; it is off the plan as a speed-up.
- **Behemoth's music is three quarters of its cost** (10.8%). Where in the music is not yet known (the hall's convolver, the ensemble inserts, the notes themselves): measure per part before changing anything.
- **Behemoth's voice cap dropped sounds; fixed 2026-11-29** (Behemoth FEATURES "Sound benchmark"). In a skirmish with two rotary guns firing, 343 of 3,677 sounds were refused; a voice is now let go when its own sound ends, and none are. What is left for step 4: when the cap is reached, the newest sound is still the one refused, whatever it is.
- **Step 2 cost nothing** (run again after it, alone): Snowline 13.1 to 15.4% across the five scenes, Behemoth's skirmish with both 15.4%: the same as the table within what one run differs from the next (about half a point). A run made while tests and a build were using the machine read 2 to 3 points high: run the bench with nothing else busy.
- **Step 3 (resting) took Snowline's silence from 12.7% to 0.9%**, and its scenes to between a third and two thirds of what they cost (FEATURES §14 has the table). What is left in a busy scene is what's sounding, most of it recordings in several copies (rain is ten, the swarm seven).
- **Step 4 changed no cost** (Behemoth's skirmish with both is 13.5%, as before) except that its held weapon sounds, once used, no longer run on: idling after all four have been used once is 2.7% (was 3.5%, against 2.3% for the machine alone; the scene now uses each twice and reads 2.9%).
- **Not measured yet:** memory. By arithmetic Snowline holds about 68 MB of decoded recordings (352 s, mono, at 48 kHz) and 21 MB of generated noise and textures; building all of it takes about 140 ms before the first sound. Measure before deciding whether to decode on first use.

## The plan
Five steps. Each ends with both games passing their tests, a seeded render compared before and after, and the benchmark run again.

### Step 2: the core (built; what's left of it)
- [ ] **Needs the user's ear: Behemoth's held noise onto long folded stereo loops.** Its weather, holds, and engine rumble loop 2 s of mono noise; Snowline's 5/7/9 s folded stereo loops are the better kind for anything held. It changes the samples, so render both and let the user choose.
- [ ] **Needs the user's ear: Snowline's valley reverb onto the banded tail** (its impulse is noise that darkens as it goes; the banded tail lets the lows roll on longer). Only if the user wants the valley to sound different.
- [ ] Where volumes and mute are kept (Snowline's settings store, Behemoth's `mute.ts`), behind one small interface the game supplies. No second user yet beyond mute.
- [ ] Behemoth's channels moved after they're made by `channel.move`, sends included (its train loops are made at a nominal distance to work round the fixed cab send).
- [ ] Behemoth's `crackle` and Snowline's textures as one "many small events" generator.

### Step 3: held sounds (built; what's left of it)
- [ ] The dice carried by the engine instance, not a module: Snowline's `Kit` gets its own `random`, and `random.during` (FEATURES §4) goes away. (`Drift`, `Gusts`, `Loop`, and `Every` already take theirs.)
- [ ] Snowline's `Held` (a recording in copies, each coming and going) into the package, when a second game wants it.
- [ ] Recordings decoded on first use, not all 58 on the first click. Measure the memory first (by arithmetic about 68 MB decoded): it decides whether this is worth doing.
- [ ] Fewer copies where the ear can't tell: rain plays ten loops and the swarm seven. Needs the user's ear.

### Step 4: one-shots (built; what's left of it)
- [ ] **Needs the user's ear: Snowline's `burst` and `blip` onto the layered voice.** Their envelopes are another shape (exponential up and down), so every effect and call would change a little. Worth doing only with the user listening to the solo clips before and after.
- [ ] Behemoth's weather and train loops resting when silent (its `Hold`s do now). Each exists only in a battle that has one, so there is little to save.
- [ ] Behemoth's `Hold` and its engine, reactor, weather, and train loops built on `Layer` and `Loop`. They are hand-built graphs with their own channels; `Layer` would need to take a channel it's given.
- [ ] Snowline's one-shots through a pool too: it has no cap at all. Nothing has shown it needs one.

### Step 5: music
- [ ] Find where the music's 10.8% goes, per part.
- [ ] Behemoth's score notation, director, engine, player, ducking, and MIDI writer into the package; instruments and scores stay in the game.
- [ ] One bar clock for the live player (a 50 ms timer, 0.3 s ahead) and the renders (which plan bars by hand in two places), driven by a tick: from a timer live, from a render's steps offline. And the music engine's own chain onto `master`.
- [ ] Snowline's four pieces rewritten as scores (its music is switched off for now: `MUSIC_ON`).

## Later, if wanted
- Behemoth's `scripts/playtest.mjs` onto the shared headless browser (it needs its WebGL flags passed through).
- Sound captions for Behemoth from its cues, as Snowline has from its hearing.
- An AudioWorklet for one thing only, if the benchmark ever shows a need (a noise source, a many-partial struck-metal voice). Not as the engine: the browser's own nodes are compiled code.
