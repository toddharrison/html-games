# T11. Escorts and other defenders

Part of the armored train spec (§T); the index is [SPEC.md](../SPEC.md).

*(user: hovercraft escorts.)*

- **Escorts:** 2 / 3 / 3 hovercraft (normal / strong / objective) start with the train. They use the existing raider behavior unchanged: wait wide on a flank (on water when there's some), make a pass across the Behemoth's rear quarter at a drone, the trailer, or the rear armor, break off, and go again.
- **Alert waves** run on the usual clock and budget, but in an Intercept every wave is **hovercraft only**: they're the one unit that can keep up with a running fight and cross the rivers.
- **Placed defenders** (posts along the route) are 0.3× the doctrine's size: the train is the fight. The biome's own hazards (minefields, fuel tanks, hedge guns, and so on) are as usual.

# T12. Objective, rewards, and how it ends

- **The objective is a share**, like Breach and Chase (SPEC §4.4). The mode's bonus is **+90 salvage**; each engine destroyed banks its share (a quarter, on a normal train) the moment it dies, on top of its own kill salvage. An engine **stranded behind a wreck** (§T8) banks its share too, without its kill salvage.
- **Train stopped** (the last engine destroyed or stranded, or the train derailed, §T9): any shares not yet banked are banked at once. Banner: *Train stopped*.
- **The train gets through, an engine at a time:** each engine that passes the extraction line has escaped and its share is lost (as a Chase hauler's is); it goes on pulling the vehicles behind it off the field. Banners: *An engine got through*, and for the last one *The train got through*. As in every mode, missing the objective never ends the run.
- **Extraction.** The battle still ends when the Behemoth crosses the extraction line. Once the train is stopped, **or has got away off the far end** (rework: the line is 12500 units long, and there's nothing left on it to chase), the extraction line is pulled in to 600 units ahead of the Behemoth (never beyond its original place).
- **Detonation:** a Behemoth that dies beside the train takes cars with it, and they count (SPEC §5.1).

# T13. HUD, feedback, and audio

- **Objective row** (left panel, where Breach and Chase show theirs): `Engines 1/3 33%`.
- **Train strip** (new; **hidden for now**, user, Nov 24: "we also don't need the train indicator on the left, hide it for now, i may change my mind, don't remove it"; `TRAIN_STRIP_SHOWN` in render/hud/trainStrip.ts turns it back on): a narrow column down one side of the battlefield, one pip per vehicle, front at the top. Each pip is colored by integrity (green, amber, red; an empty frame for a wreck), with a letter or glyph for its type and a heavier mark for engines. A bracket shows which vehicles are in the frame, a notch shows where the Behemoth is along the train, and abandoned cars flash until they blow. The train is longer than the screen, so this is how the player finds the engines. *As built* (`render/hud/trainStrip.ts`): down the field's edge on the line's narrow side; letters `E R G D C H K M T F A B` (engine, railway gun, gun, twin gun, autocannon, howitzer, rocket, missile, troop, flinger, ammo, boxcar); engines framed in white, the railway gun in amber; a wreck is an empty frame, a vehicle gone a blank slot; abandoned cars flash until they blow. The longest train (41 vehicles) fits at 7 pixels a pip.
- **Edge arrows:** amber arrows point to engines that are off screen (the existing objective arrows).
- **Banners:** *Armored train ahead* (at the start, with the first shell), *Engine destroyed 25%*, *The train is cut in two / 9 cars pile into the wreck*, *2 engines stranded 75%*, *5 cars abandoned behind the wreck / Scuttling charges set: get clear*, *Track cut*, *Train derailed*, *Train stopped*, *The train got through*.
- **Railway gun:** the target zone drawn on the ground (ring and closing disc), an incoming whistle, a heavy burst, a crater.
- **Audio (placeholder synth)** *(user, Nov 24: "add train sounds for atmosphere")*, *as built*: the wheels' clatter over the rail joints, whose tempo follows the train's speed, with the rumble of its weight under it, heard from the nearest vehicle still rolling; the beat of the nearest pulling engine's exhaust, quicker the faster it goes; a three-note steam whistle as it pulls out of the station and every 24–44 s after, from the lead engine, heard however far ahead it is; steel shrieking and a crash for every vehicle that leaves the rails; brakes squealing when the train is stopped with its wheels still on the track; an alarm when cars are abandoned; the railway gun's distant boom then whistle. A train theme is in the music backlog (TODO "Themes for the other big enemies"). **Second pass** *(user, Nov 24: "add more sound effects for the train, whistles, a bit louder rail sounds")*, *as built*: the wheels are about 3 dB louder; the whistle has **signals** (two long pulling out; on the run a short and a long, the crossing call of two long, a short, and a long, two short, or one long; one long blast going into a tunnel; a run of short blasts when the train hits the hull) and sounds every 16–30 s; **attack trains have a shriller whistle of their own** (two short and a long as one comes up, then every 8–14 s as it passes), so the two kinds of train can be told apart by ear; the **slack running in** down the couplings when a train strikes the hull or cars are left standing; an engine destroyed **blows off its steam**, its whistle sagging to nothing; and a train **in a tunnel** fades to a dull rumble.
- **Art (placeholder, generated in code):** engine, ten car types, the railway gun, their burnt-out wrecks, the `track`, `ballast`, and `railBridge` tiles. Cars turn with the line.

# T14. Implementation notes

How the design maps onto the code. **Written before the build and not kept up with it** (the suggested state below predates the rework: there are no hulks, cut-loose sections, or halted pieces now). `docs/FEATURES.md` has the as-built pointers for each system.

**New files**

- `src/content/trainCars.ts`: the car table (§T6) and the train layouts by strength. Each armed car is described with the same fields an enemy unit uses (class, arcs, `turrets`, weapons), so a car is an `Enemy` like any other.
- `src/sim/train.ts`: `TrainState`, `createTrain(seed, strength, threat, doctrine, line)`, `stepTrain(w, dt)`. Pure, no Phaser.
- `src/sim/railLine.ts` (or inside `sim/terrain.ts`): the line as a function of the battle seed and recipe, sampled into a polyline with cumulative arc length. Both the terrain painter and the train read the same line.
- `tests/sim/train.test.ts`, `tests/sim/railLine.test.ts`.

**Suggested state**

```ts
interface TrainState {
  line: RailLine;              // polyline + arc lengths; pointAt(s) -> { x, y, heading }
  vehicles: TrainVehicle[];    // front to back; fixed for the battle
  pieces: TrainPiece[];        // coupled runs of vehicles; one piece at the start
  speed: number;               // the running pieces' shared speed
  outcome: 'running' | 'stopped' | 'through';
}
interface TrainVehicle { enemyId: number; car: TrainCarId; section: number; offset: number; state: 'coupled' | 'cutLoose' | 'derailed' | 'halted' | 'gone' }
interface TrainPiece   { first: number; last: number; s: number; speed: number; state: 'running' | 'coasting' | 'halted'; fuse: number | null }
```

- A vehicle's `Enemy` gets its position, heading, and velocity written by `stepTrain` each tick, before `stepEnemies`. Give train vehicles a behavior that returns no movement goal (a new `rail` piece in `content/behaviors.ts`), so navigation never moves them. Their weapons, targeting, damage, facing armor, salvage, and kill events are the ordinary unit code.
- **Pace** (§T5) needs the Behemoth's cruise from treads and load but not terrain: the same derivation in `sim/behemoth.ts` that `sim/objective.ts` deliberately bypasses for the convoy (see the comment near its "rated cruise" line).
- **Step order** inside `stepTrain`: (1) target speed from engines running and the Behemoth's cruise, eased; (2) advance each running piece along the line, coasting pieces by their own deceleration; (3) derailment checks at each running piece's front; (4) cut-loose checks (§T8 rule) and fuses; (5) write vehicle transforms; (6) end-of-line and stopped checks.

**Reuse**

| Need | Existing piece |
|---|---|
| Mode plumbing, shares, banners, objective row, amber arrows | `content/modes.ts` (`BattleModeId`, `MODE_IDS`, `MODES`), `sim/objective.ts` (`createObjective`, `startObjective`, `stepObjective`, `objectiveTaken`, `objectiveBonus`). Adding `'intercept'` to `BattleModeId` makes the compiler list every table that needs an entry. |
| Gun car turret | `EnemyDef.turrets` (`EnemyTurretDef`, built for the siege tank) and the Breach gun emplacement's weapon |
| Railway gun | `WeaponDef.barrage` (`{ radius, flight }`) and the field battery's zone marker (`render/views/barrageView.ts`) |
| Mine flinger | The barrage's aiming for where to throw; `Mine`, `stepMines`, `triggerMine` in `sim/trailer.ts` for the mine itself |
| Scuttling and ammo-car blasts | `blast` and `hullBlast` in `sim/trailer.ts`; the bomb truck's strobe; `burnWreck` in `sim/fire.ts` |
| Too big to crush, heavy ram | The siege tank's ram rule and `resolveBehemothCollisions` in `sim/collision.ts` |
| Escorts and hovercraft-only waves | `sim/ai/raider.ts` unchanged; filter the wave mix in `sim/encounter.ts` (see `mobileMix` in `sim/spawner.ts`) |
| Bridges falling, vehicles lost with a span | The existing `bridge` span rules in `content/terrain.ts` and `sim/hazards.ts` |
| Rail painting | `railRows` and `paintColumn` in `sim/terrain/chunk.ts` (today's cosmetic rails); rivers currently paint over rails, so the bridge is new |
| Map node, intel, save | `sim/sectorMap.ts`, `scenes/MapScene.ts`, `render/oldPictures/mapArt.ts`; check `save/runSave.ts` for stored mode ids (bump the save version if needed) |

**Tuning** goes in `tuning.ts` as one `TRAIN` block (pace shares, easing, start gap, fuse, ripple, coast, derail brake, wreck scatter, ram numbers, extraction pull-in) and `TERRAIN_GEN.railLine` (mean row share, knot spacing, wander, slope, forced rivers). Per-car numbers live in `trainCars.ts`.

**Practice URLs** (add to `src/config.ts`): `?mode=intercept` (exists as a parameter; add the value), `?train=engine,gun,ammo,box,…` to force a layout front to back, `?terrain&mode=intercept` to preview the line.

**Sim rules to respect:** nothing in `sim/train.ts` may assume a screen direction; all randomness (layout, wreck scatter) comes from seeded streams of its own so existing battles' seeds are unchanged; "in frame" uses the sim's frame (`sim/frame.ts`), not the renderer.

# T15. Build order

Seven steps, each a session that ends playable and tested. Stop after each for the user's playtest (add it to the playtest queue, PLAYTEST.md, and move the finished step to FEATURES.md).

**Reworked (Nov 24, `d8edcca`)** at the user's direction: a longer train, the pace, wrecks and pileups in place of hulks and cutting loose, four new cars and a budget of its own, the service road; see the status note at the top, and FEATURES.md §9 "Armored train rework". Its tests are in `tests/sim/train.test.ts` and `tests/sim/trainCars.test.ts`.

**Done (Nov 24, `2bb609d`): steps 1, 2, 5, and 7.** Of step 2, the train strip and the objective row's place were split as planned. Of step 7, there are banners and two radio and alarm cues but no train sounds, and no bot balance pass. **Done (Nov 24, `ee45bf9`): steps 3, 4, and 6**, as the sections above say (*As built*), with tests in `tests/sim/trainCars.test.ts`. **Still to do:** train sounds (wheels, whistle, couplings, the derailment, a deeper whistle for the railway gun) and a theme, an autopilot balance pass (the autopilot still plows up the track, §T18 Q11), and the merge (§T17).

1. **The line.** `railLine`, the `track` and `railBridge` materials, the railbed and bridge guarantees, placeholder tile art, the terrain preview. *Tests:* over 50 seeds × every biome × every approach, the track is unbroken from the first column to the last; slope, edge clearance, and railbed rules hold; every river column on the line is a `railBridge`; at least one river exists; the lane's center is ≥ 5 rows from the track; other modes' terrain is byte-for-byte unchanged for existing seeds.
2. **A train that runs.** `trainCars.ts` (engine and boxcar only), `train.ts` movement and pace, placeholder sprites that turn with the line, `?mode=intercept`, vehicles as enemies that take damage and leave hulks, engines slowing the train, the objective (shares, stopped, got through), the objective row, the extraction pull-in. *Tests:* vehicles keep their spacing through curves; pace follows the table for each count of engines; a Behemoth at the overload floor still gains at cruise; a cruising bot reaches the front within 10% of the line's end; the three outcomes bank the right salvage.
3. **The train strip and collisions.** The HUD strip, heavy rams on cars, too-big-to-crush engines, the train running into the hull. *Tests:* each row of §T10.
4. **Armed cars.** Gun, missile, troop, mine flinger, ammo car; building a train from threat and doctrine; dormant off screen. *Tests:* the builder spends the budget front-heavy and deterministically; nothing fires from outside the frame; the ammo car's blast hits its neighbors.
5. **Cutting loose.** The §T8 rule, coasting, the fuse and ripple, no salvage for scuttled cars, chain breaks from ammo cars and rams, gaps. *Tests:* each case in §T8 (tail engine dies; middle engine dies first, then the tail; ammo car splits a section; a piece ahead of all running engines is pushed, not cut).
6. **The railway gun.** §T7 in full. *Tests:* silent inside 300; half damage to its own side; never damages track.
7. **Track, derailment, and the node.** Breaking track and bridges, the shield within one tile of the train, derailment and the pileup, halted pieces; then the map node (weights, one per sector, icon, intel), escorts and hovercraft-only waves, 0.3× posts, banners and sounds, a demo-bot pass for balance numbers. *Tests:* each rule in §T9; the map never draws two Intercepts in a sector; then merge the spec (§T17).

# T16. Numbers in one place

All provisional.

| Group | Values |
|---|---|
| Line (`TERRAIN_GEN.railLine`) | 2.5× battle length (12500); mean row 27% across; knots every 24 columns; wander ±2 rows; ≥ 3 rows from an edge; level 8 columns either side of a river; a step crossed over 3 columns; rock ≥ 2 rows off; second track 2 rows off on the narrow side, gravel between; lane ≥ 7 rows away; service road 5 rows wide (the lane), cleared, forded; rivers forced near 35% and 70%; station 24 columns from column 4 |
| Tiles | `railBridge` 300 HP, no weight limit, 3 tiles wide; track and ballast break at the cratering threshold (only the train's own track cuts the line); shield radius 1 tile round any vehicle |
| Train (`TRAIN`, `TRAIN_CARS`, `TRAIN_LAYOUT`) | Starts at rest, start gap 200; engine 52 × 22 (radius 15), car 38 × 18 (radius 13), coupling 4; sections 4 / 5 / 5, cars per section 6 / 6 / 7 |
| Pace | 0.75 × present **top speed** × (0.78 + 0.22 × running ÷ total); eases at 8 units/s²; brakes to a stop at 10 units/s² |
| Cars | HP, cost, salvage per §T6; troop rockets range 110; mine every 6 s, 3 s lead, armed after 0.5 s, 5 live; ammo car blast 60 / 90 |
| New cars (as built) | Twin gun: 2 × fortress gun, 190 HP, cost 3.5. Autocannon: 4 × 2.5 every 2.6 s, range 220 (max 230), cost 1.5. Howitzer: zone 26, flight 2.6 s, 2 × 14 (blast 14), every 8 s, range 90–330, cost 2.5. Rocket: 6 × 4 (blast 5) every 6 s, spread 0.1, range 250, cost 2 |
| Budget | 8 / 12 / 16 by strength + 1.15 × the node's threat; split by weights 1.5 (lead) to 0.75 (tail); ammo cars 2 / 3 / 3, not charged |
| Railway gun | Every 11 s; zone radius 40; 3.5 s flight; 45 damage, half at the edge, a quarter to deck mounts; half to its own side; minimum range 300; first shell at 4 s; magazine blast 70 / 100 |
| Wrecks and pileups (`TRAIN.derail`) | −6 units/s per vehicle that piles in; the rest stops under 10 units/s (seven vehicles from full pace); each rides 40% of its length up into the last; wrecks 10–34 units off the line, alternate sides, up to 75° turned; a blast 34 / 28 as each lands; 60% cook off 1–5 s later (30 / 22, with fire); wrecks burn 16 s; half salvage; none in a river |
| Leaks (`TRAIN.leak`, `OIL`) | Plasma 25% of wrecks (an engine 60%), else oil 45%; 2–4 spots, one every 0.4–1.4 s, 14–44 units from the wreck; plasma pool radius 11, 9 s, 6 a second; oil slick radius 9–15, soaks away in 45 s, burns 9 s once lit |
| Attack trains (`TRAIN.raid`, `MODES.*.train.raids`) | Engine + 2–3 armed cars; pace 2 × present top speed (1.12 until Nov 29, 2026; the user: "faster than the tank at full speed ... probably double") until it's beside the hull, then the hull's speed: it stays abreast until destroyed ("they should not speed off, but zoom up to range to attack"); mostly one at a time on either rail ("they should use both rails"), one start in five followed 3 s later by a second on the other rail ("two trains side by side only occasionally"); start 190 behind the frame. Intercept: second track, first at 45 s, then every 50–70 s, 35% with a caboose. Gauntlet: either track, first at 6 s, then every 13–19 s, 7 / 9 / 11 of them, 40% with a caboose |
| Crossovers (`TRAIN.crossovers`, `railLine.crossover`) | At 20% and 53% of the line; 18 columns across; the middle half underground (8 columns); portals 2 columns deep; no river within 33 columns |
| Scuttling (`TRAIN.scuttle`) | Fuse 3 s; ripple 0.25 s a car, tail forward; blast 40 / 50; no salvage |
| Collisions | Train into hull (ahead of its nose): 20 to the arc (60 until Dec 6, 2026; or the trailer wrecked instead), 10 treads (15 until Dec 6); 90 to the train's front vehicle; train speed −30%, easing back; hull shoved at 80/s until 8 clear; 2 s between strikes. Hull held at a wreck's face 2 s: it grinds through |
| Armed cars (as built) | Gun car: fortress gun, range 270. Missile car: launcher missiles in pairs, range 300. Troop car: tread rockets ×2, opens at 110, 2 squads. Mine flinger: every 6 s (retry 0.5), 3 s lead, 1.2 s flight, 0.5 s lying, 5 live, range 260 |
| Railway gun (as built) | 68 × 20, radius 18, 320 HP, ×0.8 all round, ram 60; range 300–1200; tile damage 200 |
| Forces | Escorts 2 / 3 / 3; waves hovercraft only; posts 0.3× |
| Objective | +90 bonus, an equal share per engine destroyed or stranded; extraction pulled in to 600 ahead once the train is stopped or through |
| Map | Mode weights Assault 2, Breach 1, Chase 1, Intercept 0.6; one per sector; never the opening battle |

# T17. Merging into the main spec (when signed off)

- **§7.3 Armored trains:** replace with §T4–§T10 (drop "may stop, and can reverse", "driving along rails damages them", and side-ramming a car off the rails). §4.2's "the Behemoth cruises at its own pace" needs a line: an Intercept is fought at a surge.
- **§4.4 Battle modes:** add the Intercept row and its implemented paragraph (§T1, §T5, §T12).
- **§3.1 The map:** mode weights and the one-per-sector rule (§T2).
- **§4.5 / §4.6 Terrain:** `track`, `railBridge`, the railbed (§T3, §T9).
- **§7 roster:** the armored train row; **§13.1:** car types built.
- **§15:** a decisions row "Armored train (M4)". **§16:** whatever is still open from §T18. **§17:** the ideas in §T19.
- **README.md:** a line if the public summary lists modes.
