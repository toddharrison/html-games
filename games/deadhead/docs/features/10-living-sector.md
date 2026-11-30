# Features: A living sector (M5a, M5b)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/living.ts`; the decisions are SPEC 20's "made while building M5" block; the as-built spec is [SPEC 14a](../spec/14-living-built.md).

## 73. State and tables
`M5a · uncommitted · playtest: pending · SPEC 7.2, 14.2, 14.3, 17.3, 17.5`
- Save schema 12 (older refused). `GameState.contacts` (`Acquaintance`: note, kind, place, trust, met, how, by, burned, done, failed, offered, intro, word, wreck), `talk` (`Talk`: what is going round), `rumours` (`Rumour`: the notebook), `stories` (`Heard`), `learned` (sorted entries), `salvage` (`stripped`, `out`), `lawSeen`. `Job` gains `contact`, `stores`, `smuggle`, `why`, `idea` (`IdeaJob`); `EventNow` gains `job`, `wreck`; `EventData.given` (slots its firer fills). `Charge.cleared` `word`. Tally: `met`, `contactJobs`, `smuggled`, `ideas`, `salvaged`, `heard`; spent `favours`. Creditor kind `contact`. Offences `wrecking` 2, `blockade` 3, `trespass` 2. Streams `trust`, `salvage`, `stories` (`rumours` was unused until now). Commands `drink`, `sit`, `ask` (report, intro, word, wreck, credit), `salvage`.
- Data in `content/living.ts` (kinds, trust, jobs, bad ideas, salvage, rumours, stories, monthly politics), events in `content/events/living.ts` (chains, fired by their system), text in `content/text/living.ts`.
- **Gotcha:** `Talk` has no id, so the talk seeded at the start doesn't use `nextId` (it would shift every later id and the goldens with it).

## 74. Contacts and trust
`M5a · uncommitted · playtest: pending · SPEC 7.2, 7.3, 13.7, 11.4`
- `sim/trust.ts`: `contactKindOf` (trade → kind), `peopleHere` (who sits at the bar), `meet`, `moveTrust` (ripples to friends, kin, rivals among her contacts; burns under 5: a tip-off, a loan called), `offersOf` / `offers`, `sit` (an hour; `rumours.ts` `hear` from them; `work.ts` `contactJobs` on the board with `contact` set, every 10 days), `ask` (report via `market.ts` `rememberAt`, intro via `introductions`, word via `wordCharges`, wreck via `wreckKnown`), `contactJobSettled` (from `jobs.ts` `settle`), `firstContact` (from `crew.ts` `captainBackground`).
- Loans: `credit.ts` `creditorsNear` lists contacts at 50+ in her system; `contactLoan` puts a form with only their offer; missed, paid off, and default move their trust. Forgeries: `papers.ts` `forgerHere` / `forgeryOffer` (the back room no longer sells them, Q40).
- **Gotcha:** the captain and her crew are people of note too: anything that picks someone of note to deal with goes through `unavailable` (aboard, died aboard, in a cell).
- **Gotcha:** the board holds contacts' slips too: `makeBoard` counts only public ones, and the job board tab hides them (they are on the contact's table).

## 75. Contacts' jobs, smuggling, bad ideas
`M5a · uncommitted · playtest: pending · SPEC 7.1, 14.1, 12.2, 5.9`
- `sim/work.ts` `contactJobs`: a broker's haul (+25%), a courier (+40%), refugees (60% of a fare, from `troubleAt`), a war haul to a front (+50%, stores), a smuggled load (banned where it goes, stores, 3×); each with `why`. `stores` goods neither leave nor reach the market.
- Bad ideas: `ideaOf` (lift from an `exiled` entry, blockade from a `blockade` entry, grudge from `rivals`), `ideaHere` (from `port.ts` `arrive` and `jobs.ts` `takeJob`), `ideaMoves` (the events' `idea` effect), `failIdea`, `liftFound` (from the inspection's people check). `deliver` skips them: the last step's event settles.
- **Gotcha:** a lift is a `fare` (it takes a berth from the moment it is signed); a blockade run is a `haul` with stores; a grudge a `courier`.

