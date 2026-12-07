# 18. Presentation

## 18.1 The look
**Worn technology:** a future that has been used hard and fixed cheaply. The mood of the genre's lived-in ships, and none of their designs (SPEC 3.2).
- Deck plans are top-down with heavy bulkheads, scuffed floor plates, faded hazard stripes, oil stains, hand-painted labels, and mismatched panels where something was replaced. Warm lamp light inside; cold dark outside.
- **Wear is drawn from state.** A rough component looks rough; a repair leaves a visible patch; a jury-rig is tape and wire. Each ship's stains and patches come from its own seed, so a ship looks like itself.
- **The ship is drawn at work** (2026-12-04, user): what runs moves, read from the state (`render/motion.ts` `motionOf`). The bells burn while she makes way (longer by thrust and burn, blue-white on an overburn, missing beats when the drive is rough; out when hove to or dry); thrusters puff and the lift engines' fans turn as she casts off and comes in, and a thruster puffs now and then under way; the air plant's and scrubbers' fans turn with life support; the drive's drum turns and shudders with the thrust; consoles', racks', and the reactor's lamps blink, a brown-out flickers them and no power darkens them; the engine board's gauges read the plant; the beacon strobes, the comms mast blinks, the sensor dish pings (quicker with a contact on the scope); the collar's lights chase as she comes in and hold green at a berth. **No glowing core** (ships.md). Real time, not game time; held still under the system's reduced-motion setting or `deadhead/still`.
- **What is going on, seen** (the playtest of 2026-12-04, SPEC 20): stars stream behind her while she makes way (still in port, held by `deadhead/still`); a walker's dashed path starts where she is, not at the tile she left; anyone at timed work (a repair, maintenance, a suit, stowing, dumping, treating, the accounts, feeding beasts, a spare off the rack) has an amber bar over them filling as it goes; a spare being carried is a box in her hands; a suit worn is gone from the rack; at a station's berth a boarding tube runs from the collar off to the right, landed the cargo doors stand open with ramps down, and either is clicked to go ashore; a patrol's cutter lies alongside while its party waits at the lock.
- **Freight by its size** (2026-12-04): big goods take whole bay squares (machinery, ore, ship's parts a square each), beasts a pen across two squares; small goods take quarters, now and then a whole pallet by the ship's seed, so the hold doesn't look stamped out (`render/cargo.ts` `SIZE`, `units`).
- **The frontier's dress** (2026-12-04, the user: "fancy this up", "the western space feel"). A space western is worn technology under lamp light on the edge of somewhere empty: the look leans to that, in code, with no assets (Q14) and nobody else's designs (SPEC 3.2).
  - *The deck:* a dusk lies over it and each room has its own lamp (warm in the galley and cabins, work light in the hold, a cooler bench light in the engine room, green in sickbay), pooled and falling off to the bulkheads; a few lamps on any ship are dim or dead, by her seed. Low power dims them and they flicker; with none the deck is dark but for red lamps at the doors.
  - *Outside:* in space a deep sky in a desert dusk's colours, and under a station's berth the world she is docked over (green, desert, ice, ember, gas, a moon, or a belt's rocks). On a world with air she stands on a dirt field: drifts, cart ruts, scrub, whitewashed stones, her shadow, dust blowing by. Airless ground stays a pad.
  - *Fire* is one roiling body with light on the room, embers, and smoke, not a tile's colour (Q68: the rules are as built).
  - *The frame:* wood-type headings, brass and oiled steel with screws, an enamel sign for the title, engraved plates, the log a ledger page, paper with grain and fibre, the port's tabs as signboards hung on a rail, chalkboards as framed slate.
- People are simple top-down figures, told apart by colour, build, and one thing they wear. Speech bubbles for banter, wrapped to show the whole line.
- Everything is drawn in code (Canvas 2D shapes and generated texture). No art assets in phase 1 (Q14).
- Port screens are **paperwork**: manifests, bills of lading, receipts, wanted notices, a lender's letter, each a styled DOM panel. Headings in a wood-type face (a slab serif from the system: Q14, Q67), numbers in a typewriter face.
- Colour is never the only signal: bands and alerts also have a shape or a word.

## 18.2 The screen
| Area | Shows |
|---|---|
| Centre | The deck plans, all decks side by side (stacked when the window is narrow). In port, the port's tabs can cover it. |
| Left | The desk: the shelf of the ship's books, the notes lying on it, the drawer at its edge, the bin on the floor below |
| Right | The ship's board: the builder's plate at its top (three lines, centred: the builder, the year, the hull number; the user, 2026-12-05) with her master's name under it (*Master: …*, the name only), the scope when there are contacts, ship status (each component's band), and trouble (the alerts) at its foot. Off its edge, the crew's drawer: the supplies, then who is aboard (each person's task, fatigue, wounds, and mood as far as the captain can tell), then the cargo's manifest |
| Top | Date and time, pace and speed, marks, days to payday, the destination and hours to run; at the right of the second row, under the notice, her cash and all she owes in one figure (the mortgage and other loans; what is owed where, missed payments, and a lien on hover; red when cash is short, a payment missed, or a lien on her) |
| Bottom | The log and banter |
| Over it | The map, the planner, events, and the almanac open as panels |

