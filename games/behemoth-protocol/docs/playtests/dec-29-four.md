# The magazine's ammo, the fire keys, the laser car, and the hunters (Dec 29, 2026): the build and its measures

His four requests of Dec 29, 2026, built in one orchestrated run the same night (SPEC §15 "Magazines, fire keys, and hunters (Dec 29)", "The laser car (Dec 29)"; §16 Q109). What is built is in FEATURES (§5 "Fire keys 1 to 3", §6 "A better magazine holds more", §9 "Armored train: the laser car", §11 "Hunters: five to a bay, and no ammunition"). This file is how it was built and what was measured.

## How it was built
A lead, three packets in two waves, one send-back, and a simplify pass. Wave 1: the laser car; the magazine and the hunters together (they meet in the depot's rearm, `?wear=`, and the lab's row). Wave 2: the fire keys and the removal of the auto-group toggles, after both (it shares files with each). The director read no code.

- **The laser car's warning went from 1.5 s to 2 s after it was measured** (the send-back). A stock Class II at cruise, 6 seeds, the car riding beside the hull: at 1.5 s only steering toward a car ahead and to the side cleared the lane. At 2 s, steering clears a lane from a car dead ahead, ahead and aside, or behind and aside, and surging clears one from dead ahead; from a car abeam or a little ahead of abeam nothing clears it (steer either way, brake, surge: hit on all 6). Attack trains ride beside the hull.
- **About 100 test files held the hull quiet through the toggle.** They now use `tests/sim/hush.ts` (`hush`, `wake`): each weapon firing on Auto is swapped for the same weapon with no reach, a combat bay's drones are counted out, the ECM's radome is counted wrecked. Six scripts in `scripts/` took the same change; `light-shots.mjs`, a headless-browser script, was changed and not run.
- **The run save is version 19.** A saved count of two hunters is 2 of 2 before and would be 2 of 5 after, so a version tells them apart: each hunter bay keeps its share (2 of 2 is 5; 1 of 2 is 3; a hangar's 3 is 6), and the stored magazines are dropped. A fire key is one more binding and needed no version.

## Gates
The root typecheck; Behemoth's tests, 270 files and 4,671 tests (267 and 4,634 at 0.38.1); Behemoth's build. After the simplify pass, all three again. No headless browser was run by anyone: not the text audit (owed for the changed screen text), not the smoke run, not a tour.

## The hunters, before and after (the weapon lab)
`npm run lab -- --only bay: --battles 30 --gallery 0 --workers 3`: 90 battles a module (30 at each of threats 7, 9, 11), the module alone in a trailer behind the stock Class II, the same seeded battles for every row. The empty trailer's row moved between the runs because the lab's Intercepts now draw laser cars, so read each run's hunter bay against its own empty trailer.

| | Before: empty | Before: hunter bay | After: empty | After: hunter bay |
|---|---|---|---|---|
| Extracted | 67% | 73% | 70% | 77% |
| Share of the way | 84% | 88% | 86% | 88% |
| Hull damage | 334 | 299 | 315 | 256 |
| Hunters' damage a battle | | 147 hp | | 304 hp |
| Hunters' kills a battle | | 4.2 | | 8.6 |
| Drones lost a battle | | 1.17 | | 2.83 |
| Enemy missiles on the hull | 31 hp | 47 hp | 29 hp | 11 hp |

Twice the work and about two and a half times the losses: at 25 a drone, about 70 salvage a battle to replace them, against about 30 before with the old store's refill. An extraction rate at 90 battles is good to about ±5 points. Not measured: the Carrier's six, a second bay, the capacitor's time empty with five out (the lab's column for it was not read), the run bench.

## The seeded trace
The standing trace (128 battles, `trace-kinds.mjs`) could not run as it stood: its own battles held the hull quiet through the removed toggle. A copy ported to `hush` and `wake` (two lines that switched the EMP's group on by number became `hush(w, { weapons: ['empEmitter'] })`) is the new maker, and the hull's state changed shape (no `autoEnabled`, three more `ripple` entries), so **every state hash moved with no change in play**: compare with the hash left out (`cmp.py`).

- **87 battles play as the record of Dec 28** in units, rounds, and all six random streams at every half second, the script's own hushed battles among them.
- **4 moved by the hunters,** each first differing in the drones' stream: two of the Carrier's bench battles, a Strider's demo fit, and the script's Carrier with hunters over trapdoor teams.
- **37 moved with a train in them:** every Intercept and Gauntlet. With the laser car's odds set to zero in every doctrine (`trace-kinds-nolaser.mjs`) all 37 play as the record again, so the car drawn into built trains is the whole cause (a Gauntlet's and an Intercept's other trains are built even where the objective's train is named car by car).
- After the simplify pass the trace was byte for byte what it was before it.

The records, under `~/.claude/projects/-Users-todd-Projects-html-games/behemoth-dec29-four/`: `trace-after.txt` (the new standing trace), `trace-kinds.mjs`, `trace-kinds-nolaser.mjs`, `cmp.py`, the lab's before and after, the laser car's numbers and pictures, and the requirements the build was cut from.

## Found and left
- The depot profile's drawing of a weapon's rounds goes by the weapon's own count, not the magazine's graded one (not checked in a browser: a fuller magazine may draw as full before it is).
- The beam's light starts a little off the drawn beam for a laser car that has rolled on since it laid its lane; the car's beam lights the ground at the tower's strength and sounds at the tower's loudness.
- One picture serves a trailer's hunter bay and a Carrier's deck bay, so the Carrier's well shows five pads for six drones.
- Buying a better fire control sells the Auto link back with the old one, as it always did, so its fire key goes until the link is bought again.
- An older build would refuse a save that holds a key binding (the version did not move for it).
- `docs/features/14-hull-carrier.md`'s bot practice note ("three hunters out") was marked, not re-checked.
