# Features: The mail (M5+)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/mail.ts`; the design is [SPEC 7.6](../spec/07-work.md); the decisions are SPEC 20's mail block; open questions Q56-Q58.

## 87. State and tables
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 17.3, 17.5`
- Save schema 14 (older refused). `GameState.mail` (`Pigeonhole`: from, to, n sacks, t the oldest postmark), `mailContracts` (`MailContract`: id, post, from, to, retainer, since, out, back, missed), `postNames` (`{ post, n }`, sorted by post). `ship.mail` (`MailBag`: job, from, to, n, t, heard, hidden?). `Job.kind` `mail`, `Job.sacks`, `Job.mailContract`; tally `earned.mail`. Stream `mail`.
- `sim/mail.ts`: `postOf` (`g` + the owner's id, or `p` + a free port's), `postOfficeAt` (size 2+), `postName`, `moveName` (held to −100..100). `course.ts` `cargoTons` counts sacks by `mailTons` (a part-ton takes the ton).
- Numbers in `content/mail.ts` (`MAIL`), text in `content/text/mail.ts`. Tests: `tests/mail.test.ts`.
- Goldens `5c478e80` / `e2fee39c` (were `19d6bf63` / `d58e2269`: only the new fields and the `mail` stream differ).

## 88. Mail posted by the sector's ties
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 5.2, 5.9`
- `sim/mail.ts` `postReach` (each office's ports with an office within `reachDays`, by route; worked out once a sector in a one-entry cache, never saved), `tieOf` (same, war, allied by treaty, cordial/cold/hostile by score; a free port is cordial), `mailRate` (hundredths of sacks a day: the smaller place's people × `perThousand` × the tie × a front's soldiers writing to their own capital × a charted lane, over the route's days), `mailDay` (other ships carry `trafficPercent` of each pigeonhole and the postmark moves up to `staleTimes` × the route's days; then every office posts; whole sacks from hundredths by a roll on `mail`), `openPost` (`warmDays` of posting at the start). Called from `step.ts` `turnCalendar` each day after `marketDay`, and from `newGame` after `openMarkets`.
- On `tour-1`: 27 offices, 158 pairs in reach; a month in, about 840 sacks in 122 pigeonholes, the biggest 40 (10 t, the start port's to a big port of its own government three days off). A year of posting is about 13 ms.
- Gotchas: the determinism guard bans `Map`, `Set`, and `WeakMap` in the sim, even for a cache or a day's index (a plain object keyed by `from * 100000 + to`, looked up only). `tests/flight.test.ts` lists the streams that roll daily: `mail` is one.
- Tests: `tests/mail.test.ts` (war, one government, the front, traffic and stale, determinism), `tests/mail.property.test.ts` (over short histories of every temper). Goldens `b8785133` / `7c269750` (were `5c478e80` / `e2fee39c`: only `mail` and `rng.mail` differ).

## 89. The post office and carrying mail
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 7.1, 6.6, 18.6`
- `sim/mail.ts`: `counter` (this port's pigeonholes with their route's days and pay a sack, the purser's edge in), `sackRoom` (the hold's free tons × `perTon`, less the part-ton of sacks already in), `mailRefused` (`why.noPost`, `why.postRefuses` under `name.noSacks`, `why.noMail`, `why.holdFull`), `takeMail` (the `mail` command, ashore: a `Job` of kind `mail` with `sacks`, pay `n` × the route's days × `perSackDay`, no penalty, the deadline the route's days × `deadlinePercent` and `slackDays`; a `MailBag` keeping the pigeonhole's oldest postmark), `mailSettled` (from `jobs.ts` `settle`: full on time, `latePercent` late, nothing if the bag is gone; her name with the post it was taken from by `name.onTime` / `late` / `lost`; never cash). Earned as `mail`.
- On screen: the *Post office* tab in the port's papers, after the job board (`ui/port.ts` `postOffice`; it was in the dock office after the sheets until 2026-12-01): a ruled box of pigeonholes, the clerk's word for her name with the post (a stranger, stopped, counts them twice, an ordinary carrier, saves the good sacks), a row per destination (sacks, the oldest's age, pay a sack, days out), *Take them* and *Take a ton*, and the hold's room in sacks. Taken mail shows on the Job board's *Taken* list and the course slip's deadlines.
- Tests: `tests/mail.test.ts` (the counter, taking, refusals, delivery on time, late, and lost).

## 90. Mail contracts
`M5+ · uncommitted · playtest: pending · SPEC 7.6`
- `sim/mail.ts`: `contractOffers` (a size `contract.size`+ office, her name with its post at `name.noContract`+, fewer than `contract.most` held: the pairs with this port in reach, by the two ways' `mailRate` summed, the steadiest `contract.offers`, none she holds either way), `signContract` (the `mailContract` command: a `MailContract` with the post of where she signed), `endContract` (the `endMailContract` command: gone, her name `name.late`), `mailMonth` (from `step.ts`'s 1st, after crew payday: a contract signed `contract.firstDays`+ ago pays its retainer if `out` and `back`, shared out and to share-pledged loans like a job's pay; else `missed`, a `letter.contractMissed`, and at `endAfter` ended with `letter.contractEnded` and `name.lost`; the ways reset). `mailSettled` ticks a contract's way on any delivery of its pair's mail, late or not.
- On screen: *The postmaster* in the post office's box: her runs through this port (the retainer, this month's out and back, a missed month) with *Give it up*; the offers (about how many sacks a week each way) with *Sign for it*; else why not (too small an office, her name, or as many as she may hold). The port papers' change key now includes contracts, names with the posts, and the pigeonholes' count (a signing didn't redraw).
- Tests: `tests/mail.test.ts` (offers, the retainer and the waived first month, missed and ended, giving one up).

## 91. The mail carries the news
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 5.8`
- `GameState.news` items gain `brought` (ports she carried them to, sorted; optional, so schema 14 stands). `sim/port.ts` `newsHere` is now `heardAt` (by traffic, `byTraffic`: the route's days from where it happened; or brought) for each item.
- `sim/mail.ts`: `takeMail` fills the bag's `heard` with the news its office had heard that the far end hadn't; `mailSettled` calls `bringNews` (each still unheard there is marked brought, a `news:` flag so the board's own line doesn't repeat it; the log names the latest of note, `log.newsBrought`, or counts them, `log.newsBroughtSome`). The dock office's news board marks what came in her sacks before traffic would have (`dock.newsBrought`).
- **Found and fixed:** `MAIL.reachDays` was 12, and every port in another system is 14 days or more off, so no mail crossed systems (and the news it carries matters most there). Now 20, the job board's reach (`JOBS.maxDays`): on `tour-1`, 372 pairs, a month in about 1,040 sacks in 208 pigeonholes, 86 of them across systems holding 225 (the biggest 12); a year of posting about 23 ms. She beats traffic's news across systems by burning harder than cruise, or by carrying news that happened after the traffic left.
- Tests: `tests/mail.test.ts` (what the sacks keep; brought ahead of traffic, with the log and flag; not brought when the far end had it). Goldens `7334fff5` / `3eac438a` (were `b8785133` / `7c269750`: only `mail` and `rng.mail`, from the longer reach).

## 92. Her own letters as mail
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 18.6, 7.3`
- Save schema 15 (older refused): `Letter.from` (the place it was posted, -1 handed to her) and `brought`; `MailBag.loaded`.
- `sim/debt.ts` `postLetter(s, key, slots, from = -1)`: brought at once if handed or posted where she is docked; else it waits. The lender writes from its org's base; a creditor from the loan's `base` (its terms letter is handed to her at signing); a former hand's postcard from where they live; a postmaster from the contract's office. `collectPost` picks up only what `mail.ts` `letterHere` says has arrived: handed, posted here, traffic's days (`port.ts` `systemDays`) since it was posted (`MAIL.lostRouteDays` with no route), or brought in her sacks. It runs at docking and at the end of each day's turn in port (after the 1st's bills, so a bill's letter written in her system comes the same day). `log.post` no longer names the lender (letters come from many hands).
- `mail.ts` `bringLetters` (from `mailSettled`): letters posted at the sacks' office before they came aboard (`loaded`) reach their destination with them.
- Tests: `tests/mail.test.ts` (handed and posted here at once; waiting for traffic; riding in her sacks). The `letter` scene still reaches its creditor's late letter (the creditor is in her system).
- Goldens `4bdedb7a` / `53f19b7f` (were `7334fff5` / `3eac438a`: only the schema and the new fields).

## 93. Smuggling in the sacks
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 13, 13a, 6.8`
- `MailBag.hidden` (good, tons, cost) and `opened`; offence `tampering` (4, `charge.tampering`). `MAIL.smuggle` (a ton at most, the fee 20% of its cost and at least 50, never livestock), `MAIL.seal` (Q57: federation, league, commune, congregation at strictness 3 or less pass the seal; elsewhere a sack with something in it is opened at 15% + 10% a point of thoroughness, 5-75%).
- `sim/mail.ts`: `openTons` (her own, in the open hold), `sackFee`, `sackRefused` (`why.noBackRoom`, `why.noSacks`, `why.wontSack`, `why.badSum`, `why.short`), `sack` (the `sack` command: the fee spent as `bribes`, the tons into the first empty bag), `sealRespected` (a free port has no seal to keep), `sackOpenChance`. `mailSettled` puts what was hidden back into the open hold (dark) before the sacks are handed over, and an opened bag earns no name.
- `sim/inspection.ts` `lookAt` at the open hold (not a believed bluff): where the seal isn't kept, each bag with something in it is opened at a roll on `inspect`: `tampering`, the good's own charge and seizure if banned there (else back in the hold), her name with the bag's post to −100, `log.sackOpened`, a lie if undeclared. `goodsAboard` counts the sacks' goods (the `keepsWord` objection).
- On screen: the back room's *In the mail* (what is in the sacks and for where; *Put a ton of … in the sacks (fee)* for each of her goods banned or licensed here or where a sack is going).
- Not done: a contact's smuggling job put in the sacks (its lots are the job's, and delivery checks them in the hold).
- Tests: `tests/mail.test.ts` (the seal by kind and strictness; the fence and its refusals; opened where the seal isn't kept; never where it is; out again on delivery).

## 94. Mail events
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 14.1`
- Conditions `mail` (sacks aboard, at least) and `mailHidden`; effects `sacks` (lost from the biggest bag; one emptied is mail lost, settled so) and `postName` (her name with the biggest bag's post, else where she is). `mailSettled` now pays for the sacks that got there (`bag.n` of `j.sacks`).
- `content/events/mail.ts` (`MAIL_EVENTS`, text in `content/text/mail.ts`): `mail.split` (transit, 4+ sacks: sew it, a Mechanics check, or tie it off), `mail.letter` (transit: a letter for a hand; give it, or post it on), `mail.unstamped` (in port with mail aboard: a parcel with money taped to it; take it, a tip to the law; refuse; or report it), `mail.read` (transit: a hand reading the mail; let them, crossing `keepsWord`, a rumour; or stop them), `mail.wrongWay` (transit: a love letter addressed home; put it right, or leave it), `mail.deadLetters` (in port at size 3+: a bundle for 40 with word of a wreck, or not), `mail.wanted` (on arrival, wanted here with mail aboard: her own notice in her sacks; burn the sack, or deliver it).
- `tests/events.test.ts` knows the new kinds and meets the conditions; `tests/mail.test.ts` (a split sack left; pay for the sacks that got there; a bag emptied). Goldens unchanged.

## 95. Drawn
`M5+ · uncommitted · playtest: pending · SPEC 7.6, 8.2, 18.6`
- `render/cargo.ts`: `Quarter` may be `mail:<government id>` (-1 a free port's post); `stowage(plan, cargo, hold, mail)` stands the mail after the cargo, each post its share by tons (a quarter ton a sack, at least a quarter tile); `mailSack` draws pale canvas tied at the neck with a band in the post's government colour (`render/map.ts` `polityColour`, the chart's) and a tag. `render/deck.ts` `ShipLook.mail` (`mailAboard`: by the owner of each bag's office, in the order they came aboard); `deckKey` includes it.
- The hold's hover (`ui/targets.ts`): *The hold: 20 t of cargo and 8 sacks of mail.*
- The contracts and the sacks are in the notebook's new *Post* page (`ui/notebook.ts`): her runs (the retainer, this month's ways, missed in a row), the sacks aboard (from, for, due by, what a fence put under the letters), and how each post's clerks know her (`sim/mail.ts` `nameWord`, `postRef`, shared with the counter). A page in the notebook rather than a paper of its own on the desk: the notebook is already the desk's book of what she knows of people and places.
- Tests: `tests/mail.test.ts` (the look's mail by post; sacks after the cargo on the bays; the still layer's key moves for them).

## 96. The bots carry mail
`M5+ · uncommitted · playtest: pending · SPEC 17.7, 7.6`
- `tools/bot.ts`: `mailTo` (the counter's sacks for a trip's port, to the room the jobs leave and the hold's sack room, if the trip gets there by their deadline); `tripTo` adds their pay (and, for v4, `contractBonus`: half a retainer for a way between here and there not yet carried this month) and takes their tons from the trade's room; a trip may be for mail alone. At departure every bot takes the mail for where it goes; v4 signs the postmaster's run when its other end is where she is going (one at a time). `BotRun` gains `sacks` and `signed`; the report's `mail:` line (runs that carried it, sacks, earned, runs signed and ended, sacks opened). `--check` still gives identical runs.
- 20 seeds, paid off / repossessed / dead / stuck, before → after: v2 0/4/15/1 → 0/5/13/2 (mail 493 a run, 54 sacks); v3 two on wages 0/8/11/1 → 0/4/16/0 (908, 113); v4 two on wages 2/14/4/0 → 3/15/2/0 (3,493, 324 sacks; days to clear 413 → 606); v4 alone 6/13/1/0 → 11/8/1/0 (7,152, 677 sacks; 420 → 567). The 'before' is with the mail posted but carried by nobody (and the dead-letter event live). v4 signs about two runs a run and both lapse for want of carrying both ways: the half-retainer nudge isn't enough to steer it. Nothing retuned.

## 97. Scenes, the tour, close out
`M5+ · uncommitted · playtest: pending · SPEC 17.6, 19.3`
- Scenes (`tools/scenes.ts`): `post` (ashore at the start port, the post office's tab open: the biggest pigeonhole's sacks taken and the postmaster's first run signed), `mailbag` (the first job under way with its port's mail aboard, a third of the way: the sacks on the bays). Both reached on `tour-1` and `golden-1` (`tests/scenes.test.ts`).
- The tour's `mail` section (`scripts/tour.mjs`, section 18): the post office, the postmaster, the notebook's Post page, the sacks in the hold.
- Goldens `4bdedb7a` / `53f19b7f` (from item 6; the bots' and later items' changes didn't move them). Spec 7.6 as built, 19.1's M5+ row, SPEC 20's mail block, Q56-Q58 updated; README; both CLAUDE.md status lines; the playtest queue.

