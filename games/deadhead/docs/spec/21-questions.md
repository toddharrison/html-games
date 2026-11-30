# 21. Open questions

Each has the option taken for now, so work isn't blocked. Answer one by moving it into the section it changes and adding a row to [20-decisions.md](20-decisions.md). Next number: **Q24**. Answered and removed: Q4, Q16, Q17, Q19.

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
| Q21 | The economy as built loses money for a careful hauler alone: bot v1 (20 seeds) is repossessed in every run, median day 150 (120-600); it earns about 25,000 hauling in that time against 3,000 a month owed, 100 a day of fuel under way, and dock fees, and sits idle in port about half the time for want of a reachable job. Pillar 2.3 wants honest contracts to about break even *after wages*. Which lever: the freight rate (12), the minimum payment (3,000), job sizes and how often they come, fuel's price, a smarter bot? | Built as written and reported, not retuned (SPEC 17.7). The bot's report is in `renders/bot/report.txt` |
| Q22 | Fuel is market stock, so a port can run dry and strand a ship with nothing in the tank (0-5 ports of 23-41 after half a year). Should every port keep fuel for ships (a bunkering reserve), or is being stranded a real risk to plan around (with M3's tow and adrift chain)? | Fuel flows 3x faster than other goods and isn't cut by embargo; the course slip and the refusal keep a ship from leaving short; a ship can still be stuck in a dry port |
| Q23 | SPEC 5.2.6 says the same history model keeps running in play. Built: a monthly step with a curated set of the history's acts; the yearly model's colonies, new works, abandonments, ships built and lost, and wars declared don't happen in play. Run the full yearly step each 1st of month 1 (new places would need markets, lost ports a rule for a ship docked there)? | The curated monthly step only |

