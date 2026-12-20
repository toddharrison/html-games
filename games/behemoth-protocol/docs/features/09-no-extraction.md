# 9. Run loop and saves: No extraction, the endless run

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## No extraction
`M3` · `5db8ed2` · `playtest: pending` · SPEC §3.2, §15 "No extraction (Dec 15)", §16 Q65

The user (Dec 15, 2026): an endless mode that starts easy and ramps up forever on one map, its score the distance plus the kills plus a bonus for the final blast's kills, one best kept apart from the top runs; supply lines, a fourth entry in the Directive list, locked behind a deed. Built in three parts the same day (the sim, the setup, the play).

**What the player gets.** With *Scrap merchant* earned (500 enemies destroyed in all), the run setup's list has a fourth line, `4  No extraction - Drive until the machine is stopped.` Chosen, the Difficulty and Sectors rows dim and can't be reached; the Hull row works as ever. Enter rolls straight out on the chosen hull's stock loadout and a fresh seed, asking nothing and leaving a saved Directive run alone. The battle is one field without end on one biome and one weather drawn from the seed. It opens with *No extraction* over *A supply line every 500 m* on the banner. A **supply line** crosses the field every 500 m: a band in the HUD's glow (two rules and a dashed line, not the extraction line's hazard stripes) with `Supply line N` over its left end. The next one ahead and the last one crossed are drawn. Crossing one (at any speed, while the hull can move) rearms the hull, gives every working part 35% of its full integrity back, refills a repair drone bay's patching pool, raises the threat a step, draws the next stretch's doctrine, and starts the alert clock over. The banner says what it gave and what is ahead (`Supply line 3` / `Rearmed, 4 parts repaired` / `Ahead: long guns`), over the radio and a clank. The HUD's right column reads `No extraction` and the biome, then `Kills N` (`Salvage N` since Dec 19, below), `Distance N m`, and `Line N in N m`. Only the reactor's detonation ends it (a hit, a last stand, or the self-destruct key). The death message's last line is `Run over at 2,345 m, 4 supply lines crossed`. Enter shows the endless summary, Enter again the title, where the saved Directive run is still offered and the **Endless best** line sits under the top runs.

**The score** was the distance in whole metres + 5 m a kill + 50 m more for each kill the final blast makes; since Dec 19 it is the distance + the salvage banked at 0.75 m a point + 50 m a blast kill, kills scoring nothing of their own (§9 "No extraction scores salvage", below). One best is kept (`behemoth-protocol/endless`), only when strictly beaten, and only by a run that was real at every moment (rolled out from the title, no bot, no dev switch, no URL that reshapes the battle, as `countsAsReal` says). Erasing the service record deletes it with the scores. An endless run never touches the run save, the top runs, or `endRun`/`recordRun`/`recordScore`. It is not saved: closing the page ends it with no score. R before the blast retries on the same seed (in a real run as in practice).

**The service record** counts a real endless run as a real run's: its kills by kind, the detonation (best blast, Parting gift), and `endlessEnded` (a run, never a complete one). A sighting identifies only once the ramp has reached Normal's opening threat (`IDENTIFY_THREAT`, 6.475, from the second supply line on). Nothing can be won in it (no battle, objective, sector, or Directive). Details in §9 "The service record".

### The sim (the field, the ramp, supply lines, the score)
- `src/sim/endless.ts` holds every rule: `endlessWorldOptions(seed, hull, frameWidth, fieldRows, over?)` (`over`: `behemoth`, `biome`, `condition`, `startLine`; it doesn't take `discovered`, so a caller spreads that onto the result), `endlessThreat(line)` (Easy's opening threat, 7 × 0.85 = 5.95, + 0.5 a line, no cap), `endlessDoctrine(seed, line)` (combined arms first, then a weighted draw each line), `planStretch` (the battle's own `planDefenders` over a 500 m stretch, so no line falls inside a post), `createEndless`, `stepSupplyLine` (called by `stepWorld` after the extraction check), `endlessDistance(w)` (floored metres from `START_X`, a start line's included), `endlessScore`, `endlessLineX`.
- `World.endless: { line, nextX, startLine, doctrine } | null`; `World.threat`, `mix`, and `encounter.waveScale` are the current stretch's. `World.exitX` is `Infinity` and `extractedAt` stays null. `sim/encounter.ts` is unchanged.
- Event `supplyLine { line, x, rearmed, repaired, threat, doctrine }` (`line` counted from the run's start; `rearmed` counts weapons, bunkers, and a refilled drone pool).
- **Rearm:** every munitions weapon and ammo bunker to full, as an event's rearm does, and a repair drone bay's pool back to its full patch (the play packet's addition: the pool is "a battle's" and an endless run is one battle). Drones lost aren't replaced; the capacitor and a hunter bay's magazines aren't ammo. **Repair:** every part above zero gets 0.35 of its *full* integrity back, capped (core parts, armor zones, mounts, add-ons, deck bays, a trailer in tow); a part at zero stays at zero. **The clock:** the wave count and countdown go back to the start (next wave is wave 1 in 30 s); units already on the field stay.
- **A start at line n** (`over.startLine`, `?endless=n`): the hull starts on that line's ground with its threat, doctrine, and distance.

### The setup (the title)
- `content/directives.ts` `NO_EXTRACTION` (name, brief, orders; not in `DIRECTIVES`). `TitleScene`: `NO_EXTRACTION_ENTRY` (3), `SETUP_ENTRIES` (4, the Hull row's focus), `endlessSummary(hull)` (the line under the rows), `setupCursor`, `setupHint(focus, endless)` (with No extraction chosen the Hull row's key line is `Left/Right - change    Up - Directives`), `scoreList(scores, best)` (the Endless best line). The lock, the cursor, and the abandon question (now asked only when a Directive rolls out over a saved run) are in §9 "The service record" and §9 "Run length and the run setup".
- `scenes/flow.ts`: `RunContext.endless?: { real }`, `startEndless(scene, hull, seed)` (`persist: false`, the run's opening node entered so the battle scene can draw it; the run's Directive, difficulty, and map mean nothing). `scenes/recordHooks.ts`: `realFor(ctx)` (an endless run is real when rolled out from the title though it never persists), `BattleRecord(seed, difficulty, { endless: true })`.
- `save/endless.ts`: `EndlessBest`, `loadEndlessBest`, `offerEndlessBest` (returns `{ beaten, previous }`), `ENDLESS_KEY`, `ENDLESS_VERSION` 1. A broken or unknown file reads as none.

### The play (the battle, the summary)
- `scenes/TopDownBattleScene.ts`: an endless context makes the world with `endlessWorldOptions` (the run's hull as it starts; a practice URL's `?biome=`, `?condition=`, and `?endless=N`); `drawSupplyLines`/`placeSupplyLines` (two marks moved as lines are crossed, at depth 1.5 like the extraction line; the label at the field's left edge, where the hull doesn't cover it as it crosses); the `supplyLine` banner; `counted` (false from the first frame that doesn't count, so a run that was practice for a moment can't set the best); `endEndless()` at the detonation (once; the summary reuses it). No objective banner, no par.
- `scenes/endless.ts` (no Phaser): `supplyLineCall(ev)` (`Nothing needed`, `Rearmed, nothing to repair`, `2 parts repaired, racks already full`), `endlessRunLine(w)`, `EndlessSummary`, `endEndless(run, w, counts, storage?, date?)` (offers the best if it counts, else reads it and leaves it alone), `grouped(n)` (`5,818`).
- `scenes/SummaryScene.ts`: `EndlessSummaryData { endless, shot, earned? }` beside `SummaryData`; the same frame and verdict (`Reactor detonated`, `<callsign> is lost N m out`). Left column: hull and the mode's brief, ground, weather, distance, supply lines (`11, from line 8` for a later start), kills, time, seed. Middle: the score's three parts (`Kills 330 x 5  1,650 m`, `Blast kills 14 x 50  700 m`; the kills row is `Salvage 2,310 x 0.75  1,732 m` since Dec 19, below), the score, then `New endless best` over `Old best`, or `Endless best` over `Not beaten`, or, for a run that didn't count, the best dimmed over `Practice run: not kept`; then the final blast. The still on the right is captioned `Detonation at N m`. The commendations earned go under the left column.
- `render/hud.ts` `endlessTally(w)`; `dev/console.ts`'s status line (`2,340 m  line 4, next in 160 m`); `audio/cues.ts` `supplyLine` (radio, clank).

### Practice and the dev console
- `?endless` / `?endless=N` (`endlessFromUrl`): a practice endless run, from supply line N, on the URL's hull, biome, weather, and seed; ignores the lock, never counts for the best or the record. `?summary=endless` previews the summary (a Class II at 5,818 m with a new best). Both are in the mission builder (Start: *No extraction, from supply line*; the summary picker). §1 "Practice URL parameters".
- Dev console: in an endless battle *Extract now* is hidden and **Next supply line** (`devSupplyLine`) is shown: the next line comes to the hull and is crossed at once, and what lies ahead is laid again from there. The status line shows the distance and the lines.
- Text audit: `battle endless` (the opening, a line crossed, the longest supply line call, the death message), `battle endless far full hull` (line 400, thunderstorm, wasteland, every mount), `summary endless` (a new best, the first best, short of it, practice, with and without the still, every commendation), `summary endless bot`; the title's stages are the setup packet's.
- `npm run bench -- --endless [--count N] [--hull ID] [--seconds S] [--line N]` (`src/dev/endlessBench.ts`): §1 "Autopilot bench".

### Tuning
`ENDLESS` in `src/content/tuning.ts` (every number provisional, §16 Q65):

| key | value | what |
| --- | --- | --- |
| `lineSpacing` | 5000 | world units between supply lines (500 m) |
| `unitsPerMetre` | 10 | world units to a metre |
| `threatStep` | 0.5 | threat added at each line, no cap |
| `repair` | 0.35 | share of full integrity each working part gets back at a line |
| `salvage` | 0.75 | metres a point of salvage banked is worth (Dec 19, below; it replaced `kill`, 5 m a kill) |
| `blastKill` | 50 | metres a final-blast kill is worth |

### Numbers
The sim packet's bench (Dec 15, 2026; 6 runs a hull, stock fits, the standard bot, to the detonation; before the drone pool was refilled at a line, which only the Carrier's and a drone-bay fit's numbers could feel):

| hull | distance (mean m) | best | lines | kills | blast kills | score | best | ended: reactor / last stand |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Class II | 5818 | 7460 | 10.8 | 330 | 14.0 | 8168 | 10615 | 0 / 6 |
| Lance | 1604 | 3384 | 2.3 | 69 | 7.5 | 2321 | 4959 | 1 / 5 |
| Strider | 5817 | 6977 | 10.8 | 321 | 10.5 | 7947 | 9302 | 0 / 6 |
| Skimmer | 1846 | 3788 | 3.2 | 86 | 8.7 | 2708 | 5018 | 0 / 6 |
| Dreadnought | 8761 | 11764 | 17.0 | 661 | 10.2 | 12572 | 17224 | 4 / 2 |
| Carrier | 5164 | 6494 | 9.7 | 282 | 12.5 | 7196 | 9029 | 0 / 6 |

A typical Class II score is 71% distance, 20% kills, 9% the blast. Nothing was tuned toward these. On a long god-mode drive the sim's live counts (chunks, enemies, posts, rounds, fires) stay flat from stretch to stretch (`tests/sim/endless.test.ts`), and so do the battle scene's display objects and textures (the play packet's bot drive, Dec 15).

### Tests
`tests/sim/endless.test.ts`, `tests/dev/endlessBench.test.ts` (the sim); `tests/render/titleSetup.test.ts`, `tests/save/endless.test.ts`, `tests/dev/recordHooks.test.ts` "an endless battle" (the setup); `tests/dev/endlessEnd.test.ts` (the end: the best offered once and only when counted, the summary's numbers, the banner's and death line's words, the Hull row's key line, the drone pool refilled), `tests/render/hudReadout.test.ts` `endlessTally`, `tests/audio/cues.test.ts`, `tests/dev/params.test.ts` (`?endless`, `?summary=endless`).

- **Gotcha:** `World.exitX` is `Infinity` in an endless world: anything that does arithmetic on it must branch on `w.endless` first (the HUD, the console's status line, and the battle scene's par and exit line do).
- **Gotcha:** an endless battle's `ctx.persist` is false, so anything deciding whether it counts must use `realFor(ctx)`, never `persist`, and the best needs `counted` too.
- **Gotcha:** the opening stretch is fought without the units kept out of a run's opening battle (`notFirst`: sappers); from line 1 they come as the doctrine buys them.
- **Gotcha:** posts are laid a whole stretch ahead; don't lay them at the crossing (a wide frame can see past a stretch's first post).
- **Gotcha:** `devSupplyLine` moves the lines: after it `nextX` is off the 5000-unit grid, while `endlessDistance` stays the real distance driven. `?endless=N` is the lever that moves the distance.
- **Gotcha:** a hull with a lit reactor fuse or Immobilized doesn't cross a line, so a line never puts a fuse out.
- **Gotcha:** a new part on the hull must be added to `repair`'s list in `endless.ts` (as to `devRepair`'s); integrity objects are shared, so it walks a set.
- **Gotcha:** everything else "once a battle" is once a run: the drones' revive (`World.revived`) and drones lost.
- **Gotcha:** the run's condition is drawn in `endless.ts` (`endlessCondition`) with the map's odds but its own code (`conditionFor` is private to `sectorMap.ts`): change one and the other is owed.
- **Gotcha:** the alert clock's cap (`threat × 1.75` live) grows with the ramp and has no ceiling of its own.
- **Limits:** one biome and one weather a run, an Assault's field only (no walls, convoys, trains, or Monolith); `?threat=`, `?doctrine=`, `?mix=`, `?mode=`, and `?approach=` don't apply to it. One best, not one a hull. The title's preview never shows an endless run. The bench plays the standard bot and the stock fit only.

## No extraction scores salvage
`M3` · `uncommitted` · `playtest: pending` · SPEC §3.2, §15 "No extraction scores salvage (Dec 19)", §16 Q76

The user (Dec 19, 2026): "no extraction mode should count salvage instead of kills for score, added to the distance and the bonus for the last stand". Built the same day.

**What the player gets.** An endless run's score is the distance in whole metres + the salvage the run banked × 0.75 m (rounded down) + 50 m for each enemy the final blast takes. A kill adds nothing of its own: it scores through the salvage it pays, so a tank is worth more than a rifleman, and the salvage wrecked buildings drop (`tile` salvage) counts too. An enemy the final blast takes pays its salvage as any kill does, on top of its 50 m (as a blast kill was 5 + 50 m before). The battle HUD's right column reads `Salvage N` where it read `Kills N` (grouped, `Salvage 1,234`; salvage still flying to the hull is counted when it lands, as in a battle's tally). The endless summary's middle column is `Distance  5,818 m`, `Salvage 2,310 x 0.75  1,732 m`, `Blast kills 14 x 50  700 m`, then `Score  8,250`; the left column keeps `Kills` as a statistic. A best stored before is untouched: same key, same version 1, no new field, no rescoring; it loads, shows, and is compared by the score it was stored with, and a run replaces it only by scoring strictly more.

**The salvage counted** is what the world banks (`BattleStats.salvage`). An endless world has no difficulty bonus (`World.salvageScale` is 1, a Hard battle's worth, though the ramp opens at Easy's threat), so "banked" and "before the bonus" are the same number; nothing was added to give it one.

**The rate** was set from the bench: on the runs below, Class II banked 1,998 salvage a run against 286 kills (7 salvage a kill; 6.8 to 8.4 across hulls), so 0.716 m a point would match the kills' old metres and 0.74 would give exactly a fifth; 0.75 was taken (a fifth on Class II, and a round number for the summary's `x 0.75`).

- `src/sim/endless.ts` `endlessScore({ distance, salvage, blastKills })` → `EndlessScore { distance, salvage, blast, total }` (kills are no longer an input). `src/content/tuning.ts` `ENDLESS.salvage` (0.75; `ENDLESS.kill` is gone), `ENDLESS.blastKill` (50, unchanged).
- `src/scenes/endless.ts` `EndlessSummary.salvage` (the salvage banked, for the summary's row label); `endEndless` scores from `w.stats.salvage`. `src/scenes/SummaryScene.ts` `endlessColumns` (the salvage row). `src/scenes/BootScene.ts` `previewEndless` (`?summary=endless`: 2,310 salvage, score 8,250).
- `src/render/hud.ts` `endlessTally(w, pending)`: salvage in place of kills; the HUD passes its pending salvage as a battle's tally does.
- `src/dev/endlessBench.ts`: `EndlessBenchRow.salvage`; the report has `salvage` (mean banked), `salvage m` in place of `kills m`, and the mean score's shares `dist %`, `salv %`, `blast %` (§1 "Autopilot bench").
- Text audit: `summary endless` (the long run's numbers: 1,234,567 salvage, 925,925 m) and `battle endless` (a state with 12,345,678 salvage on the tally).

**Numbers** (Dec 19, 2026; `npm run bench -- --endless --count 8`, stock fits, the standard bot, to the detonation; both formulas on the same runs, before the heavy laser tower joined the field):

| hull | distance | salvage | kills | blast kills | old: distance / kills / blast | old score | new: distance / salvage / blast | new score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Class II | 5165 | 1998 | 286 | 15.0 | 70 / 19 / 10% | 7346 | 70 / 20 / 10% | 7413 |
| Lance | 1857 | 614 | 75 | 4.4 | 76 / 15 / 9% | 2449 | 73 / 18 / 9% | 2535 |
| Strider | 5885 | 2129 | 314 | 11.1 | 73 / 20 / 7% | 8010 | 73 / 20 / 7% | 8038 |
| Skimmer | 1507 | 532 | 73 | 12.8 | 60 / 15 / 25% | 2510 | 59 / 16 / 25% | 2543 |
| Dreadnought | 7356 | 4347 | 515 | 9.3 | 71 / 25 / 4% | 10395 | 66 / 29 / 4% | 11079 |
| Carrier | 5361 | 1856 | 268 | 14.0 | 72 / 18 / 9% | 7400 | 72 / 19 / 9% | 7453 |

Scores move by 1–7%; the Dreadnought gains most (its kills are the big, well-paid ones: 8.4 salvage a kill), the Lance next (8.2). Nothing was tuned toward these.

**Tests:** `tests/sim/endless.test.ts` "the score" (the parts and their sum, whole metres, kills adding nothing); `tests/dev/endlessEnd.test.ts` (the summary's score from the world's distance, salvage, and blast kills; more kills for the same salvage score the same); `tests/save/endless.test.ts` "an old best, scored before salvage counted" (loads as stored; level isn't kept, the file byte for byte; one point more is); `tests/dev/endlessBench.test.ts` (the rows' parts and sum, the report's columns and shares); `tests/render/hudReadout.test.ts` `endlessTally` (salvage, not kills; pending not counted; fits the narrowest panel).

- **Gotcha:** an old best and a new one were scored by different formulas and are compared as stored (the user's call is open, §16 Q76). A best from before Dec 19 is a kills-based score; on these bench runs the new score runs 1–7% higher on the same play, so an old best is a little easier to beat than it was to set.
- **Gotcha:** if an endless world is ever given a difficulty bonus (`salvageScale`), the salvage scored grows with it: decide then whether the score should count salvage before the bonus.
