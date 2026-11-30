# 14a. A living sector, as built at M5a (provisional, SPEC 20 2026-11-30 "made while building M5")

Part of [07-work.md](07-work.md) (7.1, 7.2), [14-events.md](14-events.md) (14.2, 14.3), and [05-sector.md](05-sector.md) (5.5, 5.8). Every number is *(tuning)*, in `src/content/living.ts`; the rest of those sections stands as the design. Everything here comes out of the sector's state and cites the chronicle entry behind it (SPEC 5.2).

## Contacts and trust (7.2)
- **Who.** The sector's living people of note at home at a living port, by trade: merchant a **broker**, banker a **lender**, pirate a **fence**, politician a **fixer**, officer a **quartermaster**, clerk a **harbour clerk**, preacher, doctor, engineer a **shipwright**, captain a **captain**, prospector or settler a **prospector**. The bar at their port is where they sit.
- **Met** by the background (the first contact, SPEC 11.4: trust 40), an introduction (25 + a tenth of the introducer's trust), or sitting down with them at the bar (10). Meeting someone learns their key entries (SPEC 5.8).
- **Trust 0-100.** A job of theirs done +8 (late +3, failed −20); a bad idea done +15 (failed −30); their loan missed −15, paid off +10. A job done reaches their **friends and kin** among her contacts (+2) and their **rivals** (−3), by the chronicle's links. Under 5 they are **burned**: they deal no more; half of them tell the law where they are (a tip-off: a harder search there, SPEC 13.4); a loan of theirs she owes goes to collectors.
- **What trust opens** (by kind): talk 0, refugees 10, a haul or papers carried 15, stores for the front 20, where a wreck lies 20, a smuggled load 25, a market report 30, forgeries 40, a loan 50, an introduction 50, a bad idea 60, a quiet word 70.
- **Sitting with them** is an hour ashore; they tell her something going round (truer the more they trust her) and put their slips on the table, turned over every 10 days.
- **A market report** (60 marks): a port in their system or the next, its prices as they are now (SPEC 6.5's remembered board, dated today).
- **An introduction** (every 60 days): someone the chronicle ties them to (friends, parents, children, spouse, their concern's head), alive, at a port, in a trade.
- **A quiet word** (every 90 days, 150 marks a point, −5 trust): one open charge of severity 3 or less on a sheet over their port (a clerk's reaches the port and the system; a fixer's the government too) is cleared, every copy of it.
- **Forgeries (Q40):** from a fence or fixer who trusts her 40+, at their table; quality 1 + the government's corruption ÷ 2, a step better from one at 80+ (1-3), prices as SPEC 13a. The back room deals goods only.
- **A loan (7.3):** a contact at 50+ in her system is a creditor of kind *contact*: 4% a month, 4 months, at most 3,000, nothing put up; on any application in her system, or asked for at their table (1,000, 2,500, 5,000). In default they are burned and their own people collect (SPEC 7.3.1's collectors).

## Contacts' jobs (7.1)
| Who | Job | From | Pays |
|---|---|---|---|
| Broker, captain | A haul, a surplus here to where it is short | the market | the board's rate +25% |
| Clerk, fixer | Papers carried (a fixer's to their government's ports) | — | a courier's +40% |
| Preacher, doctor | Refugees, from hunger, plague this year or last, or a war at the door, to the nearest quiet port | — | 60% of a fare |
| Quartermaster | Arms, medicine, fuel, or rations to their government's port at a front | their stores | +50% |
| Fence | 4-10 t of a good banned where it goes (the ban's entry is why) | their stores | 3× a haul's freight; the penalty twice the goods' base price |

- Their slips are on their table, not the board, and cite their cause ("Because: ..."). Their own goods go to their people at the far end, not the market.
- **Bad ideas** (trust 60, the first kind with a cause; pay a fee and a rate a day of the whole of it):

| Idea | From | Cause | Steps (an event at each port) |
|---|---|---|---|
| The lift | fence, fixer | a living exile and the place that put them out | aboard at their home (walk them up as a hand, a Talking check; in a crate, 2 h; or call it off), set down at the old home; carried, crossing `noPeopleCargo`; a search by the government over the old home finds them: harbouring (3) and it fails |
| The blockade run | fence, fixer, quartermaster | a live war's blockade | food or medicine to the blockaded side's port there: come in dark (Piloting 3; caught, running a blockade (3) on the blockader's sheet and the load seized), pay the cutter 400, or give up |
| The grudge | fixer, fence, broker | a rival of theirs (the chronicle's grudge) | their books at the rival's port (an auditor, Talking 3; caught, trespass (2) there; or pay the clerk 300), handed back |

## Salvage (7.1, phase 1)
- **Wrecks** are the chronicle's lost ships, where they were lost. She has word of one from a rumour, a story's pointer, a contact (*where a wreck lies*), or the gazetteer (a ship lost in battle: well known). One tried and found wanting is crossed out.
- **The outing**, from a port in its system (the dock office's *Wrecks you have word of*): hours there and back at cruise plus 6 at her (10 each way in open space), and the fuel for the way. Nothing happens in port meanwhile.
- **At her:** strip her carefully (the best aboard's Mechanics against 2: all the spares; failed, half and someone hurt 25), bring her alongside for the hold as well (the captain's Piloting against 3: spares and goods; failed, half and 35 harm), or leave her. Nothing where the word said: two more hours' looking, or back in.
- **Yield** by class (salvaged spares and tons: Dray 2 and 8, Whippet 2 and 3, Bullock 3 and 14, cutter 3 and 4 of arms, colony ship 1 and 6 of machinery; the rest carry what their home port makes), less 1% a year since (to 15%), halved for each time the history picked her over (`refit.salvage`). Stripped, she stays stripped.
- **A government's wreck** (its cutter), where it holds a port in the system: seen at 10% + 12% a point of strictness, *wrecking* (2) on its sheet.

## Rumours (14.2)
- **Going round:** each day 70% that something new starts (forgotten after 120 days, at most 60), made from the real state where its cause is: a port short of a good (below half its target; why: a stopped works, hunger, blight, plague, else the place's mood or founding), a government of strictness 3+ searching hard in a system where it holds a port, a living band working its haven's system, an unstripped wreck, a person of note with work, an embargo or a war coming between two governments (relations under −35, or under war's line with two incidents). The run starts with 40 days of it. It reaches a port 4 days a lane from where it started.
- **Heard** at the bar (a drink: 10 marks, an hour; a story 35% of the time), from a contact sitting with her (a lane further), from a hand at a talk whose past knows the subject (veteran, deserter, ex-law, wanted: patrols; wreck: wrecks; ex-captain: prices; owes: work; informer: pirates), on a former hand's postcard (8% a month each, no grudge).
- **Told** as it is, made more of, or wrong in a detail (bar 45 / 30 / 25; contact 50 + trust ÷ 2 / 15; crew 60 / 20; postcard 60 / 25). Made more of: a price 1.5-2×, louder words; wrong: another good, the next system, another port, the other trouble.
- **Settled** by seeing for herself: docked at the port (prices within 20%, its people's work, a band's base), a berth under the government in that system (searches), the wreck's outing, pirates met there, the news of the trouble. *So it was* if the world says so now; else *it had been, once* (told true), *there was something in it, not much* (made more of), *nothing in it* (wrong). The truth is never shown before.
- **The notebook** (N, the top bar's *Notebook*): people (kind, place, trust in a word, how met, jobs done and let down), what she heard (newest first, the date, who and where, how it turned out), the tales.

## Stories (14.3)
- **Told** at the bar (with a drink) and by a hand at a talk with nothing of their past to tell (30%): a well-known entry she hasn't heard (a headline three times as often): battles, losses, blockade runs, ports taken, deserters, landings.
- **Grown:** a step a 40 years since and a lane from where it happened, at most 3; the number it turns on grows with it (ships 4 / 9 / 20 / 60; hands 8 / 20 / 45 / 120; runs 1 / 3 / 7 / 12; and so on). A lost ship's tale names her true system up to step 2, the next system past it: a wreck she has word of.

## Politics each month (5.5, 5.9, 5.2.6)
- The 1st's step adds the history's own conflict rules (`conflict.ts` `conflictYear` with `per` 12: every yearly chance a twelfth; a battle a month as often as the yearly count makes; a war is fought from the month after it is declared; the form's start bias is off in play): incidents, wars declared, battles, places taken, blockades, peace, risings. The curated month's own peace roll is gone.
- Ports' authorities follow their owners each month. **A front** (a live war's goal's or blockade's system, or a battle's in the last 90 days): people there use 60% more arms, medicine, fuel, and rations.

## The full event set (14.1, M5b)
- 31 in transit, 31 in port (arrival and port), with five chains (a can's owner, a transponder's tale, a rescue's thanks, a stowaway set down, a race), on M5a's vocabulary: new conditions (a contact who trusts her, someone of note not met, a front, a war, a strike, plague, or hunger here, wanted here, cargo hidden, a former hand ashore, a wreck she has no word of, Founding Day, rumours heard) and effects (hear something, a tale, meet the stranger, the contact's trust, word of the wreck, a tip-off to the law). `content/events/sector.ts`.

## The almanac (5.8)
- Entries **learned** in play (a contact's life, a rumour's cause, a story's entry, a wreck stripped) show beside the well known, pencilled *(learned)*, and their causes open.
- **Her notes** on each government: berths under it, searches, bribes taken. Strictness and corruption stay unprinted.
- **When the run ends** the whole chronicle is open.
