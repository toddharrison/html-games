# Armored Train Encounter (Intercept) — Draft Spec

> **Status:** draft, built (Nov 24, 2026) and **reworked the same day at the user's direction** (the rework is `d8edcca`; its second and third passes are `8434770`, version 0.4.0), awaiting the user's playtest. It stays apart from the main spec's chapters, in the `spec/train-*.md` files (§T1–§T21; the index is [SPEC.md](../SPEC.md)). When the user signs it off it merges into the chapters (§T17) and these files are deleted. **The fourth pass** (`125d65b`, version 0.5.0) is §T21: engine flamethrowers, troops on car roofs, ambush cars, engines plowing through other trains' wrecks, and an engine blowing up against the hull.
> **Built** (see FEATURES.md §3 "Rail line", §4 "Meeting the armored train", §9 "Armored train" and the entries after it, §12 "Train strip"): every step of §T15 (`2bb609d`, `ee45bf9`), then the rework (§9 "Armored train rework"). **Still to do:** a train theme, more balance passes, and the merge (§T15 after step 7).
> **The rework** *(user, Nov 24, after seeing the first build: "the train should be longer, have more guns on it and other offensive cars, when cars are destroyed they should split the train and cause a wreck. and it should not be so slow, the player should have to push their throttle to the max to make progress against the train")*. It changed §T3 (a longer line, a service road), §T4 (a longer train), §T5 (the pace), §T6 (four new cars, a bigger budget), §T8 (wrecks and pileups replace hulks and cutting loose), and parts of §T9, §T10, and §T12. How each was done is my call unless marked *(user)*; §T18 Q15–Q21 are what I'd like the user to judge.
> **The rework's second pass** *(user, Nov 24: "make the train cars slightly narrower and longer. make the engines more distinctive", "also add train sounds for atmosphere", "also, make the train tracks 2, so that the 3 wide bridges make sense", "2 wide with a gap between", "of gravel")*. It changed §T3 (a double track with gravel between), §T4 (sizes, the engine's look), §T5 (the pace, eased to make up for the longer train: my call), and §T13 (train sounds). §T18 Q22–Q24 are the calls I made in it.
> **The third pass** *(user, Nov 24, in one message and four follow-ups)*: crossovers through a tunnel, attack trains on the second track, bigger wrecks, a faster end pace, the train strip hidden, a second mode of attack trains only, armored cabooses, a shield car, smoother bends, and leaking wrecks. It's all in **§T20** (with the user's words), and it changed §T5 (the floor), §T6 (two cars), §T8 (the pile), and §T13 (the strip). §T18 Q25–Q31 are the calls I made in it.
> **Who decided what:** lines marked *(user)* are the user's brief or calls. Everything else is a proposal, and every number is provisional. The user answered Q1–Q4 on Nov 24 (§T18); the rework answers Q7, Q9, Q11, and Q14 and replaces Q6; Q5, Q8, Q10, Q12, and Q13 are open.
> **For the implementer:** read [CLAUDE.md](../../CLAUDE.md) first (the architecture rules apply: pure sim, seeded RNG, content tables, tuning in `tuning.ts`). §T14 maps this spec onto the existing code, §T15 is the build order, §T16 is every number in one place.
> **Units:** 1 tile = 16 world units; 10 units = 1 m. The stock Class II hull is 64 × 40 units; it brakes to 18, cruises at 36, and surges to 64 units/s. Sim +x is forward ("ahead"), y is across the field.

## T1. Summary

A new battle mode, **Intercept**, fought on its own kind of map node. A long armored train runs the whole length of the battlefield on a rail line, heading the same way as the Behemoth, **faster than the Behemoth cruises and slower than it surges**. The Behemoth starts behind the train's tail and claws its way up the train at full throttle, car by car, to reach and destroy its **engines**. Every engine lost slows the train; with all of them gone the train is stopped and the objective is taken. If the train reaches the end of the line with an engine still running, it gets away.

