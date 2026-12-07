# 10. Depot

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Depot
`M2` · `initial` · `playtest: approved` · SPEC §8.2, §15 "Depot (M2)"
Actions (repair, rearm, install/remove from a seeded stock of 4–5) cost salvage plus one of 5 actions (`DEPOT.actions`; was 3 until Nov 2026, 0591825, playtest: approved). Full repair per action, priced by damage; armor is one action for every zone; install costs an action, remove is free. A side-on cutaway with clickable parts.
- `content/depot.ts` (`DEPOT_WEAPONS` pool with price/weight/roundPrice; `DEPOT` tuning in tuning.ts). `sim/depot.ts`: `openDepot` (seeded per depot), `quote` → cost or reason, `applyAction` (pure), `fits` = exact size match. `RunState.depot` is opened by `completeBattle`, cleared by `leaveDepot`, and validated in the save.
- `render/cutaway.ts` draws the cutaway (per-chassis `LAYOUTS`, `onHull` → armor). `DepotScene`: priced buttons with reasons, undo (Z), Enter twice to leave with actions unused, saves after every action.

## Trading actions in
`M4` · `7c7bb67` · `playtest: approved` · SPEC §8.2, §15 "Playtest notes (Nov 29)", §16 Q50
User's playtest note (Nov 29, 2026): "in the depot i should be able to turn in an action for some salvage, this should happen automatically when i exit the depot with remaining actions".
- `DepotAction` `{ kind: 'trade' }`: one action for `DEPOT.actionSalvage` (20; my number), refused with none left; it goes through `quote`/`applyAction`, so Undo takes it back.
- `leaveDepot(run)` (sim/run.ts) pays `unusedActionsWorth(run)` for every action left, supply caches' extra ones included. Not scaled by the difficulty and not counted in `earned` (a depot transaction, like resale).
- `DepotScene.drawFooter`: three buttons, Undo, `Trade action +20`, Roll out (28% and two equal shares of the panel; the labels shorten at 480). The roll-out warning reads "N actions unused: traded in for M salvage."; the help paragraph says so too.
- Tests: tests/sim/depot.test.ts "trading actions in".

## Scrolling For sale list
`M3` · `341df36` · `playtest: approved` · SPEC §8.2, §4.3
User request (Nov 23, 2026): a full depot (up to 5 weapons, 2 add-ons, 2 modules, 2 grades) ran off the bottom of the screen, since only 9 rows fit under the cutaway at 576×324. The list now shows the rows that fit; when there are more, the rows narrow and a gutter on the right gets an up arrow (first row), a down arrow (last row), each dimmed at its end, and a thumb showing which rows are in view. The mouse wheel over the list, the arrows, or the pad's right stick move it a row at a time.
- `DepotScene.drawStock` builds the rows, then draws the window from `stockScroll` (kept across refreshes, reset per depot); `stockGutter`, `scrollStock`, `STOCK_MARGIN`, `STOCK_GUTTER`. `src/input/listScroll.ts`: `clampScroll`, `WheelRows` (adds up wheel travel, 40 px a row; line-mode deltas count 16 px a line). `PadCursor` takes an optional `scroll` callback, fed by the right stick with the menu repeat (tests/input/listScroll.test.ts).
- Only the rows in view are built, so the pad cursor's D-pad jumps (`clickTargets`) never land on a hidden row; the arrows are click targets too.
- Checked headless: `?depot=3&seed=3&trailer=-` has 10 rows (wheel down, then the up arrow).
- **Limit:** the side panel doesn't scroll. A hardpoint with a shell choice, a rearm, and 4+ installable weapons could reach the footer; not seen yet.

## Fitted weapons greyed out
`M3` · `341df36` · `playtest: approved` · SPEC §8.2, §15 "New weapons (M3)"
User request (Nov 23, 2026): show weapons for sale that are the same as one already mounted in a different color, so the same weapon isn't replaced by accident. A For sale row for a weapon the Behemoth already carries is drawn greyed out (dim text and price, faint row) and says `fitted` in place of its binding; it can still be clicked, to put a second one on another slot. Installing a weapon over its twin is refused (`Fitted`), and its slot in the *Install on* list reads `(has one)`.
- `onBoard(snapshot, weapon)` and the `Fitted` check in `quote` (sim/depot.ts); `DepotScene.button` takes a `dim` flag (still interactive; hover keeps the dim alpha).

