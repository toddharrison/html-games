# The coast: first thoughts, kept for after the river

**Status: put off behind the river (his direction, Dec 25, 2026). Nothing is built.** He took the waterway by a gradation: a river down the length of the field first, with crossovers as the train's line has, then an estuary, then the coast. "just do the river now, estuary and coast will come later"; "keep the other ideas for later, will sort them out once rivers are in". **The river's draft spec and its build plan are [spec/river.md](spec/river.md)**, and his three calls of Dec 25 (ground, the shelf, ships treated as land units are) carry over to it. This file holds what is left for the estuary, the coast, and the boss: read it when rivers are in. It began on Dec 24 as a brainstorm he asked to be written down "for us to discuss later". Lines marked *(user)* are his words or his leans; everything else is a proposal of mine that he has not answered.

**Why the river first** *(user, Dec 25)*: "the problem with a coastline is that only one side of the behemoth will be exposed to enemy fire. we resolved this with the train by having the crossover. a river map can have the same." A shoreline can't change sides, so the open coast still has this to answer (an estuary, with land on both banks, does not); it may suit a last battle or the boss, where it matters less.

**Reviewed Dec 25, 2026** against the spec and the code, the cleanup being closed: what it says of the spec and the hulls holds, and the review's corrections are folded in below (the Lance's arcs and the heading's swing, read from the hull files; the Skimmer at sea; a coast is not an approach; a third shape for "ground or mode"; the field's width in tiles; the spawner; which modes get a coast).

Paths are relative to `games/behemoth-protocol/`.

## His brief

*(user, Dec 24)*: "I'd like to add something like the railroad missions. This would be where there is a waterway the entire length of the map, probably 1/3 to 1/2 of the horizontal space on the screen. We would need to add ships as enemies. hovercraft could use the waterway too. it would look like a coastline. just like the trains, it could be in any biome and combined with cities, etc."

*(user)*: "I have an idea for a navy boss as well, like the monolith, a giant ship where you have to destroy guns on it and then get to other sections of the ship."

*(user, later the same day)*: "i'm struggling to find how each hull can work... the lance for example. with ships to the side it would mainly have to ignore them with the big gun (not the smaller ones, maybe that's ok). i would like to use the coast like the train, where it is just a normal encounter. but how do we make all hulls work?"

So two things are his already: **the coast is a normal encounter**, as the train is, in any biome and with cities; and **every hull has to work on it**.

## What the spec already has

- **A coastal biome** in the biome table (§4.6, [spec/04-terrain.md](spec/04-terrain.md)): beaches, sea walls, harbors, cliffs; "gunboats offshore; seawall breaches". Not built. His version replaces it: a coast is a lay of the land any biome can have, as the rail line is, not a biome.
- **A gunboat** in the roster (§7, [spec/07-enemies.md](spec/07-enemies.md)): "patrols water; you can't reach it with ram or crush". Not built.
- **Hovercraft** are built: they skim deep water, never need a ford, and as raiders wait wide on a flank, on deep water when there is some near.
- **Rivers** are built (§4.5): shallows along the banks hold the hull to cruise; deep water drops it to minimum speed and wears the treads; a ford or a bridge is the fast crossing. Shells splash on water.
- **Two hulls already have rules for water** (§5.5, [spec/05-behemoth.md](spec/05-behemoth.md)): the Skimmer skims deep water at no cost; the Strider wades it at cruise with no wear.
- **The train is a mode on a node of its own** ([spec/train-1-overview.md](spec/train-1-overview.md) §T2): Intercept, drawn when the map is built beside Assault, Breach, and Chase, at most one a sector, in any biome because the mode makes its own rail line. A rail line is not a kind of ground other modes are fought on.
- **A node has one approach** (`plain`, `forest`, `urban`, `river`, `pass`, or none; `src/content/approaches.ts`), and the city is one of them. So a coast that is to be combined with a city can't be an approach.
- **The field is 21 tiles wide** (336 units) at the default resolution, 60% of the screen's width, with the HUD's panels either side; the hull is 2.5 tiles wide. The rail line sits at 0.27 of the field's width and keeps 7 rows between itself and the lane.
- **The Breakthrough Directive** (§3, [spec/03-run.md](spec/03-run.md)) is "smash through to the coast", and its last sector's objective is named the coast line. As built it has no water and no set piece: every sector's objective is an Assault 1.3× as long with the alert clock 1.25× as fast, taken by extracting within par (the battle's length at the hull's rated cruise × 1.2; 3:37 on the Class II). It is held back in the run setup until he has played it.
- **The Monolith's page** ([spec/04-pursuit.md](spec/04-pursuit.md)) has the two tests any new set piece meets. The first is the five places a machine that only drives forward can meet a big enemy: ahead and fleeing (the convoy), alongside (the train), fixed across the path (the fortress), head-on, and behind (the Monolith). The second is the rule that **an encounter is written in the hull's own terms, read from its data**: winning goes through forward fire and driving, which every hull has, and what a hull has beyond that is a bonus.

