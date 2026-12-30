# 4. Battle gameplay

Part of the design spec; the index is [SPEC.md](../SPEC.md).

## 4.1 Camera and view: hybrid, rolled out in phases

| View | Used for | When it's built |
|---|---|---|
| **Top-down / ¾, vertical scroll** | All standard battles. The Behemoth drives up the screen and moves in 2D within the frame. | M0 onward (core) |
| **Side-on profile, static** | The depot/refit screen: a large cutaway of the Behemoth with its hardpoints, add-ons, and damage. Also battle intros and the run summary. | M2 (it's a UI screen, so it's cheap) |
| **Side-on profile, playable** | Set-piece battles: assaulting a fortified wall, a bridge crossing. | Stretch, M4+ |

**Why phase it.** Each playable view effectively adds a second game: controls, AI movement, terrain, collision, balancing, and above all **art**. The static side view gets most of the visual impact for little cost.

**Keeping the door open.** The sim follows these rules:
- **Shared:** damage model, weapons, power, ammo, targeting priorities, encounter budgets, run state. None of these may assume a camera.
- **Hit direction is abstract:** a hit reports an *arc* (front-left/front-right/rear/left/right/top), not a screen angle.
- **Per-view:** movement/physics, enemy movement AI, terrain, and rendering live in separate battle modes (`TopDownBattle`, later `SideBattle`). Both run on the same `world` and systems.
- **Side-view movement model (when built):** throttle forward/back along the ground. Enemies sit in 2–3 depth lanes, and elevation plays the role that open space plays in top-down.

**Why vertical.** With the Behemoth driving up the screen, screen directions match the machine's own: W is forward, A/D steer to its left and right, and the armor schematic reads front-up. On a landscape screen the battlefield is a centered column with the HUD in side panels (§10). The cost is forward visibility, since the screen is shorter than it is wide. The Behemoth sits low in the frame to compensate, and enemy engagement ranges are tuned to what's visible.

The rest of §4 describes the top-down mode.

## 4.2 Movement and scrolling: the scroll is the Behemoth's speed
**The way forward, as the terrain guarantees it** (rules reviewed Nov 29, 2026, from the user's playtest: "sometimes it's too tight, sometimes there are rocks right at the exit to a river crossing"; `TERRAIN_GEN` in tuning.ts, tests/sim/crossings.test.ts):
1. **The lane.** A band **7 tiles wide** (112 units; was 5) that rock never covers wanders up every battlefield, within 5 rows of mid-field (2 in a pass, 3 in a city).
2. **Gaps.** No gap between rock, or between rock and the field's edge, is narrower than **5 tiles** (80 units, two hulls; was 4): anything narrower is filled in.
3. **Rivers.** Every river has a **ford on the lane**, 5 rows wide (in a city, a road bridge as wide as the boulevard instead, §4.6) (before, fords fell anywhere, the lane met one at about a third of rivers, and at another third it crossed deep water).
4. **Crossings lead somewhere.** Every other ford, and every bridge, is joined to the lane on both banks by an **approach**: ground at least 5 rows wide that rock never covers, running from the crossing over to the lane at up to half a row a column. A crossing is only built where its approach reaches the lane within 16 columns (about 9 rows of it). Before, rock stood within 4 tiles of a crossing's bank at 8% of them, and at 45% in a mountain pass, where fords ran into the cliffs.
5. An armored train's battle keeps its own rule (a service road down the lane, fording every river).

What isn't guaranteed: buildings, walls, traps, and woods can stand in the lane (they're plowed, not steered round), and a gap in the rock can still be set where a hull must slide along a face to reach it.

There is **no independent auto-scroll**. The camera follows the Behemoth's forward progress, so **the scroll speed is the Behemoth's ground speed**.