What makes it different from every other battle:

- **The train is the level.** It's well over three screens long and stays beside the Behemoth for the whole fight. What's on screen changes because the Behemoth moves along the train, not because the ground brings new defenders.
- **The throttle is the fight.** Only a full surge gains on the train; at a cruise it pulls away, and braking loses it fast. *(user: the player should have to push the throttle to the max to make progress.)*
- **Every kill breaks the train.** A vehicle destroyed leaves the rails where it is and the train parts there: the front runs on, and everything behind piles into the wreck. *(user.)* So the farther forward a shot lands, the more of the train it takes, and the cars the Behemoth has fought past are the ones still shooting at it.
- **What's left behind a wreck is scuttled** by its own crews, a ripple of blasts from the tail forward.
- **A railway gun shells the Behemoth from off screen** for most of the fight, marking the ground where each shell will land.
- **The front of the train is where the finishers are:** destroy the lead engine, cut the track, or drop a bridge ahead of it, and the whole train piles up.

From the user's brief: a map node; a rail line the whole length of the map; several engines to reach and disable; a long train in segments that can be detached and detonated; special cars (guns, troops, mine flingers, missile launchers); hovercraft escorts; bridges; destroyed track causes a pileup; shooting the train never destroys the track; a car with a very large gun that fires from off screen at a marked target. From the rework (Nov 24): longer; more guns and other offensive cars; destroyed cars split the train and cause a wreck; fast enough that only full throttle makes progress.

## T2. Where it appears

- **Intercept is a battle mode** beside Assault, Breach, and Chase (SPEC §4.4), drawn when the map is built. Proposed weights: Assault 2, Breach 1, Chase 1, **Intercept 0.6**; at most **one Intercept per sector**; never the opening battle. It can appear in any biome, because the mode generates its own rail line.
- **Map node:** marked with an `I` on the icon's shoulder like `B` and `C`, never fogged. Intel: *Mode: Intercept. Stop the armored train (3 engines)*, the share per engine, and the usual ground, defenders, strength, weather, and reward lines. The **defenders** line (the doctrine) shades which cars the train carries (§T6).
- **Strength** is rolled as for any battle node. It sets the train's length and escorts (§T4, §T11).
- **Not yet a Directive.** A train as a sector objective or a Directive's final target is a later step (§T19).

## T3. The rail line

*(user: the line runs the entire length of the map, and it crosses bridges.)*

**Shape.** One continuous line from the first column of the battle to the last, generated from the battle seed on its own RNG stream. It's a **double track** *(user, Nov 24: "make the train tracks 2, so that the 3 wide bridges make sense", "2 wide with a gap between", "of gravel")*: two tracks with a row of gravel between them, three rows in all, the width of its bridges. **The train runs on the track nearer the middle of the field** *(my call: it keeps the train where it was, and a kill throws its wreck across the gravel and the second track rather than into the scenery)*; the second track lies on the narrow side and nothing runs on it. Rows and gaps below are measured from the train's track.

