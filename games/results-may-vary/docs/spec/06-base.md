# 6. The base

The base is dug into the island of SPEC 5, then fitted. Every room obeys the rock it is cut from, every fixture draws on the same few resources, and everything the base does leaves something the world can see. Dig and build orders are SPEC 12.4's; who does the work is the roster's (SPEC 12.2).

## 6.1 Digging
- **Rate:** a digger does work at its dig power (SPEC 8.3) an hour; a cell takes its rock's hardness (SPEC 5.3) in work. A digger with dig power 2 cuts a cell of ash in an hour and a cell of basalt in four. A dug face on wet rock starts seepage (SPEC 5.4); a digger in rock outside its heat tolerance slows and is harmed (SPEC 8.4).
- **Spoil.** A dug cell leaves a cell of spoil on the floor beside it, which blocks that cell until hauled. A cell of spoil is 10 loads; a hauler carries a load a trip for each 100 kg of its strength (at least one), and a body of under 25 kg strength carries none *(tuning)*. Ore goes to the smelter's hopper, not the spoil (6.6).

| Spoil goes to | Costs | Seen (SPEC 6.9) |
|---|---|---|
| **The surface**, out of an opening onto the slope | The haul to the opening | All of it, fresh for 10 days |
| **The sea**, off the dock | The haul to the dock | A stain on the water, a quarter of it, for 2 days |
| **Backfill**, into a dug cell no longer wanted | A dug cell; the haul | Nothing. The cell becomes fill (SPEC 5.3) |
| **A dump**, any hollow marked for it | The hollow's room | Nothing |

