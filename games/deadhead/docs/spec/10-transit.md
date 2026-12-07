# 10. Transit

## 10.1 Plotting a course
**The laid-in course is drawn on the chart** (2026-12-04): a pencilled line along the route on the sector chart and the system map, her place along it under way, a ring round the system for a trip inside one (`render/map.ts` `courseMarks`, `ui/mapPanel.ts` `chartedCourse`).
On the map the player picks a destination and a burn. The course screen shows: days and hours, fuel needed against fuel aboard, rations needed, the authorities whose space the course crosses, what is known about patrols and pirates on it, deadlines of jobs aboard, and whether the run is a deadhead (SPEC 7.1). A course between systems goes beacon to beacon along a lane (SPEC 5.1).

## 10.2 Burns
Trip time = distance ÷ (class speed × burn speed), longer on autopilot (SPEC 9.3) or with a weak drive, and up to 15% longer with a full hold.

| Burn | Speed | Fuel a day | Wear |
|---|---|---|---|
| Economy | 0.75× | 0.55× | 0.7× |
| Cruise | 1× | 1× | 1× |
| Hard | 1.35× | 2× | 2× |

All *(tuning)*. The burn can be changed mid-trip.

## 10.3 The planner
Before a trip starts, and again whenever a plan is broken, the player plans the hours ahead.
- The screen says how many hours the trip has and lists the **captain's** choices as a menu: *during this transit I want to…* Each choice shows its hours, and the hours left are counted down as choices are added.

| Choice | Notes |
|---|---|
| Stand a watch | Helm, sensors, or engine console, for chosen hours |
| Repair or maintain a component | Hours estimated from the work and the captain's skill |
| Sleep | The planner warns when less than 8 h in 24 is planned |
| Train a skill | Faster with a crew member who is better at it (SPEC 11.3) |
| Cook | |
| Talk with a crew member | Raises loyalty, reveals something about them (SPEC 12.3) |
| Do the accounts | Turns the shoebox of receipts into a ledger: where the money goes and how many days it will last (SPEC 18.6). It goes stale again as receipts pile up |
| Read the charts and the gazetteer | A place for rumours to be checked |
| Rest | Recovers a little fatigue, lifts nothing else |