- It runs off-center: its mean row is 27% of the way across the field from one side (which side is seeded). That leaves a **wide side** (the Behemoth's side at the start) and a **narrow side**.
- It wanders between knots 24 columns apart, at most 2 rows either side of its mean row (knots sit on tile centers, so the track never jogs back and forth), and never closer than 3 rows to a field edge. It steps one row at a time, and a train crosses a step over 3 columns.
- It runs **level across every river** (8 columns either side of the river's center), so its bridge is straight.
- The battle's guaranteed way forward (the lane, SPEC §4.2) runs on the wide side, its center at least **7 rows** from the track (112 units: just outside a troop car's rockets). The Behemoth starts in the lane.
- **The service road** *(rework, my call)*: the whole lane (5 rows) is cleared of obstacles the way the railbed is, deep water in it is a ford, and a road runs down its center. The chase is at full speed the whole way, and at that speed scenery tears the treads up: measured before the road, the autopilot lost every tread to buildings, tank traps, and deep water in about 6000 units of surging. Off the road the ground is as rough as any battle's. Fords still hold the hull to a cruise, so every river costs ground against the train.
- An Intercept battle is **2.5× the usual length** (12500 units, about four minutes at the train's full pace; it was 1.4× before the train got faster).
- **The station** *(user: the train starts by pulling out of a station, ahead of the Behemoth)*: the line's first 24 columns are level, with a paved platform either side of the line and a station building two rows deep behind it on the narrow side.

**Crossovers** *(third pass)*: the line changes sides of the field twice, through a tunnel under the lane (§T20).

**Tiles.** Four new terrain materials (the cosmetic `rail` material stays as it is for other battles):

| Material | What it is | Rules |
|---|---|---|
| `track` | The line's rails, both tracks: **hardened track** on concrete sleepers *(user)*. Each one tile wide. | Open ground to everything (no slowdown, no cover, no obstacle). The treads don't tear it. Destroyed only as described in §T9 (only a break in the train's own track stops it); breaks to `crater`. |
| `ballast` | The gravel between the two tracks *(user)*. One tile wide. | Open ground, like the track; part of the line (enemy fire never breaks it). A blast can crater it, which stops nothing. |
| `railBridge` | The line over a river: a girder span 3 tiles wide, a track down each edge. | Like the girder `bridge`, but **no weight limit** and 300 HP. The whole span falls when it's shot out, whichever tile is hit. The Behemoth may drive over it. |
| `tunnel` | A tunnel portal's concrete (§T20). | Open ground; nothing breaks it. |

**What the generator guarantees along the line:**

- A **railbed**: the line's three rows and one tile either side of them are open ground; and the **service road** down the lane (above). No forest, building, wall, tank trap, fuel tank, minefield, drift, or dune is left there (roads, craters, crops, and ice stay). Structures cut by the railbed stand as smaller buildings either side (the existing rule for cut footprints).
- Rock and cliffs never come within two rows of the line; a fortified line that crosses the track has a gap there.
- **Bridges:** every river is crossed on a `railBridge`. Every Intercept battle has **at least one river** (rivers are forced at about 35% and 70% of the line if the biome's own mix produced none there; use the biome's river materials). On the wide side every river has a ford or road bridge in the lane, as rivers always do (SPEC §4.5).
- The node's biome and approach shape everything else as usual.

**The Behemoth and the line.** The track is ordinary ground to the Behemoth: it can drive along it or across it freely, behind the train or ahead of it. The rail bridge is its one dry crossing with no weight limit, which puts it directly behind (or in front of) the train.

## T4. The train

**Structure.** A train is a chain of vehicles on the line, listed front to back, grouped into **sections**. A section is one engine followed by its cars. *(user: long, multiple segments, multiple engines; Nov 24: longer.)*

| Strength | Sections | Cars per section | Vehicles (with the railway gun) | Length |
|---|---|---|---|---|
| Normal | 4 | 6 | 29 | about 1150 units (72 tiles, 3.5 screens) |
| Strong | 5 | 6 | 36 | about 1420 units |
| Objective (later) | 5 | 7 | 41 | about 1610 units |

(It was 3 sections of 4 cars, 16 vehicles and 590 units, before the rework.) The **lead section** is `engine, railway gun, cars…` (§T7); the others are `engine, cars…`.

**Sizes.** Engine 52 × 22 units (hit radius 15); car 38 × 18 (hit radius 13); a 4-unit coupling gap between vehicles. The railway gun is 68 × 20 with one hit circle of radius 18. *(user, Nov 24: "slightly narrower and longer"; they were 40 × 24, 34 × 22, and 60 × 24.)* Every unit in the sim is hit as a circle, so a vehicle's ends are a little harder to hit than its middle, and the longer they are the more so. A normal train is now about 1300 units long (it was 1150).

**The engine's look** *(user, Nov 24: "make the engines more distinctive")*: black iron where the cars are red plate, wider than they are, a long frame of drive wheels down each side, a boiler with brass bands, a red cab, a hazard-striped wedge of a plow with a headlamp, and smoke pouring from its stack while it pulls (none once it's abandoned).

**Movement.** The train's position is a single distance along the field (the line's slope is shallow, so distance along x stands in for distance along the track). Each vehicle sits at its own offset behind the front, on the line, facing along it. There is no physics between cars: position and heading come from the line's shape alone, so the train bends through curves by construction.

**Start.** The train stands **at rest** in its station as the battle opens, its tail 200 units ahead of the Behemoth's nose, and pulls out (it reaches its pace in about 6 s). *(user's idea.)* A surging Behemoth is on its tail as it gets up to speed.

