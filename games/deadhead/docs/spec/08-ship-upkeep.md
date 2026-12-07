# 8. The ship: upkeep as built at M3

Part of [08-ship.md](08-ship.md): what M3 settled for 8.3-8.11 (provisional, SPEC 20's M3 block). Every number is *(tuning)*, in `src/content/upkeep.ts`.

## 8.4a Wear and ceilings
- Under way, by the hour: each part in use wears its rate a day (tenths of a point: drive 1, reactor 2, power 2, cooling 3, fuel 2, helm 2, thrusters 1, life support 3, sensors 2, comms 2, hull 1), × the class's upkeep, × the burn for the drive train, × its quirks. The approach's parts wear at each docking (entry: heat shield 3, airframe, lift engines, gear 1 each, thrusters 0.5; powered: lift engines 2, gear and thrusters 1; dock: collar 1, thrusters 0.5); a weak airframe makes an entry rougher.
- Ceilings fall a point per 60 days under way and 3 per jury-rig; an overhaul puts them back to 95.
- Performance by band: 100 / 95 / 85 / 65 / 0. What it does: the drive's thrust and thirst; power under 85 browns out work; cooling under 85 throttles the drive; a failing fuel system leaks; the helm slows the autopilot; thrusters, collar, lift engines, and airframe lengthen docking; a dead heat shield, gear, lift engine, or collar refuses the approach that needs it; life support under 85 is stale air (fatigue, mood); dead comms can't call a tow. Sensors and cargo gear do nothing yet (M4).

## 8.5a Faults and tells
- Each hour under way, each part in use: a chance per 100,000 by band (10 / 50 / 200 / 800), × the grade's (new 70%, used 100%, salvaged 150%) and quirks'. The approach's parts roll a day's odds at a docking, noticed on landing, and give out at the next.
- A fault is one of 30 kinds (two for most parts), each naming a fixture of its part (the hull, a tile of its skin). Its tell comes 3-12 h before: seen, heard, or smelled at the fixture; the engine board's watch catches it at (20 + 15 × Mechanics)% an hour, anyone within 4 tiles at 15%, the captain standing by it at once. A caught tell is a small job (half the work, a check one easier, no spare).
- Unfixed under way: extra wear, then shutdown after its minutes (5-30); the drive and reactor (and a scorched bus) catch fire 2 minutes later; the hull's seam breaches its room. *Shut it down and limp* (from the helm, engine board, or breakers) stops it worsening and gives nothing.
- Faults don't worsen in port. The first trip has only its scripted fault.

## 8.6a Fixing
- Repair: the fault's 30-90 s and a spare; the grade caps what it restores (new: the ceiling; used 80; salvaged 60) and sets the odds after.
- Jury-rig: 30 s, no spare, holds 6-48 h (a mechanic captain's 50% longer, SPEC 11.4), costs 3 of ceiling, and comes back with half its time to shutdown gone. A jury-rig can be made good with a spare.
- Maintain: a point an hour at an ordinary pace, to the ceiling. In port its hours are charged; under way an order or a watch-bill block (*Maintain the ship*: the part named, else the one most below its ceiling worked from inside).
- The bench makes one used part from two salvaged in an hour.
- Outside: suits at the suit lockers (30 s each way), out through the airlock's hatch (a 20 s cycle), walking 3× slower and working at 60% under way, with a 1% chance a minute of a slip (10 harm, the tether holds); in port from the gantry or the ground at full pace with no suit. Walked: roof, superstructure, the ring of space along the hull and round external fixtures, and over the collar, wings, elevons, tanks, and heat shield. The belly (heat shield, gear, lift engines outside) only docked or landed. Nobody may be outside when she casts off.

## 8.7a Running out
- Adrift (no thrust: dry, the drive dead or shut down): an alert and a slip: call a tow (needs comms; 800 + 40 an hour of the way to the nearer port, there in 6 h + half that; the Mule's real passage was tried and taken out, Q78) or wait; waiting, a ship passes at 5% an hour **if a hull of the fleet is making way on her water** (6.9.10; the paper names her), selling fuel at 3× (only to a dry tank) or a line at 60%. The tow's fee is paid at the berth. **The tow is a real Mule** (item 7 of the ships' checklist, 2026-12-06; 6.9.1): the nearest yard tug in her berth puts out, the log names her, her master, and her port, and she is off her harbour's board until it is done; with no Mule free the tow comes as before, unnamed. Hours and fee unchanged (Q78).
- Every can't-pay (a tow, fuel, rations, yard work) goes through one function, `shortOfCash`: since new debt it brings the application for an advance (SPEC 7.3.1; by comms adrift, when the tow is called; none with dead comms). Unsigned (or none): fuel, rations, and yard work are refused; a passing ship's fuel is bought as far as the cash goes; a tow takes the cash and her own cargo, and her name with lenders falls.
- Out of rations under way: mood −20 a day, fatigue +1 an hour, harm +1 an hour after two days.

## 8.8a Hazards
- Fire per tile, stepped each second: grows 1 a second, spreads 3% a second to a neighbour at 50+, through open doors only; burns 0.2% of the room's air a second; dies under 15% air; wears parts it touches a point a second; harms 5 a second on it, 1 beside (half in a suit). An extinguisher knocks 40 a second off the fires round its user. Crew fight a fire unasked.
- Air per room: breach −2%/s, vent −12%/s, the plant +0.2%/s, a dead plant empties the ship in 12 h; open doors, ladders, open tiles, and rooms that meet floor to floor share 10% of the difference a second. Under 25%: harm 2 a second unsuited.
- Doors are shut and opened by someone standing at them; shut, they hold fire and air but people still pass. Venting is done at the engine board or a breaker panel, under way.
- Harm 0-100: down at 100 until under 80; heals 2 an hour, 6 on the cot; half of it comes off work. Death waits for M4.

## 8.10a Yards and spares
- A port with a shipyard: repair (120 × difficulty + a used part, 3 h), bring up to the ceiling (25 a point, 5 an hour), overhaul (400 + 60 a point of ceiling under 95; a day and an hour a point): paid, done, and she is held until the hours pass. Spares at a yard: new 450, used 200, salvaged 70; at any dock office's chandler, used and salvaged at +20%. Racks: 4 / 8 / 14 by class.
- Ships are traded at a yard or a lot since 2026-12-07 (SPEC 8.10; FEATURES §164).

## 8.9a Classes
- The form's Applicant part chooses the class. A sector with no hull of that class in a lender's hands gives the Dray, saying so.

## 8.11a Her character
- Quirks from her chronicle's marks on each part: damage (never trusted, patched over), refit (well fitted), salvage (runs hot, an odd part), age past 40 (old bones); each changes wear, fault odds, or the drive's speed and thirst. Marks of damage are drawn as scorches on the part. Things left aboard (2-4, by her former captains): a stash, pages of a log, a scratched name, a spare; found maintaining that part. The logbook keeps both.
