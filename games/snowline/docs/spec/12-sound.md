# 12.3 Sound: what the valley sounds like, and what it tells you

Decided 2026-11-28 (the user: "ambient sound is going to be very important... these provide clues to the player as well. we need to carefully get these right"). This replaces the short 12.3 in [12-presentation.md](12-presentation.md); music and the event effects are still described there.

## The idea

The valley is heard before it is seen. Water is found by its sound, weather is heard coming, insects say where not to camp, and animals give themselves and each other away. Sound carries as much of the mood as the picture does, with real silence between sounds: a still night, snow muffling everything, the forest going quiet.

**Every sound comes from something the simulation knows about, at a place.** There is no sound for mood alone that could mislead. The simulation decides what the kid can hear at their ear (what it is, which way, how far, how loud, how muffled) as a pure function of the state and the world (`sim/hearing.ts`, like `sim/seasons.ts`). The platform only plays it. The same list feeds two more things, so hearing is a clue that is fair, testable, and open to every player:

- **Listen** (L, or *Listen* in the menu on your own tile): the kid stands still for two minutes and notes what they hear, loudest first, up to three things, each with a way and a distance in the kid's words ("Water, a lot of it falling, off to the north-east. A long way."). It goes in the log and the diary. It never tells more than the ears would: no names of what made a sound before the kid knows them.
- **Sound captions** (a setting, off by default): a few words at the screen's edge toward each thing heard ("rushing water ›"), for players who can't hear or play muted.

## How hearing works

- Each **source** has a place and a power. Power falls with the square of the distance; the loudness heard is the fourth root of the power arriving (close to how loud it seems), so a big fall carries far and a trickle doesn't.
- **Ridges between** muffle a sound (quieter, and duller: the high part goes first). Thick forest between dulls it a little more over distance.
- **Loud things mask quiet ones.** Beside a waterfall a stream is gone; in a gale only the loudest water comes through. Listen only reports what stands out over the rest.
- **Direction** is one of eight compass points for Listen and captions; the audio pans it left and right (east and west on the screen) and lets the near ones sound brighter.
- **Ranges, roughly:** a big waterfall 40 tiles, a steep stream 15, a slow one 5, waves on the lakeshore 5 (more in wind).
- **The season changes it:** the snow-fed falls and streams go quieter as the rivers drop (6.5), and the lake's waves stop as it ices.

## What there is to hear

Built in the order the user chose (water and wind first).

| Source | What it sounds like | What it tells you | Slice |
|---|---|---|---|
| Waterfalls | A roar with a low rumble under it; heard far off and through the trees | Where water is, and the way to it; a landmark to steer by | 1 |
| Streams | Babble and riffles where steep, a quiet slide where slow; gravel shallows chatter | Water near, which way; steep stretches (hard wading) sound rough | 1 |
| The lake and tarns | Small waves lapping on the shore, more with wind, none when iced | The shore is near (in fog, at night) | 1 |
| Wind in conifers | A soft, low sough like far surf, swelling and dying with each gust | You're in the trees; the wind's strength (a front coming) | 1 |
| Wind in aspens | Leaves pattering against each other, like light rain; after leaf fall, bare twigs ticking | Which forest; the season | 1 |
| Wind in the open, and up high | Gusts in the ears; on ridges and the high rock a roar and a whistle | Exposure: up here you'll lose heat | 1 |
| Rain and snow | Different on the canopy, in the open, on the lake, on a lean-to; snow muffling everything | Shelter that works; snow on the ground | 2 |
| Thunder | Far rumbles hours before a storm, closer each time; the flash then the count | A storm is coming, and how near | 2 |
| Insects | A whine near the ear at dusk by water; flies buzzing over a carcass; crickets on warm low nights | A bad camp spot; something dead nearby | 3 |
| Birds and the forest's bed | Small birds by day, quiet at night; jays scolding at the safe berries; the forest going silent | Morning and evening; food; the cougar near | 3 |
| Animals | The marmot's whistle, branches breaking at a berry patch (the bear), the elk's bugle in the rut, gnawing at night (porcupine), rustling (pack rat), trout rising at dusk, splashing in the spawning run, rockfall where goats climb | Danger, food, and what's at your gear | 3 |
| Ice | The lake's new ice creaking and booming | Thin ice (when it matters, 6.5) | later |

## Where the sounds come from

The user chose a mix (2026-11-28, Q35), then moved the line after hearing each sound alone the same day ("wind was good, but we might need to use real sounds for most of the others"; "everything was too harsh"):

- **Synthesized,** driven by the simulation's numbers: **wind in all its kinds** (the user: gales "really good", breezes good). Also, until there's a recording worth having: a marmot's whistle, crickets, gnawing, scurrying, and trout rising (all approved by ear as they are).
  - **Wind is dark, and never steady.** Almost all of it is below 1 kHz, with a deep, low tone under every wind (strongest in the open and up high). It swells and dies by ten to twenty decibels: a slow swell, flurries on it, buffeting inside those. A breeze is mostly lulls, lifted a little to be heard, most of all in the trees, but well under a wind (2026-11-28: light winds were too strong). Aspen leaves are a soft rustle with a slow patter under it.
  - **Nothing holds a level, and nothing keeps time.** Waves come in sets, each cricket sings a while and stops, mosquitoes come right up and are gone.