- **Cruise:** with no input, the Behemoth rolls forward at its cruise speed. Holding **W** pushes toward top speed. Holding **S** brakes, but **only down to a minimum speed**: the Behemoth never stops by choice and never reverses. **A/D** steer left and right; a turn builds up and settles smoothly (the hull swings onto its new angle rather than snapping), and the hull straightens out before it reaches the field edge.
- **Camera:** keeps the Behemoth about ¼ of the way up from the bottom (at cruise), with smoothing lag. When you surge forward, the tank pulls ahead in the frame before the camera catches up; when you brake, it drifts back. The camera **never scrolls backward**, with one exception: in the last stand it eases to center the stopped Behemoth (§5.1).
- **Threat-aware framing:** while enemies are behind the Behemoth, the camera slows its scroll so the Behemoth drifts up to about 40% of the frame, showing more of the rear. When the threat is gone it eases back. It never scrolls backward to do this.
- **Speed and agility** (top, cruise, and minimum speed, acceleration, lateral agility, turret traverse) are calculated from tread integrity, mass against tread capacity (§5.3), and terrain.
- **Damage slows the battle down.** When the treads fail, the whole battlefield visibly slows with you. You feel the damage in the pacing, not just in a number. Losing all tread integrity stops the Behemoth, and that's a death sentence (§5.1).
- **Why not just brake? The alert clock.** Terrain and fixed defenses are placed **by distance**. Reinforcement waves arrive **by time**. The slower you go, the more reinforcements reach you before you hit the exit. Each mode adds its own time pressure (§4.4).
- **And a siege tank from behind** (the user's idea, Dec 22, 2026; §7.14, §15 "A siege tank catches a braking hull (Dec 22)", §16 Q88; the numbers are mine and provisional). The alert clock's waves pay salvage and nothing on screen ties them to the brake, so a hull can crawl through a city on **S** and shoot everything in it. Now **a hull kept on the brake is run down**: hold the brake long enough and the HUD warns that a siege tank is closing from behind, and a few seconds later one rolls in at the foot of the frame. It is slower than the hull's cruise, so letting go of **S** leaves it behind. A short brake to line up a shot costs nothing, and a hull slow from wrecked treads is left alone: the brake is what counts, not the speed.

### Momentum and collisions: always pushing forward
Forward momentum is central to the game's flavor and pacing. **Nothing on the battlefield stops the Behemoth outright.** Everything is crushed, plowed through, or deflected. What changes is **how much it costs you**.

| Obstacle class | Examples | Outcome without ram gear |
|---|---|---|
| **Trivial** | Infantry, fences, hedges, forest | Crushed. No slowdown; negligible tread wear. |
| **Light** | Light tanks, trucks, hovercraft, rubble | Crushed. Tiny speed dip; light tread and front-armor wear. |
| **Medium** | Heavy tanks, AT guns, small buildings, tank traps | Plowed through. Noticeable speed dip; moderate front-armor and tread damage. |
| **Heavy** | Large buildings, bunkers, walls, siege tanks, train cars | Plowed through (the obstacle is destroyed), but a big speed dip and heavy damage to front armor and treads. Can knock out front hardpoints. |
| **Immovable** | Ridges, rock, cliff faces | Glancing deflection: the Behemoth slides along it, scraping armor on that side, but keeps moving. A ram plow with the **Breaker** breaks rock instead (below). |
| **The Monolith** (§4.4 Pursuit, not built) | — | It is behind, so it is never rammed. When it catches the hull its prow grinds on the rear armor, the trailer, and the drive, and shoves the hull on. |

- **Collision damage** scales with the obstacle's toughness and the impact speed. The speed dip is brief: the Behemoth then recovers at its normal acceleration.
- **Ram gear** (ram plow, ram plating, ram boost) sharply cuts the damage you take, adds damage to whatever you hit, and shrinks the speed dip. With ram gear, plowing through a town is a strategy. Without it, you shoot buildings down first or pay in treads and armor. **The ram plow's blade takes 60% of a ram's tread strain too** (the user, Dec 22, 2026: "the ram should absorb 60% of the tread damage as well"; §15 "The plow takes tread strain (Dec 22)", §16 Q90): the gear cuts a ram's armor and tread damage to 40% as before; the blade then takes all of the armor share, as it always did, and 60% of the tread share, and the treads take the rest (16% of what a hull with no plow pays). The blade wears faster for it, and a spent blade takes nothing.
- **The Breaker** (user's request, Nov 25, 2026; §5.6, §15 "Plow upgrades"; implemented, numbers provisional): a ram plow fitted with it **breaks rock at the nose** instead of being turned aside. Each rock tile the nose reaches is broken and flattened, and costs a ram of a class of its own (`rock`: a speed dip of 0.2, and at cruise 8 to the blade and 3 to the treads before ram gear, between a house and a bunker), so the hull cuts a gap as wide as its ground box and drives on through. It works only **while the blade holds**: once it's spent, the next tile deflects the hull as before. Rock met from the side still slides the hull along it, and a train's engine or railway gun still deflects it (§16 Q43). **On buildings** (the user, Dec 22, 2026, told the Breaker did nothing in a city: "breaker should make the plow take all damage from buildings and reduce the damage by 20%"; §15 "The Breaker on buildings (Dec 22)"): while the blade holds, a building the hull plows costs **a fifth less**, and **the blade takes all of it**, the tread strain included, so the treads and the front armor pay nothing for a building until the blade is spent. A building is a house, a tower, a factory hall, a filling station (whose blast, when it goes up, is no ram and is paid as ever); walls, bunkers, tank traps, wrecks, and vehicles are as they were.
- **The trailer crushes too** (user's request, Nov 25, 2026; §5.5, §15 "Trailer crush"; implemented, numbers provisional): buildings the trailer is dragged into and units that drive into it are crushed or plowed **just as under the hull**, by its own turned box. **The trailer pays, not the nose:** there's no ram gear back there, so it takes the obstacle class's armor and tread wear together (its armor first, then the frame or a module) and the tow drags the hull's speed down by the class's full dip. A unit too big to crush (a siege tank) is rammed aside without the gear's bonus. Enemies steer round the trailer as they do the hull, and in the last stand a stranded trailer is solid like the hull. Rock and an armored train's vehicles are still the hull's alone to meet (§16 Q44).
- **The hull shifts the table** (§5.5): the Dreadnought treats medium obstacles as light; the Skimmer treats light as medium and medium as heavy; the Strider steps over everything up to medium and rams only the heavy class; the Lance rams as if a ram plow were fitted.
- **The terrain generator guarantees a way forward.** No terrain fully blocks the route; there is always something passable or destructible (see rivers in §4.5).

## 4.3 Controls (keyboard + mouse, or a gamepad)
The player fires **three triggers**; every weapon is bound to one of them or to **Auto** (§5.2). Everything else is automatic.

| Input | Action |
|---|---|
| WASD | W surge, S brake (down to minimum speed, never a stop), A/D steer left/right |
| Mouse | Aim. Turrets rotate toward the cursor at their **traverse speed** (heavy feel; slower when damaged). |
| **LMB** (hold) | Weapons bound to LMB (by default the main guns; two or more L guns on one trigger ripple, §5.2) |
| **RMB** (hold) | Weapons bound to RMB (by default the secondaries, which fire at the cursor) |
| **Space** | Weapons bound to Space (by default the missiles: lock on to the target under the cursor and fire a salvo) |
| **1**, **2**, **3** (hold) | The **fire keys** (§5.2): weapons bound to that key, on a hull whose fire control gives it (a better grade, the Auto link). Until Dec 29, 2026 keys 1–4 switched auto-weapon groups on and off; the user dropped it ("never used it"), and every auto now fires whenever it has a target. |
| X (hold) | **Final protocol**: self-destruct. Only available when Immobilized or with the reactor critical (§5.1). |
| Q (hold) | **Jettison** the trailer (§5.5): it drops into the track as a mine. |
| Esc | Pause (also pauses automatically when the tab loses focus) |
| M | Mute sound (remembered per browser) |

**Gamepad** (twin-stick; any controller the browser reads in the standard layout, named here by the Xbox buttons: on a PlayStation pad A is Cross, B Circle, X Square, Y Triangle):

| Pad | Action |
|---|---|
| Left stick | Up surge, down brake, left/right steer (digital, like the keys: the hull's eased steering does the smoothing) |
| Right stick | Moves the reticle over the battlefield (it stays where you leave it; small tilts aim finely). **R3** puts it back ahead of the hull |
| **RT** / **LT** / **RB** (hold) | The LMB / RMB / Space triggers |
| D-pad up / right / down (hold) | Fire keys 1 / 2 / 3 |
| X (hold) | Final protocol |
| LB (hold) | Jettison the trailer |
| Start / Back | Pause / mute |
| A | On to the run summary after the reactor goes |

- **Menus:** the D-pad or left stick moves the selection, A confirms (Enter), B goes back (Esc), Y starts a new run on the title (N). The depot, built for the mouse, gets a **pad cursor**: the left stick moves it, the D-pad jumps it to the next button or part in that direction, A clicks, the right stick scrolls the For sale list, B clears the selection, Y undoes, Start rolls out.
- **Hints follow the device:** the key hints, the weapon strip's trigger names, and the depot's bindings show pad buttons once the pad is used, and go back to keys and mouse buttons when the keyboard or mouse is touched. Moving the mouse also hands aiming back to it.
- Not on the pad (yet): R (retry a practice battle) and the debug and dev-console keys.

**Right-click in a browser** works reliably once it's handled:
- Suppress the context menu over the game canvas (Phaser: `input.mouse.disableContextMenu()`).
- On a Mac, Ctrl+click produces a right-click event. Treat it as RMB.
- Trackpad users without easy right-click get an alternative binding (Shift+LMB), and all keys are **rebindable** in settings (M5).
