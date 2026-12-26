# The river: a waterway down the length of the field (§W, a draft)

Part of the design spec; the index is [SPEC.md](../SPEC.md). **Status: a draft, written Dec 25, 2026. Sections 1 to 4 of W7 are built and wait on his look: the river's ground, boats that move with the patrol boat on them, the gunboat with a fallen bridge blocking the channel while it is on screen, and (section 4) a river battle on a run's map, land units kept to the land side, and guns on the far bank. Since section 4 a run meets river battles; before it they were reached only by `?river`. Sections 5 and 6 are not built: the autopilot does not know the river, the boats' prices are not set, and the boats have placeholder pictures and no sound of their own.** It stays apart from the chapters, as the armored train's did, until the user signs it off. Lines marked *(user)* are his words or his calls. Everything else is a proposal of mine, and every number is provisional. The wider water this leads to (an estuary, the coast, the navy's boss) and the ideas held back are in [../coast.md](../coast.md), to be sorted out once rivers are in.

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

- **As built (section 4; each call mine or the builders', his to overturn; every number provisional):**
  - **Which nodes:** a battle that is an Assault, never the run's opening battle and never a sector's objective; one in four of those; at most two a sector. Where a sector draws more than two, the ones kept are spread along it (the lowest and the highest on the map), so its rivers are never bunched at one end. A night, a storm, a strong defence, and a supply cache fall on a river node as on any. An endless run has none.
  - **How often that comes to** (600 maps of three sectors): 1.8 river battles a run, 0.6 a sector; 14% of runs have none; a random route through a run meets none 47% of the time, one 38%, two 13%, three or more 2.5%.
  - **Every map is otherwise what it was:** the river is drawn last, on a stream of its own, so the same run seed gives the same nodes, routes, modes, defenders, strengths, weather, events, caches, fog, and battle seeds as before (the maps of 400 seeds, byte for byte).
  - **The intel:** the ground line ends `, along a river` and the defenders line ends `, with boats` (`Long guns: missiles and artillery, with boats`), at any distance and in any fog (`?, along a river`; `?, with boats`). The words are mine. The far bank's guns are not named.
  - **The icon's mark:** a short run of blue water with light crests at the foot of the icon, right of the weather badge, clear of it and of the mode letter; on a fogged icon too. No letter.
  - **The battle** is the one `?river` gives a practice Assault, the river's side drawn from the battle's own seed.
  - **Saves:** no new version. A run saved before this build has no river on any node.
  - **The dev console:** `?maprivers=all` puts a river on every node that may have one (lifting the limit of two a sector), `?maprivers=none` on none; the mission builder's Run section has it as *Map rivers*. `?river` on a practice battle means what it meant.
  - **The River crossing approach on a river node** reads `River crossing, along a river`. Its own crossing rivers are not made there (a river battle has no other river); it still thins the fortified lines and brings more hovercraft (Q26).
  - Left for their sections: the run bench and the autopilot meet river battles and do not know them (5); the map's own field art draws no river.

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

- **Fords and bridges shape where boats go** (mine). A ford is shallow all the way across, so a deep-draft boat can't pass one: a gunboat belongs to its reach. A patrol boat passes fords and goes under bridges. **A span that has fallen into the river blocks the channel** to every boat, so dropping a bridge behind the hull holds up the boats following (the spec's "blow it behind you to strand pursuers", §4.5). **Only while it is on screen and a little after** *(user, Dec 25, on reading section 3 as first built, where the wreck blocked for the rest of the battle: "dropping the bridge should not stop future ships"; "i want ships to be able to move past the down bridge once it's off the screen for a bit")*: once the wreckage has been off the screen for a bit, boats go through it, so a dropped bridge buys time and no boat is out of the fight for good.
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
  - Left for their sections: the Dreadnought brings the bridge down at the first crossover on every seed tried, and then is in the river with the boats (W3, Q5); the autopilot does not know the boats (5).
- **As built (section 3; each call mine or the builders', his to overturn; every number provisional):**
  - **The gunboat** is the boat kind with the deep draft: 100 hit points (a heavy tank has 90), armored as the vehicles are, the heavy tank's gun (a 12-damage shell every 3.6 s) from up to 230, threat 2 and salvage 12 (the heavy tank's). Its speed is 0.4 times the hull's rated top speed, about seven tenths of each hull's cruise, so every hull draws away from it.
  - **Its stretch** is the deep water between two bars it cannot pass (a crossover's ford, a reach's shoal). The short run under a crossover's bridge, between its two fords, is one.
  - **How it holds:** it lies still mid-channel until the hull is nearly level with it, then goes down the river beside the hull's forward half at its own speed and stops at the end of its stretch. It never goes back up the river and never follows the hull out. While the hull is in the river or on a bridge over it, it holds where it is. Round a hull stopped for its last stand it comes back up its stretch and fires from there.
  - **It holds its fire until it is on the flank** (50° or more off the hull's bow, about 100 short of level for a hull on its lane), so its shells land on the side and not the bow. This is the builders' reading of "its target is the flank armor", and it costs the gunboat its first shots (Q15).
  - **Run into, it is a heavy tank:** each hull does to it and pays for it what it does for a heavy tank in the same place. A Class II, a Lance, and a Carrier crush it at a medium obstacle's cost; the Dreadnought at a light one's; the Skimmer destroys it at a heavy one's; the Strider steps over it. So the roster's "you can't reach it with ram or crush" is not what is built (Q14). A hull up on a bridge touches none.
  - **Sunk, it always goes down** (it is always on deep water): nothing left, nothing burning, salvage paid at once.
  - **How many:** only a battle's posts field it, never the waves or the last stand: the battle's threat times 0.18, so one at the opening threat and two in about one battle in four, three or four at three times it. Never two at one post or in one stretch. It is not counted in the patrol boats' cap of 3. A post with no free stretch ahead fields none, and the threat it cost is lost. A practice mix that names a boat gets only the boats it names (`?river&mix=patrolBoat:1` has no gunboats).
  - **A fallen road bridge blocks the channel to both drafts while it is near the view**, girder or light: from anywhere ahead of the screen, across it, until its wreckage is 64 (4 tiles) behind the screen's trailing edge. After that it blocks nothing. So no boat is seen going through wreckage, and none is cut off for good (his ruling, above; as first built the same day it blocked for the rest of the battle). A fallen footbridge or rail bridge blocks nothing (a river battle has neither). Everything that is not a boat finds a fallen span what it was.
  - **A patrol boat held at the wreckage** stops on its own side, two rows off it, mid-water, and fires while the hull is in range; several line up 30 apart. When the wreck opens it goes through and comes on after the hull. A patrol boat is kept in the battle 300 further behind the screen than other units (500 in all), so a held one is still there to catch up. A held boat counts against the cap of 3 like any, and a fallen span changes nothing about where a later boat is made.
  - **A wreck that falls ahead of the screen** (the lever's Drop ahead) blocks a boat beyond it until the hull has passed and the wreck is behind the screen.
  - **A boat under the deck as the span falls is lost**, as a tank on the span is: a kill to the hull's credit, its salvage paid.
  - **The dev console** has a *Bridge* row, **Drop ahead** and **Drop behind**: the nearest standing road bridge comes down as if shot out, and its line says `Dropped the girder bridge 88 behind: it blocks boats until well behind the view`.
  - **On the autopilot** (a Class II, 15 river Assaults): at the opening threat 20 gunboats (one in 10 battles, two in 5), never two alive at once; each had the hull in range 3.0 s and lived 7.3 s; 15 were shot, 4 lost under a bridge that fell, 1 left behind. They landed three shells between them (36 damage, 24 of it on the side facing the river). All 15 extracted, treads left 82% against 79% with patrol boats only and 81% with none. At three times the threat: 52 gunboats, in range 8.1 s and alive 17.0 s, 69% of their fire on the side facing the river; 3 of 15 extracted, against 1 with patrol boats only and 6 with no boats. Nothing was tuned.
  - **With a span dropped behind the hull** (boats put astern by the dev spawn and made unsinkable, 10 battles a hull): behind a Class II at cruise the wreck opened 3.8 to 6.2 s after the fall, the 9 boats behind it were held at most 7.5 s, all went through, and each was back in range within 6 s of it opening. Behind a Skimmer flat out all 20 went through and took up to 27 s to be back in range. Behind a Dreadnought, which drops the bridge under itself, the wreck opened after about 16.5 s and all 20 went through. With the hull stopped and the wreck in view, the boats stayed held the whole 40 s, moving at most 0.4 of a tile. No boat was ever on wreckage that blocked, and none made astern afterwards was held.
  - **The pictures:** the gunboat is a placeholder in the old pictures' way, 27 long and 13 across, with a pointed bow, a bridge and funnel aft, and a long gun in a round-backed gunhouse; a heavier wake; faint under a deck; it sinks at one and a half times the patrol boat's size. A fallen light bridge was redrawn as lengths of deck jammed across the channel, and a fallen girder bridge as slabs of its plate deck tipped against each other under a bent girder, heavier than the light one, both old and lit. No lit picture of the gunboat (section 6).
  - Left for their sections: no boat is on the map or in the intel (4); the autopilot does not know the river, the boats, or a fallen span (5).

- **As built (section 4; each call mine or the builders', his to overturn; every number provisional):**
  - **Who can cross the channel** is read from each unit's own data and the river's rules as they stand: troops on foot and on skis (they wade deep water at about a third of their pace), jump troops, hovercraft, and boats can. Every ground vehicle (tanks, trucks, gun trucks, the APC, the command jeep, the mobile radar), the spider walker, and every unit that does not move (a field battery, a hedge gun, a laser tower, a trapdoor team) cannot.
  - **A unit that cannot cross is made only on the land side:** on dry ground on the side the lane runs on at the column it is made at, by every way a unit comes in (a post's units and its guard, radar, jeep, APC, and laser tower; a wave from ahead, astern, or either side; the last stand; the tank the brake brings; the dev spawn). Never on the far bank, never on the water. Beyond a crossover's middle the land side is the other side, so a unit made ahead of a crossover stands where the hull will be once it is over.
  - **Arrivals from the sides** all come across the land side's edge of the field, both sides' share from the one edge, when and where along the field they would have come (Q25).
  - **So troops still come from the far bank and the water's side,** with the hovercraft and the boats. This is what W4's line above said; whether troops should is Q23.
  - **Nothing bought is lost:** every land unit a post or a wave buys is fielded. A post of boats alone now stands its command jeep on the near bank, level with its boats.
  - **Guns on the far bank** are the roster's field battery, unchanged (it lobs 330; the lane is 176 to 232 across the water). No other fixed gun suits: the hedge gun is the temperate's alone and barely reaches, and the rest are a Breach wall's pieces. A post's own battery stays on the land side with its guard and radar; a far-bank gun has neither.
  - **How many:** the battle's threat times 0.16: one at the opening threat (two in about one battle in eight), three or four at three times it. Each is bought out of a post's share, so that post buys a little less of everything else (1.9 threat less in all with one gun). `?farbank=N` sets the number, none included.
  - **Where:** opposite the post that buys it, out of view ahead, on the far bank's dry open ground in the row nearest the river, facing the river; at least 12 columns from a crossover and 10 tiles from any other battery. One that finds no place is not made. The guns are spread evenly along the field, so a battle's one gun stands at about the middle of the field in every battle measured (Q24).
  - **On the autopilot** (a Class II, 15 river Assaults, the same seeds before this section beside them): units that cannot cross made on the far bank or the water were 48 of 199 before and none of 174 after at the opening threat, 151 of 518 and none of 584 at three times it. The 15 far-bank guns at the opening threat fired 52 rounds and landed 12 (79 damage on the side facing the river, 57 on the front); 6 were shot and 9 left behind. At three times the threat 44 guns fired 204 and landed 58 (411 damage on the river's side, 165 on the front, 51 on the rear); 36 were left behind. All 15 extracted before and after at the opening threat, treads left 82% both; 2 of 15 before and after at three times it. Of the threat made on the far bank (troops, now, and the guns) 68% never had the hull in its reach. Nothing was tuned.
  - **A city's parked train cars and its railway gun** stand where the terrain put them and can stand across the river; the dev console's levers that put a unit by the hull (sappers, jump troops, a regiment, a jeep, a radar, a mobile post) do not keep to the land side.
  - Left for their sections: the autopilot does not know the far bank (5).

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
3. **The gunboat, and what bridges and fords do to boats.** The gunboat holding its reach; the fallen span that blocks the channel. *His look:* a practice battle with a gunboat, and a bridge dropped behind the hull with patrol boats following. **Built Dec 25** (FEATURES §3 "The gunboat", "A fallen span blocks the channel", "The gunboat, drawn"); what was decided in the building is under W4 "As built (section 3)", and its questions are W8's 14 to 20; Q2 is answered.
4. **The node and the spawner.** A river on the map (odds, intel, the icon's mark); land arrivals kept to the land side; guns on the far bank. **Built Dec 25** (FEATURES §9 "River battles on the map", §3 "Land units keep to the land side", "Guns on the far bank"); what was decided in the building is under W2 and W4 "As built (section 4)", and its questions are W8's 21 to 27; Q1 is taken provisionally as written.
5. **Bots and bench.** The autopilot on every hull, the boats priced, the numbers reported. No retuning unasked.
6. **Look, light, and sound.** The boats' lit pictures, engines and guns, the lit water's cost measured.

After that, his to pick: Breach and Chase on a river; then the estuary and the coast ([../coast.md](../coast.md)).

## W8. Questions for him

**Answered (Dec 25, 2026), before section 1:** *"real rivers in both, two crossovers, width is fine"*. So the desert and the arctic get a real river on a river battle (W2), there are two crossovers a battle, and the river is 5 to 6 tiles with a far bank of 2 to 3 (W3).

**Answered (Dec 25, 2026), after section 3:** Q2, a fallen bridge blocks boats: it was too strong as first built. *"dropping the bridge should not stop future ships"*; *"i want ships to be able to move past the down bridge once it's off the screen for a bit"*. So the wreck blocks only while it is on screen and a little after (W4).

Open, each for its own section (2 is answered, above):

1. **How often** (section 4). One battle in four, at most two a sector, never with a rail line: right?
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
14. **A hull can crush a gunboat** (from section 3). It is a medium obstacle, as a heavy tank is, so a Class II that wades out to it runs it down and pays for a medium obstacle. The roster says "you can't reach it with ram or crush". Leave it as each hull's own rule, or should a gunboat be too big to crush?
15. **The gunboat holds its fire until it is on your flank** (from section 3), so its shells land on the side armor. At the opening threat on the autopilot most were sunk before they fired: 20 gunboats landed three shells. Keep the flank ambush, or should it open fire as soon as you are in range, as a bunker does?
16. **How many gunboats** (from section 3). One a battle at the opening threat, two in about one battle in four, three or four at three times the threat; from the posts only, never the waves. Enough?
17. **A gunboat under a crossover's bridge** (from section 3). The short deep run between a crossover's two fords is a stretch, and a gunboat put there goes down with the bridge when it falls: 4 of 20 at the opening threat ended that way on the autopilot. A fair trade for the bridge, or should gunboats be kept out from under the bridges?
18. **The gunboat's strength** (from section 3): 100 hit points, the heavy tank's gun (12 a shell, every 3.6 s) from up to 230, about seven tenths of your cruise speed along its stretch. Right for the heavy boat?
19. **The pictures** (from section 3): the gunboat's placeholder, and the wreck of a fallen bridge in the channel. Do they read as a gunboat and as a blocked river in play?
20. **How long the wreck holds boats up** (from section 3, after his ruling). It opens when it is 4 tiles behind the screen: 4 to 6 s after a bridge dropped behind a Class II at cruise, and a held patrol boat is beside the hull again about 6 s later. Long enough to be worth dropping a bridge for, or should it hold them longer?
21. **How often a run meets a river** (from section 4; Q1 as built). One Assault in four, at most two a sector, never the opening battle or an objective: 1.8 river battles in a run of three sectors, none in one run in seven, and a route picked at random meets none about half the time. Right, or more, or fewer?
22. **The words and the mark** (from section 4). The ground line ends `, along a river`, the defenders line ends `, with boats`, and the icon has a strip of blue water at its foot. Do they tell you what you need before you pick the route?
23. **Troops still come from the far bank** (from section 4). They can wade the channel, at about a third of their pace, so they are still dropped into cover across the water; most of what is made over there never gets the hull in reach. Leave it as the river's rules have it, or keep troops to the land side too?
24. **The far bank's guns** (from section 4): field batteries, one at the opening threat and three or four at three times it, each opposite a post. At the opening threat 15 of them landed 12 rounds of 52, and 9 were simply left behind; a battle's one gun always stood at about the middle of the field. Enough of them, in the right places, and should the place move with the seed?
25. **Everything on wheels and tracks now comes from the land side** (from section 4), both sides' share of a wave across the one edge, with only boats, hovercraft, and troops on the river's side. Does the land side feel crowded, or the river's side thin?
26. **A River crossing battle on a river** (from section 4) reads `River crossing, along a river`, and its own crossing rivers are not made. Leave it, or keep rivers off River crossing nodes?
27. **The far bank's guns are bought out of a post's share** (from section 4), so a river battle's posts are a little thinner for them. Out of the posts, or on top?
