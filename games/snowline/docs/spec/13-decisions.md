## 13. Decisions and open questions

### 13.1 Decided

**2026-11-29, playtest notes, second batch: the map's key, Finds and the notes as one page, the kid's own tool.** The user's notes after 0.7.0, all built:
- *The diary* (12.2): "do not repeat the same actions in the journal over and over": in each stretch of a day, a line written again is written once with how many times ("Gathered 3 sticks. (×4)"). With a watch, the stretches are the parts of the day too, with the time beside each.
- *Putting things down* (12.4): "i had the old inventory screen popup when i tried to set everything down". My reading: *Put some down…* knelt a minute and then opened the notebook, popping up after the menu had gone. It's not a task now: from an item's uses outside the notebook it opens *What I've got* at once, and inside the notebook it isn't offered (its "drop" and "all" are there).
- *A clicked walk* (5.2): "make my character move completely into the target walk cell": the kid walks on into the middle of the last tile before stopping (it ended as the feet crossed its edge).
- *Finds and the valley notes* (6.6, 12.4): "combine valley notes with finds tab, make it more like what the finds tab shows now (don't remove valley notes for now, show me the combined view in finds)": *Finds* now has every kind of dealt thing, what it can turn out to be, and each one come across sketched with what's known, including water, every animal seen, and the weather signs. *Valley notes* is unchanged until the user chooses.
- *The kid's map* (6.4): "on the kid map have a legend, use that to keep text off the page, for key landmarks that are singular, keep those on the page": the places there's only one of keep their words on the map (the plane, camp, the tail, the dry spot under the rock, the high open spot, spark rocks, the bear's and cougar's dens, the lake, "me"); everything else is its mark, and a key under the map says what each means. The words left on the map go where least is drawn under them, rubbed clear round the letters.
- *The first search flights* (12-sound.md): "too quiet, and too short": heard from when the log says "a drone, far off" (20 minutes before its pass) until 25 minutes after, loudest at 0.7 of a flight overhead (was 0.3, heard only during the 12-minute pass).
- *Water damage* (8.1): "each page of the journal should have different water damage marks".
- *A right click on the kid* (12.4): "don't make the default action of clicking on self to listen, unless we show them a popup": the kid's own tile always asks.
- *The kid's own tool* (4, 7.8): "don't let the player drop their primary tool": the tool they started with can't be set down, stacked, or hung up; a second one found can.
- *What I can do* and *Make* (12.4, 8.2): asked whether they should be one page; recommended yes, and the user said "yes, combine what i can do into make": Make has the skill levels along its top and "Things I've worked out" at its foot; the tab is gone.
- *Valley notes* (6.6): "remove the valley notes page": *Finds* is the one page for what's known of the valley. Six tabs now: *What I've got*, *Make*, *Finds*, *Diary*, *My map*, *How I feel*.
- *The kid's map* (6.4): "mark known bad food with a red X on the map"; "allow mouseover on the map to tell you what the thing is"; "the labels on the map are too far from the items they mark": a label now goes as near its mark as it can, a farther spot only if it's much clearer, with a pencil line back to the mark when it's pushed out.

**2026-11-29, playtest notes: one notebook, a right click that asks, the ground at the feet, under cover.** The user's notes from play, all built except the three put as questions (Q49–Q51):
- *One notebook* (12.4): "combine all the interfaces: inventory is just a tab in the journal ... same with m for map"; "make the selected tab the tall one"; "move what i have (inventory) to the left and what's on the ground to the right"; "if i'm standing on a spot where there are things on the ground, in the inventory view show both"; "clicking off the journal should close the journal too". Make is a tab too, and the pile, woodpile, and cache pages are the same page as the inventory. My choices, to be played: the ground column is always there, even empty, so putting things down is the same move; a click on a carried thing still opens its uses, with small "drop" and "all" buttons beside it to move it.
- *A right click asks* (12.4): "remove alt-click, it should always prompt for the action to take. if there is just one action, you can do it, but if normally there are two, show both and the one you can't do disabled." Sticks and wood are always on a fire's list, greyed out when none are carried. "breaking down a build, like the fire ring, shouldn't be so easy (i did it by accident)": what undoes work always asks, even alone.
- *Resting* (7.6): "for resting ... give me the option popup of what to do": a shelter or bed clicked asks how long. "i need to be able to make a choice to stay out of the rain": under cover in rain or snow, the first choice is to stay there until it stops (up to six hours). The top line says "under cover" under a roof, and a lean-to or hut is drawn see-through over the kid inside it. The answer to "do i have to rest in the lean-to for an hour to stay dry?" is no: standing in it is enough, and always was.
- *The fire* (8.3): "the fire should let me select what kind of wood i'm putting on it": each kind carried has its own row, with what the kid knows of how it burns.
- *Making from the ground* (8.2): "if i'm crafting something and standing where there are things on the ground i need for it, i can use them ... if i have to build something somewhere, i would pick them up (if i can) go there and craft it."
- *Notes and the log* (12.2): "have a minimum display time so if i was clicking at the same time the click is cancelled"; "don't interrupt what i'm doing if i'm crafting"; "don't repeat messages ... like the berries are nourishing, once i already know that".
- *The slip* (7.1): "I got a 'i'm hungry' message but it didn't show in my top right status": the thought came at 60 and the slip's word at 45. The slip now starts where the thought does ("getting hungry" below 60, "a bit thirsty" below 62), from one number.
- *The valley notes* (6.6): "vally notes should show all the animals i've spotted, not just dangerous ones": every kind seen has a line. Whether the notes should count "of how many" is Q49.

