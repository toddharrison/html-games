# 6. Damage, power, and the reactor

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Component damage model
`M1` · `initial` · `playtest: approved` · SPEC §5.1
Armor arcs → a weighted internal pick (treads, sensors, reactor, hardpoints) on the seeded RNG; data in `content/chassis.ts`. Damaged hardpoints reload slower and spread more; a damaged turret traverses slower (floors in `DEGRADE`).
- `applyHit` (sim/behemoth.ts) → an optional `strike` focus sends a fraction straight to the treads or a hardpoint (`pickHardpoint`) → armor absorbs the rest → overflow hits one internal via `pickInternal`.
- **Gotcha:** use `damageTreads` (shared across tread sets), not `damageComponent(b, 'treads')`.

## Split front armor
`M2` · `initial` · `playtest: approved` · SPEC §5.1, §15 "Steering and front armor" (step 2 of 3)
The front zone is now front-left and front-right (80 each, as thick as a flank; the old front was 120). A front hit lands on the half on its side of the hull's centerline, so angling the hull puts fire from ahead on the leading corner. Rams and rock faces wear the half that struck.
- `ArmorArc` = `frontLeft | frontRight | rear | left | right`; `ARMOR_ARCS` and `ARC_NAMES` in content/chassis.ts. Use `ARMOR_ARCS` (or `mapArcs` in behemoth.ts) instead of listing arcs by hand. The event `Arc` is `ArmorArc | 'top'`.
- `hitArc(b, fromX, fromY, atX, atY)` (behemoth.ts): the source direction picks front/rear/flank (±45°); a front hit takes `frontHalf(hullSide(b, atX, atY))`, falling back to the source's side dead on the centerline. `hullSide` is the hull-space lateral offset (+ = right). Callers: `projectiles.ts` (the round's position) and the trailer mine blast.
- Rams: `damageFront` (collision.ts) is used by `applyObstacle` and the rock-face scrape. It wears the ram plow first (`wearPlow`), then the struck half. Within `DEAD_CENTER` (0.5 units) of the centerline it splits evenly.
- **Gotcha:** the rock-face contact point comes from `faceContact`, the middle of every rock tile in the face columns across the ground box. The first face tile pushes the hull back, so the others no longer overlap: the old code took that first tile alone (always the topmost, the hull's left), which skewed the face contact and its spark to the left.
- Content: per-half `internals` (fire control 1.25 left / 0.75 right), hardpoint `exposure` per half (pd 1.5 front-right / 0.5 front-left, sponsons 1 on their own side, centered mounts the same on both), outboard tread `exposure` 1 per half.
- Render: HUD `ARMOR_BOX` has two front boxes with a 2 px seam. `BehemothView` has `bh_plate_frontLeft/Right` + `bh_wear_frontLeft/Right` (placeholder.ts splits at the texture's middle row). The depot profile (§10) draws front-left on the near glacis and front-right as a dashed hidden line along the far side's glacis. The depot lists zones by `ARC_NAMES`.
- Run save v5: a v4 `front` gives each half the same share of integrity (`V4_FRONT` in runSave.ts holds the old size).
- **Limits:** enemies aim at the hull's center, so even a slight angle puts nearly all fire from ahead on one half (check in playtest that it reads as a choice, not twitchy). A rock-face contact snaps the heading to ~41° on its first step (the deflect shove writes `vy` directly), which throws the leading corner onto the face.

## Power
`M1` · `initial` · `playtest: approved` · SPEC §5.4
Reactor output fills a capacitor; reactor damage lowers output; power gauge on the HUD. `powerOutput`/`capacitorSize` also count auxiliary generators.
- **The Skimmer's lift draws on output** (Dec 9, 2026 · `aab5f5f` · `playtest: pending`; SPEC §5.5 "Lift on reactor power"; FEATURES §14 "The Skimmer"): `stepPower` fills the capacitor with `max(0, powerOutput − liftOf(b).draw)` a second: a power a second per 10 t the lift carries over the skirts' rating, never more than the output (then the lift carries what the output pays for and the capacitor gets nothing), and never taken from what's stored. On every other hull the draw is 0 and the step is as before. The HUD's power line shows the rate that reaches the capacitor and, while the lift draws, the draw after it: `60 +7/S LIFT 3`. So reactor damage on a loaded Skimmer first starves the capacitor, then slows the hull.

## Reactor detonation and self-destruct
`M1` · `initial` · `playtest: approved` · SPEC §5.1, §16 Q9
A destroyed reactor lights a fuse, then a detonation blast (blast kills are counted). Self-destruct: hold X for `DETONATION.selfDestructHold` (1.5 s) when Immobilized or with the reactor ≤25%. Not available after extraction.

## Ammo magazine and cook-off
`M2` · `initial` · `playtest: approved` · SPEC §5.1, §15 "Tank staples", §16 Q12
A core component deep in the hull (Class II: 40 integrity, aft of center) holding the hull's munitions. Destroyed with rounds in it, it cooks off: every hull munitions weapon's ammo goes to 0, and the blast (rounds' combined damage × `MAGAZINE.perDamage` 0.6; a full missile rack ≈ 380: was 0.3 and 190 until the user's playtest, Dec 6, "the cook off should do more damage to the tank", aa113ed; on a stock Class II that's 30 on every armor zone and ~228 inside: the spine weapon wrecked, treads ~57 of 100, fire control and turret ~38 each, reactor ~38 of 90) tears 60% (`inside`) into its neighbors and spreads the rest over every armor zone from the inside. Only on destruction, never on hits (user's call). Rounds still in it add to the reactor detonation's radius.
- **Seen** (the user: "cook off didn't trigger", aa113ed; it had gone off, but one blast at the magazine read as an ordinary hit): `Effects.cookOff(x, y, pops)`: a white flash and a shockwave ring at the magazine, the main blast and black smoke, then 10 rounds going up one after another at random points across the hull (scene-picked, render-only `Math.random`) over about 1.5 s, each fire, sparks, smoke, and a ring; the shake 900 ms at 10 (was 500 at 8); and a banner for 3 s (`cookOffShown`, `statusMessage`): "Magazine cooked off! / All ammo lost", or vented, "Magazine cooked off / Blowout panels vented it / All ammo lost". The sim is unchanged. Text audit clean.
- Content: `CoreComponent` includes `magazine`; `ChassisDef.magazine` `{hp, neighbors}` (Class II: spine 1.5, turret 1, reactor 1, fire control 1, treads 1.5; wrecked or empty ones are skipped and the rest re-weighted); `internals[arc].magazine` (0.3 front halves, 0.4 flanks, 0.6 rear); anchor (-8, 0). `MAGAZINE` and `DETONATION.radiusPerMunition` (0.02/point; full rack +12) in tuning.ts.
- Sim: `magazineRounds(b)` (hull hardpoints with ammo; trailer pods keep their own), `magazineLoad(b)`, `cookOff(b, events)` called from `damageComponent` on the magazine's destruction (after `componentDestroyed`). Event `cookOff {damage, vented}`. A cook-off can destroy the reactor and light the fuse. `detonationRadius` adds the load.
- A destroyed magazine doesn't stop anything else: a trailer ammo bunker still hands loads to hull weapons that ran dry, and the depot rearms as usual. It can only cook off once (it's at 0).
- Render: a row in the HUD's damage report once it's hurt, and `MAGAZINE_BOX` in the schematic; the depot profile's magazine piece (racks of rounds, their tips lit while there's ammunition; §10); status sparks/smoke via the core list in statusFx. On `cookOff`: two big explosions at the magazine and a heavy shake, or `Effects.vent` (a flame-and-smoke jet) when vented; sounds `vehicleKill` + `explosion`.
- Depot: repair (`CoreRepair` `magazine`, `DEPOT.perHp.magazine` 1) with its description in `CORE_INFO`. Run save v7 (v6 saves load it intact).
- Practice: `?cookoff=N` destroys the magazine N s in (pair with `?addons=blowoutPanels` to see it vent).
- Bot (8 seeds): firing everything, the magazine was never hit (armor holds); autos only (ground down), it was hit 4–9 times a battle and cooked off in 6 of 8, 2–3 s before the end, once the armor was gone. A late, death-spiral risk, as "deep in the hull" intends.

---
