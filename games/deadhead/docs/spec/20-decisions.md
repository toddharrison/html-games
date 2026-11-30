# 20. Decisions

Newest block first. Each row: what was decided, and where it lives.

## 2026-11-30: after M1s (user: "pick reasonable values to start")

| Decision | SPEC |
|---|---|
| The provisional M0, M1a, and M1s rows are confirmed, and the chronicles gate before M1b is passed. Decided by user | 19.1 |
| Incident work is short because action pace is real time: a field fix takes 30-90 s of work at 1× (M0's coolant line becomes 60 s; an unfixed fault still shuts the drive down after 5 min). Long jobs (maintenance, overhauls, yard work) are lapse tasks with their time charged, never action-pace work (was Q16). Chosen as a starting value, *(tuning)* | 4.3, 8.4 |
| In port the calendar stands still while the captain walks the deck: action pace runs for walking and standing at stations, and that time isn't charged. The clock moves only for what SPEC 4.3 lists (docking, undocking, yard work, a layover plan, pass time) and for an incident in port, which runs as in flight (was Q17). Chosen as a starting value | 4.3 |

## 2026-11-30: made while building M1s (confirmed by user 2026-11-30)

| Decision | SPEC |
|---|---|
| The Dray v5 sketch built with five small fixes so it passes its checks: the beacon's strut reaches the hull; the little cabin's door moves one square to port and its berth one to starboard (the door opened onto the bed, and onto the cold store); the head's door moves down a square (it opened onto the toilet); the plant room's scrubbers are one row (3×1) with a walkway under them, so the water tanks and air plant can be reached; the reactor's shape has a notch for the walkway round it. Confirmed by user 2026-11-30 | 8.9, ships.md |
| The Whippet and Bullock v1 sketches built with fixes so they pass their checks. Whippet: the head's door moves down a square; the port radiator struts reach the hull; the scrubber is three squares tall (filling a corner nobody could reach); the nose thrusters move out a square so the bridge's corners are hull; the port gear well moves a square to starboard (the airlock door opened onto it); the airlock's suits are stood at (`o`), the lock being one square wide; galley counter and stove are one fixture. Bullock: the head stands in the mess's corner (its door was a door into nothing); the mess table is one row against the aft bulkhead, so the mess has an aisle; the drive is 4 × 4, a row shorter, with a walkway across its front (as drawn it cut the engine room in two and its starboard half had no door); the bottom deck's corridor meets the ladder; the sensor bay's door is over the corridor; three hull corners filled. Confirmed by user 2026-11-30 | 8.9, ships.md |
| A fixture's squares are `X` (blocks), `o` (part of it, stood on: the sketch's lower-case things such as seats, lockers, desks, benches), or `.`. Use spots are relative to the fixture. A use spot inside blocked squares is walked to, never through. Confirmed by user 2026-11-30 | 8.2 |
| Deck 0 is the top deck; a deck shows the roof of the next deck down only. Outside fixtures may hang off other outside fixtures (a wingtip thruster on a wing). Confirmed by user 2026-11-30 | 8.1, 8.12 |
| The engine console is the engine board in the engine room (gauges and main breakers, part of Power). Only station kinds offer "Stand at" (helm, console, board, desk, stove, cot, bench, lock, hatch, tie-downs, crane, berths, table); "Repair" appears only when there's a fault. A click on an open tile is a click on the deck below. Confirmed by user 2026-11-30 | 8.2, 9.3, 18.3 |
| The nine new components start at a condition from her age at their own rates (heat shield and drive fastest); the history's accidents and refits still name only the old eight, so chronicles don't change. Confirmed by user 2026-11-30 | 8.3, 8.11 |
| The camera draws whole-pixel tiles (wheel steps add up); left drag pans only from empty space, so a click on the deck still walks; clicking an alert from the fitted view zooms to 32 px. The ship panel lists all seventeen in their groups. Confirmed by user 2026-11-30 | 18.2, 18.3 |
| The builder writes a ship file with a glyph drawing of each deck as a comment above the data; a new ship is played only once added to `PLANS` in `sim/plans.ts`. Confirmed by user 2026-11-30 | 8.12 |

## 2026-11-29: the ship design pass (built in M1s)