**2026-11-29, one sound library for both games; sound renders repeat.** The user asked whether the two games' sound systems could become one library with the best of both, "very efficient", built on "the lessons learned from making both", and said yes to a shared package (`packages/sound`; the root rule of one self-contained game per folder now allows what a game imports from `packages/`). Its first step is the tooling, with no change to what plays. The user, seeing renders compared by averaging ten of each: "the randomness should be deterministic, is it not?" Decided: the sound's randomness stays apart from the simulation's and unseeded in play, and is seeded in offline renders, so a change to the sound can be told from its own variety (12-sound.md "Judging it"). The same day, as the package's third step: a held sound (a stream, the wind's parts, rain, insects, a fire) stops its source while it can't be heard and starts again where it would have been; nothing heard is meant to change, and the checks find nothing (FEATURES §21).

**2026-11-28, going through a pile; cloud shadows without creases; slower jays.** The user: "I need a better way to manage inventory, i put one thing down and I put them all down, i need a way of managing a cache of items on the ground before i have the woodpile. i should pick what I'm picking up, how many i'm setting down, etc. i shouldn't pick up everything when i right click an item." Decided: a right-click on a pile on the ground, the woodpile, or the hanging cache opens a page of what's there beside what's carried, and things move across one at a time or all of a kind (7.8, 12.4). An item's uses offer *Put some down…* (the same page, for the ground underfoot) and *Put all N down*; picking up the whole pile is still on the Alt list. The page pauses the game, and moving things takes no time beyond the minute of kneeling to it. Also "i see lines in the cloud render, where it doesn't line up right": the texture was mirrored noise, creased along its folds; it is now noise that tiles with no fold (12.1). And "the jays still move too fast, when they are fleeing": a fleeing jay flits a tile every half second, slower than the kid walks (9).

**2026-11-28, the calendar; when the crash was; a run with no storm.** The user asked whether the snow's start could be configurable and whether that made sense for the time, season, and place; I recommended a season setting that moves everything seasonal together, not the snow alone. "build the season setting with those three choices, and pin down the start date". Decided: day 1 is 15 August; a run can start on 1 August or 1 September instead, moving the cooling, the snowline, the plants, the animals' seasons, and winter together, while the search, the storm, and the late flights count from the crash. Also (the user: "this one without the storm ... storm can be an option in startup"): a run with no great storm, only its rain, the slide still coming after. (SPEC 5, 6.5, 10.)

**2026-11-28, the woodpile holds wood.** The user: "let's try modifying the bot so that it stores the wood at camp in the covered store instead of carrying it". Decided: the covered woodpile holds 24 pieces of firewood, stacked and taken a stack at a time; the storm still wrecks it and scatters its wood. (Q48 half answered: wetness for wood still open.)

**2026-11-28, the storm's night; a run with no beacon.** The bot's cold deaths fell on the storm's night (27 of 43 within 2½ days after it); asked to choose among shelter keeping the storm off, fires under shelter surviving, and the bot preparing, the user chose the first and last: "do 1 and 3. let's also play a game option where there is no beacon in the tail of the aircraft, and see how it goes". Decided: the storm wets the kid only as far as their shelter lets the rain in; under cover they dry while it rains; a fire the storm puts out leaves its ring; a title-screen option, *no beacon in the tail*, for a harder run.

**2026-11-28, the brush hut.** The user: "maybe allow a better structure than the lean-to as well?"; proposed and accepted ("build the brush hut as described"): a lean-to closed in and roofed with boughs and litter (rain 0.95, wind 0.8, insulation 0.5, security 0.6), 12 sticks, 8 boughs, 2 cord, about 4 hours, over a lean-to (taking it in) or from scratch; learned after a couple of nights in a lean-to; it survives the severe storm, the camp to winter in. (SPEC 7.6.)

**2026-11-28, more room to carry; warm layers come at once.** The user: "i think we should try increasing carry capacity of the kid as well, we can reduce that for future hard setting runs"; and of warm layers, "hides are obvious, if they were cold and have a hide, that should be enough for the idea". Decided: pockets hold 10 slots and 18 weight (were 8 and 12; a harder setting may lower them again); warm layers are thought of the moment a hide is held and the kid is or has been cold, not on reflection after sleep.

**2026-11-28, no rescue in the first week.** The user: "3 to 9 days seems too short for a survival game. maybe there shouldn't be the early one?" Asked whether the early flights should go, stay as a long shot, or stay with no chance: "yes, but no chance"; the late flights "stay as they are, and some later too to offer a chance of being rescued late in the season". Decided: the early search flights stay, far off and never seeing the survivor (the search looks along the flight plan); a thought three days after the last says the search has gone; the late flights stay, with one always in the last week. A run is won by the beacon (after the storm, days 20–30) or a late flight (day 40 on). (SPEC 10.)

**2026-11-28, tasks carried on, darker cloud shadows, Space pauses.** The user: "tasks should allow partial completion and then continuation if they get interrupted. cloud shadows need to be a bit darker. make spacebar pause and unpause, and close modals". Decided (my reading of the first, to confirm in play): a task broken off keeps its progress and, started again, takes only what's left; nothing is given for half of one. Space opens the pause menu at once and closes whatever's open; E alone acts.

**2026-11-28, the fire's ring, wood seen burning, creeks on the kid's map, the journal's map page.** The user: "a burnt out fire should be able to be resetup, and i should be able to add wood to a fire, seeing how well it burns"; "maybe you have to lay the fire ring stones first?" (asked, chose carried stones over a free ring); "the river overlaps the lake ... it should end at the lake"; the journal's map "should appear as a whole page, not a page in a page, and be scrollable". Decided: a fire needs a ring of four carried stones, and the ring stays to be laid again; wood put on shows how it catches at once; creeks stop at the shore; the journal's map is the page itself, scrolled.

**2026-11-28, playtest after 0.3.0: the rim, sheltering animals, one fire a storm, the sounds, grass in the wind.** The user, in play: "low levels of wind are too strong sounding"; "map border is not clear, kid should have a thought about how it's impossible to climb"; "heavy rain is missing top pitches, sounds like we're inside, need dripping sounds from leaves"; "warning ambient mosquito sounds before you walk into them", then "should not be that strong, only a few tiles out"; "mosquito swarm sounds like one insect not a bunch"; "grass should slightly move in heavier wind"; "animals should seek shelter in the rain and snow"; "no multiple fires per lightning storm, max of one". Decided:
- The rim is drawn as a wall going up (a dark seam at its foot, gullies down its face, snow on ledges, haze at the top), and the kid thinks once, at its foot by day, that it can't be climbed (6.1).
- In steady rain or falling snow, animals take cover: marmots and pack rats down their holes, out of sight; the rest under conifers or the overhang, keeping still (9). A drizzle doesn't send them in.
- Each lightning storm sets at most one fire (the snag or a tree); a fire may still spread from it (8.3).
- Insects are heard over every water that bites, but only a few tiles off, quieter; a swarm is a cloud of many, not one insect played louder (12-sound).
- Heavy rain in the open keeps its top; trees drip in rain and for a while after (12-sound).
- Light winds are quieter; meadow grass bends downwind in fresh winds and gales (12.1).

**2026-11-28, sound as clues.** The user: "ambient sound is going to be very important. the sound of wind in the forest, buzz of insects. animals. rain. thunder. flowing water and waterfalls. these provide clues to the player as well. we need to carefully get these right."

| Decision | Where it shows up |
|---|---|
| What the kid can hear is decided by the simulation (`sim/hearing.ts`, a pure function of state and world): each source's kind, way, distance, loudness, and muffling. The audio plays it; Listen and captions read the same list. | 12-sound.md |
| A *Listen* action (L): two minutes still, then up to three things heard, in the kid's words, in the log and diary. Sound captions as a setting, off by default. | 12-sound.md, 12.4 |
| Q35: a mix. Wind, rain, and water synthesized from the sim's numbers; animals, birds, insects, and the forest's bed from CC0 field recordings, credited, bundled, each approved by ear. | 12-sound.md |
| Water and wind first (directional, far-carrying water; wind by forest kind and exposure), with `npm run listen` rendering scenes to WAV files for the user to judge. Then weather, then insects and animals. | 12-sound.md |
| After the first listen (the user: "way too loud... too regular, and sounds like static"): water and rain are built from separate bubbles and drops, not filtered noise; wind is dark and swells and dies; the whole bed is 10–15 dB quieter. Judged against measurements of real recordings (`scripts/soundstats.mjs`) and spectrograms, since Claude can't hear. | 12-sound.md |
| The mix is in four layers, each with its own volume in the settings: background, wildlife, your own sounds, music (the user's suggestion). The music switch became the music volume. | 12-sound.md |
| After the second listen (wind, gales, the waterfall, and birds good; rain "crackly... needs to be more matted"; streams not right and so loud nothing else could be heard; the breeze and the flies not heard): rain is mostly a dull wash with soft drops under it; a stream is mostly a soft, shifting hush with bubbles under it, and a near sound only; breezes are lifted. Each sound is judged alone first (`npm run listen -- --solo`), then together. | 12-sound.md |
| After hearing each sound alone ("wind was good, but we might need to use real sounds for most of the others"; "everything was too harsh"; bubbles chirp, birds and insects synthetic, thunder not rumbling, the bear and the fire not right): only wind and rain stay synthesized. Streams, birds, a jay, the elk, the bear, thunder, mosquitoes, flies, a fire's crackle, and rockfall play public-domain recordings (U.S. National Park Service sound libraries; Wikimedia Commons PD/CC0), cut by `scripts/sounds.mjs`, credited in `assets/sound/CREDITS.md`, each a candidate until approved by ear. Q35's "CC0 only" becomes "public domain". | 12-sound.md, Q35 |
| The recordings heard (the stream, the falls, thunder, birds, the jay, the elk, flies approved): rain is recorded too ("can we find real rain sounds and use them?"), light, steady, and heavy, on a roof, and under trees; the lake's shore, fish splashing, rockfall, the fire, and the bear are new recordings in place of ones turned down; mosquitoes and a swarm are the flies' recording played higher (the user's idea, after a recording with people talking); the search aircraft is a recorded propeller plane; every wind has the deep low tone of the ridge gale. | 12-sound.md |
| The user approved the sounds one at a time ("these sounds are great") and asked for a dev panel to hear them in play: `?debug=1` gains free roam (can't be hurt, nothing stops the game), the real map to jump anywhere on, places to jump to, the clock, and the weather. Debug only; the game itself is unchanged. | 11.5 |
| The dev panel sets each part of the weather by hand (the user: "i need to be able to set every aspect of weather separate... is it windy? is it raining? how hard is the rain?"): wind, how hard it rains, rain or snow, thunder (none, far off, overhead), cloud, fog, each on its own or left to the forecast. Each kind of weather is now described by those parts (`rain` and `thunder` join the table), and what's happening now is read from them, not the kind's name. Debug only; play is unchanged. | 11.5, 6.5 |
| Lightning can set a tree near the kid burning; fire spreads in dry weather with no rain (more downwind), gives light, warmth, embers, and smoke for the search aircraft; burnt trees stay charred. Animals move four times slower walking and twice fleeing, graze, glide, and drift nearer a survivor keeping still; still bolt at once when frightened. The kid reports only what's on screen. Captions never overlap. | 8.3, 9, 12.4 |
| More from the user: weather changes come on over an hour, slowly at first (rain was "much too sudden"); cloud shadows sail across the ground; all text a little bigger; captions kept off the log; when nothing needs seeing to, the status slip is a notebook mark that opens the journal. | 6.5, 12.1, 12.4 |
| From the user's playtest notes: storms keep the insects down; wading is slow, and a route takes gravel shallows like logs (wading the last resort); Shift held is sneaking (half speed, animals notice at half the distance), and turning on the spot moves to Alt; small boulders can be scrambled over; a moon with phases lights clear nights; the kid realises at the outlet falls that the river is no way out; a left click walks into the dark, and held it follows the mouse; animals glide; the kid's map is a journal tab; sound captions on by default; music off for now. | 5.2, 6.4, 7, 12.4 |
| The mouse: a left click walks there and nothing else; a right click does what there is to do there (the obvious thing, or a menu where there's a choice with no obvious one; Alt and a right click for the menu of everything). It replaces "click to walk and act, right-click for a menu" (2026-11-26), which did one or the other by what the tile offered. | 12.4, 5.2 |

**2026-11-28, the kid's map, the notebook's first page, the body on screen.** The user found the kid's map not very good yet, asked for a first journal entry on waking that explains how the journal works ("I survived an airplane crash, I'm going to take notes in this journal to help me survive"), and for effects to be visible (swarming bugs, being sick, and so on).

| Decision | Where it shows up |
|---|---|
| The kid's map fills the page with what's known (up to 20 px a tile near home, was 11); shores from 2-tile cells with a wash and waves, the lake named; streams as smooth lines traced as a tree of the seen stream (no zigzag), the longest named "creek"; mountains as big overlapping peaks, snow-capped up high, "big mountains"; forest filled with little crayoned trees. | 6.4 |
| On getting up, the notebook opens at its first page (the diary's oldest entry, not part of the log): the crash, why the notebook, a line by background, each part of the notebook, the map; and how to open them. | 12.2 |
| The body's state is drawn on screen: insects, sickness, fever, a wound, cold, exhaustion, failing health, wet clothes, a sprain. Render only; "fewer flashes" stops the pulsing. | 12.1 |
| The seasons as a simulation, looks only for now (the user: "yes, build the seasons, looks only for now"): a snowpack from the forecast (dustings that melt, then snow that lies, deeper where it would be), snow on everything standing, grass curing and leaves turning before it, aspens bare, tarns and the lake's shores icing. `npm run seasons` shows the same places through the run. | 6.5, 12.1 |
| Hypothermia and frostbite are in the game (the user: they have to be). Hypothermia follows the warmth down in stages (clumsy, slow, fire hard to light; at worst drowsy, and sleeping out in it harms); frostbite builds on the hands and feet below freezing (cold, numb, frostbitten), heals over days by a fire; the user chose that bad frostbite leaves some lasting clumsiness or slowness, and that the player always keeps control (no forced lying down: strong cues instead). Refreezing after a thaw is the worst, and can bring infection. | 7.7 |
| What falls is snow wherever it's freezing, not only below the snowline (the user: snowflakes, not rain, when it's freezing); the log and the HUD say snow. | 6.5 |
| Rivers through the autumn, looks only: they drop as the melt stops (beds showing, small high creeks nearly dry, falls narrowing), then ice in from the banks (fast water last, slow water and small high creeks over, ice down the falls' sides). What's passable and drinkable stays as it is until snow comes into play. The user expects winter to be nearly unsurvivable; it already ends the run at day 72. | 6.5 |
| The status in the corner (six unlabelled marks, conditions in clashing symbols, repeating "How I feel") becomes a slip of the notebook saying only what needs seeing to, in words with pencil bars, most pressing first ("feeling okay" when nothing does). "How I feel" is the same slip full size, with what helps. Clicking the slip opens it. Not a page always open: the screen is small, and the scene now shows the body itself. | 7.1, Q24 |

**2026-11-28, rocks, rim tarns, the weakest drawings, the bot, more discoveries.** The user asked for the leftover review items (talus and rim boulders repeating, tarns in the rim turning to falls) and the rest of M7 (more discoveries, the art passes the playtest named, the bot and balance redone).

| Decision | Where it shows up |
|---|---|
| A hollow reaching into the rim's margin is filled (a bog if deep), never a tarn: the rim's headwalls would cut it off and its water would be drawn as falling. Only the outlet falls through the rim. | 6.3 |
| Talus, scree, and boulder fields are drawn as packed, angular broken rock of mixed sizes, spilling across tile edges; buttresses along cliffs and the rim come in runs with gaps, each its own build, either way round. Render only. | 12.1 |
| More discoveries, each put where something real would make it, never by the deal: **torn-up earth** by a bulb patch (more often on an animal's trail or in its range) and **nibbled caps** by a mushroom patch, which say whether the plant was eaten (a suspicion: safe or unsafe); a **squirrel's hoard** of cones in old forest (pine nuts in any season, once); a **ground nest** in open grass by cover (eggs, days 1–16, once; best cooked); **rainwater** standing in hollows of bare rock for two days after rain (clean to drink, whatever the valley's water; noticed the first time). | 6.7 |
| The bot is a fairer probe: it skips greyed-out options, forages only with room, heads to camp from 18:00 wherever it is, keeps out of the water where there's a way round, carries two kinds of tinder until one is known to catch, fetches what a fire lacks before dark, gets up from a rest when an animal warns, and faces an animal known to back off when faced. The game's numbers are unchanged. | 11.4 |

**2026-11-27, the opening.** The user asked for a wake-up scene, the kid lying at the crash site, that explains the start.

| Decision | Where it shows up |
|---|---|
| A new run opens on pages read a click at a time: the flight and the crash in the dark, then waking by the wreck as the scene fades in (the pilot implied, the tail gone, someone looking, the goal). Where the kid was flying to depends on their background, and is never to see a parent. Esc skips it. It replaces the three-line caption. | 12.2 |

**2026-11-27, slower days, a kid who notices, clues, better walks, the wreck, shelters, fords.** The user asked for gravel shallows in the rivers and lakes, for what the kid notices to vary (not always the snow and the cold first; hunger, thirst; the wind through the jacket), for a clue to what to try when something fails, for clicked walks to take the kid's best way (a bridge in sight and near, easier ground), for something useful in the plane, for watching the trout not to come from clicking the ground, for builds to be clickable (sleep in the lean-to), and for time to run half as fast (tasks as they are).

| Decision | Where it shows up |
|---|---|
| A game minute is 20 ticks (was 10): an hour is a real minute. Tasks run at 16× and sleep at 180×, so they take the real time they did (sleep's speed kept for now; the user will check it in play). Walking and animals keep their pace. Every game-time duration in ticks is written with `MIN`, `HOUR`, `DAY`. | 5.1 |
| What the kid notices (thirst, hunger, wind, rain, wet clothes, hot sun, cold, tiredness) comes first when it's really so, most pressing first, back after eight hours in another wording. How the crash left the kid is dealt (as usual, parched, hungry, soaked and chilled). With nothing pressing, the first idea is the plane. The snow-on-the-peaks thought comes in the afternoon, or once the kid has felt cold. Water and food leave the first day's chain. | 12.2 |
| A failure's clue comes at once as a note, from the cause the game really had, in two steps at most, each once; thinking the flat-tinder clue through twice is the tinder-nest insight. The old one-off "it won't catch" reaction is gone. | 12.2, 8.3 |
| A clicked walk costs wading about six tiles of walking, gravel shallows a little, unseen ground a step more, marsh and loose rock a little; a game trail a tick less. | 5.2 |
| The forward wreck holds three finds, one per search: the flight bag (a second basket), wire (3 cord), aluminium (a signal flash). | 10 |
| Watching the trout is offered by clicking a trout, not the ground. | 12.4 |
| A lean-to, bed, or the overhang clicked: walk onto it and sleep till morning (at bedtime) or rest an hour (lean-to, bed). | 7.6, 5.2 |
| Gravel shallows: a flag on stream and lake-shallows tiles, where streams run slow and at the lake's stream mouths. Wet to the ankles, 8 ticks a step, no going under. Anyone wading elsewhere can now go under (before, only a poor swimmer); the user confirmed anyone can slip. | 6.3, 7.7 |

**2026-11-27, a smooth walk and camera.** The user found the camera too jerky following the survivor and asked for smoother movement or an easing camera; then, still jerky, for sub-pixel scrolling.

| Decision | Where it shows up |
|---|---|
| Free walking's pace eases toward the new ground's speed (half the gap a tick) instead of changing the instant the feet cross into a tile; from a standstill the survivor still sets off at full speed. | 5.2 |
| The camera eases after the survivor (about a seventh of a second behind) instead of being fixed to them, snaps on a jump, and keeps the survivor on the same screen pixel while the world scrolls. | 12.1 |
| Still jerky, so the game is drawn at the screen's own pixels: the camera and the survivor move by device pixels, not game pixels, while the art stays on the game's pixel grid. | 12.1, 11 |

**2026-11-27, thoughts and insights stop the game.** The user asked for every thought or realization of the kid's to pop up as a note and pause the game, instead of passing by at the bottom left.

| Decision | Where it shows up |
|---|---|
| A thought or an insight pauses the game and shows as a note on the notebook's paper in the middle of the screen until the player clicks or presses E; several come one after another. Neither shows in the lines at the foot of the screen (the journal's log keeps them). | 12.2 |

**2026-11-27, builds, what a kid knows, and the notebook.** The user asked for every build to work like the fire, for starting recipes to come from the kid's background, for recipe parts not to give discoveries away, and for the inventory to be the kid's own sketched notebook page.

| Decision | Where it shows up |
|---|---|
| Every build is chosen in Make, placed with a preview, and built from beside the spot out of what's carried; what's missing leaves a site to bring the rest to (or take apart). | 7.6, 8.2; Q28 |
| Any kid knows a fire, a lean-to, and a sharp stick; each background adds what it would teach (the reader the most); everything else is learned. A bough bed, reflector stones, and a covered woodpile are techniques now, learned by reflection (a night on the bare ground; an hour by a fire at night; a few fires and days). | 4.2, 8.1; Q47 |
| A recipe part is named only as far as the kid knows it: by its look once found, "which one here?" when the kind is known, else only what it's for ("a way to start a fire?"). No count, tick, or picture gives an unknown part away. | 8.2 |
| Sparks are offered on a laid fire only once the kid knows of them. A laid fire can be tried with anything in it; what goes wrong teaches tinder and kindling. | 8.3 |
| The inventory is a notebook page (carrying, and found) with pencil sketches and the kid's notes; Make uses the sketches; menus in play are notebook slips; the cursor's label is a paper scrap. | 12.4 |

**2026-11-26, after the second playtest.** Time went too fast to do anything, fire was too hard to work out, and the craft list and right-click building felt arbitrary. The art was liked.

| Decision | Where it shows up |
|---|---|
| Tasks fast-forward at 8×, dropping back to normal speed when anything worth seeing happens. | 5.1 |
| The crash is at 11:00, not 14:30. | 5.1 |
| The cold leads the first day: the kid sees snow on the peaks and wants a fire before dark. Thoughts are the biggest text on screen, and each step toward the first fire gets the kid's reaction. | 12.2 |
| Insights show on a slip of notebook paper: what was worked out, how, and what it adds to Make. | 12.2 |
| Make (C) is a notebook page with pictures, grouped by need in the kid's words, showing only what the kid knows; a part not yet identified in this valley is written as what it should be, with a question mark. | 8.2, 12.4 |
| A fire is chosen in Make, placed with a preview, laid (ring, tinder, kindling, wood), then clicked to light, every known way listed with what's missing. The other builds follow after this slice (Q28). | 8.3, 12.4; Q28 |
| Interfaces use the kid's notebook style where it makes sense. | 8.2, 12.2 |

**2026-11-26, after the first playtest (draft 6).** The game was fun but too menu-driven and visually flat.

| Decision | Where it shows up |
|---|---|
| Things to gather lie on the ground, drawn, and are clicked; the ground type alone gives nothing. All portable materials come only from them. | 6.7, 8.2 |
| Trout are fish drawn in the water, which can be watched and are speared one at a time. | 7.4, 9; Q34 |
| Things to discover, obvious (noticed) and subtle (only drawn). | 6.7 |
| Mouse and keyboard together: hover names, click to walk and act, right-click for a menu. | 5.2, 12.4 |
| Variety from a smooth noise field; things in sizes; the beauty pass now, in code. | 6.8, 12.1; Q43 |
| Build a slice first, judge it, then roll out (builds and crafting with pictures after). | 14, M7; Q28 |
| What's gathered or made but doesn't fit is set down at the survivor's feet, never lost. | 7.8 |
| Something used up (picked over, stripped, out of season, hands full) stays in the menu, greyed out with the reason, and takes no time. | 5.2, 12.4 |
| Trees two and three tiles tall, rock formations up to two, the split snag and the tail tall too; each blocks only its tile and can be walked behind. | 12.1, 6.8 |
| Placement by noise fields: forest with glades, copses, aspen groves, krummholz clumps, rock along ridgelines. | 6.3, 6.8 |
| The valley is made by its history: uplift, glaciers (trough, cirques, hanging valleys, moraines), erosion, water (moraine-dammed lake, tarns, outlet gorge, rivers from glaciers and snowpack), climate, and three centuries of forest fires. | 6.2, 6.3 |
| The lake is smaller (1,500–3,000 tiles) with a rough shore: points, bays, islands. | 6.3 |
| Trees are walked among and under; thickets of young growth are what can't be passed. | 6.3, 12.1 |
| Dens where each animal would really live, drawn and lookable. | 6.3, 9 |
| Game trails are each animal's own round (den or bedding, food, water, passes), meandering, never den to den; prints along each are that animal's, named by look; a warning thought on a bear's trail. | 6.3, 9, 12.2 |
| A game trail shows as a worn path only where the ground holds a tread (forest floor, scrub, sand; patchy on grass; never on rock, talus, scree, bog), so trails come and go; no prints on bare rock. | 6.3, 9 |
| Bands follow warmth (height and aspect), so the treeline climbs the sunny side; cliffs only where a band edge is steep. | 6.2, 6.3 |
| Valley generation may take as long as it needs (once per run); the in-suite world sample shrank to keep `npm test` quick, and the sweep stays the real check. | 6.3, 11.4 |
| Saves from before the new valleys are refused, not loaded into a different valley (schema 5). | 11.6 |
| The forward wreck looks like a crash: two tiles, broken and scattered. | 6.3 |
| The tutorial is the survivor's own thoughts, with a how-to line under each (can be turned off). | 12.2 |
| Only what really comes back within a run regrows (fallen wood and driftwood sooner after a hard wind); a tree's limbs, bark, and lichen, a deadfall's wood and punk, and loose stones are used up for good after a few takes. | 6.7, 7.4, 8.2 |
| The tail wreckage lies on a ledge under the rim when there's room: the rim's headwall is its back wall, cliffs flank it, and a thin lip below gives way in the slide. Its outline is ragged, never a ring. | 6.3, 10 |
| Game trails run at any angle (walked toward where the animal is going, pulled taut where the ground allows) and bend only where the ground makes them; still four-way tiles underfoot, drawn as one slanting line. | 6.3 |
| Deadfall lies at every angle and length; in a recent burn the trunks are charred and lie mostly one way, blown down by the prevailing westerly. | 6.3, 12.1 |
| A glacier has a forefield: bare rubble round it, a boulder ridge and then treeless open ground in front, so forest never runs up to the ice. Glacier ice is drawn crisp, not soft: bare blue-grey ice low down and old snow high up with a ragged line between, meltwater runnels down the bare ice, crevasse fields where it steepens and along its sides (across its flow, fitted over the ice round about), dirty edges with stones, a shaded wall of ice where it faces the viewer, and a cave where a stream comes out from under it. | 6.3, 12.1 |
| Every ground's outline is a smooth, wandering curve, never the tile grid (only the overhang floor keeps square tiles). Marsh lies in patches of ten tiles or more and is drawn as a wet meadow (sedge, small pools), not dark squares. | 6.3, 12.1 |
| Valleys differ in kind, not just in which way they face: where the ice stopped (the lake near the middle or well off to one side), how the trough bends, one to four side glaciers, sometimes a confluence of two great glaciers, sometimes a rock step with an upper lake, an outlet that may dog-leg; the crash as often by a side stream as by the main river. | 6.2, 6.3 |
| Most lakes have islands: knobs of rock with a rocky shore, a little sand, and pines. | 6.3 |
| Rocks are rounded, weathered masses shaded like the ground (boulders in all sizes, mostly small; crags as jointed buttresses), not sharp blocky ledges. A cliff is a rock face with buttresses along its open edge, not a crag on every tile. Fewer boulders. | 6.8, 12.1 |
| Aspens are slim white trees with upright, airy crowns, about 80% of a conifer's height (grown spruce and fir stand over them); green in late summer, each grove turning gold together, then thinning. | 6.5, 12.1 |
| Plant patches grow as clumps and drifts (each new plant beside another, now and then a seedling further off), drawn off-centre and either way round, never in rows. | 6.3, 6.8 |
| The tarn landmark is a real tarn: one the ice left (small and high, never the upper lake behind a rock step), or water filling the deepest small hollow on open high ground, shaped by it; never a stamped disc, never in the rim's margin. | 6.3 |
| A waterfall is a cascade down the river's own bed: ledges of wet rock across the flow with the water pouring white over them, its banks wet dark rock. Only where the river drops straight toward the viewer, with water above and below, is it drawn face-on: a sheet the width of the stream over a low rock face into a pool that runs on. | 6.3, 12.1 |
| Landmarks are drawn bigger than a tile where the real thing is: the rock arch about three tiles wide and two high, the split snag standing well over the forest, the bone pile and the carcass across a tile and more. Each still blocks (or not) only its own tile. | 6.3, 12.1 |
| Above the forest, water running down a gully wets a swale (wider on the flat, narrower where steep, ragged at the edges), so high meadow lies in swales and patches through the scrub, never in ribbons one tile wide. | 6.3 |
| A game trail is drawn as one line along its route, fading where the ground stops holding a tread; trails side by side are two braided paths, never joined across. | 6.3, 12.1 |
| Conifers come in three kinds, each where it would grow: pine after fire and on dry sunny slopes (a tall clear trunk, a narrow tufted crown), fir high up (a narrow dark spire), spruce in the damp valley and old forest (a full drooping cone). Each tree differs (lean, fuller side, ragged tiers, broken branches, now and then a broken top, shade), big ones show their trunks, and none stands on the tile grid. | 6.5, 12.1 |
| Trees, rocks, bushes, deadfall, and loose things stand off their tile's centre (a smooth field plus a hash, up to 7 px across for trees), so nothing lines up in rows or columns; the overhang, wreck, landmarks, dens, and falls stay anchored. | 12.1 |
| The survivor is drawn shaded (lit from the upper left), with eyes, a zipped jacket, boots, and a dark outline so they read on any ground. | 4, 12.1 |
| Free walking over the grid is being tried, behind one switch (Q46). | 5.2 |
| A cliff is where the ground steps down to the lower band, not into a gully within its own band; water falls only where the stream itself drops (fed from above, going on below), never on a bank beside it. | 6.3 |
| The map is the kid's own sketch: not to scale, only what's been seen and learned, labelled in their words, "me" only near a known place; it updates as soon as something is seen. The accurate map is kept for debugging only. | 6.4 |
| The journal is the kid's notebook, in the same paper and hand as their map; the diary says when by the part of the day (the time only with a watch). | 8.1, 12.1 |
| The diary is in the first person and the kid's own words, not the narration's; thoughts without quotes. | 8.1, 12.2 |
| The notebook gets wet when the kid does (wading, a fall in, rain without shelter): each soaking leaves a tide mark, time soaked leaves damage that never mends, and what was written before smudges or washes out. The map stays dry. | 8.1, 12.1 |
| Fallen trees lie across the streams (up to a dozen, near trees, where trails cross first, one near the start): a dry way over, slower, and slippery in the dark or when worn out. | 6.3 |
| The first public release is 0.0.1 (was Q45). | 11.1 |
| The bear's den is a cave: a mound of rock about three tiles wide with a dark mouth wide enough for a bear, the spoil heaped in front. The cougar's lair and the marmots' burrows stay small. | 6.3, 9, 12.1 |
| The three candidates shown together never share a name, background, trait, or tool, so every page offers one of each tool (the user saw two Miras, two anglers, two with glasses, and two multi-tools in the first valley). | 4.1, 4.3 |

**2026-11-25.**

| Decision | Where it shows up |
|---|---|
| The game will be released. It is like *Hatchet* but not the same. | Sections 1, 3 |
| The protagonist is selected or randomised at the start of a run. | Section 4 |
| Systems, not a scripted retelling. | Pillar 4; section 5.3 |
| Real-time, grid-snapped, pausable. | Section 5.2 |
| Standalone HTML and TypeScript with no backend server; no game framework. Phaser was considered and turned down for v1; reconsider if the later visual upgrades are taken up. | Sections 11.1, 12.1 |
| 12-minute game days as a starting point. | Section 5.1 |
| Morale is included as a lightweight mechanic. | Section 7.1 |
| Rescue is the win condition, by several routes. | Section 10 |
| The setting is mountains, deliberately unlike the novel. | Sections 6, 9 |
| The protagonist roster includes girls as well as boys. | Section 4.1 |
| The starting tool varies: hatchet, sheath knife, or multi-tool. | Section 7.2 |
| The build produces a single self-contained HTML file as well as a static folder. | Section 11.1 |
| Walking out over the pass is not in v1; reconsider afterwards. | Section 10 |
| The game lives in the html-games monorepo as `games/snowline/` and uses its existing build, test, and GitHub Pages deploy. | Sections 11, 14 |
| The title is **Snowline** (was Q14). The folder, URL path, and storage prefix are `snowline` to match. Renaming the folder after players have saves would change the URL and orphan those saves. | Section 3; 11.1, 11.6 |
| The art has the mood and feel of *Kingdom Two Crowns*, but not from the side view. Graphics are kept simple to begin with. | Section 12.1 |
| Permadeath, with no reloading and no forgiving mode (was Q4). | Section 5.4 |
| The valley is procedural, with authored set pieces and one hand-checked default seed (was Q6). | Section 6.3 |
| Tone: ages 10 and up (was Q7). | Section 12.2 |
| Claude makes the art for now, as sprites drawn in code (was Q10). | Section 12.1 |
| Hunting and butchering are abstract, but it is clear what is being done (was Q13). | Section 12.2 |
| The game is public from M0 with an in-development warning (was Q15). | Section 11.1 |
| Seven kinds of rule are dealt per valley to start with (was Q16). Bait, fibre, and bark are held back for after v1. | Section 6.6 |
| The valley notes show the possible outcomes, and what is determined against what is unknown (was Q17). | Section 6.6 |
| After a death the same valley can be played again, from its seed (was Q18). | Sections 5.4, 6.6 |
| Sound (was Q11): event hooks from the start, ambient sound in M4, effects and a few short pieces of music at key moments in M6. No music looping under play. | Section 12.3 |
| The rules change with each playthrough, by seed, after the board game *The Awful Green Things from Outer Space*: "that's why the player needs to learn the rules of the valley every time". | Section 6.6; pillar 1 |

Choices made in draft 5 to turn that decision into a design. The scope, the chart, and replaying a seed were agreed on 2026-11-25 (table above); the rest are still for review:

- **The seed deals which and what, never how.** The body, fire, weather, and the controls are the same in every valley. Seven things are dealt: wild plants, remedies, stone, wood and tinder, water, animal temper, and weather signs.
- **A deck, not dice.** Every valley gets the same mix of good and bad outcomes, differently assigned, so no seed is unfair. A few spare outcomes stop the last unknown being worked out by elimination.
- **A safe floor.** A handful of foods, boiled water, and fire behave the same everywhere, so a cautious player can live thinly without gambling.
- **Finding out is survivable.** A small taste is a small dose; nothing kills from one cautious test; every rule can also be learned by watching.
- **Things are named by appearance**, not by real species, so that a berry changing its nature between valleys stays believable.
- **The valley notes chart** shows what is determined and what is unknown, and lists the possible outcomes.
- **Remedies, animal temper, and weather signs are new content** that draft 4 did not have. They were added because they are where a dealt rule can turn out well as well as badly.
- **Backgrounds start with one valley fact** from their own field.
- **Replaying a seed keeps its rules**; after a death the default is a new valley.

Choices made in draft 5 to turn the art direction into a plan (agreed 2026-11-25):

- **The mood is carried by cheap things:** a colour grade for the time of day, darkness with firelight, a muted palette, a quiet interface, weather overlays, and sound. Sprites stay one tile and simply animated.
- **The costly parts of the reference's look are deferred, not planned:** tall sprites, smooth animation, a mirroring lake, long shadows, mist, and wind. They are listed in 12.1 as later upgrades, to add one at a time if the simple version falls short.
- **Sound moves earlier**, from M6 to M4, and there is a little music, because much of the reference's mood is in its sound (12.3).
- **What the player sees at night is exactly what the simulation lets the survivor see.**

Changes made in draft 4 that follow from the monorepo decision but have not been discussed individually, for review:

- **A test replaces the ESLint rule** that bans non-deterministic calls in `sim/` and `content/` (11.3, rule 8). The repo has no linter and CI does not run one; a test is enforced by the gate that already exists.
- **Playwright is not a dependency.** The browser replay check is a script run by hand before a release, on the pattern the other game already uses (11.4). CI checks the replays in Node only.
- **The 1,000-seed sweep and the bot runs are run by hand**, with a 10-seed sample in `npm test` (25 until 2026-11-26, when each valley became a simulation of about a second), because this game's tests now gate the deploy of every game (11.4).
- **Storage is prefixed with `snowline`**, and run saves stay in IndexedDB instead of the `localStorage` the other game uses, because the origin's storage is shared (11.6).
- **The single file is built into `dist/standalone.html`**, so it is published as a download alongside the hosted game (11.1).
- **Versions match the repo:** TypeScript 7, Vite 8, Vitest 5, semantic versions that change only at a release (11.1).
- **The spec moved** from `SPEC.md` to `docs/SPEC.md`, where the repo keeps each game's docs.

Choices made while building M0 and M1 (2026-11-25), for review:

- **Two outcrops by the overhang:** the dealt spark-stone and an edge-stone, so "the stone by the overhang" isn't itself the answer. 6.3's rule (the spark-stone is the one at the overhang) still holds.
- **Cliff bands only below the subalpine and alpine bands.** The valley floor rises into the forest as an open slope; the scramble routes are 4 into the subalpine band and 3 into the alpine.
- **The dealt water sources are always the lake and two streams.** The near stream's mouth is beside the start, so the foul source is never the only water near it. A tarn, when one is placed, is extra high water that is always clean.
- **The HUD shows a word for the time** ("Day 2 · dusk"), not a clock, in keeping with pillar 2. A wristwatch in the pockets could show the time later.
- **A test fire is a debug command in the simulation**, so night and firelight can be judged in M1, before fire exists (M3). It is in the command log, so replays stay exact.
- **The crash happens at 14:30 on day 1**, so the first dusk comes about two hours (eight real minutes) in.
- **Imports carry `.ts` extensions and only erasable TypeScript is used**, so Node runs the simulation and tools directly (`npm run inspect`) with no build step.

Changes made in draft 2 that follow from those decisions but have not been discussed individually, for review:

- Wildlife replaced with a mountain set: elk, cougar, marmot, pack rat, jays, and goats in place of moose, wolves, skunk, and turtle.
- The wreckage moved from the lake bottom to the alpine band; a rockslide, not a raised plane, opens the way to it.
- Three routes to fire instead of one.
- An autumn trout run replaces early-season eggs as the time-limited food.
- Elevation bands, viewpoints, and a descending snowline added.
- Protagonist backgrounds, traits, and starting tools added.
