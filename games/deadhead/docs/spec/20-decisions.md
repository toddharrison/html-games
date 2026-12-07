# 20. Decisions

Newest block first. Each row: what was decided, and where it lives.



## 2026-12-07: the bots for the ships and refits (item 15; built by the `orchestrate` skill, every rule the bot's own and provisional)

| Decision | SPEC |
|---|---|
| **The bot flies any hull she may own** (`--class`), and a seed whose lenders hold none of it is counted out of that class's report | 17.7 |
| **Four habits at a yard, asked for and never the default** (`--trade-up`, `--trade-down`, `--sell-up`, `--refit`; each is the keeper), issuing only `buyShip`, `sellUp`, and `refit`, on what the board, the survey, the bill, and the estimate show. The five standing runs are the same run for run | 17.7 |
| *Provisional, the bot's rules:* her reserve at the board is three days' keep and 3,000; she passes over a hull with a part under 45 or a ceiling under 65; she goes for a hull lying elsewhere only within 7 days, once, for 30 days; she sells up two payments behind, short, with the 1st within 10 days; she refits once, at her first yard with nothing urgent, the Dray's as the refit scene signs it, any other plan's whole quarters rooms made hold | 17.7 |
| **A Tun's keeper trades fuel and ice** and plans on no haul her casks refuse; **a Mule's takes a hull in tow** before mending her; in a hull with no hatch or cot the captain goes to the lock herself to hand over the first cargo | 17.7, 8.9.1 |
| **Fixed: a Mule's tow was never brought in or paid** (her flight was over before her arrival looked for the hull in tow). Only a Mule tows; no golden, pin, or standing run moved | 6.9.10 |
| Nothing retuned. What the bots found is Q101-Q104 and the notes on Q87, Q96, Q97, Q99 | 17.7, 21 |

## 2026-12-07: the docs after the first orchestrated build (the user: "update the skills and files based on the takeaways")

