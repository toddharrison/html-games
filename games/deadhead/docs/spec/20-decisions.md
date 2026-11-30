# 20. Decisions

Newest block first. Each row: what was decided, and where it lives.

## 2026-11-30: made while building the M1b follow-up (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Wires (Q21): every port's dock office wires a payment at M1b's wire fee (2%, at least 50); a lender's desk stays free. The bot wires only what is due, and principal only when well ahead. *Provisional — confirm with user* | 7.3 |
| The bunkering reserve (Q22): fuel only (rations have none); 300% of fuel's base price plus the 8% spread, about 33 a unit against about 11 (the price curve's own price at an empty stock); it has no bottom and doesn't move the market. Fuel's 3× traffic and its exemption from embargoes stay: no change was simpler. *Provisional — confirm with user* | 6.4, 6.6 |
| Bot v2 (Q21): picks the trip that pays best a day (the jobs to one port, plus a load of legal goods of its own where a remembered price there beats the buy here by 15%, 15 t a good at most, less the fuel), on cruise or economy; stops to bunker at a port on the way when one tank won't do; refuels for the leg and 40 units more; pays what is due unless that would leave it without fuel money (except before a third miss); never sells fuel under way; waits at most a day for a better board, then makes for the nearest port with a board that isn't the one it just left. Legal goods only, no back room; if held, it pays the fine. *Provisional — confirm with user* | 17.7 |
| The Q21 retune: freight 12 → 24 marks a ton-day, couriers 250 + 70 → 500 + 140 a day, fares 120 + 45 → 240 + 90 a day (all in proportion). Bot v2 on 20 seeds (paid off / repossessed): at 12, 2 / 18; at 18, 10 / 10; at 20, 11 / 9 (8 / 12 with couriers and fares rounded to 420 + 115 and 200 + 75, so 18-20 is a coin toss); at 24, 13 / 7 (paid off in a median 361 days, 200-1,214; repossessed at a median day 240); at 30, 18 / 2. 24 is the lowest tried where the median run reliably pays its way and pays the principal down. Nothing else was changed to hit it. *Provisional — confirm with user* | 6.7, 7.1 |
| Sheets: the government tier only (no port or system sheets), so charges don't travel upward and allies don't share them (M4). Unaligned ports and havens keep no sheet and run no customs. *Provisional — confirm with user* | 13.1, 13.3 |
| Charges: per good found, under 5 t is small (severity 2), 5 t or more a load (3); a licensed good dealt in the back room is severity 1 ("without the permit"). No false-declaration charge until the form exists (M4). Severity 1-2 lapse after 180 days below wanted, checked daily. *Provisional — confirm with user* | 13.3 |
| The back room: only at a port under a government with a ban; the market board's margin note finds it and it stays found (`GameState.law.rooms`). A banned good's price is its legal value (base price by stock) times 200% + 40% a point of strictness, with the market's spread; it deals from the port's own stock; licensed goods at the market's price with no duty; legal goods not at all. *Provisional — confirm with user* | 6.8 |
| Informers: 4% + 5% a point of strictness over corruption (the government's plus the port's far-from-capital point), kept to 2-30%, per deal. The deal still goes through; the charge goes on the sheet and the log says so; if that makes her wanted, she is arrested there and then. *Provisional — confirm with user* | 6.8, 13.3 |
| Customs on arrival: rolled at every docking under a government on the `law` stream (so it is no tell): 5% + 10% a point of strictness + 10% a point of standing, kept to 5-95%, certain when wanted. It finds every banned ton in the hold, hers or a shipper's, with no search roll; a clean check is a line in the log. *Provisional — confirm with user* | 13.4 |
| The arrest: everything banned aboard is seized (a shipper's haul then fails on delivery, with its penalty); the fine is 200 × severity² for every open charge on that sheet; she is held at the berth until it is paid at the dock office, which clears every open charge on the sheet. Fines may also be paid at any of that government's offices to clear charges an informer laid. *Provisional — confirm with user* | 13.6 |
| The cell (6-11): its days pass at once when the customs paper is read ("Serve the 60 days"), the calendar turning day by day (markets, the board, payday and the lender, the month's history, lapses); no rations are eaten; the dock fee runs on as the impound fee; afterwards she is still held until the fine is paid. *Provisional — confirm with user* | 13.6, 4.3 |
| The long sentence (12+): the run ends with its own closed file, stamped SENTENCED (the lender has her back from the auction), and the save goes, as with repossession. No severity 5 offence exists yet. *Provisional — confirm with user* | 13.6, 4.6 |
| The customs paper is a notice of seizure that pauses the game and must be read before any other order; the sheet is a slip pinned in the dock office; the HUD says when she is held. *Provisional — confirm with user* | 18.6 |
| The tour reaches an arrest through a dev-only shortcut on `window.deadhead` (`customs`: a load of something banned here put in the hold, and a check that comes); play never uses it. *Provisional — confirm with user* | 17.6 |

## 2026-11-30: after M1b (user: "take reasonable decisions to begin with")

| Decision | SPEC |
|---|---|
| The M1b rows are confirmed. Decided by user | — |
| Q21: first make the measure fair, then tune. Any port's dock office can wire a mortgage payment (the wire's fee applies); the bot refuels on the way and trades on its own account; then the bot is run again, and if a careful hauler alone still can't keep up the payment, the freight rate is raised until the median run is paying its way (still tight; 2.3's "about break even after wages" is judged again at M2). Decided by user | 6, 7.3, 17.7 |
| Q22: every port keeps a bunkering reserve: when its fuel stock is dry, fuel is still sold, at a scarcity price (about 3× the usual) *(tuning)*. Being stranded may come back with M3's tow and adrift chain. Decided by user | 6.4, 8.7 |
| Q23: the curated monthly history step stays as it is until M5 (a living sector). Decided by user | 5.5 |
| **A black market, brought forward from M4.** Where a good is banned, a port's back room (a fence the dock office won't mention, found through the market board's margin) buys and sells it at a smuggler's price (2-4× its legal value, SPEC 6); licensed goods can be sold there without the duty. Its consequences come with it: **sheets** per government (SPEC 13.2-13.3) with charges (banned goods small = severity 2, a load = 3; a false declaration = 2); a chance a deal is an informer's, by strictness less corruption; a **customs check on arrival** by strictness and the captain's sheet, a stand-in for M4's full inspection, that finds banned goods in the hold; the **penalties** of SPEC 13.6 (fine 200 × severity² and seizure; unpaid, she is held in port until it is paid; 6-11 the fine and days in a cell, the calendar and payday running; 12+ the run ends in a long sentence). Hidden compartments, the declaration form, bluffs, bribes, deck inspections, and patrols stay in M4. Decided by user; details *(tuning)* | 6, 13 |