| Decision | SPEC |
|---|---|
| Ships are cramped and squat: living spaces as small as their job allows, the hold and drive take most of the room, machinery rooms are machines with walkways; lopsided and lived-in, never a symmetric grid of identical rooms. A ship's footprint suits the screen (roughly square, not long). The mood is the tramp-freighter genre's; no design of any specific ship (SPEC 3.2) | 8.1, 8.9 |
| Decks may differ in size and shape; tall spaces (the hold) span two decks with catwalks and open tiles looking down | 8.1 |
| Equipment is **fixtures**: any shape of blocked squares, use spots (beside it or inside it, like a berth in a bed), optionally a component's, optionally external. They replace single-tile stations and rectangular footprints | 8.1, 8.2 |
| Ships have **superstructure and external systems**: wings and control surfaces, lift engines, thrusters, landing gear, heat shield, fuel tanks, radiators, masts, dishes, derricks, docking collar, drive bells. The component list grows to match (about 17) | 8.3 |
| A higher deck's plan shows the roof of the deck below as hull surface, derived from the plans; walkable only on EVA, as is superstructure. The belly is reached only landed or docked | 8.1, 8.6 |
| EVA in flight is allowed: a suit, the airlock, a walk on the hull; slower and riskier than working on the outside while docked. Details are M3 tuning | 8.6 |
| The deck view zooms and scrolls. Fitting every deck is the default and the zoom-out limit, with one key back to it; off-screen events are marked at the edge. No deck switching | 2.2, 18.2 |
| A ship builder: a dev tool first (M1s), then refits within a hull at a yard (M9) | 8.12 |

## 2026-11-29: during M1a

| Decision | SPEC |
|---|---|
| The generation screen is a paced watch of about 9 s with a skip, though generation itself takes about 20 ms (was Q19). Decided by user | 5.2.8 |
| Ships land: ports are entry / powered / dock by their body (an atmosphere, airless ground, or a station). Decided by user. Wear and the landing itself wait for M3 | 5.4 |
| The one landing carried two or three peoples: the founders' culture, and the others, who make homes in early colonies; daughter cultures drift by vowel shifts. Confirmed by user 2026-11-30 | 5.2.2, 5.6 |
| History causes: crowding (room grows a year at a time) sends colonies; finds open works; tax follows debt, moods follow tax, risings follow moods, arms laws follow risings; claims are on places a polity's own people founded; a company that settles an empty system governs it by charter; an outlawed congregation leaves and founds its own polity; raided free ports form a league. Ships are bought on credit (interest 8%; three years' missed interest and the lender takes her). Confirmed by user 2026-11-30 | 5.2 |
| The start is guaranteed causally: history runs on (up to 40 years) until a lender at a size 3+ port holds a Dray and the sector stands as the form asked; failing that, the sector is remade from `seed/1`, `seed/2`... From the seventh attempt the lender's port may be any size (small 100-year sectors rarely grow a size 3 port); after 20 attempts a sector that has a start is taken even if it misses another SPEC 5.7 rule. Confirmed by user 2026-11-30 | 4.5, 5.7 |
| The form: a blank name lets the port name the captain; a blank ship name keeps hers (a renaming goes on record); backgrounds give their skills (edges and first contacts wait for M2/M5); the code beside the seed is `S` and one digit per sector option. Confirmed by user 2026-11-30 | 4.5 |
| Generation takes about 20 ms, not 20 s; the generation screen paces the history to about 9 s, with a skip. Confirmed by user 2026-11-30 (Q19) | 5.2.7, 5.2.8 |
| The gazetteer shows well-known entries (fame 2+); asked why, it tells causes of fame 1+ and marks the rest as not in the gazetteer. Strictness and corruption are not printed. Confirmed by user 2026-11-30 | 5.8 |
| Until lanes are flown (M1b), the helm offers every other port in her system at its real distance (12-144 h), so the first flight is a day or more, not M0's 6 h. The logbook is read at the captain's desk: the captain walks there first. Confirmed by user 2026-11-30 (Q20) | 4.5, 8.11, 10 |
| Law tables: the good "arms" (trade in weapons) is separate from carrying personal arms (`carry`) and ship guns. Confirmed by user 2026-11-30 | 5.3, 13.2 |

## 2026-11-29: made while building M0 (confirmed by user 2026-11-30)

| Decision | SPEC |
|---|---|
| ~~Deck plan format: one ASCII grid per deck, all decks one size; rooms and component footprints as rectangles; stations as single tiles.~~ Replaced by the ship design pass (fixtures, decks of their own size in one frame), built in M1s. | 8.1 |
| Decks are drawn bow up; side by side or stacked is chosen by which gives the larger tile, so stacking happens only in a narrow window. Each deck is trimmed to its own bounds (M1s). Confirmed by user 2026-11-30 | 18.2 |
| Pause, speed, and pace live in `GameState.clock` and change by command, so the sim can drop to action pace and pause on an incident and a replay sees the same pace changes. Confirmed by user 2026-11-30 | 4.3, 17.4 |
| A save holds the run's command record beside its state, so any saved run can be replayed from its seed for a bug report. Confirmed by user 2026-11-30 | 17.4, 17.5 |
| Until the planner (M1b), lapse is a toggle (button and L), allowed only under way with no alert. Confirmed by user 2026-11-30 | 4.3, 10.3 |
| M0's stand-in names until the sector names things (M1a): the ship *Second Wind*, Haddon Quay and Pell's Rest, year 211, Halloran Yards on the builder's plate. Confirmed by user 2026-11-30 | 3, 4.5 |

