# Features: the playtest of 2026-12-05

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. All of it was asked for by the user on 2026-12-05 (the quotes are in SPEC 20's newest block). Every number here is *(tuning)* and provisional. **Schema 25**; goldens `ad3f7745` / `4b1f7dbc`.

## §122. A talk seen going on, and what was said after
`uncommitted · SPEC 12.3, 12.7`
- From the asking until they get up, the top bar leads with *Going to sit down with …* then *Talking with …* (`ui/hud.ts`; it leads because the bar cuts a long line at its end), and the two at the table show the sit's progress (`sim/tasks.ts` `taskProgress`, `'man'` for a talk asked for: `since / TALK.ds`).
- The sit is the listening. `sim/talk.ts` `talkStep` fires the slip and then `reveal`s; the slip (`ev.talk`, past tense) says what they told her (`mateTold`), and its first choice is *Leave it there* (loyalty +5, no reveal of its own: `content/events/crew.ts`).
- Tests: `tests/crew.test.ts` (the talk tests). The tour's `crew` section: `talk-going`, `talk`.

## §123. Opening up takes time
`uncommitted · SPEC 12.3, 12.7`
- `content/crew.ts` `TALK`: `ds` 300, `everyDays` 1, `aboardDays` 2, `restDays` [3, 5, 8, 12], `warm` 70. `CrewFile.opened` (the time of the last thing told, -1 for none).
- `sim/talk.ts`: `readyToTell` (the days aboard, then the rest after each thing told, a third sooner at loyalty 70), `telling` (the next part, `'notYet'`, or null), `reveal` (only when ready). `talkRefused`: once a day with each hand anywhere (`why.talkedToday`; in port it had been as often as she liked). A quiet talk on the watch bill follows the same rule.
- Not ready, the slip says so (`talk.notYet`) and the talk still gives its loyalty.

## §124. Gear handed on, and the locker
`uncommitted · SPEC 11.6`
- `GameState.locker`; `sim/gear.ts`: `LOCKER` (-1, a holder), `gearOf`, `stowGear`, `handRefused`, `handGear` (one of a kind each; the lesser one goes back the way the new one came). Command `hand`.
- `buyGear` stows the replaced one. `sim/crew.ts` `leaveShip`: gear to the locker when she is paid off or content, else it goes with them (`log.gearGone`); the dead leave theirs.
- `ui/gear.ts` `gearSection`: a row a piece, a button a holder (the one it is with marked). On the articles and at the outfitter's.
- Tests: `tests/gear.test.ts` (8). The tour's `trouble` section: `outfitter-gear`.

## §125. Gear sold back
`uncommitted · SPEC 11.6`
- `OUTFITTER.buyBack` 50 (percent). `sim/gear.ts`: `gearBid` (null unless this outfitter sells that kind and quality here), `sellGearRefused`, `sellGear`; `sim/money.ts` `soldGear` (the tally's trade, a `gear` receipt in the shoebox). Command `sellGear`.
- The outfitter's page: *What they would take off you*, the price on the button or *Not wanted here*.

## §126. The first job's slip
`uncommitted · SPEC 4.5.1`
- `sim/firstJob.ts` `readBoard`: opening the job board at any port ticks the step (it had waited for the hand-over).
- `ui/slip.ts`: before the hand-over the slip says the pay and the day due are on the contract in the clip, with a link (`.slip-link.to-contracts`) that opens the contracts held; after, the terms line as before. `content/text/tutorial.ts` `slip.contract`, `slip.contractLink`.
- Tests: `tests/firstJob.test.ts`. The tour's `slip` section: `slip-open`.

## §127. The chart looked at closer
`uncommitted · SPEC 18.3`
- `render/map.ts`: `ChartView` (`k`, `x`, `y`), `WHOLE`; `sectorFrame` and `systemFrame` take a view (`size` is the root of the zoom, for marks and lettering); `CHART_LAYERS`, `ChartShow`, `SHOW_ALL`, each layer gated in `drawSector` / `drawSystem`; `laneAt`, `regionAt` (named sky only), `bodyAt`.
- `ui/mapPanel.ts`: the *Show* ticks, the wheel about the pointer (1× to 6×), a drag to slide (the click after a drag is dropped), *The whole chart*, the pointer's word for lanes, sky, and bodies, and a pinned note (`.chart-note`) for a hull, a lane, a named region, or a body, with gazetteer links where there is a port. Systems still open their map, ports their page.
- The view and the layers are the screen's, for the session; nothing in the sim.
- Tests: `tests/chart.test.ts` (4). The tour's `sky` section: `chart-note`, `chart-near`, `chart-layers-off`.

## §128. The ledger aboard
`uncommitted · SPEC 18.6`
- `ui/ledger.ts`: `ledgerOf` (by account, by month, the net, the days the cash lasts), `createLedger` (the loose papers and *Do the accounts*; the book once written up; *Owing today*). A book on the desk's shelf (`ui/desk.ts` `BOOKS`, `.thing-ledger`), opened from anywhere.
- The lender's page no longer holds the shoebox (`lender.ledgerAboard` says where the book is).
- The tour's `handover` section: `ledger`.

## §129. A month in advance
`uncommitted · SPEC 7.3`
- `Debt.ahead`; `sim/debt.ts`: `aheadSum`, `aheadRefused` (`why.dueFirst`, `why.aheadPaid`), `payAhead` (pays the principal now, remembers the sum), and `payday` meets the bill from it (`letter.billAhead`, `log.billAhead`). Command `payAhead`. The lender's page: the button with nothing due, and a pencil line for what is down.
- Tests: `tests/debt.test.ts`.

## §130. The bar: parties, drinks, an hour's talk
`uncommitted · SPEC 7.2`
- `content/living.ts` `TRUST.drink`, `TRUST.chat`, `vouched`, `vouchAt`. An acquaintance's `drank`, `chatted`, `told`, `nature`.
- `sim/trust.ts`: `barTables` (parties by friends and kin, never rivals), `tableOf`, `vouchedFor`; `standCost`, `drinkChance`, `standRefused`, `stand` (a stranger met by it; rolled on the `trust` stream); `nextTold`, `opensUp`, `natureKnown`, `chatRefused`, `chat` (an hour by `startWait`). Commands `stand` (with `table` for a round), `chat`.
- `ui/bar.ts`: parties boxed with *Stand the table a round*; one button a person, *Sit down with them* / *Get up* (the screen's, no command); a table sheet for strangers too; *Talk business (an hour)* is the old `sit`. `ui/port.ts` `barOpen` (-1 not chosen, -2 got up), so nothing is left offering a table she has left. The market report's row wraps. The notebook shows what she takes them for (`bar.nature`).
- The bots stand no drinks.
- Tests: `tests/bar.test.ts` (8). The tour's `sector` section: `contact-table-hour`, `bar-got-up` (it fails if a table is left open).

## §131. The builder's plate
`uncommitted · SPEC 18.2`
- `plate.line` on three lines (`.plate`: `white-space: pre-line`, centred).
