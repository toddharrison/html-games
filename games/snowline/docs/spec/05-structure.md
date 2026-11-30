## 5. Game structure

### 5.1 Time

- The simulation runs at a fixed **20 ticks per second**.
- **20 ticks = 1 game minute** (decided 2026-11-27; it was 10, and the days went too fast), so 1 game hour is 1 real minute and 1 game day is 24 real minutes. The ratio is a single constant (`TICKS_PER_MINUTE`); every game-time duration is written with `MIN`, `HOUR`, and `DAY`. Walking and animals stay in ticks, so they keep their real-time pace.
- Sleeping, resting, and tasks fast-forward by running ticks faster (never by skipping them), so results are identical at any speed. A task runs at 16× (8× until 2026-11-27, when the clock slowed: a task takes the same real time as before), so most take under a second; anything the player should see (an animal, a thought, the weather turning) drops it back to normal speed for the rest of that task.
- The crash is at 11:00 on day 1 (decided 2026-11-26; it was 14:30), leaving most of a day of light to find water, gather, and get a fire going.
- The run starts in late summer: **the crash is on 15 August** (pinned 2026-11-28), unless the run is set to early August (1 August) or early September (1 September) on the title screen. Temperatures fall week by week and the snowline creeps down the mountain (6.5): dustings on the peaks from about mid-September, snow lying above the treeline from late September, at the forest in early October, at the lake by mid-October (around day 60 of a mid-August run). Winter, about the first days of November (the season's day 72), ends the run: the soft time limit. Winter play is out of scope for v1.
- **The season moves as a whole** with the crash's date: the air cooling, the snowline, grass and aspens turning, insects, the elk's rut, the trout run, berries, ice and low water, and the winter that ends the run all count from 15 August (`seasonDay`). The search flights, the great storm, and the late flights count from the crash, so a later crash brings the cold and the snow on while the rescue chances are still to come.

### 5.2 Real-time on a grid

Movement is real-time and grid-snapped. The survivor moves one tile per step; a step takes 6 ticks on open ground and more on rough or steep terrain, when injured, or when carrying a heavy load. Actions (chop, drink, craft) take a set number of ticks and can be interrupted. The game pauses in menus.

**Being tried (2026-11-26, Q46): free walking.** The survivor walks over the grid in any of eight directions (two keys walk on a slant) at the speed of the ground underfoot (a change of ground eases the pace over a few steps' worth of ticks rather than jolting it), and stops against what blocks, sliding along it; the world, what the survivor is on, and "the tile in front" stay on tiles. A tap walks a little. If it's kept, this section is rewritten for it.

A click on something in view (12.4) sends the survivor to it: a left click to walk there (onto the tile, or beside it and facing it), a right click to walk a path to the tile beside it, face it, and do what was asked. **The path is the kid's best way, not only the quickest** (decided 2026-11-27): wading costs about twenty tiles of walking (six until 2026-11-28), so a log or gravel shallows a few tiles off the line is taken instead (a far one isn't); ground not yet seen costs more, so a way the kid hasn't seen doesn't draw the path; marsh and loose rock cost a little; a game trail is a little easier. Wading is slow, about three meadow steps a tile (2026-11-28). Small boulders can be scrambled over, slowly; big ones, outcrops, and crags can't. Holding Shift, the survivor walks at half speed and animals notice them at half the distance. A right click on a lean-to, hut, bough bed, or the overhang walks onto it and asks how long to rest or sleep (7.6; 2026-11-29). A walk ends in the middle of the tile it was going to (2026-11-29). The walk is a command to the simulation (`goto`), found and followed inside it, so replays stay exact; a direction key or Esc cancels it.

### 5.3 Arc of a run

Nothing below is scripted; these are the phases the systems should naturally produce.

1. **Shock (days 1–3).** Thirst, insects, cold nights, no food. Finding water and a shelter site.
2. **Fire (days 3–8).** Getting fire changes everything: warmth, cooked food, fewer insects, light, a signal.
3. **Provider (days 8–25).** Tools, fishing, hunting, food storage, a real camp. Illness and injury are the main threats. Exploring upward reveals the valley and the wreckage.
4. **Reckoning (day 18 onward).** A severe storm wrecks the camp and reshapes the slope. The route to rescue opens as the cold closes in.

### 5.4 Death and saving

**Permadeath** (decided 2026-11-25). There is one save slot per run, autosaved on sleep and when the tab is hidden. Death ends the run, deletes its save, and shows a summary (days survived, discoveries, cause of death, run code). There is no reloading an earlier save and no forgiving mode.

From the summary the player can start a new valley, which is the default, or play the same valley again from its seed. The same valley starts over at day 1 with the same deal of rules (6.6), so what the player learned there still holds, but nothing the survivor built or gathered carries over. The start screen also accepts a seed or a run code typed in.
