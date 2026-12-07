# 8. The ship

## 8.1 Deck plans
- A ship is 1–3 **decks** of 1-metre tiles, bow up. Each deck has its own size and shape, placed in one coordinate frame shared by all the ship's decks, so a ladder or lift at (x, y) meets (x, y) on the next deck. Climbing one deck by ladder takes 3 s; a lift takes 6 s and carries cargo *(tuning)*.
- **Tiles:** outside, bulkhead, floor, door, hull hatch, ladder, lift; **catwalk** (floor in a tall space); **open** (a hole in this deck over a tall space below, which shows the deck beneath and can't be walked); **superstructure** (struts, sponsons, booms outside the hull; walked only on EVA).
- **The roof surface** is derived, never drawn by hand: wherever a deck has nothing over the hull of a deck below, its plan shows that deck's roof as outside plating, with any external fixtures on it. Roof and superstructure are walked only on EVA (M3); interior paths never use them, nor open tiles.
- **Ships are cramped and squat** (decided by the user): living spaces as small as their job allows; the hold and the drive take most of the room; machinery rooms are machines with walkways. Lopsided and lived-in, never a symmetric grid of identical rooms. The hold may be two decks high, under a gallery of catwalks and open tiles. The footprint suits the screen: roughly square, not long; a class whose shape asks for it may be up to two fifths longer than wide (the user, 2026-12-06: "you can also relax some of the length limitations"; a fifth before). The mood is the tramp-freighter genre's; no design of any specific ship (SPEC 3.2).
- **All decks are drawn at once** (SPEC 18.2). There is no deck switching.
- A plan is data in `src/content/ships/`: decks, rooms, fixtures, and the start tile. The approved drawings are in [ships.md](../ships.md); the ship builder (8.12) edits the files. Derelicts and stations (phase 2) use the same format.
- Doors can be shut, by someone standing at them, and hold back fire and air (M3; 8.8a in [08-ship-upkeep.md](08-ship-upkeep.md)).

## 8.2 Rooms and fixtures
Everything on the plan that isn't floor or bulkhead is a **fixture**: a console, a bunk, a stove, the drive, a radiator.
- **Shape:** any set of squares, not only rectangles. Each square either blocks walking or is part of the fixture but can be stood on (a seat, a locker, a bench).
- **Use spots:** where a person stands, sits, or lies to use it, each with a facing. A spot is beside the fixture or inside it (a berth in a bunk). Doing a job at a fixture (SPEC 9.3) means being on one of its spots.
- **Component:** a fixture may belong to a component (8.3). Work on the component is done at its fixtures. From M3 a fault names one fixture.
- **External:** an external fixture sits outside the hull, on superstructure, or on the roof. It is reached on EVA in flight or from the ground or a gantry in port (8.6).

Every ship has these; larger ships have more berths and more hold.

| Room | Fixtures |
|---|---|
| Bridge | Helm; sensors and comms console; breakers |
| Engine room | The engine board (gauges, main breakers), the reactor, the drive |
| Plant room | Scrubbers, water tanks, the air plant (life support) |
| Hold | Tie-downs, the cargo doors' controls, landing gear wells, hidden compartments (SPEC 13.7); under the gallery, crane controls |
| Mess | Stove, counter, cold store, the table |
| Quarters | One berth per person in beds and bunks, lockers; the captain's cabin has a desk (accounts, charts, the logbook) |
| Medbay | The cot, a cabinet |
| Workshop | The bench (from M3: make a used part out of salvaged ones), spares racks, tool chest |
| Suit room, airlock | Suit lockers; the lock controls; the docking collar outside |

**The hold's floor** (user, 2026-11-30: "the hold should show the cargo on the floor, in boxes or crates, and fill the space on the floor that is appropriate"). A hold is lanes and bays. The lanes, one tile wide, join its doorways, ladders, hull cargo doors, the use spots of what stands in it, and the start, grown from the first nearest-first and kept straight where they can be (`sim/deck.ts` `markBays`, when a plan is compiled). The rest of its floor is **bays**: cargo floor, never walked, so people keep to the lanes. What is in the open hold stands on the bays in the share its tons are of the class's hold: a full hold fills every bay, half fills half. It is packed as its good is (crates, cases, sacks, cartons, drums, barrels, ore bins, ingots, ice blocks, bales, pens), the rows farthest from the cargo doors filling first, a good to a band in the order it came aboard. It is drawn, not simulated: the sim knows tons, not where each crate stands. A hidden compartment's lots aren't seen. Under a gallery, it shows through the open tiles. *(Lane costs: a step 4, a turn 3.)* Big freight goes by the square and beasts by two (SPEC 18.1).

**Livestock** (2026-12-04, the user's playtest). Beasts aboard want feed and water once a day, given at the hold's tie-downs (else from the cargo hatch inside): 15 min and a minute a ton. They bawl for it at 18 h. Each day without, every lot of them is a day thinner, and from the third such day a tenth of a lot dies each day. A thin lot is worth 10% less a thin day (at most 60%): the consignee docks a haul's pay, and a market pays less. In port the stockyard's hands see to them. The fair rota feeds them each morning (SPEC 10.3). *(All tuning: `BEASTS` in `content/upkeep.ts`; `sim/beasts.ts`.)*

## 8.3 Components
Each has its fixtures on the plan (8.2), a **condition** 0–100, and an effect when it weakens. Seventeen, in four groups, plus hardpoints in phase 2. Since M3 all of them wear and fault; what each does as it weakens, and every number, is in [08-ship-upkeep.md](08-ship-upkeep.md) (sensors and cargo gear do nothing yet: M4).

| Group | Component | Fixtures | As it weakens |
|---|---|---|---|
| Drive and power | Drive | Drive (inside), drive bells | Slower, thirstier; faults strand the ship |
| | Reactor | Reactor | Brownouts: consoles and lights drop out, everything slows |
| | Power | Breakers, the engine board | Circuits trip; a room goes dark |
| | Cooling | Radiators | The reactor runs hot and must be throttled |
| | Fuel system | Tanks and their lines | Leaks; the tank holds less |
| Flight | Helm and autopilot | Helm | The autopilot wanders and adds time; the helm answers slowly |
| | Thrusters | Thruster blocks | Docking and landing take longer; manoeuvring is clumsy |
| | Lift engines | Lift engines | Landings are hard; a dead one keeps her off the ground |
| | Airframe | Wings, elevons | Rough entries; more wear on landing |
| | Heat shield | Nose cap, belly plating | Wears with each entry; failing, entry is refused or burns |
| | Landing gear | Gear wells | A hard landing damages it; dead, she can't land |
| Ship's systems | Life support | Scrubbers, water tanks, air plant | Air goes stale (fatigue, mood); dead, a clock starts |
| | Sensors | Sensor racks, masts and dishes | Contacts are seen later |
| | Comms | Console, mast, beacon | Hails garble; market reports and wires fail |
| | Docking collar | The collar on the airlock | Docking takes longer; a bad seal leaks |
| Hull and cargo | Hull | The whole ship | Leaks; breaches under stress |
| | Cargo gear | Derrick, crane controls, cargo hatches | Loading slows; cargo shifts and spoils |
| | Hardpoints and guns | | Phase 2 (SPEC 15.2) |

**Landing** (SPEC 5.4, M3): a port's approach decides what is used. A world with air: entry and landing (heat shield, airframe, lift engines, gear). Airless ground: a powered landing (lift engines, gear, thrusters). A station: docking (collar, thrusters).

## 8.4 Condition and wear
As built at M3: [08-ship-upkeep.md](08-ship-upkeep.md) (8.4a-8.11a).
| Band | Condition | |
|---|---|---|
| Good | 75–100 | Full performance |
| Worn | 50–74 | A little down; rare faults |
| Rough | 25–49 | Clearly down; faults likely |
| Failing | 1–24 | Barely works; faults often |
| Dead | 0 | Doesn't work |

- Wear comes from use: hours run, scaled by burn (SPEC 10.2), the class's upkeep factor, and anything that strains the part (a chase, a brownout, a bad part).
- Each component has a **ceiling**, the highest condition maintenance can reach. The ceiling falls slowly with age and jury-rigs and is restored only by a yard overhaul.
- **Who can see it:** anyone sees a component's band by looking at it. The exact number, the trend, and early **tells** need a mechanic on engine watch (SPEC 9.4). Tells also reach the player as sound (SPEC 18.5) and as crew remarks.

## 8.5 Faults
A fault is a specific thing wrong with a component (a weeping coolant line, a sticking valve, a dead relay). Its chance per hour rises as condition falls, rolled on the `faults` stream. A fault caught as a tell is a small job; one that arrives unannounced is an incident. An unfixed fault worsens on a timer: more wear, then shutdown, and for the drive and reactor, fire (SPEC 8.8).

## 8.6 Fixing things
All are tasks done at the component by one person (SPEC 9.2).

| Work | Needs | Result |
|---|---|---|
| **Maintain** | Time | Raises condition slowly, up to the ceiling |
| **Repair** | Time, spares, a Mechanics check | Clears a fault. The part's grade caps the condition it restores |
| **Jury-rig** | A little time, no spares | Clears a fault for a rolled number of hours, then it returns worse; lowers the ceiling |
| **Overhaul** | A yard, days, money | Restores the ceiling and condition |

**Spares** are generic units in three grades: new, used, salvaged. Better parts restore more and fault less. Cheaper parts are what a broke captain can afford.
- **Fetched first** (2026-12-04, the user's playtest): a repair or making good that fits a spare starts at the spares racks (the nearest with a spot): 10 s to take it down, then carried to the part (through the suit lockers if it is outside) and fitted from the stores' count; one already in hand of the grade goes straight there. Dropped for other work, the spare goes back on the rack. A jury-rig or a caught tell needs none; a ship with no racks fits it from the stores (`sim/tasks.ts` `withSpare`, `fetch`; `Person.carry`).
- **A suit worn is off its rack**: the suit lockers draw bare hooks for each suit out.

**Outside work** (decided by the user). An external fixture is worked on from outside:
- **In flight, on EVA:** a suit from the suit lockers, out through the airlock, along the hull, superstructure, and roof to the fixture. Slower and riskier than in port.
- **In port:** from a dock's gantry, or from the ground once landed.
- **The belly** (heat shield plating, gear, lift engines) is reached only landed or docked, never in flight.
- Risk, tethers, and times are M3 tuning.

## 8.7 Supplies
Four, each with a capacity by class: **fuel** (units), **rations** (person-days), **spares** (units by grade), and **medical stores** (packs: the medicine cabinet holds 6 on the Whippet, 10 on the Dray, 16 on the Bullock *(tuning)*; the user, 2026-12-01).
- **Medical stores:** she starts with 4 packs *(tuning)*; every dock office sells them at 40 a pack *(tuning)*. Each treatment (SPEC 11.5) uses a pack, whether it takes or not; with none aboard a treatment's chance is 30 lower *(tuning)*, a dressing and a hope.
- **Out of fuel:** the ship is adrift. The captain can call for help (a tow at a steep fee, or whoever else is listening) or wait for a passing ship. It is an event chain, not an ending.
- **Out of rations:** mood falls fast, then health.

**Where they are kept** (the user, 2026-11-30: "likewise show the fuel on the map, and the rations"). Each supply is drawn where it is kept, as the hold's cargo is (8.2), so the deck shows how she stands:
- **Fuel:** a sight glass along each tank, amber to the level of fuel over the tank, filling from the end nearest the hull (or aft), ticked in quarters, with a red mark at a day's cruise. Every tank shows the same level.
- **Rations:** food on the galley's counter and shelf (tins, jars, sacks), in its cold store under a frosted lid (packets, greens), and on a stores room's racks (cartons, sacks, tins), in the share of the slots the rations are of the stores. The stores racks empty first, then the cold store, the galley's tins last. The Whippet's galley has a pantry shelf for it.
- **Spares:** boxes on the other racks, best grade first: new (steel blue, a white tag), used (dented khaki, a pale tag), salvaged (rust, patched). The Whippet keeps hers on a rack in the hold.
- **Medical stores:** bottles, rolls, and red-crossed kits on the medicine cabinet's open shelf, six places drawn as the share of the cabinet's room. The Whippet's cabinet is on the wall of her head.
- **Read at a glance** (the user, 2026-12-01: "I don't see food in the galley or spares in the workshop"). Each thing is drawn large for its slot, in bright colours on a dark ground, and the counter holds two rows. The share stays true (the Dray starts with an eighth of her stores, so a few tins), and hovering a fitting that holds rations or spares says what is aboard.
- Drawn only: the sim counts units, not where each tin stands. What a fitting holds follows from its kind and its room (racks in a stores room hold rations). *Phase 2 (the user): supplies kept somewhere for real, so a galley fire burns the rations, a vented stores room spoils them, and the cook fetches from the stores.*

## 8.8 Hazards (M3)
- **Fire** starts from a fault or damage, spreads tile to tile through open doors, harms people and components in it, and is fought with an extinguisher (a task) or by sealing the room and venting it.
- **Vacuum:** a breached or vented room has no air; people in it are harmed by the second. Sealed doors hold it back.
- Any hazard forces action pace (SPEC 4.3).

## 8.9 Classes
Three in phase 1. Names are proposals (Q12); all numbers *(tuning)*.

| | Whippet (courier) | Dray (hauler) | Bullock (bulk freighter) |
|---|---|---|---|
| Decks / footprint (with superstructure) | 1 / 21 × 23 m | 2 / 25 × 27 m | 3 / 27 × 29 m |
| Berths | 3 | 6 | 9 |
| Hold | 20 t | 60 t | 160 t |
| Cruise speed | 1.4 | 1.0 | 0.7 |
| Fuel a day at cruise / tank | 6 / 90 | 10 / 160 | 18 / 520 (doubled 2026-12-04, the user: the big hauler reaches furthest) |
| Upkeep factor (wear) | 0.8 | 1.0 | 1.4 |
| Seen from | Close | Middling | Far off |
| Hidden space, at most | 2 t | 6 t | 10 t |
| Hardpoints (phase 2) | 1 | 2 | 3 |
| Price new | 70,000 | 120,000 | 210,000 |

The run starts in a Dray. The others arrive at M3, through yards. More classes come in phase 2 (M9). Every individual ship is a particular hull with a past (SPEC 8.11).

### 8.9.1 Seven more classes (design pass 2026-12-06, the user: "more ship designs: commercial, patrol, military, government"; "follow your recommendations, add the tug too")
Each is a full deck plan, checked as the first three are (8.12). **Every class has a silhouette of its own** (the user, 2026-12-06: "the ships should look different from each other"): a hull is told from the others by her outline from above, before any room is read, so a new plan changes where the sections, the tanks, the wings, and the radiators sit, not only the sizes. Names are proposals in the same family (Q12); every number *(tuning)*, provisional until its plan is drawn.

| Class | Kind | What she is | Decks | Hold | Berths | Speed |
|---|---|---|---|---|---|---|
| **Sumpter** | commercial | The hauler between Dray and Bullock, the common long-lane hull. *Drawn 2026-12-06 (two hulls and a neck: the house forward, saddle tanks on the neck, the hold and the engines aft; `docs/ships.md`).* | 2 | 100 t | 7 | 0.85 |
| **Hackney** | commercial | A passenger packet: cabins, a mail room, a small hold. *Drawn 2026-12-06 (twin hulls side by side, the passengers' to port and the freight's to starboard, joined by the bridge deck above and the engines astern; `docs/ships.md`).* | 2 | 25 t | 14 | 1.2 |
| **Tun** | commercial | A tanker: fuel and ice in tanks, the hull that feeds way stations. *Drawn 2026-12-06 (no hold to walk: six casks hung on a spine, a pump room, the house aft; `docs/ships.md`).* | 2 | 120 t, liquids only | 5 | 0.7 |
| **Mule** | commercial | A tug and yard tender: a small hold and a big drive; the tow that comes for a hull adrift (8.8). *Drawn 2026-12-06 (a yoke, wider than long: the hull in the middle, a drive on an arm either side, the winch and the hitch astern between them; `docs/ships.md`).* | 1 | 8 t | 4 | 1.0 |
| **Cutter** | patrol | The hull that chases her (10.7): fast, a brig, a boarding lock. *Drawn 2026-12-06 (an arrowhead: the hull widens in four steps from the bridge at the point to two drives across the stern; `docs/ships.md`).* | 1 | 10 t | 8 | 1.6 |
| **Mastiff** | military | A gunboat for blockades and convoys (6.9.8): armoured, a magazine, hardpoints. *Drawn 2026-12-06 (a lozenge, widest amidships, her hull two bulkheads thick; four empty mounts, fore, aft, and on each beam; `docs/ships.md`).* | 2 | 15 t | 12 | 1.1 |
| **Palfrey** | government | A dispatch boat and official yacht: a stateroom, the government's own mail. *Drawn 2026-12-06 (a teardrop, widest at the shoulders behind a round bow and narrowing to one bell; the stateroom has the bow, the bridge is behind it; `docs/ships.md`).* | 1 | 12 t | 6 | 1.5 |

- **The history builds them for causes** (5.2.2): a yard builds what its port's trade asked for (tonnage on long lanes a Sumpter or a Bullock, people moving a Hackney, fuel short or a way station to feed a Tun, hulls lost adrift a Mule); a government builds cutters by its navy and its smuggling, Mastiffs in a war or under threat, and keeps a Palfrey at its capital.
- **The commercial four are built so** (item 7, 2026-12-06; `sim/sector/ships.ts` `classAsked`, numbers in `content/sector.ts` `SHIPS`, all *(tuning)*). When a port orders a merchant hull the class is drawn by weight, and a class that is there for a cause cites it in the chronicle's entry beside the yard's:

  | Class | Weight | Asked for where | The cause cited |
  |---|---|---|---|
  | Dray | 40 | Always | The port's own (a company, a boom, its newest works) |
  | Whippet | 24 | Always | The same |
  | Bullock | 10, or 16 on a long lane | Always; more where a charted lane of 15 days or more leaves the port's system | That lane's charting |
  | Sumpter | 26 | Only on such a lane | That lane's charting |
  | Tun | 18 | A refinery or an ice works anywhere in the port's system (the works are small places that order no ships), or the port is a depot; and no Tun afloat there | The works' founding, or the depot's |
  | Hackney | 16 | The place is crowded, or is a living government's capital; and no Hackney afloat there | The crowding, or the government's founding |
  | Mule | 40 | A hull was lost by accident in the yard's system or one lane from it in the last 12 years, and the yard has no Mule | That loss. She lies at her yard, not the port that ordered |

  Measured over 20 sectors, hulls of note afloat a sector: Dray 9.7, Whippet 5.3, Sumpter 3.2, Tun 2.4, Mule 2.4, Hackney 2.3, Bullock 2.2 (before, with three classes: Dray 11.7, Whippet 7.3, Bullock 6.0).
- **The government's three are built so** (item 11, 2026-12-07; `sim/sector/ships.ts` `navyYear`, `surplus`; numbers in `content/sector.ts` `SHIPS.navy`, all *(tuning)*). Each launch cites its cause beside the yard's:

  | Class | Built when | The cause cited | How many |
  |---|---|---|---|
  | Cutter | The government is at war, has none, or has had smuggling in its space in the last 6 years; one year in 3 | The war, the smuggling, or its own founding | One, and one for each 40 of its navy |
  | Mastiff | It is at war, or stands at -25 or worse with a living neighbour; one year in 4 | The war, or the latest thing between them | One for each 30 of its navy, at most 2 |
  | Palfrey | It is 8 years old and has none; one year in 5. She lies at the capital | Whoever holds office (the entry that put them there) | One |

  **Struck off as surplus** (never in a war, and only when a lender within 2 lanes has room on its lot and the money: it buys her where she lies, a *bought* entry citing the striking off): within 2 years of a war's end, a Mastiff or a cutter beyond its last, one year in 2 (*the peace*); in debt, the same and its Palfrey, one year in 5 (*the debt*); any hull of 30 years, one year in 10 (*her years*). **A lender keeps one of a government's kind at most** ("few masters ask for them"), and one it lets go that no other lot takes is broken up: a private master has one only from a government that fell or a lender that failed. Her guns are landed in the entry's words; nothing in the sim carries guns yet.

  Measured over 20 sectors, afloat a sector: cutters 5.9 a government's, 0.85 on lots, 0.3 a master's (before: 3.5, 0, 0.15); Mastiffs 3.7, 0.55, 0.15; Palfreys 2.8, 0.45, 0.25, for 3 living governments. Struck off over a sector's history: 1.25 for a peace, 0.3 for a debt, 7.2 for their years (most of those broken up at 50). **A lender offers a cutter in 65% of sectors, a Mastiff in 40%, a Palfrey in 45%.** The trade classes' offers moved within their noise (Whippet 70% → 80%, Bullock 80 → 75, Sumpter 55 → 75, Hackney 60 → 55, Tun 65 → 60, Mule 75 → 65); a lot holds 12.0 hulls a sector, where it held 11.45.
- **The fleet carries by class** (6.9.1): a Tun only fuel and ice, a Hackney the fares and the mail first, a Mule tows.
- **A Tun's hold takes only fuel and ice, hers too** (`ClassData.carries`, `sim/course.ts` `holdTakes`): the market, the job board, a fence, a creditor's job, an event's cargo, a wreck's, and the first job each leave out what her casks can't hold (*tanks only*), and she takes no mail sacks. Her casks show how full she is, each with a sight glass, filling one after another (`render/supplies.ts`).
- **On the form** (4.5): all seven trade classes and the government's three (item 11; *provisional*: open from the first run, Q84), each *if a lender has one*: the sector isn't made until she signs, so where no lender holds a hull of the class she asked for, the lender offers the Dray (as built for the Whippet and the Bullock; nothing yet says so, KNOWN.md). *Provisional:* the four new ones are open from the first run; the Bullock stays behind its unlock (16.2). The hull's price on the form is her class's (8.10, since the ship trade; Q77).
- **She may own any of them.** The commercial four are on lenders' lots as the first three are (8.11; built, item 7: `Sector.others` holds one of each class a lender can offer, found as the Dray's is, and those hulls stay out of the fleet). A cutter, a Mastiff, or a Palfrey comes to a lot as **surplus**: decommissioned by its government for a cause in the chronicle (a peace, a debt, her years), guns and magazine stripped, the hardpoints empty until M6. *Built (item 11):* `Sector.others` holds one of each a lender can offer (`OWN_CLASSES` in `content/ships/classes.ts`: the seven trade classes and `GOV_CLASSES`), the bill of sale says she was struck off (`Start.how` `'surplus'`), and the run starts in her as in any other. **Such a hull is remembered** (`sim/contacts.ts` `oldNavy`; *provisional, Q82*): cover (5.10.5) does not hide her from the patrols of the government that struck her off, and one that makes her out says so in the log, with the name she had on its lists and the year it let her go. A government that has fallen remembers nothing.
- **Pirates have no class of their own:** a band flies what it took (6.9.7). *Built (item 11; `raiderHull`; provisional, Q83):* its raiders come in the fastest hull it holds that can run a freighter down (faster than a Dray on the scope: a Whippet, a Hackney, a cutter, a Palfrey), of the chronicle's ships that are its own and the fleet's hulls it has taken in play, and the scope names her and says who took her; holding none such, a boat of its own as before (a Whippet's speed). A Bullock or a Sumpter it took is never its raider. Over 20 sectors 5 of 16 living bands hold a hull of note, and one of them a fast one.
- **The colony ship** stays a name in the chronicle until derelicts (M7): she is too big for 8.1's screen rule.
- **A ship alongside is drawn from her class's plan** (built, item 11; `render/berth.ts` `shipAlongside`): every square any of her decks shows, from above at our own scale, her collar turned to ours and the tube between, her upper works lighter, her outline in her colours (a patrol's pale with the law's blue, a band's dark with red). At the view's usual fit only her near side is in it (KNOWN.md, Q85).
- **Patrols come in their navy's hulls** (built, item 11; `patrolHull`, 10.7): a government's patrol is one of its ships of note where it has any, named on the scope: a cutter on any beat, a Mastiff in a system its war is fought over (the blockade's, or the place the war is for), with 6 officers of Fighting 3 where a cutter has 4 of 2 *(tuning, `PATROL`)*; a cutter the chronicle never named where it has none of note. **A capital's Palfrey** passes on the scope in its capital's system, about its government's business, as the fleet's hulls pass.

## 8.10 Yards
A yard repairs and overhauls, sells spares of all grades, fits **hidden compartments** (a grade 1–3 and a size, SPEC 13.7), and buys and sells ships. Changing ship trades in the old one against the price and moves the mortgage to the new one. Ships for sale are used hulls with pasts of their own; a new one costs the full price and has none.

**The ship trade** (item 14, 2026-12-07; the user, 2026-12-06, answering Q30: built with the new classes. The rules below were taken while building and wait on the user: Q95-Q100; every number *(tuning)*).
- **One captain, one ship.** Buying is always a trade of the hull she has; she is never without one, and never has two.
- **The hulls lying for sale** are the sector's own hulls on its lenders' lots (8.11), as they stand today. The board is in the port's papers wherever a lot lies or a yard stands: the hulls lying here, and those on lots within 2 lanes as *lying at* another port, to be seen and bought there. **A hull is bought where she lies**: nothing is brought round, nothing held on deposit.
- **Her survey sheet:** her outline, the yard and year that built her, how she came to the lender, the surveyor's word on her parts, her numbers beside the captain's present hull's, the asking price. A buyer is told what a start's bill of sale tells, no more (quirks and what was left aboard are found later).
- **A used hull's price** (Q77's recommended answer, taken): the book price is five sixths of her class's price new, to the nearest 500 (a Dray 100,000, a Whippet 58,500, a Bullock 175,000). A hull of 20 to 45 years lies at book; any other at her survey, 1% of book for each point her parts' mean condition stands from 72, to the nearest 500, between 60% and 130% (8.11's rule for the Dray, by class). **The form's mortgage is on that price whichever class she signs for.**
- **What hers fetches:** her worth is her survey, always. The lender whose hull she takes pays **80% of the lower of her worth and her class's book price, and never more than the price on her own bill of sale** (what the captain signed for at the start, or gave for her); she fills the slot she frees on its lot. So work on her never raises what she fetches above what was paid for her, and neglect lowers it: no round of buying, yard work, and selling back ends with more than it began (as first written, 80% of her worth alone, an old Mastiff bought low and overhauled made about 26,000). One that lender may not keep by the history's rules (a second of a government's kind, a hull over 50 years) goes on the buyer's own account at **50%**, under the same cap, and on where the history sends such a hull.
- **She lies on that lot as she was sold:** her parts and ceilings, quirks, scars, her own plan with any refit (Q89, for a hull sold on), her compartments, what was aboard and not found; a chronicle entry for the sale, the run's account of her added to her history. She can be bought back at her asking price.
- **The bill of sale** is the form: A what she gives, B what she takes, C the reckoning, and what stops it in red. Signed, it is one act: money, mortgage, hulls; she is held 12 hours for the handover.
- **The mortgage moves:** new principal = what she owes + the price − what hers fetches − cash down. The lender carries no more on the new hull than the start's terms would put on a hull of her price (the price; half under Open Sky; half as much again on a crushing mortgage): the rest is cash, required. Below nothing, the mortgage is paid off by the trade and the rest is hers in cash, and a mortgage cleared so is cleared (4.6). The rate stays hers; the minimum is the terms' flat sum as before (never more than is owed). **With nothing owed on her a trade is cash only:** the lender does not lend again, so there is no second mortgage and no second win. The papers cost 300 marks. **The lender refuses** with a payment missed, a lien or an impound on her, or another creditor's claim on the ship in default; a claim in good standing follows her.
- **Goes across:** everyone aboard, the cargo (what was behind the panels comes out into the open hold), sacks, contracts, fuel, rations, spares, medical packs, gear, cash. Supplies beyond what the new hull holds are sold at the port's price where it buys them, else at half.
- **Stops it:** more people than she berths; more cargo than her hold, or cargo she can't carry (a Tun); cash short; the lender's refusals; yard work in hand; anything waiting on the captain.
- **Selling up:** *Sell her and go ashore* is the same bill with nothing taken: a lender within 2 lanes short of its lot takes her at 80%, else the yard at 50%; every debt is paid out of it or it is refused; the hands are paid off; the run ends (4.6, *Sold up*). It earns none of the unlocks for a ship paid off (16.2).
- **As built** (item 14, 2026-12-07; `sim/lots.ts`, `sim/shipTrade.ts`, numbers in `content/shipTrade.ts` `SHIP_TRADE` and `content/sector.ts` `USED_BOOK`; FEATURES §164, §165). Book prices: Whippet 58,500, Mule 91,500, Dray 100,000, Hackney and Palfrey 125,000, Sumpter 133,500, Tun 141,500, cutter 150,000, Bullock 175,000, Mastiff 216,500; a month's interest is under the flat minimum on every class and terms (nearest: a crushing Mastiff at the survey's ceiling, 4,215 against 4,500). The board is on the Yard tab (the chandler's where there is no yard: 3 of 238 lot hulls in 20 sectors lie at such a port); days to a hull lying elsewhere are at a Dray's cruise. The papers' 300 is charged only where a mortgage is moved or cleared. The commands are `buyShip` (the hull, and the cash down beyond what is required) and `sellUp`. The lots change in play each year (month 10) and the board follows; **the hull she sold is not held for her** and may be sold on. A hull that goes to a master keeps only her drawing and seams; one broken up keeps nothing. Lenders' purses don't move with a trade (they are on the history's scale).
  - **Selling up is also refused** with cargo, sacks, or an open contract aboard (a hull is sold empty), while the port holds her for fines, where no board is up, and where nobody will take her (no lender in reach with room, no yard). Her cash counts with what she fetches toward what is owed. A missed payment or a lien doesn't stop it: the sale pays them. The file is stamped SETTLED BY SALE; the hands are signed off at the port with honest letters.
  - **Unlocks:** a mortgage paid by payments or cleared by a trade earns the paid-off unlocks even if she is sold after; the sale alone earns none.
  - **Her drawing is kept** (Q89, both halves): a hull sold keeps her whole record as sold (about 3 KB, 14 KB with a refitted plan); a refitted hull still hers when the run ends has her drawing carried in the register (about 10.7 KB) and written to the sector's record when it is rolled on. Years on, every record keeps only the drawing and seams: her wear is the history's again.
  - **Seen while building:** on the usual terms no bill can be signed on the first day (she owes her whole price and fetches four fifths of it: about 21,600 short on a Dray), so the scenes that sign are on Open Sky (Q96).
- **Not built:** a new hull to order (the full price, no past: it wants a yard's order book and a wait, Q95); renaming; a refit priced into her worth (Q98). **The bots at the board** are built (item 15; 17.7, FEATURES §168).

## 8.11 The ship's history
The captain's ship had a life before the captain. It is one of the ships the history simulation followed (SPEC 5.2.2): built at a named yard in a known year, with every owner, captain, name, voyage, accident, and refit on record in the chronicle.

| Her past gives | In play |
|---|---|
| **How she came to the lender** | Repossessed, auctioned, inherited, surrendered. Her last captain and crew are people in the sector and may want a word, or the ship |
| **Quirks** | Each component's starting condition, ceiling, and one or two quirks come from what happened to it: a drive salvaged from another class runs fast and hot; a reactor that once burned never quite trusts its relays. A quirk changes a number or a fault's odds (SPEC 8.4, 8.5) |
| **Marks** | Patches, scars, and painted-over names are drawn where the events happened (SPEC 18.1) |
| **Things left aboard** | Found during maintenance and events: a forgotten compartment, a stash, pages of an old log, a name scratched over a berth |
| **A reputation** | Ports and authorities may remember the hull under an old name: an open charge, a debt, a welcome, a superstition among hands who won't sign on a ship that has been renamed twice |
| **Old hands** | People who served on her know her quirks from the first day and have stories about her |

- **The hull the lender offers** (the user, 2026-12-05: "offer a hull of 20 to 45 years where it has one. otherwise, we should look at the asking price from the lender. based on the condition of the ship we should change the price, up or down"). Of the hulls of her class in a lender's hands at its port, it offers one of 20 to 45 years where it has one (mostly worn, a few parts good, seldom a rough one), the one most lately come to it, at the price on its books (100,000 for a Dray; by her class since the ship trade, 8.10: five sixths of the price new). With none of those years it offers what it has, priced by her survey: 1% of the book (1,000 marks on a Dray) for each point her parts' mean condition stands above or below 72 (what a hull of the usual years surveys at), to the nearest 500, never under 60% or over 130% of the price *(tuning; `START_HULL`, `USED_BOOK`)*. The price is the mortgage's principal (Open Sky's half and a crushing mortgage's half as much again follow it), and the bill of sale says when she was priced up or down. Her parts are still her history's (her years, her owners, her damage and refits); nothing is dealt.
- **A lender's lot** (the user, 2026-12-05: "lenders should hold several hulls"). A lender keeps a lot of 3 hulls: it sells on only what it holds beyond them (and any hull over 50 years), and a hull sold within 2 lanes of a lender short of its lot goes to it when it has 100 over her price, with a *bought* entry in the chronicle and on the bill of sale *(tuning; `ORGS.lenderLot`, `lotReach`, `lotPurse`, `lotOldest`)*. Hulls on a lot carry nothing: they are outside the yards' merchant limit and the fleet (SPEC 6.9.1). Over 60 sectors the start's lender holds 2 or 3 hulls in 47 and 1 in 2 (it held 1 in 22), and offers one of 20 to 45 years in 55 (was 24).
- **The logbook** in the captain's cabin holds what the captain knows of her past. It starts with the bill of sale and the lender's summary, and fills in as things are found and people talk.
- The captain's background says how the two met (SPEC 11.4): the purser kept her books once; the mechanic has fixed that drive before.
- Her history continues: the run's own log is added to it, and a later captain in the same sector may find her (SPEC 16.3).
- Phase: the history and the logbook arrive with the sector (M1a); quirks, marks, and finds with upkeep (M3); her reputation with law (M4).

## 8.12 The ship builder
One editor with two uses. The editor's model and its checks are pure code in `sim/` and tested in Node. Its screen is in `ui/builder/` and draws the plan with the game's own `render/` code, so a plan looks the same in the editor as in play.

- **Dev tool (M1s).** `builder.html`, served by the dev server only and left out of the production build. It works on a deck plan (SPEC 8.1):
  - **Decks:** add, remove, resize, and offset them.
  - **Tiles:** paint them.
  - **Rooms:** draw them.
  - **Fixtures:** place them. That means picking a kind, marking the squares it blocks (any shape), setting its use spots, tying it to a component, and marking it external.
  - **The start tile:** set it.

  The roof surface over lower decks is derived and shown. The same checks the tests run are shown live on the plan, as listed after this list. It loads and saves `src/content/ships/<id>.ts` through a dev-server endpoint, and has undo and redo. The data file is the source of truth: hand edits stay possible, and the editor reads them back.
- **In-game refit (design pass 2026-12-06, the user: "refits in port: add, replace, and rearrange systems and walls").** The same editor at a yard, limited to the ship's hull.
  - **The plan is her own.** It lives in the save, starting as her class's plan (until then a plan is code, shared by every hull of a class).
  - **Her numbers come from her plan**: the hold from its bay tiles, berths from the places to sleep in her bunks and beds, the tank from her tiles of tank, stores from her tiles of racks, shelves, and cold store. Each is her class's number (8.9's table says what the plan as drawn carries) in proportion to what her own plan has of it, so a hull as drawn has her class's numbers exactly, and a bunk taken out is two berths fewer. The class keeps the outline, the speed, the fuel she burns, and the upkeep. *Built 2026-12-06 (`sim/plans.ts` `planOf`, `setPlan`, `measure`, `statsOf`; schema 26); hidden space is still the compartments a yard fits (13.7), and the spares' racks and the medicine cabinet still go by class.*
  - **The drawing table.** At a yard her plan is a paper drawing she pencils on: a fixture moved, added, or taken out; an interior wall or door put up or taken down; a room changed. Each change is a line on the yard's estimate, priced, with its days; the checks below show in red pencil; signed, she is held in the yard for the days, as an overhaul holds her.
  - **Fixed by the class:** the outline, the decks, the superstructure, and the external mounts.
  - **What the player changes:** interior walls and doors, rooms, and fixtures. They can also swap parts and add hidden compartments (SPEC 13.7).
  - **Cost:** every change has a price and yard time.
  - **Commands:** a refit is a command, so saves and replays carry it.
  - **Rules:** the same checks decide what is allowed, plus a refit's own rules: berths at least the crew, life support and the drive reachable.
  - **History:** a refit is recorded in the ship's history (SPEC 8.11) and can leave marks.

  **The refit in the sim, as built** (item 12, 2026-12-07; `sim/refit.ts`, numbers in `content/refit.ts`, all *(tuning)* and provisional: Q86-Q89). The drawing table (item 13, as built below) is the screen over it.
  - **A refit is a list of changes** (`RefitChange`, the command `refit`), drawn in order on a copy of her plan: an inside tile made bulkhead, floor, or door; a fitting moved (and turned by quarter turns), taken out, or fitted new from the yard's patterns; a room drawn or redrawn by its id, or struck out.
  - **What the yard won't draw** (left out of the drawing and listed in red, `refit.*`):

    | Fixed | Rule |
    |---|---|
    | The skin: every hull tile within 1 tile of the outside on its deck (a Mastiff's armour: 2) | `skin` |
    | Ladders, lifts, hull hatches, catwalks, and the open tiles of a tall space | `fixedTile` |
    | Outside fittings, and the ones that go through the hull: the drive, the lock, hatches, the cargo hatch, gear wells | `fixedFixture` |
    | A system (any fitting of a component) taken out, or one fitted new: systems are only moved (Q86) | `system`, `noPattern` |
    | The airlock's room | `fixedRoom` |
    | Anything off the plan's frame | `off` |
  - **The red pencil** is those, the plan checks below, and the refit's own rules against what she carries now: berths for everyone aboard and her fares (and a bunk or bed for each hand), a bed for the captain, a hold that takes her cargo and sacks, stores that take her rations. Life support and the drive within reach is the plan checks' own (every use spot reached).
  - **The estimate prices what differs** between the plan she has and the plan drawn, not the list: a wall pencilled in and rubbed out costs nothing. One line each:

    | Line | Marks | Hours |
    |---|---|---|
    | Survey and drawings, once | 200 | 8 |
    | Bulkhead cut out, a tile | 80 | 4 |
    | Bulkhead put up, a tile | 60 | 3 |
    | Door hung / taken off | 140 / 40 | 4 / 2 |
    | Room drawn, redrawn, or struck out | 120 | 4 |
    | A fitting new (`FIT`: a locker 60 and 1 h, a bunk 180 and 4 h, a cold store 380 and 6 h, suit lockers 420 and 4 h) | its price | its hours |
    | A fitting moved (a system too: the helm 900 and 16 h new, the reactor 2,400 and 40 h) | 40% | 40% |
    | A fitting taken out | 20% | 20% |
  - **Fitted new:** furnishings only, as the yard makes them (`PATTERNS`): bed, bunk, desk, locker, shelf, head, cot, medicine cabinet, counter, stove, table, cold store, bench, racks, tool chest, suit lockers, tie-downs.
  - **Signed** (ashore at a yard, nothing urgent, nothing in red, the cash in hand: no advance is offered for it, Q87): paid from upkeep, her plan changed at once, and she is held for the hours on top of any yard work under way (`yardUntil`).
  - **The save is settled onto the new plan:** anyone not at a station the yard left alone is stood down, on the nearest floor if theirs is gone; a hand whose berth went takes a free one, one whose post went a post by their best skill; shut doors that are no longer doors go; the air is full in every room if the rooms changed; a weeping seam whose floor went moves to the nearest skin that has some.
  - **Her history:** an entry in the chronicle (*altered*: the yard, the captain, her hold and berths after), citing the captain's signing, with nothing rolled. **Marks:** a tile where a bulkhead was cut out keeps the weld's line in the deck (`ship.seams`, drawn) until a bulkhead stands there again. **Finds:** what was left behind a fitting the yard shifts comes out in its hands (8.11), and a stash is handed over.
  - **Not yet** (KNOWN.md): her plan is in the save, not in the sector's record of her, so a later captain finds her as her class was drawn (Q89); the spares' racks and the medicine cabinet still count by class.

  **The drawing table, as built** (item 13, 2026-12-07; `ui/table/`, the pencil's model `sim/drawing.ts`, words `content/text/table.ts`; provisional: Q90-Q94).
  - **The way up:** a line and a button on the yard's work sheet (the Yard tab), at a yard only, never shut. Nobody walks anywhere on the deck for it (Q93).
  - **The sheet:** a dark blueprint with the game's own deck render on it and the marks in pale pencil (Q90). She is drawn clean, as the builder draws a ship: her name, no wear, no cargo, the racks stocked (Q91). The skin the yard won't touch is hatched; what differs from her plan is pencilled, where a fitting stood is dashed and struck; what is wrong is ringed in red.
  - **Three pencils:** *Bulkheads* (put up, cut out, or hang a door, drawn along the deck; a stroke is one step), *Fittings* (drag to move, turn, take out; the yard's patterns with their prices to fit new), *Rooms* (drag a box to draw one, click to choose, a kind to redraw it as, strike out). Undo, redo, rub it all out.
  - **Refused at the pencil** (Q94): a step the yard won't draw is not drawn, and its reason is said under the pencils; a tile in a stroke is left out alone. So the list never holds what the yard won't draw, and the red pencil is only the plan checks and the refit's own rules.
  - **The estimate:** the priced lines and the total, the hours and when she comes out, cash in hand, her hold, berths, stores, and tank as she is and as drawn, the red pencil (a line clicked finds its place on the sheet), *Sign for it* (shut with the reason why), *Put the pencil down*. The plan checks are said in the yard's words where it has them (`table.red.*`), the builder's otherwise. A ring about the whole ship (berths, a bed, the hold, stores) sits on the plan's start tile.
  - **Signing** is the command `refit` with the pencilled list: the table adds no state and no command of its own.
  - **The list is the screen's** (Q92): kept while she lies at that yard with that plan, not in the save, lost on a reload.
  - **Keys:** 1 2 3 the pencils, R turn, Delete or Backspace take out or strike out, Ctrl/Cmd+Z and Shift+Ctrl/Cmd+Z, Escape; the game hears none of them while the table is open.

The live checks (`sim/plan.ts`):
- the hull is sealed (nothing walkable or open touches the outside);
- ladders and lifts meet between decks;
- no fixture sits on a wall, door, or ladder; inside fixtures stand on floor or catwalk, outside ones off the hull;
- no two fixtures overlap, and no two share an id;
- the start can be stood on, and every walkable tile and every inside use spot can be reached from it;
- external fixtures sit on or touch the hull, superstructure, or the roof, or another external fixture that does (a thruster on a wingtip);
- superstructure is joined to the hull or the roof;
- every component has its fixtures.
