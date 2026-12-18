# Behemoth Protocol: the battle music, for its composer

This folder holds the game's six battle pieces as MIDI files you can open in Reaper, hear through the game's own instruments, change, and send back. What you send back is read straight into the game's scores, so a few things about how the files are laid out have to stay as they are. They are marked **Keep** below.

## What is here

For each piece (`advance`, `whiteout`, `foundry`, `mirage`, `ashes`, and the newest, `juggernaut`, which plays when a machine bigger than the Behemoth is hunting it):

- **`<piece>.mid`**: every part of the piece, a track each.
- **`<piece>.txt`**: the same tracks as a list: which instrument plays each, how loud it is in the mix, which bars it is in, and when the game plays it.
- **`<piece>-as-the-game-plays-it`** (an MP3 or a WAV), if it is here: a run of the piece as a battle would play it, calm to full and back, so you can hear the layers come and go.

The instruments are the **Bandstand** plugin (a VST3 for Windows), in the `plugin` folder. They are synthesised, not sampled, and they are the game's own: what you hear on a track is what that part sounds like in the game.

## How the game plays a piece

A piece isn't a tune from start to end. It is a **16-bar loop** in many layers, and the game decides bar by bar which layers are sounding.

- **Levels.** The hotter the fight, the more layers play. There are four levels, 0 to 3, and each adds its layers to the ones below: 0 is the ostinato and a shiver of strings; 1 adds the string chords, drums, and bass; 2 the melody, the snare, and an answering voice; 3 the melody doubled and harmonised, tam-tam, and cymbals. The music climbs a level at once when the fight heats up. It drops one level at a time: when the fight cools, the level plays one more bar whole, then over the second half of the next bar the layers about to go fade out, and the bar after begins a level lower. Coming all the way down takes about three bars a level.
- **Every change lands on a bar line, at any bar.** A layer can come in at bar 5 or fade out through bar 12, so each one has to make sense joining mid-phrase, and in any of the four combinations.
- **It loops.** Bar 16 leads back into bar 1. Nothing can be held over the end of the loop.
- **Stingers** are one-bar phrases the game drops on a downbeat when something happens: a siege tank arriving, a siege tank destroyed, the top level reached, the last stand beginning, the finale after the Behemoth's detonation. While a stinger plays, the game silences some of the loop's layers (the `.txt` says which).
- **The siege tank's music.** While a siege tank is on the field, its march and its treads take the place of the melody, the drums, and the bass, and the string chords stay on bars 1 to 8.
- **The last stand.** When the Behemoth can no longer move, the piece turns into a charge: a galloping ostinato, pounding drums, and the melody hammered out by the brass as a fanfare, until the detonation.
- **Tempo.** The game plays a piece at its written tempo at cruising speed, up to 6% faster flat out and 8% slower at a crawl, and 12% faster in the last stand.
- **Under the sound effects.** The music sits well under the guns, and dips further for a moment under the biggest sounds.

The stingers are **the same in every piece**, moved to each piece's key and meter. The siege tank's and the last stand's parts are **each piece's own**: change one in one piece and the others stay as they are. Where a piece has none of its own, the game makes it the same way in every piece (the siege tank's march in *Juggernaut*, its treads in *Whiteout*, *Foundry*, and *Juggernaut*, the last stand's drums in *Advance*, its snare, and its crash), so a change to one of those is that piece's alone too.

## Setting up in Reaper

1. **Install the plugin.** Copy the `Bandstand.vst3` folder from `plugin` into `C:\Program Files\Common Files\VST3`, then have Reaper rescan its plugins.
2. **A new project for each piece.** Import `<piece>.mid`, choosing to put each of the file's tracks on a track of its own and to take the tempo and time signature from the file. Each track should come in under its name from the file, such as `pulse (legno)`. **Keep those names**: they are how a track is matched to its part when the file comes back.
3. **On each track, add Bandstand** as the instrument and open its window. Click **PART** at the top right, choose the piece, then the part with the track's name. That picks the instrument and sets its level in the mix. The picker then reads, for example, `Advance › pulse`.

