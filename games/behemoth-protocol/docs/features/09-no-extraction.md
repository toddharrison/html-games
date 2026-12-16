# 9. Run loop and saves: No extraction, the endless run

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## No extraction
`M3` · `uncommitted` · `playtest: pending` · SPEC §3.2, §15 "No extraction (Dec 15)", §16 Q65

The user (Dec 15, 2026): an endless mode that starts easy and ramps up forever on one map, its score the distance plus the kills plus a bonus for the final blast's kills, one best kept apart from the top runs; supply lines, a fourth entry in the Directive list, locked behind a deed. Built in three parts the same day (the sim, the setup, the play).

**What the player gets.** With *Scrap merchant* earned (500 enemies destroyed in all), the run setup's list has a fourth line, `4  No extraction - Drive until the machine is stopped.` Chosen, the Difficulty and Sectors rows dim and can't be reached; the Hull row works as ever. Enter rolls straight out on the chosen hull's stock loadout and a fresh seed, asking nothing and leaving a saved Directive run alone. The battle is one field without end on one biome and one weather drawn from the seed. It opens with *No extraction* over *A supply line every 500 m* on the banner. A **supply line** crosses the field every 500 m: a band in the HUD's glow (two rules and a dashed line, not the extraction line's hazard stripes) with `Supply line N` over its left end. The next one ahead and the last one crossed are drawn. Crossing one (at any speed, while the hull can move) rearms the hull, gives every working part 35% of its full integrity back, refills a repair drone bay's patching pool, raises the threat a step, draws the next stretch's doctrine, and starts the alert clock over. The banner says what it gave and what is ahead (`Supply line 3` / `Rearmed, 4 parts repaired` / `Ahead: long guns`), over the radio and a clank. The HUD's right column reads `No extraction` and the biome, then `Kills N`, `Distance N m`, and `Line N in N m`. Only the reactor's detonation ends it (a hit, a last stand, or the self-destruct key). The death message's last line is `Run over at 2,345 m, 4 supply lines crossed`. Enter shows the endless summary, Enter again the title, where the saved Directive run is still offered and the **Endless best** line sits under the top runs.

**The score** = the distance in whole metres + 5 m a kill + 50 m more for each kill the final blast makes (so a blast kill is worth 55 in all). One best is kept (`behemoth-protocol/endless`), only when strictly beaten, and only by a run that was real at every moment (rolled out from the title, no bot, no dev switch, no URL that reshapes the battle, as `countsAsReal` says). Erasing the service record deletes it with the scores. An endless run never touches the run save, the top runs, or `endRun`/`recordRun`/`recordScore`. It is not saved: closing the page ends it with no score. R before the blast retries on the same seed (in a real run as in practice).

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
- `scenes/SummaryScene.ts`: `EndlessSummaryData { endless, shot, earned? }` beside `SummaryData`; the same frame and verdict (`Reactor detonated`, `<callsign> is lost N m out`). Left column: hull and the mode's brief, ground, weather, distance, supply lines (`11, from line 8` for a later start), kills, time, seed. Middle: the score's three parts (`Kills 330 x 5  1,650 m`, `Blast kills 14 x 50  700 m`), the score, then `New endless best` over `Old best`, or `Endless best` over `Not beaten`, or, for a run that didn't count, the best dimmed over `Practice run: not kept`; then the final blast. The still on the right is captioned `Detonation at N m`. The commendations earned go under the left column.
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
| `kill` | 5 | metres a kill is worth |
| `blastKill` | 50 | metres a final-blast kill is worth on top |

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
