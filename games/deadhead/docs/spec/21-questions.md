# 21. Open questions

Each has the option taken for now, so work isn't blocked. Answer one by moving it into the section it changes and adding a row to [20-decisions.md](20-decisions.md). Next number: **Q27**. Answered and removed: Q4, Q16, Q17, Q19, Q21, Q22, Q23.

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
| Q18 | The sweep's scale against SPEC 5.2.7: polities over a history run 3-10 (median 6) against 8-15; chronicle entries 1,100-2,000 (median 1,520) against 1,500-4,000; people, ships, and governments are in range. Raise the churn of polities and the depth of entries? | Built as is, not retuned (FEATURES §13). User 2026-11-30: keep for now; discuss at playtest |
| Q20 | In-system trips are 0.5-6 days (SPEC 5.1), so the first flight can run a day or more (13 h on golden-1, up to 6 days) where M0's was 6 h. Keep, or start next to a port a few hours off? | Keep the real distances; the lapse makes it about a minute at 1 h/s. User 2026-11-30: keep for now, travel time is skipped in general; discuss at playtest |
| Q24 | Some starts are poor at any freight rate: bot v2 is repossessed by day 120-240 on a few seeds (`bot-4`, `bot-12`, `bot-16` at 24 a ton-day) where the hauls within reach are few or fuel is dear near the lender's port. Should the start be chosen where there is work, or stay luck of the draw? | Luck of the draw; judged again at M2 with crew wages (SPEC 20, the Q21 retune). For the first trip, answered by the first job (SPEC 4.5.1: a port with work in reach, and the start needs one); after it, still luck of the draw |
| Q25 | Pillar 2.3 wants honest work to about cover costs *after wages*. Bot v3 (20 seeds, 1,800 days, paid off / repossessed): alone 14 / 6 (paid off in a median 361 days); one hand on a wage 10 / 10 (463); two on wages 9 / 11 (326); two on shares 9 / 11 (455); three on wages 8 / 12 (417). Two hands on wages cost about 19.8k a run. A crew's help (the helm round the clock, the engine board watched, repairs and checks) doesn't yet pay for itself on honest hauls at 24 a ton-day. Raise freight again, cheapen wages (SPEC 12.4's 300 + 150 × skills), make crew worth more (faster turnarounds, better checks, events they solve), or leave crew a cost that only risk repays? | Built as written, not retuned (SPEC 20, 2026-11-30 M2); judge at playtest |
| Q26 | The first job pays a set 1,500 on top of its freight (1,980-3,900, median 2,460, against the first bill of 3,000), and it lifts the bots (v2 clears in a median 306 days, was 361; v3 with two hands 11 / 9, was 9 / 11). Is that the right size of start, or should the fee be smaller so the first bill still bites? | Built at 1,500 (SPEC 20, the first job); judge at playtest |
