# 7. Work

## 7.1 Jobs
Jobs are generated from the state of the world: a contract to haul medicine exists because a port is short of it (SPEC 6.2). Each job has a giver, terms, a deadline, a payout, and a penalty.

| Job | What it asks | Where it comes from | Phase |
|---|---|---|---|
| **Haul** | Carry the shipper's cargo to a port by a date. Needs no capital. Part-loads can be stacked. | Jobs board | 1 |
| **Courier** | Something small, far, and urgent | Jobs board, contacts | 1 |
| **Fare** | Carry a passenger: a berth, rations, and a destination (SPEC 7.4) | Bar, jobs board | 1 |
| **Smuggle** | A haul the law objects to at one end or the other | Contacts | 1 (M5; from M4 the captain can run contraband as speculative trade) |
| **Salvage** | Reach a wreck and strip it. Phase 1: an event with checks (SPEC 14.1), paying in parts and goods. Phase 2: a deck plan to board. | Rumours, the chronicle's battle sites | 1 (M5) |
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
- **Other credit:** a loan from a contact at steep interest, collected personally.

## 7.4 Passengers
- **Phase 1:** a fare takes a berth and rations, pays on arrival, and comes with a one-line description that events can read (a nervous clerk, a preacher with a heavy trunk).
- **Phase 2 (M8):** passengers are people on the deck with needs, moods, secrets, and opinions of the crew, built on the crew model (SPEC 12). A design pass comes first.

## 7.5 Reputation
Three separate things, never one number:
- **Legal standing** with each authority (SPEC 13.3).
- **Trust** with each contact (SPEC 7.2).
- **Name as an employer:** what crew say about the captain after they leave. It changes who answers a hiring notice and what they ask (SPEC 12.5).