## 76. Salvage
`M5a · uncommitted · playtest: pending · SPEC 7.1, 14.1, 13.3`
- `sim/salvage.ts`: `wrecksKnown` (rumours, stories, battle losses; crossed out once found wanting), `outing` (hours, fuel), `salvageRefused`, `goOut` (the `salvage` command: fuel, `startWait`), `salvageStep` (in `step` after a wait ends: the `salvage.wreck` or `salvage.nothing` event, with the wreck on `EventNow.wreck`), `yields`, `strip` (the events' `salvage` effect; a government's wreck may bring `wrecking`). Port events don't roll while she is out.

## 77. Rumours
`M5a · uncommitted · playtest: pending · SPEC 14.2, 12.2, 18.6`
- `sim/rumours.ts`: `rumourDay` (daily in `turnCalendar`; 40 days dated back at `newGame`), `hear` (the newest that has reached the port, `distort`ed by who tells it), `keep` (the notebook, 40; learns the cause), `checkRumours` (from `arrive`, `inspectAtBerth`, `contacts.ts` `seen`, `salvageStep`, `meet`), `crewRumour` (from `talk.ts`), `postcards` (on the 1st, `letter.postcard`), `drink` (the bar).
- **Gotcha:** how a rumour turned out is read off the world (`stillSo`), never off how it was told, so a lucky wrong one can be *so it was*.

## 78. Stories
`M5a · uncommitted · playtest: pending · SPEC 14.3`
- `sim/stories.ts`: `tellStory` (fame 2+ entries of STORY.kinds, headlines thrice), `stepOf` (years ÷ 40 + lanes, at most 3), `storyText` (`story.<kind>.<step>` with the grown number). Told with a drink (35%) and at a talk (30% when the hand has no rumour).

## 79. Politics each month
`M5a · uncommitted · playtest: pending · SPEC 5.5, 5.9, 5.2.6`
- `sector/month.ts` runs `conflict.ts` `conflictYear` with `World.per` 12 and `since` (its yearly chances through `yearly`; generation is unchanged: `per` absent is 1), then refreshes each port's authority. `MONTHLY.peace` is gone. `market.ts` `fronts` raises front goods' use 60%.

## 80. The almanac learns
`M5a · uncommitted · playtest: pending · SPEC 5.8`
- `sim/learned.ts` `learn`; `ui/almanac.ts` takes a `Learned` (`learned`, `notes`, `all`): learned entries in the indexes and causes, pencilled; her notes on a government page (`inspection.ts` `lawSeenOf`); the whole chronicle once the run has ended.

## 81. On screen
`M5a · uncommitted · playtest: pending · SPEC 18.6, 4.2`
- `ui/bar.ts`: the port's papers' Bar tab: a drink, what was heard here lately, who sits here (sit, their table), the table (who they are to her, offers struck through until trust opens them, their slips with the reason, report, intro, wreck, word, loan, forgeries). The table last sat at here opens by default (`port.ts` `lastSat`).
- `ui/notebook.ts`: the notebook on squared paper (People, Heard, Tales; `rumourText`). The dock office lists wrecks she has word of in its system with *Go out to her*. The back room points at the bar for papers.

