# Features: Law and trouble (M4a, M4b)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/law.ts` and `content/upkeep.ts` `WOUNDS`; the decisions are SPEC 20's "made while building M4a" block; the as-built spec is [SPEC 13a](../spec/13-law-built.md), 11.8, and 14.4's note. M4b's numbers are in `src/content/trouble.ts`, its decisions SPEC 20's "made while building M4b" block, its as-built spec [SPEC 15a](../spec/15-trouble-built.md).

## 57. State and tables
`M4a · ce23b29 · playtest: pending · SPEC 13.1-13.3, 13.7, 11.5, 14.4, 17.3, 17.5`
- Save schema 10 (older refused). `Sheet.auth` (`p`/`s`/`g` + id) replaces `polity`; `Charge.root`, `sent`. `law`: `held` (a place), `impounded`, `permits` (`Permit`: polity, good, until, quality; 0 real), `registry` (forged quality), `tips`, `inspection` (`Inspection`), `collector` (`Collector`). `ship.compartments`; `Lot.hidden` (a compartment), `Lot.dark` (bought in the back room). `Person.dying`, `treated`. `deaths` (`Death`), `moments`. `Ending.kind` `dead`, `Ending.by`. `Notice.kind` (`arrest`/`impound`) with `auth`, `creditor`, `due`, `lied`, `opened`, `taken`. Tally: `inspections`, `bribes`, `bluffs`, `arrests`, `impounds`, `collectors`, `deaths`, `best`; spent `bribes`, `papers`, `medical`. `Alert.kind` `dying` with `who`. Tasks `stow`, `treat`. Streams `inspect`, `wounds`. `former` keeps `how`, `saved`, `want`.
- Offences gain `bribe` 2, `falseDeclaration` 2, `forgery` 3, `harbouring` 3. Text in `content/text/law.ts`.