**Folding the panels** (the user, 2026-11-30). The desk, the ship's board, and the log each fold away: the side panels to a spine at the window's edge with their name up it (`[` and `]`, or the fold mark at the panel's corner, or a click on the spine), the log to its head. The deck view takes the room (refitting if fitted). Trouble while the ship's board is folded lights a red lamp on its spine. What is folded is the player's, for the page, in `deadhead/layout`; a window under 1,100 px wide starts with both side panels folded.

**The log's size** (the user, 2026-12-05: "i should be able to expand and contract the log panel on the bottom"). The log opens at three lines. Two arrows at its head step it: up by four lines at a time to at most half the window (never more than the 60 lines kept), down again, and down from three lines folds it to its head; up from folded opens it at the size she left it. A grip along its top edge drags it to any whole number of lines, and dragged right down it folds. The deck view takes or gives the room. Her size is kept with the layout (`logLines`); a window too short for it shows what fits. **It scrolls back** (the user, 2026-12-05: "the log bottom panel should be scrollable") through every line kept (60; the logbook has the rest): it follows the newest line until she scrolls up to read, and takes it up again when she comes back to the foot.

**A paper is drawn again only when what it shows changes** (the user, 2026-12-05: "buttons flicker when i hover over them"). A page rebuilt while the pointer is on it gives a new button each time: its hover starts over, and a click can fall between two of them. So a page's key holds what it shows of the time (the hour, the day), never the time itself; and a title is written only when it changes, or its tooltip never stands.

**The crew's drawer** (the user, 2026-11-30). Who is aboard and what each is doing is a drawer off the ship's board, the desk drawer's twin in the board's steel: a bar down the board's edge, shown while the board is out; clicked, or `c`, or `]` held, it slides out over the deck, and a click on someone in it gives them the orders. The supplies (fuel, rations, spares, medical stores, being held at the berth) are in it above the crew (the user, 2026-12-01), and the cargo below the crew (the user, 2026-12-03): a manifest headed by the hold's tons, the open hold lot by lot (a shipper's with where for and the days left, her own with what she paid a ton and whether it came from a back room) and the mail sacks by destination, then *Behind the panels*: each compartment and what is in it, and goods hidden in the sacks. It is named *Aboard* on its bar, with *Supplies*, *Crew*, and *Cargo* heads inside; cash and debt are on the top bar. `[` held does the same for the desk's drawer; either opens its panel first if it was folded. A press of `[` or `]` (let go before the hold) shuts that panel's drawer if it is out, and otherwise folds or opens the panel. Whether it is out is the player's, for the page, in `deadhead/layout`.

**The camera** (decided by the user). Fitting every deck is the default and the zoom-out limit. Zoom in to about 48 px a tile; pan, held to the ship. Home, or a double-click on empty space, goes back to fitting every deck. Trouble off screen is marked at the edge of the view, and clicking an alert, in the panel or at the edge, centres it. The camera is UI state, kept per run in `deadhead/view`, not in `GameState`. A deck's roof surface (SPEC 8.1) is drawn on the plan of the deck above, dimmer, with its seams, wear, and external fixtures; open tiles show the deck below.

**What lies behind her** (the user, 2026-12-05: "the background is not panned and scaled with the ship in the main view"). The sky, the world a station stands over, a landing pad, a dirt field with its dust on the wind, and the stars going by are the ship's surroundings: they pan and zoom with her. The picture is laid out for the fitted view with three tiles to spare on every side (the camera lets two past the ship's edge), so a fitted view looks as it did. The vignette at the window's edge stays the window's.

## 18.3 Controls
Mouse first; every action has a click. Keys are shortcuts.

| Do | How |
|---|---|
| Walk | Click a floor tile |
| Use a station, work on a component | Click it, then pick from its short menu |
| Select a crew member | Click them, or their row in the crew's drawer (`c`, or `]` held, pulls it out), or Tab |
| Order the selected crew member | Click a tile, station, or component |
| Zoom | Wheel (at the cursor), pinch, + and − |
| Pan | Drag with the middle or right button, or with the left on empty space; arrow keys |
| Make the log taller or shorter | The arrows at its head, or drag its top edge |
| Fold the desk or the ship's board | The mark at its corner, or its spine when folded; `[` and `]` (a press; with its drawer out, a press shuts the drawer) |
| Pick up a paper, put it down | Click it on the desk; drag it by its paper; double-click the paper to put it down; M the chart, A the gazetteer, N the notebook |
| Put a thing away | Drag it into the drawer (its bar, or `[` held, slides it out) or, a note or envelope, the bin; click a crumple to take it out |
| See the whole ship | Home, or double-click empty space |
| Pause | Space |
| Speed | 1, 2, 3 |
| Map, planner, almanac, notebook | M, P, A, N, or their buttons |
| Look closer at the chart | Wheel (at the pointer, 1× to 6×), drag to slide, *The whole chart* to go back; the *Show* ticks under it leave layers off; click a system for its ports and its worlds, each drawn as what it is (SPEC 5.10.3), anything else for what she knows of it |
| Close a panel | Esc |

Hovering anything says what it is and what clicking will do. Desktop only in phase 1, but nothing may depend on hover or the keyboard alone (Q5).

**The chart, looked at closer** (the user, 2026-12-05: "in the chart map, i should be able to filter what i want to see, zoom and scroll around, and click on things to get more information that I would know"; `render/map.ts`, `ui/mapPanel.ts`):
- **What to show:** a tick each under the chart for who holds what, names, lane days, ships, trouble (raids, blockades, rushes), the sky, way stations, and her course. Kept for the session, not the save.
- **Zoom and slide:** the wheel zooms about the pointer, 1× to 6×; marks and lettering grow by the root of it, so a closer look has room in it; a drag slides the sheet; *The whole chart* puts it back. The system map takes the same.
- **Kept current:** an open chart is drawn again the moment a course is plotted or put away, when she docks or casts off, and as the hours go (her place along the course, the other hulls; twice a second at most). (The user, 2026-12-05: "plotting a course requires a refresh to show the course on the map".)
- **A click for what she would know:** a system still opens its map and a port its gazetteer page. A lane pins a note (its ends, the days, a way station, the named sky it crosses, raids of late or a blockade as the harbour boards have it); a named piece of sky its kind and what it does to a ship; a hull what the harbour's board would say (name, class, master, from and for, the load); a body on the system map its kind, its air, why nobody lives there, or that it isn't surveyed. Nothing on a note is more than the chart, the gazetteer, or a harbour board already tells her.

## 18.4 The voice
Second person, present tense, short. Dry, fond, and exact about money.
- Say what happened and what it cost. No exclamation marks, no genre in-jokes, no narrator addressing the player about the game.
- Comedy comes from people and circumstance (pillar 2.7): what the cook thinks of the geese, the wording of a customs form, a tall tale getting taller.
- Deaths and losses are told plainly.
- All text lives in one table in `src/content/text/`, with slots; no strings in the sim or the UI code. SPEC 3 applies to every line.

Examples of register: *"The coupling holds. Odile says it won't hold twice."* · *"Customs would like a word. Customs would like several."* · *"Forty crates of geese, live. The manifest says 'quiet'."*

## 18.5 Sound
Built on `@html-games/sound`; read [its CLAUDE.md](../../../../packages/sound/CLAUDE.md) first.
- **The sim decides what is heard** (`sim/hearing.ts`, pure): the platform only plays it. Offline renders are seeded and repeat.
- **Every roll in sound code goes through one `dice()`** from the package, never `Math.random`.
- **Sound carries information.** The drive's hum roughens as its condition falls, and a tell (SPEC 8.4) is audible before it is visible; so are a reactor's stutter and stale air's slow fans. Held sounds rest when silent.
- Also: footsteps on deck plate, doors, alarms, the paper sounds of the port screens, each port kind's ambience.
- Everything heard that matters is also shown (a caption in the log), so the game plays with sound off.
- Sound arrives at M3 with the tells.
- **The band** (the user, 2026-12-05: "create some simple background western style music"; answers Q3). A few short tunes of our own for a small band: a guitar picked or strummed, a bass, someone whistling, a mouth organ, in open air. Background, and seldom:
  - **The tunes are data** (`content/music.ts` `TUNES`): each a phrase a part in the sound package's notation, and a form saying who plays in each pass (it starts and ends on the guitar). Three so far: *berth*, a slow waltz in G for alongside; *lane*, slow and alone in A minor for under way; *trail*, an easy amble in D that suits both. A minute or two each. None is anyone else's tune (SPEC 3).
  - **The sim says when** (`sim/hearing.ts` `music`): the kind of tune by where she is (a berth, a lane), and **hush** whenever there is something to listen for: an alert, fire, a hiss, a contact on the scope, a fight, the run over.
  - **Who decides** (`platform/music.ts` `musicBox`, `MUSIC` *(tuning)*): the first tune 6-14 s after the page is first touched; each plays once; then 150-330 s of quiet before another, never the same one twice running where there is a choice. Trouble fades it in 2.5 s and nothing starts until it has been calm 20 s; casting off or tying up under a tune that doesn't suit the new place fades it in 6 s, and one that suits comes 20-45 s later.
  - **The band's level** is the hum's: a tune renders at about −36 dB RMS with peaks near −17 (the drive under way is −35), on its own bus beside the ship's sound, so a tell is never under it.
  - **Its own switch**, *Music: on / off*, beside *Sound* at the log's head (`deadhead/music`); *Sound: off* silences both.
  - `npm run music` renders each tune seeded to `renders/music/` (a WAV, its numbers, a spectrogram, a MIDI file) and fails if one clips or two renders differ.
- As built at M3 (provisional): `sim/hearing.ts` gives the hum (level, roughness by the drive's band, a fault or sound tell, pitch by thrust), the reactor's stutter, the fans (wheezing when stale), a knock for a sound tell elsewhere, fire's crackle, a breach's or vent's hiss, the alarm, the berth's quiet; `platform/sound.ts` plays it. A *Sound* button by the log mutes it (`deadhead/sound`). A sound tell starting is captioned without saying where (*somewhere aboard, a sound that wasn't there before*); a caught one says what and where. Footsteps, doors, and the papers' sounds are still to come.

## 18.6 The interface is things in the world
Wherever a screen could be a menu, make it an object the captain would handle, written in the game's voice. Each must stay as quick to use as the menu it replaces, and several change what the player decides, not only how it looks.

| The thing | Stands in for | What it adds |
|---|---|---|
| **The lender's application** | Run setup (SPEC 4.5) | Tuning the game is filling in a loan form |
| **The last captain's notes** | Hints | Taped up at stations in someone else's handwriting, signed, opinionated, and the first pieces of the ship's past (SPEC 8.11). Peel one off to dismiss it |
| **The desk** | The top bar's paper buttons, a pocket, a discard (the user, 2026-11-30) | The left panel is the captain's desk. Along its top, a shelf of the ship's books and papers, four to a row (the user, 2026-12-05; the logbook, the ledger, the chart, the gazetteer, the notebook, the articles, the watch bill): a click picks one up as a loose paper over the screen, another puts it down. Below, the desk top: notes lie wherever they were dropped, one over another, a click bringing one to the top and picking it up. A new note comes sealed in an envelope; a click opens it, the note comes out, and the empty envelope is left lying for the player to bin. Every paper is loose: it opens in the middle of the deck view below the top bar the first time and where it was left after, drags by any part that isn't a control, the last touched on top, and stays out while the game goes on. The drawer is a bar down the desk's right edge (the twin of the folded desk's spine): clicked, or `[` held, it slides out over the deck, and whatever is dragged into it lies where it falls, a mess if the captain is messy, a click bringing a thing to the top. The bin stands on the floor below the desk's front edge: a note or an envelope dragged in is crumpled and shows in it, and a click on the crumple smooths it back onto the desk; never the ship's books. The bin goes ashore when she next docks: what is in it then is gone for good. The logbook is still read at the captain's desk on the deck (she walks there); the watch bill is picked up only under way. Where everything lies is the run's, kept in `deadhead/layout` |
| **The shipper's slip** | The tutorial (SPEC 4.5.1) | The first job's consignment note, arriving sealed in an envelope on the desk; opened, it lies there with the next step pencilled on it and how many are done (its hints wait until it is opened). Picked up: the whole note at a readable size, the trip's steps in the clerk's hand, ticked in pencil as each is done, the next with a line on how and a pencil ring on the fixture or control it needs. In the drawer or the bin it is put away (the hints stop); the captain's desk on the deck takes it out of the drawer too; emptied from the bin, the tutorial is over. A second slip comes out of the same envelope beside it where there is mail to teach: the postmaster's note (SPEC 4.5.1), the same paper with the post's steps, its pencil marks only while it is in hand |
| **The watch bill** | The planner (SPEC 10.3) | A chalkboard in the galley: names down the side, hours across at a steady width, the board scrolling on its own on a long trip; click an hour to chalk over it, double-click a block for all of it |
| **The contracts in a clip** | The jobs held (SPEC 7.1) | Every job taken is its slip, kept in a clip on the desk with the one due soonest on its face; picked up, each slip as it was on the board with the days left |
| **Pay packets on the mess table** | Payday (SPEC 12.4) | One envelope per person. When money is short the player chooses who waits, and the crew watch |
| **Where people sit at meals** | Crew bonds and friction (SPEC 12.3) | Who sits together and who eats alone, drawn on the deck |
| **The customs declaration** | The decision to smuggle (SPEC 13.4) | The player ticks what is aboard. What is left off is the lie |
| **The lender's letters, and the post** | Debt status, offers, news of people | Mail waits at ports and travels at ship speed. The lender's tone runs from "Dear Valued Customer" to "FINAL NOTICE"; former crew send postcards. **Her post lies on the desk like any other mail** (the user, 2026-12-04: *"the lender letters should appear on the desktop like other mail"*): every letter she picks up at a port (the lender's, a creditor's, a postmaster's, a postcard) is its own envelope on the desk top, pale, sealed, the sender's name typed along the bottom, a red seal and edge on a notice (a lien, a final demand, a contract lost). A click opens it and the letter is picked up as a loose paper: who it is from, where and when it was posted, what it says. After that it lies as a letter with its first lines showing; a click picks it up or puts it down; it drags to the drawer to keep or the bin to be rid of, and a binned one goes ashore with the rest when she next docks. One letter is up at a time. A desk laid on a run already going (an older layout, a scene) keeps only the newest three. The lender's counter no longer lists them (the user, 2026-12-05: *"drop the lender tab letters"*): the desk is where her post is |
| **The delivery receipt** | A delivery completed (SPEC 7.1) | The consignee's receipt on the counter, *Received* stamped on it: a line a job and what it paid; signed, it goes into the shoebox. Illegal work: a scrap in pencil, unsigned, pocketed |
| **The shoebox and the ledger** | Finances | Receipts pile up in a shoebox showing only cash in hand, the signed delivery receipts listed until the accounts sort them. Time spent on the accounts (SPEC 10.3) turns them into a ledger: where the money goes, and how many days until it is gone. **The ledger is a book on the desk's shelf** (the user, 2026-12-05: "there needs to be a ledger on the ship that the shoebox receipts get put into"; it had been on the lender's tab in port): opened anywhere, it shows the loose papers waiting and *Do the accounts*, then the book as last written up (by account and by month, the net, the days the cash will last) and what is owing today. The lender's page only says the book is aboard |
| **Chalked prices** | The market, and prices remembered from elsewhere (SPEC 6.5) | Old numbers are smudged in proportion to their age |
| **The captain's notebook** | Rumours (SPEC 14.2) | Struck through when proven false, with the captain's margin notes on who said it |
| **The wanted notice** | Standing (SPEC 13.3) | A sketch that gets more accurate as standing worsens, the sum offered, and the crimes as the authority tells them |
| **References** | Hiring and firing (SPEC 12.5) | Candidates carry letters from past captains, honest or not. The captain writes one for anyone who leaves |
| **The gazetteer** | The almanac (SPEC 5.8) | A thumbed copy with a previous owner's annotations |
| **The fuse panel** | Settings | Switches with painted labels: sound, hints, text size |
| **The builder's plate** | Version and credits | Riveted to a bulkhead: the yard, the year, and a hull number that is the game's version |
| **Stamps in the captain's papers** | Unlocks (SPEC 16.2) | Each endorsement is something a past captain earned |
| **The file, closed** | The ending (SPEC 14.4) | The lender's file on the captain, stamped PAID IN FULL, REPOSSESSED, DECEASED, or WRITTEN OFF, with the obituary clipped inside |