## The question under it

Ships are alongside, which is the train's place, with one difference: the Behemoth can't run them over. If that is the only difference, a ship is a train car that can't be rammed, and the coast is the train with its best part taken out. So the coast needs something of its own for the hull to do about the water.

**The shelf** *(his call, Dec 25: yes, as proposed)*. The shore is three bands, beach, shallows, and deep water, under the river's rules as they stand. Wading in is the player's choice: it costs speed and treads, and it brings small boats under the treads and the guns closer. A ship draws water: the big ones keep to the deep and the small ones can come into the shallows. A landing craft runs itself onto the beach to let out what it carries, and can be crushed while it sits there. Torpedoes (the patrol boat's, below) threaten only a hull that is in the water. The Skimmer can go to sea, and the Strider can walk out.

The shelf pays the hulls differently. A tracked hull gets boats under its treads; the Strider crushes only under a foot; **the Skimmer can't crush at all**, and has 0.6× the Class II's armor, so the sea gives it room and range (its flank and cupola AP guns reach 110, a third of the field's width) and nothing to run down. He took the shelf with that as it is: nothing more for the Skimmer.

## How every hull works

Read from the hulls' data, only the Lance has the problem, and it has the same one with anything on its flank. Every hull has something light that bears abeam; the Lance lacks a heavy gun that does, and its light ones stop at the beam.

| Hull | What bears on a ship abeam | What the coast gives it |
|---|---|---|
| Class II | The turret | Nothing of its own: the baseline |
| Lance | A shoulder mount (out to 90° and no further), a face mount (to 68°), a bow mount (to 46°); the casemate only within ±15°. Aft of the beam: point defense, and the tail sponson if it is bought (an M mount, the rear half-circle) | Its prow rams anything beached or moored |
| Strider | The turret and the cupola | It wades deep water at cruise with no wear |
| Skimmer | The turret and the cupola | It skims deep water free: the whole sea is its field, for room and range. It can't crush, so no boat goes under it |
| Dreadnought | Both main turrets and a broadside battery | The first enemy its broadside was made for |
| Carrier | The island turret; its drones fly out over the water | Hunters work over small boats |

**Three rules on the encounter's side**, which are the Monolith's rules applied to water. Rules 1 and 3 are his as they now read (Dec 25); rule 2 is still a proposal.

1. **Sinking a ship is a bonus, never the entry fee.** A coast battle is won at the extraction line like any other, and ships are defenders bought from the same threat budget. Any hull gets through by driving and forward fire; a ship sunk pays salvage and falls silent. What follows from it: a ship that can be ignored has to be priced by what it puts ashore, or a coast is an easier battle for whoever ignores the ships.
2. **A heavy ship's weapon is what it puts ashore.** (The light boats of rule 3 fire directly, as any light unit does.) Landing craft unload ahead of the hull. Heavy guns drop marked shells the hull steers out of, the warning sized to the hull. A tender lets out hovercraft. A big ship's fire could need a spotter on shore (a tower on a headland, the mobile radar), which any hull can shoot or run down.
3. **Ships are treated as land units are** *(his call, Dec 25, after his question: "how is this different from what the lance faces in the standard mode? can't hovercraft just sit in it's blind spot now?")*. It is not different, so a coast has no rule of its own for a hull's blind spots. A light boat (a patrol boat, a gunboat) keeps pace and may work the rear quarter as a hovercraft raider does in any battle; the Lance's answers are the ones it has on land: point defense, the tail sponson, its speed. The review's line that boats hold station ahead of the beam is dropped. What the water changes is only this: on land a heavy unit falls behind because the hull outruns it, and a ship could keep pace. So **a heavy ship never keeps pace abeam**: it is met ahead and passed, as a bunker or a heavy tank is, anchored in a bay the shore curves round, in a river mouth across the lane, or moored at a pier. The Lance gets its casemate shot on the way in, and a moored ship is something it can ram.

**Two costs, looked at on Dec 25:**
- The Lance's flanks are thin: 60 against the Class II's 80, and a rear of 30 (`src/content/hulls/lance.ts`). The sea is on one flank all battle. If heavy naval fire is lobbed and marked it is dodged and not taken on the side, so only the light boats' direct fire lands there. How much that is, is still to be measured.
- **The casemate never bears abeam.** A hull's heading follows its velocity, held to the angle of its steering ratio (`stepMovement`, `src/sim/behemoth.ts`): 41° on every hull but the Strider (53°). With the casemate's ±15° that is 56° off the field's line at most, and only while steering hard toward the water. A ship 100 units off to the side has to be about 67 ahead for it at full steer (a shot of 120, inside the arc projector's 240), and about 370 ahead with the hull driving straight, which is out of reach. So the Lance aims at a ship by turning toward the sea, which carries it down the beach and into the shallows: a pass of a few seconds, not fire it can keep up. That fits the shelf.

## Ground or mode

**His call (Dec 25): A, the coast as ground.** His words of Dec 24 had not settled it: "a normal encounter" rules out a Directive's objective and a boss as the only place for it; but the train he compares it to is a mode on a node of its own, so "like the train" fits B and C as well as A.

- **A. The coast as ground**: a property of a node beside its biome and its approach (not an approach: a node has one, and the city is one), which the modes are fought on, with ships among the defenders. It combines with everything, and every mode it is allowed under has to be made to work with a sea (item 12 below). Built under Assault first and opened to the other modes one at a time.
- **B. A mode of its own, as Intercept is**: a flotilla runs the coast and must be sunk before it makes port. The one most likely to be the train again, and it breaks rule 1.
- **C. A node of its own, as Intercept's is, without a new way to win**: a coast battle is marked on the map, makes its own shoreline in any biome and approach, always has a navy, and is taken at the extraction line as an Assault is. Closest to "like the railroad missions", and one mode to make work, not several; but the coast is then never met under Breach or Chase.

## Ships, as ideas

None is designed. Each would be a unit kind (a file and a row in the kinds' table, which the cleanup's step 6 made cheap) on a new kind of movement, water only, with a draft.

- **Patrol boat:** fast and light, the hovercraft's cousin; keeps pace, and works the rear quarter as a hovercraft does. It carries the torpedoes, for a hull that has come into the water.
- **Gunboat:** the roster's own; flank fire from the shallows.
- **Landing craft:** beaches and lets out troops or tanks; crushable on the beach.
- **Monitor or destroyer:** marked shells from the deep, as the railway gun's; met ahead.
- **Tender:** lets out hovercraft or boats, as the Monolith's bays do.
- **Others to weigh:** a missile boat, a minelayer (the beach, or sea mines for a hull in the water; the Skimmer sets off no pressure mine, so a sea mine that is to threaten it has to be of another kind, contact or magnetic, and say so), a submarine that surfaces to fire (sealed while under, as a trapdoor team is under its lid).

## Other things to settle

1. **Width.** With a third to a half of the screen as water *(user)*, the lane, towns, and forts share what is left. Read here as a share of the field: the field is 60% of the screen, so half the screen would be 83% of the field. Of the field's 21 tiles, a third as water leaves 14 of land and a half leaves about 10, for a hull 2.5 wide; his to confirm. Proposed: the shore wanders (bays, headlands, a harbor) around a third and never past half; which side it is on is seeded.
2. **Ships that leave.** A train is on rails; a ship could stand off out of reach. Proposed: anything that fires at the hull is within the hull's reach, the marked shells aside.
3. **Salvage.** A sunk ship leaves nothing to drive over. It pays directly, or its salvage washes ashore.
4. **Dead builds.** Flamethrowers, mines, plows, and ram gear do nothing over water. The map's intel has to say there is a navy, so the player can fit for it.
5. **Hovercraft** *(user: they use the waterway)*. A sea the length of the map makes raiders much stronger; their numbers on a coast need their own look.
6. **The ground comes from processes** (his rule for worlds): headlands where the rock is hard, spits, river mouths with their bridges and fords. A coastal city gets docks, cranes, an esplanade, a sea wall. Each biome has its own shore: pack ice, dunes to the sea, an oil terminal, beached wrecks.
7. **A coast and a rail line in one battle** may leave too little land. Perhaps never both, at first.
8. **The look and its cost.** That much lit water costs on a slow machine. It is also a chance: searchlights sweeping the beach at night, sea fog with ships seen by their gun flashes, surf and wakes.
9. **Sound:** surf, horns, naval guns; whether the coast has a piece of its own.
10. **Bots and bench.** The autopilot has to play a coast, on every hull, before any of it can be balanced.
11. **Where land units come from.** The spawner takes both edges of the field to be land: flank arrivals start beyond an edge, field batteries dig in within a share of the width at either side, raiders wait wide on a flank. With the sea down one side, everything on tracks or on foot comes from the land side or from ahead, and what comes from the sea side is a boat, a hovercraft, or a landing. A change to the spawner, not only to the ground.
12. **Which modes get a coast** (under A). Assault first. Breach: its wall has to end at the shore, where a sea wall would close it. Chase: the convoy's lane runs along the shore. Not looked at: Pursuit (the Monolith is wider than the field, so part of it would be in the sea), Intercept (item 7), and No extraction's field without end.

## The boss

*(user)*: a giant ship, "like the monolith", "where you have to destroy guns on it and then get to other sections of the ship".

**Put off (his call, Dec 25): its shape and its place are decided after the coast and its ordinary ships are built and played.** What follows is kept for then.

By rule 3 it can't sit abeam: the last stretch has to drive at it. Three shapes:

1. **The broadside run.** The ship steams beside the hull, which works up its length section by section. Closest to his words and it reuses the train's machinery, but it is the least new, and the Lance can't do it.
2. **The shore gates it.** Each section's guns keep the hull off the beach and behind cover (the sea wall, city blocks; line of fire through towns is built). Silence them and the hull can come down to the waterline, where its guns bear on that section's vitals. It would be the first enemy the Behemoth wants cover from.
3. **Board it.** The last stretch is fought on its deck, bulkheads as Breach walls, and the hull drives off before it goes down. The most memorable and the most work.

My pick is 2, with 3 held as a possible finish. If he means the ship destroyed whole and not by sections, 1 is simpler.

**Where it would live:** Breakthrough's last objective, as Decapitation's is the Monolith. Par time fits a coast (every trip into the water is paid for on the clock), but a timed dash and a boss fought by sections pull against each other, so the last battle would need its own rule for taking it (the ship sunk), and the sectors before it could stay timed Assaults that happen to run along a coast.

## His calls (Dec 25, 2026)

1. **The shelf: yes.** Wading in is the player's choice, under the river's rules; the Skimmer gets room and range at sea and nothing more.
2. **Ships are treated as land units are, and sinking one is a bonus.** Rules 1 and 3 as they read above: no rule of the coast's own for a hull's blind spots; a heavy ship is met ahead and passed and never keeps pace abeam; the battle is won at the extraction line.
3. **The coast is ground (A):** a property of a node beside its biome and its approach, built under Assault first.
4. **The boss's shape: later,** after the coast is built and played.
5. **The boss's place (Breakthrough's last objective or a Directive of its own): later,** with 4.

**Still his to say:** that "a third to a half" is a share of the field and not of the screen (item 1 of "Other things to settle"). Rule 2, and everything under "Ships, as ideas" and "Other things to settle", are proposals to be settled in the draft spec.
