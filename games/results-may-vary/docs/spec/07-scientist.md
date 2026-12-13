# 7. The scientist

The player's hands. Only the scientist splices, invents, and runs tests, and only where they stand (SPEC 2.3). Keys and mouse are SPEC 19.3's; this section says what the scientist can do with them. Times are in game time with real seconds at 1× in brackets (1 game hour is 15 s; SPEC 4.3).

## 7.1 The scientist's body
A body like any other (SPEC 8.2), so every device works on it.

| Stat | The scientist *(tuning)* |
|---|---|
| Mass | 70 kg; 1 cell wide and 2 tall |
| Strength | 40 kg |
| Speed | 4 |
| Senses | sight 5, hearing 5, smell 5 |
| Diet | a person's (SPEC 8.4) |
| Heat tolerance | 5 to 40 °C |
| Wits | 8 |
| Temperament | nerve 5, temper 3 |
| Harm | 0 at the start |

- **What changes it:** devices (SPEC 10.7), the scientist's own genes at the splicing bench (SPEC 9.7), harm (7.7). Nothing else.
- **A person's size** *(provisional, Q69; changed after the first playtest, 2026-12-11, where one step of growth ended a run)*: stations and ladders are for a body one cell wide with hands (SPEC 8.3). A scientist grown a cell too tall for the room stoops or crawls (SPEC 8.3), works a station half as long again, and climbs a ladder whose shaft fits them. Grown past one cell wide, or too tall to crawl, or shrunk under a cell tall, they can work no station until it is undone, and fit doors and vents as SPEC 8.3 says.
- **Wits** set how fast the scientist works: every station time is multiplied by 8 ÷ wits *(provisional, Q18)*. Below wits 4 the notebook can't be read (the ink swims) and no station can be worked.
- **Temperament** matters only in a fight (SPEC 16.6). The player drives the scientist whatever their temper.

## 7.2 Moving
- **Walking:** left and right along a floor, at 2 cells a second at 1× for speed 4; each point of speed above or below 4 adds or takes 0.5 cells a second, never under 0.5 *(tuning)*. In the sim that is 100 mm a tick (positions are in millimetres, SPEC 18.3).
- **Ladders:** up or down at 1 cell a second (50 mm a tick) *(tuning)*. Stepping on or off takes no extra time.
- **Lifts:** called from any floor it serves; the car comes at 3 cells a second, and boarding or leaving takes 1 s *(tuning)*. A lift needs power: in a blackout (SPEC 6.4) a car stops where it is, and a scientist inside waits for the power.
- **No jumping**, ever. A gap one cell wide is crossed only by a floor, a span, or the long way round.
- **Steps:** a ledge is walked up in stride, with no extra time, as SPEC 8.3 gives every body: up to its box's height less one (the scientist one cell; a body one cell tall none), where the body fits on top. Higher needs a ladder. A click's path takes steps too. *(Found unbuilt in the first playtest, 2026-12-11.)*
- **Going somewhere:** held keys walk and climb; a click on a reachable place walks the scientist there by the shortest way over floors, ladders, and lifts (SPEC 18.4). A held key cancels the walk.
- **Doors:** an unlocked door opens as the scientist walks through it (1 s). Locked doors and what powers them are SPEC 6.7's.
- **Falling:** off an edge, down a dug-out floor, or when a ladder goes. A fall of 1 or 2 cells does nothing; each cell beyond that does harm as SPEC 8.3 gives every body (2 + mass ÷ 50: 3 a cell at 70 kg). Landing in water does nothing.
- **Water:** water to the scientist's waist halves the pace. Over the head the scientist swims at 0.5 cells a second in any direction *(tuning)* and holds their breath as SPEC 8.3 gives every body (10 s at 1×, 200 ticks; then 10 harm a second). Smoke over the head counts as water for breath.
- **Heat:** a cell hotter or colder than the scientist's tolerance does 5 harm a game hour for each 10 °C beyond it *(tuning)*.
- **The pause** (SPEC 4.3): the scientist's hands do nothing. No step, no station, no device, no chalk. The player may read the notebook and pencil guesses in it: a guess is the player's, not the scientist's, and changes nothing in the world (SPEC 18.6).

## 7.3 Stations and work
One body, one job: the scientist does one thing at a time, standing at the place it is done. Work runs on the clock while the scientist stands there; the clock does not stop for it.

