# Deadhead — TODO

The hand-off between sessions and the checklist. Rules: SPEC 19.3. Update the hand-off notes after every task.

## Hand-off notes
- **Done:** the M1b follow-up, every item below (2026-11-30, uncommitted, on `deadhead-spec`). FEATURES §29 new; §10, §14, §23-25, §28 updated. deadhead: 468 tests, typecheck, build, tour (45 shots, no page errors). Goldens `769a6037` (helm, 1,903 ticks) / `b6487b9b` (autopilot, 1,790) (M1b: `4d167150` / `8546bdf4`). Save schema 5. Version 0.1.0.
- **Bot v2, 20 seeds:** at freight 24 (couriers 500 + 140/day, fares 240 + 90/day; the Q21 retune) 13 paid off (median day 361), 7 repossessed. v1: 0/20; v2 at 12: 2/18 (FEATURES §28).
- **Provisional:** 14 rows in SPEC 20's newest block, and Q24 (poor starts). Confirm with the user.
- **Next:** the user's playtest of M1b and its follow-up (queue below), then M2 (crew): write its checklist here first.

## Follow-ups
- Repairs roll no Mechanics check (SPEC 11.2), and there is no jury-rig, maintenance, or ceiling loss (M2/M3).
- Doors can't be shut (SPEC 8.1; M3). Lifts work in the format and pathfinding but no ship has one.
- Found in M1a: the captain's background past, edge, and first contact (SPEC 11.4) are M2/M5; the previous owner's margin notes in the gazetteer (SPEC 18.6) and the last captain's notes as hints are not built; festivals exist only as Founding Day in port descriptions; port governors aren't modelled (contacts and officials come from the living cast in M5).
- Found in M1a: the top bar now wraps to two rows at 1366 px (Map, Gazetteer, Logbook buttons).
- Found in M1a: the system map's labels overlap where ports crowd one body or a lane marker sits close (e.g. `tour-1`, the Valona system: Marano 20d, Vala Tanks, The Valona Gate).
- The top bar overflows at 1366 px wide: the resume note ("You pick up where you…") is cut off at the right edge.

