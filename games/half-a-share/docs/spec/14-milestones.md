# 14. Milestones

M0 first is the user's call (Q21); the rest is *provisional*. Each ends with the user playing it. The first is small on purpose: whether following a party with the light in your hand is fun decides the rest.

| M | Name | What it adds | Done when |
|---|---|---|---|
| M0 | Hold the light | The workspace on the shared core; **`@html-games/light`** (SPEC 13.8) with its WebGL layer, and the turn clock in `core/platform`; one placeholder level (a mine gallery and a cave); one fixed party of three (blade, shield, wick) walking to a goal and back; the hireling following, carrying, holding and hooding a flame; light and true darkness; turns, running, and the switch; *follow* and click-to-walk; a few orders (light, follow, wait, closer with the light); flame as a resource (fuel in the pack, lives burning down, light left behind); the draw by distance and strength; **the light drawn properly** (shadows, glow round corners, reflections; SPEC 12.1, 13.7) with one chamber of formations to show it off; one shy and one drawn creature; the fight rule; death and the end of an expedition; the bot | A ten-minute descent plays in the browser, the same seed and commands replay to the same hash, the light looks as SPEC 12.1 asks, and the user has played it |
| M1 | The party | Minds, tempers, nerve, opinions; locals and strangers; the full set of orders and answers; deciding the way, turning back, splitting, leaving people; loot handed over and counted; payday at a table | A party behaves like people in the bot's report and in play |
| M2 | The Deep | The history of SPEC 8.1 generated, the levels, damps, creatures by ecology, traps and loot with owners; what lasts and the shift | The Deep makes sense on a look at whole maps, with no artificial tells |
| M3 | The town | The board and its slips, the chit, the chandler, the fence, payday, the hirelings' table; careers (a hireling's next expedition, retirement, guides); the world save | An expedition plays end to end in about 30 minutes |
| M4 | Passing word | The Companion and its voice, margins, the house copy, rumour at the table, marks and soot names, the cant, the dead's copies, hedge knacks | A second hireling in a world knows things the first one learned, by each way SPEC 11 gives |
| M5 | The bottom | The old works, magic things, other parties met below, taking up arms, the world's end and the next edition | A world can be finished |
| M6 | Finish | Sound, polish, tuning from playtests, the site's notice off | The user says it's ready |

## 14.1 How work is tracked
As the other games do: [TODO.md](../TODO.md) is a checklist with hand-off notes kept current after every task; a milestone's checklist is written before its code; FEATURES.md and MAP.md start with M0.
