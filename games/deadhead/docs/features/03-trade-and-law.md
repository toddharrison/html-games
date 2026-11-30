# Features: Money, markets, courses, the planner, ports, jobs, the mortgage, history in play, events, the bot, the law

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3.

## 19. Money, supplies, the hold
`M1b · 413a414 · playtest: pending · SPEC 4.5, 6.1, 8.7, 8.9`
- `GameState.money` (3,000), `ship.fuel` (`FUEL_UNIT` = DAY x 100 per unit, so a step's burn is whole; half of 160), `ship.rations` (`RATION_UNIT` = DAY per person-day; 30), `ship.cargo` lots `{good, tons, job, cost}` (job -1 is the captain's own). Class numbers in `content/ships/classes.ts` (SPEC 8.9 as written; stores 240 is M1b's).
- `sim/money.ts` `earn`/`spend`: every mark has a receipt (the shoebox, 300 kept) and a line in `tally`. Rations go whenever the clock moves, a person-day a day each (captain and fares). Running out of either only logs (M2/M3).
- HUD supplies: cash, fuel, rations, hold, spares, owed, missed, lien.

## 20. Markets
`M1b · 413a414 · playtest: pending · SPEC 6.2-6.5`
- `sim/market.ts`: a `Market` per port (place order) with `stock` and `target` per good in hundredths of a ton (`STOCK_PER_TON`). `rates` from industries (`MAKE_PER_SIZE` per good, `USE_PER_SIZE` 1 t per input) and people (`PEOPLE_USE` per 1,000, `HARD_GROUND_USE`). A port trades what it makes or uses; hubs trade all. Target 30 days, at least 8 t.
- `outputScale`: each sector's works make 115% of what it uses per good (bounded 25-1500%), so a seed with one ice works still feeds its hard ground. Stored as `GameState.output`.
- `marketDay` (each new day, ports in ID order): works take inputs and make outputs by the share they got, never under 35% (`STALLED_SHARE`), cut back at 4x target; people use 40-100% of their want by stock (`SHORT_USE`); traffic moves 15%/day of the evening-out gap between every pair of ports in a system, 8% over each lane from the best-stocked port at one end to the worst at the other; an embargo, war, or blockade (`cut`) cuts it to 15%; fuel moves 3x and is never cut (ships bunker). `openMarkets` starts near target and runs 120 days.
- Prices: `priceFactor` (SPEC 6.3's curve, integer), `buyPrice` +8% (+12% duty on licensed), `sellPrice` -8% (-12%), banned not traded (contraband is M4). `costToBuy`/`worthSelling` go ton by ton. `remember` keeps `known` prices per port as of the last visit (shown smudged by age).
- `sim/trade.ts` `buyGoods`/`sellGoods` (own cargo; average cost kept).
- Measured (`tests/market.test.ts`, one seed): after 180 days under 25% of (port, good) pairs are under 5% of target. Over 8 seeds, ports with under 10 t of fuel after 180 days: 0-5 of 23-41.
- **Gotcha:** without the output scale and the soft stall, input cycles (mine needs machinery needs metals needs ore) collapse to zero within a year.

## 21. Courses and burns
`M1b · 413a414 · playtest: pending · SPEC 5.1, 10.1, 10.2, 4.3, 7.1`
- `sim/course.ts` `routeBetween`: Dijkstra over ports and charted lanes' beacons (port to port in a system; port to beacon, beacon to beacon across a system, a lane at days x 24 h). `Route {hours, legs, systems}` at a Dray's cruise.
- `wayRate` (class speed x burn speed, a full hold up to 15% slower), `estimate` (helm and autopilot ds, total with 2 h each end, fuel at the autopilot's time, rations, authorities crossed, deadhead), `courseRefused` (no route, or not enough fuel).
- `sim/flight.ts`: `Flight {burn, stage: undock|way|dock, stageLeft, left, deadhead}`; progress = pilot (110/100) x wayRate x thrust; fuel by the burn (`BURNS`), 10% less with the engine board manned; no fuel, no thrust. Commands `plot`, `unplot`, `depart {to, burn?}` (the plotted burn if it's the plotted port), `burn` (someone must have the helm).
- The course slip (`ui/course.ts`) on the chart: click a port in a system; burns, the way, times, fuel, rations, whose space, deadlines aboard, the deadhead line; Plot this course. The helm's menu: the plotted course first, then the ports in her system, then "Plot a course on the chart"; under way, the two other burns.

## 22. The planner and the lapse
`M1b · 413a414 · playtest: pending · SPEC 10.3, 10.4, 18.6`
- `sim/planner.ts`: `Plan {start, blocks [{act, hours}], at, broken}`; acts `helm engine sensors sleep rest accounts charts` at stations by fixture kind (`content/plan.ts`). `planStep` (lapse only, nothing urgent): as each block begins the captain is sent to its station (`tasks.ts` `giveTask`). An alert or event sets `broken`; `pace lapse` carries the old plan on; `planLeft` is what remains. Leaving an accounts block at the desk sets `ledgerAt`.
- `fillPlan` (the bot's too): helm 7, rest 1, helm 8, sleep 8 a day; the first day has an hour of accounts. `shortOfSleep` warns of a day under 8 h.
- The watch bill (`ui/planner.ts`): a chalkboard, your name and the trip's hours as blocks, the menu with each choice's effect, hours 1-16, Fill it for me, Rub out, Wipe, Go to lapse. Opens as she casts off and again when an incident has broken the plan; the Watch bill button.
- M2: a row a person (`Plan.rows`, `PlanRow`), the crew's from the rota (`fillWatchBill`), any row overridable (`plan` command `rows`); new acts cook, train (a `skill`), talk (`with`); `bridgeEmpty`, `rowsLeft`, `seatFor`, `blockTask`. The chalkboard shows every row; click a name to chalk it. Sleep and rest now matter (fatigue, §32).

## 23. In port
`M1b · 413a414 · playtest: pending · SPEC 4.2, 4.3, 6.5, 6.6, 5.8, 18.6`
- `sim/port.ts`: `arrive` (log, deliver, prices noted, the board, the post, the news, arrival events, autosave), `castOff` (the dock fee per started day, `DOCK_FEE` 20-120 by size, on account if short), `startWait` (pass time 1-168 h in lapse), `supplyOffer`/`buySupply` (fuel and rations at the market's price a unit, from its stock, to the room aboard), `newsHere` (the run's news reaches a port after as many days as the lanes between).
- Port business (buy, sell, supply, take, pay) is done ashore: the captain at the airlock (`commands.ts` `ashore`). The lock's menu: Go ashore; the Ashore button walks there.
- The bunkering reserve (Q22, M1b follow-up · 559b1f8): `supplyOffer` returns `reserve` when the market's fuel is under a ton: `BUNKER_PRICE_PERCENT` 300 of the base price plus the spread (about 33 a unit), as much as she holds, not taken from the stock. Rations have none. `tests/port.test.ts`.
- The port's papers (`ui/port.ts`): Dock office (fee, fuel, rations, the sheet slip (§29), pass time, the news board), Market board (chalked prices, buy 1/5, sell 1/all, remembered prices from elsewhere, faded and blurred by age), Job board (§24), Lender (§25), and once found, Back room (§29). Closes when the captain walks away.

## 24. Jobs
`M1b · 413a414 · playtest: pending · SPEC 7.1, 7.4, 6.7, 4.5`
- `sim/jobs.ts` on the `jobs` stream (new): `makeBoard` at docking and each new day in port, size 2+ ports, 2 + size slips (at most 7), lasting 3-7 days. Hauls (60%): a good this port holds over 110% of target going to a port under 70%, neither banning it, 6-40 t, `FREIGHT_PER_TON_DAY` x tons x days (24 since the Q21 retune; M1b 12), deadline 150% of the trip + 2 days. Couriers (20%): 500 + 140 a day (M1b 250 + 70), 120% + 1 day. Fares (20%): 240 + 90 a day (M1b 120 + 45), a berth, a one-line passenger (`content/fares.ts`). At most 20 days out. Penalty 50% of the pay. The run's first contract is set, not on the board (§37; until then the first board led with a 20 t haul to the nearest port in her system).
- `takeJob` loads the shipper's cargo from the port's stock; `deliver` at docking (`settle` per job; the first contract waits to be signed for ashore, §37) pays in full, half up to 3 days late, else the penalty; the cargo goes into the port's stock. A haul whose cargo customs seized fails, with the penalty. `berthsFree`: a Dray has 5 for fares.
- The job board: pinned slips (what, pay, by when, trip, penalty, giver), Take it; what's taken; the hold.

## 25. The mortgage
`M1b · 413a414 · playtest: pending · SPEC 7.3, 4.4, 4.6, 18.6`
- `sim/debt.ts`: `Debt {lender, principal, due, missed, lien, paid, billed}`. `payday` on each 1st from month 2: owing from last month is a miss (late fee 250); 1% interest; the minimum (3,000) added to `due`. Second miss: a lien (impound is M4); third: `ending` repossessed. `payDebt` at any lender's desk, or wired from any port's dock office (2%, at least 50; Q21, M1b follow-up: was size 3+); the arrears first; catching up clears the count; principal 0 is `ending` free (`flyOn` command flies on).
- Letters (`post`): bill, late, lien, final notice, caught up, paid in full, picked up at the next docking; shown on the Lender page in their tone. The shoebox and, after the accounts, the ledger (sums by kind, days the money lasts).
- The file, closed (`ui/ending.ts`): PAID IN FULL, REPOSSESSED, or SENTENCED (§29), the ship, the date, the tally; Fly on / Start again.

## 26. History in play
`M1b · 413a414 · playtest: pending · SPEC 5.5, 5.8, 5.2.6`
- `sim/sector/month.ts` `monthStep` on each 1st, on the `politics` stream: people of note die of age at about the history's rate (offices pass on by the history's rules); relations drift a point (hostile neighbours a point more); then 0-2 of: an embargo (score under -35) or its lifting (over -20), a border incident, a tariff (licensed, from debt or troubles), a crackdown (licensed to banned, from smuggling), an amnesty (banned to licensed, under a new leader), a walkout at a sour place (its works stop 10-30 days, `GameState.strikes`), a peace after two years of war. Each cites its causes; entries are dated in the run's month; fame 1+ go into `news`. Governments are recomputed. No places, polities, or ships are founded or lost in play.
- Tests (`tests/month.test.ts`): two years of months pass `checkSector`, same hash twice; news reaches far ports later.

## 27. Events
`M1b · 413a414 · playtest: pending · SPEC 14.1, 11.2`
- Data: `content/events/` (`types.ts` vocabulary: 16 condition kinds, 12 effect kinds; `transit.ts`, `port.ts`, `index.ts` with `EVENT_ROLL`); text in `content/text/events.ts`. Eight events: a drifting cargo can (Piloting, chains to its owner on arrival), a hot reading (Mechanics; ignoring it may be a fault incident), a thirsty hail (sell or give fuel), a restless fare (Talking), a harbour fee (arrival, Talking), the lender's clerk (arrival when behind), a rigger (in port), the can's owner (chain).
- `sim/events.ts`: `holds`, `eligible` (cooldown, once), `checkChance` (SPEC 11.2), `fire` (pauses, breaks the plan), `choose` (rolls on `events.transit` or `events.port`), effects. Rolled every 6 h of time that moves: under way 10%, passing time in port 8%; on docking 30%; a waiting chain for the place first; seen in the last 30 days at half weight. None on the first trip.
- The event slip (`ui/event.ts`): the text, the choices, each check's chance and skill.
- M2: crew roles (`from: 'crew'` with a `CrewFilter`, or `'talk'`), `EventNow.cast`; conditions `crew`, `owed`, `terms`, `docked`, `rationsAbove`; effects `mood`, `loyalty`, `bond`, `crewMood`, `reveal`, `leave`, `learn`, `defer`, `switch`, `raise`, `employer`; a choice may `crosses` a line; checks by a role, coloured by a role's loyalty, with fatigue, and teach the roller (§34-35).
- `tests/events.test.ts`: SPEC 14.1's checks (keys, slots, kinds, chains, reachable), every choice of every event chosen, the check formula, a chain on arrival.

## 28. The bot
`M1b · 413a414; v2 M1b follow-up · 559b1f8; v3 M2 · 2185792 · playtest: n/a · SPEC 17.7`
- v3 (M2): `playBot(seed, {crew, terms})` keeps `crew` hands (best piloting and mechanics for the ask), pays packets at the mess table in port, sets the bill from `fillWatchBill`, signs on again after a quit. Plans cover the trip on the autopilot + 15% + 6 h. `npm run bot -- --crew N --terms wage|share` writes `renders/bot/report-crew<N>-<terms>.txt`; the report adds crew turnover, wages, shares. Numbers in §36 and Q25.
- `src/tools/bot.ts` `playBot(seed, {maxDays, reserve})`, v2: a careful hauler alone, through commands only (recorded; `tests/bot.test.ts` replays one). In port: ashore, sell its own load, pay what is due unless that strands it (a wire from any dock office), then the trip that pays best a day: the jobs to one port plus a load of legal goods of its own on remembered prices (15% over the buy, 15 t a good at most), less the fuel, on cruise or economy; a stop to bunker at a port on the way when a tank won't reach (`legs`); fuel for the leg + 40; principal above an 8,000 reserve at a desk. Nothing worth a day: wait a day, then the nearest port with a board that isn't the last one. Under way: `fillPlan`, lapse, repair faults, the safest choice in an event, never selling fuel. Customs: reads the paper, pays the fine. No back room.
- Since §38 the seeds run on worker threads (`scripts/botPool.ts`; `--threads 1` serial, `--check` proves them the same).
- `npm run bot -w deadhead [-- --seeds N --days D]` (20 seeds by default) writes `renders/bot/report.txt`: endings, days to clear or repossession, per-run averages (trips, deadheads, jobs, late, failed, events, idle days, earned and spent by kind), cash and principal by month, each run.
- Reports, 20 seeds, 1,800 days. v1 (M1b): 0 paid off, 20 repossessed, median day 150 (120-600). v2 at freight 12: 2 paid off (511-744 days), 18 repossessed (median day 240). v2 at 24 (the Q21 retune, couriers and fares doubled too): 13 paid off, median day 361 (200-1,214), 7 repossessed (median day 240, 120-420); per run: 61 trips (8 deadhead), earned 69k hauls, 30k packets, 13k fares, 15k sales (11k spent on goods), fuel 23k. Also tried (paid off / repossessed): 18 (10/10), 20 (11/9, or 8/12 with couriers and fares rounded differently), 30 (18/2).
- **Gotcha:** couriers (70 a day) and fares (45) paid less a day than a Dray's fuel (about 100 a day at cruise), so in haul-poor sectors every job lost money at M1b's rates; only scaling all three fixed that. A few starts die whatever the rate (Q24).

## 29. The law and the back room
`M1b follow-up · 559b1f8 · playtest: pending · SPEC 6.8, 13.1-13.3, 13.4 (stand-in), 13.6, 4.6, 18.6`
- `sim/law.ts`, numbers in `content/law.ts` (`LAW`, `OFFENCES`), text in `content/text/law.ts`. `GameState.sheets` (per government, polity order): charges `{id, offence, severity, t, place, cleared}`; `standing` (sum of open), `standingWord` (clean 0, flagged 1-3, wanted 4-7, hunted 8+), `fineFor` (200 x severity² each), `lawDay` (severity 1-2 lapse after 180 days below wanted). `GameState.law {held, notice, rooms}`.
- The back room: `backRoomHere` (a government port with a ban), found by command `backRoom` from the market board's margin note, kept in `law.rooms`. `fencePrice`: banned at legal value x (200 + 40 x strictness)% with the 8% spread; licensed at the market's with no duty; legal not at all; from the port's stock, ton by ton (`fenceDeal`). Command `fence {side, good, tons}`. Each deal: `informerChance` 4 + 5 x (strictness - corruption - far-from-capital), 2-30%, on the `law` stream: a charge (duty 1, banned 2, a load of 5 t+ 3); wanted, arrested there.
- Customs (`customs`, from `arrive`, before delivery): rolled every docking under a government; `customsChance` 5 + 10 x strictness + 10 x standing (5-95%), 100 when wanted; a charge per banned good aboard (hers or a shipper's); clean is a log line. `arrest`: seizure, the notice (found, charges, sum, fine, days), held (`courseRefused` 'why.held'); 12+ is `ending` sentenced. Command `noted` reads the paper and serves a cell's days at once through `turnCalendar` (now in `sim/step.ts`, shared with the step); `payFines` at that government's office clears the sheet and the hold.
- UI: the sheet slip in the dock office (charges, PAID or LAPSED stamps, fines, Pay), the margin note and the Back room tab (`ui/port.ts`), the notice of seizure (`ui/law.ts`), SENTENCED in `ui/ending.ts`, a HUD row when held. Tour: `15-port-backroom`, `37-customs-notice`, `38-port-sheet`, `39-port-sheet-paid` (dev shortcut `window.deadhead.customs`).
- Tests: `tests/law.test.ts` (13: the room only where banned and found, 2-4x prices, licensed without duty, informers, customs chance, find and seizure and the hold and the fine, a load is 3, a shipper's haul fails, wanted on contact, the cell with payday running, the sentence, lapsing, schema 5).
- Not built (M4): compartments, the declaration and its charge, permits, forgeries, bluffs, bribes, deck inspections, patrols, notices at ports, port and system sheets, charges travelling or shared by allies, crew charges, severity 4-5 offences.