**Each vehicle is its own target** with its own integrity, armor, weapons, and salvage, like any enemy unit. A destroyed vehicle **wrecks where it is and parts the train** (§T8). *(user, Nov 24; before the rework it stayed in the chain as a burnt-out hulk.)*

**Dormant off screen.** A vehicle's weapons fire only while the vehicle is inside the camera frame (the fairness rule every unit follows). Vehicles outside the frame can still be damaged (a railgun slug along the train, a blast). The railway gun is the one exception (§T7).

## T5. Pace: how fast the train runs

*(user, Nov 24: "it should not be so slow, the player should have to push their throttle to the max to make progress against the train". Before: "slightly slower than the Behemoth".)*

**The train paces the Behemoth's top speed.** Its target speed is a fixed share of the **Behemoth's present top speed** (the surge its treads and load give it right now, before terrain), and it eases toward that target at no more than 8 units/s². *(Pacing the Behemoth rather than running at a fixed speed is the user's Nov 24 answer to Q1; pacing its top speed rather than its cruise is the rework.)*

| Engines running (of 4) | Train's target speed | Stock Class II (cruise 36, top 64) |
|---|---|---|
| 4 | 0.75 × the Behemoth's present top speed | 48 |
| 3 | 0.71 × | 45 |
| 2 | 0.67 × | 43 |
| 1 | 0.63 × | 40 |
| None | 0: it brakes at 10 units/s² and is **stopped** | 0 |

General rule: `0.75 × (0.78 + 0.22 × running ÷ total)` *(the floor was 0.67, the last engine at 36; user, Nov 24: "keep the end speed of the train a little faster, as engines are lost, i found the end to be too easy")*. The floor keeps even the last engine's pace above the hull's cruise (cruise is 0.5625 of top on the Class II), so **a cruising Behemoth never gains**, whatever the train has lost.

- **Why 0.75 and not higher:** a hull at a full surge doesn't average its top speed. Measured with the autopilot on the service road, fords and steering bring a 64-unit surge down to about 56. Against a train at 48 that's a gain of about 8 units/s with every engine running (a car every 5 s), then 12, 16, and 20 as engines are lost. At a cruise the hull loses up to 12 units/s. It was 0.78 (floor 0.64) until the cars got longer: the train grew 13%, and over 16 seeds at each of two threats the autopilot's wins fell from 24 of 32 to 16. At 0.75 it wins 22 of 32.
- **Why it paces the Behemoth:** every Behemoth speed (minimum, cruise, top) scales together with tread damage and overload, so the train stays the same *relative* speed whatever the build. A slow Behemoth sees the same fight in slow motion, and pays for it the way a slow Behemoth always does: more alert waves and more railway-gun shells before the end (SPEC §4.2 "the whole battlefield slows with you").
- **Tread damage mid-battle costs ground:** the hull slows at once, the train takes a moment to ease down.
- **An untouched train is barely overhauled:** at 8 units/s the hull needs about 190 s to climb 1500 units of gap and train, and the train is off the far end in about 250 s. The fight is won by kills on the way up, each of which slows the train or breaks it.
- **Last stand:** if the Behemoth is Immobilized the train keeps the pace it had and runs for the end of the line (as a convoy does), and the railway gun keeps firing.