The window shows what each instrument is, the range the game's scores use it in, and what a harder velocity does to it. The keyboard at the bottom plays it.

## The layout of a file

- **Bars 1 to 16 are the loop.** Every layer is there at once, including the siege tank's and the last stand's layers, which the game never plays together with the ones they replace. Mute and solo tracks to hear a level as the game plays it; the `.txt` lists who plays at each.
- **Each stinger has a bar of its own after the loop**, with an empty bar before it, starting at bar 18. A stinger's parts are the tracks named after it: `siegeTank.0 (brass)`, `siegeTank.1 (lowBrass)`, and so on.
- **A layer shorter than the loop is written out as many times as it fits.** The ostinato is eight bars, played twice. Change one of the two and it becomes a 16-bar part, which is fine.
- **Keep everything in its own bars.** A note in a layer's track outside bars 1 to 16, or in a stinger's track outside that stinger's bar, is left out when the file is read.
- **Keep the meter**, and one tempo for the whole file. If you want a piece at another tempo, set it and it will be read; a tempo that changes partway can't be.

## Writing for these instruments

- **A track is one line.** Notes struck together are a chord and move together: they end together, at one loudness. A note held on while others move above or below it needs a track of its own (see "A new part").
- **Velocity is the dynamic**, and it changes an instrument's tone as well as its level. The scores so far use three: **80** a ghost note, **106** a plain one, **125 and above** an accent. Anything between works too. An accent is always struck afresh.
- **A slur** is a note that begins exactly where the one before it ends, on another pitch, and isn't an accent: the strings glide into it, the reed and the choir slide, the brass only soft-tongue it. A gap, however small, is a new attack.
- **Length matters for what is bowed, blown, or sung** (strings, brass, horn, reed, choir). What is struck (the col legno ostinato, timpani, snare, bells, anvil, tam-tam, cymbal) rings out by itself whatever the note's length.
- **The cymbal swell grows for exactly the length of its note** and breaks at the end, so it is written to end on the downbeat it leads into. A keyboard can't tell the plugin how long a note will be: its **Note length** control does, and picking the part sets it.
- **Snare, tam-tam, cymbal, and swell have one pitch** whatever key is played. Keep them on the key they are on.
- **Put notes on the grid.** Draw them, or quantise what you play before you export. The game adds a player's looseness of its own to every part: the strings land up to 12 ms apart, a drummer within 2. Timing that is off the grid in the file is moved to the nearest sensible line when it is read (the finest is a twenty-fourth of a beat), and you will be told how many notes were moved.
- **Only notes are read.** Pitch bend, the sustain pedal, controllers, and automation don't reach the game.

## What a MIDI file can't carry

Tell us these in a note with the file:

- **A part's level in the mix.** It is the plugin's **Part gain** on that track, not a fader in Reaper, and it isn't in the MIDI. If you change one, say what you set it to.
- **A new part.** Add a track and call it whatever you like. If its name has an instrument's name in it, from the plugin's list, it plays on that instrument: `countermelody (horn)`, or just `Extra Timpani`. With no instrument in its name it plays on the strings until one is chosen on the sound desk. Notes you put in bars 1 to 16 become a new layer; notes you put in a stinger's bar become a new part of that stinger. Then say what Part gain you gave it and when it should play: from which level, or with the siege tank's music or the last stand's. On the sound desk you can set all of that yourself (below), and then it needs no note.
- **A part moved to another instrument.** Change the instrument in the track's name, as well as in the plugin: `answer (horn)` to `answer (reed)`.
- **A change to when things play**: a layer moved to another level, or what a stinger silences. Both can be set on the sound desk.
- **Recorded sound.** A WAV or MP3 can't go in a MIDI file; it goes on the sound desk ("A recording beside the notes", below).

## How Reaper differs from the game

- **A full arrangement is a little louder and looser in Reaper.** The game runs the whole band through one compressor, which holds a loud tutti together; in Reaper each track has its own, working on that part alone.
- **The game never plays every track at once**, and it plays the stingers over the loop, not after it.
- **No two performances are the same.** Every note rolls its own small differences in tuning, level, and timing, in the game and in the plugin.

## Hearing it as the game plays it