## Resale
`M2` · `initial` · `playtest: approved` · SPEC §8.2
Taking a part off pays back 65% of its depot price × condition (`DEPOT.resale`, floored; a wreck pays 0; mounts use their hardpoint's, pods their launcher's). Add-ons sell together with their mount weapon or trailer modules. An install or module swap credits the displaced part (net price; affordability uses the net). A `quote` with `salvage` < 0 is a payout (`payout` helper); buttons show `+N`.

## Partial repair
`M2` · `initial` · `playtest: approved` · SPEC §8.2
When the salvage left can't cover a full tread (any set) or armor repair, it patches as many whole points as it can buy (still one action). Armor gives every zone the same share of its damage. `Quote.partial`; labels "Repair treads to N%" / "Re-plate N% of the damage".

## Component upgrades (grades and mods)
`M2` · `initial` · `playtest: approved` · SPEC §5.6, §8.2, §15 "Component upgrades (M2)", §16 Q15
Core components come in Gen 1/2/3: a higher grade, found in the depot's stock, replaces the part (whole; the old one sells back) and is better but heavier. Parts take leveled mods (harden, traverse, plate, cap bank, load; up to 3, an action a level), always on offer. Run save v8.
- **Nov 22, 2026** (`7dfa568`, `playtest: approved`; user requests): a treads **Load** track (`TRACKS.load`: +8% capacity a level, 3 t; `DEPOT_TRACKS.load` 40/60/90; `PartKind` `treads`, which also takes Harden; `fitChassis` multiplies `massCapacity` by it), and **one Plate for both front halves**: `armorPart(arc)` files both under `armor.front`, `armorArcsOf(part)`, `ARMOR_PARTS` (content/upgrades.ts); `partMax`/`scaleHp` (sim/depot.ts) cover every arc of a part; the depot's armor panel shows the two halves on one Plate button. Save v13. Tests in `tests/sim/upgrades.test.ts`.
- Content: `content/upgrades.ts` (`GRADES` multipliers per core component and gen, `TRACKS` with `on: PartKind[]`, `Upgrades {grades, mods}`, `NO_UPGRADES`, `armorPart(arc)` = `armor.<arc>`, `gradeName`); prices in `DEPOT_GRADES` (how early each grade shows is the sector's odds now, not `minBattle`: "A weapon of every size, and generations by sector" below) and `DEPOT_TRACKS` (per level) in content/depot.ts; `DEPOT.gradeStock`, `DEPOT.maxModLevel` in tuning.ts. New optional chassis fields set only by grades and mods: `sensorReach`, `fireControl.spread`, `magazine.cookOff`, `HardpointSlotDef.traverse`.
- Sim: `sim/upgrades.ts` `fitChassis(base, upgrades)` returns the chassis with everything applied (returns `base` itself with no upgrades); `upgradeMass`, `modLevel`, `modScale`, `CORE_COMPONENTS`. `createBehemoth(..., upgrades)` builds from the fitted chassis and keeps `b.upgrades`; `loadMass` adds `upgradeMass`; `autoReach(b)` (sensor damage × grade reach) replaces `sensorRangeScale` for auto weapons; `fireControlSpread` and `cookOff` apply their grade; `mountTraverse` applies `slot.traverse`. A ring's traverse mod is filed under its main slot id and speeds the `TurretDef`.
- **Gotcha:** `b.chassis` is the *fitted* chassis. In depot and render code use `fittedChassis(s)` (sim/depot.ts), not `CHASSIS[s.chassis]`, for any maximum or rating; `CHASSIS[...]` is still right for geometry and for which add-ons fit.
- Snapshot: `BehemothSnapshot.grades` / `.mods`; `DepotState.grades: DepotGradeItem[]` (own RNG stream `0x9e4d`, so the other stock is unchanged). Depot: actions `installGrade` (reason `Gen N fitted` for a grade at or below) and `mod` (`Doesn't apply`, `Maxed`, `Fixed weapon`); `tracksOf(s, part)` / `partKind`; `coreMax`; resale of a core part = its grade's price + its mods (`modsSpent`); a mount add-on resells and drops its slot's mods. A mod keeps the part's share of integrity (`partMax`/`scaleHp`).
- UI: stock rows (`Gen 2 reactor  +15t  upgrade`); a grade panel with before>after stats (`coreStats`) and a Replace button; core panels show `Gen N`, their stats, mod buttons, and "Replace with" grades for sale; hardpoint panels a mod row (half-width `modButton`s, short reasons via `SHORT_REASON`); the armor panel a Plate button per zone. The cutaway draws a glow pip per grade over Gen 1 on core parts and frames the part a selected grade replaces.
- Practice: `?grades=reactor:3,fireControl:2`, `?mods=turret.traverse:3,armor.frontLeft.plate:2`, and `?depot=N` (opens the depot after N battles with 1000 salvage).
- **Limits:** the panels, the trailer, and modules take no mods (SPEC §16 Q15; outboard treads do since Nov 24, below, and the plow since Nov 25: §11 "Plow upgrades: Harden and the Breaker"); weapon tiers (SPEC §6) are M4.

## A weapon of every size, and generations by sector
`M4` · `72d36fb` · `playtest: approved` · SPEC §8.2 "Generations", §5.6, §15 "Heavy refits", §16 Q42
User requests (Nov 24, 2026): "at each depot, you should have at least one option for a weapon of each slot type. right now you might go to a depot and have no Ls" and "generations of things offered should increase gradually as you move to later sectors". Every depot's 4–5 weapons now include at least one S, one M, and one L, listed biggest first; and what a depot offers (weapons, add-ons, modules, core grades) is weighted by the sector it's in, so better kit is rare or absent early and common late.
- **Stock** (`openDepot` in sim/depot.ts, now `openDepot(run, s, key, sector = 0)`): one weapon of each size is drawn first (`HARDPOINT_SIZES` in content/chassis.ts: L, M, S), from the ones the Behemoth doesn't already carry when there is one (`onBoard`), then the rest of the 4–5 from what's left; then sorted by size. `enterMapNode` and the map's depot preview pass `pos.sector`.
- **Generations:** `gen?: Gen` on `DepotWeapon`, `DepotAddon`, `DepotModule` (content/depot.ts; missing = 1); a core grade's is its own. `DEPOT.genOdds` (tuning.ts): a row per sector (the last serves every later one) of multipliers on the stock weight of Gen 1, 2, 3 goods: `[1, 0.4, 0]`, `[1, 0.8, 0.3]`, `[0.9, 1, 0.6]`, `[0.7, 1, 0.9]`, `[0.5, 1, 1.2]`. `genOdds(sector, gen)` reads it; an item with odds 0 isn't in the draw. Gen 2: `titanCannon`, `heavyLaser`, `railgun`, `arcProjector`, `ballisticMissile`, `twinTurret`, `heavyTrailer`, `missileErector`. Gen 3: `superTrailer`. `DepotGrade.minBattle` is gone, and Gen 3 grades' weights went up to Gen 2's (the odds do that job now).
- Measured (2000 depots a sector, stock hull): Gen 3 share of the core parts for sale 0 / 29 / 41 / 50 / 57% by sector; Gen 2 weapons 16 / 21 / 23 / 25 / 28% of the weapons; the titan cannon in 17 / 22 / 25 / 27 / 29% of depots; a four-bay trailer in 0 / 6 / 12 / 20 / 28%; a twin turret in 7 / 9 / 12 / 14 / 17%; 1.2 to 1.5 L guns a depot.
- Tests: `tests/sim/heavyRefits.test.ts` "a weapon of every size at every depot", "generations by sector".
- **Gotcha:** the weapons for sale now depend on what the Behemoth carries (the sure pick of each size avoids it), so the map's preview of a depot one step away matches what the depot sells only because the loadout can't change in between; they still don't depend on its add-ons. Every seeded depot's stock changed with this.
- **Gotcha:** a practice depot (`?depot=N`) is drawn for sector ⌈N/2⌉, though its header still reads Sector 1.
- **Limits:** the For sale list doesn't show an item's generation. By sector number, so a 1-sector run never sees Gen 3 (SPEC §16 Q42).

## Outboard tread upgrades and the Auto link
`M4` · `72d36fb` · `playtest: approved` · SPEC §5.6, §5.2, §15 "Heavy refits", §16 Q42
User requests (Nov 24, 2026): "the outboard treads should have upgrades just like the main treads" and "auto targeting should be upgradable to 3 autos, but be expensive". The outboard set takes **Harden** and **Load** like the treads (click it in the depot), and the treads' grade (Gen 2/3) is now every set's. Fire control takes a new one-level upgrade, the **Auto link**: +1 Auto channel for 240 salvage, always on offer (2 → 3 on a stock hull).
- **Tread add-ons:** `fitAddon(def, upgrades)` (sim/upgrades.ts) returns a tread add-on with the treads' grade and its own mods applied to `hp` and `capacity` (mods filed under the add-on's id, `outerTreads`); `createBehemoth` stores the fitted def in `AddonState.def`, so `treadSets` and everything else read upgraded numbers. Depot (sim/depot.ts): `addonDef(s, id)` is the fitted def (use it for an add-on's maximum, not `ADDONS[id]`); `partKind` gives a tread add-on `'treads'`; `partMax`/`scaleHp` cover add-ons (a Harden level keeps its share of integrity); `installGrade` on the treads rescales each outboard set to the share it had (the main set arrives whole); `removeAddon` drops its mods and `addonResale` pays for them.
- **Auto link:** `TRACKS.channel` (content/upgrades.ts: `on: ['fireControl']`, `per: 1` channel, 4 t, `max: 1`), `DEPOT_TRACKS.channel` `[240]`; `TrackDef.max` and `trackMax(track, fallback)` cap a track below `DEPOT.maxModLevel` (the depot's `Maxed`, the `n/max` on its button, the save check, `?mods=`). New `PartKind` `'fireControl'` (it still takes Harden). `fitChassis` adds the level to `fireControl.channels`, on top of the grade's.
- UI (DepotScene): the add-on panel for a tread set has the mod row; a treads grade's panel adds the outboard set's capacity change (`out treads 140>182t`); the fire-control panel shows `Auto link 0/1  240`.
- Tests: `tests/sim/heavyRefits.test.ts` "outboard treads take the upgrades the main treads take", "the Auto link: a third weapon on Auto, at a price".
- **Gotcha:** the link is a mod on the fire control, so it's sold back (65%) with the part when a better fire control replaces it, and has to be bought again.
- **Limits:** the profile shows no grade pips on the outboard belt. The link stacks with a Gen 3 fire control to 5 channels (SPEC §16 Q42).

## Ram plow in the depot profile
`M4` · `72d36fb` · `playtest: approved` · SPEC §8.2, §15 "Heavy refits"
User report (Nov 24, 2026): "the tank profile image for upgrades at the depot isn't showing the plow properly". It was drawn as a thin sliver along the glacis in the hull's own grey, under the sensors and the prow gun. It's now a dozer blade standing ahead of the nose (a lip over the prow, a hollow face, a toe leaning into the ground) on two push arms, lit, riveted, and outlined by its integrity.
- render/cutaway.ts: `Layout.plow` is `{ blade, arms, box }`; the blade is filled `steelHi`, the arms `steelMid` over an outline. The cutaway's origin moved 6 px left to make room ahead of the nose (`DepotScene.cut.x` = 8 + `cutawayRear`; `Layout.trailer.rear` 54).
- Checked headless: `?seed=5&depot=2&addons=ramPlow`.

---
