# 7. Work

## 7.1 Jobs
Jobs are generated from the state of the world: a contract to haul medicine exists because a port is short of it (SPEC 6.2). Each job has a giver, terms, a deadline, a payout, and a penalty.

| Job | What it asks | Where it comes from | Phase |
|---|---|---|---|
| **Haul** | Carry the shipper's cargo to a port by a date. Needs no capital. Part-loads can be stacked. | Jobs board | 1 |
| **Courier** | Something small, far, and urgent | Jobs board, contacts | 1 |
| **Fare** | Carry a passenger: a berth, rations, and a destination (SPEC 7.4) | Bar, jobs board | 1 |
| **Smuggle** | A haul the law objects to at one end or the other | Contacts | 1 (M5; from M4 the captain can run contraband as speculative trade) |
| **Salvage** | Reach a wreck and strip it. Phase 1: an event with checks (SPEC 14.1), paying in parts and goods (built M5a: [14a](14-living-built.md)). Phase 2: a deck plan to board. | Rumours, the chronicle's battle sites | 1 (M5) |
| **Bad idea** | A multi-step job from a contact: a lift, a jailbreak, a delivery nobody else would take | Contacts with trust | 1 (M5) |
| **Bounty** | Find someone and bring them in | Offices, contacts | 2 |
| **Escort** | Keep another ship alive along a route | Jobs board | 2 |

- **Speculative trade** is not a job: the captain buys at one market and sells at another on their own money.
- A haul late by up to 3 days pays half; later, or lost, it pays nothing and costs the penalty and standing with the giver.
- When the hold is empty at departure, the course screen says so: *this run is a deadhead.*
- **The first job** is set, not drawn from a board: signed with the papers at the start, to a port chosen for its work, and signed for ashore there (SPEC 4.5.1).

## 7.2 Contacts
Named people at ports, drawn from the living people of note the history left (SPEC 5.2.5), so each has a past, kin, and grudges of their own: fixers, brokers, quartermasters, harbour clerks, fences, forgers, doctors, shipwrights, preachers, rival captains.
- Each has **trust** 0–100 in the captain. It rises with jobs done and favours, and falls with failures and broken deals.
- Trust opens what the contact offers: better-paying and less legal jobs, market reports, forged papers (SPEC 13.7), credit, an introduction to another contact, a quiet word that clears a charge.
- A contact whose trust collapses is **burned**: they stop dealing, and some inform on the captain or send collectors.
- The run starts with one contact, by the captain's background (SPEC 11.4).
- **As built at M5a** (provisional): who they are, trust's numbers, what it opens, their jobs and bad ideas, salvage: [14-living-built.md](14-living-built.md).

## 7.3 Debt
The ship is mortgaged to a lender at the starting port.

| | Free and Clear | Open Sky |
|---|---|---|
| Principal | 100,000 *(tuning)* | 50,000 |
| Interest a month | 1% | 0.5% |
| Minimum payment on the 1st | 3,000 | 1,000 |

- Payments can be made at any lender's office, or wired from any port's dock office for a fee (Q21; 2%, at least 50). Extra goes to the principal.
- **Missed payments** (Free and Clear): the first adds a late fee and a notice. The second puts a lien on the ship: ports in the lender's government impound it on sight until the arrears are paid, and collectors look for it elsewhere (events, and chases from M4). The third is repossession (SPEC 4.6). Catching up clears the count.
- **Open Sky:** the lien and the collectors, never repossession.
- **The lender writes.** Letters wait for the captain at ports, and their tone follows the payment record (SPEC 18.6).
- **Other credit:** a loan from a contact at steep interest, collected personally (built M5a: [14a](14-living-built.md)); new debt from the sector's creditors (7.3.1).