| Where | Work | Time *(tuning)* | Needs |
|---|---|---|---|
| Splicing bench | Reading a sample, splicing, starting a vat | As SPEC 9.6 gives | Power for the sequencer |
| Workbench | Arrange a device in its case (SPEC 10.1) | None: the clock is stopped while the bench is open | Pieces in the stores (SPEC 6.6) |
| Workbench | The fever, once the case is closed | 10 min for each piece, conduit, and fitting in it *(provisional, Q71)* | Parts (SPEC 10.6) |
| Workbench | Take a device apart (its components come back; its parts don't) | 1 h (15 s) | |
| Workbench | Open a device made before and change it (SPEC 10.1) | 10 min for each thing added or moved, worked once it is closed *(provisional, Q72)* | Parts, if it makes more |
| Workbench | Fill a source at its tool (SPEC 10.1) | 5 min a measure, worked once the bench is closed *(provisional, Q72)* | |
| Workbench | Recharge a trap; refill an injector (to be designed, SPEC 10.1) | 1 h (15 s) | |
| Workbench | Build an instrument for the chamber (SPEC 11.2) | 2 h (30 s) | Parts |
| Test chamber's console | Load a lab rat, mount a device, set the dose, run a trial (SPEC 11.1) | 5 min to load or mount; 20 min a trial (5 s) | Power |
| The machine's room | Build a machine, standing in the room it fills (SPEC 10.6) | 12 h in all, over as many visits as it takes | Parts hauled there |
| Chalkboard, levers, intercom | 7.5 | 7.5 | |

- **Hurt or unrested** (7.6, 7.7): every time is half as long again. Badly hurt, the scientist can't work a station at all.
- **Interrupted** when the player moves the scientist away, the scientist takes harm or falls, a body grabs or attacks them (SPEC 16.1), water reaches the station's cell, or a powered station loses power. Work done is kept: walking back picks it up where it stopped.
- **A fever broken off** resumes where it stopped, but the device it makes carries one more flaw (SPEC 10.8).
- **The desk** holds the paper, the catalogue and order form, the grant application, and the typewriter (SPEC 19.5). Today's paper is read from anywhere, with no walking (SPEC 19.3). The order form and the typewriter are worked in the morning from anywhere (SPEC 4.2), and by day only standing at the desk *(provisional)*.

## 7.4 Carrying a device
- **One thing in hand:** one device, or one body of 10 kg or less (a lab rat), never both *(tuning)*. The notebook is always with the scientist and doesn't count.
- **Picking up and putting down:** a device lies where it was made or left: on the workbench, on a store shelf, on any floor cell. Picking up or putting down takes 1 s; swapping one for another where it lies, 2 s. Carrying doesn't slow the scientist. **At the workbench a device set down is hung on the device rack** (SPEC 6.3) on the first free peg, and one made or worked on there is hung when the work is done; with every peg taken it lies on the bench. A device on the rack is taken up, opened, or taken apart from the workbench as one lying there is *(the user's, 2026-12-12; provisional, Q74)*.
- **A body in hand** *(provisional, Q65)*: picked up only where a collar could be fitted (below): from a rack or a pen's hatch, or down, asleep, or held fast; 5 s. Set down into a rack or a pen it fits, at the console (it is loaded as the subject), or on the floor, where it is loose.
- **What can be carried:** every form but the machine (SPEC 10.6). A ray is used from the hand; an emitter is carried switched off and set down to run, or switched on in hand (its field holds the scientist too); a collar, an injector, or a trap is carried to where it is fitted or set.
- **Handing it over:** to a specimen in front, to wear or to carry on tonight's outing (SPEC 12.6): 2 s, with the same hold as a collar.
- **The dial:** a carried device's dose is set on its dial, 1, 2, or 3, at any time (1 s; SPEC 10.7).

### Using it on what is in front
- **Tested or not.** Nothing stops the scientist using a device the notebook knows nothing about.
- **Aim:** the scientist faces left or right. The player points at a target within range (SPEC 19.3); with none pointed, the target is the nearest body in front on the scientist's floor, else the cell in front at head height.
- **On themself** *(provisional, Q65)*: the scientist may turn any hand-held device on themself, in the same time; a person is a kind of subject (SPEC 11.5).
- **A target is** a body (a specimen, a hero, a rat, a wild animal), a cell (rock, water, air, smoke), or a door. Other fixtures take only what SPEC 10.7 says they take.