- **Drips** off the leaves and needles, synthesized one at a time: in rain and for a couple of hours after, under trees and the overhang's lip (2026-11-28).
- **Insects warn, close to:** the whine of insects is heard over any water that bites at dawn and dusk, a few tiles before the kid walks into it, quietly. A swarm is a cloud of many at different pitches, unlike the one mosquito at the ear (2026-11-28).
- **Recorded:** everything else. Streams (and the water under a waterfall's synthesized roar); the lake's shore; **rain** (light, steady, and a downpour, crossed over by how hard it's raining; rain on a roof; rain with drops landing close, for under trees; heavy rain in the open keeps its high hiss, which the downpour recording, made indoors, lacks, and sounds as it is only under a roof); birds (single songs, and a dawn chorus that carries the dawn with only a few songs over it); a jay; the elk's bugle; the bear (heavy steps, twigs snapping, a huff now and then); thunder near and far; flies, and mosquitoes and a swarm made from the flies' recording played higher (the user's idea); a fire and its crackle; rockfall; fish thrashing; the search aircraft (heard from 20 minutes before its pass to 25 after, rising and fading; an early search flight, far off past the ridges, at 0.7 of one overhead: 2026-11-29, the user found it "too quiet, and too short"). What was tried and turned down by ear: synthesized bubbles and drops (they chirp), synthesized birds, insects, thunder, the bear, and a fire; a mosquito recording with people talking in it; an elk thrashing a bush for the bear; a crackle effect for the fire ("someone munching").
  - **Public domain only**, bundled with the game (no network, 11.1): the U.S. National Park Service's sound libraries (Rocky Mountain, Yellowstone, the Natural Sounds gallery: "in the public domain and may be downloaded and used without limitation; please credit the National Park Service"), and Wikimedia Commons files their authors released as public domain or CC0 (most from pdsounds.org). `scripts/sounds.mjs` (`npm run sounds`) holds the list, makes the cuts, and writes `assets/sound/` and its `CREDITS.md`; the README credits the National Park Service. A recording put in `assets/sound/` by hand (named `<key>-<n>.mp3`) plays too, and the script leaves it alone.
  - **Each is a candidate until the user approves it by ear.** Claude chose the cuts from spectrograms without hearing them. Approved so far (2026-11-28): the stream, the falls, thunder, birds, the jay, the elk, flies.
  - The simulation still drives them: how loud, which way, how dull with distance, when an animal calls. A recording is a voice, not a scene.
- **A stream is a near sound.** At your feet it's clear; a little way off it's only just there, something to stand still and listen for (Listen). Otherwise a valley full of creeks drowns everything else.
- **It all sits under the kid's own sounds,** with the top end taken down a little. Only a fall close by, a gale on a ridge, heavy rain, and thunder are loud.

## The mix

Four layers, each with its own volume in the settings under the main one (the user, 2026-11-28): **background** (wind, water, rain, thunder, a fire), **wildlife** (birds, insects, animals), **your own sounds** (steps, work, what happens to the kid, the search aircraft), and **music**. Music at 0 is music off.

## Judging it

Claude, who builds this, can't hear it. So: `npm run listen` renders scenes from real valleys to `renders/listen/*.wav` (beside a fall, a stream through the trees, the lakeshore in wind, a ridge in a gale, the aspens before and after leaf fall), and the user judges them by ear. The model itself is tested in Node: what's heard where, which way, through a ridge, masked, through the season.

**A render repeats (2026-11-29).** The sound's randomness (which bird, when, each gust) is seeded in an offline render, so the same code renders the same sound twice, and two renders that differ mean the sound changed: `node ../../packages/sound/scripts/compare.mjs before/ after/`. In play it stays unseeded: no two minutes of the valley are alike. `npm run bench:sound` says what the sound costs to play, and checks that resting held sounds while they can't be heard (`TUNE.rest`) changes nothing: a scene that changes is rendered both ways and must be as loud in every octave band.

**One sound at a time first.** `npm run listen -- --solo` renders each sound alone, nothing behind it (a slow stream, a steep one, each kind of wind and rain, each insect, each animal's call: `scripts/solo.mjs`), into `renders/listen/solo/`, with `index.html` to play them from. Each says whether it's a recording or synthesized; where the user had called a synthesized one good or ok, that's there too, to compare. The user goes through these first; the valley scenes (sounds together) come after.

**Numbers stand in for ears until the user listens.** `npm run listen` also prints, per octave band from 125 Hz to 8 kHz, how loud each scene is, how far its loudness moves over seconds (*swell*), and how far its loud moments stand above the usual (*events*), and draws a spectrogram of each scene that Claude can look at. `node ../../packages/sound/scripts/stats.mjs file.wav` measures any recording the same way (the measuring is shared with Behemoth Protocol: `packages/sound`). Measured on real field recordings (2026-11-28; used to aim at, not shipped):

| | Shape across the bands | Swell | Events |
|---|---|---|---|
| Static (white noise) | Rises 3 dB an octave | 0–1 dB | 1–6 dB |
| A river, a trickle | Flat or leaning low; little above 4 kHz | 2–5 | 7–13 |
| Wind | Falls about 6 dB an octave above 500 Hz | 14–31 | 11–15 |
| Rain | Flat from 500 Hz to 4 kHz | 1–2 (9 lowest) | 4–7 (14 lowest) |

A scene that measures like the first row sounds like static, whatever it was meant to be.
