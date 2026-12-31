# The Drone rack (Dec 30, 2026): the question, the build, its measures, and his look

Where it came from, what the bots showed before and after, how it was built and gated, and what he said. What is built is in FEATURES (§11 "The Drone rack", "Hunters: no ammunition, and two to a bay again"); the decisions are SPEC §15 "The Drone rack (Dec 30)"; §16 Q110 is closed.

## The question it came from
The user, Dec 30, 2026: "what changes in drone survivability if we have them repair when they return to the bay?" Nothing: they already do. A docked drone is only a count on its bay, and every launch makes a whole drone of 10 hit points; the repair is free, instant, and shown nowhere.

Measured with the standard bot, 60 battles, a Carrier's stock bays as they were that morning (3 repair drones, 3 sentinels, 6 hunters), each clip's own battle at its ordinary length, to 300 s:

| | Shot down | By one hit from full | Hurt first, then killed | Of those, had time to fly home | Docked hurt (of all dockings) |
|---|---|---|---|---|---|
| Repair drones | 53 | 32 | 21 | 20 | 28 of 325 |
| Sentinels | 112 | 62 | 50 | 46 | 21 of 317 |
| Hunters | 286 | 202 | 84 | 62 | 192 of 1,442 |

- Two thirds of losses (296 of 451) are a single hit from full: 10 hit points against rounds of 12 to 100. No repair rule touches those.
- The repair on docking is worth most to hunters, who dock between prey: 933 hit points given back in 60 battles, about 1.5 drones' worth a battle against 4.8 hunters lost a battle. Sentinels and repair drones got back 1 to 2 hit points a battle.
- A hurt drone doesn't come home: each kind leaves only by its own rule. A rule sending a hurt drone home could save at most the 128 that had time to fly back (28% of losses), less in practice. Not built; he chose numbers instead ("upgrading the bay should increase drone numbers").

## The rack, measured
The same 60 battles on the finished build, the Carrier's three bays at no rack (3 drones a bay) and at three levels (6 a bay):

| | No rack | Rack 3 |
|---|---|---|
| Repair drones lost | 39% | 26% |
| Sentinels lost | 62% | 60% |
| Hunters lost | 76% | 71% |
| Extractions of 60 | 33 | 35 |
| Kills a battle | 39.1 | 41.3 |
| Capacitor dry | 0.2% of the time | 1.1% |

The rack doesn't make a drone last longer: about the same share is lost, so twice as many fly and twice as many are left at the end. The battle's result barely moves with the bot driving. The script is `drone-survival.mjs` in `behemoth-dec30-rack/` under `~/.claude/projects/-Users-todd-Projects-html-games/` (battles, seconds, rack level).

## How it was built
One orchestrated run: a lead, one packet (every part of the rack sits on what a bay counts as its drones), one send-back. The director read no code; no simplify pass (one packet). Commits `c887ee1` (the build, 47 files) and `fdb8402` (its records).

- **The pictures came in mid-build**, at his word, on hearing a bay of two would still be drawn with five pads: "redraw the hunter bay picture to show its drone count", then "do the repair and sentinel bay pictures the same way".
- **The send-back:** as first built, a version 18 save (the public build's) with a hunter bay short of a drone loaded whole, by way of version 19's five. Now version 18 keeps what it held, and only version 19 comes down to the count.
- **He paused the build** during the send-back; the builder was stopped part way through it, resumed at his word, and finished.

## Gates
- The game's typecheck, its tests (271 files, 4,690 tests), its build.
- The seeded trace: 124 of 128 battles as before, the 4 with hunter bays moved, each first in the drones' stream. The record is `behemoth-dec30-rack/trace-after.txt`.
- The text audit, run at his word after the commit: 7,067 states at 576×324, no text problem and no error. Its depots hold a trailer's repair, sentinel, and hunter bays and the Carrier's deck bays, so the rack's row at no level is among them; a bay with levels bought (*Drone rack 3/3*, *Maxed*) is not a state it stages.
- Not run: the other resolutions of the text audit, the smoke run, the root typecheck and the other workspaces' tests (nothing outside the game changed).

## His look
The user, Dec 30, 2026, after playing the build: "i reviewed in game, it looks good". The rack's entry is approved and off the queue, and Q110 is closed as built; its parts were not asked one by one, so any reopens on his word. The Dec 29 hunters' entry (no ammunition) stays in the queue with its own questions.