## 82. The bots, scenes, the tour (M5a)
`M5a · uncommitted · playtest: pending · SPEC 17.7, 17.6`
- Every bot, once a visit, sits with up to two of her contacts here whose tables are due and meets one new face in an honest trade while she knows fewer than three here; takes their honest slips when they score best (never a bad idea; a smuggled load only for the smuggler). v4 goes out to a wreck in the system when half what she would strip is worth twice the fuel and the days. `--smuggle` (with `--upkeep`): an ex-smuggler who meets fences too, stows a fence's load in the compartment, and declares only the open hold (`tools/trouble.ts` `Hands.smuggler`). The report's *A living sector* lines.
- Scenes `bar`, `offer` (ex-smuggler at the fence's table), `rumour` (a price followed; the notebook), `salvage` (says so where no wreck is in reach: golden-1), `smuggle`, `almanac`; `SceneUi` may open a panel. The tour's `sector` section (13 shots).
- Numbers (20 seeds, M4b → M5a; M5's totals in TODO's hand-off): v2 0/6/14/0 → 0/5/15/0; v3 two on wages 0/10/9/1 → 0/7/13/0; v4 two 3/14/3/0 → 2/13/5/0; v4 alone 10/8/2/0 → 11/6/3/0; the smuggler 7/10/3/0 (paid off / repossessed / dead / stuck).
- **Gotcha:** no `idea` scene: trust 60 takes several jobs for one contact and a cause for the idea; tried on 12 seeds through the fence's loads, the smuggler was caught first (held) or the fence had no idea to offer. Tests cover the steps.

## 83. The full event set
`M5b · uncommitted · playtest: pending · SPEC 14.1`
- `say()` takes `{slot|n:one:many}` ("1 day", "3 days"); `[...]` optional parts work only in chronicle lines (`tell`), not in `say()`.
- `content/events/sector.ts` (`SECTOR_EVENTS`, an `ev` helper for the defaults), text in `content/text/sectorEvents.ts`: 31 transit, 31 port and arrival, 5 chains (`canOwner`, `ghostTalk`, `rescueThanks`, `stowawayAshore`, `raceOn`). `sim/events.ts` gains conditions `contactHere`, `strangerHere`, `front`, `war`, `trouble`, `wanted`, `hidden`, `formerHere`, `wreckNear`, `founding`, `heard` (with `placeNow`, `contactNear`, `strangerNear`, `formerNear`, `wreckNear` filling the slots `contact`, `stranger`, `former`, `ship`, `system`) and effects `rumour`, `story`, `meet`, `trustHere`, `wreckWord`, `tip`. `tests/events.test.ts` counts the set and witnesses each new condition.
- **Gotcha:** an event that names a cast slot declares it in `given` (the test checks text slots against them); a chain fired later can't count on a slot that the first event's effect has since changed (the transponder's tale doesn't name the ship).

## 84. Open Sky
`M5b · uncommitted · playtest: pending · SPEC 4.4, 4.5, 7.3`
- `Setup.mode` (`openSkySetup`; `isPreset` knows both presets). `debt.ts` `mortgageTerms`, `principalFor` (also the crushing mortgage), no repossession and the `letter.collectors` under Open Sky, no ending on paying off; `creditMortgage` (the payment's core, and Open Sky's collectors' take). `collectors.ts`: the lender's people (`Collector.loan` -1) in its home system from the third miss. The form's Mode line; the lender tab's terms by mode. Bot `--opensky` (its report line).

## 85. The register of captains and its unlocks
`M5b · uncommitted · playtest: pending · SPEC 16.1, 16.2, 16.4`
- `sim/legacy.ts`: `legacyOf` (`LegacyRun`, `LegacyCarry`), `unlocksOf` (on `noGentler` forms), `withRun` (10, newest first, one line a run, unlocks kept); data in `content/legacy.ts` (`UNLOCKS`, `KEPT_RUNS`, `YEARS_LATER`, `REMEMBERED`). `platform/storage.ts` `loadLegacy` / `saveLegacy` (drops the sector if the store is full) / `clearLegacy`. `app.ts` `keepRun` at every ending (the file's words via `ui/ending.ts` `epitaphWords`). `ui/register.ts`: the ledger, the unlocks and their conditions, clearing with a second click.
- New backgrounds `drifter`, `lawyer` (`EDGES.word`), `salvor` (`EDGES.salvage`) in `content/start.ts` (`OPEN_BACKGROUNDS` the four from the start); `Setup.terms.mortgage`, `Setup.trouble.pirates` (`contacts.ts` doubles pirates). The form shows a line only when it is unlocked (a remembered form falls back).

## 86. Starting again
`M5b · uncommitted · playtest: pending · SPEC 16.3, 14.3`
- `legacy.ts` `rollForward`: the run written in (`captain.<ending>`, `died.aboard`, the ship's `changeHands` or `loseShip` 'derelict', `debtSold`), `Sector.remembered`, then `historyYear` 10-30 times and `makePresent`. `app.ts`: Part F's *the same, years later* rolls on synchronously and starts the run with a notice; *a fresh one* puts the register's last five captains on `Setup.tales` (`stories.ts` tells them, `entry` -1 - index). `trust.ts` `meet` reads `remembered` when she flies the old ship.
- Scenes `opensky`; the tour's `legacy` section (Open Sky's terms, a death into the register, the form's Part F, the register, the same sector 16 years later).
- **Gotcha:** a same-sector run's form doesn't regenerate its sector, so its replay won't reproduce (Q54); its save resumes as usual.
