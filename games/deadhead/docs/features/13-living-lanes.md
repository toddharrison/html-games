# Features: The living lanes (M5L)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/fleet.ts` (`FLEET`); the design is [SPEC 6.9](../spec/06-fleet.md) and [5.11](../spec/05-motion.md); the decisions are SPEC 20's 2026-12-04 block; open questions Q64, Q69, Q70.

## 107. The fleet
`M5L item 1 · uncommitted · playtest: pending · SPEC 6.9.1-6.9.4, 6.4, 8.9`
- State: `GameState.fleet: Hull[]` (ID order), `shipping: Movement[]` (the harbours' boards, the last 400), `nextHull`. Stream `fleet`. **Save schema 18** (saves from 17 are refused; no migration before 1.0).
- `sim/fleet.ts`:
  - `openTrade(s)` (called by `newGame` in place of `openMarkets`): the markets, then `openFleet` (the chronicle's freighters afloat, not hers nor the form's other hulls), then `WARM_UP_DAYS` (120) of `marketDay` + `fleetDay`, with `fitOuts` every 5 days and `fleetMonth` every 30.
  - `passage(sec, cls, from, to, full)`: time and fuel by the captain's own rule (`course.ts` `estimate`), cruise or else economy, bunkering half way over each lane (`FLEET.wayStations`); remembered per sector in a plain module-level lookup (`routesOf`, keyed by the charted lanes).
  - `bestLoad(s, cls, from, to, runs)`: the hold a shipper would send (dearest gap first, a twelfth of a hold at a time); `prospect` the best of a port's loads by marks a day; `choose` what a master does (the load, a leg in ballast, or nothing).
  - `fleetDay(s, now)`: arrivals land their lots and take their freight; masters in port choose and sail. Called from `turnCalendar` after `marketDay`. `fleetMonth(s, now)`: lay-ups, tramps sold away, lost ships of note dropped, `fitOuts`.
  - `hullName`, `hullMaster`, `hullOf`, `hullWhere` (a lane or a system, and the share done), `fleetMarks`, `hullsNear`, `harbourBoard`.
- `sim/market.ts` `marketDay`: no flow over lanes; `FLEET.local` (25%) of the in-system flow.
- **The Bullock's tank is 520** (was 260; the user, SPEC 20).
- Measured in SPEC 6.9.3 and 6.9.4 (the markets against the old flow; bot v4 before and after).
- Goldens `a9d12ed1` / `b137300e` (were `68a1fb1e` / `879bdea4`): every market opens differently. The pirates' scenes moved to `pirate-89` (were `pirate-47`: nowhere in reach after the first job there).
- **Gotchas:** `fleet.ts` and `market.ts` import each other, so nothing in `fleet.ts` reads `market.ts` at module load (`FUEL` is from `GOODS`). No `Map`/`WeakMap` in `sim/` (the guard): the route lookup is a module variable for one sector at a time. A test that runs `marketDay` alone for months starves the lanes: step `fleetDay` with it. The warm-up's clock runs below the run's start, so times in `Hull` and `Movement` can be negative; `Hull.laid` is a count of months for that reason, not a time.
- Tests: `tests/fleet.test.ts` (16: the stream, ships of note and tramps, sameness and a save, reach, loads, bans, nothing made or lost, where a hull is, embargo and runners, lay-ups, fit-outs, lanes carrying nothing without hulls, a lost ship). `market.test.ts`'s half year steps the fleet; `inspection.test.ts` stows a good the first job isn't carrying; the `month3` scene says so where the bot's captain doesn't live to it.

## 108. Seeing the fleet
`M5L item 2 · uncommitted · playtest: pending · SPEC 6.9.5, 18.6`
- The chart: `render/map.ts` `sectorHulls`, `systemHulls`, `hullAt`, `hullDart`; `drawSector` and `drawSystem` take `hulls` and `hoverHull`; `ui/mapPanel.ts` takes `hulls: () => HullMark[]` (`app.ts` passes `fleetMarks`), shows the pointer's hull in the tip, and has a key entry. `.chart-wrap` clips, so the chart never lies over its key.
- The harbour's board: `ui/port.ts` `harbour(s)` in the dock office, above *Pass time*: a chalk table (`.board-table.chalk.harbour`) of *In port*, *Expected*, *Sailed*, *Laid up*. The port panel's key includes the last movement's time.
- The scope: `sim/contacts.ts` `rollContacts`: a trader is one of `hullsNear` (the same draw from `contacts` as before, the chance times the hulls there, up to three); `Contact.hull`; the log names her (`log.contact.hull`, `log.contact.hullLight`).
- Text: `content/text/fleet.ts`.
- Tour section `fleet` (20): the board, the chart, a hull under the pointer, the start port's system.
- **Not built:** masters in the bar; the chart drawing only what a port has word of.

## 109. The mail and the news by hull
`M5L item 3 · uncommitted · playtest: pending · SPEC 6.9.6, 7.6, 5.8`
- `Hull.sacks` (`{to, n, t}`); `sim/mail.ts` `loadMail(s, h)` (in `fleet.ts` `sail`, ballast legs too) and `landMail(s, h, place)` (in `arrive`); `mailDay` only posts and holds the stale cap (`MAIL.trafficPercent` is gone).
- `news[].heard` (`{system, t}[]`, by system); `sim/port.ts` `carryNews(s, from, left, to, now)` (in `arrive`); `byTraffic` reads it. `systemDays` stays for her letters.
- Goldens `a9d12ed1` / `b137300e`.
- Tests: `mail.test.ts` (a hull takes the sacks going her way and posts the rest on; news a hull brought first isn't hers to bring).
- Test speed: `events.test.ts` and `trouble.test.ts` copy one new game per case (`JSON.parse` of its JSON) instead of making hundreds; `bot.test.ts` has 60 s.

## 110. Raiders and cutters
`M5L item 4 · uncommitted · playtest: pending · SPEC 6.9.7`
- `sim/raids.ts`: `bands(s)` (living, with a living haven), `raidDay(s, now)` (in `turnCalendar` after `fleetDay`; not in the warm-up), `dangerMoney(raids)`. A strike: outrun (class, cover on her stretch), a cutter (the strictest government with a port there), robbed (dearest 20 t to the haven's market), or taken (`raid.ship` + `takeShip` for a ship of note, `raid.hull` for a tramp; news; out of the fleet).
- `GameState.raids` (`Raid`: when, band, hull's name, master and class, lane or system, what, polity, tons, good, from, to, due); `Movement.robbed`; `Job.danger`. Schema 19.
- `sim/fleet.ts`: `water(lane, system)`, `raided(s)` (robberies and takings in 30 days, by water), `raidsOnWay(s, from, to)`; `bestLoad` and the ballast legs in `choose` refuse shunned water unless she is a runner; `arrive` marks the movement robbed; `harbourBoard` has `overdue` and expects a taken hull until her day (`due` rows are plain fields now, not hulls).
- `sim/jobs.ts`: a haul's pay with danger money; the slip's line (`jobs.danger`).
- The chart: `render/map.ts` `RaidMarks`, `drawSector`'s `raids`; `ui/mapPanel.ts` takes `raids: () => RaidMarks` (`app.ts` passes `raided`); a key entry. The board: *Overdue*, and *robbed of n t on the way* on a hull in port.
- The radio: `log.raid.outran`, `.drivenOff`, `.robbed`, `.taken`, when she is in that water and not in a field.
- Numbers: `content/fleet.ts` `RAIDS`. Measured in SPEC 6.9.7.
- Scene `raids` (an Open Sky start waiting in port until some water is shunned, on `RAID_SEED`, `pirate-116`: day 14); the tour's `fleet` section ends with `chart-raided`.
- Goldens `8ae54191` / `2fd0c9a6`. The first flight's stream test lets `fleet` roll.
- Tests: `tests/raids.test.ts` (8: waters and sameness, robbed and landed, taken and overdue, the cutter, only laden hulls, counts by water, shunning and runners, danger money); `scenes.test.ts` (`raids` on `pirate-116`).
- **Not built:** raiders and cutters as hulls; ransom; wrecks; bounties; bands ending by their losses.

## 111. War on the lanes
`M5L item 5 · uncommitted · playtest: pending · SPEC 6.9.8, 5.9`
- `sim/war.ts`: `blockades(s)` (`{war, system, by, other}`: the blockaded side holds more living places there), `warDay(s, now)` (in `turnCalendar` after `raidDay`), `warMonth(s, now)` (after `fleetMonth`).
- A blockade's work is kept in `GameState.raids` with `band` -1 and `polity` the blockader: `what` `ran`, `turned`, or `prize`. Turned back: `at` and `to` swapped and the clock mirrored, freight zeroed. A prize: `prize.ship` (+ `changeHands` to the polity) or `prize.hull`, news from the blockaded system; she lies `WAR.prizeCourtDays` at the blockader's capital, then works from there (a tramp under a `newMaster`). `RAIDS.keeps` is 240 (a blockade writes a line a voyage).
- `sim/fleet.ts`: `convoyed(s, h)` (raids skip her; `harbourBoard.due[].convoy`), `requisitioned(s, h, now)` (`Hull.req`: `fleetDay` and `fleetMonth` pass her by; released at her day or at peace); `arrive` marks `Movement.blockade` (`ran`, `turned`).
- The board: *ran the blockade*, *back, turned by the blockade of ...*, *taken up by the navy of ...*, *in convoy*. The chart: `RaidMarks.blockaded`, a chalk-white ring, a key entry. The radio: `log.raid.ran`, `.turned`, `.prize`. The chronicle: `chron.prize.ship`, `chron.prize.hull`, `chron.requisition`.
- Numbers: `content/fleet.ts` `WAR`. Measured in SPEC 6.9.8.
- Tests: `tests/war.test.ts` (6: who keeps a blockade, turned back, a prize, runners and sameness, convoys, requisition and release). The test sector (`bot-5`) opens with a war of its own; the tests end it first.
- **Not built:** cutters and convoys as hulls.

## 112. Boom and bust
`M5L item 6 · uncommitted · playtest: pending · SPEC 6.9.9, 5.2.3, 5.5`
- `sim/years.ts` `yearStep(s)`: in `turnCalendar` on the 1st after `monthStep`; the month's set from `content/living.ts` `YEARLY` (2 economy, 4 places, 6 polities, 8 orgs, 10 ships, 12 chance), each the history's own function at full yearly odds, on the `politics` and `names` streams.
- Guards while a set runs: her ship and the lender's hulls for the form are marked lost and put back; her hands' homes are -1 and put back.
- `settle`: `governments`, `distances` (a ghost's rows kept), ports merged from `ports(w)` (new ones added; a ghost's set to nothing), a market for each new port (`RUSH.opens`% of target), every `target` from `targets()` (now exported; a ghost's all 0), `fleetOfNote` (`sim/fleet.ts`: new freighters of note join, a band's leave).
- New entries dated this month and pushed to `news` (`systemOf` is exported from `sector/month.ts`).
- Rushes: `GameState.rushes` (`{place, until, entry}`); from a `found` entry (the system's biggest port), a `boom` entry, a place founded in play. `marketDay`: twice the use of `RUSH.goods`, at least `RUSH_LEAST` a day. `rushes(s)`. The dock office's line (`harbour.rush`, `harbour.ghost`); the chart's gold spark (`RaidMarks.rush`), a key entry.
- `content/sector.ts` `MONTHLY.necessities`: the month's crackdown passes them by.
- Schema 20. Goldens `07938559` / `53ef3ed6`.
- Tests: `tests/years.test.ts` (6: a set's month, ten years on with the present whole and hers kept, sameness, a ghost, a rush's use, a freighter joining).
- **Gotcha:** `sec.ports` and `s.markets` now grow in play and hold ghosts: code that wants living ports must look at `places[].abandoned`.
- **Not built:** a rush drawing hands; a ghost's look; winding a place up; her lender failing.

## 113. Orbits
`M5L item 7 · uncommitted · playtest: pending · SPEC 5.11.1`
- `sim/orbits.ts`: `sin10`, `cos10`, `angleOf` (tenths of a degree, from a 91-entry table), `yearOf(r, moon)`, `setOrbits(s)` (in `newGame`, before the trade opens), `bodyAt`, `placeAt`, `orbitDay(s)` (first in `turnCalendar`'s day), `portDistances(sec)` (ghosts too; `years.ts` uses it), `nearest(s, a, b)`.
- `GameState.orbits`: `{ day0, bodies: {r, a0, period, ex, ey}[], places: ({dx, dy} | null)[] }`. `ex`/`ey` hold what the table rounds away, so day 0 is exactly the sector as made. Places founded in play get their offset on the next day.
- `orbitDay` writes `Body.x/y` and `Place.x/y`; `Sector.distances` is a new list every `MOTION.every` (5) days. `fleet.ts`'s route lookup is thrown away when that list changes (and when a lane's days do); the bot's estimate cache is keyed by the same 5 days.
- The system map needed nothing: it draws a ring through each body where it is.
- The course slip: `course.nearest` (`ui/course.ts`).
- Schema 21. Goldens `a8b8ff8d` / `b2267ad8`.
- Tests: `tests/orbits.test.ts` (8: the table, angles, years by distance, day 0 unchanged, a body round and back, a moon, sameness, nearest).
- **Not built:** the course bending to a moving port; lighters by distance.

## 114. Weather
`M5L item 8 · uncommitted · playtest: pending · SPEC 5.11.2`
- `sim/weather.ts` (reads only the state: the fleet and the course import it): `weatherDay(s, now)` (second in `turnCalendar`'s day, after `orbitDay`), `flareIn`, `stormAt`, `liesOver`, `weatherAt(s, place)`.
- `GameState.weather` (`Weather`: kind `flare` | `storm` | `front`, system, place, lane, from, until, more); the `weather` stream.
- A front adds `more` to its lane's `days` and `slow` and takes them off when it ends (`course.ts` and the chart's label follow; `fleet.ts`'s route key has the lanes' days in it).
- `fleet.ts` `fleetDay`: no arrival into a storm; no sailing from a port that lies over. `course.ts` `courseRefused`: `why.storm`. `terrain.ts`: flares `WEATHER.flare.times` as often in a season; `inField` is true in a flaring system (the radio).
- The dock office: `weather.flare`, `weather.storm`, `weather.stormHere`, `weather.front` above the harbour's board.
- Schema 22. Goldens `19c249fe` / `6b9064f5`. The first flight's stream test lets `weather` roll.
- Tests: `tests/weather.test.ts` (5: a year comes and goes and the lanes are as they were, each kind's cause, a front's days, a storm shutting a port to her and to hulls, a flare keeping hulls in).
- **Not built:** comets, a dark beacon, the almanac's forecast, a rough entry in a storm she was already bound for.

## 115. The living lanes, measured
`M5L item 9 · uncommitted · SPEC 6.9.4, 17.7`
- The bots on 20 seeds, before (`775860b`) and after (free / repossessed / dead / stuck; median days to clear): v2 alone 0/12/8/0 → 0/8/12/0; v3 two on wages 0/12/6/2 → 0/10/9/1; v4 alone 9/9/2/0 (480 d) → 11/6/3/0 (300 d); v4 two on wages 4/15/1/0 (571 d) → 10/9/1/0 (379 d); the smuggler (`--upkeep --smuggle`) 4/15/1/0 (659 d) → 7/11/2/0 (350 d). The table and the why are in SPEC 6.9.4; the mail's rise is Q71. Nothing retuned.
- `npm run bot -- --check`: the six runs and the report the same on one thread and on eight.
- The bot's fix on the way: `goAshore` answers a pending event or form first (a port event had ended a wait with the captain outside, and the run stood still).
- The tour's `customs` section lets the inspectors aboard after signing (the declaration's second page, there since 0.2.0; the section had stood still on it), with a new shot, `customs-called`. `clearLaw` (customs between sections, played whole) waits for each page to be taken before going round: it could spend its six tries inside one frame and leave the inspection on, and the next section's Ashore was refused. A section that fails saves `failed.png` and prints the sim's state and the page's errors. Played whole: 139 shots, 135 s, three times running.
- **A v3 run "stuck"** is a captain with no money, no rations, and every creditor declining: the same as before the fleet, not a dead end in the new code (looked at: `bot-2` with two hands, day 172).

## §116. The clerk by her name
`M5L item 11 · uncommitted · SPEC 7.6 · the user, 2026-12-04 (Q71)`
- `sim/mail.ts` `handed(s, here, to)`: how many of a pigeonhole's sacks the clerk will hand her now. `MAIL.hand` *(tuning)*: 20% of the pile to a name of 0, 4% more a point, so the whole pile at `name.good` (20); at least 4 sacks if they are there; what she has aboard from that pigeonhole counts against it. `runBetween(s, a, b)`: a signed run gets every sack. Under `name.noSacks` none, as before.
- `counter(s)` rows carry `hand`; `mailRefused` answers `why.postName` past it. The post office's rows say *The clerk will hand you N of M* (or none) and the buttons take up to that (`ui/port.ts`).
- The bot's `mailTo` and the scenes take `hand`; the first job's postmaster's sacks are what is handed.
- Tests: `tests/mail.test.ts` (a stranger's share, a good name's pile, a signed run, nothing twice); `tests/firstJob.test.ts`.
- Measured with §117 (SPEC 6.9.4): bot v4 alone carries 3,566 sacks a run for 26,135 marks, where it carried 6,308 for 47,816 (3,606 for 25,212 after §119's routes).

## §117. Way stations for the captain
`M5L item 10 · uncommitted · SPEC 10.10 · the user, 2026-12-04 (Q63)`
- `sim/way.ts`: `wayLanes`, `stretchHours`, `stopsOn` (where on the course each call falls), `wayPrice` (18 a unit: `FLEET.wayFuelPercent` 180), `comeAlongside` / `alongsideStep` (`Flight.along`: the lane, the hours left, the chit unsigned), `wayOffer`, `wayFuel` (the `wayFuel` command; cash only; none is an answer), `laneSlots`, and `hullsAtWay` in `sim/fleet.ts` (the fleet's hulls at the same pumps).
- `sim/course.ts`: `estimate(..., calling)` gives `stops` and `stretches` (fuel by stretch; the hours add `FLEET.bunkerStop` 3 a call); `courseRefused(..., calling)`: `why.fuelShort` by the first stretch, `why.tankShort` if any stretch is past the tank; `fuelToRun` (the rest of the trip, and to the next station).
- `plot` and `depart` carry `stops`; `Flight.stops` is the calls left. `flightStep` brings her alongside at each; progress and wear stop while she is; `timeToRun` counts the calls to come and is unknown while the chit waits.
- Contacts (`sim/contacts.ts`): none come while she is alongside; pirates and hunters already closing are `goneFrom(…, 'station')`.
- UI: the course slip's tick (`ui/course.ts`: on by default when she can't cross without and can with), the fuel by stretch and the price; the bunkering chit (`ui/wayChit.ts`: the trip's need, fill, what the cash runs to, none; who else is at the pumps); the top bar's *Alongside*; brass diamonds at the middle of charted lanes and the key's line (`render/map.ts` `wayMark`).
- Tools: the bot (`goes`: straight, calling, or not at all; answers the chit with the trip's need and 8 units over; its report's *way stations* line), `tools/play.ts` (`castOff(to, burn, stops)`; `carryOn` answers a chit), `tools/trouble.ts` `answerChit`; the `waystation` scene (alongside with the chit waiting), a shot in the tour's `fleet` section.
- The bot also waits in port now when her drive can make no way (a reactor shut down that it can't mend), where it had cast off to drift and pay a tow each time.
- Tests: `tests/way.test.ts` (9: the stretches, the estimate, both refusals, the plot keeping the call, alongside, the chit, signed and arriving the same every time, a course that doesn't call passing by, raiders and hunters sheering off).
- Bots, 20 seeds (free / repossessed / dead / stuck; days), M5L items 1-9 → with §116, §117, and §119's routes: v2 0/8/12/0 → 0/11/9/0; v3 two 0/10/9/1 → 0/11/9/0; v4 alone 11/6/3/0 (300) → 12/6/2/0 (311); v4 two 10/9/1/0 (379) → 10/10/0/0 (432); the smuggler 7/11/2/0 (350) → 10/7/3/0 (287). v4 alone calls at a station in 14 of 20 runs (5 calls a run); hauls 45,552 → 76,959 marks a run. `--check` identical. Nothing retuned. (Before §119's fix to the routes, the same code gave v4 alone 13/6/1/0 at 284 days: the difference is seeds going another way, not a rule.)
- *Left:* unplanned calls, credit, going ashore at one, stations raided or shut by a front, the station drawn.

