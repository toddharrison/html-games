# The river: a waterway down the length of the field (§W, a draft)

Part of the design spec; the index is [SPEC.md](../SPEC.md). **Status: a draft, written Dec 25, 2026. Sections 1 and 2 of W7 are built and wait on his look: the river's ground, and boats that move with the patrol boat on them. Both are reached only by `?river`. Nothing else is built.** It stays apart from the chapters, as the armored train's did, until the user signs it off. Lines marked *(user)* are his words or his calls. Everything else is a proposal of mine, and every number is provisional. The wider water this leads to (an estuary, the coast, the navy's boss) and the ideas held back are in [../coast.md](../coast.md), to be sorted out once rivers are in.

Units: 1 tile = 16 world units. The field is 21 tiles wide at the default resolution; the stock hull is 2.5 wide. Sim +x is forward, y is across the field.

## W1. Summary

A battle's ground may have a **river running its whole length**, off to one side of the field as the rail line is, with boats on it. Once or twice in a battle the river **crosses to the other side**, and the hull crosses it there on a bridge or through a ford, so the boats are on one flank for a stretch and then on the other.

It is ground, not a mode: a battle on a river is won as its mode says, at the extraction line. Boats are defenders bought from the battle's threat. Sinking one is a bonus.

*(user, Dec 25)*: "perhaps we can have a gradiation. start with a river. the problem with a coastline is that only one side of the behemoth will be exposed to enemy fire. we resolved this with the train by having the crossover. a river map can have the same. we can introduce bridges for the crossover like we have, and have ships that attack the behemoth from both sides over the course of the map." And: "just do the river now, estuary and coast will come later"; "any node can have a river, just like the train"; "keep the other ideas for later, will sort them out once rivers are in".

His calls that carry over from the coast (Dec 25, [../coast.md](../coast.md)):
- **It is ground:** a property of a node beside its biome and its approach, built under Assault first.
- **The shelf:** wading in is the player's choice, under the river's rules as they stand, and it brings small boats under the treads and the guns closer.
- **Boats are treated as land units are.** No rule of the river's own for a hull's blind spots: a light boat may work the rear quarter as a hovercraft does. A heavy one is met ahead and passed and never keeps pace abeam.

## W2. Where it appears

- **A property of a battle node** *(user: any node can have one)*, drawn when the map is built, beside the biome, the approach, and the mode. Any approach, the city included.
- **How often** (mine): one battle in four that may have one; at most two a sector; never the opening battle.
- **Which modes** (mine): Assault at first. Breach and Chase follow, one at a time, after Assault has been played. Not Intercept or Gauntlet (a rail line and a river down one field leave too little land), not Pursuit, not No extraction, until each has been looked at.
- **Which biomes:** all five. Temperate, industrial, and the wasteland as they are. The desert's rivers are dry wadis and the arctic's are ice over thin ice, so neither floats a boat as built; **on a river battle both get a real river** *(user, Dec 25: "real rivers in both")*. How each looks is mine: the desert's is a river from wetter country, green along its banks; the arctic's has open water down the channel, with ice along the banks in place of shallows. Their ordinary river crossings in other battles stay as they are.
- **Intel:** the node's ground line names the river, and a boat on the defenders' line says there is a navy, so the player can fit for it. Never fogged (a river is on the map). A mark on the node's icon, as `I` marks an Intercept.

## W3. The ground

Built as the rail line is: an option on the battle's terrain recipe, so every other battle's terrain is untouched.

- **Course.** The river runs from the first column to the last on one side of the field (the side seeded), wandering between knots as the line does.
- **Width** *(mine; user, Dec 25: "width is fine")*: 5 to 6 tiles bank to bank (a deep channel of 3 to 4, shallows of 1 along each bank), with a **far bank** of 2 to 3 tiles between it and the field's edge. That leaves 12 to 14 tiles of land on the hull's side. This is narrower than his first figure for the coast (a third to a half); the wide water comes with the estuary.
- **The river's rules are unchanged** (§4.5): shallows hold the hull to cruise; deep water drops it to minimum speed and wears the treads; the Skimmer skims it free and the Strider wades it at cruise with no wear. Tracked units cross only at a ford or a bridge.
- **Crossovers** *(user: as the train's, by bridges; Dec 25: "two crossovers")*. Twice a battle (where is mine: about 30% and 65% of the way) the river bends across the field and runs down the other side. The lane crosses it there on a **road bridge**, with a **ford** near it, laid as today's river crossings lay theirs. The crossing reach is steep enough across the field that the way over is no longer than a river crossing is now.
  - Bridges keep their rules: a girder bridge holds 400 t and a light one 300 t, a hull over the limit drops the span under itself and fords, and a span shot out falls into the river.
  - The ford keeps the rule that the Behemoth can always get across, and it is where the hull is in the water with the boats whether the player chose to wade or not.
- **The lane** keeps to the land side, a few rows off the near bank (close enough that the shallows are a short turn away), and changes sides with the river at a crossover.
- **Shoals** (mine): one ford in each reach besides the crossovers', where the hull can wade out cheaply and tracked units can cross from the far bank.
- **No other rivers** on a river battle at first: the crossovers are its river crossings. Tributaries and confluences are for later.
- **From processes:** a town on a river battle stands at a crossing, with its bridge; a shoal sits on the inside of a bend.
- **As built (section 1; each call mine or the builders', his to overturn):**
  - The param: `?river` or `?river=on` (the side seeded), `?river=left`, `?river=right`. Only an Assault and the terrain preview take it; every other mode and an endless run ignore it.
  - The course is laid as steps: a bank moves one row at a time and holds it 8 to 14 columns, and most steps move the whole river over, so it reads as slow bends. The widths leave it about a row to wander (W8 Q4).
  - A crossover is where W3 said, at 30% and 65% of the way in every battle, the river running straight across the field over 6 columns. It has **two fords**, one on each reach at its bend (8 columns shallow bank to bank), so units on either side have a second way; the run under the bridge is deep. The bridge is light or girder by the ordinary rivers' odds, and a girder as wide as the boulevard in a city.
  - The lane runs 5 to 6.5 rows off the near bank, so its edge is never over water.
  - The arctic's bank strip is real ice under ice's own rules: the hull slides there where it wades in the other biomes. Its fords and shoals are open shallows.
  - The desert's river is ordinary water with a green strip up to two tiles wide on each bank, drawn only (the ground under it is open ground); no dune stands within two tiles of the water.
  - Rock keeps off the river, the far bank, and the ground between the river and the lane, so a pass has its cliff only on the side away from the river. A fortified line covers the land side only. Works, tank farms, and oilfields stand on the side of the lane away from the river. A town stands at a crossing only where the seed rolled one near it; a city is built to both banks.
  - Left for their sections: units made on the far bank stay there and fire across (4); the autopilot does not know the river (5).

## W4. Boats

A new kind of movement, **boat**: water only. A boat has a **draft**: a shallow one goes anywhere there is water, a deep one keeps to the channel.

Two boats in the first build. Each is a unit kind with a row in the kinds' table and the drawing table.

| Boat | Draft | What it does |
|---|---|---|
| **Patrol boat** | Shallow | Fast and light, the hovercraft's cousin. Keeps pace with the hull (its speed a share of the hull's, read from the hull's data), fires on the flank that faces the water, and drops astern to work the rear quarter. Crushed like a light vehicle when the hull reaches it. |
| **Gunboat** (the roster's own, §7) | Deep | Slower, armored, and better armed. Holds a reach of the river and is passed, as a bunker is. Its target is the flank armor. |

- **Fords and bridges shape where boats go** (mine). A ford is shallow all the way across, so a deep-draft boat can't pass one: a gunboat belongs to its reach. A patrol boat passes fords and goes under bridges. **A span that has fallen into the river blocks the channel** to every boat, so dropping a bridge behind the hull strands the boats following (the spec's "blow it behind you to strand pursuers", §4.5). Q2.
- **Sinking one pays at once** (mine): a boat sunk in deep water leaves nothing to drive over, so its salvage is paid when it goes down. One crushed in the shallows leaves a wreck as a vehicle does.
- **Price.** Boats come out of the battle's threat like any defender. A boat the hull can ignore has to cost what its fire is worth, or a river battle is easier for whoever ignores the boats. To be set by the bench (W7, section 5).
- **Hovercraft** ride the river as they already ride deep water. Their numbers on a river battle are left as any battle's at first and looked at after play.
- **From the water's side of the field** come boats, hovercraft, and troops. Tracked units that would have arrived from that edge arrive from the land side or from ahead. Guns dug in on the far bank are in section 4.
- **As built (section 2; each call mine or the builders', his to overturn; every number provisional):**
  - **A boat** moves on water only and is never made anywhere else. A shallow draft floats on the channel, the bank strip, a ford, a shoal, and under a bridge's deck; a deep draft keeps to deep water, so a ford or a shoal stops it. Ice is not water: in the arctic a boat keeps to the open channel and the open shallows of the fords and shoals. Both drafts are built and tested; no unit has the deep one yet.
  - **The patrol boat:** 28 hit points (a hovercraft has 22, and dodges), the gun truck's twin gun from up to 190, threat 1.25 and salvage 6 (the hovercraft's). Its speed is 1.25 times the hull's rated top speed (80 beside a Class II, 107.5 beside a Skimmer, 56 beside a Dreadnought), so a surge draws ahead of it only for a while.
  - **Its places:** abeam, mid-water and a little ahead of the hull's middle, for 7 to 11 s, firing at the hull; then astern, 34 behind the tail, for 4 to 6 s, firing at a drone that is out, the trailer, or the rear armor; then abeam again. It goes through both crossovers with the hull, under the bridge. A second boat holds 30 further along, a third 60.
  - **It does not dodge, and it does not move off for a hull that wades in.** A Class II steered into the river ran it down within a second of reaching the water in 15 of 15 (Q10).
  - **Run down by each hull's own rule for a light unit.** A Skimmer destroys it and takes a medium obstacle's knock, as it does a hovercraft, so W5's "no boat goes under it" is not what is built (Q11). A Strider crushes it only under a foot. A hull up on a bridge crushes no boat under or beside the deck.
  - **Sunk or wrecked:** destroyed with deep water under it, it goes down and leaves nothing. In the shallows it leaves a wreck. Salvage is paid at the kill either way, as it is for every unit; a wreck is only a picture and blocks nothing.
  - **How many:** on a river battle the patrol boat joins the defenders' mix at a fifth of the other units' summed weight (about a sixth of what posts and waves buy), the same for every doctrine, with at most 3 afloat at once. It arrives on the river only: waiting at a post's line, or coming down the river from ahead or up it from astern. A battle with no river never has one, and `?mix=patrolBoat:1` is dropped there; `?spawn=` and the dev lever put one on any water in view.
  - **On the autopilot** (15 river Assaults at the opening threat): 3.7 boats a battle, mostly one alive at a time, each living 3.7 s (a light tank lived 4.0); all 15 extracted, treads left 79% against 81% with no boats. Nothing was tuned (Q9).
  - **Its picture** is a placeholder in the old pictures' way, with a bow wave and a wake under way, drawn faint under a deck, and seen to sink. It has no lit picture (section 6).
  - Left for their sections: a fallen span is plain water to a boat (3); the Dreadnought brings the light bridge down at the first crossover on every seed tried, and then is in the river with the boats (W3, Q5); the autopilot does not know the boats (5).

## W5. How every hull works

| Hull | What bears on a boat abeam | What the river gives it |
|---|---|---|
| Class II | The turret | The baseline |
| Lance | A shoulder mount (out to 90°), a face mount (to 68°), a bow mount (to 46°). Aft of the beam: point defense, and the tail sponson if bought. The casemate bears at most 56° off the field's line, while steering hard toward the water | Its prow, on anything in the shallows; a casemate pass by turning in toward the bank |
| Strider | The turret and the cupola | It wades deep water at cruise with no wear |
| Skimmer | The turret and the cupola | The whole river is its field, for room and range. It can't crush, so no boat goes under it |
| Dreadnought | Both main turrets and a broadside battery | Its broadside's own target. Heavy enough to drop a bridge under itself |
| Carrier | The island turret; its drones fly out over the water | Hunters work over the boats |

## W6. What comes with it

- **The dev console** (the game's rule): a `river` param in the params table, so the mission builder and a practice URL can put any battle on a river, and the terrain preview shows it; boats in the enemy pickers and the live spawn lever, which the tables give by themselves.
- **The autopilot** has to drive a river battle on every hull: stay off the deep water unless its hull is free there, and take the bridge or the ford at a crossover.
- **The look:** boats are pixel art, lit as the vehicles are; wakes and splashes are built. How much the lit water costs on a slow machine is measured in section 6.
- **Sound:** boat engines and guns in section 6. No piece of music of its own.

## W7. The build, in small sections

He approves each before it starts, and looks at each before the next.

1. **The river's ground.** The recipe option, the course, the banks and the far bank, the crossovers with their bridge and ford, the shoals, the lane; the `river` param and the terrain preview. No boats. *His look:* the terrain preview, and an Assault driven down it. **Built Dec 25** (FEATURES §3 "The river battle's ground", "The desert's and the arctic's river, drawn"); what was decided in the building is under W3 "As built", and its questions are W8's 4 to 8.
2. **Boats that move, and the patrol boat.** The boat's movement and draft, its way along the river, the patrol boat with a placeholder picture, crushed in the shallows, salvage paid when sunk, the dev spawn. *His look:* a practice battle with patrol boats. **Built Dec 25** (FEATURES §3 "Boats: units that move on water", "The patrol boat", "The patrol boat, drawn"); what was decided in the building is under W4 "As built", and its questions are W8's 9 to 13.
3. **The gunboat, and what bridges and fords do to boats.** The gunboat holding its reach; the fallen span that blocks the channel.
4. **The node and the spawner.** A river on the map (odds, intel, the icon's mark); land arrivals kept to the land side; guns on the far bank.
5. **Bots and bench.** The autopilot on every hull, the boats priced, the numbers reported. No retuning unasked.
6. **Look, light, and sound.** The boats' lit pictures, engines and guns, the lit water's cost measured.

After that, his to pick: Breach and Chase on a river; then the estuary and the coast ([../coast.md](../coast.md)).

## W8. Questions for him

**Answered (Dec 25, 2026), before section 1:** *"real rivers in both, two crossovers, width is fine"*. So the desert and the arctic get a real river on a river battle (W2), there are two crossovers a battle, and the river is 5 to 6 tiles with a far bank of 2 to 3 (W3).

Open, each for its own section:

1. **How often** (section 4). One battle in four, at most two a sector, never with a rail line: right?
2. **A fallen bridge blocks boats** (section 3). It rewards dropping the span behind the hull. Too strong, if every boat is stranded at the first crossover?
3. **The first two boats** (sections 2 and 3). The patrol boat and the gunboat, with the rest of the list held in the coast file. Is that the right first pair?
4. **The river hardly wanders** (from section 1). A far bank of 2 to 3 tiles and a river of 5 to 6 leave the course about a row of room, so between crossovers it is close to straight with slow one-row bends. To let it meander the far bank would have to vary more (say 2 to 5), which takes land from the hull's side (down to 10 tiles). As it is, or looser?
5. **Two fords a crossover** (from section 1), each 8 columns long, one on each reach beside the bridge. Too easy a crossing, so that the bridge does not matter?
6. **The arctic's ice banks** (from section 1): the hull slides on the bank strip where other biomes hold it to cruise. Keep, or shallows drawn as ice?
7. **The crossovers at the same two places every battle** (from section 1), as the train's are. Fixed, or moved about by the seed?
8. **The look of the desert's green and the arctic's river** (from section 1): right, or what should change?
9. **How many patrol boats** (from section 2). About a sixth of what a river battle buys, at most 3 afloat. On the autopilot that was 3.7 a battle and mostly one at a time, each sunk in about 4 s as any light unit is at the opening threat. Enough, or should they come in pairs or make up more of the mix?
10. **Wading in is close to a sure kill** (from section 2). The boat holds mid-water abeam and does not move off, so a hull that wades into the channel has it under the treads within a second. As the shelf intends, or should it sheer off toward the far bank and make the player work for it?
11. **The Skimmer runs a boat down** (from section 2), at a medium obstacle's knock, as it does a hovercraft. W5 said it can't crush. Leave it as the hull's own rule, or should skirts pass over a boat?
12. **The patrol boat's strength** (from section 2): 28 hit points, the gun truck's gun at about 4 damage a second from up to 190, a quarter faster than the hull's top speed. Right for the first boat?
13. **The placeholder picture** (from section 2): a slim red hull with a wheelhouse, a gun, and a wake, faint under a bridge, flat under the light until its lit picture in section 6. Does it read as a boat in play?
