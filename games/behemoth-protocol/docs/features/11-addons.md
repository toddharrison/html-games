# 11. Add-ons, trailer, and drones

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Add-ons: plow, outboard treads, sponsons
`M2` · `initial` · `playtest: approved` · SPEC §5.5, §15 "Add-ons (M2)"
Armored prow (now the ram plow, below), outboard treads (a second tread set: more capacity, wider hull), left/right sponsons (an M hardpoint each). Shown on the sprite, schematic, and cutaway; 1–2 offered per depot.
- `content/addons.ts` (`ADDONS`: plow / treads / mount kinds), `ChassisDef.addonMounts` (slot, `widen`, anchors).
- `sim/behemoth.ts`: `b.addons`, `hardpointSlots` (chassis + add-on slots), `treadSets` / `treadDrive` (hp-weighted speed scale) / `treadIntegrity` (total, for the HUD), `hullWidth` (footprint, AI, deflect), `ramRating`, `pickTreadSet` / `damageTreads`. Immobilized only when every tread set is gone.
- Depot: `DepotState.addons`, `installAddon` / `removeAddon`, add-on repairs (`perHp.plow`), `slotsOf`; `loadOf` restores a Behemoth (previews go through `applyAction`).
- Render: outboard pods, the plow (charred stub), and sponson housings in `BehemothView`; schematic 48×60 with per-slot boxes (`SLOT_BOX`, `ADDON_BOX`); cutaway belt/prow/sponson boxes.
- Includes a 56-wide-hull rock regression test (no crumbles).

## Ram plow
`M2` · `initial` · `playtest: approved` · SPEC §5.5, §15 "Steering and front armor" (step 3 of 3)
The armored prow, renamed (it clashed with the Prow hardpoint) and made ram-only. Fire skips it; rams, plowing, and rock-face scraping wear it first, then spill into the struck front half. 80 integrity, ram gear 0.6, 35 t, 120 salvage (was 40 t, 150).
- `PlowAddon` (`kind: 'plow'`, id `ramPlow`) replaces `PlateAddon`. `wearPlow(b, amount, events)` (behemoth.ts) emits `componentDamaged` (HUD flash, alarm check) and `componentDestroyed`; `damageArmor(b, arc, amount)` is now the zone alone (no events argument).
- Render: `BH.plow`, `bh_plow`/`bh_plow_stub`, cutaway `L.plow`; `BehemothView.onRam()` (on `collision` events) shakes and flashes `plowPlate`. Depot stats: "Takes 80 ram damage (not fire)". `DEPOT.perHp.plow`.
- Run save v5 renames `armoredProw` to `ramPlow` on the Behemoth and in the depot stock.
- Bot numbers are in SPEC §15 "Steering and front armor": it still lifts end-of-battle front armor from ~48% to ~82% (rams hit hard), and it loses only 15–30 integrity a battle.
- **Limits:** ram gear's "adds damage to whatever you hit" (SPEC §4.2) only matters for units that survive a ram (`ramDamage`: the siege tank so far); everything else is still crushed outright. Enemy Behemoths and train cars will use it too.