| Form | Use from the hand *(tuning)* |
|---|---|
| Ray | Fire at the target, up to 8 cells away along a straight line: 1 s. The beam stops at the first body, solid cell, water cell, or shut door on its line |
| Emitter | Switch on or off: 1 s. Its field is SPEC 10.6's |
| Collar | Fit to the body in front, or take it off: 5 s. The body must be held: in a cell, pen, or the chamber, down (7.7), asleep, or a specimen of loyalty 50 or more that stands for it (SPEC 8.6). The scientist may collar themself |
| Injector | Inject the body in front: 2 s; the same hold as a collar. The scientist may inject themself. Or fit it to a specimen to fire by itself (SPEC 10.6) |
| Trap | Set on the floor cell in front: 5 s; armed a minute later. Taking it up again: 5 s |

## 7.5 Meddling
By day the plan changes only by the scientist being there (SPEC 2.3). None of these stop the clock.
- **The chalkboard** (SPEC 12.1): the scientist stands at it and rewrites lines of the roster, one specimen's line at a time, 15 game minutes each (about 4 s at 1×) *(tuning)*. A line counts once it is written; walking away keeps the lines already done. Specimens read the board as SPEC 12.6 says.
- **Alarm levers** (SPEC 12.5): pulling one takes 1 s. The alarm of its kind sounds and its IN CASE OF card's drill runs. Pushing it back up, at any lever of that kind, stands the drill down. The cards are SPEC 12.5's to write.
- **The intercom** (SPEC 6.7): standing at an intercom point, the scientist calls one specimen by number and sends it to one place: **here**, **the test chamber**, or **a guard post**, or back to **its duties**. 5 s *(provisional)*. The call is heard wherever SPEC 6.7 puts a speaker, by a specimen of hearing 1+ and wits 2+ (SPEC 12.6); the specimen drops its task and goes, unless it refuses (SPEC 12.7). A specimen called *here* waits there two game hours, then goes back to its line.
- **Doors and switches:** opening, shutting, and locking a door, a lift's buttons, an emitter's switch, a machine's panel: 1 s each, standing at it.

## 7.6 Sleep and waking
- **Bed:** from 18:00 the scientist may lie down in their bed (SPEC 6.3). Asleep, the night runs fast (SPEC 4.3). They wake at the hour set on the alarm clock (06:00 unless set earlier; SPEC 4.3), or at 06:00 when the morning begins.
- **Staying up:** the scientist need not go to bed. Awake at night the clock runs as by day, and the next day the scientist is **unrested**: every station time is half as long again *(provisional)*.
- **What wakes them** *(provisional, Q7)*: only what the sleeping scientist would perceive, as SPEC 4.3 lists it: a lever's bell, a sound loud enough at the bed (SPEC 19.6 says what is loud), being touched or harmed, smoke or water in the quarters, or the alarm clock's hour. An incident nobody raised and nobody hears does not wake them. The player cannot wake them at will. The sim decides what they hear.
- **Woken**, the clock goes as by day and the player drives. Lying down again sends the night back to its fast pace.

## 7.7 Harm, capture, and death
Harm is 0–100, as for every body.

| Harm | State | Effect *(tuning)* |
|---|---|---|
| 0–29 | Well | None |
| 30–59 | Hurt | Walks at three-quarters pace; station times half as long again |
| 60–89 | Badly hurt | Walks and climbs at half pace; works no station |
| 90–99 | Down | Can't move or act. Rises at 89 after 2 game hours unless harmed again |
| 100 | Dead | The run ends (SPEC 4.6) |

- **Harm comes from** falls, water and smoke, heat and cold (7.2), a fight (SPEC 16.1, 16.6), cave-ins (SPEC 6.1), and devices, the scientist's own included.
- **Mending** *(tuning)*: 3 harm a game hour asleep in bed, 1 a game hour awake. A device may mend faster (SPEC 10.4).
- **Taken:** a hero who holds the scientist (SPEC 16.1), or finds them down, may carry them off. If the hero gets out through an opening with them, the scientist is taken and the run ends (SPEC 4.6). Anything that stops the hero on the way (harm, a door, a guard) drops the scientist where they are.
- **A mind swapped** (SPEC 10.4): the player drives whichever body holds the scientist's mind, with that body's abilities (SPEC 8.3): no hands, no stations. The scientist's own body, with the other mind, acts as that mind would (SPEC 8.5). If either body dies while they are swapped, the scientist is dead *(provisional)*.
