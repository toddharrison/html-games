# The coast: first thoughts, to discuss

**Status: a brainstorm, begun Dec 24, 2026. Nothing here is decided and nothing is built.** The user asked for it to be written down "for us to discuss later", as a document of its own to be stepped through once [cleanup.md](cleanup.md) is done. Lines marked *(user)* are his words or his leans. Everything else is a proposal of mine that he has not answered. When the calls at the end are made, this becomes a draft spec apart from the chapters, as the armored train's was (`docs/spec/coast-*.md`), with a build plan in small sections that he approves one at a time; then this file is deleted.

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
- **The Breakthrough Directive** (§3, [spec/03-run.md](spec/03-run.md)) is "smash through to the coast", and its last sector's objective is named the coast line. As built it has no water and no set piece: every sector's objective is an Assault 1.3× as long with the alert clock 1.25× as fast, taken by extracting within par (the battle's length at the hull's rated cruise × 1.2; 3:37 on the Class II). It is held back in the run setup until he has played it.
- **The Monolith's page** ([spec/04-pursuit.md](spec/04-pursuit.md)) has the two tests any new set piece meets. The first is the five places a machine that only drives forward can meet a big enemy: ahead and fleeing (the convoy), alongside (the train), fixed across the path (the fortress), head-on, and behind (the Monolith). The second is the rule that **an encounter is written in the hull's own terms, read from its data**: winning goes through forward fire and driving, which every hull has, and what a hull has beyond that is a bonus.

## The question under it

Ships are alongside, which is the train's place, with one difference: the Behemoth can't run them over. If that is the only difference, a ship is a train car that can't be rammed, and the coast is the train with its best part taken out. So the coast needs something of its own for the hull to do about the water.

**Proposed: the shelf.** The shore is three bands, beach, shallows, and deep water, under the river's rules as they stand. Wading in is the player's choice: it costs speed and treads, and it brings small boats under the treads and the guns closer. A ship draws water: the big ones keep to the deep and the small ones can come into the shallows. A landing craft runs itself onto the beach to let out what it carries, and can be crushed while it sits there. Torpedoes threaten only a hull that is in the water. The Skimmer can go to sea, and the Strider can walk out.

## How every hull works

Read from the hulls' data, only the Lance has the problem, and it has the same one with anything on its flank. Every hull has something light that bears abeam; the Lance lacks a heavy gun that does.

| Hull | What bears on a ship abeam | What the coast gives it |
|---|---|---|
| Class II | The turret | Nothing of its own: the baseline |
| Lance | A shoulder mount (out to 90°), a face mount (to 68°), a bow mount (to 46°); the casemate only within ±15° | It rams anything beached or moored |
| Strider | The turret and the cupola | It wades deep water at cruise with no wear |
| Skimmer | The turret and the cupola | It skims deep water free: the whole sea is its field |
| Dreadnought | Both main turrets and a broadside battery | The first enemy its broadside was made for |
| Carrier | The island turret; its drones fly out over the water | Hunters work over small boats |

**Proposed: three rules on the encounter's side**, which are the Monolith's rules applied to water.

1. **Sinking a ship is a bonus, never the entry fee.** A coast battle is won at the extraction line like any other, and ships are defenders bought from the same threat budget. Any hull gets through by driving and forward fire; a ship sunk pays salvage and falls silent.
2. **A ship's weapon is what it puts ashore.** Landing craft unload ahead of the hull. Heavy guns drop marked shells the hull steers out of, the warning sized to the hull. A tender lets out hovercraft. A big ship's fire could need a spotter on shore (a tower on a headland, the mobile radar), which any hull can shoot or run down.
3. **A ship's size decides where it may be.** What can keep pace abeam of the hull is light enough for the flank guns every hull has: patrol boats, gunboats. What needs a main gun is only ever met ahead: anchored in a bay the shore curves round, in a river mouth across the lane, or moored at a pier. The Lance then gets its casemate shot on the way in, as at a bunker, and a moored ship is something it can ram.

His words fit rule 1 ("it would mainly have to ignore them with the big gun ... maybe that's ok"), but he has not said yes to any of the three.

**Two costs, not yet looked at:**
- The Lance's flanks are thin (about 0.75× the Class II's) and the sea is on one of them all battle. If heavy naval fire is lobbed and marked it is dodged and not taken on the side, so only the light boats' direct fire lands there. To be measured.
- How far a hull's heading swings when it steers decides how often the casemate bears on something offshore. Not checked in the code.

