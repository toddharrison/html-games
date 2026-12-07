# Features: the playtest of 2026-12-05

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. All of it was asked for by the user on 2026-12-05 (the quotes are in SPEC 20's newest block). Every number here is *(tuning)* and provisional. **Schema 25**; goldens `ad3f7745` / `4b1f7dbc`.

## §122. A talk seen going on, and what was said after
`f95d15e · SPEC 12.3, 12.7`
- From the asking until they get up, the top bar leads with *Going to sit down with …* then *Talking with …* (`ui/hud.ts`; it leads because the bar cuts a long line at its end), and the two at the table show the sit's progress (`sim/tasks.ts` `taskProgress`, `'man'` for a talk asked for: `since / TALK.ds`).
- The sit is the listening. `sim/talk.ts` `talkStep` fires the slip and then `reveal`s; the slip (`ev.talk`, past tense) says what they told her (`mateTold`), and its first choice is *Leave it there* (loyalty +5, no reveal of its own: `content/events/crew.ts`).
- Tests: `tests/crew.test.ts` (the talk tests). The tour's `crew` section: `talk-going`, `talk`.

## §123. Opening up takes time
`f95d15e · SPEC 12.3, 12.7`
- `content/crew.ts` `TALK`: `ds` 300, `everyDays` 1, `aboardDays` 2, `restDays` [3, 5, 8, 12], `warm` 70. `CrewFile.opened` (the time of the last thing told, -1 for none).
- `sim/talk.ts`: `readyToTell` (the days aboard, then the rest after each thing told, a third sooner at loyalty 70), `telling` (the next part, `'notYet'`, or null), `reveal` (only when ready). `talkRefused`: once a day with each hand anywhere (`why.talkedToday`; in port it had been as often as she liked). A quiet talk on the watch bill follows the same rule.
- Not ready, the slip says so (`talk.notYet`) and the talk still gives its loyalty.

## §124. Gear handed on, and the locker
`f95d15e · SPEC 11.6`
- `GameState.locker`; `sim/gear.ts`: `LOCKER` (-1, a holder), `gearOf`, `stowGear`, `handRefused`, `handGear` (one of a kind each; the lesser one goes back the way the new one came). Command `hand`.
- `buyGear` stows the replaced one. `sim/crew.ts` `leaveShip`: gear to the locker when she is paid off or content, else it goes with them (`log.gearGone`); the dead leave theirs.
- `ui/gear.ts` `gearSection`: a row a piece, a button a holder (the one it is with marked). On the articles and at the outfitter's.
- Tests: `tests/gear.test.ts` (8). The tour's `trouble` section: `outfitter-gear`.

## §125. Gear sold back
`f95d15e · SPEC 11.6`
- `OUTFITTER.buyBack` 50 (percent). `sim/gear.ts`: `gearBid` (null unless this outfitter sells that kind and quality here), `sellGearRefused`, `sellGear`; `sim/money.ts` `soldGear` (the tally's trade, a `gear` receipt in the shoebox). Command `sellGear`.
- The outfitter's page: *What they would take off you*, the price on the button or *Not wanted here*.

## §126. The first job's slip
`f95d15e · SPEC 4.5.1`
- `sim/firstJob.ts` `readBoard`: opening the job board at any port ticks the step (it had waited for the hand-over).
- `ui/slip.ts`: before the hand-over the slip says the pay and the day due are on the contract in the clip, with a link (`.slip-link.to-contracts`) that opens the contracts held; after, the terms line as before. `content/text/tutorial.ts` `slip.contract`, `slip.contractLink`.
- Tests: `tests/firstJob.test.ts`. The tour's `slip` section: `slip-open`.

## §127. The chart looked at closer
`f95d15e · SPEC 18.3`
- `render/map.ts`: `ChartView` (`k`, `x`, `y`), `WHOLE`; `sectorFrame` and `systemFrame` take a view (`size` is the root of the zoom, for marks and lettering); `CHART_LAYERS`, `ChartShow`, `SHOW_ALL`, each layer gated in `drawSector` / `drawSystem`; `laneAt`, `regionAt` (named sky only), `bodyAt`.
- `ui/mapPanel.ts`: the *Show* ticks, the wheel about the pointer (1× to 6×), a drag to slide (the click after a drag is dropped), *The whole chart*, the pointer's word for lanes, sky, and bodies, and a pinned note (`.chart-note`) for a hull, a lane, a named region, or a body, with gazetteer links where there is a port. Systems still open their map, ports their page.
- The view and the layers are the screen's, for the session; nothing in the sim.
- Tests: `tests/chart.test.ts` (4). The tour's `sky` section: `chart-note`, `chart-near`, `chart-layers-off`.

## §128. The ledger aboard
`f95d15e · SPEC 18.6`
- `ui/ledger.ts`: `ledgerOf` (by account, by month, the net, the days the cash lasts), `createLedger` (the loose papers and *Do the accounts*; the book once written up; *Owing today*). A book on the desk's shelf (`ui/desk.ts` `BOOKS`, `.thing-ledger`), opened from anywhere.
- The lender's page no longer holds the shoebox (`lender.ledgerAboard` says where the book is).
- The tour's `handover` section: `ledger`.

## §129. A month in advance
`f95d15e · SPEC 7.3`
- `Debt.ahead`; `sim/debt.ts`: `aheadSum`, `aheadRefused` (`why.dueFirst`, `why.aheadPaid`), `payAhead` (pays the principal now, remembers the sum), and `payday` meets the bill from it (`letter.billAhead`, `log.billAhead`). Command `payAhead`. The lender's page: the button with nothing due, and a pencil line for what is down.
- Tests: `tests/debt.test.ts`.

## §130. The bar: parties, drinks, an hour's talk
`f95d15e · SPEC 7.2`
- `content/living.ts` `TRUST.drink`, `TRUST.chat`, `vouched`, `vouchAt`. An acquaintance's `drank`, `chatted`, `told`, `nature`.
- `sim/trust.ts`: `barTables` (parties by friends and kin, never rivals), `tableOf`, `vouchedFor`; `standCost`, `drinkChance`, `standRefused`, `stand` (a stranger met by it; rolled on the `trust` stream); `nextTold`, `opensUp`, `natureKnown`, `chatRefused`, `chat` (an hour by `startWait`). Commands `stand` (with `table` for a round), `chat`.
- `ui/bar.ts`: parties boxed with *Stand the table a round*; one button a person, *Sit down with them* / *Get up* (the screen's, no command); a table sheet for strangers too; *Talk business (an hour)* is the old `sit`. `ui/port.ts` `barOpen` (-1 not chosen, -2 got up), so nothing is left offering a table she has left. The market report's row wraps. The notebook shows what she takes them for (`bar.nature`).
- The bots stand no drinks.
- Tests: `tests/bar.test.ts` (8). The tour's `sector` section: `contact-table-hour`, `bar-got-up` (it fails if a table is left open).

## §131. The builder's plate
`f95d15e · SPEC 18.2`
- `plate.line` on three lines (`.plate`: `white-space: pre-line`, centred).

## §133. The log's size
`1ecbfba · SPEC 18.2, 18.3 · the user, 2026-12-05 ("i should be able to expand and contract the log panel on the bottom")`
- `ui/hud.ts`: `Layout.logLines` (3 unless set); `LOG_SIZE` (a line 18.2 px, the frame round them 69.4, usual 3, step 4, at most half the window), `logHeight`, `logMost`, `logLinesAt` (0: fold it), `logStep`. `.log-up` / `.log-down` at the log's head (in place of the one fold button) and `.log-grip` on the panel's top edge (pointer capture; kept on letting go). The height is `--log-h` set on the screen while open (folded, the stylesheet's 44 px). The log draws two lines more than it shows.
- `platform/storage.ts`: `logLines` kept with the layout, a whole number 1 to `LOG_KEEP` or the usual.
- Tests: `tests/save.test.ts` (2 more). The tour's `deck` section: `log-taller`, `log-folded` (it fails if the log doesn't fold from three lines or open again at 124 px).
- *Left:* a key. (Scrolling back: §137.)

## §134. The desk's books four to a row
`1ecbfba · SPEC 18.6 · the user, 2026-12-05 ("make the icons in the desk 4 wide instead of 3")`
- `ui/style.css`: `.desk-shelf` four columns, `--left-w` 212 px (was 190), a shelf name at 9 px and wrapping; three columns under 900 px. Seven books now stand in two rows.

## §135. What lies behind her follows the camera
`1ecbfba · SPEC 18.2 · the user, 2026-12-05 ("the background is not panned and scaled with the ship in the main view")`
- `render/layout.ts`: `DeckLayout.back` (`BackFrame`: the picture's corner, its size, its scale `k` against the fitted view, `pad` of `BACK_PAD` 3 tiles), worked out in `layoutAt`; `inBack(ctx, frame, draw)`.
- `render/deck.ts` `drawDecks` (deep sky, limb, `drawGround`), `render/atmosphere.ts` (`drawField`, `drawDust` take the frame), `render/motion.ts` `createStarfield` (the far sky painted again when the view moves; the stars going by in the frame). The pad's painted lines and the field's white stones stand `pad` in from the picture's edge, so they are where they were when fitted.
- Tests: `tests/layout.test.ts` (3: fitted it is the window and its margin; a tile keeps its spot of it; it covers the window wherever the camera goes).

## §136. The chart kept current
`1ecbfba · SPEC 18.3 · the user, 2026-12-05 ("plotting a course requires a refresh to show the course on the map")`
- The chart drew only on the pointer. `ui/mapPanel.ts` `refresh(now, moving)`, called every frame by `platform/app.ts`: `now` is the course, the flight's ends, and where she is docked (drawn at once); `moving` the hour (at most twice a second).

## §137. The log scrolls back
`1ecbfba · SPEC 18.2 · the user, 2026-12-05 ("the log bottom panel should be scrollable")`
- `ui/hud.ts`: every kept line is in the panel (it was the last few); it keeps to the foot (`logAtFoot`) until she scrolls up, and on a resize. `ui/style.css` `.log`: `overflow: hidden auto`, a thin scrollbar, the first line pushed down by `margin-top: auto` (an end-justified column can't be scrolled up).

## §138. An event before any paper
`1ecbfba · SPEC 14.1 · the user, 2026-12-05 ("i can't click on the sign the declaration ... it changes color but does nothing")`
- The cause: an event rolled on arrival (a harbour fee) waited under the declaration, and the sim takes only `choose` while an event waits, so `declare` was refused.
- `ui/event.ts`: the slip's overlay is `.event-first` (above the others). `platform/app.ts` sets `.event-waiting` on the screen while `s.event`; `ui/style.css` hides `.notice-overlay`, `.trouble-overlay`, `.way-overlay`, `.loan-overlay` under it (hidden, not removed: they come back as they were).
- The tour's `customs` section fires a harbour fee over the declaration and fails unless the paper steps aside and comes back.

## §139. Coming in wakes the ship
`1ecbfba · SPEC 10.6 · the user, 2026-12-05 ("i should wake when we get to port")`
- `sim/body.ts` `wakeForPort` (called by `sim/port.ts` `arrive`): `dozing` cleared unless hurt past `HARM.wake`; the captain's berth task dropped; `log.wokeInPort`. The wait a dozing captain's arrival started is gone. `bodyStep`: nobody drops or nods off docked.
- `tools/bot.ts`: a captain at `FATIGUE.exhausted` or worse sleeps it off at the dock office once a call (the hours the docking used to take).
- Goldens: the autopilot's re-recorded (she drops on the approach and is woken): `ca88443d`, 3,239 ticks (was `4b1f7dbc`, 2,761); the helm's stands (`ad3f7745`).
- Tests: `tests/port.test.ts` (2).
- Bots, 20 seeds, before → after (free / repossessed / dead / stuck; days to clear): v2 0/11/9/0 → the same; v3 two 0/11/9/0 → the same; v4 alone 12/7/1/0 (314) → 13/6/1/0 (305); v4 two 9/11/0/0 (368) → the same (368); the smuggler 11/7/2/0 (299) → 12/6/2/0 (301). Nothing retuned.

## §140. The hull the lender offers, and her price
`1ecbfba · SPEC 8.11, 7.3 · the user, 2026-12-05 (answering Q76)`
- `sim/sector/present.ts` `findStart`: of the candidates, those of `START_HULL.youngest`-`oldest` years (20-45) if any, else all; the most lately come to the lender, as before. `surveyPrice(parts)` for a hull outside those years; `Start.price` was always `SHIP_PRICE`. Numbers: `content/sector.ts` `START_HULL` (usual 72, 1,000 a point, to 500, 60%-130%).
- `ui/logbook.ts`: the bill of sale says `lb.priced.up` / `lb.priced.down` when she was. `principalFor` already took the start's price.
- Over 60 sectors: 24 start on a hull of the usual years (67-79 mean condition, 100,000); 27 on a younger one (105,000-114,000, every part good); 9 on an older (77,000-94,000). A lender seldom has two hulls: the rule changed the hull in 7 of the first 40. *Left (if the spread is still too wide):* lenders holding more hulls, or any lender's hull in the system offered.
- Pinned seeds: `golden-1` (42 years, 100,000) and `tour-121` (29) as they were; `tour-76` and `pirate-89` 109,000 (7 years), `pirate-116` 107,000, `sky-20` 93,000 (51). No hull changed on those; the goldens stand.
- Tests: `tests/sector.test.ts` (2); `tests/debt.test.ts` reads the start's price; `tests/inspection.test.ts` (a first cargo of livestock covered for the compartment); `tests/bot.crew.test.ts` runs 60 days (its hull is on a long haul over the 1st).
- Bots, 20 seeds, before (§139) → after (free / repossessed / dead / stuck; days to clear): v2 0/11/9/0 → 0/10/10/0; v3 two 0/11/9/0 → 0/15/5/0; v4 alone 13/6/1/0 (305) → 12/5/3/0 (327); v4 two 9/11/0/0 (368) → 7/13/0/0 (358); the smuggler 12/6/2/0 (301) → 13/7/0/0 (318). Of the 20 seeds 11 start at 100,000, 6 dearer (105,000-111,000), 3 cheaper (81,000-87,000). Nothing retuned.

## §141. Papers drawn again only when they change
`1ecbfba · SPEC 18.3 · the user, 2026-12-05 ("buttons flicker when i hover over them")`
- The cause: `ui/port.ts` `keyOf` held `s.time`, so with the clock running in port (a fault outstanding, hours being passed) the page was rebuilt every step: every button new under the pointer, its hover starting over, and a click lost when it fell between two. Now the hour, the started days at the berth, and whether the yard is busy. `ui/wayChit.ts` the same (the hour).
- `ui/hud.ts`, `ui/desk.ts`: titles (the pace button, the voyage line, the purse, the shoebox) and the shoebox's count written only when they change.
- The tour's `port` section (played by name) puts a fault on her with the market open and fails if the page's first button is replaced.
- **Gotcha:** a page's key takes what it shows of the time, never `s.time` or `s.tick`.


## §142. The inspectors walk the cargo
*Built 2026-12-05 (night), the user: "inspectors should not always move to the left-hand cargo tie-down, but actually move and inspect the cargo". SPEC 13.4.*
- Where the open hold's goods stand is worked out in the sim (`sim/stowage.ts`: `bayOrder`, `stowQuarters`, `holdStands`, `panelStand`); `render/cargo.ts` draws from the same quarters, so they look where the crates are drawn.
- The party works from the doors in: a glance at each stack (`INSPECTORS.glance`, 6 s), the look and its verdict at the deepest (`INSPECTORS.look`), then each compartment from a stand along the hold's sides. The second inspector goes on to the next stack. Stops: `-2 - n` a glance, `-1` the hold's look, `k ≥ 0` compartment k (no schema change).
- `tests/standing.test.ts` ("the inspectors walk the cargo").

## §143. Standing room
*Built 2026-12-05 (night), the user: "people should avoid ending on the same space as another person, but can pass through their space". SPEC 9.1.*
- `sim/standing.ts`: `freeNear` (the nearest tile nobody stands on or walks to, never a door or ladder, within `STAND.reach` 6), `sendNear`, `heldBy`, and `standStep` each step before walking: two at rest on one tile are parted, the one with nothing to do stepping aside (a repair's work moves with them).
- A walk order onto someone stops beside them; a hand whose post someone is working stands by beside it and takes it when it is free; the inspectors never stop on one tile. Pathfinding is unchanged: people walk through each other.

## §144. The watch stands down in port
*Built 2026-12-05 (night), the user: "crew should stop their watch bill tasks when in port, and return to their regular locations". SPEC 10.3.*
- `sim/orders.ts` `standDown`, called by `arrive`: each hand leaves what the bill had them at (a station not their post, a bunk, the bench, the beasts, open-ended maintenance) and goes back to their post. An order holds, and so does work on a fault. Logs `log.stoodDown`.

## §145. The worlds on the chart
*Built 2026-12-05 (night), the user: "on the chart it should visually show the different types of planets". SPEC 18.3, 5.10.3.*
- `render/worlds.ts`: `worldKind` (shared with the deck's view beneath her), `drawWorld`: living (seas, land, ice caps, cloud), dry (uplands, dunes), bare rock and moons (craters), ice (cracks), ember (glowing splits), giants (bands, a storm, some ringed). Lit from the star's side; drawn larger as the system view zooms.
- The hover and the pinned note say what each looks like (`map.body.looks.*`).

## §146. The clerk reads ahead
*Built 2026-12-05 (night), the user: "why does the map sometimes regenerate after it completes?". SPEC 5.2.8, 5.7.*
- A sector that fails SPEC 5.7's checks is made again from a derived seed; 26 of 60 sectors were made again at least once (fewer than two governments 24, a good not made 9, too few free ports 9, no start 8, too few yards 5). The player used to watch a whole history and then see it start over.
- `ui/generating.ts` now runs a second copy at full speed in each frame's spare 6 ms; the watched history never passes it, and when the read-ahead fails the watched one is dropped for the next attempt with the reason (`whyAgain`, `gen.why.*`). `beginGeneration(..., { from })` starts at an attempt (the same sector as reaching it the long way).
- The tour's `form` section prints the line and fails if the years go backwards.

## §147. A lender's lot
*Built 2026-12-05 (night), the user: "lenders should hold several hulls". SPEC 8.11.*
- `ORGS.lenderLot` 3, `lotReach` 2, `lotPurse` 100, `lotOldest` 50 *(tuning)*: a lender sells only what it holds beyond its lot (and anything over 50 years), and a hull sold within two lanes goes to a lender short of its lot with the money (`sim/sector/ships.ts` `lotOf`, `lotBuyer`, `sellOn`; chronicle `bought`; the bill of sale's `lb.how.bought`).
- Hulls on a lot carry nothing: they don't count against the yards' merchant limit and aren't in the fleet (`sim/fleet.ts` `onLot`).
- 60 sectors: the start's lender holds 1 hull in 2 (was 22), 2-3 in 47; the start hull of 20-45 years in 55 (was 24), younger 3, older 2; merchant hulls afloat 26.9 (was 19.9), working 16.6 (was 16.4).
- Every seed's history changed: the pinned seeds moved (tour-76 → tour-361, tour-121 → tour-372, pirate-89/116/47 → pirate-77); the lift's test on `live-1` (was `live-21`); the tables let back tested on `tour-372`'s commune (a congregation never opens them); goldens `b8fe6a08` / `c2f0125e`, the first job now to port 6.
- Bots, 20 seeds, before (§140) → after §141-§148 (free / repossessed / dead / stuck; days to clear): v2 0/10/10/0 → 0/13/7/0; v3 two 0/15/5/0 → 0/11/9/0; v4 alone 12/5/3/0 (327) → 13/7/0/0 (269); v4 two 7/13/0/0 (358) → 13/5/2/0 (359); the smuggler 13/7/0/0 (318) → 6/8/6/0 (340). The 20 sectors are all new, so a seed's run isn't the run it was. The smuggler's fall is the bot's own (KNOWN.md): nothing in its policy changed. Nothing retuned.

## §148. The last year's record dated to the start
*Built 2026-12-05 (night). SPEC 5.5.*
- `sim/sector/present.ts` `settleDates`, from `newGame`: the history's last-year entries are dated month 1, the day she signs; a month's entry in play could otherwise cite a cause dated later in the year (`tests/month.test.ts` caught it with the new histories).

## §149. The smuggler's loads fit, and a port's name clear of its star
*Built 2026-12-06, the user: "fix the smuggler bot and the label". SPEC 17.7, 18.3.*
- The smuggler bot takes a fence's load only if all of it goes behind the panels (`tools/bot.ts` `hideRoom`, in `jobsTo`), and `stowLoads` spreads a load over as many compartments as it needs. Before, it stowed what fitted and declared the rest, banned where it went.
- Bots, 20 seeds, the smuggler before → after (free / repossessed / dead / stuck; days to clear): 6/8/6/0 (340) → 8/6/6/0 (276); arrested in 6 runs → 3; a smuggled load run in 4 runs → 1 (an ex-smuggler's 6 t seldom holds what a fence offers). The six deaths are the same six seeds and none is the load's doing (KNOWN.md). The other bots carry no such loads: their numbers stand.
- In the system view a port's name is written to the right of its mark unless a star would lie under the letters; then to the left, and with a star on both sides, below (`render/map.ts` `portLabel`, `starGlare`).
- `tests/bot.upkeep.test.ts` (the load left on `bot-4`, one run unseen on `bot-8`), `tests/chart.test.ts` (no name across a star in any system of `tour-361` at three zooms).

## §150. Pinned seeds, found again by a command
*Built 2026-12-06, the first item of the ships' checklist (the histories are about to change several times). SPEC 17.6.*
- `src/tools/pins.ts` `PINS`: `scene`, `banned`, `pirates`, `raids`, `sky`, `lift`, `living`, `noBullock`, `bothClasses`. `src/tools/pinRules.ts` `PIN_RULES`: what each must offer, asked of any seed (`scenePlays`, `scenesHold`: every scene plays, checks, and replays, or fails as its `mayFail` says it may).
- `npm run repin` (`scripts/repin.ts`, `repinWorker.ts`; worker threads): keeps a pin whose rule holds, else tries `<from>-1` upward and writes the file; `--check`; `--goldens` records the golden replays again in place; `<pin...>` for some. All nine checked in 16 s; three broken on purpose were found in 20 s.
- A scene has a `pin` and plays on it when no seed is named (`sceneSeed`; the dev page's `?scene=pirates` needs no `&seed=`); its messages name no seed.
- The tour (`scripts/tour.mjs`) and the tests read `PINS`; `tests/scenesSuite.ts` asks the same rules. The mail tests' `tour-64` and the tests' many plain seeds (any sector will do) stay as written: give one a pin and a rule when a history change breaks it.
- Not done: the tour played through from the form isn't in the `scene` rule (it needs the browser), so after a repin of `scene` run `npm run tour` once.

## §151. Her own plan, and her numbers from it
*Built 2026-12-06, item 2 of the ships' checklist. SPEC 8.12, 8.9. Schema 26 (older saves are refused, as at every bump).*
- `s.ship.decks` (her plan's data: a copy of her class's drawing at the start) and `s.ship.decksKey` (`planKey`: her class and a hash of the data); `s.ship.plan` stays her class. `sim/plans.ts`: `planOf(s)` compiles and checks her plan once a key (its `id` is the key, so the lookups kept by plan id in `upkeep.ts`, `tasks.ts`, `hazards.ts` hold for a changed plan); `setPlan(s, decks)` gives her a changed one, or throws and changes nothing if it fails `sim/plan.ts`; `getPlan(cls)` is still a class's drawing.
- Every read of her plan in the sim, the screens, the tools, and the tests goes through `planOf` (54 places).
- `measure(plan)`: bay tiles, sleeping places (bed and bunk use spots), tiles of fuel tank, tiles of racks, shelves, and cold store. `statsOf(s)` (and `shipClass(s)`, which every reader of the hold, tank, berths, and stores already used): her class's numbers in proportion; kept by the key and by the class's table as it stood (a test retunes it).
- Nothing moved: the bots are as they were (v4 alone 13/7/0/0, 269 d, the same 20 s); the goldens' hashes changed with the state (`e8833acb` / `261c3ccd`, the commands the same), recorded by `npm run repin -- --goldens`.
- `tests/ownPlan.test.ts` (5): the three classes exact; a save loaded; a bunk out and a locker on the cargo floor; a plan without a helm refused; a retuned table followed.
- *Done with the ship trade (§164): they read her hull's class, `s.ship.plan`.* Was left for item 14: `RACKS` and `MEDICAL.room` are still read by the form's class (`s.setup.applicant.shipClass`) in `sim/yard.ts`, `render/deck.ts`, `ui/port.ts`, `ui/hud.ts`; they want `s.ship.plan`.

## §152. The Sumpter's plan
*Built 2026-12-06, item 3 of the ships' checklist. SPEC 8.9.1, 8.1.*
- `src/content/ships/sumpter.ts` (`SUMPTER`, in `PLANS`): two hulls joined by a neck, in a 25 x 31 frame. Forward, the house on two decks (bridge, head, medbay, cabin, quarters above; airlock, suits, sensor bay, workshop, and mess below); the neck one passage wide with the fuel in saddle tanks either side; aft, the body on one deck (the hold 15 x 10 under a flat roof with the derrick and two radiators on it, then the plant, the engine room with the drive on her centreline, and the reactor's room). Lift pods on the house and the body's quarters, wings aft, the collar at the port bow. Passes `sim/plan.ts`; 110 bays, 7 berths. Fixture ids as the Dray's where the sim names a station.
- **Redrawn the same day** (the user: "the ships should look different from each other. maybe for the sumpter a forward and an aft section. with a narrow connection. move the fuel tanks, etc."): v1 was one hull, house aft, wings amidships, and read as the Dray from above. The rule is in SPEC 8.9.1: every class has a silhouette of its own.
- `CLASSES.sumpter` (100 t, 7 berths, speed 85, 14 a day, tank 300, stores 280, upkeep 120, 160,000), `RACKS` 10, `MEDICAL.room` 12: every number provisional.
- A plan and its numbers only: no hull of the class is built by the history, works in the fleet, stands on a lot, or is on the form until item 7. Seen in the builder (`/builder.html?ship=sumpter`) and the tour's `builder` section (`builder-sumpter`).
- `tests/deck.test.ts` and the plan loops in `supplies.test.ts` and `medical.test.ts` take her in with `PLANS`.

## §153. The Hackney's plan, and a longer hull allowed
*Built 2026-12-06, item 4 of the ships' checklist. SPEC 8.9.1, 8.1.*
- `src/content/ships/hackney.ts` (`HACKNEY`, in `PLANS`): twin hulls side by side in a 24 x 27 frame (the user: "twin hulls side by side might be interesting for one"). The port hull is the passengers' (the saloon, five cabins off a side passage), the starboard hull the freight's (sensor bay, suit locker, airlock, mail room, hold); the bridge deck above joins them with a ladder into each, and the engine section joins them at the stern (two drives, the reactor between). One belly tank between the hulls. Passes `sim/plan.ts`; 28 bays, 14 berths.
- `CLASSES.hackney` (25 t, 14 berths, speed 120, 11 a day, tank 150, stores 420, upkeep 110, 150,000), `RACKS` 8, `MEDICAL.room` 12: every number provisional. A plan and its numbers only until item 7.
- **Two room kinds:** `stateroom` (a passenger's cabin, painted "Cabin") and `mailRoom`, each with its floor (`render/palette.ts`), its lamps (`render/atmosphere.ts`), its name (`content/text/ship.ts`), and a place in the builder's list.
- **What the sim takes first of a kind:** the captain's bed is the first `bed` (`crew.ts` `captainBed`) and her desk the first `desk`, so a passenger's berth is a `bunk` (one use spot for a single) and the mail room has no desk. Two tables (the mess's and the saloon's) and two drives (`drive`, `driveStar`) are fine: a table is any `table` station, a drive fault picks among the component's fixtures.
- **The squat rule loosened** (the user: "you can also relax some of the length limitations"): `tests/deck.test.ts` allows a plan two fifths longer than wide (was a fifth). The Sumpter took her tenth row of hold back (25 x 31, 110 bays).

## §154. The Tun's plan, casks and pumps
*Built 2026-12-06, item 5 of the ships' checklist. SPEC 8.9.1, 8.2.*
- `src/content/ships/tun.ts` (`TUN`, in `PLANS`): a tanker in a 25 x 31 frame. A bow pod (sensor bay), a spine one passage wide and fifteen long with six casks hung on it and a radiator down its back, and the house aft on two decks (bridge, head, medbay, cabin, mess, quarters above; pump room, workshop, suits, airlock, plant, engine room below). Passes `sim/plan.ts`; 5 berths, no hold room and no bays.
- **Two fixture kinds:** `cargoTank` (outside, drawn as a hooped steel cask; a suited hand can walk on it: `sim/deck.ts` `WALKED_ON`) and `pump` (inside, the cargo pumps), both of the cargo gear (`KIND_COMPONENT`), each with its glyph, its name, and its drawing (`render/fixtures.ts`).
- **Her hold is her class's number.** `statsOf` scales a hold by bays, and with none drawn it leaves the class's 120 t; the casks are outside mounts, which no refit moves (SPEC 8.12), so nothing is lost by it.
- `CLASSES.tun` (120 t, 5 berths, speed 70, 16 a day, tank 400, stores 200, upkeep 110, 170,000), `RACKS` 8, `MEDICAL.room` 8: every number provisional. A plan and its numbers only until item 7.
- `tests/deck.test.ts`: a plan has a hold with bays or casks and no bays, never both.
- **Not built, for item 7 and the ship trade:** liquids only; the casks' fill drawn (a fuel tank's sight glass is `render/supplies.ts`); what in play takes a hold room for granted when she is hers (stowing and the cargo's drawing, the inspectors' walk, hidden compartments, the tie-downs; the berth's ramp already falls back to the lock: `render/berth.ts`).

## §155. The Mule's plan, a winch and a hitch
*Built 2026-12-06, item 6 of the ships' checklist. SPEC 8.9.1, 8.2.*
- `src/content/ships/mule.ts` (`MULE`, in `PLANS`): a tug on one deck in a 27 x 21 frame, wider than long. The hull in the middle (bridge with the airlock off it, cabin, quarters, galley, head, the engine room across her with the reactor, a little hold) and a nacelle that is all drive out on an arm either side, reached by a crawlway; the tow rides astern between the two flames. Passes `sim/plan.ts`; 12 bays, 4 berths.
- **Two fixture kinds:** `winch` (inside, the towing winch, in the hold) and `towHitch` (outside, on the stern), both of the cargo gear (`KIND_COMPONENT`), each with its glyph, its name, and its drawing (`render/fixtures.ts`). Neither is a station yet: the tow is the fleet's until item 7 and the captain's in 7a.
- `CLASSES.mule` (8 t, 4 berths, speed 100, 12 a day, tank 140, stores 140, upkeep 100, 110,000), `RACKS` 6, `MEDICAL.room` 6: every number provisional. A plan and its numbers only until item 7.

## §156. The Cutter's plan, the brig, and every outside part within reach
*Built 2026-12-06, item 8 of the ships' checklist. SPEC 8.9.1, 8.6.*
- `src/content/ships/cutter.ts` (`CUTTER`, in `PLANS`): the patrol hull on one deck in a 25 x 26 frame, an arrowhead whose hull widens in four steps: the bridge; the cabin, the brig, and the head; the boarding lock with the ready room, the mess, and the medbay; the quarters and a small hold; the engine room across the stern with two drives. Passes `sim/plan.ts`; 10 bays, 8 berths.
- **A room kind:** `brig` (floor, lamps, name, the builder's list). Its bunk is a berth like any other.
- `CLASSES.cutter` (10 t, 8 berths, speed 160, 14 a day, tank 200, stores 240, upkeep 130, 180,000), `RACKS` 6, `MEDICAL.room` 10: every number provisional. A plan and its numbers only: the history's cutters and the scope's are as they were until item 11.
- **Every outside part can be got to** (`tests/upkeep.test.ts`): each outside fixture of a part, on every ship, has a place a suited hand can stand to work on it and a way there from the lock, and at least one bell has. Two plans failed it as first drawn: the Cutter's radiator lay between her bells on the last row of her frame, and **the Mule's radiators and aft thrusters, down her nacelles' outer sides, walled off the only way aft**, so her wings, elevons, bells, and hitch could not be reached (committed so in `5cb0474`; moved to her stern here).
- Outside, a hand walks the squares next to the hull, superstructure, or another outside fixture, inside the plan's frame (`sim/deck.ts` `markOutside`): leave a column of the frame clear where a hull runs to its edge, and keep what blocks (lift engines, radiators, thrusters, bells) from closing a way round.

## §157. The Mastiff's plan, armour, a magazine, hardpoints
*Built 2026-12-06, item 9 of the ships' checklist. SPEC 8.9.1.*
- `src/content/ships/mastiff.ts` (`MASTIFF`, in `PLANS`): a gunboat on two decks in a 25 x 28 frame, a lozenge with a hull two bulkheads thick all round. The citadel above (bridge, cabin, mess, quarters, medbay, a small berth, head); below, the sensor bay, the magazine, a small hold under a belly hatch, the plant, suits, the airlock in a notch in her armour, the workshop, and the engine room narrowing to one drive in her tail. Passes `sim/plan.ts`; 10 bays, 12 berths; every outside part within reach (§156).
- **A room kind:** `magazine` (floor, lamps, name, the builder's list); its lockers are lockers.
- **A fixture kind:** `hardpoint` (outside), an empty gun mount with its drawing (`render/fixtures.ts`), glyph, and name. It belongs to no part: nothing wears, faults, or is repaired there until M6 gives a hull guns. Four on her; none drawn on the Cutter.
- `CLASSES.mastiff` (15 t, 12 berths, speed 110, 20 a day, tank 360, stores 360, upkeep 160, 260,000), `RACKS` 12, `MEDICAL.room` 14: every number provisional. A plan and its numbers only until item 11.
- The armour is drawn, not felt: nothing in the sim reads a hull's thickness (fights are text, SPEC 15). For M6.

## §158. The Palfrey's plan, the stateroom in the bow
*Built 2026-12-06, item 10 of the ships' checklist, the last of the seven plans. SPEC 8.9.1.*
- `src/content/ships/palfrey.ts` (`PALFREY`, in `PLANS`): a dispatch boat and official yacht on one deck in a 21 x 29 frame, a teardrop: a round bow, widest at the shoulders, narrowing in steps to one bell. The stateroom in the bow (kind `stateroom`, §153), the bridge behind it to port, the captain's cabin and the mail room (kind `mailRoom`, §153) to starboard, then mess and quarters, head and medbay, suits and airlock, the hold across her, the engine room. Passes `sim/plan.ts`; 14 bays, 6 berths; every outside part within reach (§156).
- No new kind of room or fixture. The stateroom's bed is a `bunk` for two and listed after the crew's (the captain's bed is the first `bed`); its table is a `table` listed after the mess's, as the Hackney's saloon table is.
- `CLASSES.palfrey` (12 t, 6 berths, speed 150, 11 a day, tank 180, stores 200, upkeep 110, 150,000), `RACKS` 5, `MEDICAL.room` 8: every number provisional. A plan and its numbers only until item 11.
- **Left for item 11:** the mail room is only a room (the government's mail is not yet a thing she carries apart from the post's sacks, §153), and nobody is yet the passenger the stateroom is for.
- A hull that steps in needs the bulkhead across the step to run the wider width (`sim/plan.ts` `unsealed` counts a corner): her three do.

## §159. The commercial four in the history, the fleet, the lots, and the form
*Built 2026-12-06, item 7 of the ships' checklist. SPEC 8.9.1, 6.9.1, 8.8, 4.5. Every number provisional (SPEC 20's block; Q77, Q78).*
- **The history** (`sim/sector/ships.ts` `classAsked`; `content/sector.ts` `SHIPS.asks`, `longLane` 15, `muleYears` 12): a port's order is a class by weight, and a class there for a cause cites it beside the yard's entry: a Sumpter, and more Bullocks, on a charted lane of 15 days or more; a Tun where fuel or ice is made in the system or the port is a depot; a Hackney at a crowded place or a capital; a Mule, lying at her yard, where a hull was lost by accident within a lane in 12 years. One Tun and one Hackney to a port, one Mule to a yard. A Hackney and a Sumpter can carry a colony's settlers (`CARRIERS`). `ORGS.shipPrice` and the chronicle's class names for the four.
- **Every seed's history changed.** 20 sectors, hulls of note afloat a sector: Dray 9.7, Whippet 5.3, Sumpter 3.2, Tun 2.4, Mule 2.4, Hackney 2.3, Bullock 2.2 (before: 11.7, 7.3, and 6.0 Bullocks).
- **The lots** (`sim/sector/present.ts`): `Sector.others` holds a hull of each trade class a lender can offer (`findStart(w, relaxed, cls)`), `startFor` reads any of them, and `heldForHer` keeps them all out of the fleet. Of 20 sectors a lender offers a Whippet in 17, a Sumpter 15, a Hackney 15, a Bullock 14, a Tun 13, a Mule 11.
- **The form** (`ui/setup.ts`): the seven trade classes (`TRADE_CLASSES`, `content/ships/classes.ts`), the Bullock behind its unlock, the four new ones open, each *if a lender has one* (where none has, she gets the Dray, as before, and nothing says so). `Setup.applicant.shipClass` is a `TradeClass`; a form naming any other class reads as a Dray.
- **The fleet by class** (`sim/fleet.ts`, `content/fleet.ts`): tramps are fitted out in six classes; a **Tun** weighs and takes only fuel and ice (`takes`, from `ClassData.carries`); a **Hackney** is a packet (`withFares`): fares up to her berths less a crew of 4, by the mail's rate between the two ports, 40 marks a fare a day, the sacks for that port with them, freight after, and she sails on fares alone (`Hull.fares`); a **Mule** never trades, and every port with a yard has one (the chronicle's, else a tender fitted out by `fitOuts`). Costs, turnarounds, the war's runners, the raiders' odds, the scope's ranges and speeds, wrecks' yields, and the chart's hull sizes each have the four.
- **The tow is a Mule** (`sim/fleet.ts` `tugFor`, `sim/adrift.ts`): the nearest yard tug in her berth by the route's hours answers a call; the log names her, her master, and her port (`log.towCalledTug`, `log.towedBy`); she is `out` and off her harbour's board until the tow is in. With none free the tow is as before. Hours and fee unchanged (Q78).
- **A Tun in her hands** (`sim/course.ts` `holdTakes`): only fuel and ice come aboard, at the market, the board, a fence's, a creditor's job, an event, a wreck, and the first job (*tanks only*); no mail sacks. **The first job is no more than her hold** (`sim/firstJob.ts`: a Mule's is 8 t of the 20). Her six casks fill one after another, each with a sight glass (`render/supplies.ts` `casks`, 24 steps).
- **Scenes:** `?scene=sumpter`, `hackney`, `tun`, `mule` beside `whippet` and `bullock` (one table, `CLASS_SCENES`), on the pin `everyClass`; the tour's upkeep section shoots all six.
- **Pins:** `everyClass` (was `bothClasses`), and new ones with rules for situations tests had written as bare seeds: `bands`, `border`, `customs`, `smugglerLeaves`, `smugglerRuns`. Moved by the history: `scene` tour-23, `banned` tour-51, `pirates` and `raids` pirate-181, `sky` sky-20, `lift` live-20, `living` tour-1, `noBullock` pirate-2, `everyClass` tour-64. Goldens re-recorded (`a657e87e` / `04c8a629`; the first job goes to port 0).
- **Measured, the fleet** (10 sectors, 60 days of play, a sector), before → after: hulls 103 → 133 (Whippet 68 → 72, Dray 31 → 27, Bullock 5 → 4; Hackney 13, Mule 10 of which 9 tenders, Sumpter 6, Tun under 1); tons landed 3,807 → 4,036; 73 packet sailings carried fares, 9 each.
- **Bots, 20 seeds, before (§148, §149) → after** (free / repossessed / dead / stuck; days to clear): v2 0/13/7/0 → 0/10/10/0; v3 two 0/11/9/0 → 0/13/7/0; v4 alone 13/7/0/0 (269) → 9/7/4/0 (392); v4 two 13/5/2/0 (359) → 8/11/1/0 (376); the smuggler 8/6/6/0 (276) → 7/9/4/0 (284). The 20 sectors are all new, so a seed's run isn't the run it was; v4's four deaths are hunger on a long leg under way (KNOWN.md), none adrift. **The keeper clears less often and later:** not traced to a cause (new sectors, or a fleet a third bigger taking the freight). Nothing retuned.
- Bot v4 with two hands for 200 days in a Sumpter, a Hackney, a Tun, and a Mule threw nothing; it has no policy for any of them (a Tun's bot sits idle: it doesn't trade fuel or ice). Item 15.
- **Not built** (KNOWN.md): fares and a tug's absence show nowhere but the log and the board's in-port list; a Hackney's passengers aren't people; the Mule's winch and hitch aren't stations (7a); the first hull's price is one number for every class (Q77).
- Tests: `tests/classes.test.ts` (9); 1361 in all.

## §160. Distress calls
*Built 2026-12-07, item 7a of the ships' checklist. SPEC 6.9.10, 8.8. **Every number provisional and not yet settled with the user** (`content/distress.ts`; SPEC 20's block; Q78-Q81).*
- **A hull in trouble** (`sim/distress.ts`; `distressDay` after `raidDay` each day; the `distress` stream): a hull under way stops where she is for a cause that is there (a breakdown by her class's upkeep and a ship of note's years, one in 20 a fire; a flaring star; a port that sent her out short of fuel; a band that robbed her: `robbedOf` from `sim/raids.ts`) and calls (`GameState.calls`, a `Call`; `Hull.stop`, `lost`, `tow`). `hullWhere` holds her place; `hullsNear` leaves her out; `fleetDay` doesn't arrive her; blockades leave her be.
- **Who comes** (`callDay`): a port hears within 96 hours of the way of a living port, not through a field or a flare (`heardAshore`); any hull on her water passes the call on. Heard, the Mule with the fewest hours to her (`tugForHull`, `hoursToHull`; within 240) puts out and tows her to the nearer end of her voyage at 60% pace for 800 + 40 an hour off her purse (`takeInTow`), 3 days in the yard after; a passing hull stands by at 6% a hull a day (`stoodBy`); a fire is people taken off or not; after 12 days (2 for a fire) she is posted missing (`lose`: off the fleet, a `'missing'` record for the board's overdue list, the chronicle's `lost.adrift` / `lost.fire` / `lost.burned` with a wreck for a ship of note, `hull.*` for a tramp, the news).
- **The harbour board** (`harbourBoard`, `ui/port.ts`): a stopped hull past her day is *overdue*; one towed in reads *towed in by the …* (`Movement.towed`).
- **The captain's strip** (`distressHour` each hour under way; `content/events/distress.ts`, `content/text/distress.ts`): event `distress.call` with who she is, what is wrong, where she lies (`offCourse`: in the system, or within 36 hours ahead or astern on her lane), the hours it costs, and what the board at the port she left said of that name (`boardSaid`). *Stand to her* sets the trip back by the hours (`loseHours`) and fires the alongside paper (`distress.spares`, `distress.fuel`, `distress.off`); *Carry on* marks the call passed. New `Cond` and `Effect` kind `aid` (`aid`, `aidRefused`; a refused choice says what she is short of).
- **Alongside:** a spare and 4 hours on a mechanics check (700 marks if she goes), fuel from her own tank at three times its price, rations for 6 days (the call lasts 6 longer), people off a fire as fares to her own port (250 a head, as many as she has berths), and in a Mule the tow to her own port at 60% pace for the tug's fee (`Flight.tow`, `progressRate`, `towedIn` at `arrive`). Thanks: trust with a ship of note's captain (+15, met by it; +5 for trying), a notable moment, the chronicle's `stoodBy.ship` / `stoodBy.hull` as news, `Tally.stoodBy`. Passed by and she lives: the log's word from her master, trust -10 (`Tally.passedBy`).
- **A lure** (`lureCall`, from `sim/contacts.ts` where a band's raiders would have come, 30%): the same strip in the name of a hull the band took or one lying in port; stood to, its raiders are 60 km off and known (`springLure`, `Tally.lured`); passed by, nothing.
- **Her own call** (`sim/adrift.ts`): the tow's log line gives the Mule's hours; a ship comes by only when a hull of the fleet is making way on her water (`passer`), and the paper names her and her class. The tow's hours are as they were: the Mule's real passage was built, measured, and taken out (Q78).
- **Scenes:** `?scene=distress` (the strip), `alongside` (stood to), `lure` (a false call stood to, the raiders on the scope), on pins `distress` (tour-1) and `lure` (pirate-207); the tour's fleet section shoots the three. `pirates` moved to pirate-207 (on pirate-181 the one raid became a lure the scripted captain passed by), `smugglerRuns` to bot-13 (the bot's run changed). Goldens re-recorded (`4602ffdc` / `eb2f83e2`). Save schema 27.
- **The bots** stand to a call that costs 6 hours or less when their stores will see everyone in with a day over; alongside they try the drive at 50% or better, take people off if they can feed them, tow in a Mule, and give neither fuel nor rations. The scripted player carries on.
- **Measured, the fleet** (10 sectors, 120 days, nobody at the helm, a sector): 51 calls (breakdowns 80%, dry tanks 17%, fires 4%, robbed 2%); a passing hull stood by 53%, towed in 40%, lost 7% (fires with the people taken off 9 in 10; 1.4 hulls posted missing); a tug put out for 3 calls in 4, 111 hours off on average; a call lasts 3.8 days.
- **Bots, 20 seeds, before (§159) → after** (free / repossessed / dead / stuck; days to clear): v2 0/10/10/0 → 0/10/10/0; v3 two 0/13/7/0 → 0/14/6/0; v4 alone 9/7/4/0 (392) → 10/6/4/0 (452); v4 two 8/11/1/0 (376) → 8/11/1/0 (374); the smuggler 7/9/4/0 (284) → 6/11/3/0 (341). The keeper hears a call about once in seven trips (a run: 59 trips, stood by 6, passed by 1 or 2; lured 0, since it meets pirates once a run). **A first build did worse and was changed** (v4 two 7/6/7/0, seven dead of hunger): the captain's tow on the Mule's real passage (a 23-day wait in one run), taken out (Q78); and the bot answering calls on a leg with no stores to spare, so it now answers only with a day's over. Nothing else retuned.
- **Not built** (KNOWN.md): nobody stands anywhere for any of it (the repair, the fuel line, the Mule's winch and hitch: events, not bodies on the deck); the hull alongside isn't drawn; standing to takes no time on the spot; people taken off aren't people; a tramp's master can't be known; nothing of a call shows on the chart; no story or rumour is made of a rescue or a passing by.
- Tests: `tests/distress.test.ts` (21); 1403 in all.

## §161. Government hulls
*Built 2026-12-07, item 11 of the ships' checklist. SPEC 8.9.1, 8.11, 10.7, 6.9.7. **Its numbers and several readings are provisional** (`SHIPS.navy`, `PATROL`; SPEC 20's block; Q82-Q85).*
- **Classes** (`content/ships/classes.ts`): `GOV_CLASSES` (cutter, mastiff, palfrey), `OWN_CLASSES` (the seven trade classes and those: every class with a plan, what she may own and what may be alongside), `isGov`. `ShipClass` is `TradeClass | GovClass | 'colony'`. They are in no table keyed by `TradeClass`: they carry nothing and are no hull of the fleet.
- **The history** (`sim/sector/ships.ts`): `navyYear` for each living government each year (a cutter at war, with none, or with smuggling of late; a Mastiff at war or under threat from a neighbour; a Palfrey at the capital), `buildNaval` (entries `built.cutter`, `built.mastiff`, `built.palfrey`, each citing its cause and the yard), `surplus` (entries `surplus.peace`, `surplus.debt`, `surplus.years`, then `sellOn` to the lender `lotBuyer` found; a lot takes one of a government's kind; a lender letting one go that no lot takes scraps her). The merchants' count, a band's raid, a blockade runner, and a hand's service ship leave a government's kind out (`isGov`); a battle names a cutter or a Mastiff; a wrecked Mastiff carried arms. Navy names for all three.
- **The lot and the form** (`sim/sector/present.ts`, `sim/setup.ts`, `ui/setup.ts`): `findStart`, `startFor`, `heldForHer`, and `Sector.others` take any of `OWN_CLASSES`; `Start.how` `'surplus'` where the lender's purchase cites a striking off, and the logbook's bill of sale says so (`lb.how.surplus`). The form lists ten classes (nine until the Bullock is unlocked).
- **Remembered** (`sim/contacts.ts` `oldNavy`): the last government to own her, the name she had then, and the year, if it still stands. Its patrols ignore cover when they roll to come, and `madeOut` logs `log.contact.remembered` when one makes her out.
- **Contacts by class** (`sim/contacts.ts`, `content/trouble.ts`): `patrolHull` (a ship of note of the navy by the day, a Mastiff where its war is fought; `PATROL` gives the officers), `raiderHull` (the fastest hull a band took that beats `PATROL.raiderOver`, from the chronicle's ships and `GameState.raids`' taken hulls), a capital's Palfrey among the passing traders (`log.contact.dispatch`). `Contact.cls` is any of `OWN_CLASSES`; `Contact.name` her name where she has one; the made-out lines name her (`log.contact.known.patrol.named`, `.pirate.named`). `SEEN.at`, `SPEED.of`, and `contact.cls.*` cover every class (the four commercial classes' words were missing).
- **Alongside** (`render/berth.ts` `shapeOf`, `shipAlongside`): her class's plan from above (every square any deck shows, the top deck lighter, the outline as lines), turned so her collar meets ours, at our scale, sliding in as before.
- **Scenes:** `?scene=cutter`, `mastiff`, `palfrey` on the pin `surplus` (tour-40: one of each on lenders' lots, each struck off). The tour's upkeep section shoots the three, and its trouble section the raider alongside with the paper put aside.
- **Pins.** Every seed's history changed. New pins with rules, for tests that had run on a bare seed: `firstFlight` (flight-20: nothing but the flight in its log, in the route's hours), `post` (tour-19: a pile of 20 sacks at the start, a stranger handed 6), `wayCall` (tour-23: she comes in from the way station without running dry), `fleetByClass` (tour-64: a Tun loads, a Hackney sails with fares), `surplus` (tour-40). Moved: `scene` tour-23 → tour-463, `banned` tour-51 → tour-101, `pirates` pirate-207 → pirate-57, `raids` and `bands` → pirate-57, `lure` → pirate-62, `lift` live-20 → live-12, `living` tour-1 → tour-4, `noBullock` pirate-2 → pirate-5, `everyClass` tour-64 → tour-9. Goldens re-recorded (`61020b58` / `3216a681`). Three tests no longer lean on chance (a Mule of note is not requisitioned or laid up; the share test answers what waits at the berth). Save schema 27, unchanged.
- **Measured, the history** (20 sectors): SPEC 8.9.1's paragraph.
- **Bots, 20 seeds, before (§160) → after** (free / repossessed / dead / stuck; days to clear): v2 0/10/10/0 → 0/10/10/0; v3 two 0/14/6/0 → 0/9/11/0; v4 alone 10/6/4/0 (452) → 11/6/3/0 (328); v4 two 8/11/1/0 (374) → 6/11/3/0 (401); the smuggler 6/11/3/0 (341) → 11/7/2/0 (419). The bots fly a Dray and none of this was aimed at them: the sectors are new ones (every seed's history moved), and that is most of the difference. The keeper meets 20 contacts a run where it met 18 (patrols 19), pirates once as before, and pays them less (813 marks a run, was 1,691); nothing was retuned.
- **Tests:** `tests/govHulls.test.ts` (14).

## §167. The keeper in each class
*Built 2026-12-07, item 15 of the ships' checklist (the classes; the seam is §166). SPEC 17.7, 8.9.1, 6.9.10. A measuring instrument, not a tuning pass: no game number changed. The keeper (`--crew 2 --upkeep --class <cls>`) got the sense a player has where a class idled or lost for the bot's own reason; what ends a class now is the game's or a KNOWN.md gap.*
- **A Tun** (`tools/bot.ts`): a haul her casks don't take doesn't fit (`fits` asks `holdTakes`), so no trip is planned on one (the seam's bot planned on them, was refused at `take`, and flew there empty); a load of her own is only what her hold takes, fuel among them (bought as cargo with `buy`, into her casks; her tank is still filled with `supply`, and nothing moves from casks to tank); up to her hold's share of each good it takes (60 t of 120, two goods), where every other hold keeps the bot's 15 t a good; she signs no postmaster's run (`holdTakes(s, 'mail')`: the post offers her one, and she takes no sacks).
- **A Mule:** alongside a hull in trouble she takes her in tow before a hand goes to the fault (the tow's fee is 800 + 40 an hour of her course left, the fix's 700 and a spare), where her stores see everyone in on the tow's hours (`towHours`) and every contract aboard is in by its day; else as before. She stands to the same calls (6 hours or less).
- **The first cargo, in a hull with no hatch or no cot** (Whippet, Tun, Mule, Mastiff): a hand whose trade has no station in her plan is posted at the lock (`crew.ts` `postFor`), and a hand at the lock is ashore for port business (`ashore`), so the bot never walked the captain there and the first cargo, which only the captain hands over, rode on for weeks (`bot-4`, Mastiff: due day 8, handed over about day 31). Docked at its port with it not yet handed over, the captain now goes to the lock herself (`goAshore`); if she can't, the bot carries on as before. A Dray has every station, so no standing run moved; 6 of 14 Whippet runs played differently.
- **Every other class** gets nothing new: each flies as a Dray does.
- **Idle, measured:** with a class asked for, the report's per-run block adds `of the days idle, waiting for a better board with a job on it she could sign for N` (`BotRun.passed`: a day the bot waited for a trip worth 60 a day while the board held an honest job `takeRefused` lets her take). It is the bot's own choice to sit; the rest of *days idle in port* is no cash for fuel, a fine, an impound, a part. Without a class the report is as it was.
- **Fixed** (found by the bot in a Mule; `sim/flight.ts`, `sim/port.ts`, `sim/distress.ts`): her flight was over (`s.flight = null`) before her arrival looked for the hull in tow, so the tow was never brought in, its fee never paid, and the fleet's tug took the call after. `arrive(s, place, tow)` gets the ended flight's tow; `towedIn(s, place, tow = s.flight?.tow)`. Only a Mule tows, so no standing run, golden, or pin moved.
- **The classes, 20 seeds, `--crew 2 --upkeep --class <cls>`** (of 20 flew her; free / repossessed / dead / stuck; days to clear, median; a run: days idle in port, of them waiting with work she could take; trips, of them deadhead; earned):
  | Class | Form | Flew | Endings | Clear | Idle (waiting with work) | Trips (deadhead) | Earned |
  |---|---|---|---|---|---|---|---|
  | Whippet | usual, before → after | 14 | 5/8/1/0 → 5/8/1/0 | 456 → 431 | 48 → 50 (5) | 58 (2) → 63 (3) | 98,499 → 110,292 |
  | Whippet | Open Sky | 14 | 0/0/3/0 → 0/0/2/0; paid off 7 → 9 | | 929 → 864 (32) | 172 (6) → 203 (8) | 294,633 → 355,669 |
  | Dray | usual | 20 | 6/11/3/0 | 401 | 42 (10) | 58 (7) | 131,801 |
  | Dray | Open Sky | 20 | 0/0/4/0; paid off 10 | | 591 | 206 (19) | 508,698 |
  | Bullock | usual | 15 | 1/14/0/0 | 577 | 58 (22) | 47 (13) | 53,180 |
  | Bullock | Open Sky | 15 | 0/0/2/0; paid off 1 | | 1,377 | 84 (14) | 96,912 |
  | Sumpter | usual | 17 | 2/14/1/0 | 412 | 40 (17) | 45 (9) | 92,399 |
  | Sumpter | Open Sky | 17 | 0/0/5/0; paid off 4 | | 948 | 117 (24) | 253,864 |
  | Hackney | usual | 11 | 2/7/2/0 | 1006 | 38 (14) | 80 (7) | 173,981 |
  | Hackney | Open Sky | 11 | 0/0/0/0; paid off 3 | | 1,012 (194) | 181 (15) | 359,188 |
  | Tun | usual, before → after | 15 | 0/15/0/0 → 0/15/0/0 | | 65 → 68 (18) | 20 (13) → 19 (13) | 6,321 → 6,058 |
  | Tun | Open Sky | 15 | 0/0/1/0 → 0/0/0/0; paid off 0 → 0 | | 1,638 → 1,748 (180) | 20 (13) → 19 (13) | 6,556 → 6,015 |
  | Mule | usual, before → after | 9 | 0/9/0/0 → 0/9/0/0 | | 51 → 50 (15) | 29 (7) → 34 (9) | 20,636 → 26,678 |
  | Mule | Open Sky | 9 | 0/0/0/0; paid off 1 → 2 | | 1,468 → 1,399 (327) | 116 (14) → 138 (15) | 92,602 → 123,362 |
  | Cutter | usual | 9 | 2/6/1/0 | 1532 | 46 (9) | 115 (8) | 142,914 |
  | Cutter | Open Sky | 9 | 0/0/1/0; paid off 3 | | 1,009 (170) | 175 (13) | 286,451 |
  | Mastiff | usual, before → after | 12 | 0/12/0/0 → 0/12/0/0 | | 69 → 69 (15) | 61 (11) → 68 (11) | 51,351 → 59,053 |
  | Mastiff | Open Sky | 12 | 0/0/1/0; paid off 2 | | 1,478 (106) | 127 (22) | 113,159 |
  | Palfrey | usual | 10 | 0/10/0/0 | | 55 (13) | 54 (10) | 65,202 |
  | Palfrey | Open Sky | 10 | 0/0/2/0; paid off 3 | | 690 (183) | 248 (22) | 357,389 |

  Before is the seam's bot (§166), run from a copy of the source; a class with one line got none of this sense and plays as before. Open Sky runs to day 1800 (no win, no repossession): *paid off* is the mortgage cleared. The Dray's usual line is v4 two's.
- **Why each ends as it does** (the game's unless said): 
  - **Tun** (0 of 15 clear, every run repossessed on day 120): under way she burns about 130 marks of fuel a day (16 units), so every trip that day scores below nothing but a big fuel or ice spread (`tour-9`, day 7: every port from port 0 scores -67 to -137 a day); tanks-only hauls are few (a port's surplus), and from about day 30 she lies in port with no cash for fuel (`bot-16`, port 2, days 30-63, 119-483 marks). The game's.
  - **Mule** (0 of 9): 8 t of hold; the tows pay (event earnings 1,070 → 4,067 a run) and push repossession from day 120 to 150 (median), but her bill is 3,000 and ~900 interest a month and she earns about 6,000 a month before costs. The game's.
  - **Mastiff** (0 of 12): about 280 marks of fuel a day under way (20 units); a courier's pay seldom covers the leg (`tour-40`, days 4-24: every trip from ports 0, 2, 4, 9 scores -169 to -346 a day). The game's.
  - **Palfrey** (0 of 10): 12 t and 6 berths earn 65,000 a run against a 150,000 hull (`bot-19`, the longest: 189,000 earned by day 540, 93,000 still owed). The game's.
  - **Bullock** (1 of 15): 18 units a day (150-220 marks under way) against hauls of 6-40 t a slip, so her 160 t is never filled from one board; she waits with work on the board 22 days a run, all of it under 60 a day after fuel (`tour-9`, day 17: 18 t of grain to port 25 for 2,592 scores 25 a day). The game's.
  - **Sumpter** (2 of 17), **Hackney** (2 of 11), **Cutter** (2 of 9), **Whippet** (5 of 14) clear about as a Dray does (6 of 20). Their deaths are KNOWN.md's: Sumpter `bot-18` day 104 and Cutter `bot-12` day 125 hunger on a long leg; Hackney `bot-11` day 219 (life support's fault came in port at day 219.0, she cast off with it, vacuum) and `bot-3` day 871, Whippet `bot-10` day 391, vacuum.
  - **Under Open Sky** every class's *days idle* is mostly a run that ran out of cash and credit and lies in port to day 1800, impounded or not (Whippet `bot-6`: impounded at port 14 from day 93 with a 20 t haul aboard and 56 marks; Tun `bot-16` from day 30). The game's: nothing ends such a run, and nothing lets her work.
- **Gotchas.** A Tun's own fuel load is bought before her tank is topped up, at the same market, so it raises the tank's price that call. Under Open Sky a run that runs out of cash and credit sits in port to day 1800 (never repossessed): its *days idle* are that, not the bot's choice. The before and after Tun differ on most seeds though neither clears: the seam's bot wandered after hauls it couldn't take and now and then found a real one; this one plans only on what her casks take, then waits a day and goes to the nearest board, as every class does (exploring for her work was tried and did worse: 9 trips a run).
- **The bots, 20 seeds, before (§166) → after** (free / repossessed / dead / stuck; days to clear): the same on every one, every line of each report but *Took*: v2 0/10/10/0; v3 two 0/9/11/0; v4 alone 11/6/3/0 (328); v4 two 6/11/3/0 (401); the smuggler (`--upkeep --smuggle`) 11/7/2/0 (419). They fly a Dray; none of the sense reaches her (her hold takes everything, she can't tow, and her plan has a station for every trade).
- **Tests:** `tests/bot.classes.test.ts` (3, +1: on the pin `everyClass` a Tun's keeper, alone, 22 days, buys a load of fuel or ice, nothing else, signs no mail run, and replays to the hash); `tests/distress.test.ts` (22, +1: a Mule with a hull in tow lands and is paid, by `flightStep`). 1564 in all.
