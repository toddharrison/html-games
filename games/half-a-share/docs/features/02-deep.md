# The Deep

## The placeholder level
M0 item 6 · f15d619 · playtest: pending · SPEC 8.1, 8.2, 8.7

One level, 64 × 40 tiles, made from the seed by a small rule in the order SPEC 8.1 lays the Deep down, standing in for the world's making (M2). `makeLevel(rng.deep)` in `src/sim/deep/level.ts`, kept in `GameState.level` (plain arrays: `kind`, `detail`, `glow`; points `mouth`, `breakthrough`, `crystal`, `crystalFront`, `chamber`).
1. **The rock and the joints:** limestone with two joints through a crossing, one about east-west (A), one about north-south (B).
2. **The cave:** a chamber dissolved round the crossing, an ellipse pushed out along the joints and ragged by noise; tubes out along A east and B north and south, starting at the crossing, wandering a little (a diagonal step is joined round its corner). The floor dips toward the crossing; the pool is the water standing in the lowest hollow (a share of the chamber); rimstone lips it where the floor stands just above the water; flowstone where a joint meets the wall.
3. **The mine:** the vein fills joint A. The adit runs level from the hillside (x = 0) to meet it; a two-wide gallery follows it east with rails and a timber set every 3 tiles, ore showing in its walls, a stope off one side where it ran rich, a full cart on the rails short of the breakthrough (only where the gallery runs straight), and the breakthrough into the cave dug through.
4. **Formations** from the drip down the joints, on the chamber's floor near a joint: columns (opaque), stalagmites (in the way, not opaque), soda straws (drawn); each kept only if every walkable tile stays reachable, and none by the breakthrough.
5. **A rimstone dam** crosses the pool wherever it cuts ground off from the way in; a pocket shut in by rock is filled.
6. **Glow-worms** (0–3 a tile) over chamber tiles within 4 of the water and at least 7 (through open tiles) from the breakthrough's draught.
7. **The crystal** in the wall whose open front is farthest from the breakthrough.
- Tiles: `src/content/deep.ts` `KIND`, `KINDS` (opaque, walk, reflect %, water), `DETAIL` bits (timber, rail, cart, vein, straws), `LEVEL` (every number of the rule, tuning). `walkable(l, i)` (its kind, and no cart); `distances(l, from, pass)` (4-way steps). Noise: `src/sim/deep/noise.ts` (`valueNoise`, `tileRoll`, on core's `hash2`: no stream).
- **The light's view:** `src/sim/deep/light.ts` `lightGrid(level)` (opaque, reflect from the kinds), `glowSources(level)`: each glow-worm tile a weak source (`GLOWS.worm` × its count), the day at the adit's mouth (`GLOWS.day`), and the crystal's rest glow at its front. The light the crystal holds is a source of its own, from the state ([05-flames.md](05-flames.md)). `src/content/light.ts`: `FLAMES` (torch, lantern, candle at full, carried and open: power, radius, colour, and how each is drawn), `GLOWS` (with `held`, the crystal's drunk light), `AIR`, `SEE`, `EXPOSURE` (all tuning).
- **Drawn:** [04-look.md](04-look.md).
- Checked: `tests/level.test.ts` on 60 seeds (rock edge but the mouth, everything walkable reachable from the mouth, a pool, one crystal, formations, glow-worms only in still air, rails only on dug floor); 2,000 seeds were tried by hand, all whole, about 0.4 ms a level.
- **Gotcha:** the level is small (about 300 open tiles of 2,560): one chamber and the mine. The ten-minute descent of M0 may want more; the numbers are in `LEVEL`.
- **The crystal holds light** (SPEC 8.7, M0 item 8): it drinks the flames' light falling before it and gives it back over about a minute, a source in the sim (`GameState.crystal`, [05-flames.md](05-flames.md)). It is drawn by what it holds.
- **The draught** is worked out from the level once, never changing it (`src/sim/draught.ts`, [05-flames.md](05-flames.md)): still wherever the glow-worms' rule calls the air still.
