# 5. Weapons and firing: turrets, shells, energy weapons, bindings, the gamepad, the swarm pod, the EMP, the titan, the flamethrower

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Turret and main gun
`M0` · `initial` · `playtest: approved` · SPEC §4.3
The turret traverses at a limited rate; the main gun fires on LMB. Shells burst at the aim point, so you can clear forest.
- **Gotcha:** Phaser's `activePointer` is shared across scenes, so the click that leaves the depot (or the title menu) is still held when the battle starts. `Controls.mouseLatched` (src/input/controls.ts) ignores mouse fire until every button has been released once.

## Ammo counts shots
`M3` · `7dfa568` · `playtest: approved` · SPEC §6, §15 "Feedback batch (Nov 22, 2026)"
User request: ammo is shots, not missiles, and a launcher's shots are what its missile count was. A salvo weapon spends one round when the salvo starts (`stepMissiles`, sim/weapons.ts) and always finishes it; `WeaponDef.ammo` keeps its number (rack 24, pod 12, busters 10), so a rack now carries 24 salvos of 4. Depot stats read `24 shots` and `salvos of 4`, the hardpoint panel's row `Shots`. No save change (a half rack stays half).
- **Gotcha:** `magazineLoad` still counts one round's damage per shot, so the cook-off and the detonation's munitions radius kept their size (a full rack ≈ 190). Rearm prices are still per shot (`roundPrice`), so rearming a rack is now cheap per missile; feed into the economy tuning.

## Weapon roles and loadout
`M1` · `initial` · `playtest: approved` · SPEC §4.3, §6
Main cannon (LMB), autocannon (RMB), missile rack (Space; lock-on salvo, ammo), AP and PD autos (toggle 1–4). Weapon strip HUD; mount positions and firing arcs.
- `stepWeapons` (sim/weapons.ts) dispatches by binding and projectile kind. Rounds carry `vs` (a damage multiplier per `TargetClass`; `damageMultiplier` in projectiles.ts) and `strike`. Auto guns score targets by distance ÷ multiplier.
- Input: RMB or Ctrl/Shift+LMB = secondary, Space = missiles, 1–4 toggle auto groups (`cmd.toggleAuto` is one-shot; the scene nulls it after the first sim step of a frame).

## Projectile kinds
`M1` · `initial` · `playtest: approved` · SPEC §6
Bullet, homing missile, PD intercept. Lobbed shells and beams came later (see Depot weapons and Energy weapons).
- **The hull's point defense has a second job** (Dec 15 · `uncommitted` · `playtest: pending`; FEATURES §7 "Jump troops", SPEC §7.7): the PD laser and the PD guns, wherever mounted (another weapon in the PD slot doesn't count), shoot at a jump trooper in the air, **incoming fire first**: each mount, each time it is ready, takes a shell or missile by its old rules, and only with none takes the nearest soldier in the air within its reach (measured along the ground), at its own odds against one (`InterceptSpec.air`: laser 0.85 for 5, guns 0.6 for 3, times the mount's integrity factor, over the fire control's spread). Never a soldier on the ground or any other unit; the enemy's point defense is unchanged. The shot is the ordinary `intercept` event with `unit` set, drawn and heard as a shot at a round (the laser's line or the guns' tracers to the soldier, the airburst on a hit).

