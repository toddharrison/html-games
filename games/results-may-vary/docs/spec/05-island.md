# 5. The island

The island is made by its history (SPEC 2.5): a volcano built by eruptions, worn by rain and sea, ringed by a reef, and soaked by a freshwater lens. Every hazard in the base has a cause in it, and a player who knows the rock can say what will happen before digging. The rules for what is dug and built in it are SPEC 6.

## 5.1 The cross-section
- **Size:** 192 cells wide by 108 tall *(provisional, Q13)*, x from west to east, y from the top. The whole island is on screen at 10 px a cell at 1920×1080, about 7 at 1366×768 (SPEC 19.2).
- **The sea line** is row 52 *(provisional)*: 52 rows of sky and island above it, 55 below. It does not move in phase 1 (tides and storm surge are *phase 2*).
- The island stands in the middle. At the sea line it is 110–150 cells across, with at least 12 columns of open sea at each edge; its summit (the crater rim) stands 30–40 cells above the sea line.
- Below it, the **magma body**: 30–50 cells wide and 10–16 tall over all, its top 36–44 cells below the sea line, under the vent. Never a plain oval: its shape is how it was filled (5.2 step 1).
- **A model, not a map.** The processes are real ones; the scale is the game's. A real island is kilometres across; this one is the size the cutaway can show with a person two cells tall.
- **A cell** is one of: rock (of a kind, 5.3), open (air, or water to some depth, 5.4), or fitted (a fixture stands in it, SPEC 6.3). Every rock cell also has a wetness (dry, fresh, or salt) and a temperature in °C.