## Ground or mode

- **A. The coast as ground** (an approach, like a river crossing), which Assault, Breach, and Chase can all be fought on, with ships among the defenders. The cheapest, and it combines with everything. This is what "a normal encounter" reads as, and is my pick.
- **B. A mode of its own, as Intercept is**: a flotilla runs the coast and must be sunk before it makes port. The one most likely to be the train again, and it breaks rule 1.

## Ships, as ideas

None is designed. Each would be a unit kind (a file and a row in the kinds' table, which the cleanup's step 6 made cheap) on a new kind of movement, water only, with a draft.

- **Patrol boat:** fast and light, the hovercraft's cousin; keeps pace abeam.
- **Gunboat:** the roster's own; flank fire from the shallows.
- **Landing craft:** beaches and lets out troops or tanks; crushable on the beach.
- **Monitor or destroyer:** marked shells from the deep, as the railway gun's; met ahead.
- **Tender:** lets out hovercraft or boats, as the Monolith's bays do.
- **Others to weigh:** a missile boat, a minelayer (the beach, or sea mines for the Skimmer), a submarine that surfaces to fire (sealed while under, as a trapdoor team is under its lid).

## Other things to settle

1. **Width.** With a third to a half of the screen as water *(user)*, the lane, towns, and forts share what is left. Proposed: the shore wanders (bays, headlands, a harbor) around a third and never past half; which side it is on is seeded.
2. **Ships that leave.** A train is on rails; a ship could stand off out of reach. Proposed: anything that fires at the hull is within the hull's reach, the marked shells aside.
3. **Salvage.** A sunk ship leaves nothing to drive over. It pays directly, or its salvage washes ashore.
4. **Dead builds.** Flamethrowers, mines, plows, and ram gear do nothing over water. The map's intel has to say there is a navy, so the player can fit for it.
5. **Hovercraft** *(user: they use the waterway)*. A sea the length of the map makes raiders much stronger; their numbers on a coast need their own look.
6. **The ground comes from processes** (his rule for worlds): headlands where the rock is hard, spits, river mouths with their bridges and fords. A coastal city gets docks, cranes, an esplanade, a sea wall. Each biome has its own shore: pack ice, dunes to the sea, an oil terminal, beached wrecks.
7. **A coast and a rail line in one battle** may leave too little land. Perhaps never both, at first.
8. **The look and its cost.** That much lit water costs on a slow machine. It is also a chance: searchlights sweeping the beach at night, sea fog with ships seen by their gun flashes, surf and wakes.
9. **Sound:** surf, horns, naval guns; whether the coast has a piece of its own.
10. **Bots and bench.** The autopilot has to play a coast, on every hull, before any of it can be balanced.

## The boss

*(user)*: a giant ship, "like the monolith", "where you have to destroy guns on it and then get to other sections of the ship".

By rule 3 it can't sit abeam: the last stretch has to drive at it. Three shapes:

1. **The broadside run.** The ship steams beside the hull, which works up its length section by section. Closest to his words and it reuses the train's machinery, but it is the least new, and the Lance can't do it.
2. **The shore gates it.** Each section's guns keep the hull off the beach and behind cover (the sea wall, city blocks; line of fire through towns is built). Silence them and the hull can come down to the waterline, where its guns bear on that section's vitals. It would be the first enemy the Behemoth wants cover from.
3. **Board it.** The last stretch is fought on its deck, bulkheads as Breach walls, and the hull drives off before it goes down. The most memorable and the most work.

My pick is 2, with 3 held as a possible finish. If he means the ship destroyed whole and not by sections, 1 is simpler.

**Where it would live:** Breakthrough's last objective, as Decapitation's is the Monolith. Par time fits a coast (every trip into the water is paid for on the clock), but a timed dash and a boss fought by sections pull against each other, so the last battle would need its own rule for taking it (the ship sunk), and the sectors before it could stay timed Assaults that happen to run along a coast.

## His calls, when we come back to it

1. Is the shelf (wade in to reach them) the right thing for the hull to do, or are ships targets for guns only?
2. Rules 1 and 3: is sinking a bonus for every hull, with a ship's size deciding where it may be, or are ships something every hull must fight?
3. Ground first (A), or a mode of its own?
4. "Get to other sections of the ship": driving along it, or getting onto it?
5. Is the boss Breakthrough's last objective?