- Found in M1s: EVA pathing over the roof and superstructure, and docked or landed access to the belly, are M3 (SPEC 8.6); external fixtures have no use spots yet.
- Found in M1s: the Bullock side by side fits at about 12 px a tile at 1366 × 768 (the camera answers it; revisit when she is played, M3).
- Found in M1s: a fault names a component, not a fixture (SPEC 8.2 says from M3 it names one fixture); the repair goes to the component's first inside use spot.
- Found in M1s: the builder can't add a new ship to `PLANS` (`sim/plans.ts`); do it by hand. Its edits to a ship file drop hand-written comments below the file's header.
- Found in M1s: cargo is a number in the hold, not drawn on the deck (crates on the hold's floor: M3 with the hold station); hidden compartments are M4.
- Found in M1b, mostly fixed by bot v2: it trades, bunkers on the way, wires from anywhere. Still: a few starts die whatever the rate (Q24); it can be repossessed with cash aboard when the arrears outgrow it (it won't pay what would strand it); a smuggler and a reckless policy (SPEC 17.7) wait for M4/M5.
- Found in the M1b follow-up: the law is the government tier only; charges don't travel or pass between allies; no port or system sheets, permits, declaration, compartments, bluffs, bribes, deck inspections, or patrols (M4). Customs find every banned ton with no search roll. The cell's days pass at once (no scene in the cell). A crackdown under way can get an honest hauler arrested for a shipper's goods.
- Found in the M1b follow-up: the back room's prices aren't remembered (only the chalked board's are), and the fence deals from the port's own stock, so a banned good the port neither makes nor uses can't be had there.
- Found in M1b: a lien doesn't yet impound the ship in the lender's government, and no collectors come (M4). Missed payments only count toward repossession.
- Found in M1b: no war starts in play, and nothing is founded, abandoned, built, or lost (Q23). The war score doesn't move; blockades don't start or end except at peace.
- Found in M1b: fatigue isn't modelled (M2), so sleep and rest in the plan change only where the captain is; the sensors and the charts do nothing yet (M4, M5).
- Found in M1b: the event slip has no title or picture; arrival events fire at the berth before going ashore. Only eight events (SPEC 14.1 asks for a handful at M1b).
- Found in M1b: port papers don't show the port's own goods' laws in full, or why a price is what it is (a shortage's cause); the market board's remembered prices show sale prices only.
- Found in M1b: the top bar now wraps to two rows at 1366 px with the Ashore and Watch bill buttons (see the M1a note).
- Found in M1b: the course slip doesn't draw the route on the chart.
- Found in M1s: the builder's fit-all view uses only about half the canvas height (lots of empty margin); some room labels still sit over fixtures at the fitted view (e.g. the Dray's captain's cabin).

## Later (one line each until current)
- **M0** The deck (2026-11-29, `f6c711d`).
- **M1a** The sector (2026-11-29, `aae101b`).
- **M1s** The ships (2026-11-30, `e80dd16`).
- **M1b** The trade (2026-11-30, `413a414`; checklist below until the user has played it)

## M1b, the trade (SPEC 19.1)
- [x] 1. **The clock in port, short incidents.** In port the calendar stands still while the captain walks; only docking and undocking (2 h each), pass time, and an incident move it. The coolant line is a 60 s repair. Payday isn't day 1: the first bill is the 1st of month 2. SPEC 4.3, 20 (2026-11-30).
- [x] 2. **Money, supplies, the hold.** Cash (3,000), fuel (half of 160), rations (person-days), spares; cargo lots in a 60 t hold; class numbers (SPEC 8.9) as data; fuel burned in flight. Save schema 4. SPEC 4.5, 6.1, 8.7, 8.9.
- [x] 3. **Markets.** Per-port stock and target per good from industries and people, a daily step, the price curve, the 8% spread, tariffs on licensed goods, banned goods not traded, background traffic along routes and lanes (cut by embargo and war), prices remembered from the last visit. SPEC 6.1-6.5.
- [x] 4. **Courses and burns.** Routes beacon to beacon over charted lanes; trip time by class, burn, autopilot, and load; fuel and rations needed; the course slip on the chart (deadhead warning, authorities crossed, deadlines); plot, cast off on the plotted course, change burn mid-trip. SPEC 5.1, 10.1, 10.2, 7.1.
- [x] 5. **The planner and the lapse.** The captain's hours as blocks (watch the helm, engine board, sensors; sleep; rest; accounts; charts), fill it for me, the plan played in lapse, broken by an incident and re-planned; the watch bill on a chalkboard. Accounts turn the shoebox into a ledger. SPEC 10.3, 10.4, 18.6.
- [x] 6. **Port services and going ashore.** Ashore through the airlock; the dock office (fees per started day, fuel and rations, pass time, news board); the market board (chalked prices, buy and sell). SPEC 4.2, 6.5, 6.6, 18.6.
- [x] 7. **Jobs.** Hauls, couriers, and fares from the economy's shortages and surpluses, on a job board of pinned slips; take, load, deliver on docking, late half pay up to 3 days, penalty; fares take berths and rations. SPEC 7.1, 7.4 (phase 1), 6.7.
- [x] 8. **The mortgage and payday.** Principal, interest, minimum on the 1st; pay at a lender's desk or wire from size 3+; late fee and notice, lien, repossession; Free and Clear's win; the lender's letters by the payment record; the file closed at an ending. SPEC 7.3, 4.4, 4.6, 18.6.
- [x] 9. **The monthly history step.** On the 1st: relations drift, the old die and are succeeded, and 0-2 notable events with causes (embargo and its lifting, a ban, an amnesty, a tariff, a strike, a border incident, a peace); effects reach markets and law; news reaches each port after its delay. SPEC 5.5, 5.8.
- [x] 10. **The event engine.** Events as data (`src/content/events/`), conditions and effects as tagged records, casts, checks (SPEC 11.2) with the chance shown, drawing on `events.transit` and `events.port`, arrival events, chains; a first handful; the event slip; `tests/events.test.ts`. SPEC 14.1, 11.2.
- [x] 11. **Bot v1.** `npm run bot -w deadhead` plays Free and Clear headless as a careful hauler through commands, with the planner's fill; `renders/bot/report.txt`. SPEC 17.7.
- [x] 12. **Close out.** Goldens regenerated (old to new hashes and ticks), the tour through the port, the planner, a course, and an event; FEATURES entries; hand-off. SPEC 17.4, 17.6, 19.3.

## M1b follow-up: the money and the black market (SPEC 20, 2026-11-30 "after M1b")
- [x] 1. **Wires from any port (Q21).** Every dock office wires a payment, at the wire's fee; a lender's desk stays free. SPEC 7.3.
- [x] 2. **A bunkering reserve (Q22).** A port whose fuel stock is dry still sells fuel, at about 3x the usual price *(tuning)*, out of its reserve. SPEC 6.4, 6.6, 8.7.
- [x] 3. **Bot v2 (Q21).** Refuels on the way (never ends a trip where it can't leave), trades legal goods on its own account when a known spread pays, wires from wherever it is. Report v1, then v2 at the M1b freight rate. SPEC 17.7.
- [x] 4. **The freight rate (Q21, the one authorised retune).** Raise `FREIGHT_PER_TON_DAY` (couriers and fares in proportion) until the median of 20 seeds pays its way and pays the principal down; tight, not easy. Report each step. SPEC 6.7, 17.7.
- [x] 5. **Sheets and charges.** `GameState.sheets` per government (plain JSON): charges with offence, date, severity, open; standing by the sum; lapsing of 1-2 after 180 days; the sheet as a slip in the dock office. Schema 5. SPEC 13.1-13.3.
- [x] 6. **The back room.** Found from the market board's margin where a good is banned; buys and sells banned goods at 2-4x their legal value, licensed goods without the duty; the chance a deal is an informer's (strictness less corruption) lays a charge. SPEC 6, 13.3, 18.6.
- [x] 7. **Customs on arrival and the penalties.** A check by strictness and standing finds banned goods in the hold; wanted means arrested on contact; SPEC 13.6: fine (200 x severity squared) and seizure, held in port until paid; 6-11 the cell (10 days a point, the calendar and payday running); 12+ the long sentence, its own closed file. The customs paper. SPEC 13.4 (stand-in), 13.6, 4.6.
- [x] 8. **Close out.** Tests per rule; goldens regenerated (old to new); the tour shows the back room and an arrival check; spec 6, 7.3, 13, 19.1; decisions (provisional); FEATURES; hand-off; README if needed. SPEC 17.4, 17.6, 19.3.
- **M2** Crew
- **M3** Upkeep
- **M4** Law and trouble
- **M5** A living sector
- **Phase 2** M6–M10, each after a design pass (SPEC 19.2)

## Playtest queue
- **M1b follow-up, the money and the black market.** `npm run dev -w deadhead`. Pay from a small port (the Lender page: "the dock office will wire a payment"). On the market board where something is banned: the pencilled note in the margin, Follow the note, the Back room (prices for banned goods, licensed goods with no duty); buy something banned and carry it to a port of the same government: customs may find it (the notice of seizure, the sheet slip in the dock office, Pay the fines; the helm won't cast off while held). Judge: the 2-4x prices and the informer odds, the customs odds, the fines, whether the cell passing at once feels right, and the freight retune (`npm run bot -w deadhead`).
- **M1b, the trade.** `npm run dev -w deadhead`, sign, go aboard. Click the airlock (lower deck, by the suits) and Go ashore: the dock office, the market board, the job board (take the first haul), the lender. M for the chart, a system, a port: the course slip (try the burns), Plot this course. The helm: Cast off on the plotted course; the watch bill comes up: Fill it for me, Go to lapse. The fault breaks the plan; repair, and the bill comes back. Dock, deliver, look at the board again, pass a day. Play to the first payday and pay at a desk (or wire from a size 3+ port). Judge: the papers' look and speed, the market's numbers, the jobs' pay and reach, the trip lengths, the watch bill, the events, and whether a captain alone can keep up the payment (Q21). `npm run bot -w deadhead` for the numbers.
- **M1s, the ships.** `npm run dev -w deadhead`, start a run. Judge the Dray at the fitted view (squat? cramped? full of equipment? an interesting silhouette? readable at about 20 px?), then zoom (wheel, pinch, + -), pan (right or middle drag, drag on empty space, arrows), Home; the open hold under the gallery; the roof and radiators; the ship panel's 17 rows. Fly the first flight and, when the fault comes, zoom in on the bridge: the edge marker, then click the alert. The builder: `http://localhost:5173/builder.html` (`?ship=whippet`, `?ship=bullock`): paint, rooms, fixtures (Place, Shape, Use spots), decks, undo, save (it writes `src/content/ships/<id>.ts`). Judge the Whippet and the Bullock as drawn, and the fixes made to the sketches (SPEC 20, 2026-11-30).
- **M1a, chronicles.** `npm run sector -w deadhead -- <seed>` prints a sector (add `--brief` for no chronicle, `--fame 2` for the well-known entries only); `--why "<name>"` the chain behind a person, place, polity, concern, or ship; `--life "<name>"` one life. Try seeds `first-landing`, `s3`, `c7`, `tour-1`, and the form's options (`--temper warTorn --start war`, `--size large --years 300`). Judge: do two seeds tell different stories? Do the causes make sense? Names?
- **M1a, the page.** `npm run dev -w deadhead`: the application (sign, or fill in Part B), the clerk's screen (watch or skip), then M for the chart (click a system, then a port), A for the gazetteer (Governments, a government, *why?*), and the desk's *Read the logbook*. Judge: the form's feel and length, the watch's pace (Q19), what the gazetteer should hold back.
- **M0, the deck and the first flight.** `npm run dev -w deadhead`, open the page. Click around the deck (both decks; climb by clicking a tile on the other deck); hover things. Click the helm (bridge, top of the upper deck), "Cast off for Pell's Rest"; once under way press Lapse (or L). The drive's fault pauses the game: click the drive (engine room, bottom of the lower deck), "Repair it", press Go on (Space). Back at the helm, Lapse to the dock. Reload the page to see it resume. Judge: the look (worn enough? tiles big enough?), walking pace, the repair's length in real time (Q16), and whether lapse as a toggle is enough for now.
