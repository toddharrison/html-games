# 6.9 The fleet: a sector that works without her

The user, 2026-12-04: *"it needs to be a real living system. things happen without the player that affect the sector. mail delivery, cargo, piracy, wars."* Pillar 2.5 already rules out a world that waits for the player. Until M5L, trade between ports was a share of the gap moved each day (6.4), the mail a share of each pigeonhole, and other ships dice rolled near her. From M5L **every ton that moves between ports is in a hull that exists**, and what happens to that hull happens to the sector. Built in items (TODO, M5L); numbers are *(tuning)*; `content/fleet.ts`.

## 6.9.1 Hulls
A hull is a working ship: a name, a class (the seven trade classes of 8.9 and 8.9.1: Whippet, Dray, Bullock, Sumpter, Hackney, Tun, Mule), a master, a home port, a hold of real lots, and a place: at a berth, or on a course with a day she is due. `GameState.fleet`, in ID order; `sim/fleet.ts`; rolls on the `fleet` stream. *Built (item 1).*

| Who | From |
|---|---|
| **Ships of note** | The chronicle's freighters afloat (`Sector.ships`): they work as themselves, their names and masters read from the chronicle. Not hers, and not the hulls a lender holds for sale (the form's other classes). One the chronicle loses leaves the fleet |
| **Tramps** | Hulls the chronicle never wrote down, fitted out where the trade wants carrying (6.9.3): a name from the sector's own tables (for someone of the master's, not the master), a master with a name and no more, a home port. A tramp is a Whippet, a Dray, a Bullock, a Sumpter, a Hackney, or a Tun, whichever would clear most there |
| **Yard tugs** | A Mule at every port with a yard: the chronicle's own where a yard built one (8.9.1), else a tramp tender fitted out there. She carries nothing and lies in her berth until a hull adrift calls (below) |

