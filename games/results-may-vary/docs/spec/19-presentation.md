# 19. Presentation

## 19.1 The look
**A mid-century laboratory in an ant farm.** The island is drawn side-on, cut through like a glass-sided ant farm or a cross-section in an old encyclopedia: everything the sim holds in cells is drawn from those cells (SPEC 5.1), and nothing is drawn that the sim does not hold. Everything is drawn in code (Canvas 2D shapes and generated texture); no art assets in phase 1 *(provisional)*.
- **Above the sea line:** sky by time of day; the beach, the jungle as layered leaf masses, cliffs, and the volcano's cone and crater, its fumaroles steaming (SPEC 5.5). Animals of each habitat move about it (SPEC 5.6).
- **Rock** shows its kind by colour and grain, in the bands the island's making laid down (SPEC 5.2, 5.3): dark basalt flows with joints, pale crumbly ash, cream reef limestone with shells in it, flecks of ore. Hot rock darkens toward red with depth over the magma, and shimmers where it is hot enough to matter. A span near its limit shows hairline cracks before it goes (SPEC 6.1).
- **Water:** the sea is translucent blue to the sea line, with waves on top and the light falling off with depth. The freshwater lens is a paler tint through the rock's pores, salt water a darker one beneath (SPEC 5.4). Seepage is drips and a wet sheen on a wall; a flooding room fills from the floor, its level a line.
- **Rooms** are dug out of the rock and fitted (SPEC 6.2, 6.3): tiled walls, green enamel, brass, bakelite, valves and dials, cable runs, lamps in wire cages, vats with bubbling liquid, cages and pens, a chalkboard on its frame. Lit rooms are warm against the dark rock; undug rock is never lit. At night the surface goes dark, and the light from lit rooms that reaches an opening shows there (a giveaway, SPEC 6.9).
- **Creatures of any body plan are drawn from what they express** (SPEC 8.2), never from a sprite per kind. A body plan (SPEC 8.2's ten, from upright to boneless; no other) gives a skeleton; its mass gives its size in cells; each expressed trait adds a drawn feature at its place on the skeleton: pads on the feet that grip, a club on the forelimb that strikes, mottling that shifts to match the wall behind, lines that glow when the body is charged, a banded hide, large ears. Two specimens with the same blocks look alike; a lab rat looks like a rat. Colour comes from the stock's own and the seed, never from a status.
- **Harm is B-movie, never gore** (SPEC 19.4): dents, scorch, smoke, bandages, a limp, a dazed spiral. No blood, no wounds drawn open, no parts. The dead lie still, greyed, and are covered with a sheet.
- **The scientist** is a figure in a lab coat, 1 cell wide and 2 tall, told apart by the coat, the goggles, and whatever device is in hand. Heroes are told apart by their method's dress (SPEC 15.2).
- **Typefaces:** a typewriter face for forms and tags; a newspaper's condensed headline face; chalk on the board; pencil for tallies and guesses; the scientist's own hand for the notebook, illegible scribble that resolves into letters as a thing is understood (SPEC 11.4).
- **Colour is never the only signal:** every alarm, state, and mark also has a shape or a word.

## 19.2 The screen
- **The cutaway fills the window.** At the default view the whole island fits a 1366 × 768 window, from the sky over the volcano's top to the deepest rock (SPEC 5.1), with a thin strip at the top. SPEC 5.1's size must give at least 4 px a cell at that view *(provisional)*, so the scientist stands at least 8 px tall and can be seen; its 192 × 108 cells give about 7 px.
- **The top strip** holds only what a wall clock would: the day, the time, the speed or *Paused*. Everything else is a thing in the lab (19.5).
- **The opening** *(the user's call, 2026-12-11; the timings provisional, Q69)*: a new run opens on the whole island, holds 2 real seconds, then moves in on the base to the closest zoom, following the scientist; the clock starts when it arrives. Any key or click ends it at once. A loaded run opens where its camera was.
- **The scientist's panel** *(the user's call, 2026-12-11; its design provisional, Q67)*: a panel along the foot of the screen with the scientist's face, which reacts to what they do and what is done to them and shows how hurt they are, and what they carry. The hand's tag and the strip's line on the scientist's health move into it. Designed before it is built (TODO, M0 item 15).
- **Zoom and scroll:** fitting the whole island is the default and the furthest the view zooms out, one key away (Home, or a double-click on empty sky). It zooms in to about 64 px a cell *(tuning; 32 until the user's call of 2026-12-12, Q73)* and scrolls, held to the island. **Follow** keeps the scientist centred until the view is moved.
- **Trouble off screen** is marked at the view's edge, toward it, with its kind as a word and a shape (an incident, a hero seen, a test running). Clicking a mark centres it.
- **Papers** open as loose sheets over the cutaway: picked up, they lie where they were left, drag by any part that isn't a control, and put down with a click outside or Esc. The cutaway goes on behind them unless paused. The notebook is always one key away, because it is always on the scientist.
- **Hovering anything** names it as the scientist would (*a violet crystal; hums low; smells of pennies*; *Specimen 14*; *basalt*). Hover never says what an unknown thing does (SPEC 2.1).
- The camera is the page's, not the run's: kept in a view key (SPEC 18.7), never in the save.

## 19.3 Controls
Mouse first; every action has a click, keys are shortcuts. Held keys and clicks become commands on the sim's tick (SPEC 18.4). What the scientist can do is SPEC 7.2–7.5's; this maps it.

| Do | How |
|---|---|
| Walk | Click a cell: the scientist walks there by floors, ladders, and lifts. Or A and D, held |
| Climb | W and S on a ladder; on a lift, W and S call it up or down |
| Use what is in front (a station, the bed, a door, a lever, an intercom point, the chalkboard, the desk) | E, or click it while standing there. Clicked from afar, the scientist walks there and uses it |
| Work a station | At the bench, the workbench, or the console, its own paper opens (SPEC 9.6, 10.1, 11.1); time runs while the scientist works |
| Pick up or put down a device or a small body | Click it where it lies (the workbench, a shelf, the floor, a rack) while standing there, or G for what is at the scientist's feet; one thing in hand (SPEC 7.4). **The thing in hand has a tag** at the foot of the screen *(provisional, Q65)*: a device's number, its core's look, each source's level as pips, and its dial; a body's name |
| Set the carried device's dial | Click 1, 2, or 3 on the hand's tag, or R to turn it one on *(provisional, Q65)* |
| Use the carried device | F, or click a target within reach: it acts on what is in front of the scientist, tested or not. A click on the scientist turns it on themself |
| Rewrite the roster by day | Walk to the chalkboard and use it; drag a specimen's number into another job's column. Time does not stop |
| Pull an alarm lever, or reset it | Use the lever: pulled, its drill runs (SPEC 12.5); used again, the all-clear |
| Call a specimen on the intercom | Use an intercom point, then pick a number from the handset's list and where to send it (*here*, *the test chamber*, *a guard post*, *its duties*: SPEC 7.5) |
| Read the notebook, pencil a guess | N anywhere; click an entry's margin to pencil a guess, again to rub it out |
| Read the paper | P anywhere: today's on top, the older ones stacked under it |
| Ring the shift bell (end the morning) | Enter, or the bell on the chalkboard's frame |
| Go to bed | Use the bed |
| Pause | Space |
| Speed | 1, 2, 3 (1×, 2×, 4×) |
| Zoom | Wheel (at the pointer), + and − |
| Scroll | Drag with the right or middle button, or with the left on empty sky or rock; the arrow keys |
| See the whole island; follow the scientist | Home, or double-click empty sky; C |
| Close a paper | Esc |

Desktop only in phase 1, but nothing may depend on hover or the keyboard alone.

## 19.4 The voice
The scientist takes the work entirely seriously. The game's text is in the register of a lab report and never winks.
- **Observations** are third person, past tense, measured as finely as the instruments allow and no finer (SPEC 11.3): *est.* without a scale, *412 kg* with one. No exclamation marks, no jokes about the genre, no narrator speaking to the player about the game.
- **The scientist** is called by name or *the applicant*, never by a pronoun the player was not asked for. Specimens are *Specimen 14*, *Subject 14* under test, *it*. Never "mad", never "evil", in the scientist's own text.
- **The paper's voice is different:** the mainland is alarmed, and says so in mid-century headlines. It calls them *creatures*. It never knows more than the world knows (SPEC 13.3).
- **B-movie violence, no gore:** things are crushed, thrown, frozen, carried off, never described in pieces.
- **All game text is data**, in one text table in `src/content/text/`, with slots; no strings in the sim or the UI code. SPEC 3 applies to every line, and its banned words appear in none.

Examples of the register:
- *"Subject 14 exhibited sudden enlargement (est. 400%). The ceiling was not rated for this."*
- *"Subject 22 passed through the east wall at 14:10. Its whereabouts are not known. The east wall is unchanged."*
- *"Specimen 9 declined to report to the test chamber. Specimen 9 was present for the test on Subject 8."*
- *"Trial 3. Rat. No visible effect. The rat disagrees."*
- Cage tag: *"SPECIMEN 23. Base: feral boar. Blocks: coconut crab C; gecko B. Diet: omnivore. Handle with: tongs."*
- IN CASE OF card: *"IN CASE OF FIRE: Nos. 4, 7 to the pumps. All others to the dock. Do not use the lift."*
- The paper: *"CREATURE SEEN AT FISH MARKET. Police 'Following Leads'."*

## 19.5 The interface is things in the lab
Wherever a screen could be a menu, it is an object the scientist would handle, in the game's voice. Each is as quick to use as the menu it replaces. **Required** are the design core's; **added** are this section's and the other sections' *(provisional, Q59)*, each changing a decision. What each holds is its system section's; how it looks is here.

| # | The thing | Where it is | Stands in for | What it adds | Holds (SPEC) | Source |
|---|---|---|---|---|---|---|
| 1 | **The grant application, stamped REJECTED** | The title screen: the form on a blotter | Run setup | Setting up a run is filling in the form; Reviewer 2 is met before the run starts, and resubmitting shows another | 4.4 | Required |
| 2 | **The duty roster on a chalkboard** | A fixture, on the quarters' wall at the start (SPEC 6.8) | The plan of jobs | Numbers chalked in job columns; by day it changes only with the scientist standing at it | 12.1, 12.6 | Required |
| 3 | **IN CASE OF cards** | A framed card beside each alarm lever | Alarm responses | Each drill written where it is used; pulling a lever runs the card | 12.5 | Required |
| 4 | **The lab notebook** | Always on the scientist | The codex of what is known | Blueprints in an illegible hand that turn legible, tallies in pencil, ink when established, the player's own pencilled guesses | 11.4 | Required |
| 5 | **Cage tags and vat labels** | On each cage, pen, and vat | A creature's stats screen | Only what the scientist wrote or measured; a tag says what is known, not what is true | 8.1, 9.6 | Required |
| 6 | **The morning paper** | On the desk at dawn | The world's state | Front page (last night's outings, how alarmed the world is), the shipping column (boats coming), small items (heroes foreshadowed); halftones drawn from the sim | 13.7, 14.5 | Required |
| 7 | **The mail-order catalogue and its order form** | On the desk | The shop | Numbered items and prices; the form torn out, filled in, sent with the boat; every order leaves a trail | 13.5, 13.6 | Required |
| 8 | **The invitation to a Demonstration** | Typed at the desk; printed in the next paper | The ultimatum | Worded as a conference notice; the day chosen sets the siege's length | 17.4 | Required |
| 9 | **The final front page and the abstract** | Over the cutaway at the end | The ending | A headline, then the programme as a journal abstract with a stamp and a reviewer's comment | 17.6 | Required |
| 10 | **The days-since-last-incident sign** | An enamel sign with flip numbers on a wall the player places | A safety statistic | A real counter of whole days, back to 0 at any incident; the best run painted on a strip beneath | 6.3 | Required |
| 11 | **The alarm clock** | On the bedside table | Night and waking settings | The hour the scientist wakes. An earlier hour buys working time, and lit rooms at night are a giveaway | 4.3 | Added |
| 12 | **The corkboard of clippings** | In the quarters | A list of known threats | Each hero the paper has named, or who has been seen, pinned as a clipping with what the scientist knows: method, what they came for, the way they got in, how it ended. A hero driven off is re-pinned with *knows the layout* | 15.1, 15.6 | Added |
| 13 | **The wireless set** | A fixture, wherever it is fitted | Live news by day | Bulletins on the hour from the broadcaster, heard only within earshot of the set: by day, what tomorrow's paper will print about the island (a boat seen leaving, a landing). Being near it costs the scientist's time | 13.7, 15.4 | Added |
| 14 | **The fuse board** | In the power room | Power priorities | A fuse for each room and one for the passages (SPEC 6.4), labelled in the scientist's hand, set in order: in a shortage the last goes first, so the order decides what a blackout opens | 6.4, 16.7 | Added |
| 15 | **The specimen register** | A ledger on the desk | A list of every specimen | Every number ever issued, in order, with its stock, its job, and its end, struck through when dead; and the tests each was present for. Clicking a line centres that specimen | 8.1, 8.6 | Added |
| 16 | **The programme of work** | Pinned in the quarters | The objectives | The plot's stages in plain words, crossed off as met; the principles the Demonstration may be built on | 17.1, 17.2 | Added |
| 17 | **The bound volumes** | A shelf on the title screen | Past runs and unlocks | Each past programme a volume with its abstract; resubmitting one plays its island again | 17.7 | Added |
| 18 | **The switch plate by the door** | Beside the quarters' door | Settings | Sound, music, text size, still motion | 19.6 | Added (a look only: it changes no decision) |
| 19 | **The chart of the strait** | Beside the chalkboard | What is known of each target | Each target pinned with its door, its guards as last reported, lit or dark, how soon the police come; only what the paper and earlier outings told | 14.1 | Added |
| 20 | **The dock slip** | Pinned at the dock at dawn | An outing's results screen | What came back, in the lab-report register; what was seen is the paper's | 14.4 | Added |

The table above is the list a later checklist reads: every row is built as a thing in the world, never a menu first.

## 19.6 Sound
Built on `@html-games/sound`; read [its CLAUDE.md](../../../../packages/sound/CLAUDE.md) before any sound work.
- **The sim decides what is heard** (`sim/hearing.ts`, pure, as in Snowline and Deadhead); the platform only plays it. Every sound comes from something the sim holds, at a place. No sound plays for mood alone where it could mislead.
- **Every roll in sound code goes through one `dice()`** from the package, never `Math.random`, so offline renders are seeded and repeat, and the package's tools measure and compare them. Claude can't hear the result; the numbers stand in until the user listens.
- **Heard at the scientist's ear** *(provisional, Q60)*: loudness falls with distance; rock between muffles by its kind (SPEC 5.3: dense basalt carries a low rumble, loose ash deadens, water carries far); open rooms and shafts carry. Left and right pan by which side of the scientist a sound is on. The same hearing wakes the scientist (SPEC 4.3, 7.6), and gives specimens and heroes what their own hearing stat hears (SPEC 8.2, 15.5): one rule for every ear.
- **Sound carries information.** What there is to hear, and what it tells *(provisional)*:

| Source | Heard as | Tells |
|---|---|---|
| A core component (SPEC 10.2) | Its kind's hum (low, high, in pulses, rising, a whine, a purr), near the bench, the store, or in hand | Which kind of core this is, by ear; modifiers are silent |
| A device in use | Its core's hum, swelling with the dose; a *bang* flaw's report (SPEC 10.8) through the base | That it is working, and how hard |
| Rock under load (SPEC 6.1) | Creaks and ticks, quickening as a span nears its limit | A cave-in coming, and roughly where |
| Water (SPEC 5.4, 6.5) | Drips of seepage, rising to a trickle, then a rush | A flood coming |
| Heat (SPEC 5.5) | Hot rock ticking; the fumaroles' hiss | Where it is hot |
| Power (SPEC 6.4) | The plant's hum; a held cell door's or field's hum, which dies in a blackout | That the cells are still shut |
| Vats (SPEC 9.6) | Bubbling, quickening as a specimen nears hatching | Something is about to hatch |
| Specimens (SPEC 8.5, 8.6) | Calls by body and temperament; growling and pacing as loyalty runs low | Trouble in the cells before it is a revolt |
| Heroes (SPEC 15.2, 15.5) | Footsteps and gear by method: an infiltrator near silent, a brawler loud, a squad in step | Someone is in the base, and what kind |
| The alarms (SPEC 12.5) | Three different bells: a klaxon for intruders, a rising siren for containment, a ringing bell for fire or flood | Which drill is running, from anywhere |
| The world (SPEC 13.4, 13.5) | The supply boat's horn, a launch's engine, aircraft, gunfire from the sea | Who is arriving, before they are seen |
| Work | Picks and claws by rock, the workbench's sparks, the console's relays, chalk, the typewriter, paper | What the base is doing |

- **Everything heard that matters is also shown:** a caption of a few words at the source if it is in view, or at the edge toward it (*creaking ›*), in the scientist's words. It never says more than the ears could (no unknown named), so the game plays the same with sound off.
- **Music** *(provisional, a frame)*: a few short cues of the game's own for a small mid-century studio band, background and seldom, and hushed whenever there is something to listen for (an alarm, a creak, a hero, a test), as Deadhead's band is. None is anyone else's tune (SPEC 3.3). Its own switch on the switch plate (19.5), beside *Sound*.
- **Levels:** the hums and tells sit above the music, never under it.
