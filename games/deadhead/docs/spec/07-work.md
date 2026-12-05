# 7. Work

## 7.1 Jobs
Jobs are generated from the state of the world: a contract to haul medicine exists because a port is short of it (SPEC 6.2). Each job has a giver, terms, a deadline, a payout, and a penalty.

| Job | What it asks | Where it comes from | Phase |
|---|---|---|---|
| **Haul** | Carry the shipper's cargo to a port by a date. Needs no capital. Part-loads can be stacked. | Jobs board | 1 |
| **Courier** | Something small, far, and urgent | Jobs board, contacts | 1 |
| **Mail** | The sector's letters, in sacks, to a port; or a mail contract's regular run (7.6) | The post office, the postmaster | 1 (M5+) |
| **Fare** | Carry a passenger: a berth, rations, and a destination (SPEC 7.4) | Bar, jobs board | 1 |
| **Smuggle** | A haul the law objects to at one end or the other | Contacts | 1 (M5; from M4 the captain can run contraband as speculative trade) |
| **Salvage** | Reach a wreck and strip it. Phase 1: an event with checks (SPEC 14.1), paying in parts and goods (built M5a: [14a](14-living-built.md)). Phase 2: a deck plan to board. | Rumours, the chronicle's battle sites | 1 (M5) |
| **Bad idea** | A multi-step job from a contact: a lift, a jailbreak, a delivery nobody else would take | Contacts with trust | 1 (M5) |
| **Bounty** | Find someone and bring them in | Offices, contacts | 2 |
| **Escort** | Keep another ship alive along a route | Jobs board | 2 |

- **Speculative trade** is not a job: the captain buys at one market and sells at another on their own money.
- A haul late by up to 3 days pays half; later, or lost, it pays nothing and costs the penalty and standing with the giver.
- When the hold is empty at departure, the course screen says so: *this run is a deadhead.*
- **The delivery receipt** (user, 2026-12-02): every job settled (handed over, late, or never delivered, the mail too) is a line on the consignee's receipt, one paper a berth: what was handed over, from where, for whom, what it paid (or paid against a loan), any penalty, and the totals. It stops the clock and waits to be signed; signed, it goes into the shoebox (SPEC 18.6) for the accounts. Work the law objects to (a smuggled load, a bad idea) is a scrap in pencil instead (user): no heading, no names, nothing to sign, a line a job (*5 t liquor, as agreed. 1,080, counted.*); she pockets it, and it goes into the shoebox with the rest. The money changes hands as each job is settled; the paper is how she sees it.
- **Every contract is its slip** (2026-12-04, the user's playtest): a job taken off the board is unpinned and kept in a clip on the desk, the newest on top, the one due soonest on its face (SPEC 18.6).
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
Separate things, never one number:
- **Legal standing** with each authority (SPEC 13.3).
- **Trust** with each contact (SPEC 7.2).
- **Name with the post** (M5+): one per government, from the mail she carries (7.6).
- **Name as an employer:** what crew say about the captain after they leave. It changes who answers a hiring notice and what they ask (SPEC 12.5).

## 7.6 The mail (the user, 2026-12-01: "one of the things we should also be able to haul is mail"; M5+, details provisional)
Letters go by whatever ship is going their way, and the hauler is how the sector talks. The user chose board jobs and contracts, and all four ties: the news, her own letters, smuggling in sacks, and mail events. Every number is *(tuning)*, in `src/content/mail.ts`.
- **Mail is posted by the sector's own ties.** Each day every living port of size 2+ posts sacks for other ports in reach (a sack a quarter ton). How much goes from A to B follows its causes: both places' people, the government between them (the same government ×3; allied ×2, cordial ×1, cold ×½, hostile ×¼; at war none crosses, but a port on a front posts its soldiers' mail home to its own capital ×2), a charted lane between their systems ×1.5, and the route's days against it. Mail waits in the post office's pigeonholes; what other ships would have carried (a share each day, and the postmark held to three times the route's days) goes without her. As built: a free port's tie is cordial; the front is the market's (an open war's goal or blockade, a fresh battle); the offices open with ten days' mail.
- **The post office** is a counter of its own, a tab in the port's papers after the job board: pigeonholes by destination, each with its sacks and its oldest postmark. She takes a pigeonhole's sacks (some or all, to her hold's room) and is paid on delivery by the sack and the route's days (less a ton than freight, but nearly every port has some). The postmark sets a deadline (the route's days and slack): late mail pays half and costs her name with the post; mail lost or seized pays nothing and costs more. No cash penalty: the post is patient and long-memoried.
- **Mail contracts:** a size 3+ post office's postmaster offers a run between this port and one other with steady mail: a retainer on the 1st for each month she carried that pair's mail both ways, besides the sacks' pay. A month missed brings a letter; two, the contract is ended and her name with that post falls. At most two contracts at once. As built: the postmaster offers the two steadiest pairs; a contract signed fewer than 20 days before the 1st has that month waived; the retainer is shared out like a job's pay; giving a run up costs her name a little (as a late delivery).
- **Her name with the post**, one per government (*the post of {polity}*, or a free port's own post office), −100 to 100: up with mail on time, down with late, lost, seized, or opened mail. Under 0 the postmaster offers no contract; under −50 the counter gives her no sacks.
- **The mail carries the news.** A port hears a political event when traffic would bring it (5.8's delay, as built) or when she docks with mail posted where it was already heard, whichever is first. She can arrive ahead of the news: the dock office's news board has it, and the log says she brought it. As built: mail is posted within 20 days by route (the job board's reach), since every other system is 14 days and more off; she beats traffic by burning harder than cruise, or with news that broke after it left.
- **Her own letters travel as mail** (SPEC 18.6): the lender's, a creditor's, a former hand's postcard are posted where the writer is, reach a post office when traffic could have brought them (or the day she brings that port's mail), and wait there until she docks; picked up at the dock office, as before. As built: the lender writes from its base, a creditor from its own, a postmaster from the office; the creditor's terms are handed over at signing; a letter with no route takes a month; post is collected at docking and each day in port.
- **Smuggling in the sacks.** With mail aboard, the back room (and a contact with a smuggling job) will slip a ton or less of a banned good into the sacks, for a fee off the price. A government that respects the seal (its kind and strictness) passes sealed mail at an inspection; any other opens a sack at a roll. Found: tampering with the mail (severity 4) besides the good's own charge, and her name with that post goes to −100. As built (Q57): federations, leagues, communes, and congregations at strictness 3 or under keep the seal; elsewhere a sack is opened at 15% + 10% a point of the inspection's thoroughness; the fee is a fifth of what the good cost (at least 50); livestock won't go in a sack; a contact's smuggling job can't use the sacks yet.
- **Mail events:** a sack splits in the hold; a letter for someone aboard; a parcel without a stamp; a hand who wants to read the mail (a `keepsWord` hand objects); a love letter going the wrong way; the dead-letter office's bundle; a wanted notice that came by her own sacks.
- **Drawn:** canvas sacks banded in their post's colour on the hold's bays (with the cargo, 8.2); the post office's pigeonholes. The hold's room counts the sacks. As built: the sacks stand after the cargo, in the chart's government colours; the hold's hover counts them; her runs, sacks, and names with the posts are a page of the notebook (not a paper of their own).