**By class** (item 7 of the ships' checklist, 2026-12-06; numbers in `content/fleet.ts`, all *(tuning)*):

| Class | What she does in the fleet |
|---|---|
| Whippet, Dray, Bullock, Sumpter | Carry any good for freight (6.9.2) |
| **Tun** | Only fuel and ice (`ClassData.carries`): she weighs no other gap and takes no other lot |
| **Hackney** | A packet: **fares first.** Between two ports she takes up to her berths less a crew of 4 in passengers, as many as the mail between those ports says travel (the pair's sacks a week over 100, less the fares already under way in another packet), at 40 marks a fare a day of the way, with the sacks waiting for that port at the post's rate; freight fills her small hold after. With no freight worth sending she sails on fares alone where the way is open |
| **Mule** | Never trades (no load, no ballast leg, no month's purse to fail on). **The tow:** when a hull adrift calls (8.8), the nearest Mule in her berth by the route's hours puts out (the lowest id on a tie); she is away from her harbour's board until the tow is home. She also puts out for a hull of the fleet in distress, and tows her in at her real passage (6.9.10). The captain's own tow keeps 8.8's hours (Q78) |

Costs a day: Whippet 90, Dray 150, Hackney 170, Sumpter 200, Tun 210, Bullock 260; a tug's keep is her yard's. Days alongside: one, and two for a Bullock, a Sumpter, or a Tun. Measured over 10 sectors, 60 days of play, a sector: 133 hulls (Whippet 72, Dray 27, Hackney 13, Mule 10 of which 9 are tenders, Sumpter 6, Bullock 4, Tun under 1), 4,036 t landed (before: 103 hulls, 3,807 t), 73 packet sailings with fares at 9 fares each. **Tuns are scarce in play** (the chronicle's only; no tramp Tun was fitted out in the ten, since fuel and ice alone seldom clear her costs): a number to look at when the user asks.

A band's raiders and a government's cutters work on these hulls (6.9.7); they aren't yet hulls themselves.

## 6.9.2 A voyage
A master carries for shippers and is paid **freight**, as the captain is on the board (7.1): she doesn't own the cargo. (Tried first and dropped, 2026-12-04: masters buying and selling at the port's prices. Over these lanes a hold's margin can't pay a hull, as it can't pay the captain, so little moved and a third of the markets went short.)

| Step | Rule |
|---|---|
| A load | Between two ports, a few tons at a time of whichever good is dearest there against here by its price factor (6.3), the gap closing as she loads, until the hold is full or no gap is worth sending (6.4's least gap, 12%). The seller keeps half its target; the buyer isn't filled past its target and a fifth, counting what has already sailed for it. Nothing goes where either end bans it. No haul is longer than 30 days at a Dray's cruise |
| Freight | 12 marks a ton a day of the way at a Dray's cruise (half the board's rate of 6.7: the trade's rate against a consignment's), times the good's price factor where it is going (100-250%): a short port pays over the rate. Less her fuel at the port's price and a fee at each end |
| Reach | The captain's own rule (10.2): the fuel for the trip on the autopilot must fit her tank, at cruise if it does, on economy if only that does. **Hulls bunker at a way station half way over each lane** at 180% of fuel's base price, 3 hours alongside, so the longest stretch between bunkers is what the tank must hold. The captain calls at them too (10.10) |
| Choose | The load from here that clears most a day (the days there and her turnaround). If it doesn't cover her running costs she weighs the ports where most cargo lies waiting (stock over target; up to 12 of them) and goes in ballast to one whose best load clears more a day over both legs, less for each hull already there or bound there empty. Else the thin load, or she waits; after three idle days she goes home |
| Shut ports | An embargo, a war, or a blockade (5.9) shuts a pair of ports to her unless she is a runner (one hull in six, by her number) |
| Sail | The lots come out of the port's stock when she casts off. Where she is on the way is real: a lane or a system, and a share of that stretch done (`hullWhere`) |
| Arrive | The lots go into the market's stock (the price steps down), the freight into her purse, the movement onto the harbours' boards (`GameState.shipping`, the last 400). She lies a day, a Bullock two |
| Money | A purse by the month: freight and fares, less fuel, fees, and running costs a day (by class, 6.9.1) |

**Her bunkers** are paid for at the port's price but don't come out of its stock (Q70): the works that make a sector's fuel were sized before there was a fleet to burn it, and a fleet of a hundred burns more than a sector makes.

**What is left of 6.4's flow:** inside a system a quarter of the old rate stays (lighters: nobody's story). Over lanes none: if no hull crosses, nothing does.

## 6.9.3 Hulls come and go
The fleet's size isn't set: it follows the money, on the 1st of each month.
- **Laid up:** a hull whose last three months sum to a loss is laid up where she lies, once she is in. A tramp laid up six months is sold out of the sector; a ship of note waits.
- **Fitted out:** at each port with a berth free (two a size, counting hulls based there), the class whose best load out clears the most over her running costs, if it clears twice them: a laid-up hull of that class lying there first, else a new tramp.
- **Before the run opens** the markets and the fleet have 120 days together (`WARM_UP_DAYS`), with fit-outs every 5 days, not monthly, so the fleet she meets is the one the trade supports.

So a war that shuts a lane lays hulls up; a shortage that lasts brings hulls to it.

**Measured** (4 sectors of 14-35 ports, as the run opens): 61-127 working hulls, three in five of them Whippets; 56-137 tons landed a day; goods at twice their price or more in 15-39 markets' lines against 11-36 under the old flow, none or two empty against none to four. A new game takes about twice as long to make (the tests 41 s for 18 s).

## 6.9.4 What it does to her
- **Prices move in steps**, when a hull comes in, not a little every day; a port a hull hasn't called at is dear in what it lacks and cheap in what it makes.
- **Competition:** the gap she saw yesterday may have sailed. The board's hauls (7.1) stay hers to take.
- **Honest work pays better than it did (2.3)**, by the bots on 20 seeds, before (`775860b`) and after items 1-8 (free and clear / repossessed / dead / stuck; median days to clear):

| Bot | Before | After |
|---|---|---|
| v2, alone | 0 / 12 / 8 / 0 | 0 / 8 / 12 / 0 |
| v3, two on wages | 0 / 12 / 6 / 2 | 0 / 10 / 9 / 1 |
| v4, alone | 9 / 9 / 2 / 0, 480 d | 11 / 6 / 3 / 0, 300 d |
| v4, two on wages | 4 / 15 / 1 / 0, 571 d | 10 / 9 / 1 / 0, 379 d |
| the smuggler (v4, alone) | 4 / 15 / 1 / 0, 659 d | 7 / 11 / 2 / 0, 350 d |

- **Why**, v4 alone, a run's average: the mail 10,434 → 47,816 marks (1,201 → 6,308 sacks: a pigeonhole now fills until a hull sails its way, where before 15% of it went every day, and mail posted on piles up at the ports between: Q71); trade 12,561 → 47,101 against goods bought 10,440 → 32,941 (ports a hull hasn't called at differ more); hauls 29,093 → 45,552 (danger money, rushes); couriers and fares about halved (37,272 → 23,235; 18,620 → 9,657: the bot takes the mail and the trade first). Fuel 21,975 → 43,500 (a fifth of what she earns before and a quarter after). Without the mail's rise she would be worse off than before. Nothing retuned (17.7).
- **After the clerk's share (7.6) and her way stations (10.10)**, and with routes reckoned the same on any day (17.3), the same bots (free / repossessed / dead / stuck; median days): v2 alone 0 / 11 / 9 / 0; v3 two on wages 0 / 11 / 9 / 0; v4 alone 12 / 6 / 2 / 0, 311 d; v4 two on wages 10 / 10 / 0 / 0, 432 d; the smuggler 10 / 7 / 3 / 0, 287 d. v4 alone, a run's average: the mail 47,816 → 25,212 marks (6,308 → 3,606 sacks: the clerk's share), hauls 45,552 → 76,959 (the long hauls a way station opens: called at in 14 of 20 runs, 5 calls a run), trade 50,075, fuel 40,889. Honest work clears the mortgage about as soon as before the clerk's rule, by the hauls and not the mail. Nothing retuned (17.7).

## 6.9.5 Seeing it
| Where | What | Built |
|---|---|---|
| **The chart** | Hulls under way as small darts heading the way they go, to the right of their lane: filled with cargo aboard, hollow in ballast, bigger by class. The system map draws the hulls crossing it between its ports and beacons. The pointer on one: her name, class, master, where from and for, and what she carries. Every hull is drawn where she is (not as far as a port's news goes) | Item 2 |
| **The harbour's board** (the dock office) | A chalkboard (18.6): *In port*, *Expected*, *Sailed* (the last 14 days), *Laid up*: each hull's name, class, master, where from or for, and what she took | Item 2 |
| **The scope** | A trader passing is one of the fleet's hulls under way on that lane or in that system (likelier the more there are; none where there are none). The log names her, where from and for, and her cargo | Item 2 |
| **The bar** | The masters of hulls in port sit there; a tramp's master has a drink and the prices where she came from | Not yet |
| **The log and the news** | A hull taken is news from the haven's system; a hull overdue or posted missing is on the board where she was bound (6.9.7). A first arrival after a blockade | Item 4; item 5 |

## 6.9.6 The mail and the news go by hull
*Built (item 3).*
- **The mail.** A post office's sacks wait for a hull (7.6's share carried off each day is gone). A hull casting off takes the pigeonhole for her port, and those for any port nearer from there than from here; landing, she delivers what is for that port and posts the rest on in its office (a port with no office: delivered as far as it goes). So the counter she reads empties when a hull sails that way, and fills between sailings. The oldest postmark is still held to three times the route's days.
- **The news.** A system has its own news at once. A hull in from another system brings what that system had when she left it (`news.heard`); a port no hull calls at doesn't hear. The reckoned days of 5.8 are gone. What her own sacks bring first is still marked hers (7.6).
- A hull taken loses her sacks with her (6.9.7).
- **Not yet:** her own letters still take the route's reckoned days (7.6).

## 6.9.7 Raiders and cutters
*Built (item 4).* `sim/raids.ts`; `content/fleet.ts` `RAIDS`; rolls on the `fleet` stream; `GameState.raids` (the last 160).

A band (5.2.2) with a living haven works **its waters**: the haven's system and the lanes off it. Its prey is a hull that is there with cargo aboard. Against the captain its raiders come in a hull it took, where it has one fast enough (8.9.1, item 11).

| Step | Rule |
|---|---|
| A strike | Each day, 3% for each laden hull in its waters, up to three (the form's many pirates: twice); one of them, by lot |
| She runs | She outruns them by her class: Whippet 60%, Dray 35%, Bullock 15%; less by the cover (5.10.5) on her stretch of the lane, where they are close before she sees them |
| A cutter | The strictest government with a living port in that system keeps the beat: 8% a point of strictness that a cutter comes up in time (on a lane either end's, halved). The band is 10 the poorer. Where nobody governs, nobody comes |
| Robbed | The dearest 20 tons she carries, and the freight on them. The loot lands in the haven's market (cheap goods where the band sells); the band is richer by 5 a ten tons |
| Taken | One time in eight: hull, cargo, and sacks. A ship of note goes into the chronicle as the history's own raids do (`raid.ship`, `takeShip`); a tramp gets a line (`raid.hull`). Either is news from the haven's system, carried as news is (6.9.6). The band is 60 richer |

**It feeds back:**
- **Masters shun raided water.** A lane or a system with three robberies or takings in 30 days: no master who isn't a runner (6.9.2) loads or goes in ballast across it. The port beyond goes short, the runners who still go are the prey, and with fewer of them the raids thin and the masters come back.
- **Danger money.** A haul on the board (7.1) over raided water pays 15% more for each robbery of late on its worst stretch, up to 60%; the slip says so.
- **A richer band is a worse one to meet:** the hands a band's raider brings alongside her (15a) are by its wealth.
- **Overdue.** A port doesn't know a hull was taken: its board (6.9.5) expects her until her day, then lists her *overdue*, and after 10 days *posted missing*. A hull that was robbed says so when she is in.
- **On the radio.** In the same water with her comms alive (not in a field, 5.10.5), the captain hears it: the hull calling, a cutter answering, or nothing after.
- **The chart** marks raided water in red dashes, heavy where masters won't go.

**Measured** (a year without her): a band strikes about once a week; in a sector of three bands 42 hulls outran them, 10 were saved by a cutter, 26 robbed, 1 taken, and a lane was shunned 54 days of the year. Two years of it in that sector: goods at twice their price or more in 137 of 622 lines against 116 with no raids. Three sectors in six had no band at all.

**Not yet:** raiders and cutters as hulls on the chart with beats of their own, and her own meetings drawn from them (she still meets a band's raiders by 15a's roll in the same waters); ransom; wrecks left where a hull was lost (salvage, 14a); a bounty on a band as a job; a band ending by its losses (the history's yearly rules, item 6).

## 6.9.8 War on the lanes
*Built (item 5).* `sim/war.ts`; `content/fleet.ts` `WAR`; rolls on the `fleet` stream. A war (5.9) already shut its sides' ports to each other and a blockaded system to everyone but runners (6.9.2), and made a front hungry for arms, medicine, fuel, and rations (6.2). Now it works on the hulls.

| What | Rule |
|---|---|
| **A blockade** | Kept by the side that doesn't hold the system. A hull on a lane into or out of it, bound to or from a port that isn't the blockader's, is met once a voyage. She slips through by her class (Whippet 65%, Dray 50%, Bullock 35%). Caught, one time in six she is a **prize** (hull and cargo to the blockader's capital, the cargo sold there and she too after 20 days, to work from that port under a new master; a ship of note changes hands in the chronicle, a tramp gets a line; news from that system; overdue where she was bound, 6.9.7), else **turned back**: the same water the other way, home with her cargo and no freight for it |
| **A convoy** | A laden hull for a belligerent's port in a system its war is fought over (the goal's, the blockade's) sails with a cutter: raiders (6.9.7) let her be. The board says *in convoy* |
| **Requisition** | On the 1st, each government at war one time in three takes up a hull of its own ports lying in one of them (a ship of note before a tramp) for 90 days or until peace: she lies there, her costs paid in scrip. A ship of note taken up is in the chronicle and the news |

The harbour's board says who ran the blockade in, who came back turned, and who the navy has; the chart rings a blockaded system in chalk white; in the same water the captain hears a cutter hailing on the radio.

**Measured** (a sector of 42 ports, its biggest government's capital blockaded for half a year, prizes then lost to the sector): 301 hulls met; 176 ran it, 108 were turned back, 17 made prizes; working hulls 156 to 125 (the system's own masters laid up with nowhere to carry); goods at twice their price in 18 of the system's 120 lines against 1 before. A blockade of years took 44 prizes and half the fleet, so a prize is now sold back into trade.

**Not yet:** cutters as hulls on the lane's ends; convoys as hulls sailing together; a blockade's work on the captain beyond 5.9's own (the patrols she meets, the bad idea of running one, 7.2).

## 6.9.9 Boom and bust
*Built (item 6).* `sim/years.ts`; `content/living.ts` `YEARLY`, `RUSH`; rolls on the `politics` stream, as the month's step (5.5) does.

**The history's yearly rules (5.2.3) go on in play**, each set once a year at its full odds, on the 1st of its own month, after the month's own step:

| Month | Set | What a run of some years sees |
|---|---|---|
| 2 | The economy | Places grow and shrink; works open, grow, and shut; ground is worked out; booms; hunger; a place with too few left is abandoned |
| 4 | Places | Lanes charted, bodies surveyed, strikes made, colonies sent from crowded places, stations built where there is reason for one |
| 6 | Polities | Money and navies, tariffs and repeals, claims, coups, falls |
| 8 | Organisations | Companies founded and failing, unions and wage cuts, bands formed by a wrong, raiding, outlawed, crushed |
| 10 | Ships | Freighters built, refitted, sold, repossessed, wrecked |
| 12 | Chance | Plague along the lanes, blight |

The month's own step keeps people (age, death, succession), the month's politics, and the wars (5.5, 5.9). People's marriages and children (5.2.3 step 2) aren't run in play.

**The present keeps up** after each set: governments and distances are reckoned again; a new place gets a port and a market (opened at 40% of its targets, so it is dear and hulls come); every market's targets follow its place's people and works as they now are; a port's size, authority, yard, and lender follow its place; a freighter the chronicle builds joins the fleet where she lies, and one a band takes leaves it. Everything written is dated that month and is news.

**What the run holds is kept whole:**
- **A place emptied in play is a ghost.** It stays on the chart with its port and its market: nobody's authority, no yard, no lender, nothing wanted or made. She can still berth there and leave. (Taking it off the chart would break what points at it: contracts, sacks, sheets. Provisional.)
- The captain's ship and the hulls a lender holds for the form aren't the chronicle's to lose; her hands aren't the plague's to take.
- **A crackdown never bans a necessity** (fuel, medicine, machinery, rations, grain, ice, ship parts, metals, chemicals, ore), licensed or not. Found here: a government taxed fuel, then banned it, and with every ton in a hull its whole realm ran dry and half the sector's fleet was laid up in two years.

**A rush.** Where a strike is made (ore, ice, or gas found on a body: at the biggest port in that system), where a boom starts, and at a place founded in play, people come for 120 days and use twice as much of rations, liquor, machinery, textiles, medicine, and fuel (at least a crowd's worth, however small the place). Prices there rise, so hulls come (6.9.2) and the board fills with hauls (7.1). The dock office says there is a rush on; the chart marks the system with a gold spark.

**Measured** (ten years of the calendar, the captain ashore; five sectors of 21-42 ports): 2 to 5 places founded in each and none to one abandoned; 4 to 14 freighters built and 2 to 8 lost; bands formed, raiding, and crushed in every one; a war in four of five. The fleet follows it: 107 hulls to 116 in a sector at peace; 128 down to 89 through a war with a blockade, 154 at the peace, 132 at the next war. Ten years take 2 to 15 seconds to play through.

**Not yet:** a rush drawing hands (the hiring hall thin elsewhere, full there); a ghost port's own look; a place she holds contracts for being wound up properly; the captain's own lender failing.

## 6.9.10 Distress (built 2026-12-07; the user, 2026-12-06: "if there's the tug, then other ships should send out distress calls from time to time and need help")
**Every number here is provisional** (`content/distress.ts`; taken while building, not settled with the user: SPEC 20's block, Q79-Q81). `sim/distress.ts`; rolls on the `distress` stream, two a day for every working hull.

**A hull in trouble is a real hull with a real cause.** Each day a hull under way (not a tug, not one a navy has taken up) may stop where she is and call:

| Cause | When | She needs |
|---|---|---|
| A breakdown | 40 in 10,000 a day, times her class's upkeep (6.9.1) over 100, and 3% more for each year since a ship of note was built (up to 150% more; a tramp has no years on record) | A spare and someone's hours |
| A fire | One breakdown in 20 | Her people taken off: she is lost either way |
| A flare | 300 in 10,000 a day inside a system whose star is flaring (5.11) | A spare and hours |
| A dry tank | 20 in 10,000 a day out of a port whose fuel stood under a quarter of its target when she sailed | Fuel: 3 days of her burn |
| Robbed | One hull in 4 that a band robs (6.9.7) is left without a drive | A spare and hours |

Stopped, she holds her place (`Hull.stop`; `hullWhere`), is no longer on that water for other hulls, doesn't arrive, and her port has her due until her day and **overdue** after it. The time she lies is added to her voyage if she gets under way again.

**Who hears.** A port hears her within 96 hours of the way of a system with a living port, unless she lies in a dead star's field (5.10) or that system's star is flaring. Any hull making way on her water passes the call on. Unheard, nobody comes.

**The tug.** Heard, the Mule in her berth with the fewest hours to her puts out, if that is within 240 hours of the way; never alongside in under 6. She tows her to whichever end of her voyage is nearer at 60% of the way's pace, for 800 + 40 an hour of the tow off the master's purse; towed back, her cargo goes ashore again and earns no freight. The harbour board says *towed in by the …*, and she lies 3 more days in the yard's hands. A burning hull the tug can only take the people off. A tug whose call ends before she is up turns for home.

**The custom of the lanes.** Each day a hull making way on her water stands by at 6% a hull (up to three): gives her what she needs for what it is worth (the price below), loses 12 hours, and she is under way.

**Lost.** After 12 days with nothing done (2 for a fire) she is posted missing: off the fleet, on her port's board as overdue and then missing (6.9.7's board), in the chronicle (`lost.adrift`, `lost.fire`, `lost.burned` with a wreck for a ship of note, to be found: 7.1; `hull.*` for a tramp), and the news travels. *Burned* is with her people taken off; *fire* is all hands.

**The captain hears** a call on her own water each hour under way (never on the first trip, with trouble on the scope, adrift, at a way station, or with dead comms): anywhere in a system she is crossing, or within 36 hours ahead or astern on her lane. It comes as **a strip off the comms' printer** (an event, 14.1; not the contact report the frame named: the hull is hours off, not on the scope): her name, class, master, where from and bound, what is wrong, how far off her course, the hours standing to her costs (2 alongside, 3 more across a system, twice the way back for one astern), and **what the board at the port she sailed from said of a hull by that name** (lying there, sailed from there, overdue there, or nothing). Each call comes once.

**Alongside** (a second paper), what she can give is what she has:

| Choice | Takes | Earns |
|---|---|---|
| A spare and a hand's hours | One spare (the roughest first), 4 hours, a mechanics check (difficulty 2, the best aboard) | 700 marks if she goes; the spare is spent either way |
| Fuel | 3 days of the hull's burn from her own tank | Three times the base price |
| Rations, to last them until someone comes | 6 days for everyone aboard | 12 marks a day a head; her call lasts 6 days longer |
| Take her people off (a fire) | A free berth each (as many as she has) | A fare each, 250 marks, landed at her own destination within 30 days; the hull is lost |
| The tow, in a Mule | Her own passage at 60% pace, to her own port | 800 + 40 an hour of the way left, paid when they are in |

Standing by and its answering: **the master's thanks** (trust +15 with a ship of note's captain, who is met by it: 7.2), a notable moment, and a line in the chronicle that is news (`stoodBy.ship`, `stoodBy.hull`). A repair tried, or rations left: +5. **Passing by is the custom broken:** nothing happens then; if she lives, her master has a word about it (the log, and trust -10 with a captain of note).

**A call may be a lie.** Of the days a band's raiders would have come for her (10.7), 30% they call instead: in the name of a hull the band took, else of one lying in a port, a few hours ahead. It reads as a true call; **the board line is how she tells** (a hull overdue at the port she left, or lying in a port, isn't out here with a dead drive). Stood to, there is no hull: the band's raiders are 60 km off and known. Passed by, nothing comes.

**Her own call** (8.8). The tow she calls is the nearest Mule in her berth, named in the log with her master, her yard, and the hours; she is out of her berth until she is home. **Its hours are still 8.8's** (6 and half the way to the nearer port), whichever yard she comes from: her real passage was built and taken out again (the nearest free Mule was at times weeks off, one bot's 23 days, and captains starved waiting: Q78). A ship comes by a waiting captain (8.8's 5% an hour) only when a hull of the fleet is making way on her water, and the paper names her.

**Measured** (10 sectors, 120 days, nobody at the helm, a sector): 51 calls (breakdowns 80%, dry tanks 17%, fires 4%, robbed 2%); 53% end with a passing hull standing by, 40% towed in, 7% lost (most of them fires, their people taken off 9 times in 10; 1.4 hulls a sector posted missing); a tug puts out for three calls in four, 111 hours off on average; a call lasts 3.8 days. The bots' before and after: FEATURES §160.