### 7.3.1 New debt (SPEC 20, user 2026-11-30; details provisional)
Every number is *(tuning)*, in `src/content/credit.ts`.
- **The application for an advance** comes when she can't pay for a tow, fuel, rations, or yard work (`shortOfCash`): on the counter in port, by comms adrift (none with dead comms: the tow's fallback stands). It can be asked for at any lender's desk (1,000, 2,500, 5,000). Part A is the applicant as the papers have her (the mortgage, what else she owes, her name with lenders); Part B who in reach will lend the sum (what she is short, rounded up to 100, at least 500), each with its terms, and who won't, struck through. Signed, the money is in hand and what she was short of is bought; put away, she goes without (a passing ship's fuel: what the cash runs to).
- **Creditors are the sector's own:** its living lenders, companies, ruling houses, congregations, and pirate bands based in her system (lenders and bands one lane further too), and a private lender (a merchant or banker of note at home there). Not the mortgage's lender. One offer of each kind, the reputable first, at most four.

| Kind | Rate a month | Months | Most | Put up | Wants | Lends to a name of |
|---|---|---|---|---|---|---|
| Lender | 2% | 6 | 8,000 | a second claim on the ship | nothing | 0 or better, nothing behind |
| Company | 3% | 4 | 6,000 | 15% of every job's pay | a haul of their goods | -15, no lien |
| Ruling house | 2.5% | 6 | 10,000 | a second claim | a packet | -25, no lien |
| Congregation | 1% | 6 | 3,000 | nothing | a passenger | -40 |
| Private lender | 6% | 3 | 4,000 | her own cargo | a packet | anyone |
| Pirate band | 8% | 3 | 6,000 | her own cargo | a load for the back room | anyone |

- The head's character colours the terms (greedy +30% rate, generous −25%, pious −10%; shrewd −20% of the most, cautious −40%, reckless +30%; cruel doubles the late step, honest halves it). The form's **Terms** part: further credit allowed or none; other creditors' rates kind (×0.75), as they come, or hard (×1.5). Her **name with lenders** (−100 to 100, SPEC 7.5) adds 0.05% a month to every rate for each point under 0; none lend past 20,000 owed in all, or twice.
- **Bills on the 1st** beside the mortgage's, from the first 1st at least 10 days off: interest, then the installment (the sum and its simple interest over the months, evenly), the rest with the last. Paid by hand at any lender's desk or by wire, as the mortgage.
- **Falling behind:** what was due at the next 1st is missed: a late fee (10%, at least 50), the rate up a step (lender 1%, company and house 1.5%, congregation 0.5%, private 2%, band 3%), her name −8, a letter. From the second, a job they demand, signed into her contracts at her next berth. At the third, default: FINAL NOTICE, her name −20, and they never lend again. **Collectors (and a creditor's people coming aboard) are M4.** Only the mortgage's lender repossesses.
- **Pledges:** a share of every job's pay goes to the loan as it comes in; her own cargo is held by the harbour office at the next berth against the arrears; a second claim is cheaper credit.
- **Their jobs** go through the job system, their pay against the loan: a favour each month pinned on her next port's board (left there, the rate goes up half a step), or a job demanded when behind. A failed job's penalty is added to the loan.
- Her name: +10 for a loan paid off, −5 for a missed mortgage payment, −10 for a tow she couldn't pay.
- The file closed (SPEC 14.4) counts what she borrowed, repaid, and still owes.
- **Collectors (M4a, provisional; Q32):** a loan in default has its creditor's people at any berth in the creditor's home system while anything is due: pay it and 10% for their trouble, hand over her own cargo at the port's price, or turn them away (they take what cargo and cash they find, and she takes 35 harm and −10 with lenders). A second claim in default impounds her under the creditor's government until what is due is paid (SPEC 13a). Collectors in transit are M4b.

## 7.4 Passengers
- **Phase 1:** a fare takes a berth and rations, pays on arrival, and comes with a one-line description that events can read (a nervous clerk, a preacher with a heavy trunk).
- **Phase 2 (M8):** passengers are people on the deck with needs, moods, secrets, and opinions of the crew, built on the crew model (SPEC 12). A design pass comes first.

## 7.5 Reputation
Three separate things, never one number:
- **Legal standing** with each authority (SPEC 13.3).
- **Trust** with each contact (SPEC 7.2).
- **Name as an employer:** what crew say about the captain after they leave. It changes who answers a hiring notice and what they ask (SPEC 12.5).