## 2026-11-29: notes added after the first draft (draft 2)

| Decision | SPEC |
|---|---|
| Sector generation is worth its time, to build and to run: a deep, cause-linked history of named places, polities, organisations, people, and ships, in the manner of the deepest generated-world games. The 2-second limit is dropped for about 20 seconds | 5.2 |
| The same history model keeps running in play and when a sector is rolled forward | 5.2.6, 5.5 |
| The captain's ship has a history before the captain: owners, names, accidents, quirks, things left aboard, a reputation | 8.11 |
| Sides can be in open hostility during play: wars, blockades, fronts, feuds | 5.9 |
| M1 is split: M1a the sector, read by the user before M1b the trade | 19.1 |
| A detailed setup before each run, as the lender's application form: sector, terms, law, trouble, crew. Modes are presets of it. Permadeath is not an option. Answers Q4 | 4.5 |
| Screens are things in the world where they can be: the last captain's notes as hints, pay packets, the customs declaration, the lender's letters, the shoebox and ledger, references, the wanted notice, and more. Several change the decision, not only the look | 18.6 |

## 2026-11-29: the first brainstorm (draft 1)

| Decision | SPEC |
|---|---|
| An original setting in the space-western genre; nothing taken from the inspirations but the mood | 3 |
| Full title "Don't Be a Deadhead"; short name "Deadhead"; slug `deadhead` | 1 |
| The captain is a body on a deck plan; one person does one job at a time; crew are extra hands | 2.1, 9 |
| Real time with pause on the deck | 4.3 |
| Long hours pass as a time-lapse of a plan chosen from a menu ("during this transit I want to…"), sized to the hours available; incidents drop to real time | 10.3, 10.4 |
| Light fatigue; a captain alone must sleep on autopilot | 10.6 |
| Ships have multiple decks, all drawn at once; the model is multi-deck from M0 | 8.1, 18.2 |
| Three ship classes in phase 1, each a different floor plan | 8.9 |
| The same stack as Snowline: plain TypeScript, canvas for the deck, DOM for menus | 17.1 |
| Planetside is text in phase 1 | 14.1, 15.1 |
| Real combat, ship to ship and personal, on and off the ship; guns may be restricted by law | 13.2, 15 |
| Two phases: phase 1 has no ship guns (run, hide, bluff, pay, or a text fight); ship combat and deck fights are phase 2 | 19 |
| Off-ship fights are text first; site maps later reuse the deck fight | 15.4 |
| Several ways to play, built as one sim with start and end conditions: Free and Clear, Open Sky, scenarios later | 4.4 |
| Permadeath in every mode | 4.6, 11.5 |
| Debt is the clock | 2.3, 7.3 |
| Each hire is on a wage or a share | 12.4 |
| Crew personalities are detailed: temperament, lines, a past, a want, bonds; loyalty apart from mood | 12.2, 12.3 |
| The captain has a background and skills that improve by doing | 11.3, 11.4 |
| Gear is simple stat bonuses for now | 11.6 |
| The sector is generated from a seed; all game randomness is deterministic, in streams per system | 2.8, 17.3 |
| Governments, politics, and history are generated by simulating the sector's past, and politics keeps moving in play | 5.2, 5.3, 5.5 |
| Three tiers of law, each with its own account of the captain | 13.1 |
| Space stations are ports, and deck plans in phase 2 | 5.4, 15.3 |
| Random events in transit and in port, as data | 14.1 |
| Rumours and stories, including tales of past captains | 14.2, 14.3 |
| New Game Plus carries unlocks, stories, and rumours, never money or crew; start again in the same sector years later or in a fresh one | 16 |
| Passengers are a fare in phase 1 and people on the deck in phase 2 | 7.4 |
| Wry and warm, with comedy from people, cargo, and paperwork | 2.7, 18.4 |
| Worn-technology look | 18.1 |
| Sound carries information; all sound randomness goes through `dice()` | 18.5 |
| A bot plays runs for balance numbers; tuning changes only when the user asks | 17.7 |
| TODO.md is a checklist and hand-off updated after every task; docs are kept small | 19.3 |
