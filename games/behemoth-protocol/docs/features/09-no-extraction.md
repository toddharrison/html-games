# 9. Run loop and saves: No extraction, the endless run

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## No extraction
`M3` · `5db8ed2` · `playtest: pending` · SPEC §3.2, §15 "No extraction (Dec 15)", §16 Q65

The user (Dec 15, 2026): an endless mode that starts easy and ramps up forever on one map, its score the distance plus the kills plus a bonus for the final blast's kills, one best kept apart from the top runs; supply lines, a fourth entry in the Directive list, locked behind a deed. Built in three parts the same day (the sim, the setup, the play).

**What the player gets.** With *Scrap merchant* earned (500 enemies destroyed in all), the run setup's list has a fourth line, `4  No extraction - Drive until the machine is stopped.` Chosen, the Difficulty and Sectors rows dim and can't be reached; the Hull row works as ever. Enter rolls straight out on the chosen hull's stock loadout and a fresh seed (since Dec 22 through the Select machine window, where a survivor can be taken out too: §9 "Survivors in No extraction", below), asking nothing and leaving a saved Directive run alone. The battle is one field without end on one biome and one weather drawn from the seed. It opens with *No extraction* over *A supply line every 2,500 m* on the banner. A **supply line** crosses the field every 2,500 m (5,000 world units): a band in the HUD's glow (two rules and a dashed line, not the extraction line's hazard stripes) with `Supply line N` over its left end. The next one ahead and the last one crossed are drawn. Crossing one (at any speed, while the hull can move) rearms the hull, gives every working part 35% of its full integrity back, refills a repair drone bay's patching pool, raises the threat a step, draws the next stretch's doctrine, and starts the alert clock over. The banner says what it gave and what is ahead (`Supply line 3` / `Rearmed, 4 parts repaired` / `Ahead: long guns`), over the radio and a clank. The HUD's right column reads `No extraction` and the biome, then `Kills N` (`Salvage N` since Dec 19, below), `Distance N m`, and `Line N in N m`. Only the reactor's detonation ends it (a hit, a last stand, or the self-destruct key). The death message's last line is `Run over at 2,345 m, 4 supply lines crossed`. Enter shows the endless summary, Enter again the title, where the saved Directive run is still offered and the **Endless best** line sits under the top runs.

**The score** was the distance in whole metres + 5 m a kill + 50 m more for each kill the final blast makes (on the old scale of ten units to a metre); since Dec 19 it is the distance + the salvage banked at a point's worth + a blast kill's worth, kills scoring nothing of their own (§9 "No extraction scores salvage", below): 3.75 m a point and 250 m a blast kill since Dec 26, five times the 0.75 m and 50 m they were, as every figure in metres is (§14 "The scale: two world units to a metre", `docs/features/14-hulls.md`). One best is kept (`behemoth-protocol/endless`), only when strictly beaten, and only by a run that was real at every moment (rolled out from the title, no bot, no dev switch, no URL that reshapes the battle, as `countsAsReal` says). Erasing the service record deletes it with the scores. An endless run never touches the run save, the top runs, or `endRun`/`recordRun`/`recordScore`. It is not saved: closing the page ends it with no score. R before the blast retries on the same seed (in a real run as in practice).

**The service record** counts a real endless run as a real run's: its kills by kind, the detonation (best blast, Parting gift), and `endlessEnded` (a run, never a complete one). A sighting identifies only once the ramp has reached Normal's opening threat (`IDENTIFY_THREAT`, 6.475; from the first supply line on since Dec 22, whose 8.45 is past it, where the gentler ramp reached it at the second). Nothing can be won in it (no battle, objective, sector, or Directive). Details in §9 "The service record".

### The sim (the field, the ramp, supply lines, the score)
- `src/sim/endless.ts` holds every rule: `endlessWorldOptions(seed, hull, frameWidth, fieldRows, over?)` (`over`: `behemoth`, `biome`, `condition`, `startLine`; it doesn't take `discovered`, so a caller spreads that onto the result), `endlessThreat(line)` (Easy's opening threat, 7 × 0.85 = 5.95, + 2.5 a line since Dec 22 (0.5 before), no cap), `endlessDoctrine(seed, line)` (combined arms first, then a weighted draw each line), `planStretch` (the battle's own `planDefenders` over a 2,500 m stretch, so no line falls inside a post; since Dec 22 its posts closer together a line at a time and each smaller to match, §9 "No extraction ramps five times faster", below), `createEndless`, `stepSupplyLine` (called by `stepWorld` after the extraction check), `endlessDistance(w)` (floored metres from `START_X` at `SCALE.unitsPerMetre`, a start line's included), `endlessScore`, `endlessLineX`.
- `World.endless: { line, nextX, startLine, doctrine } | null`; `World.threat`, `mix`, and `encounter.waveScale` are the current stretch's. `World.exitX` is `Infinity` and `extractedAt` stays null. `sim/encounter.ts` was unchanged until Dec 22, when `planDefenders` took an optional gap range (the endless run's only).
- Event `supplyLine { line, x, rearmed, repaired, threat, doctrine }` (`line` counted from the run's start; `rearmed` counts weapons, bunkers, and a refilled drone pool).
- **Rearm:** every munitions weapon and ammo bunker to full, as an event's rearm does, and a repair drone bay's pool back to its full patch (the play packet's addition: the pool is "a battle's" and an endless run is one battle). Drones lost aren't replaced; the capacitor and a hunter bay's magazines aren't ammo. **Repair:** every part above zero gets 0.35 of its *full* integrity back, capped (core parts, armor zones, mounts, add-ons, deck bays, a trailer in tow); a part at zero stays at zero. **The clock:** the wave count and countdown go back to the start (next wave is wave 1 in 30 s); units already on the field stay.
- **A start at line n** (`over.startLine`, `?endless=n`): the hull starts on that line's ground with its threat, doctrine, and distance.

### The setup (the title)
- `content/directives.ts` `NO_EXTRACTION` (name, brief, orders; not in `DIRECTIVES`). `TitleScene`: `NO_EXTRACTION_ENTRY` (3), `SETUP_ENTRIES` (4, the Hull row's focus), `endlessSummary(hull)` (the line under the rows), `setupCursor`, `setupHint(focus, endless)` (with No extraction chosen the Hull row's key line is `Left/Right - change    Up - Directives`), `scoreList(scores, best)` (the Endless best line). The lock, the cursor, and the abandon question (now asked only when a Directive rolls out over a saved run) are in §9 "The service record" and §9 "Run length and the run setup".
- `scenes/flow.ts`: `RunContext.endless?: { real }`, `startEndless(scene, hull, seed)` (`persist: false`, the run's opening node entered so the battle scene can draw it; the run's Directive, difficulty, and map mean nothing). `scenes/recordHooks.ts`: `realFor(ctx)` (an endless run is real when rolled out from the title though it never persists), `BattleRecord(seed, difficulty, { endless: true })`.
- `save/endless.ts`: `EndlessBest`, `loadEndlessBest`, `offerEndlessBest` (returns `{ beaten, previous }`), `ENDLESS_KEY`, `ENDLESS_VERSION` 1. A broken or unknown file reads as none. Since Dec 26 the file says the scale its metres were counted at (`unitsPerMetre`; a file without it is from before, at ten), and a best is read on today's scale (§14 "The scale: two world units to a metre").

### The play (the battle, the summary)
- `scenes/TopDownBattleScene.ts`: an endless context makes the world with `endlessWorldOptions` (the run's hull as it starts; a practice URL's `?biome=`, `?condition=`, and `?endless=N`); `drawSupplyLines`/`placeSupplyLines` (two marks moved as lines are crossed, at depth 1.5 like the extraction line; the label at the field's left edge, where the hull doesn't cover it as it crosses); the `supplyLine` banner; `counted` (false from the first frame that doesn't count, so a run that was practice for a moment can't set the best); `endEndless()` at the detonation (once; the summary reuses it). No objective banner, no par.
- `scenes/endless.ts` (no Phaser): `supplyLineCall(ev)` (`Nothing needed`, `Rearmed, nothing to repair`, `2 parts repaired, racks already full`), `endlessRunLine(w)`, `EndlessSummary`, `endEndless(run, w, counts, storage?, date?)` (offers the best if it counts, else reads it and leaves it alone), `grouped(n)` (`5,818`).
- `scenes/SummaryScene.ts`: `EndlessSummaryData { endless, shot, earned? }` beside `SummaryData`; the same frame and verdict (`Reactor detonated`, `<callsign> is lost N m out`). Left column: hull and the mode's brief, ground, weather, distance, supply lines (`11, from line 8` for a later start), kills, time, seed. Middle: the score's three parts (`Kills 330 x 5  1,650 m`, `Blast kills 14 x 50  700 m` when built; the kills row is the salvage's since Dec 19, below, and since Dec 26 the rows read `Salvage 2,310 x 3.75  8,662 m` and `Blast kills 14 x 250  3,500 m`, from `endlessScoreRows` in `scenes/endless.ts`), the score, then `New endless best` over `Old best`, or `Endless best` over `Not beaten`, or, for a run that didn't count, the best dimmed over `Practice run: not kept`; then the final blast. The still on the right is captioned `Detonation at N m`. The commendations earned go under the left column.
- `render/hud/hud.ts` `endlessTally(w)`; `dev/console.ts`'s status line (`2,340 m  line 4, next in 160 m`); `audio/cues.ts` `supplyLine` (radio, clank).

### Practice and the dev console
- `?endless` / `?endless=N` (`values.endless`): a practice endless run, from supply line N, on the URL's hull, biome, weather, and seed; ignores the lock, never counts for the best or the record. `?summary=endless` previews the summary (a Class II at 29,090 m with a new best). Both are in the mission builder (Start: *No extraction, from supply line*; the summary picker). §1 "Practice URL parameters".
- Dev console: in an endless battle *Extract now* is hidden and **Next supply line** (`devSupplyLine`) is shown: the next line comes to the hull and is crossed at once, and what lies ahead is laid again from there. The status line shows the distance and the lines.
- Text audit: `battle endless` (the opening, a line crossed, the longest supply line call, the death message), `battle endless far full hull` (line 400, thunderstorm, wasteland, every mount), `summary endless` (a new best, the first best, short of it, practice, with and without the still, every commendation), `summary endless bot`; the title's stages are the setup packet's.
- `npm run bench -- --endless [--count N] [--hull ID] [--seconds S] [--line N]` (`src/dev/endlessBench.ts`): §1 "Autopilot bench".

### Tuning
`ENDLESS` in `src/content/tuning.ts` (every number provisional, §16 Q65):

| key | value | what |
| --- | --- | --- |
| `lineSpacing` | 5000 | world units between supply lines (2,500 m) |
| `threatStep` | 2.5 | threat added at each line, no cap (0.5 until Dec 22, below) |
| `postDensity` | 0.2 | past line n the gap between posts is the battle's ÷ (1 + 0.2 n), no closer than a post's depth (140); each post smaller to match (Dec 22, below) |
| `repair` | 0.35 | share of full integrity each working part gets back at a line |
| `salvage` | 7.5 | world units a point of salvage banked is worth, shown in metres at `SCALE` like the distance: 3.75 m (0.75 m from Dec 19, below, when it replaced `kill`, 5 m a kill, to Dec 26) |
| `blastKill` | 500 | world units a final-blast kill is worth: 250 m (50 m until Dec 26) |

The metres are `SCALE.unitsPerMetre` (2) world units, one number for the whole game (§14 "The scale: two world units to a metre"); `ENDLESS.unitsPerMetre` (10) is gone.

### Numbers
The sim packet's bench (Dec 15, 2026, on the old scale of ten units to a metre; 6 runs a hull, stock fits, the standard bot, to the detonation; before the drone pool was refilled at a line, which only the Carrier's and a drone-bay fit's numbers could feel):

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
`M3` · `a424014` · `playtest: pending` · SPEC §3.2, §15 "No extraction scores salvage (Dec 19)", §16 Q76

The user (Dec 19, 2026): "no extraction mode should count salvage instead of kills for score, added to the distance and the bonus for the last stand". Built the same day.

**What the player gets.** An endless run's score is the distance in whole metres + the salvage the run banked × 0.75 m (rounded down) + 50 m for each enemy the final blast takes (since Dec 26, 3.75 m and 250 m, on the scale of two units to a metre). A kill adds nothing of its own: it scores through the salvage it pays, so a tank is worth more than a rifleman, and the salvage wrecked buildings drop (`tile` salvage) counts too. An enemy the final blast takes pays its salvage as any kill does, on top of its 50 m (as a blast kill was 5 + 50 m before). The battle HUD's right column reads `Salvage N` where it read `Kills N` (grouped, `Salvage 1,234`; salvage still flying to the hull is counted when it lands, as in a battle's tally). The endless summary's middle column is `Distance  5,818 m`, `Salvage 2,310 x 0.75  1,732 m`, `Blast kills 14 x 50  700 m`, then `Score  8,250` (since Dec 26 the same run reads `Distance  29,090 m`, `Salvage 2,310 x 3.75  8,662 m`, `Blast kills 14 x 250  3,500 m`, `Score  41,252`); the left column keeps `Kills` as a statistic. A best stored before is untouched: same key, same version 1, no new field, no rescoring; it loads, shows, and is compared by the score it was stored with, and a run replaces it only by scoring strictly more (since Dec 26 at five times, as every best from before the scale's change is read).

**The salvage counted** is what the world banks (`BattleStats.salvage`). An endless world has no difficulty bonus (`World.salvageScale` is 1, a Hard battle's worth, though the ramp opens at Easy's threat), so "banked" and "before the bonus" are the same number; nothing was added to give it one.

**The rate** was set from the bench (on the old scale of ten units to a metre): on the runs below, Class II banked 1,998 salvage a run against 286 kills (7 salvage a kill; 6.8 to 8.4 across hulls), so 0.716 m a point would match the kills' old metres and 0.74 would give exactly a fifth; 0.75 was taken (a fifth on Class II, and a round number for the summary's `x 0.75`).

- `src/sim/endless.ts` `endlessScore({ distance, salvage, blastKills })` → `EndlessScore { distance, salvage, blast, total }` (kills are no longer an input). `src/content/tuning.ts` `ENDLESS.salvage` (0.75; `ENDLESS.kill` is gone), `ENDLESS.blastKill` (50, unchanged); since Dec 26 the two are world units, 7.5 and 500, and `endlessScore` counts each in whole metres at `SCALE`.
- `src/scenes/endless.ts` `EndlessSummary.salvage` (the salvage banked, for the summary's row label); `endEndless` scores from `w.stats.salvage`. `src/scenes/SummaryScene.ts` `endlessColumns` (the salvage row). `src/scenes/BootScene.ts` `previewEndless` (`?summary=endless`: 2,310 salvage, score 8,250; since Dec 26 29,090 m and score 41,252, over an old best of 31,075).
- `src/render/hud/hud.ts` `endlessTally(w, pending)`: salvage in place of kills; the HUD passes its pending salvage as a battle's tally does.
- `src/dev/endlessBench.ts`: `EndlessBenchRow.salvage`; the report has `salvage` (mean banked), `salvage m` in place of `kills m`, and the mean score's shares `dist %`, `salv %`, `blast %` (§1 "Autopilot bench").
- Text audit: `summary endless` (the long run's numbers: 1,234,567 salvage, 925,925 m) and `battle endless` (a state with 12,345,678 salvage on the tally).

**Numbers** (Dec 19, 2026, on the old scale of ten units to a metre; `npm run bench -- --endless --count 8`, stock fits, the standard bot, to the detonation; both formulas on the same runs, before the heavy laser tower joined the field):

| hull | distance | salvage | kills | blast kills | old: distance / kills / blast | old score | new: distance / salvage / blast | new score |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Class II | 5165 | 1998 | 286 | 15.0 | 70 / 19 / 10% | 7346 | 70 / 20 / 10% | 7413 |
| Lance | 1857 | 614 | 75 | 4.4 | 76 / 15 / 9% | 2449 | 73 / 18 / 9% | 2535 |
| Strider | 5885 | 2129 | 314 | 11.1 | 73 / 20 / 7% | 8010 | 73 / 20 / 7% | 8038 |
| Skimmer | 1507 | 532 | 73 | 12.8 | 60 / 15 / 25% | 2510 | 59 / 16 / 25% | 2543 |
| Dreadnought | 7356 | 4347 | 515 | 9.3 | 71 / 25 / 4% | 10395 | 66 / 29 / 4% | 11079 |
| Carrier | 5361 | 1856 | 268 | 14.0 | 72 / 18 / 9% | 7400 | 72 / 19 / 9% | 7453 |

Scores move by 1–7%; the Dreadnought gains most (its kills are the big, well-paid ones: 8.4 salvage a kill), the Lance next (8.2). Nothing was tuned toward these.

**Tests:** `tests/sim/endless.test.ts` "the score" (the parts and their sum, whole metres, kills adding nothing); `tests/dev/endlessEnd.test.ts` (the summary's score from the world's distance, salvage, and blast kills; more kills for the same salvage score the same); `tests/save/endless.test.ts` "an old best, scored before salvage counted" (loads at five times since Dec 26; level isn't kept, the file byte for byte; one point more is); `tests/dev/endlessBench.test.ts` (the rows' parts and sum, the report's columns and shares); `tests/render/hudReadout.test.ts` `endlessTally` (salvage, not kills; pending not counted; fits the narrowest panel).

- **Gotcha:** an old best and a new one were scored by different formulas and are compared as stored (the user's call is open, §16 Q76; since Dec 26 a best from before is read at five times, the scale's change, which ranks it as it was). A best from before Dec 19 is a kills-based score; on these bench runs the new score runs 1–7% higher on the same play, so an old best is a little easier to beat than it was to set.
- **Gotcha:** if an endless world is ever given a difficulty bonus (`salvageScale`), the salvage scored grows with it: decide then whether the score should count salvage before the bonus.

## Survivors in No extraction
`M3` · `023bebf` · `playtest: approved` · SPEC §3.2, §15 "Survivors in No extraction (Dec 22)", §16 Q93

The user (Dec 22, 2026): "using behemoths that survive their runs in the no-extraction runs. anyone that survives can be used there with it's full setup from when its run ended"; then, the same day: "it should open the select machine window when you select endless run".

**What the player gets.** A Behemoth that comes through a real Directive run alive (the run's last battle extracted from, its Directive complete or failed) is kept as a **survivor**: its callsign, its hull, and its whole fit as the run ended. The eight latest are kept, the newest first. Confirming *No extraction* on the run setup (Enter, the pad's A, or a click on its line when it is already chosen) no longer rolls straight out: it opens the **Select machine** window in the setup's place. The window lists the open stock hulls (the cursor on the one the Hull row chose), then *Survivors* and each survivor as `Glasya-Labolas, Dreadnought` with `Directive complete 2026-12-22` (or `Directive failed`) at the right of its row; with none, one dim line: `No survivors yet. A machine that comes through a run alive is kept here.` Under the list are two lines on the machine under the cursor (a hull's blurb; a survivor's fit, as `Titan, Cannon x2, AP guns x5, Rotary x2, Autocannon, PD laser x2, Flak, Pod msl.  7 add-ons.  Trailer: Bunker, Drones, Hunters, Msl pod.  3 grades, 3 mods.`, where the grades count the armor's grade with the core parts', and a weapon above its first generation is named at it, each generation of a kind once, as `Gen 3 cannon, Cannon`), then one line saying how it rolls out (`Class II.  Stock loadout.`, or `Glasya-Labolas, Dreadnought.  Directive complete 2026-12-22.  As it was fitted, repaired and rearmed.`), then the keys (`Enter - roll out    Up/Down - machine    Esc - back`). Up and down go round the list; Enter (A) rolls out as the machine under the cursor on a fresh seed; a click on a row moves the cursor to it, and a click on the row under the cursor rolls out; Esc (B) closes it, the setup as it was. A survivor rolls out **repaired and rearmed** under its own callsign: every part whole (one that was destroyed too), every rack, bunker, drone bay, and hunter bay's store full, its weapons, bindings, shells, add-ons, trailer and modules, deck bays, grades, and mods as they were. Its endless run is an endless run like any other (the ramp, the supply lines, the score, the service record, the one Endless best, R to retry as the same machine), and when it ends the survivor is still on the list, as it was. *Erase record* clears the survivors with the rest, and its confirm says so.

**Who is kept.** Only a real run's machine, by the game's own test: the survivor is kept at the extraction that ends the run, in `BattleRecord.extracted`, exactly when that battle's end is told to the service record (`counts`: rolled out from the title, no bot, no dev switch at any moment, no URL that reshapes the battle). None from a run destroyed, a run abandoned or erased, an endless run, a practice run, or a bot's. A run resumed already at its end (the tab closed in the outro) goes straight to its summary, with no battle to keep it again; and a run kept twice would replace its own entry (one a run, by its seed).

**What is kept.** The run's `BehemothSnapshot` as the run ended, damage and spent ammo with it (a trailer lost in the last battle isn't on it), the callsign, the run's seed, the day (ISO), and `won` or `failed`. A field-trial weapon on loan when the run ended stays on it as an ordinary weapon (the loan and the arsenal are the run's, not the machine's). The repair is made at the roll-out, never in the save.

- `src/sim/survivors.ts` (pure): `Survivor { callsign, seed, date, outcome, behemoth }`; `survivorOf(run, date)` (null unless `next` is `won` or `failed`); `refitted(snapshot)` (every number in the snapshot set past full and put through `restoreBehemoth`, which caps each at what a new part holds and applies its own checks to bindings and shells, then `snapshotBehemoth`: the result is plain numbers, and equals the same fit restored unworn); `survivorRun(s, seed)` (a new run on the seed with the survivor's callsign and refitted Behemoth); `sampleSurvivors(n)` (the dev switch's eight).
- `src/save/survivors.ts`: `behemoth-protocol/survivors` through `gameStore`, `SURVIVORS_VERSION` 1: `{ version: 1, survivors: [{ callsign, seed, date, outcome, fit: 18, behemoth: {…} }] }`. `fit` is the run save version the Behemoth was written at. `loadSurvivors` brings each fit forward and checks it with the run save's own code (`readBehemoth`), and drops alone any entry it can't read (a bad field, an unknown hull, weapon, add-on, or module, a `fit` missing or from a later build); a broken file or an unknown file version reads as none; never a throw. `keepSurvivor` puts one at the head, replaces an entry with the same seed, cuts the list to `ENDLESS.survivors`, and writes every entry at the current run save version (what could not be read is gone from the file from then on).
- `src/save/runSave.ts`: `readBehemoth(version, behemoth)` runs the run save's migration chain over a run that holds nothing but `{ behemoth }` and checks it with `isBehemoth`, the Behemoth's part of `isRun`, now shared. The run save is still version 18 and loads as before.
- `src/scenes/recordHooks.ts`: `BattleRecord.extracted` keeps the survivor; `pageSurvivors()` → `{ list, samples }` (the stored ones, or `?survivors=N` samples in their place). `src/scenes/flow.ts` `startEndless(scene, machine, seed, real = true)`: `machine` a hull id or a `Survivor`. `src/save/record.ts` `eraseSaves` deletes the key; `src/scenes/RecordScene.ts` `ERASE_WARNING`.
- `src/scenes/TitleScene.ts`: `startRun` → `openMachines` (after `startRefusal`, unchanged), `moveMachine`, `clickMachine`, `rollOutMachine`, `closeMachines`, `drawMachines` (drawn afresh on every change, like the service record's confirm; the setup and the title's own lines are hidden while it is up, since text may not overlap); `survivorName`, `survivorEnded`, `survivorSummary`, `survivorFit`, `stockSummary`, `machineHint`, `NO_SURVIVORS`. The title's preview does nothing with survivors.
- **Tuning:** `ENDLESS.survivors` 8 (provisional, §16 Q93).
- **Dev and practice:** `?survivors=N` (1 to 8; the title stays) puts N sample survivors on the page's list in place of the stored ones: all six hulls, trailers with modules, deck bays with drones, grades, mods, shells and bindings off their defaults, damage of every kind, and two that share a callsign and hull. While it is set the survivors' save is neither read nor written, no run on the page keeps one, and a sample rolls out in a run that counts for nothing (a stock hull from the same window still counts). `?survivor=K` is a practice start straight into an endless battle as the K-th on the page's list (with `?endless=N`, `?biome=`, `?condition=`, `?seed=`); with no such survivor it is the URL's hull. Both are in the mission builder (Start: *As survivor*; Dev switches: *Sample survivors*). §1 "Practice URL parameters".
- **Text audit:** `title machines none` (every hull open, no survivors), `title machines three`, `title machines eight` (six hulls and eight survivors, the tallest): the cursor on every row in turn, and the setup after closing. `battle endless as survivor` (`?survivors=8&survivor=1&endless=3`).
- **Tests:** `tests/sim/survivors.test.ts` (who is one; on every hull a hard-worn full fit refitted is the same fit new, and rolls out into an endless world whole and full that steps ten seconds; the samples), `tests/save/survivors.test.ts` (the round trip, the ninth, one a run, blocked and broken storage, each kind of unreadable entry dropped alone, fits written at run save version 17 and every older one brought forward exactly as a saved run's), `tests/dev/recordHooks.test.ts` "survivors" (won, failed, lost, practice, a bot, a dev switch mid-way, endless, `?survivors=`, once), `tests/render/titleSetup.test.ts` "the Select machine window", `tests/save/endless.test.ts` (rolling out as one, and still listed after), `tests/save/record.test.ts` (erasing), `tests/dev/params.test.ts`.
- **Gotcha:** a run save migration added from now on also runs over a survivor's fit, as a run holding only `behemoth`: it must return such a run untouched where it has nothing to do with the Behemoth, and never throw (`tests/save/survivors.test.ts` "every older version" holds the present chain to it).
- **Gotcha:** every start of an endless run from the title now passes through the window: one more Enter to roll out on a stock hull.
- **Gotcha:** a locked hull on the Hull row still refuses the start before the window opens, as before, so the survivors can't be reached until the row is on an open hull; the window itself never checks a survivor's hull against its lock.
- **Gotcha:** the window has no scroll. It is as tall as its rows: 207 of 270 pixels at 480 with six hulls and eight survivors, and room for seven rows more. Raising `ENDLESS.survivors` past 15 needs one.
- **Gotcha:** a page with `?record=` or `?commend=` (no `?survivors=`) still keeps a real run's survivor, as it still writes the score list and the run save; only `?survivors=` holds the survivors' save still.
- **Limits:** no way to dismiss or rename one; no best of their own (a survivor's run competes for the one Endless best); never offered for a Directive run; the run summary says nothing about the machine being kept (a line under the verdict would move the rule and both columns down).

## No extraction ramps five times faster
`M3` · `6f9e70d` · `playtest: pending` · SPEC §3.2 "The ramp", §15 "No extraction ramps five times faster (Dec 22)", §16 Q65

The user (Dec 22, 2026), after playing 0.33.0: "let's make the endless mode (no extraction) escallate 5 times faster, not the speed of refresh lines, just the difficulty"; then, a few minutes later: "the number of encounter generations can be increased per supply line for the higher difficult". Built the same day.

**What the player gets.** The defenders' threat still opens at 5.95 and still rises in one jump at each supply line, without a cap, but by 2.5 a line where it was 0.5: 8.45 past the first line, 10.95 past the second, 13.45 past the third (as hard as the fifteenth was). The lines are where they were, every 5,000 units (2,500 m), and give what they gave (the rearm, the 35% repair, the alert clock back to the start). Everything that follows the threat follows the new one: the posts, the alert waves and their cap, the doctrine drawn at each line, and identifying (from the first supply line on, where it was the second). **A stretch holds more posts as the ramp climbs**: the opening stretch holds what it always did (6 or 7 posts), and each line after packs them closer, about a fifth of the opening's count more a line (9 past line 2, 13 past line 5, 19 past line 10, 28 past line 20), until the ground between two lines is full at line 26 (31 or 32 posts, a post's depth apart). The threat a stretch lays is the ramp's, spread over its posts: each post is smaller by as much as the count grew, so the higher threat comes as more fights along the 2,500 m, each still heavier than the last stretch's (a post past line 10 carries about one and a half times what one past line 0 does, past line 20 about twice). The banner, the HUD, the score, the summary, survivors, and the Select machine window are unchanged. A start at line n (`?endless=n`) has that line's threat and its count of posts.

**What decides a stretch's count** (before this, confirmed from the code): `planDefenders` lays a post at `first` (350-550 units) from the stretch's start, then one every `spacing` (550-850) until `clearOfExit` (250) short of its end, so a 5000-unit stretch held 6 or 7 whatever its threat; each post spends its own roll of `share` (0.45-0.7) × the threat × the doctrine's split. A richer stretch got the same number of bigger posts.

- `src/sim/endless.ts`: `stretchSpacing(line)` (private): the battle's gap range ÷ (1 + `ENDLESS.postDensity` × line), each end no less than `ENCOUNTER.defenders.coverDepth`; `planStretch` passes it to `planDefenders` and scales the posts' size by the new mean gap over the battle's (exactly 1 at line 0, so the opening stretch's posts are the ones it always had, draw for draw).
- `src/sim/encounter.ts`: `planDefenders(seed, forces, startX, exitX, spacing?)`: the gap range, the battle's when absent (every caller but the endless run), with the same draws, so a Directive battle plans exactly the posts it did.
- `src/content/tuning.ts` `ENDLESS.threatStep` 2.5 (was 0.5), `ENDLESS.postDensity` 0.2 (new; provisional, §16 Q65).

**Full**, in units: two posts are a post's depth apart (`coverDepth`, 140): a post's troops dig in up to that far beyond its line, so any closer and the next post's ground lies inside its own. The first post still keeps `first` from the line behind and the last `clearOfExit` from the line ahead, so a post's depth never reaches a supply line (the last starts under 4,750 and its depth ends under 4,890 of 5,000).

**Numbers from the planner alone** (no battles; seeds 1-6, the mean and the range; "laid" is the threat of every unit, guard, tower, APC load, and jeep the stretch's posts hold; the last column is what the stretch would lay if each post kept today's size, the reading not taken):

| line | threat before / after | posts before | posts after | laid before | laid after | least gap after | laid at today's post size |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 0 | 5.95 / 5.95 | 6.5 (6-7) | 6.5 (6-7) | 20.0 (18-22) | 20.0 (18-22) | 553 | 20.0 (18-22) |
| 2 | 6.95 / 10.95 | 6.7 (6-7) | 9.0 (8-10) | 22.7 (17-27) | 35.1 (23-45) | 394 | 52.3 (40-66) |
| 5 | 8.45 / 18.45 | 6.7 (6-7) | 12.8 (12-14) | 29.5 (26-33) | 60.7 (53-68) | 281 | 128.8 (123-134) |
| 10 | 10.95 / 30.95 | 7.0 (7-7) | 19.2 (18-20) | 37.6 (26-48) | 96.4 (71-113) | 184 | 300.0 (211-364) |
| 20 | 15.95 / 55.95 | 6.8 (6-7) | 28.3 (28-29) | 63.6 (56-69) | 196.2 (173-217) | 140 | 953.0 (872-1018) |

**The bench** (Dec 22, 2026, on the old scale of ten units to a metre; `npm run bench -- --endless --count 8`, stock fits, the standard bot, to the detonation; the same eight seeds a hull as the Dec 19 table). Before, on the gentler ramp (0.5 a line, 6 or 7 posts a stretch), on the code as it stood that day (the laser tower in, unlike the Dec 19 table):

| hull | distance | best | lines | kills | salvage | blast kills | score | best | ended: reactor / last stand |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Class II | 5138 | 6253 | 9.6 | 259 | 1957 | 10.5 | 7130 | 8284 | 0 / 8 |
| Lance | 1870 | 2927 | 3.1 | 73 | 611 | 3.5 | 2503 | 3953 | 3 / 5 |
| Strider | 5536 | 6466 | 10.5 | 277 | 1922 | 12.1 | 7584 | 8758 | 0 / 8 |
| Skimmer | 1475 | 2330 | 2.4 | 65 | 492 | 11.6 | 2425 | 3390 | 0 / 8 |
| Dreadnought | 4661 | 6423 | 8.6 | 275 | 2460 | 6.0 | 6805 | 9050 | 6 / 2 |
| Carrier | 4310 | 5962 | 8.0 | 197 | 1413 | 13.9 | 6063 | 8048 | 0 / 8 |

After, on the steeper ramp (2.5 a line, more posts a stretch):

| hull | distance | best | lines | kills | salvage | blast kills | score | best | ended: reactor / last stand |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Class II | 2354 | 3227 | 4.0 | 162 | 1164 | 12.5 | 3851 | 4903 | 0 / 8 |
| Lance | 1768 | 2794 | 2.9 | 94 | 742 | 6.8 | 2661 | 4043 | 2 / 6 |
| Strider | 2692 | 3674 | 4.9 | 175 | 1215 | 10.8 | 4140 | 5722 | 0 / 8 |
| Skimmer | 1181 | 1765 | 1.6 | 55 | 396 | 8.3 | 1890 | 2505 | 0 / 8 |
| Dreadnought | 2523 | 3127 | 4.5 | 212 | 1773 | 7.5 | 4227 | 5167 | 6 / 2 |
| Carrier | 2290 | 2961 | 4.0 | 150 | 1033 | 16.8 | 3902 | 4535 | 0 / 8 |

The hulls that went furthest lose about half their distance (Class II 5,138 to 2,354 m, Dreadnought 4,661 to 2,523) and now die past line 4 or 5, where the threat is 15.95 to 18.45, about what the old ramp reached at line 20 to 25; the Lance, which died early on either ramp, barely moves (and scores a little more: more of its kills come before it dies). The score's blast share grows (a shorter run, the same final blast). Nothing was tuned toward these. (The siege tank's firing from below the frame, another change of the same day, moved only the Carrier's numbers on the old ramp, by under 2% in distance.)

**Tests:** `tests/sim/endless.test.ts` "the ramp" (the step pinned: 8.45, 10.95, 13.45 at lines 1-3; the lines where they were on the long drive), "lays more posts a stretch line by line…" (more at lines 1, 5, 10, and 20 than the line before, for four seeds; no two posts closer than a post's depth; none within `first` of the line behind or a post's depth of the line ahead; every gap a post's depth at lines 30 and 400, full from line 26 and not at 25), "spreads a stretch's threat over its posts…" (at lines 5, 10, and 20 a stretch lays within a quarter of what the battle's planner lays at the same threat with today's gap), the tuning pin; the long drive's bounds for posts waiting (two stretches, each as many as it can hold at its line's closest gap) and live enemies (30, or twice the stretch's threat once that is more, past line 4) now follow the stretch. `tests/sim/encounter.test.ts` "posts are spread from the start to short of the exit" still holds a battle's gaps to 550-850.

- **Gotcha:** a best set on the gentler ramp is kept and compared as stored (§16 Q65): on the bench a best from before is about twice what the same hull reaches now.
- **Gotcha:** more posts a stretch means more posts waiting at once (29 on the long drive past line 6, 64 at most when two full stretches are laid) and more groups coming in close together; nothing else holds a post count.
- **Gotcha:** `postDensity` 0 brings back the old count exactly (the gap is the battle's and the posts' size unchanged), the way to measure the ramp alone.