## Main-gun shell types
`M2` · `initial` · `playtest: approved` · SPEC §6.2, §15 "Tank staples", §16 Q11
The heavy cannon takes high-explosive (the old round, still the default), armor-piercing, or canister (and incendiary since Nov 23, as does the siege howitzer: "Incendiary shells" below), chosen per gun at the depot (free, no action, like a binding). No in-battle swap (user's call: depot only for now).
- Content: `ShellType`, `SHELL_TYPES` (name, short, blurb), `WeaponDef.shells` (first = default = `projectile`; `CANNON_HE/AP/CANISTER` in content/weapons.ts). AP: a fast bullet (720, 55 dmg, range 420, `vs` heavy 1.5 / infantry 0.4, `penetration` 0.5, tile 20). Canister: `BulletSpec.pellets` 10 × 6 dmg, spread ±0.2, range 120, `vs` infantry 2 / light 0.6 / heavy 0.15.
- `withShell(weapon, shell)` returns the gun loaded with that shell: the same `WeaponDef` with `projectile` swapped, cached so each pair is one object (the default returns the weapon itself). `HardpointState.shell` + `loadShell(h, shell)` (behemoth.ts): `h.weapon` is the loaded gun, so firing, flight, damage, and the HUD need no shell checks. `restoreBehemoth` loads it; a shell the gun can't take loads the default.
- `spawnProjectile` fires `pellets` rounds (each with its own spread) and pushes one `fire` event. `HitBase.penetration` lifts a front multiplier below 1 toward 1 in `facingMultiplier` (flank and rear bonuses unchanged).
- Depot: `{kind: 'shell', slot, shell}`; `shellOf(s, slot)` (the choice or the default; null for guns with no choice). Install and remove clear it. `DepotScene.shellRow` (buttons HE/AP/CAN and the shell's blurb); the stats line shows the loaded shell (`weaponStats` takes a `WeaponDef` now; pellets read `10x6`).
- HUD: rows group by weapon and shell, labeled `Cannon AP`. Render: an AP round from an L gun uses the `shell` sprite; canister pellets are bullets. Sounds are the cannon's for all three.
- Practice: `?shells=turret:ap` (slot:shell pairs; also a practice run).
- Bot (8 seeds, firing everything at the nearest unit), main gun on each shell all battle: HE 8/8 extractions, front armor ends at 52%; AP 8/8, 53%, a few more heavy-tank kills; canister 3/8, 6% (heavy tanks hold at 85–135, past its reach, and it barely scratches them).

## Depot weapons and lobbed shells
`M2` · `initial` · `playtest: approved` · SPEC §6
Six weapons sold at depots: siegeHowitzer (L), rotaryGun, flakCannon, bunkerBuster, mortar (M), pdGuns (S), each with `size` and `blurb`. `ShellSpec.lobbed`: player rounds skip collisions until the fuse. Auto shells fuse at the target. Render: mount art and the `TURRET_BARREL` table; lobbed shells swell mid-arc.

## Energy weapons
`M2` · `initial` · `playtest: approved` · SPEC §6, §15 "Energy weapons (M2)", §16 Q14
Lasers for S/M/L (pulse, beam, heavy) and the plasma thrower (splash plus burning pools that hurt the Behemoth too).
- Content: `pulseLaser` (S auto), `beamLaser` (M RMB), `heavyLaser` (L LMB), `plasmaThrower` (M RMB) in content/weapons.ts and `DEPOT_WEAPONS`. Laser power +10% (user's call, Nov 22, 2026, `7dfa568`): pulse 1.65, beam 1.76 (17.6/s), heavy 16.5, PD laser 4.4 a shot; the plasma thrower (not a laser) is unchanged. Types: `BeamSpec` (kind `beam`), `RoundSpec` = projectile | beam, `PoolSpec` on `ShellSpec.pool`, `POOL` in tuning.ts (tick 0.25, treads ×1.5, trailer ×1).
- **Gotcha:** `roundSpec` throws for beams; use `shotSpec` for anything that does damage.
- Sim: `fireBeam` (projectiles.ts: analytic unit hit + 2-unit steps for cover/mines), `shootBeam` (weapons.ts: spread, `fire` + `beam` events), used by `fireAimed` and `stepAutoGun` (no lead). `damageEnemy` is exported.
- `sim/pools.ts`: `spawnPool` (none in water), `stepPools` (counts ticks, not age: float drift lost the last tick), `poolUnder`. Pools burn units, tiles, the hull's treads (ground box), and a hitched trailer; `w.pools`. Events: `beam`, `plasmaBurn`, `explosion.plasma`.
- Render: lasers through `LaserView` (see "Lasers pinned to their barrels"), `Effects.plasmaBurst/plasmaSpark/plasmaBurn`, `render/poolView.ts` (`PoolViews`, depth 1.8), `plasma` glob + `plasma_pool0/1` textures, `PAL.plasma*`, laser/plasma mounts, `bh_barrel_laser`, heat glow for the heavy laser/beam/plasma, HUD Treads `BURN`, a lens or chamber in the depot profile, depot stats `burns 8/s 3s`.
- **Limits:** plasma pools: enemies ignore them (SPEC §16 Q14), the hull hides a pool under it (BURN tag only), the trailer's overlap uses its box and the hull's its ground box. The beam laser doesn't ignite forests (§16 Q6). A full energy build (heavy + beam + pulse ×2 + PD) can't run everything at once on the 10/s reactor, which is the point.

## Turret rings as data
`M2` · `initial` · `playtest: approved` · SPEC §5.2, §15 "Turrets and bindings (M2)"
- `TurretDef` (content/chassis.ts: id, hull-space pivot, traverse, main `slot`); `ChassisDef.turrets` (replaces `turret`); `HardpointSlotDef.ring` (a turret slot's `mount` = its hull position with the ring facing forward); `AddonMount.turret`.
- Sim: `b.turrets: TurretState[]` (replaces `turretAngle`), `turretRings`, `ringOf`, `turretPivot(b, t)`, `turretWorldAngle(b, t)`, `turretTraverseScale(b, t)`, `stepTurrets`; `mountPosition` turns a slot's offset with its ring.
- Render: one `Ring` rig per turret in `BehemothView` (recoil per ring), `muzzle(b, slot)`; the scene interpolates each `TurretState` by identity.

## Ripple fire
`M2` · `initial` · `playtest: approved` · SPEC §5.2
Two or more L guns sharing an aimed trigger fire in turn: the next ready one after `last`. `RIPPLE_GAP` (tuning.ts), `b.ripple: Record<Trigger, {gap, last}>` with `Trigger = 'lmb' | 'rmb' | 'space'`; `triggerOf`/`held`/`stepRipple`/`fireAimed` in sim/weapons.ts.

## Bindings and fire control
`M2` · `aab5f5f` · `playtest: approved` · SPEC §5.2, §5.5, §15 "Turrets and bindings (M2)", "The Dreadnought's turrets on Auto (Dec 9)"
Each hardpoint is bound to LMB, RMB, Space, or Auto at the depot (free, no action used), limited to the bindings each weapon allows. Fire control is a core component: a spread multiplier, 2 auto channels, and local control when destroyed. The HUD strip is grouped by binding. Run save v4.
- **The Dreadnought's turrets on Auto** (Dec 9, 2026; FEATURES §14 "The Dreadnought"): the one exception to "L and ring slots never Auto". A ring's main slot with `HardpointSlotDef.autoChannels` (the Dreadnought's two, 2 each) allows Auto; on Auto it takes that many channels (`channelCost`), the ring picks its own target and turns to it, and every gun on the ring fires with it (`ringOnAuto`, `firingBinding`, `autoGroupFor`). A hull can come with bindings of its own (`ChassisDef.startBindings`, set by `createBehemoth`: the Dreadnought's aft turret on Auto).
- Content: `Binding` / `BINDINGS` / `defaultBinding` / `FIRE_CONTROL` (tuning.ts); `ChassisDef.fireControl {hp, channels}`; `fireControl` is a `CoreComponent` (internals, anchors).
- `sim/behemoth.ts`: `HardpointState.binding`, `b.fireControl`, `allowedBindings(weapon, slot)` (PD = auto only; L and any ring slot never auto, except a slot with `autoChannels`; empty = can't go there), `defaultBindingFor`, `usesChannel`, `channelCost` (channels a binding takes: 0, 1, or a turret's `autoChannels`), `channelsUsed` (a sum of `channelCost`), `firingBinding`, `autoGroupOf` (player-bound autos = group 4), `autoGroupFor(b, h)` (the same, but group 4 for any gun on a ring on Auto: use it where the mount is known), `fireControlSpread`.
- **Gotcha:** `firingBinding` falls back once fire control is destroyed, and says `'auto'` for a coax or second gun on a turret that's on Auto. Use it, not `h.binding`, in sim and render.
- **Gotcha:** count channels with `channelCost` (or `channelsUsed`, `channelsOf`), never by counting weapons on Auto: a turret on Auto takes two.
- `sim/weapons.ts`: aimed / missile salvo via `cursorLock` or `autoLock` / auto gun / PD; `autoTarget` is shared by auto guns and auto missiles (on-screen only for missiles). The battle's lock bracket follows racks on a trigger only.
- Depot: `{kind: 'bind'}` action ("Not allowed", "Set", "No channel"), `bindingOf`, `channelsOf`, fire-control repair; autos are allowed in ring slots on a trigger. DepotScene: "Fires on" button row on hardpoint and pod panels + channel line; fire-control piece in the depot profile (§10). HUD: schematic `FIRE_CONTROL_BOX`, `Fire ctrl` readout, hints `LMB RMB SPC  fire`.
- **Limits:** a damaged-but-working fire control keeps both channels (only destruction matters); auto missiles skip line of fire and ignore hidden units like the guns; no in-battle indicator of which mount a binding row drives. Revisit after playtest.

## Gamepad
`M3` · `e009783` · `playtest: approved` · SPEC §4.3, §15 "Gamepad (M3)"
User request (Nov 23). A controller in the browser's standard layout plays the whole run: twin-stick battles (left stick drives, right stick moves the reticle, RT/LT/RB fire the LMB/RMB/Space triggers, D-pad toggles autos 1–4 clockwise from up, X holds the final protocol, LB jettisons, Start pauses, Back mutes, R3 recenters the reticle ahead of the hull, A goes on to the summary), menus on the D-pad/left stick with A/B (Y = new run on the title), and the depot with a pad-driven cursor. Hints switch to pad buttons once the pad is used, and back on any real key or mouse input.
- `src/input/gamepad.ts` (no Phaser, unit-tested): `BTN` (standard-mapping indices), `readPad` (first connected pad, standard mapping preferred; triggers count past `PAD.triggerThreshold`), `stickOf` (radial deadzone, rescaled), `PadReader` (per-frame `poll`, `held`, `pressed`, `stick`, `menuDir`; buttons held when it's created wait for a release), `DirRepeat` (menu key repeat; a direction held when the menu opens never fires), `padDrive`, `moveByStick` (curved tilt, clamped to a `Box`), `AUTO_DIRS`, `nearestInDirection`. **Device tracking:** `usingPad()` / `keyLabel(keys, pad)`: a pad press or a firm tilt (>0.5) sets the pad; trusted `keydown`/`mousedown`/`mousemove`/`wheel` on `window` set keys.
- `src/input/padMenu.ts`: `padMenu(scene, handlers, onDevice?)` polls on the scene's `update` event (removed on shutdown), runs at most one handler a frame (a handler may leave the scene), and calls `onDevice` when the device changes so the scene can redraw its hints. Used by Title, Map, Event, Summary, Depot.
- `src/input/padCursor.ts`: `PadCursor` (depot only): left stick at `PAD.cursorSpeed`, D-pad jumps to the nearest click target that way (`DepotScene.clickTargets`: enabled interactive rectangles in `ui`, plus the depot profile's parts), A sends `mousedown`/`mouseup`, and the right stick feeds the optional `scroll` callback (the depot's For sale list). It dispatches **real DOM mouse events on the canvas** (client coords from the canvas rect and camera zoom), so Phaser's hover/click and the depot's own handlers work unchanged. Texture `padCursor` (placeholder.ts), shown only while `usingPad()`.
- Battle: `Controls.update(dt, hull, field)` runs first in the scene's `update` (polls the pad, moves `padAim`, clamped to the battlefield between the panels); `Controls.reticle()` is where the reticle is drawn and what `command` aims at. The pad takes aim from the mouse's spot if the mouse moved this battle, else ahead of the hull (also at battle start when the pad is in use); moving the mouse hands aim back. `padLatched` holds pad fire until RT/LT/RB are all released once (like `mouseLatched`).
- Labels: HUD key hints (`keyHints`/`padHints`, the same line count, toggled each frame), weapon strip keys (`RT`/`LT`/`RB`, `D^ D> DV D<`; a `^` glyph was added to the pixel font), depot `bindingName`/`roleName`, Undo (Y), Roll out (Start); title, map, event, summary, pause, and death prompts.
- Tuning: `PAD` (deadzone 0.2, driveThreshold 0.35, triggerThreshold 0.3, aimSpeed 340 px/s, aimCurve 2, cursorSpeed 220, repeatDelay 0.4, repeatRate 0.14, menuThreshold 0.5).
- Tests: `tests/input/gamepad.test.ts`. Checked headless with a faked `navigator.getGamepads` over CDP (`Page.addScriptToEvaluateOnNewDocument`): title → picker → map → battle (aim, fire, steer, auto toggle, pause, mouse handback), depot (jump, click, roll out), event, summary; no page errors.
- **Gotcha:** browsers only expose a pad after a button press on the page, so the first press is what turns it on.
- **Gotcha:** an A press that leaves the depot would leave Phaser's pointer marked held; `PadCursor` sends the `mouseup` on shutdown.
- **Limits:** driving is digital (the sim's `throttle`/`steer` are -1/0/1); no aim assist; no rumble; R (retry), backtick, and the dev console have no pad buttons; the event result screen keeps its keyboard hint if the device changes there; one pad (the first connected).

## Swarm missile pod
`M3` · `341df36` · `playtest: approved` · SPEC §6, §15 "New weapons (M3)"
User request (Nov 23, 2026): a missile pod that attacks many units on screen at once, its small missiles each tracking a different target when there are enough. An M missile (Space): 8 missiles 0.06 s apart, each to its own unit in view, nearest the lock first, shared out in turn; a missile whose target dies turns onto the nearest unit in view.
- **Nov 24, 2026** (`72d36fb`, `playtest: approved`; user request: "nearly no recharge time before they can be fired again"): `reload` 6 → **0.4** (counted from the last missile of a salvo, which takes 0.48 s). Ammo is unchanged, so 12 salvos last about 11 s held down, and on Auto the pod spends them as fast as targets turn up. Test: `tests/sim/heavyRefits.test.ts` "the swarm pod".
- Content: `swarmPod` (50 t, 12 salvos, reload 0.4; 9 damage, blast 8, speed 200, turn 6.5, spread 0.9, ×1.3 infantry, ×0.45 heavy), `MissileSpec.swarm`, `DEPOT_WEAPONS` (150, rearm 4 a salvo), `SWARM.retarget` (250) in tuning.ts.
- Sim (weapons.ts): `swarmTargets(w, x, y, n)` (alive, not hidden or sealed, on screen; sorted by distance), `stepMissiles` fills `salvo.targets` at launch and gives missile *i* `targets[i % n]`, else the lock's unit, else the nearest to the lock point now. In flight, `steerMissile` (projectiles.ts) retargets a swarm missile whose target died (`swarmRetarget`).
- Render: `swarmMissile` texture (4×2), `wpn_swarmPod` mount, a box of tubes in the depot profile. `updateLockMark` in the battle scene now keeps a pool of `lock` brackets (`lockMarks`), one on every unit a swarm salvo would go for (or is going for).
- **Limits:** the autopilot rarely fires it (`BOT.missileThreat`). Swarm missiles are as easy for point defense as the rack's (the convoy's and the spider walker's too).

## EMP emitter
`M3` · `341df36` · `playtest: approved` · SPEC §6, §15 "New weapons (M3)", §16 Q34
User request (Nov 23, 2026): an EMP pulse that disables nearby vehicles for a short time. An M energy weapon, Auto (group 4) by default: a pulse from the mount that stuns every vehicle within 130 (to its body; 110 until Nov 24) for 3.5 s (heavy ×0.6), and fries enemy missiles in reach. Troops on foot are untouched; no damage. **Since Nov 24 it also kills mines: the next entry.**
- Content: `empEmitter` (40 t, power 30, reload 9), `PulseSpec` (kind `pulse`: `radius`, `stun`, `stunVs`), `DEPOT_WEAPONS` (140), `EMP` in tuning.ts (`autoMin` 2, `renew` 0.5).
- Sim: `sim/emp.ts`: `empable` (alive, not `foot`), `stun` (max of the old and new stun; zeroes velocity; clears every gun's `windup`, `salvoLeft`, `zone`), `pulseWorth` (Auto: `autoMin` working vehicles in reach, any bomb truck, or an enemy missile), `firePulse` (`fire` + `emp` events). `stepPulse` in weapons.ts (Auto or a held trigger). `Enemy.stunned`: `stepEnemies` counts it down and skips moving and firing while it lasts (it can still be sighted, and the hull can still run it down).
- **Nov 24, 2026** (`72d36fb`, `playtest: approved`; user request: "emp ground effect visual should be more noticable"): `Effects.empRing` redrawn (§12 "EMP pulse on the ground").
- Render/audio: `Effects.empRing` and a shake; `Effects.arc` crackles off stunned units (`FireView`); `wpn_empEmitter` mount, a coil dish in the depot profile; `emp` sound (falling whine, thump, crackle). No muzzle flash.
- **Gotcha:** `shotSpec` and `roundSpec` throw for `pulse`; `magazineLoad` reads `'damage' in spec`.
- **Limits:** it can't fire while lasers keep the capacitor under 30 (the HUD row reads `NO PWR`); a stunned unit just stops (a hovercraft doesn't drift); a field battery's marked zone stays up after its volley is cut off (as when the battery dies).

## EMP kills mines; a longer reach
`M4` · `f47552a` · `playtest: approved` · SPEC §6 "EMP emitter", §4.5 "Minefields", §15 "EMP and mines"
User requests (Nov 24, 2026): "emp should disable mines" and "the range on the emp needs to be a bit bigger". A pulse kills every mine within its reach for good, swept or not, without setting it off; the reach is **130** (was 110). On Auto it now also fires for a swept mine the hull is about to roll onto.
- Content: `MaterialDef.empTo` (content/terrain.ts: what a pulse turns a tile into; `mine` → `ground`); `empEmitter`'s `radius` 130 and its blurb; `EMP.mineAhead` 60 (tuning.ts).
- Sim: `Terrain.pulse(x, y, radius, events)` turns every intact `empTo` tile whose center is in reach into that material (no blast, no `tileChanged`) and pushes a `mineFried` each. `fryFlung` (sim/trainCars.ts) drops a train flinger's mines in reach from `TrainState.flung`, by where they are in their throw. `firePulse` (sim/emp.ts) calls both; the `emp` event carries `mines`. `pulseWorth` → `mineAhead`: a seen, intact mine within `EMP.mineAhead` of the nose along the hull's heading, within half the hull's width plus half a tile of its centerline, and within the pulse's reach of the emitter.
- Render: `mineFried` → sparks and a `mine_dud` decal (placeholder.ts: a burnt-out lid, depth 0.5, under the tread marks). The warning ring (§3 "Swept mines pulse a warning ring") goes with the tile.
- Tests: `tests/sim/newWeapons.test.ts` "EMP emitter" (mines in reach die, swept or not, one out of reach stays, the treads roll over a dead one unhurt; Auto holds for a mine off to the side and far ahead, then fires within `mineAhead`; a flung mine in reach by where it is in the air).
- **Gotcha:** the emitter starts a battle on its reload, and on Auto a pulse spent on a mine isn't there for the vehicles that turn up in the next 9 s (and the other way round). Checked in a staged battle: a minefield nine tiles deep cost a stock hull two mines after the first pulse cleared the near three rows.
- **Limits:** no sound of its own for a mine dying (the pulse's own plays). The autopilot doesn't know a pulse will clear its path: it still steers round swept mines. Not run through the bench. The Behemoth's own jettisoned trailer (`w.mines`) is untouched by design.

## Titan cannon
`M4` · `72d36fb` · `playtest: approved` · SPEC §6, §6.2, §15 "Heavy refits", §16 Q42
User request (Nov 24, 2026): "a weapon upgrade to the heavy cannon, that's the same type but bigger (still an L)". An L main gun with the heavy cannon's four shells, each about half again as big, firing a little slower and weighing as much as the howitzer. The name is mine.
- Content: `titanCannon` (150 t, reload 2, muzzle 34) and its shells in content/weapons.ts: `TITAN_HE` (60 over a 24 blast, tile 110, reach 34–360), `TITAN_AP` (85, speed 760, range 470, penetration 0.6), `TITAN_CANISTER` (14 × 7, range 140), `TITAN_INCENDIARY` (30 over 26, burns 6/s for 4 s). `DEPOT_WEAPONS.titanCannon` (250, weight 2, `gen: 2`). Sound: the cannon's at size 1.1 (`WEAPON_SOUNDS`); heat 0.3 a shot.
- Render: `bh_barrel_titan` (32 × 8: a thick tube, a fume extractor, a slotted brake) in `TURRET_BARREL`; the depot profile draws its barrel 6 thick.
- Tests: `tests/sim/heavyRefits.test.ts` "the titan cannon" (every shell bigger than the heavy cannon's, sustained HE ahead too; installs on the turret only; fires the shell chosen).
- **Limits:** it shares the cannon's report (louder) and its shell art.

## Flamethrower
`M3` · `341df36`, stream and fuel `dfa7791` · `playtest: approved` · SPEC §6, §6.3, §15 "New weapons (M3)"
User request (Nov 23, 2026): flamethrowers that set things on fire and do damage over time. An M munitions auto (group 1; bind it to a trigger to aim it at woods): a cone resolved at once like a beam, 10 licks a second. It strikes every unit in the cone it has a clear line to and sets it burning, lights what burns along its path, leaves burning fuel on the ground where the stream lands, and stops at cover. What fire then does is the next entry.
- Content: `flamethrower` (45 t, 250 licks, reload 0.1, traverse 200; 1.6 a lick, reach 90, cone ±0.2 rad, burn 5/s for 3 s, ×1.6 infantry, ×0.8 light, ×0.3 heavy), `FlameSpec` (kind `flame`, part of `RoundSpec`), `BurnSpec`, `DEPOT_WEAPONS` (110, fuel 0.2 a lick).
- Sim: `shootFlame` in `sim/fire.ts` (trace for tiles to light, mines, and cover: `igniteTile` near the nozzle, `splashFuel` past `FIRE.fuel.from`; then units in the cone short of that; `fire` + `flame` events, the `flame` event carries its `slot`). Called from `shootInstant` in weapons.ts.
- Render: `FireView.jet` (the `flame` event) keeps a stream flowing from that mount for 0.14 s; each frame `FlameLayer.spray` throws gobs of burning fuel from `BehemothView.drawnMuzzle` (so it's pinned to the drawn nozzle like the lasers). `wpn_flamethrower` mount, a fuel tank and pilot light in the depot profile, a little barrel heat, the `flame` hold (a fluttering roar).