Reaper plays every track at once. To hear a piece the way a battle plays it, open the game's **sound desk** in a browser (Chrome, Edge, or Firefox; nothing to install):

https://toddharrison.github.io/html-games/behemoth-protocol/sound.html

- **Pick a piece and press Play.** The fight is yours to set on the left: drag the heat up and the levels come in, tick a big enemy onto the field and its music joins, press *Destroyed* for its stinger, slow the machine and the tempo follows.
- **The score in the middle shows what is playing and why.** A part in ink is sounding; a part in pencil is resting. Each part can be muted or soloed, moved to another instrument, turned up or down, and given other levels to play at. The numbered boxes on a part's row are the levels it plays at; **ST** and **LS** beside them put it in the siege tank's music or the last stand's. Switch the numbers off and a theme on, and the part belongs to that theme alone.
- **What a stinger silences** is the *Silences* button beside the stinger's name: tick the layers that should stop while it plays.
- **Drop your exported `.mid` on the page** to hear it in place of the piece it belongs to. You are told what changed and what couldn't be read, as you would be when it is sent back. A track you added shows as a new row, marked, already playing; pick its instrument on its row.
- **The right side is every setting of every instrument**, the hall, and the mix. Change anything; *Hear it* plays one instrument alone.
- **To hear it in a battle**, use the links under the fight's controls: they open the game with what you have on the desk.
- **Nothing you do there changes the game for anyone else.** It is kept in your browser. When you have something you like, *What I changed* lists it, and **Save everything to send** writes one zip file: your settings, the list, any recordings, and the MIDI of each piece you changed, as the desk has it. That one file is all we need back, and it needs no separate note. Dropped on the desk on another computer, it brings everything back as you had it.

## A recording beside the notes

A piece can have recorded sound playing with the orchestra: a pad, a texture, a drone, a sound-design bed. **Drop a WAV or MP3 on the sound desk** and it becomes a part of the piece on the desk, with a row of its own.

- **It is locked to the bars.** Bar 1 of the recording plays with bar 1 of the loop, and it comes round again after its own length, so make it a whole number of bars at the piece's tempo, ideally 16 or a number that divides 16. The desk works out how many bars it is from its length; correct it under *This piece* on the right if it guesses wrong.
- **Start it on the downbeat**, or say how far in the first downbeat is (*first downbeat*, in seconds). **Make it loop cleanly**: its end runs straight into its start.
- **It can join at any bar**, like a layer, so it has to make sense coming in mid-phrase.
- **It fades in and out**, over two seconds unless you set other times. It plays at the levels its numbered boxes say and in the themes its **ST** and **LS** boxes say, and a stinger can silence it.
- **It follows the game's tempo.** When the game plays the piece faster or slower, the recording speeds up or slows down with it, and its pitch moves with its speed: up to a semitone sharp flat out, a semitone and a half flat at a crawl, two semitones sharp in the last stand. For a recording that has to stay in tune, choose *keeps its pitch*: it then plays at its own speed and is put back in step at every bar line, which is fine for a sustained wash and smears anything rhythmic.
- **If you recorded it at another tempo than the piece's**, set *recorded at* to that tempo.
- **It doesn't go through the game's hall.** Put the room you want in the recording.
- **Leave headroom**, and expect to turn it down: the music sits well under the game's sound effects.
- A recording brought in again under the same file name replaces the sound and keeps its settings.
- **Your wind loops are in the game now** (*Whiteout*, *Mirage*, *Ashes*), and in the kit's `recordings` folder as you sent them. On the desk they are already a row of their piece, with no file to drop. A new take dropped under the same file name plays on your desk but is not sent with *Save everything to send*: give a new take a new name.

## Sending it back

Export the project as a **multitrack MIDI file (type 1) with its tempo map**, one file for each piece, with the piece's name in the file's name (`advance.mid`). Leave out nothing: a track that is missing from the file is taken as unchanged, and a track that is there but empty is taken as a part you have silenced.

When it is read, you will get back a list of what changed, part by part, with anything that had to be put right (notes moved to the grid, a chord evened out) and anything that couldn't be read as it was written.
