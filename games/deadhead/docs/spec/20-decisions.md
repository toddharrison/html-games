# 20. Decisions

Newest block first. Each row: what was decided, and where it lives.

## 2026-11-30: made while building new debt (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Six kinds of creditor, each a real entity: the sector's living lenders, companies, ruling houses, congregations, and pirate bands (orgs of those kinds), and a private lender (a living merchant or banker of note at home in her system, nobody's head). In reach: based in her system (adrift, the system of the port the tow would take her to); lenders and bands one lane further too. The mortgage's lender is not one of them. *Provisional — confirm with user* | 7.3.1 |
| Their terms by kind (SPEC 7.3.1's table: rate, months, the most, pledge, favour, the name they ask, what they mind, the late step), coloured by the head's first trait (greedy, generous, pious, shrewd, cautious, reckless, cruel, honest). *(tuning)* *Provisional — confirm with user* | 7.3.1 |
| The form offers one creditor of each kind (the nearest; the reputable first), at most four, and lists one refusal a kind (at most three) with its reason. The sum: what she is short, rounded up to 100, at least 500; at a desk 1,000, 2,500, or 5,000. One loan a creditor at a time; none past 20,000 owed in all. *(tuning)* *Provisional — confirm with user* | 7.3.1 |
| The form is a paper over the deck that waits to be signed or put away: while it is out only signing, putting away, pause, and speed are taken. A command refused only because the form came (she was short) is taken and recorded, so the run replays. The clock pauses while it is out. *Provisional — confirm with user* | 7.3.1, 17.4, 18.6 |
| Signed, what she was short of is bought at once (the fuel or rations asked for, the yard job, the passing ship's fuel). The tow's form comes by comms when the tow is called with a fee over the cash (once a tow); signed, the fee is paid at the berth; at the berth no second form. Put away: the M3 fallback. *Provisional — confirm with user* | 7.3.1, 8.7 |
| Her name with lenders: −100 to 100, from 0; +10 a loan paid off, −8 a missed payment (and a failed job of theirs), −20 a default, −10 a tow unpaid (the M3 fallback line's "your name", now real), −5 a missed mortgage payment; 0.05% a month on every rate for each point under 0. *(tuning)* *Provisional — confirm with user* | 7.3.1, 7.5, 8.7 |
| Bills: interest monthly on what is owed; the first bill on the next 1st at least 10 days off; an even installment of the sum and its simple interest; the rest with the last. A miss (due unpaid at the next 1st): 10% (at least 50), the rate up a step, a letter; a job demanded from the second; default at the third (FINAL NOTICE, never again with them). Catching up clears the count, not a default. Only the mortgage's lender repossesses; collectors are M4 (`Loan.collect`). *(tuning)* *Provisional — confirm with user* | 7.3.1 |
| Pledges: a share is 15% of every ordinary job's pay; her own cargo is held by the harbour office at her next berth against the arrears, at the port's price; a second claim on the ship only makes the rate cheaper. *(tuning)* *Provisional — confirm with user* | 7.3.1 |
| Their jobs: a favour each month while the loan is open, pinned on her next port's board (size 2+); left at cast-off, the rate rises half a step; a job demanded when two behind is signed into her contracts at the berth (their goods loaded). Freight at the board's rates (a backroom load double), paid against the loan, the rest in cash; a penalty added to the loan; no crew share of a creditor's job. *(tuning)* *Provisional — confirm with user* | 7.3.1, 7.1 |
| Letters (the mortgage's too) are brought to her at once when she is in port; under way they wait for the next port as before. *Provisional — confirm with user* | 18.6 |
| Free and Clear's win is still the mortgage paid off; new debts owing don't stop it, and the file closed lists them (Q31). *Provisional — confirm with user* | 4.6, 14.4 |
| The form's Terms part (Part C; Help is Part D): further credit allowed or none, and other creditors' rates kind (×0.75), as they come, or hard (×1.5). Off the usual, the run is custom; neither is in the setup code. *Provisional — confirm with user* | 4.5 |
| M3's flaws: `{slot|low}` in the text table lowers a name's first letter mid-sentence; the `fire` scene answers the adrift slip (wait); the top bar's voyage line gives way first and a break ends the first row after *In development*. *Provisional — confirm with user* | 18.2, 18.4, 17.6 |
| Bots (all): sign the lowest rate when the form comes; ask for an advance only when stuck (fuel or rations to leave that the cash can't buy; a part she can't make way or land without that only a yard can fix, short of its bill); pay what loans want before the mortgage's extra, then cash above the reserve to the dearest loan. 20 seeds, before → after (paid off / repossessed): v2 0 / 18 (2 stuck) → the same; v3 two on wages 0 / 20 → the same; v4 two on wages 5 / 15 → the same; v4 alone 15 / 5 → the same; runs that borrowed 16, 17, 11, 3, none of them ending well; runs that never borrowed unchanged (Q34). Nothing retuned. *Provisional — confirm with user* | 17.7 |
| Scenes `loan` and `letter`, the tour's `debt` section; save schema 9 (older saves refused); a new stream `credit`; goldens re-recorded for the state's new fields only (play unchanged). *Provisional — confirm with user* | 17.3, 17.5, 17.6 |

## 2026-11-30: made while building M3 (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Wear under way by the hour for the parts in use (tenths of a point a day: drive 1, the rest 1-3), × upkeep factor, × burn for the drive train, × quirks; the approach's parts at each docking by approach (entry, powered, dock); ceilings −1 per 60 days under way, −3 per jury-rig, an overhaul to 95. *(tuning)* *Provisional — confirm with user* | 8.4 |
| Performance by band 100/95/85/65/0, and each part's effect (thrust, thirst, brownout, cooling's throttle, leaks, the autopilot's wander, docking time, refused approaches, stale air, comms for a tow). Sensors and cargo gear have no effect until M4. *(tuning)* *Provisional — confirm with user* | 8.3, 8.4 |
| Fault odds an hour per 100,000 by band (10/50/200/800) × grade (70/100/150%) × quirks, on `faults`; 30 kinds, two for most parts, each naming one fixture of its part (the hull a skin tile). The approach's parts roll a day's odds at a docking, noticed coming in, and give out at the next docking. *(tuning)* *Provisional — confirm with user* | 8.2, 8.5 |
| Tells: 3-12 h ahead of the fault; caught by the engine board's watch at (20 + 15 × Mechanics)% an hour, by anyone within 4 tiles at 15%, by the captain standing within 2 at once; a caught tell is half the work, one easier, and no spare. A sound tell starting is captioned without saying where. *(tuning)* *Provisional — confirm with user* | 8.4, 18.5 |
| Unfixed, a fault wears its part and shuts it down after 5-30 minutes; the drive's and reactor's (and a scorched bus) catch fire 2 minutes after; the hull's seam breaches. Faults worsen only under way. *Shut it down and limp* is a command from the helm, the engine board, or a breaker panel: no alert, no worsening, nothing from the part. The first trip has only its scripted fault (no random faults or tells while `flights <= 1`). *Provisional — confirm with user* | 8.5, 9.5 |
| Repair by grade: new restores to the ceiling, used to 80, salvaged to 60, +15/+10/+6 points. Jury-rig: 30 s, no spare, holds 6-48 h, −3 ceiling, back with half its shutdown time gone. The mechanic's edge: 50% longer. Maintenance: a point an hour at rate 1.0; in port its hours charged (the walk on top), under way an order or a *Maintain the ship* block. The bench: two salvaged into one used in an hour. *(tuning)* *Provisional — confirm with user* | 8.6, 11.4 |
| Outside: suits 30 s on and off, the lock's cycle 20 s, walking 3×, work 60%, a 1% chance a minute of a slip (10 harm; the tether holds); the surface is roof, superstructure, the ring of space by the hull and external fixtures, and the collar, wings, elevons, tanks, and heat shield walked over. The belly only docked or landed; nobody outside at cast-off. *(tuning)* *Provisional — confirm with user* | 8.1, 8.6 |
| Fire per tile and air per room, stepped once a game second: the numbers in SPEC 8.8a. Shut doors hold both but people pass them. Harm 0-100; down at 100, up under 80, healing 2 an hour (6 on the cot); half of it off work. No death until M4 (Q29). *(tuning)* *Provisional — confirm with user* | 8.8 |
| Adrift is an event chain: the `adrift` slip (a tow at 800 + 40 an hour of the way to the nearer port, if comms work, arriving in 6 h + half that; or wait), then a passing ship at 5% an hour (fuel at 3× for a dry tank, a line at 60%). Out of rations under way: mood −20 a day, fatigue +1 an hour, harm +1 an hour after two days. *(tuning)* *Provisional — confirm with user* | 8.7 |
| Every can't-pay (tow, fuel, rations, yard) goes through `shortOfCash(s, reason, amount)` (`sim/money.ts`), the seam for new debt; at M3 it returns false and changes nothing. The tow's fallback: it takes the cash and her own cargo. *Provisional — confirm with user* | 8.7, 20 (new debt) |
| Yards: repair 120 × difficulty + a used part (3 h); bring up 25 a point (5 an hour); overhaul 400 + 60 a point of ceiling below 95 (a day and an hour a point); she is held until the work's hours pass. Spares: 450/200/70 at a yard; used and salvaged at any chandler +20%; racks 4/8/14. Ships aren't bought or sold yet (Q30). *(tuning)* *Provisional — confirm with user* | 8.10 |
| The class is a line on the form's Applicant part. Each class starts from a hull of that class in a lender's hands (`Sector.others`); with none, the Dray, with a line. The Whippet gained lock controls at (6, 19). Choosing a class doesn't make the form custom. *Provisional — confirm with user* | 8.9, 4.5 |
| The Bullock's fit-all view is left side by side at about 12 px a tile at 1366 × 768: a 2 × 2 or stacked arrangement is smaller on a wide window (Q28). *Provisional — confirm with user* | 18.2 |
| Quirks come only from her chronicle's marks on each part (and her age past 40 years), six kinds; things left aboard (2-4) are drawn from her former captains on the `history` stream and found by maintaining the part they were left by (3% an hour); damage marks are drawn as scorches. *(tuning)* *Provisional — confirm with user* | 8.11 |
| Sound: `sim/hearing.ts` decides (hum, stutter, fans, a knock, fire, hiss, alarm, the berth), `platform/sound.ts` plays it through one `dice()`; the context starts on the first touch; a *Sound* button by the log mutes it (`deadhead/sound`); seeded renders through the dev hook. Footsteps, doors, and papers' sounds wait. *Provisional — confirm with user* | 18.5 |
| Bot v4 (`--upkeep`): maintenance blocks, caught tells seen to, spares kept at 4, faults seen to in port (a yard first), two 4 h outside jobs per port, yard bring-ups under 45 and overhauls of ceilings under 65. All bots now handle alerts through `tools/trouble.ts`, make her fit to fly before casting off, and wait out a refused course. v3 sees in port only to parts she needs to make way or land. 20 seeds (paid off / repossessed): v2 alone 0 / 20, v3 two on wages 0 / 20, v4 two on wages 5 / 15 (20% lost with a breakdown behind them), v4 alone 15 / 5; nothing retuned (Q27). *Provisional — confirm with user* | 17.7 |
| Scenes `tell`, `fire`, `vacuum`, `eva`, `yard`, `adrift`, `whippet`, `bullock`, all by real commands (adrift: the first fault shut down from the helm); the tour's `upkeep` section. The dev panel gains *Dry tank*. *Provisional — confirm with user* | 17.6 |
| Save schema 8; a new RNG stream `hazards`. *Provisional — confirm with user* | 17.3, 17.5 |

## 2026-11-30: new debt (user; built right after M3)

| Decision | SPEC |
|---|---|
| **The captain can take on new debt.** Beside the mortgage, a run can carry further loans, each from its own creditor. When the captain can't pay for something she needs (a tow, fuel, rations, yard work to make her fly), the paperwork offers **an application form for new debt** in the lender's-application style (SPEC 4.5, 18.6); a loan can also be asked for at any lender's desk. Decided by user | 7.3, 18.6 |
| **A new creditor, drawn from the sector,** not always a bank: a lender, a company, a ruling house, a congregation, a pirate band, or a private shark, whoever is in reach and would lend to her. Who it is decides the terms: interest, length, what is put up (the cargo, a share of every job, a second claim on the ship), and **what they want besides money**: jobs to run for them (hauls at their rate, a courier run, a passenger asked no questions about, now and then a load for the back room), used through the job system. Decided by user; the creditors' terms and numbers are the builder's *(provisional, tuning)* | 7.3, 5.3, 7.1 |
| Falling behind with a creditor brings their letters, a worse rate, a demanded job, and the captain's name with them; only the mortgage's lender repossesses. Collectors (and a creditor's people coming aboard) are M4. *(provisional)* | 7.3, 13 |

## 2026-11-30: made while building the playtest kit (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Scenes are played on the preset form from the URL's seed, `tour-1` if none (the tour's sector), and replace the save; the URL's query is cleared once played, so a reload resumes the run and the panel's links jump again. *Provisional — confirm with user* | 17.6 |
| `market` and `hall` are ashore at the start port (the first visit a player makes), not the first job's port; `docked` is ashore at the first job's port with the cargo handed over. An extra scene, `arrived` (docked there, still aboard), starts the tour's hand-over section. Scenes under way (`underway`, `crew`, `customs`, `month3` if flying) end paused. Scenes cast off as a player would: take the helm, plot, cast off, "fill it for me", lapse; events get the first sure choice. *Provisional — confirm with user* | 17.6 |
| `customs` is reached honestly: deliver the first job (for the cash), find a back room there or at the nearest port in reach (a full tank first), buy up to 8 t of a good banned there and at the nearest port where it is banned too (keeping the fuel money), sail, and stop in the docking stage, before customs at the berth. Whether customs looks is the seed's own roll. It can't be reached on every seed (e.g. `c7`, `scene-2`); the page says why and offers `tour-1`. *Provisional — confirm with user* | 13.4, 17.6 |
| `payday` is the last day of the month (day 30, 09:00) after two hands are signed on at the start and the first job is delivered: wages and the bill fall due at the next 1st. `month3` is bot v2 alone to day 60. *Provisional — confirm with user* | 17.6, 17.7 |
| Dev speeds: action 16× and 32× (160 and 320 steps a second), lapse 6 h a second (360); they live in the page, not `GameState`, so they change nothing the sim sees. *Skip to arrival* and *Pass 1 / 7 days* step the sim with recorded commands (lapse under way, the dock office's wait in port) and stop at an event, an incident, or the customs paper; they are not cheats. All three are in the dev panel, not the top bar (the tour's pictures stay as they were). *Provisional — confirm with user* | 4.3, 17.6 |
| Cheats (+5,000 marks, a drive fault, add a hand, fire an event; the tour's customs shortcut) write state. They are kept out of `GameState` (its hash and save schema 7 unchanged): a list in `deadhead/dev` with each cheat's tick and the number of commands recorded before it, so a replay applies it in the same place and matches. Any cheat marks the run DEV-TOUCHED in the panel and the replay. A hand added under way is drawn at the port she is bound for. *Provisional — confirm with user* | 17.4, 17.6 |
| The replay file is `{ setup, recorded, cheats, devTouched, ticks, hash, scene }`; `npm run replay` fails (exit 1) when the hash differs. The dev panel's words live in `platform/dev.ts`, not the text table, so they don't ship. *Provisional — confirm with user* | 17.6, 18.4 |
| The tour is in sections (`form deck port slip fault handover event customs crew win builder`); with none named it is played through from the form as before; named, each starts from its scene. Shots are named `<section>-<n>-<name>.png`. Its waits on walking, repairs, and lapses run at the dev speeds (32×, 6 h/s). `--changed` keeps the last set in `renders/tour-prev` and lists shots differing by more than 0.5% of pixels (a channel off by more than 24): two played-through runs differ by up to about 0.5% from lapse timing. *Provisional — confirm with user* | 17.6 |
| The bot and the sweep run on `node:worker_threads`, the cores up to 8, one seed (bot) or 25 sectors (sweep) at a time; `--check` proves the bot's runs identical. The two slowest property tests moved to their own files so they run beside the rest. `npm run test:quick` leaves out the property files. *Provisional — confirm with user* | 17.6, 17.7 |

## 2026-11-30: made while building the first job (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Where the first job goes (deterministic; first rule that finds a port): in reach on the first tank with its 20 t aboard, leaving 10 units; a job board (size 2+); within 2 days at cruise; the biggest board, then a lender's desk, then the shortest trip (`work`). Else the same at any distance (`far`), else any port in reach (`reach`), else the nearest (`nearest`). Every port already has a hiring hall and a dock office that wires, so those always hold. On 20 golden seeds 17 `work`, 3 `far`; first trips 12-103 h. *Provisional — confirm with user* | 4.5.1 |
| The start needs another port with a job board (size 2+) in the lender's system (`findStart`), so a qualifying destination always exists; in short test histories (relaxed) too. Default sweep of 1,000: all pass, remade for no start 64 (was 60). Starts in full-length sectors are unchanged on the seeds checked. *Provisional — confirm with user* | 4.5.1, 5.7 |
| The cargo: 20 t of a good the port can spare, legal at both ends, not fuel or rations, the one the destination is shortest of; with none, a sealed packet. The pay: a set fee of 1,500 plus the freight (24 a ton-day): 1,980 for a day's trip, 2,460 for two (the median on bot seeds), up to 3,900; the first bill is 3,000 (66-130% of it). Deadline a haul's plus 3 days; penalty a haul's. *(tuning)* *Provisional — confirm with user* | 4.5.1, 7.1 |
| The first contract is signed for ashore: handed over and paid when the captain stands at the airlock at its port, so *hand over the cargo* is a step of its own. Other jobs still deliver on docking. *Provisional — confirm with user* | 4.5.1, 7.1 |
| The slip's order puts *cast off* before *chalk up the watch bill*: the bill can only be set under way, and it comes up as she casts off. The nine steps tick on state, in any order, once each: the captain at the helm; a course plotted for (or a flight to) the port; a flight begun; a plan set under way; any repair finished; docked there; handed over; the board read (a `readBoard` command the job board tab sends once, after the hand-over); any hand aboard. A tick is a log line; the last says so. *Provisional — confirm with user* | 4.5.1, 18.6 |
| The slip is pinned under the roster in the left panel, not over the deck (it covered the lower deck's engine room, where the fault is). Put away, a corner shows (*Shipper's slip*); the captain's desk takes it out too (she sits first). It doesn't come out from the log. While it is put away, the hints stop. *Provisional — confirm with user* | 18.6 |
| Hints: a pencil ring breathing round the fixture (the helm, the part at fault, the airlock) and a dashed pencil outline round the control (the menu item, the course slip's *Plot this course*, *Fill it for me* then *Go to lapse*, the top bar's *Lapse* or *Watch bill*, the port's *Job board* and *Hiring hall* tabs). They never blink; amber stays for faults. *Provisional — confirm with user* | 18.6 |
| The form's Part C, Help: *keep the shipper's instructions* / *skip them*, on every form (not only after a first run), kept with the last form in `deadhead/settings`; it changes no number, so the run stays *usual terms*. A form saved before it keeps the slip. *Provisional — confirm with user* | 4.5 |
| The set contract replaces the first board's 20 t haul to the nearest port (SPEC 4.5's old line). The last captain's notes as hints (SPEC 18.6) stay unbuilt; the slip is the first job's hints. *Provisional — confirm with user* | 4.5, 18.6 |
| Both bots carry the first job to its port first and send `readBoard` once there. 20 seeds (paid off / repossessed; median days to clear): v2 14 / 6 (361) before, 14 / 6 (306) after; v3 two hands on wages 9 / 11 (326) before, 11 / 9 (270) after. Nothing retuned. *Provisional — confirm with user* | 17.7 |
| The goldens fly the first job (plot, cast off, the fault, dock, ashore to sign it over): at the helm 3,458 ticks `a30f1d53` (was 1,903 `ac862d4f`), on the autopilot 3,459 ticks `aadb7e00` (was 1,790 `36ec9c25`). Save schema 7 (`GameState.first`). *Provisional — confirm with user* | 17.4, 17.5 |

## 2026-11-30: made while building M2 (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Hands are drawn from the sector on `crew`: two in three born at the port, the rest anywhere settled, named in the birthplace's tongue; a trade sets the strong skill; each past is filled from real chronicle things (a war and side, a living government, a lender's living head, a house, a plague, a congregation, a ship lost in 40 years, a band's head, a ship that changed hands), the heir and twin taking that family's name. A hand becomes a person of note only when signed on. *Provisional — confirm with user* | 12.1, 12.7 |
| The service book: 1-4 lines of 1-6 years on ships of note working then (with their captain then), else an unnamed hauler; a past shows as a 2-4 year gap (deserter, wanted, heir, congregation) or a struck line (ex-law, doctor, informer, ex-captain); veterans end on a navy cutter; 1-2 letters, honest by what they were like, generous, or to be rid of them. The portrait is drawn from six looks (build, skin, hair, tone, a mark, clothes), which also colour them on the deck. *Provisional — confirm with user* | 12.5, 12.7, 18.6 |
| Asking terms: the spec's wage and share; temperament moves the ask (proud and vain +15%, generous −10%); the captain's name 3% per 10 points; the terms they don't prefer +20%; haggling is Talking at difficulty 2, once a book, 15% off on a pass. *Provisional — confirm with user* | 12.4, 12.5, 7.5 |
| The hiring hall is a tab of the port's papers: books on the bar table, one open; the port's size ± 1 (1-6), ± 1 for a name of ±20; turned over every 3 days; former hands put ashore there without a grudge come first. Signing off is done there too. *Provisional — confirm with user* | 12.5, 18.6 |
| Signing on: a berth (any bed or bunk spot but the captain's), a post by best skill (a fighter at the cargo hatch), the book's next line signed, an entry in the chronicle; mood 55-70, loyalty 35-50. Signing off: paid up if the cash runs to it; clean is paid up at size 3+; not clean costs the name 6 and the watchers' loyalty; a damning letter for a hand who wasn't bad costs the name 3. *Provisional — confirm with user* | 12.5, 7.5 |
| Wages fall due on the 1st (part of a month for a new hand); a wage still owing at the next 1st is a missed payday (mood −15, loyalty −8, more for the tight-fisted, halved for the loyal); paid on time, loyalty +2. Packets are paid with the captain sitting at the mess table; each who waits while another is paid loses 6 mood. Shares come out of every job's pay and every sale's profit over cost. *Provisional — confirm with user* | 12.4, 18.6 |
| Mood moves a third of the way a day toward its causes (the numbers in SPEC 12.7); loyalty slowly; bonds −2 a day for clashing temperaments, +1 for a trait shared, +1 for a watch together. They leave at the next port on mood 20 or less without loyalty, two missed paydays without loyalty, or a want met (unless devoted); friends at 50+ go with them. *Provisional — confirm with user* | 12.3, 12.7 |
| Lines read at M2: narcotics and livestock in a job or a deal, a named government's ports, a failed job, a friend signed off, and an event choice that robs the poor. People as cargo and firing on the law wait for M4. A line crossed costs mood 15 and loyalty 6, and they say it. *Provisional — confirm with user* | 12.2, 12.7 |
| Orders: the roster selects who deck clicks command (UI state); an order holds over the bill until done or stood down; idle hands go to their post. Initiative on a fault for Mechanics 2+: 20 s × temperament, +30 s asleep, some leave it (lazy 50%, +20% when fed up). Refusal below mood + loyalty 50 (plus traits); it is said and logged, and the command stands refused in the world. *Provisional — confirm with user* | 9.4, 9.7 |
| The watch bill's rota: 8 h sleeps spread from hour 0 to hour 16, the most tired first and the captain last among the fresh; the helm to the best pilot awake, then the engine board, then the sensors; meals at hours 7 and 19 within three hours; a cook the hour before; the accounts once. A captain alone keeps M1b's fill. *Provisional — confirm with user* | 10.3, 10.9 |
| Fatigue as the spec, plus: 6 an hour at a repair, −2 at rest, −8 an hour for everyone while time passes in port; nodding off 25% an hour at 90+ on watch; wake under 60; a captain at 95+ takes no orders, and arriving asleep sleeps it off in port before anything else. *Provisional — confirm with user* | 10.6, 10.9 |
| Experience is ds of work in a station's skill; a level n → n+1 costs (n + 1) × 480 h (2 → 3 in about six months of 8 h days); a check gives (10 + 10 × difficulty) h, double for a failure; training at the workshop bench, double beside someone better there. *Provisional — confirm with user* | 11.3, 11.7 |
| Repairs roll Mechanics when the work is done (difficulty 1 for the coolant line, 2 for an event's fault; +10% with help); a failure undoes half the work and spends no spare. *Provisional — confirm with user* | 11.2, 11.7 |
| Talks: at the mess table (the desk seats one), 30 s sat together in action pace, once a day under way; the talk slip reuses the event engine. A talk in the watch bill is quiet: told and logged, no slip. *Provisional — confirm with user* | 12.3, 10.3 |
| Banter: 150 lines in 12 situations, a quiet line maybe every 3 h of lapse; bubbles on the deck and a line in the log. The banter stream rolls nothing when nobody is aboard to speak. *Provisional — confirm with user* | 12.6, 12.7 |
| Crew events at M2 (11 and the talk): an argument (friction), a creditor (owes), recognised on the dock (deserter, wanted, informer, ex-law, heir), wages owed (unpaid, not loyal), homesick, a card game (gambler), petty cash (light-fingered), a cook's feast, a bad omen (superstitious), late back from shore (drinker), an old war (veteran or wreck). The engine casts crew by filters and gains crew conditions and effects. *Provisional — confirm with user* | 14.1, 12.3 |
| Captain backgrounds: the past is the first of two templates the sector can fill, told in the second person on the articles; the first contact is a new person of note at a port in her system. The purser's edge is built (spread 2 points better, jobs 10% better); the other three wait for their systems. *Provisional — confirm with user* | 11.4, 11.7 |
| Bot v3: `npm run bot -- --crew N --terms wage|share` keeps N hands (best value in piloting and mechanics for the ask; plain `npm run bot` is still v2, alone), pays packets at the mess table in port, sets the bill from the rota, signs on again after a quit. Its plans now cover the trip on the autopilot plus 15% and 6 h (a plan that ran out left the captain awake at the helm). *Provisional — confirm with user* | 17.7 |
| The ship's articles (the Crew button) are the crew's papers aboard: terms, mood and loyalty as words, what is known, friends and friction, the book; the pay packets are envelopes on the mess table. The tour sets wages owed and a bond through `window.deadhead.state()` writes to reach the packets and an argument; play never does. *Provisional — confirm with user* | 18.6, 17.6 |
| Save schema 6 (crew files, bonds, the hall, former hands, the employer name, what was said, the talk, the stove, the captain's background). *Provisional — confirm with user* | 17.5 |

## 2026-11-30: hiring shows a CV (user; built in M2)

| Decision | SPEC |
|---|---|
| A candidate is shown as a CV: their service book drawn as papers (portrait, name, age, birthplace, ships served with years and berths from the chronicle, skills in their own words, asking terms, reference letters clipped inside; a past shows only as a gap or a struck-out line). Hiring signs its next line; it stays their record aboard. Decided by user (the CV); the layout is the builder's | 12.5, 18.6 |

## 2026-11-30: the first job (user; built after M2)

| Decision | SPEC |
|---|---|
| **An integrated tutorial: the first job.** The run starts with a set contract signed with the papers: a paying delivery from the starting port to a destination chosen for its work (in reach on the first tank, a busy job board, a hiring hall, a lender's desk or a wire office), so the first trip carries the captain to a place with more jobs. It pays enough to matter against the first bill. Decided by user; the numbers *(tuning)* | 4.5, 7.1 |
| The tutorial is in the world, not an overlay: the shipper's instructions (a slip or a letter) list the steps and tick them as they're done: walk to the helm, plot the course, fill the watch bill, cast off, deal with the fault (M0's scripted fault, already on the first trip), dock, hand over the cargo, read the job board, and, at the destination, hire a hand. Hints point at things on the deck. It can be put away, and later runs can skip it (a line on the application form, remembered in `deadhead/settings`). Proposed; the details are the builder's *(provisional)* | 18.6, 4.5 |
| Choosing the destination for its work also answers Q24 for the first trip: a start is no longer luck of the draw about whether there's work within reach. *(provisional)* | 4.5, 5.7 |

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