| Decision | SPEC |
|---|---|
| **`CLAUDE.md` holds rules, not history.** Its Status paragraph (the build log, 16,000 characters, loaded by every session and by each of an orchestrated build's nine agents) moved to `docs/MAP.md`, one entry a milestone with its files. The rules that were buried in it are `CLAUDE.md`'s *Kept true* list | 19.3 |

## 2026-12-07: made while building the ship trade (item 14; provisional, confirm with the user)

| Decision | SPEC |
|---|---|
| **Buying is always a trade:** one captain, one ship, never two and never none. A hull is bought where she lies, on a lender's lot; nothing is brought round or held | 8.10 |
| **A used hull's book price is five sixths of her class's price new**, moved by her survey as the Dray's is; the form's mortgage is on it whichever class she signs for (Q77's recommended answer, taken without waiting). Without it a Bullock signed for at a Dray's price could be sold for a profit on the first day | 8.10, 4.5 |
| **A lender pays 80% of the lower of her worth (her survey) and her class's book price, never more than the price on her own bill of sale**; 50% on the buyer's own account where the history's rules won't let the lot keep her. The cap is there so no round of buying, yard work, and selling back makes money (found by the lead before any code: 80% of worth alone paid about 26,000 on an old Mastiff overhauled) | 8.10, Q96 |
| With nothing owed on her a trade is cash only; selling up earns no paid-off unlock | 8.10, 16.2, Q97 |
| **The mortgage moves, and the lender carries no more than a start's terms would put on the new hull's price:** the rest is cash down. A trade down that comes out below nothing pays the mortgage off, and that counts as paid | 8.10, 7.3, Q97 |
| The lender refuses with a payment missed, a lien, an impound, or another claim in default; the papers 300 marks; the handover 12 hours | 8.10 |
| **A hull sold lies on the lot as she was sold**, her own plan and her state kept with the sector's record of her (Q89 answered for a hull sold on) | 8.10, 8.12 |
| **Selling up is an ending** (*Sold up*): she sells her, pays every debt out of it, and goes ashore | 4.6, 8.10, Q99 |
| **No new hulls to order yet:** it wants an order book and a wait | 8.10, Q95 |
| An unlock gates a class on the form only, never at the board | 8.10, 16.2, Q100 |

## 2026-12-07: made while building the drawing table (item 13; provisional, confirm with the user)

| Decision | SPEC |
|---|---|
| **The sheet is a dark blueprint** with the game's own coloured deck render on it and the marks in pale pencil, not a paper drawing in line | 8.12, 18.1, Q90 |
| **She is drawn clean** (no wear, no cargo, the racks stocked), as the builder draws a ship | 8.12, Q91 |
| **The pencilled list is the screen's:** kept while she lies at that yard with that plan, not in the save, lost on a reload | 8.12, Q92 |
| **The table is reached by a button on the yard's work sheet**, with nobody walking anywhere on the deck for it | 8.12, 18.6, Q93 |
| **A change the yard won't draw is refused at the pencil**, with its reason, and never joins the list; the red pencil is the plan checks and the refit's own rules | 8.12, Q94 |

## 2026-12-07: made while building the refit in the sim (item 12; provisional, confirm with the user)

| Decision | SPEC |
|---|---|
| **A refit is a list of changes, and its price is by what differs** between the plan she has and the plan drawn: the drawing table can pencil and rub out freely | 8.12 |
| **The skin is one tile deep, a Mastiff's two**, and what goes through the hull stays (the drive, the lock, hatches, the cargo hatch, gear wells), with ladders, lifts, catwalks, tall spaces, and the airlock's room | 8.12, Q88 |
| **Systems are moved, never fitted new or taken out;** the yard fits furnishings new. Nothing in the sim yet makes a second scrubber worth its price | 8.12, Q86 |
| **Every price and hour in `content/refit.ts`**, and that a refit is paid in cash (no advance offered for it) | 8.12, Q87 |
| **The refit's own rules read what she carries now:** berths for everyone aboard and the fares, a bed for the captain, the hold for her cargo, the stores for her rations | 8.12 |
| **The plan changes when she signs**, and the hours hold her after, as an overhaul's work is done at once | 8.12 |
| **A cut-out bulkhead leaves a seam in the deck**; the yard's hands find what was left behind a fitting they shift, and hand a stash over | 8.12, 8.11 |
| **Her history's entry is *altered***, with her hold and berths after; it is not a *refit* of the history's kind (no part overhauled, no quirk, her last refit's year unmoved) | 8.11 |

## 2026-12-07: made while building government hulls (item 11; provisional, confirm with the user)

| Decision | SPEC |
|---|---|
| **Every number in `SHIPS.navy`** (when a government builds a cutter, a Mastiff, a Palfrey, and how many; when it strikes one off) and in `PATROL` (a Mastiff's officers, the raider's least speed) | 8.9.1 |
| **A government strikes a hull off only when a lender near enough has room for her**, and a lender keeps one of a government's kind at most; with no buyer it keeps her. One a lender lets go that no lot takes is broken up. As first built (sold to any master) a sector had 8.5 old navy hulls in private hands and 5.75 on lots, and the lots' trade hulls thinned | 8.9.1, 8.11 |
| **A fallen government's hulls, and a failed lender's, are still sold to masters**, as before: the only private cutters | 8.9.1 |
| **Remembered means found:** cover does not hide a surplus hull from her old navy's patrols, and they say they know her. Nothing else (no welcome, no suspicion, no price) | 8.9.1, Q82 |
| **A band flies the fastest hull it took that is faster than a Dray**, and its own boat otherwise. Read as written (whatever it holds), 4 of the 16 living bands in 20 sectors would have raided in a Dray or a Sumpter and caught nobody | 8.9.1, 6.9.7, Q83 |
| **A patrol is a ship of note of its navy by the day** (the same hull all day), a Mastiff only where its government's war is fought | 8.9.1, 10.7 |
| **A capital's Palfrey passes on the scope** as a hull of the fleet does; she does nothing else (no mail of the government's, no passenger of note) | 8.9.1 |
| **The three are on the form from the first run**, each if a lender has one, at the survey's price like any other | 4.5, Q84 |
| **A ship alongside is her plan at our own scale:** true, and mostly beyond the view at its usual fit | 8.9.1, Q85 |
| `class.cutter` reads *Cutter*, with a capital, as the other classes do | 18.4 |
| **Tests that ran on a bare seed for what its sector offers now name a pin with a rule:** `firstFlight`, `post`, `wayCall`, `fleetByClass`, `surplus` | 17.6 |

## 2026-12-07: made while building distress calls (item 7a; provisional, confirm with the user)
The checklist said to settle 6.9.10's numbers with the user first. They were taken while building instead (the user was away; "keep building"), and every one of them waits on the user: Q79-Q81.

| Decision | SPEC |
|---|---|
| **Every number in `content/distress.ts`** (rates by cause, the radio's 96 hours, a tug's reach of 240 hours and pace of 60%, the fee, 12 days to missing, what each thing given earns, trust +15 / +5 / -10, the lure's 30%) | 6.9.10, Q79 |
| **The call is a strip off the comms' printer, an event, not a contact report** (the frame said 10.7): the hull is hours off, not on the scope; and alongside is a second paper. No new screen | 6.9.10, 14.1 |
| **Standing to her sets the trip back by the hours it costs; no time passes on the spot** (the hull thirty hours ahead is helped at once). The same for the hours of a repair | 6.9.10 |
| **Any hull making way on her water passes a call on**, so a call on a busy lane is always heard; unheard is a quiet lane out of the radio's reach, or a field | 6.9.10 |
| **A burning hull is always lost;** what differs is whether her people are taken off (by a tug, a passing hull, or the captain) | 6.9.10 |
| **People taken off are fares** to the captain's own destination (250 a head, 30 days), as many as she has berths; the rest are not counted | 6.9.10, 7.4 |
| **In a Mule she tows the hull on to her own port**, not to the hull's nearer end, at 60% pace, for the tug's fee on the way left | 6.9.10, 8.9.1 |
| **The master's thanks is trust with a ship of note's captain** (met by it); a tramp's master is nobody she can know, so a tramp's thanks is the pay and the chronicle's line | 6.9.10, 7.2 |
| **A lure replaces a raid:** 30% of the days a band's raiders would have come, the band calls instead; passed by, nothing comes. Told by the board line; no roll decides whether she sees through it | 6.9.10, 10.7 |
| **Her own tow keeps 8.8's hours.** The Mule's real passage out (Q78's recommendation) was built and measured: the nearest free Mule was at times weeks off (23 days in one run), and the keeper bot's deaths by hunger with two hands went 1 → 7 of 20. Taken out; Q78 stays open with that. **A passing ship is a real hull** on her water, named on the paper | 8.8, 6.9.10, Q78 |
| A hull posted missing is a `'missing'` record in `GameState.raids` (the board's overdue list reads it); raided water doesn't count it | 6.9.7 |
| Scenes `distress`, `alongside`, `lure` on pins of their own (`distress`, `lure`); `pirates` moved to `pirate-207` | 17.6 |

## 2026-12-06: made while building the commercial four (item 7; provisional, confirm with the user)

| Decision | SPEC |
|---|---|
| **A yard builds a class by weight, and a class there for a cause cites it:** a Sumpter and more Bullocks on a charted lane of 15 days or more, a Tun where fuel or ice is made in the system or the port is a depot, a Hackney at a crowded place or a capital, a Mule where a hull was lost by accident within a lane of the yard in 12 years; one Tun and one Hackney to a port, one Mule to a yard | 8.9.1 |
| A Tun is asked for by works **anywhere in the port's system**, not only at the port (as first written, ten sectors built seven Tuns: the works are outposts that order no ships) | 8.9.1 |
| **A Tun's hold takes only fuel and ice, for her captain too**, everywhere cargo comes aboard (market, board, fence, a creditor's job, events, wrecks, the first job); no mail sacks | 8.9.1 |
| **A Hackney's fares come from the mail's rate** between two ports (people travel where letters do), 40 marks a fare a day, fares before freight; nothing new rolled | 6.9.1 |
| **Every port with a yard has a Mule:** the chronicle's, else a tramp tender. She never trades; she is the named tow. The tow's hours and fee stay as they were until distress calls | 6.9.1, 8.8, Q78 |
| The four new classes are **open on the form from the first run**; the Bullock stays locked. The form's price for the hull is still one number for every class | 4.5, Q77 |
| Seeds for the new situations are pins with rules (`everyClass`, `bands`, `border`, `customs`, `smugglerLeaves`, `smugglerRuns`); the six class scenes play on `everyClass` | 17.6 |

## 2026-12-06: the design pass for more ships and refits (the user: "follow your recommendations, add the tug too")

| Decision | SPEC |
|---|---|
| **Seven more classes**, each a full checked plan: Sumpter, Hackney, Tun, Mule (commercial), Cutter (patrol), Mastiff (military), Palfrey (government). Names and numbers provisional | 8.9.1 |
| **Every class has a silhouette of its own** (the user, on the Sumpter's first drawing: "the ships should look different from each other"): the Sumpter redrawn as two hulls and a neck | 8.9.1 |
| **The Hackney has twin hulls side by side** (the user: "twin hulls side by side might be interesting for one") | 8.9.1 |
| **A plan may be two fifths longer than wide**, where a fifth was the limit (the user: "you can also relax some of the length limitations") | 8.1 |
| **The Tun has no hold to walk:** her cargo is in casks outside the hull (`cargoTank`), worked from a pump room; her hold is her class's number, and no refit changes it. Provisional until the user has looked at her | 8.9.1 |
| The history builds them for causes, and the fleet carries by class | 8.9.1, 5.2.2, 6.9.1 |
| **She may own any of them**: a cutter, a Mastiff, or a Palfrey reaches a lender's lot as surplus, decommissioned for a cause, guns stripped | 8.9.1, 8.11 |
| Pirates fly what they took; the colony ship stays a name until derelicts | 8.9.1 |
| **A refit changes fixtures and interior walls inside the class's fixed outline**, at a yard's drawing table, priced and timed line by line | 8.12 |
| **The plan is her own, in the save, and her numbers come from it** (hold, berths, tank, stores, hidden space); the class keeps outline, speed, upkeep | 8.12, 8.9 |
| **Ships are bought, sold, and traded in at a yard** (Q30 answered) | 8.10 |
| **Other hulls call for help** (the user, added the same day: "if there's the tug, then other ships should send out distress calls from time to time and need help"): a real hull with a real cause, a Mule putting out for her, the captain free to answer or pass by; a frame, numbers at its own pass | 6.9.10 |
| *Provisional:* a hull's hold, berths, tank, and stores are her class's in proportion to her plan's bays, sleeping places, tank tiles, and rack tiles against the class's drawing (so no number moves until a plan is changed, and a class's table stays the place its numbers are tuned) | 8.12 |
| **Seeds are pinned by rule, and found again by a command** (`npm run repin`), instead of scenes writing their situation into a sector as first proposed: a scene stays a real run, and it covers the tests and the goldens too | 17.6 |
| Order: the pins first (the histories will change again), then the plan in the save, the commercial classes, the other three, the drawing table, the ship trade | 19.3 |

## 2026-12-06: the smuggler bot and a label (the user: "fix the smuggler bot and the label")

| Decision | SPEC |
|---|---|
| The smuggler bot takes a fence's load only if all of it fits behind the panels, and stows it across compartments; its numbers moved (§149), no game number did | 17.7 |
| A port's name in the system view is never written across a star: right of its mark, else left, else below | 18.3 |

## 2026-12-05: the night's list (the user)

| Decision | SPEC |
|---|---|
| **Inspectors walk the cargo** (the user: "inspectors should not always move to the left-hand cargo tie-down, but actually move and inspect the cargo"): where the goods stand is the sim's, and the drawing follows it | 13.4 |
| *Provisional:* a glance of 6 s a stack, the 20 s look at the deepest, the second inspector going on ahead | 13.4 |
| **No two come to rest on one tile; they still walk through each other** (the user: "people should avoid ending on the same space as another person, but can pass through their space") | 9.1 |
| *Provisional:* the nearest free tile within 6, never a door or ladder; the one with nothing to do steps aside | 9.1 |
| **The watch stands down in port** (the user: "crew should stop their watch bill tasks when in port, and return to their regular locations"); her orders and work on a fault hold | 10.3 |
| **Each world on the chart is drawn as what it is** (the user: "on the chart it should visually show the different types of planets") | 5.10.3, 18.3 |
| **The player never watches to the end a history that is thrown away** (the user: "why does the map sometimes regenerate after it completes?"): a copy reads ahead, and the reason is said. SPEC 5.7's checks stand (about 2 sectors in 5 are made again); relaxing them is the user's to ask | 5.2.8, 5.7 |
| **Lenders hold several hulls** (the user) | 8.11 |
| *Provisional:* a lot of 3, bought within 2 lanes with 100 over her price, hulls over 50 years let go; a lot's hulls carry nothing | 8.11, 6.9.1 |
| The history's last-year entries are dated to the day she signs | 5.5 |
| Every seed's history changed with the lots, so the pins moved: scenes and the tour on `tour-361` (was `tour-76`), the scenes where gaming is banned on `tour-372` (was `tour-121`; a commune's port, and the test of the tables let back takes a government that isn't a congregation), the pirates' and raids scenes on `pirate-77` (were `pirate-89`, `pirate-116`), `sky-20` as it was; the lift at the start port tested on `live-1` (was `live-21`); goldens `b8fe6a08` / `c2f0125e` (were `ad3f7745` / `ca88443d`: the first job now goes to port 6) | 17.6 |

## 2026-12-05: the evening's playtest (the user)

| Decision | SPEC |
|---|---|
| **What lies behind the ship pans and zooms with her** (the user: "the background is not panned and scaled with the ship in the main view"): sky, a world's limb, pad, field, dust, the stars going by | 18.2 |
| **An open chart is kept current** (the user: "plotting a course requires a refresh to show the course on the map") | 18.3 |
| **The log scrolls back** (the user: "the log bottom panel should be scrollable") | 18.2 |
| **An event is answered before any paper**, and its slip lies over them (the declaration could not be signed with a harbour fee's slip under it) | 14.1 |
| **Coming in wakes the ship** (the user: "i should wake when we get to port") | 10.6 |
| *Provisional:* she wakes as tired as she was and no hours pass; nobody drops asleep in port; the bots sleep a worn-out captain off at the dock office once a call, as the docking used to | 10.6, 17.7 |
| **The lender offers a hull of 20 to 45 years where it has one; any other is priced by her condition, up or down** (the user, answering Q76: "follow your recommendation, offer a hull of 20 to 45 years where it has one. otherwise, we should look at the asking price from the lender. based on the condition of the ship we should change the price, up or down") | 8.11 |
| *Provisional:* priced only when it has none of those years (a hull of the usual years is 100,000 whatever her survey); 1,000 marks a point of mean condition from 72, to the nearest 500, 60% to 130%; the monthly minimum stays 3,000 | 8.11, 7.3 |
| **The port's papers are drawn again only when what they show changes** (the user: "buttons flicker when i hover over them"): they were drawn again every step while the clock ran in port | 18.3 |

## 2026-12-05: the log's size, the shelf four to a row (the user)

| Decision | SPEC |
|---|---|
| **The log expands and contracts** (the user: "i should be able to expand and contract the log panel on the bottom") | 18.2, 18.3 |
| *Provisional:* arrows at its head step it four lines at a time and fold it from its usual three; a grip on its top edge drags it to whole lines; half the window at most; the one fold button it had is gone (the down arrow does it) | 18.2 |
| **The desk's books stand four to a row** (the user: "make the icons in the desk 4 wide instead of 3") | 18.6 |
| *Provisional:* the desk is 22 px wider for it (212), and a book's name a size smaller, on two lines if it is two words; a window under 900 px keeps three | 18.6 |

## 2026-12-05: the band (the user: "create some simple background western style music")

| Decision | SPEC |
|---|---|
| **There is music** (the user; answers Q3): simple, in the background, western in style | 18.5 |
| *Provisional:* a band of four (guitar, bass, a whistler, a mouth organ), every sound made in the page (no recordings, Q14); three short tunes of our own, by where she is (a waltz for the berth, a slow minor tune for the lane, an amble for both) | 18.5 |
| *Provisional:* it plays seldom: a tune once, then minutes of quiet (150-330 s); it is hushed by anything there is to listen for (alerts, fire, a hiss, a contact, a fight) and by the run ending, and fades when she casts off or ties up under a tune for the other place | 18.5 |
| *Provisional:* it sits at the level of the drive's hum (about −36 dB RMS), on its own bus, with its own switch beside *Sound*; nothing in the sim depends on it, and there is no caption for it | 18.5 |
| The tunes are content data; the sim says only the mood and the hush (`Hearing.music`); when a tune starts is the platform's, rolled on the sound's own dice, so a save and a replay are untouched (no schema change) | 17.3, 18.5 |

## 2026-12-05: the playtest of 2026-12-05 (the user's list)

| Decision | SPEC |
|---|---|
| **A talk is seen going on, and the listening comes first** (the user: "why does talking delay for a bit then show the listen window? if we're talking, should be some status indicator. and listen seems to be something you do before not after"): the top bar and the two at the table show the sit; the slip after says what was said and offers what else to bring up; its first choice is *Leave it there* | 12.3, 12.7 |
| **Opening up takes time** (the user: "a limit to how fast i can chat up crew members ... after we've chatted they need to spend time to get more comfortable to open up more"): one talk a day with each hand anywhere; the next thing told waits days | 12.3, 12.7 |
| *Provisional:* 2 days aboard before anything; 3, 5, 8, 12 days after each thing told; a third sooner at loyalty 70; a talk before they are ready still gives its loyalty | 12.7 |
| **Gear can be handed to a hand** (the user: "give equipment, like a good tool roll, to someone i hire to work on the engine") | 11.6 |
| *Provisional:* gear is the ship's, with a locker for what nobody carries; one of a kind each, the lesser going back the way the new came; a hand leaving on fair terms leaves it, one who walks out or is put off owed takes it; handing takes no time | 11.6 |
| **An outfitter buys back** (the user: "at a discount and if the outfitter wants them") | 11.6 |
| *Provisional:* half the price, and only a kind and quality it sells here | 11.6 |
| **The job board ticked by opening it; the slip points at the contracts held** (the user) | 4.5.1 |
| **The chart: layers, zoom, slide, a click for what she knows** (the user) | 18.3 |
| *Provisional:* eight layers, kept for the session; 1× to 6×; marks grow by the root of the zoom; a note tells only what the chart, the gazetteer, or a harbour board already does | 18.3 |
| **The ledger is a book aboard** (the user: "right now it shows on the lender tab when at port") | 18.6 |
| **A month in advance to the lender** (the user) | 7.3 |
| *Provisional:* one month at most, only with nothing due; it comes off the principal on the day paid and meets the 1st's bill | 7.3 |
| **At the bar: drinks for others that may or may not work, an hour's talk as with shipmates, parties at one table, one way to sit and get up** (the user) | 7.2 |
| *Provisional:* parties by the history's friends and kin; a drink 8 marks, 45% + 5 a point of Talking + their nature, trust +3 to 40 at most, the proud and pious may take it amiss; an hour +1 to 30 at most, one thing told and one more every 12 trust; a vouched table +8 on meeting | 7.2 |
| **The builder's plate on three lines; the banker's market report wraps** (the user; the screenshot didn't arrive, so the wrap is unchecked against it: Q74) | 18.2 |
| Schema 25 (`Debt.ahead`, `CrewFile.opened`, `GameState.locker`, an acquaintance's `drank`, `chatted`, `told`, `nature`): saves from 0.3.0 don't load | 17 |

## 2026-12-05: a law on gaming with a history, the informer, the sergeant (the user: "give gaming a law of its own. raids are bribable, and there might be warning of an informant when carefully examining the other players. drop the lender tab letters.")

| Decision | SPEC |
|---|---|
| **Gaming has a law of its own** (the user; answers Q73): every government's law on the card tables, legal or banned, made at its founding by its kind and changed after by causes (temperance, a pious leader, a rising put down; a treasury in debt, a new leader), in the history and in play, each change an entry in the chronicle. Replaces the rule by kind built the day before | 5.3, 7.7 |
| *Provisional:* the law's rule in the history **rolls nothing** (no chance, and its entries take a month worked out from the polity and the year), so every sector made is the same as before but for this law and its entries: the pinned seeds, the scenes, and the sector's numbers stand. A rule with rolls, like the laws on goods, would have moved every sector | 5.3 |
| **A raid comes of an informer, and she may see it coming** (the user): some days one of the chairs is the harbour office's and the watch comes at a set hand; a careful look at the table once a day, by her Talking, makes out the chair or a clean table. Replaces a chance each hand | 7.7 |
| **The sergeant can be paid** (the user): six antes of the table, taken or not as a bribe at customs is; refused, a second charge | 7.7, 13.5 |
| *Provisional:* the informer's odds (15% and 6 a point), the hand the watch comes at (fifth to twentieth), the look's odds (10% and 10 a point of Talking, once a day, a quarter of an hour), the sergeant's price; the informer is by the port and the day, not rolled, so a sitting begun again is the same sitting | 7.7 |
| **The lender's counter no longer lists her letters** (the user): they are on the desk | 18.6 |
| Schema 24 (a card table's `looks`, a raid's answer; a sector's law on gaming): saves from 0.2.0 don't load | 17 |

## 2026-12-04: gaming against the law, and her post on the desk (the user: "some governments should ban gambling. maybe you play in a backroom. the lender letters should appear on the desktop like other mail.")

| Decision | SPEC |
|---|---|
| **Some governments ban gaming, and there the game is in the back room** (the user). The bar keeps no table and says why; the back room's page has every table the port's size runs to, for anyone who has found the room; a port that bans gaming has a back room for that alone | 7.7, 6.8 |
| *Superseded 2026-12-05 (above):* **which governments** is by their kind: congregations and juntas (a quarter of ports over twelve sectors, none in some sectors and most in others), shown in the gazetteer with the government's other laws, its founding the reason. Not taken: every port that bans liquor (four ports in ten: temperance movements are common), and a gaming law of its own made and repealed in the history (it would change every sector made, so every pinned seed). Q73 | 7.7 |
| *Superseded 2026-12-05 (above):* **a raid** is the risk of a game against the law: a chance each hand asked for by strictness over corruption (as a fence's informer is); the watch takes what she is up at the table, lays a severity 1 charge (*gaming*), and ends the cards there for the day. No bribe, no running, nobody arrested: the charge does its work through her standing | 7.7, 13.3 |
| **Her post lies on the desk like other mail** (the user): each letter picked up is its own sealed envelope on the desk top with the sender's name on it; opened, it is a loose paper; kept in the drawer or binned like any note. All her post, not the lender's alone: a creditor's, a postmaster's, a postcard come the same way | 18.6, 7.3 |
| *Provisional:* where a letter lies is the screen's (kept with the desk's layout for the run), not the sim's: nothing in play depends on whether a bill has been read. (The lender's counter kept its list of the last four letters until 2026-12-05.) A desk laid on a run already going keeps the newest three letters and takes the rest as gone | 18.6 |

## 2026-12-04: the card table, the tests' speed, and a route that depended on the day (the user: "we need to add gambling to the game, also, is there a way to speed up the tests?")

| Decision | SPEC |
|---|---|
| **Gambling is a card table in the bar** (the user: "we need to add gambling to the game"): Short Haul, an original three-card game with one draw, a bet and a raise; played against the people of note and the masters in port, locals in the empty chairs, and the house's dealer, each by their own character; reads off her Talking; three stakes by the port's size, the highest behind the back room; a table plays 24 hands a day | 7.7 |
| **A house game: the house always wins in the end, and the player's skill is knowing when to stop** (the user, 2026-12-04: "when played with a house, the house should always win eventually"; "the key for the player should be knowing when to stop, there are big potential payouts but the house always eventually wins (just like real life)"). Answers Q72 | 7.7 |
| **More games later** (the user: "will want options, like liars dice too. we will expand on gambling later"); **the stakes stand** (the user: "good to start": 10 / 50 / 250 a hand) | 7.7 |
| *Provisional, to that rule:* a bet is four antes and a raise twelve; the pot is the winner's whole; every chair pays the house an ante a hand for the chair, the house's dealer pays nothing and takes a dead heat; purses 25-60 antes, the house's bank 150; always three chairs across, a local in any nobody of note fills. Measured: the best play found loses 0.10-0.46 of an ante a hand by the table, a night ends ahead about 30% of the time, the best night in twenty is +28 antes and a single hand can pay 37, and nobody is ahead after fifty nights. The first build (small bets, a tenth of the pot) let careful play win a little on flat nights; a bigger cut made it flatter; bigger bets alone let skill beat the cut | 7.7 |
| A sitting is one slip in the shoebox, and each hand's winnings or losses go in the tally as *Cards*; a read teaches an hour of Talking, not a check's worth (there is one a hand) | 7.7, 11.3 |
| **A new game is made once a form in a session and copied after** (`sim/newGame.ts` `gameCache`): most of a new game is its fleet's months of warm-up, and the tests made the same few games hundreds of times. `DEADHEAD_CHECK_GAMES=1 npm test` makes each again and compares. The three longest test files are split so they run side by side. `npm test` 50 s → 27 s on the same machine | 17.6 |
| **A route is reckoned from the hours as last reckoned, not from where the worlds are today** (`Sector.approaches`, with `distances`, every 5 days). Routes were remembered for a sector between reckonings but worked out from the day's positions, so a route's length depended on the day it was first asked for: a game loaded from a save went another way from one played straight through (found by the copied games above). The post offices' reach had the same fault, kept from a run's first day. A test holds a made game and its copy to the same hash | 17.3, 5.11.1 |

## 2026-12-04: the living lanes and the frontier's dress (the user: "fancy this up", "a real living system", "the western space feel")

| Decision | SPEC |
|---|---|
| Every ton between ports is in a hull that exists: the chronicle's ships work as themselves, tramps are fitted out where the trade pays and laid up where it doesn't; the lane flow of 6.4 goes, a quarter of the in-system flow stays | 6.9 |
| The fleet's hulls obey the player's own reach on a tank, but for way stations (below); the mail, the news, raiders, cutters, blockades, and the history's yearly rules in play follow as items | 6.9, 19.1 |
| The sky moves: orbits and the day's distances, weather with causes. Answers Q59 | 5.11 |
| The look leans to the frontier: lamp light by room over a dusk, a deep sky in a desert dusk's colours, the world she is docked over behind her, a dirt field on worlds with air, fire as one body; wood-type headings, brass and oiled steel, engraved plates, paper with grain, the port's tabs as signboards on a rail | 18.1 |
| **The Bullock's tank is 520 units, not 260** (the user, 2026-12-04: "the larger cargo vessel should have a longer range"; "yes, do that"). Reach ran backwards with size: a Whippet crossed 19 days at cruise, a Dray 14.5, a Bullock 9. Now a Bullock crosses about 18. The Dray and the Whippet stand | 8.9 |
| Masters carry for freight, as the captain does on the board, and don't own the cargo: 12 marks a ton a day (half the board's), more to a port where the good is dear. Buying and selling at the port's prices was built first and measured: no hull could live on it and a third of the markets went short | 6.9.2 |
| *Provisional:* the fleet's hulls bunker at a way station half way over each lane (Q63's recommendation; hers too since the user's yes, below); their bunkers are paid for but don't drain a port's fuel (Q70); 120 days' warm-up with fit-outs every 5 days | 6.9.2, 6.9.3 |
| *Provisional:* every number in 6.9 and 5.11; a runner is one hull in six; the frame's faces from the system (Q67) | 6.9, 5.11, 18.1 |
| Raids fall on real hulls in a band's own waters; a robbery lands the cargo at the haven; masters shun water raided three times in a month, and the board pays danger money over it. Raiders and cutters aren't hulls on the chart yet (provisional, 2026-12-04) | 6.9.7 |
| A blockade meets each hull crossing once a voyage: through, turned back, or a prize; hulls for a front sail in convoy; a navy takes up its own ports' hulls for a season (provisional, 2026-12-04) | 6.9.8 |
| The history's yearly rules run in play, a set every second month; a place emptied in play stays as a ghost port; a crackdown never bans a necessity; a strike, a boom, or a founding starts a rush (provisional, 2026-12-04) | 6.9.9 |
| A prize isn't lost to the sector: she is condemned and sold at the blockader's capital and works from there (a long blockade was taking half a sector's hulls) | 6.9.8 |
| The sky moves: every body goes round its star by its distance, and the hours between ports are the day's; space has weather with causes (flare seasons, storms over worlds with air, fronts on lanes). Answers Q59 (provisional, 2026-12-04) | 5.11 |
| **The post office's clerk hands sacks by her name with that post** (the user, 2026-12-04: "do the clerk by name for mail"; answers Q71): a stranger a fifth of a pigeonhole, the whole of it at a name of 20, a signed run every sack. *Provisional:* the share's numbers (20%, 4% a point, at least 4 sacks) | 7.6 |
| **Way stations are hers too** (the user, 2026-12-04: "yes to way stations"; answers Q63): a call plotted with the course, reckoned by the stretch, a bunkering chit at the lane's middle, fuel at 180%, cash only, 3 hours alongside. *Provisional:* raiders and hunters sheer off while she is alongside; no unplanned calls, no credit, nothing to go ashore to | 10.10 |
| **Fire stays as built** (the user, 2026-12-04: "fire is fine i'll playtest it"; Q68 waits on that playtest) | 8.8 |
| The bot waits in port when her drive can make no way, instead of casting off to drift and pay a tow (it had done that 75 times in one run with a reactor it couldn't mend) | 17.7 |
| *Not changed:* lane lengths, the mix of law and outlaws (Q64), the chase (Q65), the trip's ceremony (Q66) | 21 |

## 2026-12-04: the sky (the user asked for space terrain)

| Decision | SPEC |
|---|---|
| The sky changes the sector and a trip, not the deck: the star shapes its system and the history settles round it; crossing terrain changes days, sight, wear, and comms (the user chose this over look-only and over deck events) | 5.10 |
| Terrain lies both in systems (the star, its second star, discs, clusters, comets) and between them (regions lanes cross) | 5.10.2-5.10.4 |
| Stars decide their worlds: the sky is simulated first on its own stream, and every seed makes a different sector than before; saves keep their own sector; goldens re-recorded | 5.10.1, 17.3 |
| *Provisional:* a birth, a mass, a lifetime table by bands, a stage; fair worlds only round F, G, K stars over a billion years in the zone; slow going counted in a lane's days; every number in 5.10 | 5.10 |
| *Provisional:* the zone by the fourth root of the light (so the map's orbits hold every zone); a fair world made round a settled F, G, or K star where none came by chance; a dead star's disc rich in ore, a forming one in ice | 5.10.3 |
| The new sectors moved the seeds the tools and tests are pinned to: scenes and the tour on `tour-76` (`tour-121` the tests' second), the pirates' two on `pirate-47` (re-fitted once after items 1-5, as the history reads the sky); a lift at the start port is rarer (about 1 in 60, tested on `live-21`) | 17.6 |

## 2026-12-04: the playtest of 2026-12-04 (the user's list)

| Decision | SPEC |
|---|---|
| The user's list, built as asked: the path from where she is; whole crew lines; stars while she makes way; the laid-in course on the chart; the mail on the declaration; a slip for every contract; the accounts said to be due; the logbook read from the desk panel, the desk (the fixture) for doing the accounts; work seen in progress; a suit off its rack; a steady ping; a way to heave to; boarders seen; ashore by the tube or the hold doors; freight by its size; spares fetched; the watch bill reworked; livestock cared for | 18.1, 18.6, 10.1, 13a, 7.1, 8.6, 15a, 4.2, 8.2, 10.3 |
| *Provisional:* the accounts are due at 6 papers in the shoebox or the oldest 14 days old (the shoebox's tag and the desk's menu); doing them is the captain's at the desk, an hour, in port an hour's wait | 18.6, 10.3 |
| *Provisional:* the progress mark is an amber bar over the worker; the starfield three layers by the burn's speed; the tube from the collar to the right at a station, ramps from the hold's hull doors landed; the cutter slides in over 1.8 s | 18.1 |
| *Provisional:* the contracts' clip sits on the desk at (24, 370), never binned, the newest slip on top | 18.6, 7.1 |
| *Provisional:* the heave-to button on the scope's contact line, not only the helm; the patrol's party waits at the lock while the declaration is signed | 15a |
| *Provisional:* freight sizes: livestock a pen of two squares, machinery, ore, and ship's parts a square each, the rest quarters with a pallet now and then (30% of full squares by seed) | 8.2, 18.1 |
| *Provisional:* a spare is fetched from the nearest spares rack (10 s), carried, and fitted from the stores' count; put back if the repair is dropped; jury-rigs and tells need none | 8.6 |
| *Provisional:* the watch bill: 14 px an hour at least, the board alone scrolling; fills are a fair rota or one row at the helm, keeping up the ship, training, or resting, keeping sleep, meals, cooking, the accounts, and feeding; a click picks hours from there (the hours buttons say how many), a double-click a whole block | 10.3, 18.6 |
| *Provisional:* livestock: fed once a day at the tie-downs, 15 min + 1 min a ton; bawling at 18 h; a day without is a thin day (10% off its worth each, at most 60%; docked on delivery and at market); from the third, a tenth of each lot dies a day; the stockyard feeds them in port; the rota feeds them from hour 9. No save change (`ship.fed`, `lot.thin`, `Person.carry` are optional) | 8.2, 10.3, 7.1 |

## 2026-12-04: the ship drawn at work (user asked)

| Decision | SPEC |
|---|---|
| The deck view is animated (user: flashing lights on controls, spinning fans, the engine, thrust from the nozzles when travelling): what moves is what is running, read from the state, drawn each frame over the still layer | 18.1 |
| *Provisional:* which fixtures move and how (the bells' plume by thrust and burn, blue on an overburn; thrusters and lift engines only casting off and coming in, a thruster's puff under way now and then; fans by life support; lamps by power; gauges; beacon, masts, collar); motion runs on real time, also while paused; held still for reduced motion and the tour (`deadhead/still`) | 18.1 |
| Nothing glows at a core (ships.md's steer-clear): the drive's drum turns and shudders, the reactor shows status lamps, not a glow | 18.1, 3 |

## 2026-12-04: the postmaster's note; the post office without its grille (user asked)

| Decision | SPEC |
|---|---|
| A second note with the first job teaches the mail on the first run (user): the postmaster's note, three steps (read the pigeonholes, take the sacks for the first job's port, dock there), ticked by the sim | 4.5.1, 18.6, 7.6 |
| Taking the mail is optional, and it is not in the hold already (user): the post sets sacks aside in the pigeonhole (4, *tuning*), and the note says take them or leave them; nothing is lost by leaving them | 4.5.1, 7.6 |
| The note is a second slip inside the shipper's envelope, not an envelope of its own (user); it comes out beside the consignment note | 18.6 |
| *Provisional:* the note only where both ends have a post office in reach, the post runs between them, and the post would give her sacks (every one of 40 seeds tried); its hints show only while it is picked up, so the slip leads otherwise; no *Take out* item at the captain's desk (it is taken out of the drawer on the desk panel); no schema change (`first.post` is optional) | 4.5.1, 18.6 |
| The post office's pigeonholes lose the grille of vertical lines drawn over them (user: horizontal and vertical lines on the modals read as graph paper); the paper's own rules stay | 7.6, 18.6 |

## 2026-12-03: the manifest in the Aboard drawer (user asked)

| Decision | SPEC |
|---|---|
| The cargo is a section of its own in the Aboard drawer, below *Crew* (user): the hold's line moves out of *Supplies* to its head | 18.2 |
| It is a manifest of what is in the hold and what is hidden (user): the open hold lot by lot (a shipper's: the good, where for, days left or *late*; her own: what she paid a ton, *from a back room* if bought there; lots of one good, owner, and place run together), the mail sacks by destination, then *Behind the panels*: each compartment with what is in it (or *nothing in it*), and goods a fence put in the sacks. *Wording and layout provisional* | 18.2 |

## 2026-12-01: the mail (user asked; the design provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Mail is a haul (the user: it fits the look): sacks on the post office's counter at every size 2+ port, paid by sack and route-day on delivery, plus mail contracts for a port pair with a monthly retainer (the user chose both over either alone) | 7.1, 7.6 |
| Mail flows from the sector's ties (people, government, relations, war, lanes, distance), not a table; what traffic would carry goes without her | 7.6, 5.2 |
| The mail carries the news, her own letters travel as mail, contraband can ride in the sacks, and the mail has its own events (the user chose all four) | 7.6, 5.8, 18.6, 13, 14.1 |
| Name with the post per government; no cash penalty for late mail; tampering with the mail is severity 4 | 7.5, 7.6, 13 |
| Built as M5+ (after M5; M6 is ship combat), in its own checklist in TODO.md | 19.1 |
| Made while building (provisional): mail reaches 20 days by route, the job board's (at 12 none crossed systems); offices open with ten days' mail; a free port's tie is cordial; the post's name is *the post of {government}*; the first month of a contract signed under 20 days before the 1st is waived; letters with no route take a month; letters are collected each day in port; livestock won't go in a sack; the contracts and sacks are a notebook page, not a desk paper of their own; scenes `post` and `mailbag`, the tour's `mail` section | 7.6, 18.6 |

## 2026-12-01: the drawers' keys, supplies in the crew's drawer (user asked, then reshaped)

| Decision | SPEC |
|---|---|
| `\|` no longer opens the desk's drawer; `[` held opens it, `]` held the crew's drawer (`c` stays); a press shuts the drawer if it is out, and otherwise folds or opens the panel (user; a double tap was tried first and dropped). Held on a folded panel, it opens with the drawer out; the hold is 300 ms (*provisional — confirm with user*) | 18.2, 18.3 |
| The supplies move from the ship's board into the crew's drawer, above the crew (user) | 18.2 |
| Trouble (the alerts) moves to the foot of the ship's board, under the ship's status (user) | 18.2 |
| The captain's name in two, first and last (the game keeps given and family apart; either blank, the port names it); the form's options one to a line as empty rings; every new form (*Start over* too) is as printed, remembering only the shipper's instructions (a remembered occupation made it *Custom terms*); the ship a part of its own (B), the later parts moved down a letter (C-G). Save schema 16 (user) | 4.5 |
| The application's top button is a quick start, *Sign as printed*, shown only while nothing is filled in or changed (a name counts); otherwise *Sign form* at the foot signs what is written (the top button used to rebuild the preset and lost the ship's name). Signing writes the name on a signature line in a hand, a scrawl when blank (user) | 4.5 |
| A loose paper has no *Put it down* button (the shipper's slip had one): it goes back down by a click on it on the desk again, or a double-click on the paper anywhere but a control; the same for every paper off the desk (user) | 18.2, 18.6 |
| Illegal work's receipt is a scrap in pencil with no signature (user): a smuggled load or a bad idea settled is a line on a scrap of its own, no heading or names, pocketed (*Pocket it*), not signed; into the shoebox too, listed in pencil. *Wording provisional* | 7.1, 18.6 |
| Every delivery is a receipt to be signed (user): the consignee's receipt, one paper a berth, a line a job (pay, late, penalty, against a loan), stopping the clock until she signs it; signed, it goes into the shoebox and is listed there until the accounts sort it into the ledger (user). The money changes hands as each job is settled, as before, so nothing in the economy moves; the paper shows it. Save schema 17. *Wording and the shoebox's list provisional* | 7.1, 18.6 |
| The declaration at every berth under a government (user, after a playtest: the first delivery brought none, and it is where smuggling is learned): signed first; customs' check (the same chance, rolled as it is handed over) then decides whether they come aboard; unchecked, waved through on her word, lie and all; checked, the answer (let them aboard, talk, an envelope) on the goods as signed. The first cargo, while the shipper's slip is out, is always looked at (*a new master's first cargo*), and the slip gains a step, *Sign the customs declaration, and see them through* (ten steps), with a pencilled line on the paper. Inspections counted only when they look. *Wording provisional* | 13.4, 4.5.1, 18.6 |
| The post office is a tab of its own in the port's papers, after the job board, not a section of the dock office (user); the tabs carry their names (`data-tab`) and the tour picks them by name | 7.6, 18.6 |
| The game's version on the mortgage application, as the form's edition in small print at its corner (user; the wording *Form 7-M. This printing* provisional) | 4.5 |
| Medical stores are a fourth supply (user chose it over drawing the medKits): packs in the medicine cabinet (Whippet 6, Dray 10, Bullock 16), 4 at the start, 40 a pack at every dock office, one used by each treatment taken or not, 30 off the chance with none; drawn in the cabinet, a line in the supplies, the cabinet's hover; the Whippet gains a cabinet in her head; every bot keeps 4. Save schema 13. *The numbers provisional — confirm with user* | 8.7, 11.5, 6.6 |
| The supplies drawn bigger and brighter (the user couldn't see them: the Dray starts with 29 of 240 days, an eighth, so two small grey tins showed), the counter's food two rows deep; the drawing stays a true share of the stores, and hovering a larder or a spares rack says what is aboard (*provisional — confirm with user*) | 8.7, 18.3 |
| The captain's name under the builder's plate, the name only, as *Master: {name}* (user asked; the word *Master*, a merchant ship's captain, *provisional — confirm with user*) | 18.2 |
| The crew's drawer keeps the name *Aboard* on its bar (user; *Crew and supplies* and *Supplies and crew* were tried), with *Supplies* then *Crew* heads inside | 18.2 |
| Cash and debt leave the supplies for the top bar's second row, at the right under the notice, debt as one total (user). The wording ("2,910 marks in hand · 100,000 owed"), the breakdown on hover, and red for short cash, a missed payment, or a lien *provisional — confirm with user* | 18.2 |

## 2026-11-30: the desk, the note, and folding panels (user asked)

| Decision | SPEC |
|---|---|
| The left panel is the desk; the shipper's slip lies on it, and a click opens the whole note at a readable size (user). This replaces "pinned under the roster, not over the deck" (2026-11-30, M1b's slip row): the open note lies over the deck, where the player puts it | 18.2, 18.6 |
| The logbook, chart, gazetteer, notebook, articles, and watch bill are things on the desk that work like the note; the top bar's buttons for them are gone (Ashore stays); every paper is loose and draggable, no pinning (user; a pin was built and taken out) | 18.6 |
| A drawer in the desk to put papers in, and a bin for notes only that keeps them a while so they can be taken out (user). It's emptied when she next docks after something went in: a slip emptied is gone for good (`slip` command's `gone`), which ends the tutorial. *Provisional — confirm with user* | 18.6 |
| The books and papers on a shelf at the desk's top; the roster off the desk (user) | 18.2, 18.6 |
| The roster (crew and what they're doing) is a drawer off the ship's board, like the desk's drawer (user): a steel bar down the board's edge, `c`, sliding out over the deck; whether it's out is kept for the page. It starts shut. *Provisional — confirm with user: the key and that it starts shut* | 18.2, 18.3 |
| The builder's plate goes at the top of the ship's board, not its foot (user) | 18.2 |
| The drawer is a bar on the desk's right edge, shown while the desk is out, like the folded desk's spine; things dragged into it lie where they fall, a mess, a click bringing one to the top; notes lie freeform on the desk top too (user) | 18.6 |
| Notes arrive in envelopes: a click opens one, and the empty envelope is the player's to bin; the bin stands on the floor below the desk; binned things are crumpled and show in it, a click smoothing one back onto the desk (user). The slip's hints wait while it is sealed. *Provisional — confirm with user* | 18.6 |
| On paper, each line of text has its rule under it, drawn on the text, instead of one ruling across the sheet: text and lines always line up (user: they didn't) | 18.6 |
| The side panels fold to a spine and the log to its head (`[`, `]`, the fold marks); the deck view takes the room; kept in `deadhead/layout` (user agreed). No drag-to-resize. A narrow window (under 1,100 px) starts folded; a red lamp on the folded ship's board when there's trouble. *Provisional — confirm with user* | 18.2 |
| On the desk the note shows its head, what it is for, "n of 9 done", and the next step in pencil; the desk is dark worn wood. *Provisional — confirm with user* | 18.6 |

## 2026-11-30: the supplies where they are kept (user asked and agreed; the details provisional — confirm with user)

| Decision | SPEC |
|---|---|
| Fuel shows in a sight glass on each tank with a fill mark; rations as food on the galley's shelves and cold store and the stores racks; spares on the workshop's racks by grade (user) | 8.7 |
| Drawn only for now; supplies kept somewhere for real (a galley fire burns rations, the cook fetches from the stores) is noted for phase 2 (user) | 8.7, 19.2 |
| The glass fills from the hull's end (aft on a tank along the ship), ticked in quarters, a red mark at a day's cruise, in 20 steps; rations in 32 steps, at least one item while any are left; the stores racks empty first, the galley's tins last; spares best grade first. *Provisional — confirm with user* | 8.7, 18.1 |
| The Whippet gains a pantry shelf in her galley (a new fixture kind, `shelf`, stood at like a locker) and a spares rack in her hold's corner (her bays 22 → 17); the racks' name is now just "Racks". *Provisional — confirm with user* | 8.7, 8.9 |

## 2026-11-30: the cargo in the hold (user asked; the details provisional — confirm with user)

| Decision | SPEC |
|---|---|
| The hold shows its cargo on the floor, in the packing of its good, filling the share of the floor its tons are of the hold (user) | 8.2 |
| A hold is lanes and bays, derived when a plan is compiled: one-tile lanes join doorways, ladders, hull cargo doors, stations, and the start; the rest is bays, never walked, so nobody walks through cargo. Bays stay closed when the hold is empty. Paths through the hold are longer (the goldens re-recorded). *Provisional — confirm with user* | 8.2 |
| Cargo fills the rows farthest from the cargo doors first, a good to a band, four to a tile; each good at least a quarter of a tile; drawn only, not simulated. *Provisional — confirm with user* | 8.2, 18.1 |

## 2026-11-30: made while building M5 (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| M5 split: **M5a** (contacts and trust, their jobs, smuggling and bad ideas, salvage, rumours, stories, politics each month, the almanac) built first, then **M5b** (the full event set, Open Sky, the legacy and both ways to start again), both in this run. The in-development notice stays on until the user says. *Provisional — confirm with user* | 19.1 |
| Contacts are the living people of note at home at a port whose trade makes them one (11 kinds read off the chronicle's trades); met by the background (trust 40), an introduction (25 + a tenth of the introducer's), or an hour at their table at the bar (10). Everyone of note at home at a port sits at its bar. *(tuning)* *Provisional — confirm with user* | 7.2, 14a |
| Trust: +8 a job done (+3 late, −20 failed), +15 / −30 a bad idea, ±2 / −3 to their friends, kin, and rivals among her contacts by the chronicle's links; burned under 5 (half inform: a tip-off where they are; a loan of theirs goes to collectors). Offers by trust: talk 0, refugees 10, haul and courier 15, war 20, wreck 20, smuggling 25, report 30, forgeries 40, loan 50, introduction 50, bad idea 60, quiet word 70. *(tuning)* *Provisional — confirm with user* | 7.2, 14a |
| Q40 answered provisionally: forgeries move from the back room's fence to a fence or fixer who trusts her 40+ (a step better at 80+); the back room deals goods only. *Provisional — confirm with user* | 13.7, 14a |
| A contact's loan: creditor kind `contact`, 4% a month, 4 months, at most 3,000, nothing put up, in her system at trust 50+; missed −15 trust, paid off +10, default burns them and their own people collect. *(tuning)* *Provisional — confirm with user* | 7.3, 7.3.1, 14a |
| A quiet word: one open charge of severity 3 or less over their port (clerks: port and system; fixers: the government too), 150 marks a point, every 90 days, −5 trust. A market report: 60 marks, a port in their system or the next, prices as they are. An introduction every 60 days to someone the chronicle ties them to. *(tuning)* *Provisional — confirm with user* | 7.2, 14a |
| Contacts' jobs: a broker's or captain's haul +25%, a clerk's or fixer's courier +40%, a preacher's or doctor's refugees at 60% of a fare (from hunger, plague, or war at the door), a quartermaster's war haul to a front +50%, a fence's load banned where it goes 3× (penalty twice its base price); on their table, citing their cause, every 10 days. *(tuning)* *Provisional — confirm with user* | 7.1, 14a |
| Bad ideas, from trust 60, each from a cause the chronicle holds: the lift (an exile carried home; crosses `noPeopleCargo`; found by the government over the old home, harbouring), the blockade run (a live blockade), the grudge (a rival's books). Pay 1,000-1,500 plus 150-250 a day of the whole; steps as chain events. No scene reaches one yet (see FEATURES §82). *(tuning)* *Provisional — confirm with user* | 7.1, 14a |
| Salvage phase 1: wrecks are the chronicle's lost ships; word of one from a rumour, a story, a contact, or the gazetteer's battle losses; an outing from a port in its system (the way there and back at cruise and 6 h); strip (Mechanics 2) or the hold too (Piloting 3); yields by class less 1% a year (to 15%), halved per time the history picked her over; a government's wreck seen at 10% + 12%/strictness is *wrecking* (2). *(tuning)* *Provisional — confirm with user* | 7.1, 14a |
| Rumours: 70% a day something new goes round, made where its cause is (shortage, hard searching, a band, a wreck, someone with work, trouble between governments), 4 days a lane; told as it is / made more of / wrong (bar 45 / 30 / 25, contact 50 + trust ÷ 2 / 15, crew 60 / 20, postcard 60 / 25); settled by what she sees, read off the world. A drink is 10 marks and an hour. Postcards 8% a month a former hand without a grudge. *(tuning)* *Provisional — confirm with user* | 14.2, 14a |
| Stories: well-known entries of seven kinds told at the bar (35% with a drink) and by hands at talks (30%), grown a step per 40 years and per lane (at most 3); a lost ship's tale true to her system up to step 2. *(tuning)* *Provisional — confirm with user* | 14.3, 14a |
| Politics each month: the history's conflict rules (`conflictYear`) run at a twelfth of their yearly odds on the 1st, replacing the curated month's peace roll; ports follow their owners; a front's people use 60% more arms, medicine, fuel, and rations. Generation is unchanged. *(tuning)* *Provisional — confirm with user* | 5.5, 5.9, 5.2.6, 14a |
| The almanac shows entries learned in play (pencilled), her notes on each government (berths, searches, bribes), and the whole chronicle when the run ends. *Provisional — confirm with user* | 5.8, 14a |
| On screen: the port's papers gain a Bar tab (a drink, who sits there, a contact's table); the notebook (N) lists people, what she heard, and tales; the dock office lists wrecks she has word of. *Provisional — confirm with user* | 18.6, 4.2 |
| Bots: sit with up to two due contacts a visit and meet one new honest face while she knows fewer than three there; honest contact jobs when they score best; v4 salvages when half the yield is worth twice the fuel and days; the smuggler (`--smuggle`) is an ex-smuggler who stows a fence's load and declares the open hold. Save schema 12 (older refused); streams `trust`, `salvage`, `stories`. *Provisional — confirm with user* | 17.7, 17.3, 17.5 |
| The full event set: 31 in transit, 31 in port (arrival and port), five chains, on new conditions (a contact here, a stranger of note, a front, a war, strike, plague, hunger, wanted, hidden cargo, a former hand, a wreck near, Founding Day, rumours heard) and effects (a rumour, a tale, meeting someone, a contact's trust, word of a wreck, a tip-off). *(tuning)* *Provisional — confirm with user* | 14.1, 14a |
| Open Sky: a mode line on the form (Part C's first); half the bill of sale at 0.5% a month, 1,000 minimum; the lien from the second miss (impounds as Free and Clear's), the lender's collectors at berths in its home system from the third (pay, cargo, refuse, fight; their take goes against the mortgage); never repossessed; paying it off is a letter and flying on, no ending. *(tuning)* *Provisional — confirm with user* | 4.4, 7.3, 16.5 |
| The register of captains (`deadhead/legacy`): 10 runs, newest first, with the file's first line in words; the latest run's sector and carry kept to roll on from (dropped, with a notice, if the store is full); cleared with a second click. Written at every ending, before the save goes. *Provisional — confirm with user* | 16.1, 16.4, 16.5 |
| Six unlocks: the drifter (a year's command), the lawyer (arrested or sentenced; a quiet word 20 trust sooner), the salvor (three wrecks; +25%), the Bullock (a ship paid off; locked until then, the Whippet stays open: Q53), a crushing mortgage (paid off within 540 days: ×1.5 principal and minimum), many pirates (a fight won: ×2). Earned on forms whose rates aren't kind. *(tuning)* *Provisional — confirm with user* | 16.2, 4.5, 11.4 |
| The same sector, years later: 10-30 years (the new seed's roll) of the history's yearly step after the run is written in (`captain.<ending>`, deaths aboard, the ship's fate, unpaid loans sold on); contacts of 50+ or burned remember the old ship (±10 trust to her new captain if she flies it). A fresh sector: the last five captains as tales, a quarter of the bars' stories. Such a run doesn't replay from its form (Q54). *(tuning)* *Provisional — confirm with user* | 16.3, 14.3, 16.5 |
| Bots: an Open Sky report (`--opensky`); a hand who would refuse an order isn't asked to treat the dying (it looped, and ran a worker out of memory). *Provisional — confirm with user* | 17.7 |

## 2026-11-30: made while building M4b (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| M4b built as SPEC 10.7, 15.1, 11.6 frame it: other ships on the scope, patrols and chases (a course and burn problem), the inspection under way, pirates, collectors and hunters alongside, text fights, gear, crew in hazards; ship combat and deck fights stay phase 2 (M6, M7). Checklist items 12-17 as written, bot v5 folded into every bot's trouble routine. *Provisional — confirm with user* | 19.1, 15a |
| Contacts: rolled each hour under way on a new `contacts` stream by the system she is crossing (a lane's nearer end); none on the first trip, adrift, or with trouble already on the scope; one trouble contact at a time. Per day: patrols 1% + 1%/strictness per government with a port there (they stop her at the berth's customs chance; wanted, to arrest), pirates 2% per living band whose haven is there, 1% a lane off, ×1.5 on a crossing, collectors 15% (a defaulted creditor based there, Q39), hunters 20% (hunted there), traders 30%. They come on 210-250 km off at their class's speed (cutter 160, fast ship 150, freighter 110, big hauler 80 km/h; a Dray at cruise with the helm manned makes 100). *(tuning)* *Provisional — confirm with user* | 10.7, 15a |
| The sensors: a class seen at 160 / 110 / 140 / 200 km (cutter, fast ship, freighter, big hauler) × their performance; a watch at the sensors' console doubles it and adds 10%/Piloting; dead, 15 km by eye; made out at half the range. *(tuning)* *Provisional — confirm with user* | 10.7, 9.3, 8.3, 15a |
| Seen an hour or more out: the contact report (a strip off the sensors' printer) stops the lapse and waits: carry on, burn hard, turn back for the port she left, heave to (all but carrying on need someone at the helm); the watch bill comes up after to re-plan. Seen later: an alert, no report. Pirates pass an empty hull with under 500 marks aboard. The scope and the alerts sit at the top of the right-hand panel. *Provisional — confirm with user* | 10.7, 10.4, 18.2, 18.6, 15a |
| The chase from 5 km (the hail, action pace); a pilot's Piloting check (2) a minute gains 400 m; the overburn at the engine board +25% speed, 6 points an hour of drive wear, 3% a minute of a drive fault; cargo out of the hatch at 2 minutes a ton (the open hold, a shipper's last), pirates stopping for half their want; away by their patience (patrol 4 h, pirates 6, collectors 8, hunters 12), past 270 km, or into a port's approach. *(tuning)* *Provisional — confirm with user* | 10.7, 15a |
| Running from the law (Q45): hailed and still making way from the helm two minutes later, a burn or a turn answered after the hail, or getting away from a patrol that hailed her: a 3 on the system's sheet either way, and the patrol comes to arrest her. *Provisional — confirm with user* | 13.5, 15a |
| Alongside: a patrol's inspection is M4a's declaration and inspectors under way, by the law of its government's port in the system, charges on the system's sheet; charges laid (or a surrender to hunters or the law), she is taken in on a line to that port and arrested there with what was found already seized. Arms carried against the carry rule are charged (2) and taken at any inspection. *Provisional — confirm with user* | 13.4, 13.6, 13.2, 15a |
| Pirates want a quarter of her cash (at least 300) or the hold (the dearest first, a shipper's too, to twice their price at base prices); a bluff against 2; not believed, their price in cash and as much again in cargo. Their head speaks; the demand shows the chronicle's cause behind the band (pirates are people with reasons, SPEC 3.2). Collectors want due + 10% (bluff 1); hunters take twice her fine there (at least 1,000) to have missed her (bluff 3); the law takes her in or is fought. Collectors at the berth can be fought too. *(tuning)* *Provisional — confirm with user* | 10.7, 7.3.1, 3.2, 15a |
| Text fights: sides of those present (aboard all, ashore the captain and anyone by the lock), the captain always, `noFiringOnLaw` refusing the law and crossed when she fights it; strength = the best standing fighter's Fighting + 1 per fighter more (at most 2) + 1 holding her own door; hit 50 + 20 × difference + a weapon, hurt the same the other way; press +15/+15, fall back −20/−25 (gives ground), talk (Talking against 1-3), run (Piloting against 3 aboard); a failed talk or run gives them a free round at +10%. Harm 15-100, a vest 30 lighter; out at 30, theirs dead at 100; their nerve 40-75, −5 a hit, −25 a down; hers break at 35% − loyalty ÷ 4 × `EDGES.nerve` (the soldier 50%, the rest 100%); lost the moment the captain is out (Q44). Assault (4) at the first blow against the law, killing (5) per death. *(tuning)* *Provisional — confirm with user* | 15.1, 11.4, 12.2, 13.3, 15a |
| Gear: sidearm, long gun, blade, vest, tool roll, medical kit, clothes; one of a kind each, +10% / +20% by quality; the medical kit away from the cot means anyone but one's own wound; clothes help every Talking check of hers. Sold at an Outfitter tab in a port of size 2+ (quality 2 at 4+) at 80-1,100 marks; no arms where the carry rule says none, no long guns where concealed; blades aren't arms. Found in one event (a bundle in oilcloth, from the second trip). Hands bring none (Q46). *(tuning)* *Provisional — confirm with user* | 11.6, 13.2, 15a |
| Crew in hazards: a fire comes before a fault for everyone's initiative; under 40% air without a suit, or by a fire they aren't fighting (or are, hurt 30+), a hand gets out to the nearest room with 60% air and nothing burning, and the last one out shuts the door if it is still burning or losing its air. *(tuning)* *Provisional — confirm with user* | 9.4, 8.8, 15a |
| Sound: the scope's ping (quicker and louder the nearer the contact) and a fight's cracks, on the one `dice()`. *Provisional — confirm with user* | 18.5 |
| M4a's flaws: the inspectors drawn bigger, harbour-blue with a white cap and a clipboard, on a yellow ring; the epitaph's first line tells the life (background, year taken on, days kept), not the death; `{date|low}` in the file's lines; the dock office says *plenty* for 1,000 units or more (a depot's month of stock is genuine), else the number with separators; `{slot|cap}` in the text table. *Provisional — confirm with user* | 13.4, 14.4, 6.6, 18.4 |
| Bots (all): answer contacts as above (run only when a hard burn outruns them, heave to for the law), pay pirates if the cash runs to it and the hold is worth more, else cargo; collectors paid, else cargo, else a bluff; hunters and the law, quietly; fights only when the odds are hers; leave the oilcloth bundle. 20 seeds, before → after (paid off / repossessed / dead / stuck): v2 0 / 6 / 13 / 1 → 0 / 6 / 14 / 0; v3 two on wages 0 / 9 / 11 / 0 → 0 / 10 / 9 / 1; v4 two on wages 3 / 14 / 3 / 0 → the same (508 → 455 days); v4 alone 12 / 6 / 2 / 0 → 10 / 8 / 2 / 0 (438 → 433). Pirates met in 6-7 runs (the seeds near a band), which mostly ended repossessed (Q42); no escapes, no fights. M4b's own first rates were lowered before reporting (pirates 6% → 2% a day, a third → a quarter of her cash). *Provisional — confirm with user* | 17.7, 15a |
| Scenes `contact`, `chase`, `pirates`, `fight`, `gear`, `flee` by real commands (the pirates' two on seed `pirate-1`, which starts in a band's waters; elsewhere they say so); the tour's `trouble` section. Save schema 11 (older refused); stream `contacts`. Goldens moved only by the new state. *Provisional — confirm with user* | 17.3, 17.5, 17.6 |

## 2026-11-30: made while building M4a (provisional — confirm with user)

| Decision | SPEC |
|---|---|
| M4 split: **M4a** (authorities and charges that travel, permits, forgeries, compartments, the declaration, inspections on the deck at a berth, bribes, bluffs, impound, notices, collectors at the berth, wounds, death, the epitaph) built now; **M4b** (contacts and the scope, patrols and chases, the inspection in transit, pirates, collectors in transit, text fights, gear, crew in hazards) next. *Provisional — confirm with user* | 19.1 |
| Sheets by authority (`p`/`s`/`g`); charges laid at the port; travel after the government's reach (at least a day) a tier: port 3+ to the system, system 4+ to the government, government 4+ to allies (no further); standing at a port the worst sheet over it; fines each root once, paying clears every copy; held by place. *Provisional — confirm with user* | 13.1, 13.3, 13a |
| Inspections at a berth only under a government, at M1b+'s chance; wanted means arrest on contact (what is in plain sight charged too). The declaration lists the goods aboard (the open hold's ticked); one answer when signing: comply, bluff, bribe. Bluff 50% + 15%/level of Talking over strictness (+10% smuggler); bribe 150 + 100/strictness, taken at 10% + 15%/corruption + 10%/Talking − 10%/strictness; believed, they read the paper only; taken, nothing is looked at; failed, thoroughness +1 (a refused bribe is a 2). *(tuning)* *Provisional — confirm with user* | 13.4, 13.5, 13a |
| The inspectors: two figures from the lock to the hold's tie-downs, 20 s at the open hold and at each compartment (a compartment is behind the tie-downs), then back to the lock; the calendar stands still in port while they walk; no orders meanwhile. Thoroughness = strictness + standing's step + a tip-off (the back room's informer) + a failed answer, 0-5. A false declaration (anything charged that was left off) is 2, once. Delivery, an impound, and collectors wait for the inspection. *Provisional — confirm with user* | 13.4, 13a |
| Crew charges: a hand whose past is *wanted* by this government (or a *deserter* from its navy) is taken off; *harbouring* (3) only if the captain knew their past. A *keeps their word* hand takes a false declaration badly. *Provisional — confirm with user* | 13.3, 12.2 |
| Permits: 300 marks, 180 days, one government and licensed good; needed only for her own licensed goods bought in the back room (`dark` lots); market goods have paid their duty, a shipper's carry its papers. Forgeries from the fence until M5's contacts: a permit 150 × quality, a registry 900 × quality, quality 1 + corruption ÷ 2 (1-3), seen through at 10% + 15%/(strictness − quality), 5-90%. A forged registry hides her sheets from the check and the arrest on contact, and a lien from the impound. *(tuning)* *Provisional — confirm with user* | 13.7, 13a |
| Compartments at a yard: 6 t, grade 1-3, 400 + 500/grade, 12 h, at most two; the smuggler starts with a grade 1 and +1 concealment. Stowing at the tie-downs: 6 min a ton at full cargo gear (a quarter speed at worst), its hours charged in port. The cargo gear wears 0.01 of a point a ton handled (bought, sold, loaded, delivered, stowed). *(tuning)* *Provisional — confirm with user* | 13.7, 8.10, 8.4, 11.4 |
| Impound: a lien (the mortgage at two missed, a second claim in default) at a berth under the creditor's government holds her until what is due is paid. Notices: wanted or hunted by an authority with a port in this system, her bill is on the dock office's sheet slip and the hall's hands ask 25% more. *(tuning)* *Provisional — confirm with user* | 7.3, 13.3, 18.6 |
| Collectors (Q32): a defaulted loan's creditor has two people at any berth in its home system while anything is due; pay (due + 10%), hand over her own cargo at the port's price, or turn them away (they take cargo then cash; 35 harm; −10 with lenders). *(tuning)* *Provisional — confirm with user* | 7.3.1, 10.7 |
| Death (Q29): wounds read from harm (grazed 1+, −1 physical skills; wounded 30+, walks at 160% of the time; grave 100, down and dying in 6 h); treating is 10 min beside them and a Medicine check (1 wounded, 3 grave, 2 one's own at the cot), stabilised at 95, healing doubled; a doctor ashore (size 2+) 300 marks. A hand's death: −10 mood aboard, −25 more for bonds of 30+; the captain's ends the run (DECEASED). *(tuning)* *Provisional — confirm with user* | 11.5, 11.8, 12.3 |
| The epitaph from the run's notable moments (kept apart from the log: 200, the first 20 always) and the tally, on the file closed at every ending: obituary, takings, owing, up to five moments, a line per hand ever served, the ship's line. *Provisional — confirm with user* | 14.4 |
| A law paper and an arrival event at once: the event is answered first (a deadlock the M1b+ customs notice had too). *Provisional — confirm with user* | 17.4 |
| Bots: declare everything and comply; read notices; pay collectors, else cargo, else turn them away; pay what is due to lift an impound (and wait it out, not stuck); treat the dying (a doctor in port, else the best medic aboard); suit up first in thin air. 20 seeds, before → after (paid off / repossessed / dead / stuck): v2 alone 0 / 18 / - / 2 → 0 / 6 / 13 / 1; v3 two on wages 0 / 20 → 0 / 9 / 11 / 0; v4 two on wages 5 / 15 → 3 / 14 / 3 / 0 (days to clear 424 → 508); v4 alone 15 / 5 → 12 / 6 / 2 / 0 (407 → 438). Every run was inspected (about a third of berths); none arrested, none met collectors; impounded 1, 3, 11, 4 runs (all then repossessed). Deaths are mostly M3's hazards now killing: v2/v3 captains of thin air (a breach while asleep on their feet), v4 of hunger adrift (Q36). Nothing retuned. *Provisional — confirm with user* | 17.7 |
| Scenes `inspection`, `search`, `bribe`, `compartment`, `impound`, `death` by real commands; the tour's `law` section; the `customs` section signs the declaration first. Save schema 10 (older refused); new streams `inspect`, `wounds`. Goldens moved only by the new state and the cargo gear's wear at delivery. *Provisional — confirm with user* | 17.3, 17.5, 17.6 |

## 2026-11-30: loans buy time; Cowboy Bebop (user)

| Decision | SPEC |
|---|---|
| **Q34 answered: new debt buys time, not a way out.** A loan keeps a stuck run going a while longer; it isn't meant to save a run that upkeep or bad trading is ruining. As built: no change to credit or to the bots' borrowing. | 7.3.1 |
| ***Cowboy Bebop* joins the inspirations,** and so the works to stay clear of: its names, coined terms, signature devices and looks are banned (SPEC 3.2); its terms are in the deny list. Bounty hunting itself is genre furniture. | 3, 1.2 |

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
