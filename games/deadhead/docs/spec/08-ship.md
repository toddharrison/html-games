# 8. The ship

## 8.1 Deck plans
- A ship is 1–3 **decks**, each a grid of 1-metre tiles: floor, bulkhead, door, ladder, lift. Ladders and lifts join the same tile on adjacent decks. Climbing one deck by ladder takes 3 s; a lift takes 6 s and carries cargo *(tuning)*.
- **All decks are drawn at once**, side by side (SPEC 18.2). There is no deck switching.
- A plan is data in `src/content/`: tiles, rooms, stations, and where each component sits. Multi-deck plans are supported from M0. Derelicts and stations (phase 2) use the same format.
- Doors can be shut and, from M3, sealed against fire and vacuum.

## 8.2 Rooms and stations
A **station** is a tile where a job is done (SPEC 9.3). Every ship has these; larger ships have more berths and more hold.

| Room | Stations |
|---|---|
| Bridge | Helm; sensors and comms console |
| Engine room | Engine console; the drive and reactor to work on |
| Hold | Cargo tie-downs, the hatch, hidden compartments (SPEC 13.7) |
| Galley | The stove |
| Quarters | One berth per person; the captain's cabin has a desk (accounts, charts) |
| Medbay | The cot |
| Workshop | The bench (from M3: make a used part out of salvaged ones) |
| Airlock | The lock controls |

## 8.3 Components
Each has a place on the plan, a **condition** 0–100, and an effect when it weakens.

| Component | As it weakens |
|---|---|
| Drive | Slower, thirstier; faults strand the ship |
| Reactor | Brownouts: consoles and lights drop out, everything slows |
| Life support | Air goes stale (fatigue, mood); dead, a clock starts |
| Helm and autopilot | The autopilot wanders and adds time; the helm answers slowly |
| Sensors | Contacts are seen later |
| Comms | Hails garble; market reports and wires fail |
| Hull | Leaks; breaches under stress |
| Cargo gear | Loading slows; cargo shifts and spoils |
| Hardpoints and guns | Phase 2 (SPEC 15.2) |

## 8.4 Condition and wear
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

## 8.7 Supplies
Three, each with a capacity by class: **fuel** (units), **rations** (person-days), **spares** (units by grade).
- **Out of fuel:** the ship is adrift. The captain can call for help (a tow at a steep fee, or whoever else is listening) or wait for a passing ship. It is an event chain, not an ending.
- **Out of rations:** mood falls fast, then health.

## 8.8 Hazards (M3)
- **Fire** starts from a fault or damage, spreads tile to tile through open doors, harms people and components in it, and is fought with an extinguisher (a task) or by sealing the room and venting it.
- **Vacuum:** a breached or vented room has no air; people in it are harmed by the second. Sealed doors hold it back.
- Any hazard forces action pace (SPEC 4.3).

## 8.9 Classes
Three in phase 1. Names are proposals (Q12); all numbers *(tuning)*.

| | Whippet (courier) | Dray (hauler) | Bullock (bulk freighter) |
|---|---|---|---|
| Decks / length | 1 / 22 m | 2 / 38 m | 3 / 60 m |
| Berths | 3 | 6 | 9 |
| Hold | 20 t | 60 t | 160 t |
| Cruise speed | 1.4 | 1.0 | 0.7 |
| Fuel a day at cruise / tank | 6 / 90 | 10 / 160 | 18 / 260 |
| Upkeep factor (wear) | 0.8 | 1.0 | 1.4 |
| Seen from | Close | Middling | Far off |
| Hidden space, at most | 2 t | 6 t | 10 t |
| Hardpoints (phase 2) | 1 | 2 | 3 |
| Price new | 70,000 | 120,000 | 210,000 |

The run starts in a Dray. The others arrive at M3, through yards. More classes come in phase 2 (M9). Every individual ship is a particular hull with a past (SPEC 8.11).

## 8.10 Yards
A yard repairs and overhauls, sells spares of all grades, fits **hidden compartments** (a grade 1–3 and a size, SPEC 13.7), and buys and sells ships. Changing ship trades in the old one against the price and moves the mortgage to the new one. Ships for sale are used hulls with pasts of their own; a new one costs the full price and has none.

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
- **In-game refit (M9, after a design pass).** The same editor at a yard, limited to the ship's hull.
  - **Fixed by the class:** the outline, the decks, the superstructure, and the external mounts.
  - **What the player changes:** interior walls and doors, rooms, and fixtures. They can also swap parts and add hidden compartments (SPEC 13.7).
  - **Cost:** every change has a price and yard time.
  - **Commands:** a refit is a command, so saves and replays carry it.
  - **Rules:** the same checks decide what is allowed, plus a refit's own rules: berths at least the crew, life support and the drive reachable.
  - **History:** a refit is recorded in the ship's history (SPEC 8.11) and can leave marks.

The live checks:
- the hull is sealed;
- ladders and lifts meet between decks;
- no fixture sits on a wall, door, or ladder;
- no two fixtures overlap;
- every use spot can be reached;
- external fixtures sit on the hull or on superstructure;
- every component has its fixtures.
