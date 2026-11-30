# Features: Law and trouble (M4a)

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/law.ts` and `content/upkeep.ts` `WOUNDS`; the decisions are SPEC 20's "made while building M4a" block; the as-built spec is [SPEC 13a](../spec/13-law-built.md), 11.8, and 14.4's note. M4b (the scope, patrols, chases, pirates, fights, gear) is next.

## 57. State and tables
`M4a · uncommitted · playtest: pending · SPEC 13.1-13.3, 13.7, 11.5, 14.4, 17.3, 17.5`
- Save schema 10 (older refused). `Sheet.auth` (`p`/`s`/`g` + id) replaces `polity`; `Charge.root`, `sent`. `law`: `held` (a place), `impounded`, `permits` (`Permit`: polity, good, until, quality; 0 real), `registry` (forged quality), `tips`, `inspection` (`Inspection`), `collector` (`Collector`). `ship.compartments`; `Lot.hidden` (a compartment), `Lot.dark` (bought in the back room). `Person.dying`, `treated`. `deaths` (`Death`), `moments`. `Ending.kind` `dead`, `Ending.by`. `Notice.kind` (`arrest`/`impound`) with `auth`, `creditor`, `due`, `lied`, `opened`, `taken`. Tally: `inspections`, `bribes`, `bluffs`, `arrests`, `impounds`, `collectors`, `deaths`, `best`; spent `bribes`, `papers`, `medical`. `Alert.kind` `dying` with `who`. Tasks `stow`, `treat`. Streams `inspect`, `wounds`. `former` keeps `how`, `saved`, `want`.
- Offences gain `bribe` 2, `falseDeclaration` 2, `forgery` 3, `harbouring` 3. Text in `content/text/law.ts`.

## 58. Authorities and charges that travel
`M4a · uncommitted · playtest: pending · SPEC 13.1, 13.3, 13.6`
- `sim/law.ts`: `authoritiesAt` (port; system and government under one), `standingAt` (the worst sheet), `chargeHere` (on the port's sheet), `lawDay` (travel after `max(1, reach)` days: 3+ port→system, 4+ system→government, 4+ government→allies; then lapsing), `fineAt` / `payFines` (each root once; clears every copy), `noticeHere` (wanted in this system), `authRef` for text.
- **Gotcha:** two copies of one charge share `root`; anything that sums across sheets must dedupe by it.

## 59. Papers, compartments, stowing, the cargo gear
`M4a · uncommitted · playtest: pending · SPEC 13.7, 8.10, 8.4, 11.4`
- `sim/papers.ts`: `buyPermit` (the dock office's sheet slip), `forge` / `forgeryOffer` (the back room tab: registry and permits), `fitCompartment` (the yard tab; hours charged), `stowRefused` / `finishStow` (the `stow` task at the tie-downs; the menu there lists what can go in or out), `handled` (the cargo gear wears 0.01 a point a ton: trade, jobs loaded and delivered, stowing; `stowWork` slows with it). The smuggler starts with a grade 1 compartment (`newGame`).

## 60. The inspection at a berth
`M4a · uncommitted · playtest: pending · SPEC 13.4, 13.5, 12.2`
- `sim/inspection.ts`: `inspectAtBerth` (from `arrive`; wanted → `arrest` on contact), `declare` (the `declare` command: goods ticked and an answer: comply, bluff, bribe), `inspectionStep` (before the still check in `step`: two walkers from the lock to the tie-downs, 20 s a stop, back), `lookAt` (open hold, papers, people; a compartment by `findChance`), `finish` (false declaration, the arrest or a clean line, then `port.ts` `berthBusiness`: deliver, `impound`, `collectorsAtBerth`). `lawWaiting` for the tools.
- While a law paper is up only its answer, pause, and speed are taken, but an event's `choose` comes first (an arrival event and a check at once used to deadlock).
- `ui/law.ts`: one overlay for the declaration (ticks, three answers with odds), the notice (arrest or impound), and the collectors; it steps aside while the inspectors walk. `render/scene.ts` `drawInspector`: grey-blue coats, caps, clipboards.

## 61. Impound and collectors
`M4a · uncommitted · playtest: pending · SPEC 7.3, 7.3.1, 13.6`
- `law.ts` `lienHere` / `impound` / `liftImpound` (after `payDebt`, `payLoan`); `course.ts` refuses with `why.impounded`. `sim/collectors.ts`: `collectorsAtBerth`, `answerCollector` (`collector` command: pay, cargo, refuse; `credit.ts` `credit` exported). Notices raise the hall's asks 25% (`crew.ts` `askFor`).

## 62. Wounds and death
`M4a · uncommitted · playtest: pending · SPEC 11.5, 11.8, 12.3, Q29`
- `sim/wounds.ts`: `woundOf`, `woundPenalty` (in `body.ts` `skillOf`), `woundedPercent` (in `walk.ts`), `healPercent` (in `hazards.ts`), `treatRefused` / `treatSpot` / `finishTreat` (the `treat` task), `callDoctor` (`doctor` command), `woundStep` (before the still check: grave → dying with an alert; past the hours → `die`). The person's menu offers treating and the doctor (`ui/targets.ts`).
- **Gotcha:** `walk` returns the whole step to a person who isn't walking; a wounded walker's slowness is in millimetres, not ds (a 1 ds step rounded to nothing and froze them).

## 63. Moments and the epitaph
`M4a · uncommitted · playtest: pending · SPEC 14.4, 4.6`
- `sim/moments.ts` `moment` (first hire, best payday, charges, arrests, impounds, collectors, bribes, hands taken, deaths, adrift). `sim/epitaph.ts` `epitaph(s)`: lines as text keys; `ui/ending.ts` shows them under *From the log*, money as marks; the file stamped DECEASED for a death.

## 64. The bots, scenes, the tour
`M4a · uncommitted · playtest: pending · SPEC 17.6, 17.7`
- `tools/trouble.ts` `answerLaw` (declare all, comply; wait out the inspectors; read notices; pay collectors, else cargo, else refuse) and the `dying` alert (a doctor in port, else the best medic); thin air: a suit first. The bot pays what is due when impounded and waits it out. The report counts endings `sentenced` and `dead`, the runs that met each trouble, and deaths by cause.
- Bot, 20 seeds, before → after (paid off / repossessed / dead / stuck): v2 0 / 18 / - / 2 → 0 / 6 / 13 / 1; v3 two on wages 0 / 20 → 0 / 9 / 11 / 0; v4 two on wages 5 / 15 → 3 / 14 / 3 / 0 (424 → 508 days to clear); v4 alone 15 / 5 → 12 / 6 / 2 / 0 (407 → 438). Inspected at about a third of berths; no arrests; no collectors; impounds 1 / 3 / 11 / 4 runs, all repossessed after. Reports in `renders/bot/`.
- Scenes `inspection`, `search`, `bribe`, `compartment`, `impound`, `death` (tools/scenes.ts); the tour's `law` section; `customs` signs the declaration first. `play.ts` `waitUntil` takes a wait up again after an event breaks it.
- Goldens `3424f214` (helm, 3,519 ticks) / `19066bb9` (autopilot, 3,684), were `b0d60460` / `e5d9fde5`: the new state and the cargo gear's wear at delivery (with both stripped the old hashes come back).
