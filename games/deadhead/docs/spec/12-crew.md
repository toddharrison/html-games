# 12. Crew

Crew share skills, checks, wounds, fatigue, and gear with the captain (SPEC 11). This section is what makes them people (pillar 2.4).

## 12.1 Generation
Crew are generated on the `crew` stream from the sector: a name from a naming culture, an age, a home port, and the parts below. Every part is data in `src/content/`, so adding a trait or a past is adding a row.

## 12.2 Personality
| Part | How many | What it does | Starter set |
|---|---|---|---|
| **Skills** | 1–2 strong, the rest low | SPEC 11.1 | |
| **Temperament** | 2–3 traits | Changes behaviour (initiative, refusals, spending, risk), mood triggers, and which banter and events they appear in | About 24: dutiful, lazy, proud, superstitious, tight-fisted, generous, talkative, sullen, reckless, cautious, devout, cynical, sentimental, vain, honest, light-fingered, hot-tempered, steady, curious, homesick, drinker, gambler, neat, slovenly |
| **Lines** | 0–2 | Jobs or orders they refuse, or take badly | About 8: won't carry people as cargo, won't fire on the law, won't run narcotics, won't abandon a crewmate, won't work for a named government, won't steal from the poor, won't break their word, won't touch livestock |
| **Past** | 1 | A hook tied to real chronicle entries and living people of note (SPEC 5.2.5): the actual war, the actual wreck, the actual creditor. Hidden at hiring; surfaces through talk and events | About 12 templates: veteran of a named war, deserter, wanted by a named authority, owes a named contact, ex-officer of the law, runaway heir, struck-off doctor, left a congregation, survived a named wreck, informer, twin of someone infamous, was a captain once |
| **Want** | 1 | What they're saving or staying for: a sum, a place, a person, a ship of their own. Decides how they like to be paid and when they leave content | About 10 |
| **Bonds** | Grow in play | Liking or friction with specific crewmates, from shared watches, events, and clashing traits | |

Traits must change what happens (pillar 2.4): each trait is read by at least two systems or events.

## 12.3 Mood, loyalty, and bonds
- **Mood** (0–100) is how they feel this week. It moves quickly: pay on time, food (a cook, fresh rations), sleep, shore leave, danger, crowding, jobs near their lines, friction and friends aboard, their own traits.
- **Loyalty** (0–100) is what they think of the captain. It moves slowly: time aboard, wages paid, the captain's time (SPEC 10.3), promises kept, being stood up for, progress toward their want; and the reverse.

| | Loyal | Not |
|---|---|---|
| **Good mood** | Works well, takes initiative, forgives a late wage | Works well while it suits them; leaves for a better offer |
| **Bad mood** | Grumbles, argues, stays | Slacks, drinks, quits at the next port; at the worst, steals, informs, or leads others out |

- A **talk** with the captain raises loyalty and, when they are ready, reveals a hidden part. **Opening up takes time** (the user, 2026-12-05: "a limit to how fast i can chat up crew members ... after we've chatted they need to spend time to get more comfortable to open up more"): nobody says much in their first days aboard, and after each thing told they need longer before the next. The talk is the listening: it is seen going on, and the slip that follows says what was said (12.7).
- **Friction** between two crew starts arguments (incidents, SPEC 9.5) and can force a choice between them. **Friends** steady each other, and leave together.
- **Meals show it:** who sits with whom and who eats alone is the crew's bonds and friction, drawn on the deck.
- A death aboard hits everyone's mood and those bonded hardest.

## 12.4 Pay
Each hire is on one of two terms, settled at hiring:
- **Wage:** marks a month, due on payday. Asking wage is about 300 + 150 × the sum of their two best skills *(tuning)*.
- **Share:** a percentage (about 4–12%) of every job's payout and every trade's profit, paid as it comes in.

