# 2. Movement and camera

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Behemoth movement
`M0` · `initial` · `playtest: approved` · SPEC §4.2
Cruise/min/top speeds, accel and brake, lateral steering capped by forward speed, heading follows velocity. Speeds scale with tread integrity: `floor + (1 − floor) × integrity^0.75` per working set (`DEGRADE.treadSpeedFloor` 0.5, `treadSpeedExponent` in tuning.ts; `treadSpeedScale` in behemoth.ts), so worn treads hold half speed and only a destroyed set gives zero (f4b61e9, user's call: it used to fall toward zero). The hull heading is clamped to atan(`lateral.maxRatio`) in `stepMovement`, up to ~41° (raised from ~31° so rock fields near river crossings stay passable).

## Eased steering
`M2` · `initial` · `playtest: approved` · SPEC §15 "Steering and front armor" (step 1 of 3)
Sideways acceleration is jerk-limited, and the Behemoth eases to a stop at the field edge.
- `easeToward(v, a, target, maxAccel, jerk, dt)` in `sim/math.ts`: an S-curve with a one-step look-ahead (without it, the fixed step arrives with ~12 units/s² left and snaps).
- `BehemothState.ay`; `stepMovement` steers through it. `edgeApproachSpeed` (behemoth.ts) caps the target near the field edge (`MOVEMENT.edgeMargin` = 0.6 of the room: the target shrinks as the hull closes in).
- Class II `lateral: { accel 45, jerk 142 }` (was accel 36, no jerk; jerk 150 until Nov 22, 2026, when the user asked for a little smoother turn-in and return, −5%, `7dfa568`): 10–90% turn-in ~0.58 s, full in ~0.77 s, release settles in ~1 s. Tune `accel`/`jerk` in content/chassis.ts.
- Deflection still writes `vy` directly (a shove).

## Mass and tread capacity
`M2` · `initial` · `playtest: approved` · SPEC §5.3
Weapon and add-on mass against tread capacity scales speed, acceleration, and agility. The depot shows load with install previews, and the HUD shows an OVERLOAD label.
- `WeaponDef.mass` (tons), `ChassisDef.massCapacity` (Class II 280; the starting loadout is 245), `MASS` in tuning.ts.
- `sim/behemoth.ts`: `massScale(mass, capacity)` (+15% empty, 1.0 at capacity, then a curve down toward a floor of 0.4: the next entry), `loadMass` (wrecked weapons count), `massCapacity` (= working tread sets), `mobilityScale` = tread × mass, used by `speedLimits`, accel, and `lateralLimit` (also the deflect clamp in collision.ts).
- Chassis speeds mean "at rated capacity", so **tests compare against `speedLimits(b)`, not `chassis.speed`**. `createBehemoth` and `restoreBehemoth` start at the Behemoth's own cruise.
- Depot: `loadOf(snapshot, swap?)`; the "For sale" row shows `Load m/cap t  Cruise n` (amber when over), install/remove labels carry the mass change, and hovering previews `before>after`. HUD: the speed bar scales to the unloaded top speed.
- **The load the drive feels** (Dec 9, 2026 · `uncommitted` · `playtest: pending`; SPEC §5.5 "Lift on reactor power"; FEATURES §14 "The Skimmer"): `mobilityScale` scales by `massScale(feltLoad(b), massCapacity(b))`: the load less what a hull's lift (`ChassisDef.lift`, the Skimmer's alone) carries over the rating on reactor output (`liftOf`). Fully carried, that is exactly the rating (the speeds at rated capacity); what isn't carried is overload on the curve below. On a hull without lift, or under its rating, it is `loadMass` itself, so every other hull moves as before, number for number. `loadMass` stays the weight for bridges, thin ice, and the autopilot's tile costs. The depot's line is amber, and the HUD's label reads Overload, only while over by more than the lift carries (`Load.felt`); on a hull with lift the HUD's label follows it live, on every other hull it is set when the battle starts.

## Overload eases to a floor
`M4` · `72d36fb` · `playtest: approved` · SPEC §5.3, §15 "Heavy refits", §16 Q42
User request (Nov 24, 2026): "overload speed should not go to zero linearly, but a number higher than that (configurable) which is the minimum speed no matter how overloaded you are". There already was a floor (`MASS.floor` 0.4), but the fall to it was a straight line at 2% of speed per 1% of overload, cut off flat at 30% over. It's now a curve: the same slope just past capacity, easing as the load grows, and settling toward the floor without reaching it.
- `massScale` (sim/behemoth.ts): over capacity, `floor + (1 − floor) × exp(−overload × (ratio − 1) / (1 − floor))`. With `MASS.overload` 2 and `MASS.floor` 0.4: 10% over keeps 83% (was 80%), 20% over 71% (60%), 30% over 62% (40%), 60% over 48% (40%), double the capacity 42% (40%). Both knobs are live in the dev console (Tweaks → `MASS`).
- It still multiplies with tread wear (`DEGRADE.treadSpeedFloor` 0.5), so a badly overloaded hull on worn treads can be at about a fifth of its rated speed.
- Tests: `tests/sim/behemoth.test.ts` "mass and tread capacity" (the slope at capacity, each further 10% costing less, never under the floor).
- **Gotcha:** this makes moderate overloads cheaper than they were (my reading of the request; SPEC §16 Q42). For the old straight line, restore `Math.max(MASS.floor, 1 - MASS.overload * (ratio - 1))`.

## Camera-follow frame
`M0` · `initial` · `playtest: approved` · SPEC §4.2
Anchored ¼ from the bottom at cruise, with smoothing lag (a surge pulls ahead, braking drifts back). It never scrolls backward and has a hard cap at 55%. `CAMERA` in tuning.ts. `frameFocus(b)` (world.ts) follows a point behind the hull while towing a trailer. The one backward scroll is `centerFrame` in the last stand.

## Vertical scrolling
`M0` · `initial` · `playtest: approved` · SPEC §4.1
Battles scroll up the screen with HUD side panels. W/S = speed, A/D = steer. The sim stays camera-agnostic (+x = forward); only `src/render/` maps it to screen-up.

---