## 58. Authorities and charges that travel
`M4a · ce23b29 · playtest: pending · SPEC 13.1, 13.3, 13.6`
- `sim/law.ts`: `authoritiesAt` (port; system and government under one), `standingAt` (the worst sheet), `chargeHere` (on the port's sheet), `lawDay` (travel after `max(1, reach)` days: 3+ port→system, 4+ system→government, 4+ government→allies; then lapsing), `fineAt` / `payFines` (each root once; clears every copy), `noticeHere` (wanted in this system), `authRef` for text.
- **Gotcha:** two copies of one charge share `root`; anything that sums across sheets must dedupe by it.

## 59. Papers, compartments, stowing, the cargo gear
`M4a · ce23b29 · playtest: pending · SPEC 13.7, 8.10, 8.4, 11.4`
- `sim/papers.ts`: `buyPermit` (the dock office's sheet slip), `forge` / `forgeryOffer` (the back room tab: registry and permits), `fitCompartment` (the yard tab; hours charged), `stowRefused` / `finishStow` (the `stow` task at the tie-downs; the menu there lists what can go in or out), `handled` (the cargo gear wears 0.01 a point a ton: trade, jobs loaded and delivered, stowing; `stowWork` slows with it). The smuggler starts with a grade 1 compartment (`newGame`).

## 60. The inspection at a berth
`M4a · ce23b29 · playtest: pending · SPEC 13.4, 13.5, 12.2`
- `sim/inspection.ts`: `inspectAtBerth` (from `arrive`: the declaration at every berth under a government, `Inspection.check` rolled then; wanted → `arrest` on contact; `sure` for the tour, the tests, and the first cargo, `firstJob.ts` `firstCargoChecked`), `declare` (the `declare` command: goods ticked and `sign`, or an answer given ahead; not checked, `log.wavedThrough` and done; checked, stage `called`, `log.inspection`, then comply, bluff, bribe on the goods as signed; since 2026-12-02), `inspectionStep` (before the still check in `step`: two walkers from the lock to the tie-downs, 20 s a stop, back), `lookAt` (open hold, papers, people; a compartment by `findChance`), `finish` (false declaration, the arrest or a clean line, then `port.ts` `berthBusiness`: deliver, `impound`, `collectorsAtBerth`). `lawWaiting` for the tools.
- While a law paper is up only its answer, pause, and speed are taken, but an event's `choose` comes first (an arrival event and a check at once used to deadlock).
- `ui/law.ts`: one overlay for the declaration (ticks and *Sign the declaration*; then, if they look, *Let them aboard*, *Talk them out of looking*, *Pass an envelope* with odds; on the first cargo the shipper's pencilled line, `.declare-lesson`, and the button ringed, `firstJob.ts` `customsLesson`), the notice (arrest or impound), and the collectors; it steps aside while the inspectors walk. `render/scene.ts` `drawInspector`: grey-blue coats, caps, clipboards.
- The mail on the declaration (2026-12-04): `ui/law.ts` lists the sacks by where they are for (`declare.*`); `aboard` includes goods hidden in the sacks.

## 61. Impound and collectors
`M4a · ce23b29 · playtest: pending · SPEC 7.3, 7.3.1, 13.6`
- `law.ts` `lienHere` / `impound` / `liftImpound` (after `payDebt`, `payLoan`); `course.ts` refuses with `why.impounded`. `sim/collectors.ts`: `collectorsAtBerth`, `answerCollector` (`collector` command: pay, cargo, refuse; `credit.ts` `credit` exported). Notices raise the hall's asks 25% (`crew.ts` `askFor`).

## 62. Wounds and death
`M4a · ce23b29 · playtest: pending · SPEC 11.5, 11.8, 12.3, Q29`
- `sim/wounds.ts`: `woundOf`, `woundPenalty` (in `body.ts` `skillOf`), `woundedPercent` (in `walk.ts`), `healPercent` (in `hazards.ts`), `treatRefused` / `treatSpot` / `finishTreat` (the `treat` task; since 2026-12-01 it uses a pack of medical stores, and `treatChance` is lower with none: FEATURES 01's supplies entry), `callDoctor` (`doctor` command), `woundStep` (before the still check: grave → dying with an alert; past the hours → `die`). The person's menu offers treating and the doctor (`ui/targets.ts`).
- **Gotcha:** `walk` returns the whole step to a person who isn't walking; a wounded walker's slowness is in millimetres, not ds (a 1 ds step rounded to nothing and froze them).

## 63. Moments and the epitaph
`M4a · ce23b29 · playtest: pending · SPEC 14.4, 4.6`
- `sim/moments.ts` `moment` (first hire, best payday, charges, arrests, impounds, collectors, bribes, hands taken, deaths, adrift). `sim/epitaph.ts` `epitaph(s)`: lines as text keys; `ui/ending.ts` shows them under *From the log*, money as marks; the file stamped DECEASED for a death.

## 64. The bots, scenes, the tour
`M4a · ce23b29 · playtest: pending · SPEC 17.6, 17.7`
- `tools/trouble.ts` `answerLaw` (declare all, comply; wait out the inspectors; read notices; pay collectors, else cargo, else refuse) and the `dying` alert (a doctor in port, else the best medic); thin air: a suit first. The bot pays what is due when impounded and waits it out. The report counts endings `sentenced` and `dead`, the runs that met each trouble, and deaths by cause.
- Bot, 20 seeds, before → after (paid off / repossessed / dead / stuck): v2 0 / 18 / - / 2 → 0 / 6 / 13 / 1; v3 two on wages 0 / 20 → 0 / 9 / 11 / 0; v4 two on wages 5 / 15 → 3 / 14 / 3 / 0 (424 → 508 days to clear); v4 alone 15 / 5 → 12 / 6 / 2 / 0 (407 → 438). Inspected at about a third of berths; no arrests; no collectors; impounds 1 / 3 / 11 / 4 runs, all repossessed after. Reports in `renders/bot/`.
- Scenes `inspection`, `search`, `bribe`, `compartment`, `impound`, `death` (tools/scenes.ts); the tour's `law` section; `customs` signs the declaration first. `play.ts` `waitUntil` takes a wait up again after an event breaks it.
- Goldens `3424f214` (helm, 3,519 ticks) / `19066bb9` (autopilot, 3,684), were `b0d60460` / `e5d9fde5`: the new state and the cargo gear's wear at delivery (with both stripped the old hashes come back).

## 65. State and tables (M4b)
`M4b · 917f7e4 · playtest: pending · SPEC 10.7, 15.1, 11.6, 17.3, 17.5`
- Save schema 11 (older refused). `scope` (`contacts: Contact[]`, `slip`, `next`), `boarding` (`Boarding`), `fight` (`Fight`), `law.escort`; `Flight.hove`, `overburn`; `Person.gear` (`GearItem`); `CrewFile.fled`; `Inspection.auth` (under way); task `dump`, door `quiet`; `Alert.kind` `contact`; tally `contacts`, `patrols`, `pirates`, `chases`, `escapes`, `boarded`, `fights`, `won`, `lost`, `escorted`, spent `gear`, `pirates`. Stream `contacts`. Offences `ran` 3, `arms` 2, `assault` 4, `killing` 5. Commands `contact`, `overburn`, `dump`, `board`, `fight`, `round`, `fightOver`, `gear`; `collector` takes `fight`.
- Numbers in `content/trouble.ts` (`SEEN`, `SPEED`, `COMES`, `CHASE`, `BOARD`, `FIGHT`, `GEAR`, `OUTFITTER`); text in `content/text/trouble.ts`. `{slot|cap}` in the text table raises a name's first letter ("The Bone Tally hails").

## 66. Contacts and the scope
`M4b · 917f7e4 · playtest: pending · SPEC 10.7, 9.3, 8.3`
- `sim/contacts.ts`: `whereNow` (the system she is crossing), `rollContacts` each hour (patrols, pirates from a living band's haven, collectors, hunters, traders; one trouble at a time), `sightRange` (class × sensors' performance; the console's watch ×2 +10%/Piloting; dead, 15 km), made out at half, `contactStep` (closing in exact metres from time on the scope), the report (`scope.slip`, `answerContact`: carry on, burn hard, turn back, heave to; the helm for all but carrying on), late contacts as an alert.
- `ui/trouble.ts` the contact report; `ui/hud.ts` the scope (a face and a row each) and the alerts at the top of the right-hand panel; `alert.contact`.

## 67. The chase, running, alongside
`M4b · 917f7e4 · playtest: pending · SPEC 10.7, 13.4, 13.5`
- Within 5 km the hail and action pace; the helm's Piloting each minute, the overburn (`setOverburn`, the engine board's menu), dumping at the cargo hatch (`papers.ts` `dumpWork`/`finishDump`, the hatch's menu; pirates stop for half their want); escapes by patience, range, or a port's approach; running from a hailed patrol (`ran`).
- Alongside: a patrol's inspection under way (`inspection.ts` `inspectInTransit`: the M4a declaration on the system's sheet), `boarding.ts` (pirates, collectors, hunters, the law: pay, cargo, bluff, surrender, fight; `takeIn` brings her to the government's port, `arriveTakenIn` arrests her there). Arms against the carry rule found at any inspection: charged and taken.
- Heave to (2026-12-04): `ui/hud.ts` `.scope-acts` on the contact line, *Heave to* / *Make way* (`scope.heaveTo`, `scope.makeWay`, `scope.hove`). The patrol's cutter and its party at the lock are drawn by `render/berth.ts` and `scene.ts`. The scope's ping is scheduled on a steady beat (`platform/sound.ts`).

## 68. Text fights
`M4b · 917f7e4 · playtest: pending · SPEC 15.1, 11.4, 12.2`
- `sim/fights.ts`: `startFight` (sides from who is present; `noFiringOnLaw` refuses the law, and crosses the line when she fights it), `chooseSides`, `fightOdds` (shown on the buttons), `fightRound` (press, hold, fall back, talk, run; wounds through `harm`, a vest 30 lighter; nerve; hands break at 35% − loyalty ÷ 4 × `EDGES.nerve`, the soldier's 50), `fightOver` (won, lost, terms, ran; assault 4 at the first blow against the law, killing 5). `fightAt` for collectors at the berth and events (`{k: 'fight'}`: *thugs on the ramp*).
- `ui/trouble.ts` the demand at the lock (who speaks, and the chronicle's cause behind the band) and the fight's paper (ticks for the sides, the lines, the odds).

## 69. Gear
`M4b · 917f7e4 · playtest: pending · SPEC 11.6, 13.2`
- `sim/gear.ts`: `gearBonus` (+10/+20%: Fighting in fights, Mechanics in `repairChance`, Medicine in `treatChance` away from the cot, Talking in bluffs, bribes, haggling, events, a fight's talk), `wearsVest`, `outfitter` (size 2+, quality 2 at 4+, arms by the carry rule), `buyGear`, `give`, `armsAgainst`/`takeArms`. Events take `{k: 'gear'}` (*a bundle in oilcloth*, from the second trip).
- `ui/port.ts` the Outfitter tab (who it is for, the table, what each carries).

## 70. Crew in hazards; sound
`M4b · 917f7e4 · playtest: pending · SPEC 9.4, 8.8, 18.5`
- `sim/orders.ts`: a fire comes before a fault for everyone's initiative; `hazardStep`: thin air (under 40%, no suit) or a fire they aren't fighting (or are, hurt) sends a hand to the nearest room with 60% air and nothing burning, and, out, the last one shuts the door they came by (`log.shutBehind`); their post in a bad room waits.
- `sim/hearing.ts` `ping` (the nearest contact) and `shots` (a fight); `platform/sound.ts` a blip and irregular cracks on the one `dice()`.

## 71. M4a's flaws, fixed
`M4b · 917f7e4 · playtest: pending · SPEC 13.4, 14.4, 6.6`
- The inspectors are drawn bigger in a harbour-blue coat with a white cap and a clipboard, on a yellow ring (`render/scene.ts`, `palette.ts`); the tour's shot is taken with them looking at the hold.
- The epitaph's first line tells the life (the background, the year she was taken on, the days kept), not the death again; the file's dates mid-sentence are `{date|low}` ("On day 2").
- The dock office says *plenty* for a stock of 1,000 units or more, else the number with separators. A depot's stock is genuine: Vala Tanks keeps about a month of a big fuel works' output (2,452 t, 24,518 units), as SPEC 6.2's targets say.

## 72. The bots, scenes, the tour (M4b)
`M4b · 917f7e4 · playtest: pending · SPEC 17.6, 17.7`
- `tools/trouble.ts`: `answerReport` (run at a hard burn from pirates, collectors, or hunters she can outrun; else carry on), the chase (patrols, collectors, hunters: heave to; pirates: run if she can, else heave to), boarding (pirates paid if the cash runs to it and the hold is worth more, else cargo; collectors paid, else cargo, else a bluff; hunters and the law, quietly), fights (talk at 60%+, press when the odds are hers, else run at 50%+ or hold). Bots leave the oilcloth bundle (its first choice). The report counts contacts, patrols, pirates, chases, escapes, boardings, fights, being taken in, and paid to pirates.
- Bot, 20 seeds, before → after (paid off / repossessed / dead / stuck): v2 0 / 6 / 13 / 1 → 0 / 6 / 14 / 0; v3 two on wages 0 / 9 / 11 / 0 → 0 / 10 / 9 / 1; v4 two on wages 3 / 14 / 3 / 0 → the same (508 → 455 days to clear); v4 alone 12 / 6 / 2 / 0 → 10 / 8 / 2 / 0 (438 → 433). Every run met patrols (about 8 a run for v2/v3, 30 for v4), 18-20 of 20 were stopped in a chase; pirates in 6, 6, 6, 7 runs (the seeds near a band: 8, 11, 27, 45 boardings), which ended v2 2 repossessed 4 dead, v3 4 / 2, v4 two 6 repossessed, v4 alone 3 cleared 4 repossessed; no escapes, no fights; taken in once each for v4 (a shipper's haul banned by the patrol's government). Nothing retuned that the spec gives; M4b's own rates were set down from first tries (pirates 6 → 2% a day, a third → a quarter of her cash) so the bots' reports stay meaningful.
- Scenes `contact`, `chase`, `pirates`, `fight` (an ex-soldier, on the form), `gear` (the Outfitter tab), `flee`; the pirates' two need a band within a lane of the start (seed `pirate-89`), and say so elsewhere. The tour's `trouble` section (`PIRATE_SEED`, default `pirate-1`).
- Goldens `993bb0c7` (helm, 3,519 ticks) / `bf252e3a` (autopilot, 3,684), were `3424f214` / `19066bb9`: only the new state (the scope, boarding, fight, escort, the `contacts` stream, gear, tallies, the flight's two flags, the schema); stripped of it the old hashes come back. No contacts on the first trip.
