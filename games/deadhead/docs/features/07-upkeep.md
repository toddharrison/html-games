# Features: Upkeep (M3)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/upkeep.ts`; the decisions behind them are SPEC 20's M3 block.

## 39. State, tables, text
`M3 · 8c8f456 · playtest: n/a · SPEC 8.3-8.5, 17.5`
- Save schema 8. `ComponentState` gains `tell`, `grade`, `jury`/`juryKind`, `quirks`; `Fault` names a `fixture` (or a hull tile `at`), `shut` (limping), `back` (a jury-rig's return); `ship.spares` by grade, `ship.finds`; `Person.suit`, `hurt`; `GameState.doors`, `fires`, `air`, `vents`, `adrift`, `hungry`, `yardUntil`; `Alert` has `kind` fault/fire/vacuum/adrift, `component | null`, `room`. Tally: `faults`, `adrift`, `tows`, `fires`, `spent.upkeep`. New stream `hazards`.
- `content/upkeep.ts`: grades, band performance and fault odds, wear a day by part, approach wear, ceilings, the belly, 30 fault kinds (each: fixture kinds, sense, difficulty, 30-90 s of work, performance, wear, shutdown minutes, what it does then), tells, jury-rigs, maintenance, the bench, racks, EVA, fire, air, harm, hunger, adrift, spare and yard prices, quirks, finds. Words in `content/text/upkeep.ts`.

## 40. Wear, ceilings, what a weak part does
`M3 · 8c8f456 · playtest: pending · SPEC 8.3, 8.4, 5.4`
- `sim/upkeep.ts` `wearHours`: under way, each hour, every part by `WEAR_PER_DAY` (tenths of a point; the drive's 1 is M1b's 0.1 a day) × the class's upkeep × the burn (drive train) × quirks; every ceiling falls a point per 60 days under way; condition kept under it. A weak fuel system leaks. `approachWear` at each docking: entry, powered, or dock parts (rougher with a weak airframe), and a strained part may start a tell noticed on landing.
- `perf(s, id)`: band → 100/95/85/65/0; a fault's own performance until shutdown, 0 after or limped. Effects: `driveThrust` (drive, power, cooling's throttle, quirk), `fuelPercent` (thirst; also in the course slip's estimate), `helmWander` (the autopilot), `approachPercent` (docking time), `approachRefused` (no shield, gear, lift engines, or collar: the course is refused), `staleAir` (fatigue +1 an hour, mood −5 a day), `brownout` (work rates), dead comms (no tow call).
- **Gotcha:** faults worsen only under way (`flightStep`'s loop needs `s.flight`); in port the drive is cold. Jury-rigs and tells do come due in port (a line, no alert).

## 41. Faults and tells
`M3 · 8c8f456 · playtest: pending · SPEC 8.2, 8.4, 8.5, 9.5, 9.6`
- `faultHour`: each hour under way, each part in use rolls `oddsOf` (band × grade × quirks, per 100,000) on `faults`; a hit starts a **tell** naming one fixture of the part (the hull: a skin tile, `hullSkin`), due 3-12 h later. Caught by the engine board's watch ((20 + 15 × Mechanics)% an hour), by someone within 4 tiles (15%), or at once by the captain standing within 2 (`lookStep`). Caught: logged by its sense (`log.tell.sight|sound|smell`), said by a hand, drawn as a pencilled `?`. Due: `raiseFault` (an incident in flight: alert, action pace, paused; in port a line).
- Unfixed: wear, then shutdown at its minutes; the drive's and reactor's (and a scorched bus) start a fire 2 min later at the fixture; the hull's breaches its room. `limp` (from the helm, engine board, or breakers) shuts a part down: the alert goes, it gives nothing, it stops worsening.
- The first trip keeps only its scripted coolant line (`firstTrip`: no rolls while `flights <= 1`).
- Faults' work spot is the fixture named (`partSpot`), not the part's first fixture.

## 42. The four kinds of fixing
`M3 · 8c8f456 · playtest: pending · SPEC 8.6, 4.3, 11.4`
- `sim/tasks.ts` `partChoices` lists what a part offers: repair by each grade aboard, jury-rig, limp, see to a caught tell, make a jury-rig good, maintain; each with why not. Commands `repair` (`grade`, `jury`), `maintain`, `limp`, `make`.
- **Repair:** the fault's work; a spare of the grade (best aboard by default); the grade caps the condition restored (new to the ceiling, used 80, salvaged 60) and sets the fault odds (70/100/150%). A caught tell: half the work, one easier, no spare. **Jury-rig:** 30 s, no spare, holds 6-48 h (×1.5 for a mechanic captain, the edge), −3 ceiling; it comes back worse (half its shutdown gone). **Maintain:** a point an hour at rate 1.0 to the ceiling; in port its hours are charged (a wait, the walk on top); under way an order, or the watch bill's *Maintain* block (the part named, else `neediest` worked from inside). **Bench:** two salvaged into one used, an hour. **Overhaul:** §46.
- Long jobs are lapse tasks with their time charged; field fixes are 30-90 s at 1×.
- Spares fetched (2026-12-04; SPEC 8.6): `commands.ts` `repair` and `orders.ts` `fixIt` wrap the repair with `withSpare` (a `fetch` first unless the grade is in hand or there are no racks); `finishRepair` uses `p.carry`'s grade; `repairOf(task)` counts a fetch or a suit on the way to a repair as busy on it (orders, the planner, the bots). The log says `log.fetchedSpare`; the roster `task.fetch`.

## 43. Outside: EVA, the gantry, the belly
`M3 · 8c8f456 · playtest: pending · SPEC 8.1, 8.2, 8.6`
- `sim/deck.ts` `markOutside`: the outside surface (roof, superstructure, the ring of space by the hull and external fixtures; walked over: collar, wings, elevons, tanks, heat shield) and `lockHatch` (hull hatches into an airlock). `outsideSpots`: an external fixture's work tiles. `sim/path.ts` `findPath(..., outMode)`: outside tiles, deck to deck where both are outside, the hatch costing the lock's 20 s cycle.
- Under way an outside job first sends them to the suit lockers (`assign`: a `suit` task, 30 s, then the job); walking outside costs 3×, work 60%; out of work outside they come in and stow the suit. In port the same walk, no suit, full pace. The belly (heat shield, gear, lift engines when external) only docked or landed (`why.belly`). Casting off is refused with anyone outside.
- The Whippet gained its lock controls (`lock` at (6, 19)).
- **Gotcha:** a person already outside can only path back by the outside way (`sendTo` keeps out mode).

## 44. Fire, vacuum, doors, harm
`M3 · 8c8f456 · playtest: pending · SPEC 8.1, 8.8, 9.5`
- `sim/hazards.ts`: once a game second while anything is wrong. Fire per tile (grows, spreads 3% a second to a neighbour at 50+, not through shut doors, burns 0.2% of its room's air a second, dies under 15% air, wears the parts it touches, harms on and beside). Air per room (`AIR_POINT` units): breaches −2%/s, vents −12%/s, the plant +0.2%/s, a dead plant empties a room over 12 h, open doors / ladders / open tiles / touching floors share 10% of the difference; refills in port. Harm (`Person.hurt`): fire 5/s on, 1/s beside (halved suited), thin air under 25% 2/s unsuited, hunger; down at 100, up under 80; heals 2 an hour, 6 on the cot; half of it off work rates.
- Commands `door` (walk to it, shut or open, step back), `douse` (an extinguisher round them; on to the next fire), `vent` (open or shut a room's vent from the engine board or breakers, in flight). Alerts fire/vacuum force action pace. Crew douse fires on initiative.
- Drawn: flames, a cold haze, hatching for a vent, a bar on a shut door, a helmet ring on a suit.

## 45. Supplies running out; adrift
`M3 · 8c8f456 · playtest: pending · SPEC 8.7, 14.1, 20 (new debt)`
- `sim/adrift.ts`: under way with no thrust (dry, dead, shut down) she is adrift: the alert and the `adrift` event (call a tow, if comms work: 800 + 40 an hour of the trip, arriving in 6 h + half the trip; or wait). Waiting, a passing ship comes at 5% an hour (`passingShip`: its fuel at 3×, enough to reach the nearer port and 10 — only with the tank dry; a line at 60%; or let it pass). Towed in, the fee is paid at the berth (`settleTow`).
- **The seam:** `shortOfCash(s, reason, amount)` in `sim/money.ts` (`tow`, `fuel`, `rations`, `yard`): every can't-pay on these paths goes through it. In M3 it returned false and changed nothing; since new debt it brings the application for an advance (§52). The callers' fallbacks, unsigned: fuel and rations refused, the yard refused, a passing ship's fuel as far as the cash goes, a tow taking the cash and her own cargo (and her name with lenders).
- Out of rations under way: `hungry` set; mood −20 a day, fatigue +1 an hour, harm +1 an hour after two days.

## 46. Yards and spares
`M3 · 8c8f456 · playtest: pending · SPEC 8.10, 8.6, 6.6, 18.6`
- `sim/yard.ts`: at a port with a shipyard, `yard` jobs: repair (120 × difficulty + a used part, 3 h), bring up to the ceiling (25 a point, 5 points an hour), overhaul (ceiling and condition to 95, a new part: 400 + 60 a point of ceiling below 95, a day and an hour a point). Paid, done, and the hours charged: `yardUntil` holds her (`why.inYard`) and a wait starts. `spares`: every grade at a yard (450 / 200 / 70), used and salvaged at any dock office's chandler (+20%); racks hold 4 / 8 / 14 by class.
- The port's papers gain a *Yard* tab (`ui/port.ts` `yardTab`): the work sheet, or the chandler.
- Buying and selling ships at a yard (SPEC 8.10) is not built; nor hidden compartments (M4); refits are M9.

## 47. The Whippet and the Bullock
`M3 · 8c8f456 · playtest: pending · SPEC 8.9, 4.5, 18.2`
- The form's Applicant part has the class line (Dray, Whippet, Bullock). `findStart` per class (`Sector.others`); `newGame` takes the class's start and plan. A sector with no hull of that class in a lender's hands gives the Dray, with a line (`log.noClass`). On 22 seeds: a Whippet on 11, a Bullock on 16; `tour-1` has both.
- The Bullock's fit-all view at 1366 × 768: side by side, about 12 px a tile (the tour prints it); the 2 × 2 and stacked arrangements are smaller on a wide window, so nothing changed.

## 48. Her character: quirks, marks, finds
`M3 · 8c8f456 · playtest: pending · SPEC 8.11, 18.1`
- `sim/character.ts` `giveQuirks`: each damage, refit, or salvage mark on a part in her chronicle gives a quirk (`QUIRKS`: runs hot, never trusted, patched over, well fitted, an odd part, old bones past 40 years), with its entry; they change wear, fault odds, the drive's speed and thirst. `leaveFinds`: 2-4 things left by her former captains at inside fixtures of parts (a stash, log pages, a scratched name, a salvaged spare), on the `history` stream; found during maintenance of that part (3% an hour). The logbook lists her ways and what was found; the ship panel's hover gives the grade and quirks.
- Marks: each damage mark of her past is drawn as a scorch on that part's fixtures (`ShipLook.wear().scars`), beside this run's patches.

## 49. Sound
`M3 · 8c8f456 · playtest: pending · SPEC 18.5`
- `sim/hearing.ts` `hear(s, plan)`: pure; the hum (level, roughness by the drive's band, a fault, a sound tell; pitch by thrust), the reactor's stutter, the fans (stale), a knock (a sound tell elsewhere), fire, hiss, the alarm, the berth's quiet.
- `platform/sound.ts`: `shipSound(ctx, out)` on `@html-games/sound` (`master`, `Layer`s that rest when silent, `Loop`s of pink, brown, and white noise, `Drift`s), every roll through one `dice()` (`roll`). `liveSound`: the AudioContext only on the first touch, suspended while hidden; muted by the *Sound* button by the log (`deadhead/sound`). `renderShip(h, seconds, seed)`: a seeded offline render; the dev hook `window.deadhead.renderSound(seconds, seed)` returns a WAV; the tour writes `renders/sound/adrift.wav` and checks two renders match.
- Captions: a sound tell starting says only that there is something (`hear.knock`, `hear.hum`); a caught tell says what and where.
- **Gotcha:** nobody has listened yet: the levels are guesses (packages/sound/CLAUDE.md: Claude can't hear the result).

## 50. Bot v4, the trouble routine, scenes, the tour
`M3 · 8c8f456 · playtest: pending · SPEC 17.6, 17.7`
- `tools/trouble.ts` `troubleshoot`: the tools' careful answer to an alert (repair, else jury-rig, else limp; an extinguisher; vents shut, a suit, the breach). Used by the scenes' player and every bot.
- Bot v4 (`npm run bot -- --crew 2 --upkeep`, `renders/bot/report-v4-crew2-wage.txt`): maintenance blocks in the watch bill (the sensors' hours, and 2 h of each long helm block alone), caught tells seen to under way, spares bought to 4, every fault, tell, and jury-rig seen to in port (a yard first where there is one), two 4 h outside jobs in port, a yard bringing up parts under 45 and overhauling ceilings under 65. Every bot now makes her fit to fly in port and waits out a refused course; v3 only sees to what she needs to make way or land. The report has breakdowns: runs ever adrift, runs lost with a breakdown behind them.
- 20 seeds (paid off / repossessed; median days to clear): v2 alone 0 / 20; v3 two on wages 0 / 20 (repossessed in a median 180); v4 two on wages 5 / 15 (424), 20% lost with a breakdown behind them; v4 alone 15 / 5 (407). Before M3: v2 14 / 6 (306), v3 11 / 9 (270). Q27.
- Scenes (`tools/scenes.ts`): `tell`, `fire`, `vacuum`, `eva`, `yard`, `adrift` (the first fault shut down from the helm: no cheat), `whippet`, `bullock` (`Scene.form` sets the class; they throw where the sector has none). The dev panel's *Dry tank* cheat. The tour's `upkeep` section.