Who prefers which follows their want and temperament. A share costs nothing in a lean month and a lot on a big score.
- **Payday is done by hand:** a pay packet for each person on the mess table. When there isn't enough, the player chooses who is paid and who waits, and everyone sees the choice.
- **Unpaid wages** become arrears. Each missed payday costs mood and loyalty, more for the tight-fisted, less for the loyal.
- A crew member can be asked to defer, switch terms, or take a raise; each is a Talking check coloured by loyalty.

## 12.5 Hiring and firing
- **Hiring** is at a port's bar: 1–6 candidates by port size, drawn from who would plausibly be there. The player sees a name, a look, rough skills ("good with engines"), one trait, and their asking terms. The rest is learned aboard.
- **Each candidate is a CV, drawn as their papers** (SPEC 18.6): a worn spacer's service book, opened on the table.
  - **The page:** a portrait drawn in code from their look, their name, age and birthplace, and the ships they have served on with years and berths. These are real ships and captains from the chronicle where they can be.
  - **Their skills, in their own words:** "good with engines", never numbers.
  - **The terms they ask:** wage or share.
  - **The reference letters** clipped inside, each in its writer's hand.
  - **What it leaves out:** a past (SPEC 12.1) may show as a gap in the dates or a struck-out line, never as a label.
  - **Hiring:** the captain signs the book's next line. The same book is their record aboard, and the captain's letter goes into it when they leave.
- Terms can be haggled (Talking). The captain's name as an employer (SPEC 7.5) changes who turns up and what they ask.
- Crew need a berth each; passengers use berths too.
- **References:** candidates carry letters from past captains, which may be honest, generous, or written to be rid of someone. The captain writes one (honest, generous, or damning) for anyone who leaves, and it follows them both.
- **Firing** is done in port. Where and how matters: paid up and at a decent port is clean; in arrears or at a backwater is remembered, by them and by the crew who watched.
- Crew **quit** in port, saying why. Former crew stay in the sector: hireable again, or a source of rumours about the captain, or worse.

## 12.6 Banter
A bubble wraps to show the whole line, never cut short (2026-12-04).
Crew talk on the deck in speech bubbles and in the log. A line is data: a situation (a quiet watch, a fault, a meal, arriving somewhere, a cargo of geese), who may say it (by trait, skill, mood, bond), and the text with slots. Lines are picked on the `banter` stream and never change the sim. Banter is where most of the comedy lives (pillar 2.7) and is also how the player learns what the crew notice (SPEC 9.6). Starter set: about 150 lines by M2, growing with each milestone.

