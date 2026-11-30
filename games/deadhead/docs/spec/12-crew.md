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

- A **talk** with the captain reveals a hidden part and raises loyalty.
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
- Terms can be haggled (Talking). The captain's name as an employer (SPEC 7.5) changes who turns up and what they ask.
- Crew need a berth each; passengers use berths too.
- **References:** candidates carry letters from past captains, which may be honest, generous, or written to be rid of someone. The captain writes one (honest, generous, or damning) for anyone who leaves, and it follows them both.
- **Firing** is done in port. Where and how matters: paid up and at a decent port is clean; in arrears or at a backwater is remembered, by them and by the crew who watched.
- Crew **quit** in port, saying why. Former crew stay in the sector: hireable again, or a source of rumours about the captain, or worse.

## 12.6 Banter
Crew talk on the deck in speech bubbles and in the log. A line is data: a situation (a quiet watch, a fault, a meal, arriving somewhere, a cargo of geese), who may say it (by trait, skill, mood, bond), and the text with slots. Lines are picked on the `banter` stream and never change the sim. Banter is where most of the comedy lives (pillar 2.7) and is also how the player learns what the crew notice (SPEC 9.6). Starter set: about 150 lines by M2, growing with each milestone.