## 2026-11-30: made while building M1b (confirmed by user 2026-11-30)

| Decision | SPEC |
|---|---|
| The run starts on the 1st but the first bill is the 1st of month 2. A bill is owed from its 1st; whatever is still owing at the next 1st is a missed payment. Confirmed by user 2026-11-30 | 4.3, 7.3 |
| Casting off and docking are 2 h stages of the flight (the calendar runs; no fuel burned). The dock fee is taken at casting off, per started day; if the cash won't cover it the harbour puts it on account and cash goes negative (nothing can be bought until it is back above 0). Confirmed by user 2026-11-30 | 4.3, 6.6 |
| Port business (market, fuel and rations, jobs, payments) is done ashore: the captain stands at the airlock, whose menu says Go ashore, and the port's papers open there (dock office, market board, job board, lender). Passing time needs no walk. Confirmed by user 2026-11-30 | 2.1, 4.2, 18.6 |
| Market units and numbers (M1b starting values, *tuning*): stock in hundredths of a ton; output and use per good in `content/economy.ts`; each sector's output scaled so it makes 115% of what it uses; a works short of inputs still runs at 35%; people use 40-100% of their want by stock; traffic 15% a day of the gap in a system and 8% over a lane (best-stocked to worst), cut to 15% by an embargo, war, or blockade; fuel moves 3x and is never cut; markets run 120 days before the start. A port trades what it makes or uses; hubs trade everything. Confirmed by user 2026-11-30 | 6.2, 6.4 |
| Banned goods aren't traded at all in M1b (no contraband until M4); a licensed good pays a 12% duty each way. Confirmed by user 2026-11-30 | 6.3, 13.2 |
| Jobs (M1b starting values, *tuning*): a board at size 2+, 2 + size slips (at most 7) lasting 3-7 days; 60% hauls (a surplus over 110% of target to a port under 70%, 6-40 t, 12 marks a ton a day, deadline 150% of the trip + 2 days), 20% couriers (250 + 70 a day, 120% + 1 day), 20% fares (120 + 45 a day, 160% + 3 days); at most 20 days out (about a Dray's reach on economy); penalty 50% of the pay; delivered automatically at docking. Confirmed by user 2026-11-30 | 7.1, 7.4 |
| The mortgage's late fee is 250; a wire costs 2% (at least 50); a payment may go in at any lender's desk, not only the ship's lender's; letters are picked up at the next port she docks at. Confirmed by user 2026-11-30 | 7.3, 18.6 |
| Drive wear under way is 0.1 point a day at cruise, scaled by the burn (M0's 0.2 point an hour would kill a drive in one lane crossing; maintenance is M3). Confirmed by user 2026-11-30 | 8.4 |
| The planner's blocks are whole hours; the plan drives the captain only in lapse, at each block's start; going back to lapse after an incident carries the old plan on, and the watch bill offers what is left. Sleep and rest have no effect until fatigue (M2). Changing the burn needs someone at the helm. Confirmed by user 2026-11-30 | 10.2, 10.3, 10.4 |
| A course whose fuel (at the autopilot's time) exceeds what is aboard is refused, so she can't run dry in M1b except by an event; running out of fuel or rations only logs until M3 and M2. Confirmed by user 2026-11-30 | 8.7, 10.1 |
| The monthly history step is a curated set of the history's acts (deaths of age with succession, drift, embargo and lifting, border incident, tariff, crackdown, amnesty, walkout, peace), 0-2 notable a month; it founds and loses nothing (no new places, polities, or ships in play). Entries are dated in the run's month. Confirmed by user 2026-11-30 | 5.5 |
| Events are rolled every 6 h of time that moves: 10% under way, 8% while passing time in port, 30% on docking; a waiting chain comes first; an event seen in the last 30 days has half its weight. The first trip has none (it has the scripted fault). Confirmed by user 2026-11-30 | 14.1 |
| The tour reaches an event and the win through two shortcuts on `window.deadhead` (`fireEvent`, and writing the debt), which play never uses. Confirmed by user 2026-11-30 | 17.6 |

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
