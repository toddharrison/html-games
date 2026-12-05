# 13. Law

> **Built early, in M1b's follow-up (2026-11-30, SPEC 20):** sheets per government (the government tier only: no port or system sheets, so charges don't travel, and allies don't share them); charges of severity 1–3 from the back room and customs (SPEC 6.8); standing by the sum; lapsing (13.3); a **customs check on arrival**, the stand-in for 13.4 below: at a port under a government, a chance of 5% + 10% a point of strictness + 10% a point of standing, kept to 5–95%, certain once she is wanted, *(tuning)*, that finds every banned ton in the hold (hers or a shipper's) with no search roll; and the penalties of 13.6 (an unpaid fine **holds her at the berth**; the cell's days pass at once when its notice is read, the calendar and payday turning as they go; the sentence ends the run with its own closed file). A banned good under 5 t is "small" (severity 2), 5 t or more "a load" (3); a licensed good dealt without the duty is severity 1. The sheet is a slip in the dock office, where the fines are paid. **M4a (2026-11-30) built** the port and system tiers and charges that travel, the declaration, inspections on the deck at a berth, bluffs, bribes, permits, forgeries, compartments, notices, crew charges, and the impound for a lien: as built in [13-law-built.md](13-law-built.md). **M4b (2026-11-30) built** patrols and the inspection in transit, running (a chase, a 3 either way), being taken in, resisting arrest (assault 4, killing 5), and unlicensed arms (2): as built in [15-trouble-built.md](15-trouble-built.md).

## 13.1 Authorities
Three tiers, each keeping its own **sheet** on the captain and ship:

| Tier | Covers | Example |
|---|---|---|
| **Port** | One port | A harbour office, a station's wardens |
| **System** | One system's space and ports under one government | A patrol squadron, a marshal's office |
| **Government** | Every system it holds | Its courts and navy |

Unaligned ports have only a port authority; a haven has none. A company charter's authorities are company security.

## 13.2 Laws
Each government's law table (SPEC 5.3) says, for its space: which goods are legal, licensed (a permit and a tariff), or banned; how personal arms may be carried; whether ship guns are free, need a permit, or are forbidden. A port may add a local rule or two from its own history. Laws change with politics (SPEC 5.5).

## 13.3 Charges and standing
A sheet is a list of **charges**: an offence, a date, a severity 1–5, and whether it is open.

| Severity | Offences |
|---|---|
| 1 | Unpaid fees, paperwork wrong, a licensed good without the permit, gaming where it is against the law (7.7) |
| 2 | Banned goods (small), unlicensed arms, a failed bribe |
| 3 | Banned goods (a load), forged papers, running from an inspection, harbouring a wanted person, trading with the enemy in wartime (SPEC 5.9) |
| 4 | Assault on an officer, a jailbreak, smuggling people |
| 5 | Killing an officer, piracy |

**Standing** with an authority is the sum of its open charges:

| Sum | Standing | What it means |
|---|---|---|
| 0 | Clean | Routine checks |
| 1–3 | Flagged | Inspected more often and harder |
| 4–7 | Wanted | Arrested on contact |
| 8+ | Hunted | A bounty is posted; hunters come looking |

- **Charges travel upward.** A port charge of severity 3+ reaches its system authority after the government's reach in days; a system charge of 4+ reaches the government; allied governments share charges of 4+. Nothing travels to an unaligned port.
- **Charges are cleared** by paying the fine, serving the sentence, a contact's word (SPEC 7.2), an amnesty (SPEC 5.5), or time: a charge of severity 1–2 lapses after 180 days if the standing is below wanted *(tuning)*.
- A wanted or hunted captain is on **notices** at ports in that authority's reach (SPEC 18.6); people who have seen one react.
- A crew member's past can carry charges of their own; having them aboard is "harbouring" where they're wanted.

## 13.4 Inspections
Happen on arrival at a port, at a beacon, or when a patrol stops the ship in transit (SPEC 10.7). The chance follows the government's strictness and the captain's standing.
1. **Papers:** registry, permits, and the **declaration**: a customs form on which the player ticks what is aboard. It is checked against the visible cargo. What is left off the form is what is being smuggled, and a false declaration found out adds a severity 2 charge to whatever the goods earn.
2. **Search:** each hidden compartment is found with chance 30% + 15% × (thoroughness − concealment), within 5–95%. Thoroughness (0–5) is strictness, plus standing, plus any tip-off. Concealment is the compartment's grade, +1 for a successful distraction (Talking), +1 for a hold nobody wants to search (livestock).
3. **People:** crew and passengers are checked against the sheets.

In transit, the minutes before a patrol comes alongside are played on the deck: cargo is moved into compartments or dumped at minutes per ton. Inspectors come aboard as figures who walk the ship.

## 13.5 Answers
| Answer | How | If it fails |
|---|---|---|
| Comply | Let it happen | Whatever they find |
| Bluff | Talking, against strictness | A harder search |
| Bribe | Talking and marks, against corruption | A severity 2 charge and a harder search |
| Run | In transit only: a chase (SPEC 10.7) | A severity 3 charge either way; caught means arrest |
| Fight | SPEC 15 | Severity 4–5 |

## 13.6 Penalties
Decided at arrest from the sum of open charges on that sheet *(all tuning)*:

| Sum | Penalty |
|---|---|
| Up to 5 | A fine of 200 × severity² per charge, and banned cargo seized. Unpaid, the ship is impounded |
| 6–11 | The fine, plus 10 days in a cell per point. Time passes: wages, arrears, and the mortgage keep running; crew may leave; the ship is impounded at a daily fee |
| 12+, or any proven severity 5 | A long sentence: the run ends (SPEC 4.6) |

A crew member can be arrested in the captain's place for what is theirs alone.

## 13.7 Papers and hiding places
- **Registry:** the ship's identity and flag: which government it is registered with, which decides whose shipping it counts as in a war (SPEC 5.9). A forged one hides a lien or a sheet until it is seen through.
- **Permits:** bought at an office, per government, per licensed good or for arms.
- **Forgeries** of either come from contacts, with a quality 1–3 checked against strictness at every inspection.
- **Hidden compartments** are fitted at yards (SPEC 8.10): a size in tons and a grade 1–3.
- **Ship guns** (phase 2) follow the law table; concealed mounts are found like compartments.
