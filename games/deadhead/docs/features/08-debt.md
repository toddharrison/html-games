# Features: New debt

Part of [FEATURES.md](../FEATURES.md). Rules: SPEC 19.3. Numbers *(tuning)* are in `src/content/credit.ts`; the decisions behind them are SPEC 20's "made while building new debt" block. The design is SPEC 20's "new debt" block (user) and SPEC 7.3.1.

## 51. State, creditors, terms
`new debt · uncommitted · playtest: pending · SPEC 7.3, 7.5, 17.3, 17.5`
- Save schema 9. `GameState.credit`: `loans` (each a `Loan`: the offer's terms, `owed`, `due`, `first`/`billed`/`bills`, `missed`, `paid`, `favourDue`, `demandDue`, `refusedJobs`, `closed`, `collect`), `form` (the `LoanForm` out, or null), `name` (her name with lenders, -100 to 100), `burned`. `Setup.terms` (`credit` on/off, `rates` kind/usual/hard). `Job.loan`, `Job.demanded` (absent on other jobs). `adrift.offered`. Tally: `loans`, `borrowed`, `spent.credit`. Stream `credit`.
- `sim/credit.ts` `creditorsNear`: the sector's living concerns (lender, company, house, congregation, band; the mortgage's lender left out) based in her system, lenders and bands one lane further too, and a private lender (a merchant or banker of note at home there, nobody's head). Each kind's terms in `CREDITORS` (rate, months, the most, pledge, favour, the name they ask, what they mind, the late step), coloured by the head's first trait in `CHARACTER`, the form's rates option, and her name (+5 bp a point under 0). `wontLend` says why not (burned, already lent, her name, a payment behind, a lien, wanted here, too much owed, not that much). One offer of each kind, the reputable first, at most 4; a refusal per kind.

## 52. The application for an advance
`new debt · uncommitted · playtest: pending · SPEC 7.3, 8.7, 18.6`
- `shortOfCash(s, reason, amount, then)` (money.ts) calls `applyFor`: unless the form's Terms say no further credit, a form is out already, or (adrift) comms are dead, the form comes (the counter in port, comms adrift) and it says no for now; the caller's M3 fallback stands. `applyCommand` takes a command refused only because the form came (it changed the state, so it is recorded and replays).
- While it is out every command but `borrow`, `declineLoan`, `pause`, `speed` is refused. `borrow` opens the loan, puts the money in hand (`money.ts` `borrowed`: a receipt, the tally), posts a copy of the terms, and does `then`: the fuel or rations (`buySupply`), the yard job (`yardWork`), the passing ship's fuel (`buyPassingFuel`). `declineLoan`: nothing bought, except the passing ship's fuel as far as the cash goes.
- The tow: `callTow` with a fee over the cash brings the form by comms (once a tow, `adrift.offered`); signed, the fee is paid at the berth; put away or never come (dead comms, the passing ship's line taken with comms dead), `settleTow`'s fallback takes the cash and her own cargo and costs her name with lenders (−10).
- At a lender's desk: `apply` (1,000 / 2,500 / 5,000), reason `desk`. Nobody in reach lends: the form shows only who declined.
- `ui/loan.ts`: the form as paper over the deck (Part A the applicant, Part B each offer's terms, pledge, favour, the head's character, *Sign with them*; who declined struck through; *Put it away unsigned*).

## 53. Bills, falling behind, paying by hand
`new debt · uncommitted · playtest: pending · SPEC 7.3, 13, 18.6`
- `creditPayday` on the 1st beside the mortgage's: from the loan's first bill (the next 1st, or the one after if under 10 days off), interest on what is owed, the installment (`(sum × (1 + rate × months)) / months`, up to 10) due, the whole rest at the last; a letter. Due unpaid at the next 1st is missed: 10% late fee (at least 50), the rate up by the kind's late step, her name −8, a letter; from the second a job demanded (§54); at the third, default: `collect` set, the creditor burned (never lends again), her name −20, FINAL NOTICE. **Collectors are M4: the seam is `collect`** (comment in `missedPayment`). Only the mortgage's lender repossesses.
- `payLoan` (command `payLoan`) at any lender's desk or by wire with the mortgage's fee; due first; paid off: closed, her name +10, a letter. A missed mortgage payment costs her name −5 too.
- Pledges: `share` takes 15% of every ordinary job's pay toward the loan (`shareToLoans` in `settle`); `cargo`: behind, her own goods are held at the next berth against the arrears at the port's price (`takePledge`); `ship` (a second claim): the cheapest rate, nothing more yet.
- Letters (debt.ts `postLetter`): in port they are brought at once (`log.postHere`), the mortgage's too; under way they wait for the next port as before.
- The lender's page: *Other creditors* (each loan's line, pledge, default, *Pay what is due* / *Pay 500* / *Pay it off*), her name, *Ask for an advance* at a desk; letters with every sum in marks. The HUD's payday counts new debts' dues; the supplies panel *Owed elsewhere*.

## 54. The creditor's jobs
`new debt · uncommitted · playtest: pending · SPEC 7.1, 7.3`
- `creditArrival` at each berth (after the board): a favour due each month (lenders want none; a company a haul of their goods, a house a packet, a congregation a passenger, a private lender a packet, a band a load for the back room) is pinned on the board as their slip; left there at cast-off (`refuseFavours`) the rate goes up by half the late step and a letter says so. A job demanded (two behind) is signed into her contracts at the berth (their goods loaded for a haul), not asked.
- `creditorJob`: to the creditor's base if it is a port in a job's reach, else another port (on `credit`); a haul of their own goods (not the market's: `takeRefused`/`takeJob` skip the stock for a `loan` job), a backroom load of a good banned at the far end (paid double), a fare (`fare.noQuestions`), else a packet. Settled (`settle` → `loanJobSettled`): the pay goes against the loan, any more in cash; a penalty is added to it and her name falls.

## 55. The form's Terms, the file, fixes
`new debt · uncommitted · playtest: pending · SPEC 4.5, 14.4, 18.2, 18.4`
- The application form gains **Part C. Terms** (Help is Part D): *Further credit* (allowed / none) and *Other creditors' rates* (as they come / kind ×0.75 / hard ×1.5). Off the usual, the run is custom (`isPreset`); `withHelp` fills both in for an older form.
- The file closed: *Borrowed besides: N marks in K loans; repaid R; still owing O.*
- M3's flaws: `say` reads `{slot|low}` (lowers the first letter), used where a fixture's or a room's name sits mid-sentence (tells, faults, finds, fire, vacuum, vents, *Open to the engine room below*). The `fire` scene answers the adrift slip (wait) so the flames show. The top bar's voyage line gives way first (`flex: 1 1 0`, ellipsis) and a break ends the first row after *In development*, so it never wraps at 1366 px.

## 56. The bots, scenes, the tour
`new debt · uncommitted · playtest: pending · SPEC 17.6, 17.7`
- Every bot: the form signed with the lowest rate (`tools/trouble.ts` `answerForm`, also the scenes' player); an advance asked for only when stuck (fuel or rations to leave that the cash won't buy; a part she can't make way or land without that only a yard can fix); what loans want paid before the mortgage's extra, then cash above the reserve paid down dearest first. The report's *New debt* line: runs that borrowed and how they ended.
- Scenes `loan` (300 marks left after paying the mortgage down at the start, the first fault shut down from the helm, the tow called: the form by comms) and `letter` (signed, towed in, time passed past two 1sts unpaid: the late letter on the lender's page). The tour's `debt` section: the form, signed, the lender's page and the letter, the desk's form, the dock office short of cash.
- Bot numbers (20 seeds): see SPEC 20's block and the hand-off.