## Plow upgrades: Harden and the Breaker
`M4` · `f97515c` · `playtest: approved` · SPEC §4.2, §5.5, §5.6, §15 "Plow upgrades", §16 Q43
User request (Nov 25, 2026): "let's add an upgrade to the plow that allows the behemoth to crush rocks instead of being redirected left or right. also we should be able to upgrade the durability of the plow". The ram plow takes two mods at a depot (click it): **Harden** (+20% integrity a level: 80 to 96, 112, 128; 40/60/90 salvage, 2 t each) and the one-level **Breaker** (110 salvage, 6 t). With the Breaker, while the blade holds, rock at the nose is broken and flattened instead of turning the hull aside; each tile costs a ram, the blade first.
- Content: `PartKind` `'plow'` (content/upgrades.ts); `TRACKS.harden.on` includes it; `TRACKS.breaker` (`on: ['plow']`, `max: 1`; `per` is unused, it's on or off); `DEPOT_TRACKS.breaker` `[110]`; `PlowAddon.breaksRock` (content/addons.ts: set only by `fitAddon`, never in the table); a new obstacle class, `rock`, in `OBSTACLE_CLASSES` (speed dip 0.2, treads 3, armor 8, shake 0.7). No tile has that class: rock is still `immovable` to everything else, and `rock` is what one broken tile costs.
- Sim: `fitAddon` (sim/upgrades.ts) applies Harden to a plow's `hp` and sets `breaksRock`; the mods are filed under the add-on's id, `ramPlow`. `breaksRock(b)` (behemoth.ts): a plow with the flag and integrity left. In `deflectOffRock` (collision.ts) a head-on rock tile is, with a breaker, `Terrain.smash`ed (straight to `flattened`, one `tileChanged`) and charged with `applyObstacle(b, 'rock', …)` at the middle of what the nose covers of it (so `damageFront` wears the blade, then the struck front half); `breaksRock` is checked again after every tile, so a blade spent part-way across a face leaves the rest to deflect. Depot: `partKind` gives the plow `'plow'`; `partMax`, `scaleHp`, `removeAddon`, and `addonResale` already covered add-ons (a Harden level keeps the blade's share of integrity; the mods sell back with the plow at 65%).
- Render and audio: nothing new. A `collision` with `obstacle: 'rock'` plays the ram sound at `RAM_SIZE.rock` 0.9 (audio/cues.ts) and throws the heavy plow debris (TopDownBattleScene); the `tileChanged` gives the rock collapse sound and dust. A flattened rock tile is drawn as `building_flattened`, as rock ground down by the boxed-in failsafe always was.
- UI: the plow's depot panel has a mod row (`Harden 0/3`, `Breaker 0/1`), and "crushes rock" among its figures once fitted. The autopilot (`tileCost`, input/demoBot.ts) prices rock as the `rock` class when `breaksRock`, not as a wall.
- Practice: `?addons=ramPlow&mods=ramPlow.breaker:1,ramPlow.harden:3`; at a depot, `?seed=5&depot=2&addons=ramPlow`.
- Tests: `tests/sim/plowUpgrades.test.ts` (the depot's tracks, Harden's share of integrity, the Breaker's price and weight, resale and the save; in battle: straight through a wall, a tile's cost, no Breaker, a spent blade, a blade that gives out part-way, rock alongside).
- Numbers (a Class II with a stock plow on cleared ground, straight through a wall): at cruise a ridge 1, 2, 4, 8 tiles deep costs 6, 11, 21, 40 of the blade's 80 and 2, 4, 8, 15 tread integrity, and slows the hull from 34 to 26, 24, 22, 21; at a surge (61) it costs 10, 19, 32, 52 and 4, 7, 12, 20. The autopilot keeps to the rock-free lane: over 24 battles it broke 1.3 tiles a battle and extracted from 22 with or without the Breaker.
- **Gotcha:** a test in heavyRefits.test.ts holds the Auto link (240) to more than twice any other mod level's price. The Breaker was 150 at first and failed it, hence 110.
- **Gotcha:** rock collides with the *ground box*, not the hull box, so the gap cut is as wide as the tiles the ground box touches (two or three on a Class II) and rock under the hull's overhang either side stands, as it always passed under it.
- **Limits:** a train's engine and the railway gun (`deflectOffBody`) still deflect the hull. Nothing shows the Breaker on the sprite, the cutaway, or the HUD (only the depot panel's "crushes rock"). No balance pass (SPEC §16 Q43).

## Blowout panels
`M2` · `initial` · `playtest: approved` · SPEC §5.1, §5.5
An add-on (10 t, 100 salvage, 30 integrity): while intact, a magazine cook-off vents up through the deck. The rounds are still lost, but nothing inside or in the armor is hurt; the panels blow off (destroyed) and protect nothing until repaired at a depot. Incoming fire never picks them.
- `PanelsAddon` (`kind: 'panels'`), `DEPOT_ADDONS.blowoutPanels`, `DEPOT.perHp.panels`, `addonMounts.blowoutPanels` anchors (-8, ±8).
- The spec's "only the top armor takes a share": the hull has no top zone, so the panels themselves take it (they're spent).
- Render: `bh_panel`/`bh_panel_open` (BH.panel) either side of the spine in `BehemothView`; schematic boxes beside the magazine; cutaway `L.panels` (a plate in the deck between the spine and the turret; open hatch when blown).