## 5.2 How an island is made
All from the seed, on the `island` stream (SPEC 18.3), in order. Each step is a process with a cause, and later steps work on what earlier ones left. Generation never reads the gene deal or the laws (SPEC 9.3, 10.3). It runs once a run and is rebuilt from the seed, never saved (SPEC 18.7).
1. **The old seafloor and the magma body.** Pillow basalt lies across the bottom, deepest at the edges. The magma body is intruded with its centre in the middle third of the width: magma comes up a **feeder** from below the section and spreads sideways as lens-shaped sheets where it meets the seafloor's layers, several of them stacked and merged. Its roof is uneven, with domes where the magma worked upward and blocks of roof rock sunk into it; its floor sags under the thickest part; round the melt is a rind of part-frozen rock. The vent, and later the dikes (step 3), rise from the roof's high points *(the shape's process is provisional; that it is not an oval is the user's, 2026-12-11)*.
2. **Eruptions.** 8–14 in order from the vent, which wanders a few cells between them. Early ones are mostly **flows**; later ones are more often **ash falls**, as the magma cools and thickens (*(tuning)*: the share of ash rises from a fifth to two thirds).
   - A **flow** pours from the vent down the surface as it stands, ponds in hollows, and stops where its volume runs out. It leaves dense **basalt** in its core and rubbly **clinker** on its top and base.
   - A flow that runs at least 15 cells down a gentle slope (under 1 in 3) crusts over and drains, leaving a **lava tube** in its core: a hollow 2–3 cells tall with a flat floor, as long as the flow less its two ends. Its roof is the flow's basalt, which holds it, so **a lava tube is a free room**: already dug, no spoil (SPEC 6.2, 6.8).
   - **A note for M1: two kinds of flow** *(the user's, 2026-12-11; replaces the two lines above when the geology is built)*. As written, every flow has clinker and any long gentle one leaves a tube. On a real volcano these belong to different flows. A **fluid flow** (pāhoehoe: hot, runny, smooth-skinned) runs far on gentle slopes, crusts over, and drains to leave a **lava tube**; it has no clinker, only thin glassy crusts between its lobes, and its rock is dense and dry. A **thick flow** (ʻaʻā: cooler, stiffer) moves as a dense core carried on and under its own rubble, and leaves **clinker** on its top and base and no tube. Early eruptions, hotter, are mostly fluid; a flow also thickens as it cools with distance and on steeper ground. So the player can read it in the bands: the tube's rock is dry, and the clinker bands between thick flows are where the water runs (5.4).
   - An **ash fall** drapes a layer over everything, thickest at the vent and on the downwind side. The island's **prevailing wind** is set here (east or west) and decides that side, and later where the rain falls. Near the vent the fall is coarse **scoria** and builds the cone.
3. **Dikes.** Magma that never reached the surface froze in cracks: 3–8 vertical **dikes** of dense rock, 1–2 cells wide, from the magma body up through the pile, most near the vent.
4. **The crater.** The last eruption blows out the summit, leaving a bowl 10–20 cells across and 4–8 deep. Where a dike reaches the crater floor there is a **fumarole**: a crack that breathes steam.
5. **Rain and waves.** Rain falls on the windward side. Drops run downhill and wear soft rock (ash, scoria) fastest, cutting gullies; what they carry settles at the shore as **sand** where the slope is gentle. Ash left at the surface weathers into **soil**, deepest on the windward side. Waves cut the shore at the sea line: hard basalt stands as **sea cliffs**, and where a wave notch meets clinker or ash between harder layers it hollows a **sea cave** 3–10 cells deep. A lava tube whose roof wears to under a cell falls in at that point: a **skylight**.
6. **Sinking and the reef.** As it cools, the island settles 2–6 cells against the sea. Coral grows in clear water 0–6 cells deep off the shore and keeps pace: a fringing **reef** of coral limestone with a sand lagoon behind it. No reef grows off a gully's mouth (fresh water and silt). Reef that sank under later flows lies buried below the sea line as old coral.
7. **Heat** (5.5). **8. Water** (5.4). **9. Ore** (5.5).
10. **Life.** Habitats from what the ground is (5.6), and their animals, placed on the `wildlife` stream.
11. **The start.** The site of the starting base (SPEC 6.8): the lava tube nearest a sea cave.
12. **Check** (5.8). An island that fails is made again from the next seed.

## 5.3 Rock
Hardness is the work to dig one cell (SPEC 6.1 says how much work a digger does in an hour). Span is the widest open run a roof of this rock holds unsupported (SPEC 6.1). Water is its pass rate (5.4). All *(tuning)*.

| Rock | Made by | Hardness | Span | Water | Heat | Gives when dug |
|---|---|---|---|---|---|---|
| **Sand** | Erosion, the lagoon | 1 | 0 | fast | insulates | Spoil; sandbags (SPEC 6.5) |
| **Soil** | Ash weathered at the surface | 1 | 1 | slow | insulates | Spoil |
| **Ash** | Ash falls | 2 | 3 | slow | insulates | Spoil |
| **Scoria** | The cone | 2 | 2 | fast | insulates | Spoil |
| **Clinker** | The top and base of every flow | 3 | 2 | fast | ordinary | Spoil |
| **Coral** | The reef, and reefs that sank | 3 | 4 | fast | ordinary | Spoil |
| **Pillow basalt** | The old seafloor | 6 | 5 | slow | ordinary | Spoil |
| **Basalt** | The core of every flow | 8 | 8 | none | carries | Spoil; dressed stone for a pillar (SPEC 6.1) |
| **Dike** | Frozen cracks | 10 | 12 | none | carries | Spoil; dressed stone |
| **Ore** | Hot water, in clinker or beside a dike | its host's +2 | its host's | its host's | its host's | Ore, for the smelter (SPEC 6.6) |
| **Fill** | Backfill and rubble (SPEC 6.1) | 1 | 0 | fast | insulates | Spoil |

- So, from the table: **wide rooms in ash cave in** (a span of 3: a room four cells wide needs a prop); **sand and fill hold no roof at all**; basalt is slow to dig but holds a hall.
- Rock over 300 °C cannot be dug by anything (5.5). The magma body is never reached by digging; what happens if a device reaches it is SPEC 10.7's.

## 5.4 Water
- **Pass rates** *(tuning)*: water through one face of rock, in cells of water an hour, at 10 cells of head: none 0, slow 0.05, fast 1.5.
- **Wetness.** Rock below the sea line is wet. Rock above it is dry, except inside the freshwater lens. Tight rock (basalt, dike) is always dry: water goes round it.
- **The freshwater lens.** Rain soaks into the island and floats on the salt water beneath it, as fresh water does. Its top, the **water table**, stands above the sea line by a cell for every whole 15 columns from the nearest shore, at most 4 *(tuning)*; within 15 columns of a shore there is no lens. Its bottom lies ten times as far below the sea line as its top stands above (real lenses: about forty; the island is small) *(tuning)*. Passing rock inside it is fresh-wet; wet rock outside it is salt-wet. Where the water table meets a gully there is a **spring**.
- **Head.** For salt-wet rock, the cells an open cell lies below the sea line; for fresh-wet rock, below the water table.
- **Seepage.** An open cell beside wet rock gains water at the rock's pass rate × head ÷ 10 for each face it shares. The sea and the lens never run dry *(provisional; the lens drawn down by pumping is phase 2)*.
- **Water seeks its level.** Open water flows to open cells beside and below it, cell to cell, about one cell a tick: a breach fills a 20-cell room in a few seconds at 1×. Water from the sea never rises above the sea line; fresh water never above the water table.
- **A breach below the sea line**: any opening (5.7) or open path to the sea below the sea line lets the sea in as open water, and every open cell joined to it below the sea line fills.
- **So digging below the sea line near the shore floods.** The shore is sand, coral, and clinker, all fast, and outside the lens, so salt. A room 4 cells below the sea line in coral, with 10 faces on wet rock, takes 10 × 1.5 × 4 ÷ 10 = 6 cells of water an hour: one pump's worth (SPEC 6.5). Twice as deep, it outruns one. The same room inland in fresh-wet ash, under a water table 2 above the sea line, takes 10 × 0.05 × 6 ÷ 10 = 0.3 an hour; in basalt, none. A clinker layer inland is fast too, and floods a room that cuts it below the sea line.

## 5.5 Heat, magma, and ore
- **Heat with depth** *(tuning)*: rock at or above the sea line is 25 °C. Below it, rock gains 1 °C a cell.
- **Heat over the magma** *(tuning)*: rock within 16 cells of the magma body gains 18 °C for each cell nearer than 16, so its skin is about 350 °C. Distance is counted through the rock: a cell that **carries** counts ½, **ordinary** 1, **insulates** 1.5. Dikes carry and rise straight from the magma, so heat climbs them.
- **What heat does:** over 45 °C a body outside its heat tolerance slows and is harmed (SPEC 8.4); over 100 °C water seeping in comes as steam (scalds, SPEC 6.5); over 160 °C a geothermal well gives useful power (SPEC 6.4); over 300 °C nothing digs.
- **So deep rock is hot and gives geothermal power**, and the hottest reachable rock is where a dike climbs from the magma.
- **The crater** floor is warm (40–60 °C at its fumaroles) and bare, and its fumaroles steam day and night. The magma body is quiet in phase 1: its heat does not change in a run (a waking volcano is *phase 2*, SPEC 20.2; Q14).
- **Ore** was left by hot water that rose from the magma along dikes and through clinker and dropped metal where it cooled. Ore cells lie beside dikes and in clinker where the rock stands at 60–250 °C now, richest nearest the dike *(tuning: 20–60 ore cells an island)*. Ore near the surface is poor and cool; the rich ore is deep and hot. Dug ore goes to the smelter (SPEC 6.3) or is sold to the boat (SPEC 13.5).

## 5.6 Habitats and their animals
Each habitat is where the ground made it. Its animals are the first stock (SPEC 9.1 has their traits). Counts are each habitat's area ÷ 30 cells, at least 2 of each species *(tuning)*; trapping takes them and they come back at one a week (SPEC 9.2).

| Habitat | Where, and why | Animals, and why there |
|---|---|---|
| **Shore** | Sand beaches where erosion settled sand on gentle slopes | Coconut crab (climbs the palms behind the beach), sea turtle (nests in the sand) |
| **Reef** | The fringing reef and its lagoon (step 6) | Octopus, mantis shrimp, torpedo ray, pufferfish (reef dwellers); caught by the fish trap (SPEC 6.3) |
| **Jungle** | Soil on the windward side, thickest at springs | Feral boar and goat (left by whalers who watered here long ago), gecko, weaver ant, monitor lizard, parrot, firefly |
| **Cliff** | Sea cliffs of basalt; sea caves and tubes in them | Frigatebird (nests on ledges), feral goat (climbs), cave bat (roosts in sea caves and tubes) |
| **Crater** | Bare warm ground in the crater (step 4) | Megapode (buries its eggs in the warm ground), scorpion (likes the heat and the bare rock) |

## 5.7 Openings, and what gives a base away
- **Openings** are the only places the base meets the surface: **the hatch**, **sea caves** (the dock is in one), **air vents**, and any **breach**. Heroes get in only by openings (SPEC 15.4).
- **Where they can be made:** a hatch or a vent from any dug cell straight up to a surface cell (a shaft, SPEC 6.1). A sea cave is natural, or dug: a dig that reaches the sea at the sea line. Any other dig that reaches the surface or the sea is a breach until fitted as one of the others (SPEC 6.3).
- **Natural openings:** sea caves and skylights. A skylight into a tube the base uses is a breach until sealed.
- **What is seen is decided by where.** Spoil, smoke, and light (SPEC 6.9 works out how much) show where they leave the base: spoil on the slope it is dumped on, smoke above the opening it leaves by, light at the opening it shines from. **Jungle hides half** of the smoke and light that leave through its canopy (spoil kills what it lands on, and shows whole); **the crater's steam hides half** of the smoke that leaves there; otherwise shore, cliff, and crater hide nothing; a sea cave's light shows only from the sea it faces *(tuning)*. Who notices is SPEC 13.3's.

## 5.8 Checking an island
Each is a rule a property test over many seeds can assert. If any fails, the next seed is derived from the reference number (seed, then `seed/2`, `seed/3` …) and the island made again, so the result is still fixed by the reference number. The form keeps the player's number.
- The island fits: 192×108, at least 12 sea columns at each edge, the summit 30–40 cells above the sea line.
- All five habitats are present, each with at least 60 cells and at least two of each of its species.
- At least one sea cave at the sea line, and at least one lava tube at least 16 cells long, wholly above the sea line, within 30 cells of a sea cave (the start, SPEC 6.8).
- The start's rooms fit their rock with no span exceeded and no wet face (SPEC 6.8).
- Rock at 160–300 °C lies within 50 cells of digging from the start.
- At least 20 ore cells; at least 5 of them under 100 °C.
- The lens reaches at least 3 cells above the sea line somewhere, and a spring exists.
- Hazards have causes: every open or passing cell below the sea line within 15 columns of a shore is salt-wet; every tube lies inside a flow's basalt; every ore cell touches a dike or is clinker.
- Generation reads only the `island` and `wildlife` streams (SPEC 18.3): changing the gene deal or the laws leaves the island cell for cell the same.

## 5.9 Weather
*(The user's ask, 2026-12-11: storms, rain, lightning, wind. The rules below are a frame, provisional, Q68; settled with the user when M1 reaches them.)*
- **The sim's, on its own stream** (`weather`): each day has its sky (clear, cloud, rain, storm) and wind (the prevailing side of 5.2, its strength), dealt a few days ahead so the paper can forecast it (SPEC 13.7). Generation never reads it.
- **It does things, each with a cause:** rain feeds the lens and seepage (5.4, SPEC 6.5); a storm's sea keeps boats and landings off the island (SPEC 13.5, 15.4) and covers what is seen and heard from the water (SPEC 13.3, 19.6: thunder over a bang); wind carries smoke and ash to one side (SPEC 6.9); lightning strikes the highest thing, and a rod makes it power and a giveaway (SPEC 6.4).
- **Seen and heard:** cloud, rain, lightning, and wind in the trees and the sea, drawn in the cutaway's sky (SPEC 19.1); rain on the hatch, thunder by distance (SPEC 19.6).
- **Built in two parts:** the sky, the rain, and what rain does to water at M1; what weather does to the world's comings and goings at M4.
