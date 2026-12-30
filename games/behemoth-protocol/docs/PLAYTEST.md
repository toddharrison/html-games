# Playtest queue

Built but not yet seen by the user, newest first. Read this file only when the user playtests or asks what's waiting.
- **Approving one:** set its entry in `docs/features/` to `playtest: approved`, then delete it here.
- **Adding one:** when a feature still needs the user's eyes, put an entry at the top: its name, the commit, the FEATURES/SPEC pointers, the practice URLs to try, and the questions to answer.
- To be sure a unit is in a battle, use `spawn=` (put on screen ahead at the start, e.g. `spawn=siegeTank:1`). `mix=` only sets the odds of what the battle buys, and a costly unit (a siege tank, threat 4) may never fit a wave's budget.
- Practice URLs that name a place on a map (a column, "17 s in") may have moved when terrain generation changed (it changed in `7c7bb67` and again in `118c014`).

