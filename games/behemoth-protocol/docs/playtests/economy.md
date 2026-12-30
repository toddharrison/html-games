# The economy: what playtests and the bots' runs have shown so far

Notes and results for the open task "Playtest and tune the economy" ([TODO.md](../TODO.md), M3; it closes M2), moved here from the TODO on Dec 22, 2026 as written. `npm run playtest`, the autopilot bench, and the weapon lab (FEATURES §1) give the numbers. Nothing here was acted on.

**The task is closed (the user, Dec 29, 2026, going through the TODO, asked whether the economy feels right in his own runs: "feels right, close it"), and M2 with it.** What follows is the record as it stood; its open questions (which bot style to read balance from, whether the lost drives are the bot or the game, whether the split front armor reads as a choice) are closed with it and reopen on his word.

- Heavy refits (Nov 24): nothing was rebalanced for the twin turret, the titan cannon, the four-bay trailer, the swarm pod's reload, or the gentler overload curve; prices and masses are first guesses (SPEC §16 Q42). A twin turret shows in only 7–17% of depots
- Load: outboard treads make a stock Behemoth slightly *faster* (underloaded at 280/420 t); a full trailer is just over capacity (288/280 t); a full Gen 3 refit overloads a Class II (~296/280 t)
- Risk: a cook-off is a late death spiral (raise the magazine's hit weights if munitions builds should feel riskier); rear hits are rare (~0.3 a battle, SPEC §16 Q13); canister as the main gun's only load is a gamble (§16 Q11); a revive leaves the hull at 30% treads among the besiegers (`revive.fraction`); does the split front armor read as a choice?
- Power: the auxiliary generator and the drones' drain (2/s) barely mattered before energy weapons; check both with them
- Difficulty: the levels' numbers are the user's, from play (Easy is the autopilot playtests' Normal; Normal is halfway to Hard; FEATURES §9 "Difficulty"). From the same playtests: the autopilot loses 18% of battles and half its treads with no defenders at all, and a fresh stock Class II's repair bill (255) takes three quarters of what a Hard battle pays (346)
- Playtest tools: the bots (approved by the user, Dec 13) spend at depots and whole runs are measured headless (`npm run bench -- --runs N --style all`). A standard Class II spends 1,249 salvage a run: 603 on repairs, 207 on guns, 307 on upgrades (Dec 13)
- What the bots' whole runs show (Dec 13; Normal, 3 sectors, 24 runs a hull and style; runs that lived to the end / battles won a run; nothing acted on): cautious: Class II 5 / 5.6, Lance 0 / 3.8, Strider 4 / 5.5, Skimmer 0 / 1.3, Dreadnought 10 / 6.5, Carrier 5 / 5.3; standard: 1 / 4.1, 0 / 3.1, 0 / 3.7, 0 / 1.2, 9 / 5.8, 2 / 4.1; aggressive: 0 / 2.5, 0 / 2.1, 0 / 2.7, 0 / 1.2, 4 / 4.9, 0 / 3.1. Nearly every lost run ends with the drive gone; the Lance and the Dreadnought also lose some to the reactor. The Skimmer and the Lance don't leave sector 1 under any style; the Skimmer is destroyed in 6–7 of 12 single battles (the rams left are mostly unavoidable: fortress gaps of 32 against its 36 width, one-tile streets); the Lance and Strider die in train battles; the Strider's legs go to flank and rear fire (0.7 armor, 25 hp a leg); the Dreadnought can't reach the extraction inside the battle bench's 120 s. Whether the drive loss is the bot or the game needs the user's own play of the hulls
- Which style to read balance from is open: cautious outlasts standard over a run, standard extracts most in single battles (of 72, random fits / stock: cautious 27 / 30, standard 36 / 40, aggressive 31 / 35)
- Late depots are short of actions, not salvage: a bot that spends every action still ends a long run with salvage banked (means: cautious Class II 792, cautious Dreadnought 1,936, standard Dreadnought 1,245), most actions going on repairs area by area
- Fords and wide hulls: the Dreadnought and the Carrier wade 30 to 67 units of deep water a battle on a bot (a ford is narrower than they are); the cautious Class II and Carrier 40 and 51
- Salvage and ammo: encounter kill salvage is ~20% below the old spawner (§16 Q22); missiles are ~4× more plentiful per rearm since ammo counts shots; terrain costs 10–25 tread HP a battle (§16 Q16)
- Threat: the siege tank is rare at sector 1 (§16 Q30); most field batteries die before their second volley (§16 Q29); hovercraft die on open ground before a pass lands
- Feel: the hull's ~41° turn; smoke volume, the tread pod's white flash, heat rates (`HEAT_PER_SHOT`); thin ice is a ford in practice

## Hard, Very hard, and Impossible on the autopilot (Dec 27, 2026)

Measured as the Impossible difficulty was built (SPEC §3 "Difficulty", §15 "Impossible (Dec 27)", §16 Q106). Forty seeded three-sector runs a difficulty (seeds 1 to 40, each its seed's Directive), a stock Class II on the autopilot's standard style, by the run bench's own loop (`~/.claude/projects/-Users-todd-Projects-html-games/behemoth-impossible/out/measure.mjs`, its table in `out/table.md`). Two other builders were changing battles in the same tree at the time (trenches dug by posts, the armor's grade), so these are numbers of the tree as it stood that hour. Nothing was tuned to them.

| | Hard | Very hard | Impossible |
|---|---|---|---|
| Runs won / failed / destroyed | 0 / 0 / 40 | 0 / 0 / 40 | 0 / 0 / 40 |
| Mean sector reached | 1.30 | 1.13 | 1.07 |
| Runs reaching sector 3 | 4 | 0 | 0 |
| Battles won a run | 2.83 | 1.98 | 1.70 |
| Battles won of fought, sectors 1, 2, 3 | 95 of 127, 16 of 20, 2 of 6 | 74 of 109, 5 of 10, none | 68 of 105, 0 of 3, none |
| Armor lost in a battle won | 31% | 32% | 37% |
| Treads lost in a battle won | 35% | 37% | 37% |
| Mean battle won | 112 s | 110 s | 110 s |
| Mean sector-1 threat | 8.37 | 9.41 | 10.81 |

The autopilot completed no run on any of the three, so it cannot say how hard Impossible is for a player who has beaten Very hard. Each step up shortens its runs. In the battles it does win, Impossible costs a little more armor and the same treads and time, so the extra threat shows as fewer battles survived, not as harder wins.