- **Spans.** Each roof cell (rock over an open cell) holds an open run under it up to its rock's span (SPEC 5.3). The **run** is the open width of the row beneath it, between supports: rock, a pillar, a prop, or a built wall. A roof whose run is wider than its span is **over-span**. Sand and fill (span 0) also run into any open cell beside them unless the face is lined.
- **Supports** (all *(tuning)*): a **pillar** of dressed stone (basalt or dike spoil stacked: no parts, a cell), a **prop** (1 part, a cell), a **wall** (1 part a cell; it also divides rooms), an **arch lining** (2 parts a roof cell; doubles that roof's span). So a 6-wide hall in ash needs one prop in its middle, or an arch.
- **Cave-ins.** An over-span roof creaks and drops dust for one game hour, then falls: each roof cell over the run drops as a cell of fill, and every cell above left over-span falls in turn. A collapse that reaches the surface leaves a **sinkhole**, a breach (SPEC 5.7). A body under a falling cell takes 20 harm and is pinned until dug out; a fixture under one is wrecked (repaired for half its parts). A blast or a heavy fall nearby cuts the hour to nothing (SPEC 10.7).
- **Blasting powder** (a keg from the catalogue, SPEC 13.5), set on a dig order and lit, clears up to 3×3 cells of any diggable rock at once and leaves them as spoil. It is a blast: every over-span roof within 5 cells falls at once, every body within 3 cells takes 30 harm, it is heard at every opening (SPEC 13.3), and if it reaches the surface or the sea it is a breach *(tuning)*.

## 6.2 Rooms
A dug hollow is a room once a build order names it and fits it. Most fixtures go only in their room (6.3). Least sizes in cells, w×h *(tuning)*.

| Room | For | Least size | Holds |
|---|---|---|---|
| **Lab** | The scientist's work | 6×2 | Splicing bench, workbench, sample freezer |
| **Test chamber** | Tests (SPEC 11.1) | 3×2, and as big as its largest subject | Instruments; its console and window in a wall it shares with the next room; a door |
| **Vat room** | Growing specimens (SPEC 9.6) | By its vats | Vats |
| **Cells** | One specimen each | Its box, one cell wider | A cell door or a containment field, a trough |
| **Pens** | Specimens together | Four times their boxes | A pen gate, troughs, and what their habitats ask (SPEC 8.4) |
| **Stores** | Keeping (6.6) | 3×2 | Cold store, parts racks, component cabinet |
| **Power room** | Power (6.4) | 3×3 | Its sources, the fuse board |
| **Smelter room** | Ore into parts | 3×3 | Smelter; a vent |
| **Sump** | The base's lowest point | 1×1 | Pumps |
| **Quarters** | The scientist (SPEC 7.6) | 4×2 | Bed, desk |
| **The dock** | The sea; the supply boat (SPEC 13.5) | A sea cave | Mooring, sea gate, wave turbine, fish trap, escape craft |
| **Hatch room** | The way up | 2×2 under a shaft | The hatch, a ladder or lift |
| **Bolt-hole** | The scientist's last hiding place (SPEC 16.6) | 2×2 | Hidden door, cot, air bottles; one door only |
| **Corridors and shafts** | Moving | 2 tall (3 for big bodies); shafts 1 wide | Lamps, doors, ladders, stairs, lifts |

## 6.3 Fixtures
Fitting a fixture takes as many hours of `build` work as it has parts. Power is a draw unless marked "gives"; stations, instruments, vats, the smelter, pumps, and lifts draw only while working. The supports (prop, pillar, wall, arch lining) are in 6.1. All *(tuning)*.

| Fixture | Where | Parts | kW | Does |
|---|---|---|---|---|
| **Splicing bench** (with the **sequencer**) | Lab | 12 | 1 | SPEC 9.6 |
| **Workbench** | Lab | 6 | 0.5 | SPEC 10.1 |
| **Device rack** | On the wall at the workbench | 2 | — | Six pegs *(tuning)*; a device not in use hangs on one, drawn as built, and keeps its peg (SPEC 7.4). Reached standing at the workbench *(the user's, 2026-12-12; the details provisional, Q74)* |
| **Test chamber console** | Beside the chamber | 6 | 0.5 | SPEC 11.1 |
| **Instruments** | Test chamber | SPEC 11.2 | SPEC 11.2 | Each turns a seen effect into a number (SPEC 11.2) |
| **Viewing window** | A chamber wall | 3 | — | Seen through both ways (SPEC 8.6); holds water; a strike or a hard blow breaks it |
| **Holding pen** | Beside the test chamber | 2 | — | Where specimens on the `test` job wait (SPEC 12.2), let into the chamber from the console (SPEC 11.1) |
| **Vat**: small / large / great | Vat room | 4 / 10 / 25 | 0.5 / 1.5 / 4 | Grows a body up to 5 / 150 / 800 kg (SPEC 9.6); lid held shut by power |
| **Rat rack** | Any | 2 | — | Twenty rats in one cell |
| **Cell door** / **pen gate** | Cells / pens | 3 / 2 | 0.2 / — | Locked by power, opens itself at the roster's times / bolted by hand, opened only by a body with hands |
| **Containment field** | Across a cell's or pen's open front | 8 | 1 | A humming curtain of the scientist's own design (not a device: nothing dealt). Nothing alive passes while powered; it drops in a blackout |
| **Trough** / **pool** / **heat lamp** | Pens, cells | 1 / 3 / 1 | — / — / 0.5 | Food; water to sit in (fresh or salt, piped); +10 °C |
| **Cold store** / **parts racks** / **component cabinet** / **sample freezer** | Stores (the freezer also the lab) | 6 / 2 / 3 / 5 | 1 / — / — / 0.5 | Hold 300 kg of biomass / 40 parts / 12 components / 24 samples |
| **Smelter** | Smelter room | 10 | 5 | A cell of ore into 4 parts in 3 hours; fumes |
| **Algae tank** | Any lit room | 6 | 1 | 3 kg of biomass a day |
| **Geothermal well** | Power room, over a bore to rock of 160 °C or more | 15 | gives | (foot °C − 60) ÷ 10 kW; needs a tap or sea pipe; steam |
| **Biomass burner** / **wave turbine** | Power room / a sea cave's mouth | 8 / 10 | gives 4 / gives 2 | Burns 1 kg of biomass an hour, smoke / steady |
| **Fuse board** | Power room | 2 | — | The order circuits are shed in (6.4; its look, SPEC 19.5) |
| **Pump** | The lowest cell | 4 | 1.5 | 6 cells of water an hour, out a pipe to the sea or the surface. With the power down, 2 an hour worked by hand, by a body that can work a fitting (SPEC 12.2, 12.5) |
| **Tap** | A pipe into fresh-wet rock | 3 | — | Fresh water for troughs, pools, and the geothermal well |
| **Vent** / **fan** | A shaft to the surface / a shaft or doorway | 2 / 3 | — / 0.5 | An opening; air (6.5) |
| **Lining** | A rock face | 1 a face | — | Stops seepage through it; holds sand and fill |
| **Sandbags** | Any open cell | Sand spoil | — | A wall that passes water slowly and stops bodies under 25 kg |
| **Ladder** / **stairs** | A shaft or wall / a rise | 1 a cell | — | Who can climb them is SPEC 8.3's |
| **Lift** / **great lift** | A shaft 1 / 3 wide | 8 / 20 | 2 / 5 while moving | A 1×2 / 3×3 cage |
| **Door** / **bulkhead door** / **great door** | In a wall (6.7) | 1 / 4 / 6 | — | 2 tall; burns, passes water slowly / watertight and fireproof / 3 tall |
| **Blast door** | In a wall | 10 | 0.5 | Held shut by power; a lever beside opens it; stops what doors don't (SPEC 16.4) |
| **Trapdoor** / **hatch** | Over a shaft / at its top on the surface | 1 / 3 | — | Bolted from below; the hatch is an opening |
| **Sea gate** | A sea cave's mouth | 12 | — | Bars: water passes, bodies don't |
| **Hidden door** / **air bottles** | Bolt-hole | 6 / 2 | — | Looks like rock / a day's air with every door shut |
| **Alarm lever** with its **IN CASE OF** card | A wall (6.7) | 2 | — | Rings bells on a wire: no power needed (SPEC 12.5) |
| **Guard post** / **intercom point** | A floor cell / a wall (6.7) | 1 / 2 | — / 0.1 | SPEC 16.2 / SPEC 7.5 |
| **Chalkboard**, **desk**, **bed**, **days-since-last-incident sign** | Quarters, or any wall | 1–2 each | — | SPEC 12.1, 7.3, 7.6; the sign counts whole days since the last incident |
| **Lamp** | A ceiling | 1 | 0.1 | Lights its room while powered (SPEC 16.2); work in a dark room takes twice as long |
| **Fire bucket** | A wall | 1 | — | A body with hands puts out a burning cell in 5 s at 1× |
| **Live trap** / **fish trap** | A surface habitat cell / the dock or reef | 2 / 3 | — | SPEC 9.2; the fish trap also gives 4 kg of biomass a day |
| **Mooring** (with **the launch**) / **escape craft** | The dock | 4 / 30 | — | The supply boat ties up; the launch carries outings (SPEC 14.1) / SPEC 4.6, 16.8 |

## 6.4 Power
- **Supply** is the sum of the sources running; **draw** is the sum of the fixtures on. Both in kW, now: nothing is stored *(the core's rule)*.
- When draw exceeds supply, the **fuse board** sheds circuits in the order the scientist set on it, last first, until it fits. The order is set in the morning from anywhere, and by day standing at the board (SPEC 4.2, 19.5) *(provisional)*. **A circuit is a room**, with everything in it that draws; the corridors and shafts together are one more, **the passages** (their lamps, lifts, fans, and blast doors). Until the order is set, a circuit holding something shut (cells, doors, fields, vats) goes last. With no board, or with every circuit shed, it is a **blackout** (SPEC 16.7). Sources fail too: a burner out of biomass, a turbine or well under water, a well whose water stops.
- **What power holds shut opens:** cell doors, blast doors, containment fields, the test chamber's door while a trial runs (SPEC 11.1), and vat lids (a vat hatches early, SPEC 9.6). A blackout's other effects: lamps go dark; fans stop, and pumps unless worked by hand (6.3); lifts stop where they are; the cold store and the freezer warm (biomass spoils at 10% a day; samples keep 2 days); the stations, instruments, and intercom go dead and the bench loses an unfinished splice. In a fight: SPEC 16.7.
- **What doesn't need power:** doors, bulkhead doors, pen gates, trapdoors, the hatch, the sea gate, the alarm bells, sandbags, ladders.

## 6.5 Water, air, and heat in the base
- **Water** comes by SPEC 5.4. Doors pass it at the slow rate; bulkhead doors, windows, and lining stop it; sandbags pass it slowly. A pump in the lowest cell of a flooded space lifts 6 cells an hour while powered. Salt water over a powered fixture for an hour wrecks it. A body under water holds its breath, then drowns (SPEC 8.3). Fresh seepage can be piped to a tap.
- **Air.** A vent shaft's own draught serves 400 kg of breathing bodies, 1,200 kg with a fan *(tuning)*. Rooms joined to a vent by open doorways share its air. A room cut off lasts a game hour a cell for each 100 kg breathing in it, then goes **stale**: work halves, wits fall 2, then 5 harm an hour. The burner, the smelter, and each burning cell breathe like 300 kg.
- **Smoke and fumes** follow the air to the vent that serves the room and leave there (6.9). A room with no draught fills with them: as stale air, sooner.
- **Heat.** A room is the average of its rock's temperature, plus its fixtures (burner +15, smelter +20, heat lamp +10, great vat +5), less 10 with a fan bringing in surface air, never below 25 °C that way. Over 100 °C, seepage comes as steam: 10 harm a minute to anything in it.
- **Fire** burns fuel: biomass, bedding, doors, desks, paper, specimens' straw. It starts from a device (SPEC 10.7), a test gone wrong (SPEC 11.8), a shock that touches fuel, or a burner or smelter run with its room stale. Each burning cell lights a fuel neighbour every 10 s at 1×, makes smoke, and needs air: a sealed room goes out when its air does. Water and fire buckets put it out. Rock does not burn.

## 6.6 Resources and stores
What is kept is where it is drawn: it burns, floods, and can be stolen where it stands. A delivery or loot lands at the dock or the hatch and is hauled in (SPEC 12.2).

| Resource | Comes from | Goes to | Kept in |
|---|---|---|---|
| **Power** | 6.4 | 6.4 | Never kept |
| **Biomass** | Fish trap, algae tank, bodies (SPEC 8.7), the boat (SPEC 13.5), outings (SPEC 14.4) | Food (SPEC 8.4), vats (SPEC 9.6), the burner | Cold store (1% a day spoils; elsewhere 10%) |
| **Parts** | The boat, outings, the smelter, a fixture taken down (half back) | Fixtures, supports, devices (SPEC 10.1) | Parts racks; more lies on the floor |
| **Components** | Outings, the boat (SPEC 13.5, 14.4) | Devices (SPEC 10.1) | Component cabinet |
| **Samples** | Animals (SPEC 9.2), outings | Splices, one each (SPEC 9.6) | Sample freezer; out of it, 2 days |
| **Money** | Outings (SPEC 14.4), ransom (SPEC 15.6), ore sold to the boat (SPEC 13.5) | The order form (SPEC 13.5) | The cash box in the desk |

## 6.7 Doors, posts, levers, and the intercom
- **Doors** go in a wall one cell thick (rock or built), at floor level, as tall as the passage. Trapdoors go over shafts. Each is open or shut; a body with hands, or the scientist, shuts or opens it standing at it. Which bodies fit through which door is SPEC 8.3's. **Ratings** (the strength in kg that forces one, SPEC 16.4) *(tuning)*: door and trapdoor 150; pen gate, cell door, great door, and hatch 400; bulkhead door, sea gate, and hidden door 800; blast door 2,000 while powered.
- **Guard posts** go on any floor cell with headroom for the guard, facing one way. What a guard there does is SPEC 16.2's.
- **Alarm levers** go on a wall beside a floor cell, at most one of each kind (intruders, containment, fire or flood) in a room, each with its IN CASE OF card (SPEC 12.5). Every bell in the base rings.
- **Intercom points** go on a wall. A specimen hears a call in any room with a point, if its hearing is 1+ and its wits 2+ (SPEC 12.6); the scientist calls from any point (SPEC 7.5). They need power. There is **one chalkboard** and **one sign**, on any wall the scientist can reach; moving either is a build order.

## 6.8 The starting base
Made with the island (SPEC 5.2 step 11) where the check guarantees it fits (SPEC 5.8). The rooms are placed by rule, not drawn: the lava tube nearest a sea cave, with rooms cut into the rock beside it where their spans hold. *(provisional; the starting stock is SPEC 4.5's)*
- **The tube** (a free room) is the lab at one end (splicing bench, workbench with the device rack on the wall at it, sample freezer, a rat rack), the quarters in its middle (bed, desk, chalkboard, the sign at 0), and the test chamber walled off at the other end (built wall, door, console and viewing window in the wall, the scale (SPEC 11.2)).
- **The passage** to the sea cave, dug in the scientist's first months, with a bulkhead door at the cave end.
- **The dock**: mooring and the launch, wave turbine, fish trap. No lamp.
- **Rooms beside the tube:** stores (cold store, parts racks, component cabinet); a vat room (one small vat, one large vat); a power room (biomass burner, fuse board); one pen (gate, trough).
- **Up:** a hatch shaft from the tube to the surface (ladder, hatch), and a vent shaft with one fan that also carries the burner's smoke. **Fittings:** an alarm lever of each kind in the lab; intercom points in the lab and the pen; a lamp in every room but the dock and the hatch room.
- **Power:** 6 kW supplied (burner 4, turbine 2). About 3 kW is always drawn (lamps, cold store, freezer, fan, intercom); a station worked and both vats growing take the rest.

## 6.9 Giveaways, worked out
Counted each day at the opening where each leaves the base, after the habitat's share (SPEC 5.7), and handed to SPEC 13.3.
- **Spoil:** cells dumped on the surface count 1 each while fresh (10 days), ½ while greening (to 30), then nothing. Dumped off the dock: ¼ for 2 days. Backfill and dumps: nothing.
- **Smoke**, by day only (06:00–18:00): source strength × hours: burner 3, smelter 4, geothermal steam 2, each burning cell 10. Counted at the vent its air leaves by.
- **Light**, by night only: each lamp-hour that reaches an opening counts 1. A lamp reaches an opening in its room or an open doorway away; a shaft with a fan or a bend stops it. Each burning cell counts 5; each glowing specimen (SPEC 8.2) seen at an opening counts 1. An outing leaving lights the dock for its hour.
- **The starting base** gives no spoil, 36 smoke a day (burner, 12 hours) halved to 18 if its vent comes up in jungle, and no light (the dock and the hatch room have no lamps). Digging a 4×3 room and dumping its spoil out of the hatch adds 12 spoil for ten days.