- **Crew** are planned automatically: watches at their posts in a fair rota, sleep, meals, and maintenance in their trade. The player can override any crew member's plan with the same menu.
- **Fill it for me** makes a sensible whole plan. The bot uses the same routine (SPEC 17.7). As built (2026-12-04, the user's playtest): *a fair rota* for everyone, or the row being chalked at one thing (*at the helm*, *keeping up the ship*, *training*, *resting*) with its sleep, meals, cooking, the accounts, and feeding the beasts kept where the rota has them (`sim/planner.ts` `fillRow`). Then any hours are changed by clicking them on the board and choosing (`replaceHours`); the hours buttons say how many. With beasts aboard the rota gives someone an hour each morning to feed them (*Feed and water the beasts*, from hour 9, from the sensors, a rest, the engine, else the helm).
- **The board scrolls on its own** on a long trip (14 px an hour at least), the names held at its left; the menu and buttons stay put.
- The planner flags hours with nobody on the bridge and work nobody is assigned to.
- **The watch stands down in port** (the user, 2026-12-05: "crew should stop their watch bill tasks when in port, and return to their regular locations"). As she docks or lands, each hand leaves what the bill had them at (a station not their post, a bunk, the bench, the beasts, open-ended maintenance) and goes back to their post; the log says so. An order of hers holds, and so does work on a fault (`sim/orders.ts` `standDown`).

## 10.4 The lapse
The plan plays out in lapse pace: the clock runs, people move from task to task on the deck, the log and the crew's talk scroll by. An incident (SPEC 9.5) drops the game to action pace and pauses. Afterwards the player re-plans the hours that remain; unfinished tasks are carried over.

## 10.5 Watches
A trip wants someone on the bridge. The engine console and the sensors are worth manning when there is anyone to spare. With one or two aboard, something is always unwatched, and the plan is a choice of what.

## 10.6 Fatigue
Each person has fatigue 0–100. It rises 4 an hour awake (faster under hard work or stale air) and falls 8 an hour asleep in a berth *(tuning)*.

| Fatigue | Effect |
|---|---|
| 70+ | Tired: −1 to every skill |
| 90+ | Exhausted: −2, and may nod off on watch |
| 100 | Asleep where they stand |

A captain alone must sleep with the ship on autopilot. Alarms wake a sleeper after a delay.

**Coming in wakes the ship** (the user, 2026-12-05: "i should wake when we get to port"). Whoever dropped asleep where they stood comes round as she docks or lands, as tired as they were, and the captain gets up out of her berth; someone down with a wound stays down. No hours pass for it (a captain asleep used to sleep on through the docking). Nobody drops asleep in port: the hours there are rest, and passing time at the dock office is how a worn-out captain sleeps it off.

## 10.7 Contacts and chases (M4)
> **Built at M4b (2026-11-30):** who comes and how often, the sensors' ranges, the contact report, the scope, the chase (Piloting, the overburn, dumping cargo), running from the law, who comes alongside and being taken in: as built in [15-trouble-built.md](15-trouble-built.md).

- **Detection.** Other ships are seen at a range set by the sensors, who is manning them, and how far off this class is seen. A contact is a patrol, a pirate, a collector, a trader, or unknown until closer.
- **Early warning is planning time.** A contact seen hours out pauses the lapse with a choice: change burn, change course, or prepare (hide cargo, wake the crew, brief them). Those hours are planned like any others. A contact seen late arrives as an incident.
- **The scope** is a panel showing range and closing speed to each contact.
- **The chase** is the last minutes, in action pace. Range changes by the two ships' speeds. The captain's side gains by: a pilot manoeuvring (repeated Piloting checks), an **overburn** from the engine console (speed for heavy wear and fault risk), and **dumping cargo** from the hold (a lighter ship, and pirates may stop for it). The chase ends in escape (range held beyond the pursuer's sensors, or reaching a port's approach) or in being caught.
- **Caught:** a patrol inspects (SPEC 13.4). Pirates board: pay, hand over cargo, bluff, or fight (SPEC 15.1). Collectors seize the ship or take a payment.
- **Talking** over comms is open throughout. In phase 2 the same scope carries ship combat (SPEC 15.2).

## 10.8 Layovers
A stay in port uses the same planner: the hours of the layover, the same menu, plus shore leave for crew (mood, SPEC 12.3) and yard work running alongside. Dock fees are charged per started day.

## 10.9 As built at M2 (provisional, SPEC 20 2026-11-30)
- **The watch bill** has a row a person; the captain's is the player's, the crew's come chalked up from the rota and any can be changed. **Fill it for me** with crew: each sleeps 8 h, the sleeps spread from hour 0 to hour 16 so someone is always up (the most tired first, the captain last among the fresh); hour by hour the helm goes to the best pilot awake (one who has eaten first), the engine board to the best mechanic, then the sensors; meals at hours 7 and 19 (each awake eats within three hours, at the table); a cook (Cooking 2+) at the stove the hour before; the captain does the accounts once on the first day; the rest rest. A captain alone keeps M1b's fill. New choices: cook, train (a skill, at the workshop bench), talk (a crew member, at the mess table).
- **Fatigue:** +4 an hour awake (6 at a repair; `tire`: steady 90%, drinker 110%), −8 asleep in a berth or dropped, −2 at rest at the table. In port, time passed is time ashore: −8 an hour for everyone. 70+ costs a level, 90+ two and a 25% chance an hour of nodding off on watch, 100 drops them where they stand; they wake under 60. Nobody dozing mans a station. A captain dropped at 95+ takes no orders; arriving so, the hours pass in port until they'd be of use.

## 10.10 Way stations (the user, 2026-12-04: "yes to way stations"; Q63; numbers *(tuning)*, `content/fleet.ts`)
A long lane has a staging post at its middle: a tank, a pump, and somebody who keeps the book. The fleet's hulls have bunkered there since M5L's first item (6.9.2); now she can.
- **Calling is plotted with the course.** The course slip has a tick, *Call at the way station(s)*: ticked when the trip can't be made on her tank without and can with, and hers to tick or clear otherwise. A course calling is reckoned **by the stretch**: from the port to the first station, station to station, and the last to the port; the fuel to cast off with is the first stretch's, and no stretch may be more than her tank holds (*The tank won't carry her from one station to the next*). The slip gives each stretch's fuel, the price at the pumps, and the hours alongside.
- **Alongside.** At the lane's middle she comes alongside: the lapse stops, the pace drops to action, the plan is broken (10.4), and the **bunkering chit** lies on the deck: the price (fuel at 180% of the base price, 18 marks a unit), what is in the tank, what the rest of the trip needs (and to the next station, if there is one), who else is at the pumps (the fleet's hulls that are, by name). She takes what the trip needs, fills the tank, takes what the cash runs to, or takes none. Cash only: no credit at a pump in the dark. Then 3 hours alongside (the trip's hours count them), and she casts off; the watch bill is laid again.
- **A course that doesn't call passes by.** There is no calling unplanned: a captain short of fuel mid-lane who didn't plot the call is adrift as before (8.6).
- **Raiders let her be alongside.** Pirates and hunters who come up while she is at the pumps sheer off (the station has guns and witnesses); a patrol doesn't. Contacts don't spawn while she is alongside.
- **Drawn:** a brass diamond at the middle of each charted lane on the sector's chart, with a line in its key; the top bar says *Alongside* while she is.
- **Not built:** calling unplanned; credit at the pumps; going ashore (a bar, a rumour, a hand to hire); a station raided or shut by a front; the station drawn beside the ship.
