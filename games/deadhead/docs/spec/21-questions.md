# 21. Open questions

Each has the option taken for now, so work isn't blocked. Answer one by moving it into the section it changes and adding a row to [20-decisions.md](20-decisions.md). Next number: **Q21**. Answered and removed: Q4.

| Q | Question | Taken for now |
|---|---|---|
| Q1 | Is "Deadhead" or "Don't Be a Deadhead" already a game's title in a way that would confuse? | Use it; check before the in-development notice comes off (M5) |
| Q2 | Do worlds move on orbits, so distances change with the date? | No: fixed distances (SPEC 5.1) |
| Q3 | Music: when, and what kind? | None in phase 1; ambient sound only (SPEC 18.5) |
| Q5 | Touch and small screens? | Desktop only, but every action has a click (SPEC 18.3) |
| Q6 | Export or share a save? | No; a seed can be shared |
| Q7 | Can the captain own a second ship? | No: one ship |
| Q8 | Bonds between crew and the captain beyond loyalty (friendship, romance)? | Not in phase 1 |
| Q9 | Ship combat's details: gun types, ranges, damage, ammunition, armour | SPEC 15.2 is a frame; a design pass before M6 |
| Q10 | Deck fights' details: cover, ranges, crew AI, morale | SPEC 15.3 is a frame; a design pass before M7 |
| Q11 | Passengers as people: needs, secrets, how they differ from crew | A design pass before M8 (SPEC 7.4) |
| Q12 | Names the spec proposes: "marks" for money; Whippet, Dray, and Bullock for the classes | Use them until the user edits them |
| Q13 | When does the in-development notice come off? | At M5, when phase 1 is whole (SPEC 19.1) |
| Q14 | Art: drawn in code only, or with drawn assets? | In code only in phase 1 (SPEC 18.1) |
| Q15 | How long should a Free and Clear run take? | Aim for 3–5 hours; set the mortgage from the bot's report and a playtest (SPEC 7.3) |
| Q16 | Action pace is real time at 1x (SPEC 4.3), so any work an incident asks for costs the player real minutes. How long should incident work be, or should work in action pace run faster than the clock? | M0's repair is 2 game minutes and an unfixed fault shuts the drive down after 5; playtest, then set them (FEATURES §9) |
| Q17 | In port the clock moves only when time is spent (SPEC 4.3), but walking the deck in port needs action pace. Does action pace run in port, and is its time charged? | M0: action pace runs in port as in flight; lapse is refused in port. Settle with the port screens (M1b) |
| Q18 | The sweep's scale against SPEC 5.2.7: polities over a history run 3-10 (median 6) against 8-15; chronicle entries 1,100-2,000 (median 1,520) against 1,500-4,000; people, ships, and governments are in range. Raise the churn of polities and the depth of entries? | Built as is, not retuned (FEATURES §13) |
| Q19 | Generation takes about 20 ms, not up to 20 s. Is a paced 9-second watch with a skip right, or should the history be deeper until it takes its time? | Paced 9 s with a skip (FEATURES §15) |
| Q20 | In-system trips are 0.5-6 days (SPEC 5.1), so the first flight can run a day or more (13 h on golden-1, up to 6 days) where M0's was 6 h. Keep, or start next to a port a few hours off? | Keep the real distances; the lapse makes it about a minute at 1 h/s |
