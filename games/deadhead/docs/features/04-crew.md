# Features: crew

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3.

## 30. Hands from the sector, the hall, the book
`M2 · 2185792 · playtest: pending · SPEC 12.1, 12.2, 12.5, 18.6, 5.2.5`
- Data `content/crew.ts` (`TRAITS` 24, each with 2+ numbers read by different systems; `LINES` 8; `PASTS` 12 with what they need and how the book shows them; `WANTS` 10; `TRADES`; `LOOK`; `PAY`, `HALL`, `MOOD`, `BOND`, `ORDERS`, `FATIGUE`, `LEARN`, `REPAIR`, `TALK`, `BANTER`); words `content/text/crew.ts`.
- `sim/crew.ts` on `crew` (`crewWorld`: names roll the crew stream too): `makeHand` (birthplace, culture, trade, `rollSkills`, `rollTraits`, `rollLines`, `rollPast` via `pastOf` over real chronicle things, `rollWant`, `rollLook`, `rollBook` with gaps and struck lines, letters by `toneOf`), `askFor` (SPEC 12.4 + traits + name), `makeHall(s, fresh)` at docking and every 3 days, former hands first. `GameState.hall`, `hallAt`, `former`, `employer`.
- The hall tab (`ui/port.ts` `hall`, tab 5 of the port's papers): book covers on the bar table, one open (`ui/book.ts` `renderBook`): photograph (`render/portrait.ts` `drawPortrait`), name, born, particulars (`lookWords`), skills in words (`roughSkills`), the trait that shows, asks (preferred terms in bold), service lines (struck ones crossed through), letters in a hand; Haggle with its chance, Sign for a wage or a share; Signing off with a letter (honest, generous, damning).
- **Gotcha:** an entry the run makes is dated in the run's month but never before a cause from the same year (`dateNow`); the month test's `checkSector` catches it.

## 31. Crew on the deck
`M2 · 2185792 · playtest: pending · SPEC 9.4, 2.1, 9.6, 18.3`
- `sim/crew.ts` `hire` (berth from `berthSpots`, post `postFor`, person of note via `newPerson`, entry `signedOn`, the book's line, bonds with everyone), `discharge`, `leaveAtPort` (at docking, with friends), `crossLine` and the line hooks (`goodsCrossLines` in buy, back room, haul; `polityCrossLines` on taking a job; `wordBroken` on a failed job; a friend signed off).
- `sim/orders.ts`: `refusal`, `takesOrder` (said and logged; the command stands), `crewStep` (initiative on the first alert for Mechanics 2+, by temperament and sleep; idle hands back to post). Commands `walk`/`man`/`repair`/`depart`/`standDown` take any `who`; crew tasks are marked `ordered`.
- UI: the roster selects (`hud` `select`; `app.ts` `selected`); clicks on the deck give that person orders (`targets.ts` `crewOrders`: stand at, repair with chance, walk here); clicking a crew member: give orders, talk, stand down. Crew drawn in their own clothes and skin (`portrait.ts` `deckColours`), a ring on the one selected, a z when asleep, speech bubbles (`scene.ts` `drawBubble`).
- Tests `tests/crew.test.ts`: initiative (dutiful sooner than steady), orders hold and stand down, refusal.

## 32. Watches, fatigue, skills, the repair check
`M2 · 2185792 · playtest: pending · SPEC 10.3-10.6, 11.2, 11.3`
- `sim/body.ts`: `FATIGUE_POINT` (an hour's ds per point, so +4/h is +4 a ds), `fatigueOf`, `tiredBy`, `skillOf` (what a person brings now), `asleep`, `onWatch`, `bodyStep` (rise, fall, rest, in port, dropping, nodding off, waking; experience by station `stationSkill`, repair, training with `teacherBeside`), `learn`, `learnFromCheck`, `levelHours`.
- `sim/planner.ts` `fillWatchBill` (the rota, SPEC 10.9), `seatFor` (by bonds), `blockTask` (sleep in their own berth). `manned` ignores the dozing. A captain arriving asleep sleeps it off (`port.ts` `arrive`, a wait).
- `sim/tasks.ts` `repairChance`, `repairDifficulty`, the check in `finishRepair` (on `faults`; a failure halves the work; the repairer learns); the menu shows the chance (`menu.repairChance`, `menu.orderRepair`).
- **Gotcha:** a captain who never sleeps drops at 100 after a day awake; the first flight's test now allows `log.dropped`. A plan shorter than the trip leaves people awake on watch: the bot now plans the trip + 15% + 6 h.

## 33. Pay
`M2 · 2185792 · playtest: pending · SPEC 12.4, 18.6`
- `sim/wages.ts`: `crewPayday` on the 1st after the mortgage's (missed paydays, part-month wages), `atMessTable`, `payCrewRefused`, `payCrew(who | -1)` (the passed-over lose mood), `shareOut` (jobs' pay in `deliver`, sales' profit in `sellGoods` and the back room), `wagesOwed`. Tally `spent.wages`, `spent.shares`.
- The pay packets (`ui/crew.ts` `createPackets`): the mess table's menu "Make up the pay packets" walks the captain there; envelopes, Pay, Pay everyone; put away when the captain gets up.
- Talk slip choices: defer (Talking, loyalty), switch terms, a raise (§34).

## 34. Mood, loyalty, bonds, talks, the articles
`M2 · 2185792 · playtest: pending · SPEC 12.3, 10.3, 18.6`
- `sim/mood.ts` `crewDay` each new day (`turnCalendar`): who goes (before the day's move), mood toward `moodTarget`, loyalty a month aboard, systems seen, bonds by `temperFit` and watches; `moodWord`, `loyaltyWord`. The stove manned sets `GameState.stove` (a hot meal day). `wantMet`.
- `sim/talk.ts`: `startTalk` (command `talk`: both to the table, `seatFor`), `talkStep` (30 s sat counted in step lengths, then the `talk` event), `planTalk`/`quietTalk` (a planned talk, logged), `nextHidden`, `toldOf`, `reveal`.
- The articles (`ui/crew.ts` `createArticles`, the Crew button): the captain's background, past and contact; each hand's terms, owed, mood, loyalty, fatigue in words, post and berth, what is known, friends and friction, leaving; give orders, talk, their book.

## 35. Crew events and banter
`M2 · 2185792 · playtest: pending · SPEC 14.1, 12.6, 9.6`
- `content/events/crew.ts` `CREW_EVENTS`: talk (chain), argument, creditor, recognised, wagesOwed, homesick, cardGame, pettyCash, cookSpecial, badOmen, lateBack, oldWar; text in `content/text/events.ts`. `say()` now fills an `@key` slot's own slots, two deep (a past told with its war and side).
- Banter: `content/banter.ts` (`SITUATIONS` 12, `BANTER_LINES` 150 with who may say each), words `content/text/banter.ts`; `sim/banter.ts` `say` (`GameState.said`, the log), `banter(s, plan, situation, slots, who)` on `banter`, `banterStep` (a quiet or tired line every 3 h of lapse). Hooks: depart/deadhead/cargo, fault, repaired, arrive, payday, unpaid, hired, the first hot meal in 12 h. Nothing in the sim reads `said`.
- Tests: `tests/events.test.ts` casts crew for every event (`castFor`) and walks every choice; `tests/crew.test.ts` banter twice gives the same hash.

## 36. Captain backgrounds; bot v3's numbers
`M2 · 2185792 · playtest: pending · SPEC 11.4, 17.7, 2.3`
- `content/start.ts` `EDGES`; `sim/crew.ts` `captainBackground` at `newGame` (past by `pastOf`, contact by `newPerson`, entry `knewCaptain`); `GameState.captain`. The purser's edge: `market.ts` `spreadFor`, `jobs.ts` `withEdge`. The mechanic's (M3): jury-rigs the captain makes hold 50% longer (`tasks.ts` `edge`). Words `pastSelf.<id>`, `contact.<kind>`.
- Bot, 20 seeds, 1,800 days (paid off / repossessed; median days to clear): v2 alone 14 / 6 (361); v3 one hand on a wage 10 / 10 (463); two on wages 9 / 11 (326); two on shares 9 / 11 (455); three on wages 8 / 12 (417). Two on wages per run: wages 19.8k, haul 80.0k, mortgage paid 62k (alone: 72.6k haul, 82k mortgage). In 1,800 days nobody was signed off; 1-2 quit a run. Crew doesn't pay for itself on honest hauls yet (Q25); nothing retuned.