## 12.7 As built at M2 (provisional, SPEC 20 2026-11-30)
Numbers are *(tuning)*; data in `content/crew.ts`, words in `content/text/crew.ts`.
- **A hand** is drawn on `crew` at a port: two in three born there, the rest anywhere settled; named in the birthplace's tongue; age 19-58; a trade (mechanic, pilot, cook, medic, deckhand, purser's mate) gives one skill 2-4 (rarely 5), half have a second at 2-3, the rest 0-1. 2-3 traits that don't clash; 0-2 lines; one past and one want; a look for the portrait.
- **A past** names real things: a war and a side (veteran, deserter), a living government (wanted, ex-law, informer), a lender's living head (owes), a house (heir, who carries its name), a plague (struck-off doctor), a congregation, a ship lost in the last 40 years (wreck), a band's living head (twin, same family name), a ship that changed hands (ex-captain). The book shows deserter, wanted, heir, congregation as a gap of 2-4 years; ex-law, doctor, informer, ex-captain as a struck line.
- **The book:** 1-4 lines back from this year, 1-6 years each, on ships of note working then (with their captain then) three times in four, else a hauler the chronicle never named; a veteran's last line is a rating on a cutter of the side's navy. 1-2 letters from the last captains: honest (reads by what they were like), generous, or to be rid of them (glowing, "far away").
- **Asks:** wage 300 + 150 × the two best skills, plus traits' `ask` (proud, vain +15%; generous −10%), plus 3% for every 10 points the captain's name is below 0 (less above); share = the two best skills + 3, 4-12%. The terms they don't prefer cost 20% more. Haggling: Talking at difficulty 2, once a book; a pass takes 15% off.
- **The hall:** the port's size ± 1 books (1-6), one more or fewer for a name of +20 or −20; made at docking and every 3 days in port; former hands put ashore there without a grudge come first.
- **Signing on** gives a berth (the Dray's five bunk and bed spots besides the captain's), a post by best skill (helm, engine board, stove, cot, console; a fighter at the cargo hatch), a person of note in the sector and an entry, and the book's next line. Mood starts 55-70, loyalty 35-50.
- **Signing off** in port: what's owed is paid if the cash runs to it; clean is paid up at a port of size 3+ (name +1), else −6 and the crew who watched lose loyalty (4, friends 8, and friends' mood 10). A damning letter for a hand who wasn't bad costs the name 3. Quitting costs it 3; leaving content gains 3. The former hand is kept (40 at most) at that port, with a grudge if it wasn't clean or the letter was damning.
- **Wages** fall due on the 1st, part of a month for a new hand. Still owed at the next 1st: a missed payday, mood −15 and loyalty −8 (more by `unpaid`: tight-fisted +8, generous −3; halved for the loyal). Paid on time: loyalty +2. Paying one while others wait: mood −6 to each who waits. Shares come out of every job's pay and every sale's profit over cost (the back room's too).
- **Mood** each day moves a third of the way to: 60 + traits' `mood` + ashore 4 (+ `shore`: drinker 8, gambler 6) or a hot meal in the last day 8 (+ `meals`) or cold rations −4; tired −10; wages missed −12; berths full −5; friends +5 and friction −5 (two each at most); a want in sight +6. **Loyalty** +1 a month aboard (+ `loyalty`), payday ±, a talk +5, a raise +8. **Bonds** each day: −2 if temperaments clash, +1 if they share a trait, +1 for a watch stood together under way. Friends 30+, friction −30 or worse.
- **Leaving:** mood 20 or less without loyalty (under 60), or two paydays missed without loyalty, or a want met (unless 80+ loyal): they go at the next port, saying why; friends at 50+ who aren't loyal go with them. A line crossed: mood −15, loyalty −6, said aloud, and if loyalty is under 40 they go.
- **Lines read now:** narcotics and livestock (a haul, a purchase, the back room), a named government (a job to or from its ports), keeping their word (a job failed), not abandoning a crewmate (a friend signed off); the poor in an event choice. People as cargo and firing on the law wait for M4.
- **Talks** sit at the mess table for 30 s of action (the calendar stands still in port, but the talk takes its time); **once a day with each hand, in port or under way** (2026-12-05; in port it was as often as she liked). From the asking until they get up the top bar says *Going to sit down with …*, then *Talking with …*, and the two at the table show the sit's progress. **The sit is the listening**: when it is done the slip says, in the past tense, what they told her (the next hidden part: second and third traits, lines, want, past; `sim/talk.ts` `reveal`), or that they aren't ready to say more (`talk.notYet`), and its first choice is *Leave it there* (loyalty +5). **When they are ready** (`readyToTell`, `TALK` *(tuning)*): 2 days aboard before anything; then 3, 5, 8, and 12 days after the first, second, third, and later thing told (`CrewFile.opened`); a third sooner at loyalty 70. The slip's other choices: ask them to wait (Talking 2, ±2% a 10 points of loyalty from 50), switch terms (the same), a raise (10% or a point of share, loyalty +8, mood +5). Planned in the watch bill, a talk is quiet: the same telling and loyalty, logged.
- **Banter:** 150 lines in 12 situations (quiet watch, tired, fault, repaired, arrive, depart, deadhead, a cargo, payday, unpaid, signed on, a hot meal); a quiet line maybe every 3 h of lapse (35%); the speaker by `talk` (talkative 250%, sullen 30%), their own trait's or trade's line two times in three. Bubbles last 200 ticks.