## Dorsal turret ring
`M2` · `initial` · `playtest: approved` · SPEC §5.2, §5.5
`ADDONS.dorsalRing` (25 t; the slot id = the add-on id), `addonMounts.dorsalRing { turret: ring 'dorsal' at x −14, 90°/s; hardpoint 'dorsalRing' L }`, `DEPOT_ADDONS` 180. A smaller `bh_turret_dorsal` (+ stub) via `TURRET_ART`, drawn raised over the main ring. HUD schematic box between the flanks; cutaway box on a pillar (`deck`) over the spine.

## Coaxial mount
`M2` · `initial` · `playtest: approved` · SPEC §5.2, §5.5
`ADDONS.coax` (mount, 5 t), `addonMounts.coax` (slot 'coax' M, ring 'main', hull [10, 5]), `DEPOT_ADDONS` 60; fires where the turret points. Non-main ring slots are drawn inside their ring's rig (`Mount.onRing`). Add-on slot parts are picked before built-in ones in the cutaway.

## Trailer
`M2` · `initial` · `playtest: approved` · SPEC §5.5, §15 "Trailer (M2)"
A frame (armor, mass) with 2 module bays; modules install like weapons. It's a physical target behind the hull. Hold Q to jettison it: it becomes a proximity mine in the track. Wrecked in tow, it cooks off (the hull's rear takes a share); the blast grows with its contents. Modules: missile pod, ammo bunker, auxiliary generator (and the drone bay below).
- Content: `content/trailer.ts` (`TRAILER_MODULES`: pod / bunker / generator / droneBay kinds; `DEPOT_MODULES`), the `trailer` add-on (`TrailerAddon`; hitch in `addonMounts.trailer`), `podMissiles` weapon (not sold), `MASS.towed` 0.5, `TRAILER_MINE` in tuning.ts.
- `sim/behemoth.ts`: `b.trailer: TrailerState` (pose, armor, `frame` = the add-on's integrity object, `bays: BayState[]`, status hitched/jettisoned/wrecked), `hitched(b)`, `placeTrailer`/`hitchPoint`/`trailerToWorld`/`inTrailer`. Pods are hardpoints `bay0`/`bay1` (position `'trailer'`; a pod bay's integrity IS its hardpoint's). `loadMass` counts the towed share.
- `sim/trailer.ts`: `stepTrailer` (follow, bunkers, jettison, wreck), `hitTrailer`, `trailerBlast`, `stepMines` (`w.mines`), `triggerMine`/`mineAt` (projectiles.ts checks them; splash triggers too).
- Jettisoned/wrecked trailers drop out of the snapshot. Depot: `installModule`/`removeModule`, `bayPart`, trailer armor in `repairArmor`, bunker rearm per load; `fits` refuses pod slots.
- Render: `render/trailerView.ts`, `TR` + `tr_*` textures, `trailerPartAt` + trailer components in `ComponentFx`, HUD schematic trailer box + readout + LOST/RELOAD/DROPPED, cutaway trailer at negative x (`cutawayRear`).
- **Limits:** salvage motes home on the hull's center, so with a trailer they fly over it.

## A looser tow: the bar pivots under the hull
`M4` · `7c7bb67` · `playtest: approved` · SPEC §5.5, §15 "Playtest notes (Nov 29)", §16 Q51
User's playtest note (Nov 29, 2026): "when i turn back and forth the trailer thrashes back and forth. it's connection should be looser and prevent or reduce this visual".
- Why it thrashed: the hull turns about its center, so the hitch on its rear swings 21 units out the other way on every turn, and the trailer's center was only 23 behind it. Measured with the steering hard over each way every 0.35 s: the trailer turned at up to 447° a second and hit its 50° limit both ways.
- `towPoint(b)` and `towReach(b, t)` (sim/behemoth.ts): the bar pivots `TRAILER.pivot` (1) of the way from the hitch to the hull's center, and the trailer's center is that much further back, so straight behind it sits where it always did. `placeTrailer` and `stepTrailer` use them. Same test after: 25° a second at most (super-heavy trailer: 255 → 22).
- Render (render/trailerView.ts `reachBar`): the tow bar is drawn from the front of the bed to the hitch on the hull's rear, turned and stretched to the gap (6 units straight behind, about 25 at full lock).
- Tests: tests/sim/trailer.test.ts (it keeps its reach from the pivot and its swing limit; straight behind it's a tow bar off the hitch; weaving three times a second turns it under 60° a second).
- **Gotcha:** `hitchPoint` is still the hitch on the hull (the bar's far end, and the test's reference); nothing in the sim steers by it now.
- **Limits:** it takes about 1.5 s to line up behind after a turn (it was under half a second); at full lock with outboard treads the bed's front corner can sit under the rear of a tread pod; `frameFocus` and `tailX` still assume it's straight behind.
- **The tow hitch** (aa113ed, the user's note on playtesting this, Dec 6, 2026: "there is a gap between the towbar and the back of the tank. should have a small metal triangle anchor there"): the hull's body is 56 long but its treads and the hitch (`addonMounts.*.hitch`, x −32) reach 64, so the bar ended 4 px behind the rear plate. A steel A-plate, `bh_hitch` (`BH.hitch` 7×11, render/placeholder.ts), sits under the hull with its pin on the hitch and its base under the rear plate, shown while a trailer is in tow (`hitched(b)`; gone after a jettison). `BehemothView` in render/compositor.ts. Checked in a headless screenshot.

## Bigger trailers
`M4` · `72d36fb` · `playtest: approved` · SPEC §5.5, §15 "Heavy refits", §16 Q42
User request (Nov 24, 2026): "we need larger trailers with 3 or 4 slots". Two more trailers: the **heavy trailer** (3 bays) and the **super-heavy trailer** (4 bays, as long as the hull). They're add-ons of their own; a Behemoth tows one, and buying a bigger one over the one in tow swaps it in with its modules.
- Content: `ADDONS.heavyTrailer` (45 t, frame 95, armor 80, 49 long, blast 40/60) and `ADDONS.superTrailer` (60 t, 120, 100, 64 long, 44/70), bays 15 apart; `trailerOf(addons)` (content/addons.ts: the trailer among some add-ons); a hitch for each in `CHASSIS.class2.addonMounts`; `DEPOT_ADDONS` 220 (`gen: 2`) and 300 (`gen: 3`).
- Sim: nothing names `ADDONS.trailer` any more: `hardpointSlots`, `hitchPoint`, `createBehemoth` (which keeps the first trailer listed), the save check (two trailers refused), the attract mode's loadouts (`demo.ts` tows any one), `mapEvents.ts`. `bayName(index, count)`: Front, Mid, Rear; or Front, Bay 2, Bay 3, Rear. In battle the frame's component id is still `'trailer'` whatever its size (events, the HUD, `statusFx`); the camera's focus already followed the trailer's length (`frameFocus`).
- Depot: `trailerDef(s)` (the one in tow). `installAddon` with a trailer in tow: refused unless it has more bays (`No bigger`); priced net of the old frame's resale; the add-on is replaced in place, armor and frame arrive whole, bays keep their modules (pods keep their hardpoints `bay0`…). `openDepot` never offers a trailer no bigger than the one in tow, and stocks modules when any trailer is in tow or for sale. The panel says "Swap in the heavy trailer" and that the modules move across.
- Render: `trailerArt(def)` (placeholder.ts) names a bed and a tread sheet per trailer (`tr_body_<id>`, `tr_tread_<id>`, sized to its length, with a `_stub` for the wreck decal: `TrailerView.wreckKey`); the depot profile lays out any number of bays (`trailerLayout` in cutaway.ts: two on the bed and the rest stacked above them on a rack, below); the HUD schematic's bays share the body (`bayBox`).
- Tests: `tests/sim/heavyRefits.test.ts` "bigger trailers".
- **Gotcha:** an add-on's id is no longer enough to tell there's a trailer: use `ADDONS[id].kind === 'trailer'`, `trailerOf`, or `trailerDef(s)`.
- **Stacked in the depot profile** (`f97515c`; user request, Nov 25, 2026: "the larger trailers should stack the items into a 2x2 grid instead of 4 horizontally in the depot view"): `trailerLayout` puts two bays on the bed and the rest above them on a rack (`rack`: a shelf and two posts per upper bay), every bay the standard 20 px wide. Bays fill a column at a time, the front one first and the bed before the rack: three bays are the front pair and one behind, four are a 2×2 (Front lower front, Bay 2 over it, Bay 3 lower rear, Rear over that). Every trailer is now the same length in the profile, and a bigger one stands taller. Before, three and four sat in one row on slimmer bays (17 and 13 px). Checked headless: `?seed=5&depot=6&trailer=missilePod,droneBay,ammoBunker,auxGenerator` (and with three modules, and with a `-` for an empty bay). Only the depot profile changed: in battle, and on the HUD schematic, the bays are still in a row along the bed.
- **Limits:** A full four-bay trailer weighs about 80 t on the treads; nothing stops one being hung on a stock hull. The trailer still rides over rock and never loads a bridge (TODO "Known bugs"), which shows more on one 64 long; what it crushes is §4 "Trailer crush".

## Twin turret
`M4` · `72d36fb` · `playtest: approved` · SPEC §5.2, §5.5, §15 "Heavy refits", §16 Q42
User request (Nov 24, 2026): "an option to replace the main turret with a twin mount turret, to be two L weapons". An add-on (220 salvage, 30 t, Gen 2): the main turret rebuilt wider with a second L slot on the main ring. The two guns sit either side of the centerline and turn together; on one trigger they ripple (§5 "Ripple fire").
- Content: `ADDONS.twinTurret` (a `mount`), `addonMounts.twinTurret`: its slot `twinTurret` (L, ring `main`, at hull [4, 5], 60 integrity) and **`moves`** (new on `AddonMount`): `turret` to [4, −5] and `coax` to [11, 0]. `hardpointSlots` applies every fitted add-on's `moves`, so a moved slot is a copy with the new mount.
- Sim: nothing else new. Its slot is on a ring without being the ring's own, so it's a `coax` to the upgrades (Harden only; the ring's Traverse stays on `turret`), and it's never Auto. Each gun fires along the ring's facing from its own muzzle, so shells land about 5 either side of the cursor.
- Render: `BehemothView` (compositor.ts) draws a barrel for every L slot on a ring (`Ring.barrels`: its own recoil, heat, and stub), at the slot's offset from the pivot, under `bh_turret_twin` (24 × 24) when a ring has two; the turret chars only when every gun on it is wrecked. HUD schematic: the two share the turret's box (`TWIN_BOX`). Depot profile: the second gun on the turret's roof (`slots.twinTurret`), and a dorsal ring stands 10 px taller to clear it (`twinLift`).
- Practice: `?addons=twinTurret` (a heavy cannon in the second mount; `&weapons=twinTurret:titanCannon,turret:titanCannon` for two titans).
- Tests: `tests/sim/heavyRefits.test.ts` "the twin turret".
- **Gotcha:** `h.slot` for a moved slot is not the object in `chassis.hardpoints`: compare slot ids, never identity.
- **Limits:** the top-down twin turret is the main one's shape scaled up (no art of its own), and the two barrels are hard to tell apart at a glance when the guns match. No traverse penalty for the extra gun.

## Drone bay
`M2` · `initial` · `playtest: approved` · SPEC §5.1, §15 "Drone bay (M2)"
A trailer module with 2 repair drones. They patch the most worn tread set from a 45 HP per-battle pool, draining 1 power/s each while out. Stray rounds and trailer blasts kill them; depots replace them. Once a battle they can revive an Immobilized Behemoth (~6 s of work under fire), which ends the last stand.
- `DroneBayModule` (content/trailer.ts: drones, pool, repairRate, launchBelow, power, droneHp/speed/radius, revive {work, fraction}); `moduleLoads(def)` = a bunker's loads or a bay's drones. `BayState.loads` = drones left, `BayState.pool` = per-battle repair HP (full at every `createBehemoth`/restore).
- `sim/drones.ts`: `stepDrones` (runs after the weapons, outside the `!destroyed` block), `Drone` entities in `w.drones` (docked drones aren't entities), `w.revive {work}` / `w.revived`, `droneAt`/`damageDrone` (enemy rounds check drones first), `blastDrones`. Drones hover `OUTBOARD` 4 units outside the pod anchors, or the hull edge would shield them.
- Revive → `endLastStand(w)` (lastStand.ts) → `leaveSiege` (ai/besiege.ts) resets every unit's AI memory. `hullToWorld(b, p)` is exported from behemoth.ts.
- Render: `render/droneView.ts` (`DroneViews`: sprite + shadow, sparks while working), `drone` + `drone_shadow` + `tr_droneBay` textures, HUD `drones` row (`2/2 45HP`, or `REV n%`), revive bar and messages, `droneLost` puff, cyan flash on revive.
- **Limits:** drones fly straight through everything, and only the siege tank's rear gun aims at them on purpose (user's call: stray rounds + splash otherwise; flak/AA enemies later).

---
