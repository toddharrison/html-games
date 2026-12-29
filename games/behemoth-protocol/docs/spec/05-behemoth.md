# 5. The Behemoth (player unit)

Part of the design spec; the index is [SPEC.md](../SPEC.md).

## 5.0 Scale: how big the machine is

*The user (Dec 26, 2026), after asking how big a WW2 destroyer would be beside the hull: "update the meters in the HUD scale to be more realistic", "and record the correct size of the behemoth". The scale's figure is mine (§15 "The scale: two world units to a metre (Dec 26)", §16 Q101).*

**One world unit is half a metre:** two units to a metre, and a tile (16 units) is 8 m. It is read off the game's own tanks: the heavy tank is drawn 18 units long and the light tank 14, against real tanks of 6 to 9 m. Until Dec 26, 2026 the HUD counted ten units to a metre, which made the Class II 6.4 m long, shorter than the tanks it crushes.

| Hull | Footprint, world units | Size |
|---|---|---|
| Class II, Lance, Carrier | 64 × 40 | **32 m long, 20 m wide** |
| Skimmer | 58 × 36 | 29 m × 18 m |
| Strider | 54 × 40 over its feet (its body 40 × 22) | 27 m × 20 m (its body 20 m × 11 m) |
| Dreadnought | 90 × 56 | 45 m × 28 m |

Beside it: a heavy tank is 9 m, the gunboat 13.5 m by 6.5 m, the river 40 to 48 m across, and the battlefield 168 m wide (21 tiles). A WW2 destroyer (115 m by 12 m) would be 230 units by 24, about 14 tiles long and a tile and a half across. The Class II's cruise of 36 units a second is 18 m a second, about 65 km/h.

**Every figure in metres the game shows is on this scale** (§10): the distance to the exit, the Pursuit's lead, and the endless run's distance and score. Nothing in play changes with it: every distance in the game is kept in world units, and only the figures shown are worked from them.

## 5.1 Components
There is **no single HP bar**. The Behemoth is made up of components, each with its own integrity:

| Component | Effect when damaged | Effect when destroyed |
|---|---|---|
| **Treads** (one or more sets) | Lower speed and agility, so the battle scrolls slower | That set adds nothing. When **all** sets are gone, the Behemoth is **Immobilized** (below). |
| **Armor zones** (front-left, front-right, rear, left, right) | Absorb damage before it reaches the internals behind them | Damage passes straight through |
| **Hardpoints** (each mounted weapon) | Reduced fire rate or accuracy; turret traverse slows | Weapon offline until repaired at a depot |
| **Sensors** | Shorter auto-target range and hidden-unit reveal radius | Auto-weapons only engage at close range |
| **Fire control** | Auto-fire grows less accurate | Weapons the player bound to Auto fall back to their default trigger; built-in autos keep firing under **local control**, less accurately still |
| **Reactor** | Lower power output (§5.4) | **Reactor detonation**, which ends the run (below) |
| **Ammo magazine** | Nothing until it's destroyed (below) | Cooks off if it still holds rounds, using up every hull munitions weapon's ammo |
| **Add-ons / trailer** (§5.5) | Varies by module | Module lost; the trailer can be jettisoned first |

**Immobilized means doom.** When total tread integrity reaches zero, the Behemoth grinds to a halt and the camera eases to center it (the only time the camera moves backward). The alert clock jumps to continuous, escalating reinforcement waves from every side (ahead, behind, and across both edges of the field), each bigger than the last and sooner after it, and every enemy on the map converges. You can still fire every weapon, so it plays out as a dramatic last stand. But you can't reach the exit or the objective, so the run ends when the reactor falls. This is why tread integrity is the stat players watch most closely. Infantry rockets, sappers, mines, tank traps, and collisions all target it.

**Speed drops to half, then stops.** Minimum, cruise, and top speed all scale down with tread integrity, gradually and visibly, to a floor of **50%** (tunable) on treads that are nearly gone. Only when the last tread set is destroyed does the Behemoth stop (Immobilized). User's call (Nov 2026): a crawl toward zero made the battle drag; a half-speed Behemoth is still clearly crippled, and losing the treads outright is the cliff.

### Tread recovery
Some components let you claw tread integrity back during a battle. Recovery is **slow, limited, or costly**, so tread damage still matters, but a good build can survive a bad moment.

| Component | Type | Effect |
|---|---|---|
| **Repair drone bay** | Trailer module | Drones fly out and patch the most-damaged tread set over time, from a repair pool that refills between battles, draining power while they're out. Drones can be shot down; lost ones are replaced at depots. Once per battle, they can **revive an Immobilized Behemoth** to a fraction of tread integrity. |
| **Nanite tread weave** | Add-on | Slow, continuous tread regeneration while the capacitor has spare power. Competes with energy weapons. |
| **Spare track segments** | Munitions (ability) | Spend a charge for an instant chunk of tread integrity. Limited charges; restocked at depots. |
| **Emergency welders** | Add-on | When a tread set drops below a threshold, automatically restores it once per battle |
| **Redundant tread sets** | Add-on (extra tread set, §5.5) | More total integrity, and losing one set isn't fatal |
| **Reactive tread skirts** | Add-on | Armor over the treads: absorbs mine, sapper, and collision damage before the treads take it |

Recovering from Immobilized is **only** possible through the repair drone bay's once-per-battle revive (or future unlocks), so being stopped stays nearly always fatal.

### Reactor detonation: failure that pays off
When the reactor is destroyed, the Behemoth doesn't just fade out. It **goes up in a massive explosion**, and that's meant to be a reward in itself.

- **Death sequence:** reactor alarms, the casing glows white-hot and cracks spread across the hull. Then a slow-motion beat, a screen flash, and a huge chunky pixel-art blast with a shockwave ring, flying debris, and secondary explosions as each ammo store and weapon cooks off.
- **The blast is a weapon.** It destroys everything within a large radius. The radius and damage grow with **reactor size, the remaining munitions, and the remaining power**, so a fully loaded Behemoth makes the biggest boom. Fuel and ammo trailers add their own detonation.
- **It counts.** Kills from the death blast count toward salvage tallies, milestones, and unlocks. Some milestones are specifically about the blast: *go under the Monolith and detonate*, *destroy 50 units in your final explosion*, *level an entire town block*. Failure still moves your progression forward.
- **Final protocol (self-destruct):** once Immobilized, or with the reactor critical, the player can hold a key to **trigger detonation deliberately**. Time it so the converging enemies (or the Monolith) are packed close, for a last-stand payoff.
- **Run summary** opens with the blast: units vaporized, the biggest thing taken out, and a replay-style still frame of the moment. *(M3, implemented: see §3 "Run summary". "Biggest" is the blast kill with the highest threat.)*

### Ammo magazine: the munitions build's risk
In real tanks, a hit on the ammo store is the classic catastrophic kill. The Behemoth gets the same weakness, so munitions builds carry a risk that energy and ballistic builds don't.

- The **magazine** is an internal component, like the sensors. It sits deep in the hull, with low exposure on every arc. It's where the hull's munitions weapons keep their ammo (missiles, howitzer and mortar shells, flamethrower fuel), so the ammo counts on the weapon strip are what's in it. Energy and ballistic weapons don't use it.
- **Cook-off.** When the magazine is destroyed while it still holds rounds, they go off inside the hull. The blast damages the components next to it and the armor around it from the inside. The damage grows with the rounds left, so a magazine you've fired empty is safe. It cooks off only when it's destroyed, never on a hit before that (user's call, Nov 2026). The cost is the rounds: the weapons it feeds are otherwise untouched, and a trailer ammo bunker can still refill them.
- **Blowout panels** (add-on): a cook-off vents outward through the deck instead. The rounds are still lost, but the components next to it and the armor are spared; the panels blow off and protect nothing until they're repaired at a depot. It's the munitions build's insurance.
- The trailer's ammo bunker already cooks off on its own (§15 "Trailer (M2)"), outside the hull; the magazine is the risk you carry inside it.
- **Death blast:** the rounds left in the magazine add to the reactor detonation, as "the remaining munitions" (above) already does.

- The **direction a hit comes from** determines which armor zone it strikes, so facing matters. The front is split at the hull's centerline: a front hit lands on the half on the side where it struck, so angling the hull decides which front corner takes fire from ahead.
- An intact armor zone absorbs the whole hit. Only the damage that gets through it reaches an internal component, chosen by weighted random (seeded) from a per-chassis exposure table: each arc has weights for the treads, sensors, and reactor, and each hardpoint has its own per-arc exposure (the reactor sits at the rear, sensors at the front, tread pods along the flanks). Destroyed components and empty slots are skipped.
- Some attacks bypass armor and strike a component directly: ramming strains the treads, infantry rockets hit the treads, and enemy missiles send half their damage into a hardpoint exposed on the struck arc (the rest hits the armor). Later: mines and sappers.
- **Reactor destroyed → detonation:** a short fuse (about 2 s, with a slow-motion beat at the end) during which the Behemoth coasts to a stop and its weapons go dead, then the blast. Units inside the radius are vaporized and a fringe beyond it takes falling-off damage; terrain inside is levelled.

## 5.2 Hardpoints, turrets, and bindings
- The chassis has hardpoint slots with **sizes** (S / M / L) and **positions** (turret, hull-front, flanks, rear). Position determines firing arc. A weapon fits only a slot of **its own size** (M2, provisional): L weapons are main guns, so every turret ring's main slot carries one.
- Each hardpoint has a mount point on the hull and a **firing arc** (turrets and the spine rack cover 360°; the prow covers about ±70° forward; flank mounts cover their side). Own-mount weapons swing toward their target inside the arc and only fire when lined up.
- **Turret rings.** A turret is a ring with its own pivot, traverse rate, and mount slots. A chassis declares its rings, and add-ons (the dorsal ring) or trailer modules can add more. Every ring traverses toward the cursor at its own rate (a heavy main ring lags while a lighter one snaps on), and its guns fire along the ring's current facing. The ring's main (L) slot sets its integrity: damage slows its traverse, and destroyed, it's stuck. A **coaxial** slot is an extra slot on a ring that fires along the ring's facing with no traverse of its own: full 360° coverage, but only where the turret points. A **twin turret** (add-on, §5.5) puts a second L slot on the main ring: two main guns side by side, turning together.
- **Bindings.** A weapon's *behavior* (shell at the cursor, homing missile salvo, intercept) belongs to the weapon; its *trigger* is the player's choice per hardpoint: **LMB**, **RMB**, **Space**, or **Auto**, set at the depot for free. Each weapon type has a default binding (main guns LMB, secondaries RMB, missiles Space, the rest Auto), so new weapons work without setup, and lists which bindings it allows: L guns and coax weapons are never Auto (but a hull may say a turret ring of its own can be: the Dreadnought's two, §5.5); point defense is Auto only. Everything on a trigger fires together, except that **two or more L guns on one trigger ripple**: each pull fires the next ready gun in turn, at most one every ~0.25 s, so holding ripples and clicking alternates. Splitting the main guns over LMB and RMB fires them independently.
- **Fire control** is a core component, like the sensors. Anything firing on its own uses it: a shot's spread is the weapon's own spread × the fire-control spread, which widens with damage, over the autos' accuracy, 0.9 (the user, Dec 20, 2026: "reduce the accuracy of behemoth automated guns by 10%"; so a spread 1/0.9 as wide, and point defense's odds × 0.9), and one auto bullet or shell in ten **falls short** of its target, ending well before it (the user, Dec 20: "cause some shots to fall short"). It has **channels** (2 on Class II; a third with the **Auto link** upgrade, more with a better fire control, §5.6): each weapon the player binds to Auto uses one (a main turret on Auto, two: §5.5 "The Dreadnought"), while weapons that are Auto by default don't. Destroyed, player-bound weapons fall back to their default trigger, and the built-in autos keep firing under local control at a further accuracy penalty (start around 2.5×; tune in playtest). Keys 1–4 still toggle auto groups (player-bound autos are group 4).
- **Missiles** lock on to the unit nearest the cursor (within a small radius) when the salvo starts, then home in. With nothing to lock on to, the salvo flies to the cursor point and bursts there.
- **Autos** engage the nearest valid target in range, in arc, and in line of fire; reach shrinks with sensor damage. **Point defense** shoots down incoming missiles first, then shells.

## 5.3 Mass and tread capacity
- Every installed system and add-on has **mass** (tons). A wrecked weapon still weighs until it's removed at a depot.
- Each tread set has a **mass capacity**. Up to that capacity, speed drops gently as mass increases. Above it, speed drops steeply.
- More guns therefore means slower, unless you also add treads. This is the core loadout trade-off, and it ties directly into growth (§5.5).
- Mass scales the minimum, cruise, and top speeds, acceleration, and lateral speed, on top of tread integrity (the two multiply). The chassis' listed speeds are its speeds **at rated capacity**: an empty machine is 15% faster. Over capacity the speed falls on a **curve that levels out at a floor** (user's call, Nov 24, 2026: "overload speed should not go to zero linearly, but a number higher than that (configurable) which is the minimum speed no matter how overloaded you are"): it starts off at 2% of speed per 1% of overload and eases as the load grows, so 10% over costs 17%, 30% over 38%, 60% over 52%, and no load ever costs more than 60%. The floor is `MASS.floor` (0.4 of the rated speeds) and the steepness `MASS.overload`; both are live in the dev console. (Until then it was a straight line, 20% per 10% over, cut off flat at the same 40% floor, which a Behemoth hit at 30% over.)
- With several tread sets, capacity is the sum over the sets that still work, so losing one can tip the Behemoth into overload. Add-ons weigh too (§5.5).
- Class II (M2): capacity 280 t; the starting loadout weighs 245 t (88%). Weapons: S 12–16 t, M 40–70 t, L 110–150 t. Swapping in the siege howitzer alone puts it just over (285 t, about 4% slower). A twin turret with a second heavy cannon on a stock hull is 385 t, 38% over: cruise 21 (it was 14 on the old line), and back to 36 with outboard treads under it (420/420 t). The depot shows the load and the resulting cruise, and install and remove buttons preview the change; the battle HUD's speed label reads OVERLOAD while over capacity.

## 5.4 Power
The reactor generates **power per second** into a **capacitor** (maximum storage). Weapons fall into three categories:

| Category | Cost to fire | Trade-off |
|---|---|---|
| **Ballistic** | Nothing | Reliable baseline, lower damage |
| **Munitions** | Finite ammo, refilled only at depots | High burst damage, but you need to plan depot stops |
| **Energy** | Power from the capacitor | Unlimited ammo, limited by reactor output. Competes with shields and abilities. |

- When the capacitor runs dry, energy weapons and abilities stop until it recharges.
- **Stacking energy weapons takes a better reactor** (the user's call, Dec 13, 2026; §15 "Energy weapons share the reactor (Dec 13)"): a stock reactor feeds about one energy weapon, and a hull that carries several starves until the reactor is upgraded (a grade, Cap banks, §5.6). That is the build's price, not something to tune away.
- **Reactor damage lowers output**, so a damaged Behemoth running an energy build gets weaker quickly.
- Toggling auto groups off (1–4) is how you route power to what matters.
- This makes builds meaningfully different. An energy build is self-sufficient but power-starved. A munitions build hits hard but depends on depots. A ballistic build is steady and needs nothing.

## 5.5 Growth: getting bigger
Size progresses on three layers:

**Within a run: add-ons** (bought or found at depots) physically enlarge the Behemoth:

| Add-on | Effect |
|---|---|
| **Extra tread set** | More mass capacity and tread integrity; wider footprint. It takes the upgrades the main treads take (§5.6) |
| **Amphibious kit** | Floats and screws fitted to the treads (the user, Dec 26, 2026: "an amphibious modification for treads, that works like outboard treads, that removes damage from deep water and partially increases speed in water"): **deep water no longer wears the treads**, and the hull is **faster through water**: in deep water it is held to half way between its minimum speed and its cruise where a hull without it drops to its minimum, and in shallows to half way between cruise and top speed where a hull without it is held to cruise. Bought at a depot like the extra tread set, shown on the hull, and it serves every tread set the hull has. Only hulls on treads take it (not the Strider, which wades already, nor the Skimmer, which is free on water). The weight, the price, the two halves, and that it sits beside the extra tread set and not in its place are mine (§15 "The amphibious kit (Dec 26)", §16 Q102) |
| **Sponsons** | Additional side hardpoints, sold one side at a time (a lopsided build is allowed) |
| **Dorsal turret ring** | A second turret ring with an L slot, on the aft deck above the spine; arrives empty |
| **Coaxial mount** | An M slot on the main turret that fires along its facing (§5.2) |
| **Twin turret** | The main turret rebuilt for two main guns (user's request, Nov 24, 2026): a second L slot on the main ring, the two guns either side of the centerline. Arrives empty; 30 t before its gun. On one trigger the two ripple (§5.2) |
| **Ram plow** | Ram gear; a blade over the nose that takes ram and plowing damage before the front armor (incoming fire skips it), and 60% of a ram's tread strain (the user, Dec 22, 2026; §4.2). It takes two upgrades of its own (§5.6): **Harden**, and the **Breaker**, which breaks rock (§4.2) |
| **ECM suite** | A radome on the deck that **scatters guided missiles** (user's request, Dec 7, 2026: "ecm missile scatterer (like on the convoy)"): an enemy missile homing on the Behemoth loses its lock as it comes within reach and flies on to a spot beside the hull, where it bursts. Most are fooled, not all. It draws a little power all the time it's on and goes off with the point defense (key 2). Details in §15 "Combat drones and ECM (Dec 7)" |
| **Blowout panels** | A magazine cook-off vents outward instead of wrecking the components next to it (§5.1) |
| **Trailer** | *The tow (user's call, Nov 29, 2026: "when I turn back and forth the trailer thrashes ... its connection should be looser"): the tow bar pivots under the middle of the hull, not at the hitch on its rear, so the trailer follows the track the hull drives and the hull's tail swings ahead of it on the bar (`TRAILER.pivot`).* A towed, articulated unit with its own slots and armor, in **three sizes** (user's request, Nov 24, 2026): the trailer (2 bays), the **heavy trailer** (3), and the **super-heavy trailer** (4, as long as the hull). A bigger one bought at a depot takes over from the one in tow (§15 "Heavy refits"). Options: **missile pod** (extra missile capacity/salvos), **missile erector** (two ballistic missiles, §6), **ammo bunker**, **auxiliary generator** (more power), **drone bay** (repair drones), **sentinel bay** (point-defense laser drones), **hunter bay** (attack drones), **BFR cradle** (one very big rocket, §6); the three drone bays are told apart below the table. It takes rear hits first, which makes it a target for hovercraft raiders. It **crushes what it meets** like the hull, and pays for it itself (§4.2). It can be **jettisoned** in an emergency and detonates like a mine. Limit one in v1. Details in §15 "Trailer (M2)". |

**Drone bays** (trailer modules; user's request, Dec 7, 2026: "laser point defence drone module", "attack drone module"). All three kinds of drone are the same small machine with a different job, and the same rules hold for each: a drone out of its bay drains power, a round or a blast that reaches it kills it, a lost drone stays lost until a depot replaces it, and a wrecked bay or a lost trailer takes its drones with it.
- **Repair drones** (the drone bay, §5.1): patch the treads; the only ones that can revive an Immobilized Behemoth.
- **Sentinels** (the sentinel bay): fly out when there's something to shoot down and circle the hull and its trailer, each with a small point-defense laser: missiles first, then shells, as the hull's own point defense does it, a little power an intercept. Out on their circle they reach rounds the hull's own mounts can't, the ones coming for the trailer too. Key 2 (point defense) sends them home.
- **Hunters** (the hunter bay): fly out to the nearest enemy in reach of the hull, circle it, and work it over with a light gun until it's dead or their ammunition is gone, then come home to rearm from the bay's store of 40 magazines, which a depot refills (10 until Dec 10, 2026: the user's call from play, "they are out of the action too quickly"; a full store costs what it did, §15 "Playtest notes (Dec 10)"). Good against troops and light vehicles, weak against heavy armor. Key 3 sends them home.

**Between runs: hulls** (chosen at run start). *User's call (Dec 7, 2026; §15 "Hulls (Dec 7)"):* a hull is a different machine, not a size of the same one. The plain size classes this section used to plan (Class I fast and light, Class III colossal) are retired: the **Skimmer** and the **Dreadnought** take their places. Six hulls; the Class II is open from the start and the other five are opened by commendations (§9.1; provisional, §16 Q61). Every number is relative to the Class II and provisional.

| Hull | Size | Character |
|---|---|---|
| **Class II** | Huge | Balanced: one turret, treads (the starting hull, unchanged) |
| **Lance** | Huge | A wedge with **no turret**: every gun faces forward in a narrow arc, and steering is aiming. The heaviest front, a thin blind rear, a born rammer |
| **Strider** | Large | **Four legs** in place of treads: it steps over what a tracked hull plows through or is turned aside by, and crushes almost nothing. Light, tall, no trailer |
| **Skimmer** | Large | **Ground-effect skirts** in place of treads: the fastest, drifts wide, skims water, ice, bog and mines, and can't crush. The lightest |
| **Dreadnought** | Colossal | **Two main turrets**, fore and aft, and broadside batteries. Slow, a wide turn, a huge target; flattens what it meets |
| **Carrier** | Huge | A flat deck with **three module bays built in** (it starts with drones in them) and few guns of its own |

**Each hull starts with its own main gun** (user's call from play, Dec 10, 2026: "different vehicles should start with different starting weapons"; §15 "Playtest notes (Dec 10)"): the Class II the heavy cannon, the Lance the **arc projector**, the Strider the **heavy laser**, the Skimmer the **siege howitzer** (the user, Dec 26, 2026: "the skimmer to have the seige howitzer as it's starting weapon"; the ballistic missile launcher from Dec 10 until then; §15 "The Skimmer starts with the siege howitzer (Dec 26)"), the Dreadnought the titan cannon fore and the heavy cannon aft, the Carrier no main gun (an autocannon on its island, and its drones). Before Dec 10 the Lance, the Strider, and the Skimmer all came with the Class II's heavy cannon. No other hull starts with the siege howitzer.

**The Lance** (the user's: "a triangle like tank with no 360 turrets but many weapons facing forward on its wedge shape. maybe it can add a sponson to the rear").
- **Guns:** no turret ring, so no dorsal ring, coaxial mount, or twin turret either. A **casemate** main gun (L) on the centerline, a medium mount (M) on each face of the wedge and another at each **shoulder**, a small mount (S) at each bow, and point defense on the aft deck (all round, as anywhere). Seven guns forward. *The shoulders were small mounts until Dec 10, 2026* (the user's call from play: "the lance needs two of the side small hardpoints changed to medium"; the shoulders, not the bows, his pick: the wedge is widest there and theirs are the widest arcs). It starts with the arc projector in the casemate, an autocannon on the left face and at each shoulder (RMB), a missile rack on the right face, and AP guns at the bows.
- **Aiming** (my pick, the user's go-ahead): each gun swings to the cursor inside its own arc and fires only when lined up (§5.2's own-mount rule). The cursor picks the range and the fine aim; the hull picks the direction. **The arcs widen from the centerline out** (user's request, Dec 9, 2026, the angles mine and approved; §15 "The Lance's arcs (Dec 9)"): the casemate ±15°; the bow mounts, nearest the centerline, from 10° across it to 46° out on their own side; the face mounts from 20° across to 68° out; the shoulder mounts, outermost, from 10° across to 90° out, straight abeam. (The 10° across is what lets a gun mounted off the centerline bear on a target dead ahead of the hull: with an inner edge at the mount's own dead ahead, as the user approved the angles and as the small mounts were before, a target on the hull's centerline sat a few degrees outside all four. Mine, approved by the user the same day.) So all seven guns bear dead ahead, three on a side at 30° off, two at 60°, one at 80°, and none behind abeam: the heavy gun is still aimed by steering, a flanker is shot at but lightly, and a target behind can't be shot until the hull turns (or a tail sponson is fitted). *Before Dec 9:* the faces ±20°, every small mount to about 45° out.
- **Armor:** the two front zones are the heaviest of any hull's (about 1.5× the Class II's); the flanks are thinner (about 0.75×) and the rear thin (about 0.5×).
- **Ram:** the prow is a plow. It rams from the start as a Class II does with a ram plow fitted, and takes the plow's upgrades (Harden, the Breaker, §5.6).
- **Tail sponson** (add-on, the Lance only): one M mount on the stern covering the rear half-circle. Arrives empty. It's what a Lance buys to cover its blind side; the flank sponsons aren't sold to it.
- **Drive:** treads. A little faster ahead than the Class II and quicker into a turn, since the turn is the aim. *As built:* it carries more than the Class II (415 t against 280; 350 t until the shoulders went to M mounts, raised so it starts at the same 88% of its rating: the user's call, Dec 10, 2026), so seven guns and the prow fit under its capacity. A missile rack is the one exception to holding fire: it fires wherever the cursor is, its missiles leaving forward and then homing. Vertical rounds and rocket salvos hold fire like the guns. The casemate, which has no traverse of its own, is laid by its mount, and takes the Traverse mod.

**The Strider** (the user's: "a 4 legged spider like mech". The wasteland's enemy is the *spider walker*, so the player's hull has its own name).
- **Legs:** four legs in place of tread sets, each hit on its own. They follow the tread rules: speed falls with their integrity to the same floor, a wrecked leg carries nothing (so the load on the other three goes up and it limps), and with all four gone it is Immobilized. The HUD and depot say *legs*.
- **Stepping over** (my pick, the user's go-ahead): it walks over rubble, wrecks, craters, tank traps, the soft ground that holds a tracked hull to cruise (snow drifts, dunes; bog when a biome has it), and **rock** (nothing turns it aside) at full speed, and wades deep water at cruise with no wear. Units and obstacles up to the medium class (§4.2) pass under it untouched: no ram, no damage either way. Only what a **foot** comes down on is crushed (troops, light vehicles), so it crushes almost nothing and a mine goes off only under a foot.
- **What it can't step over:** the heavy class (bunkers, walls, siege tanks, train cars), any **tall building** while it stands (towers, factories, churches, and the like: it pays for those what any hull pays, and steps over their rubble). It shoulders through as any hull does, since nothing stops a Behemoth, and pays in full with its legs and front armor: no ram gear fits it.
- **Height:** its guns fire over the low cover that blocks a tracked hull's direct fire (hedges, walls, small buildings), and what it can fire over can fire back at it. Large buildings block it like anything else.
- **Sidestep:** the quickest sideways of any hull (about 1.5× the Class II).
- **Fit:** one turret (L) with a **cupola** on its roof (S, all round: it turns on its own, wherever the main gun points), a chin mount (M, forward), a small mount on each flank, point defense. 0.8× the Class II's capacity (224 t) and about 0.7× its armor; its speed on open ground is the Class II's. It starts with the heavy laser in the turret and AP guns in the cupola. *The cupola came on Dec 10, 2026* (the user's call from play: the Strider and the Skimmer "feel under gunned, maybe they each one more small 360 angle guns"; its place on the turret's roof is mine: neither hull's deck has room for another mount), and with it the capacity rose from 200 t (0.7×) so the hull starts at the same 95% of its rating (the user's call). No plow, no outboard treads, no trailer. **One deck bay** on its back (below), empty at the start.

**The Skimmer.**
- **Skirts** in place of tread sets, under the same rules (speed falls with their integrity; with all gone it settles and is Immobilized). The HUD and depot say *skirts*. **Each of the four sections is half again as tough as a quarter of a Class II's treads** (the user, Dec 26, 2026: "the skimmer having skirts that are 50% tougher than now"): 37.5 integrity a section, 150 between them, where they had 25 and 100 (§15 "The Skimmer's skirts 50% tougher (Dec 26)").
- **Speed:** about 1.35× the Class II's cruise and top, and a **higher minimum** too (about 1.3×): it can't dawdle.
- **Drift:** slow to start sideways and slow to stop, with a high sideways speed once it's going. It slides through a turn. **Its nose answers first and its course follows** (the user, Dec 28, 2026: "let's introduce some drift to it's movement"; the reading provisional, §15 "The Skimmer drifts (Dec 28)"): the steering turns the nose as it always turned the hull, and the way it moves follows half a second behind (`drift` 0.5 s), so it points into a turn ahead of where it is going (about 10° at cruise, 7° at top, steering hard), straightens ahead of its slide when let go, slides on about 20 units further across than it would without, and settles about a second and a half later. It ends as far across as the same steering took it before: the slide comes late, never more. It never slides faster sideways or turns further than before, on a straight it holds its lane as before, and what it hits is where it is, turned as it points.
- **Skimming:** deep water, ice (which never breaks under it), and soft ground (snow drifts, dunes; bog when a biome has it) cost it nothing, and pressure mines don't go off under it.
- **It can't crush.** Troops, fences, hedges, and forest still go under it; anything bigger costs it a class more than it costs the Class II (light as medium, medium as heavy, §4.2). No ram plow, no outboard treads, no trailer, no dorsal ring, no twin turret.
- **Fit:** one turret (L) with a **cupola** on its roof (S, all round, as the Strider's), a spine rack (M), a small mount on each flank, point defense. About 0.69× the Class II's capacity (192 t since Dec 26, 2026, exactly its starting load; 188 t and 0.67× from Dec 10 until then) and 0.6× its armor. It starts with the siege howitzer in the turret (since Dec 26, 2026; the ballistic missile launcher before), AP guns in the cupola, and the spine empty. *The cupola came on Dec 10, 2026, with the Strider's*, and the skirts' rating rose from 156 t (0.55×) so the hull starts at the same 97% of it (the user's call).
- **Lift on reactor power** (user's request, Dec 9, 2026: "use power from it's reactor to lift more tonnage, this would make more builds viable not just the default load out"; the shape and numbers are mine and provisional, §15 "The Skimmer's lift (Dec 9)"): the cushion carries load over the skirts' rating on reactor output, by itself: 1 power a second for every 10 t over, up to 60% over the rating. Load the lift carries costs no speed. It is a steady tax on what the reactor makes (the capacitor fills that much slower), not a drain on what's stored, so firing never drops the hull. What the lift can't carry (past the ceiling, or when the reactor, damaged, makes less than the lift asks) is overload under §5.3's curve. The hull as it comes is under its rating and draws nothing. The depot and the HUD show the lift's draw beside the load. *Since the rating rose to 192 t (Dec 26, 2026, the user: "starting lift sufficient for it's default load, without power"; §15 "The Skimmer's skirts carry its start (Dec 26)")* the skirts carry the starting load, siege howitzer and all, with nothing drawn, and the ceiling is 115.2 t. *Since the rating rose to 188 t (Dec 10, 2026)* the ceiling was 112.8 t, more than the 100 t a Gen 1 reactor's whole output carries: on the reactor it comes with, the reactor is the limit, and the ceiling is reached only with a better one or a skirt section lost.

**The Dreadnought.**
- **Guns:** two main turret rings, fore and aft, each with an L slot and turning on its own; an M mount and three S mounts in a broadside battery on each flank; two point-defense mounts. Three fire-control channels.
- **Either main turret can be set to Auto** (user's request, Dec 9, 2026: "the second turret (rear) should be able to be put on auto. maybe both ... it's important for them to be able to aim independently"; §15 "The Dreadnought's turrets on Auto (Dec 9)"), the one exception to §5.2's "L guns are never Auto", and the Dreadnought's alone. A turret on Auto ignores the cursor: it picks its own target as the auto guns do, turns to it at its ring's rate, fires when it bears, and with nothing to shoot turns back to face its own end of the hull. It takes **two channels** (the user's call), so one turret on Auto leaves one of the three, and both need a fourth channel (the Auto link, or a better fire control's own, §5.6) and leave none. A turret keeps its setting when its gun is swapped at the depot, if the new gun and the channels allow (mine, provisional). A twin turret's second gun or a coax on a turret that is on Auto fires with it and takes no channel of its own (mine, provisional). **The hull as it comes has its aft turret on Auto** and its fore turret on LMB (the user's call), using two of its three channels.
- **Drawn stacked** (user's request, Dec 9, 2026): the aft turret is drawn over the dorsal ring's turret when one is fitted, and that over the fore turret, barrels included; with no dorsal ring the aft is over the fore.
- **Bulk:** about 1.8× the Class II's capacity and 1.6× its armor, four tread sets, a bigger reactor and capacitor (about 1.4×), a hull about 1.4× as long and wide. About 0.7× the speed and 0.6× the sideways speed.
- **It flattens:** medium obstacles cost it what light ones cost a Class II (§4.2). Its weight goes through the rules that already weigh a hull (thin ice, anything else that carries a load). *As built:* its stock load (444 t) is over a girder bridge's 400 t, so every bridge it drives onto falls and it fords.
- **The camera stays at the same scale** (provisional; §16 Q2): it just fills more of the screen.
- Every add-on fits it.

**The Carrier.**
- **Deck bays:** three, built into the hull. They are bays, not fixed drones (the user, Dec 7, 2026: "built in bays instead of hard coded drones"): each takes any trailer module, and the drones are only what the hull starts with, a **repair drone bay**, a **sentinel bay**, and a **hunter bay**, any of which can be swapped out at a depot for another module (a missile pod, a second hunter bay, anything a trailer carries). A Carrier's deck bay has a hangar under it, so a drone module in one flies **three drones** where a trailer's flies two; other modules work in it as they do on a trailer.
- **Guns:** no main gun. A light island turret at the deck's edge (an M gun, all round), a small mount on each flank, two point-defense mounts.
- **Power:** a reactor about 1.3× the Class II's, for the drones it keeps out.
- **Bulk:** the Class II's capacity and armor, about 0.9× its speed. It can tow a trailer as well, and the trailer's bays work as they always have. *As built:* with one M mount and four S mounts it starts at 61% of its capacity and can't reach 85% on its own guns: the room is for a trailer and heavier modules (§16 Q57).

**Deck bays** are module bays built into a hull (three on the Carrier, one on the Strider). A deck bay takes any trailer module, swapped at the depot as a trailer's are. A module in a deck bay sits behind the hull's armor and can't be cut loose with a trailer.

**Trade-offs of size:** more slots, more armor, and a bigger crush footprint, but also a bigger target, more mass, a slower turn rate, and trouble with narrow passes and bridge weight limits.

Because components are drawn separately (§11), add-ons appear on the sprite as they're installed. *[DECIDE]* whether the camera zooms out as the Behemoth grows.

## 5.6 Component upgrades
Parts get better in two ways, both bought at depots (user's calls, Nov 2026):

- **Grades.** Every core component (reactor, sensors, fire control, magazine, and the treads) comes in **Gen 1** (what the chassis is built with), **Gen 2**, and **Gen 3**. A higher grade **replaces** the component: it arrives whole, the old one sells back (§8.2), and any mods on the old one go with it. Higher grades are **better but heavier**, so they compete with guns for tread capacity (§5.3). Grades turn up in the depot's seeded stock (0–2 a depot, only grades above what's fitted), so they're finds, and **later sectors offer better ones** (§8.2 "Generations": no Gen 3 in sector 1). **The treads' grade is every tread set's** (user's call, Nov 24, 2026: "the outboard treads should have upgrades just like the main treads"): outboard pods get the same multipliers on their own capacity and integrity, at no extra mass or price.
- **Mods.** Leveled tracks bought on one part, up to **level 3** (the Auto link and the Breaker: one), each level costing salvage and one depot action. They're **always on offer** on any part that takes them, so a build can be planned. Each level adds a little mass. A part keeps the share of integrity it had when a mod raises its maximum, so hardening a wreck doesn't repair it.

| Grade | Gen 2 | Gen 3 |
|---|---|---|
| Reactor | +15 t: output ×1.3, capacitor ×1.25, integrity ×1.15, detonation ×1.15 | +30 t: output ×1.6, capacitor ×1.5, integrity ×1.3, detonation ×1.3 |
| Sensors | +3 t: reveal radius ×1.3, auto reach ×1.1, integrity ×1.25 | +6 t: reveal ×1.6, auto reach ×1.2, integrity ×1.5 |
| Fire control | +4 t: +1 channel, auto spread ×0.8, integrity ×1.25 | +8 t: +2 channels, spread ×0.6, integrity ×1.5 |
| Magazine | +8 t: cook-off ×0.7, integrity ×1.5 | +16 t: cook-off ×0.45, integrity ×2 |
| Treads | +10 t: capacity ×1.15, integrity ×1.2 | +20 t: capacity ×1.3, integrity ×1.4 |

| Mod track | Goes on | A level |
|---|---|---|
| **Harden** | Core components, hardpoint mounts, add-on tread sets, and the ram plow (user's request, Nov 25, 2026: "we should be able to upgrade the durability of the plow"; its 80 becomes 96, 112, 128) | +20% integrity, 2 t |
| **Traverse** | A turret ring (via its main slot) or a mount that turns on its own | +25% traverse, 1 t |
| **Plate** | One armor zone; the two front halves take **one** Plate (user's call, Nov 2026) | +20% armor, 4 t |
| **Cap bank** | The reactor | +20% capacitor, 3 t |
| **Load** | The treads (user request, Nov 2026: carry more without a second tread set), and each add-on tread set on its own (the outboard pods: +11 t a level) | +8% load capacity, 3 t (three levels: +24%, 67 t on a Class II, well short of outboard treads' +140 t) |
| **Auto link** | Fire control (user request, Nov 24, 2026: "auto targeting should be upgradable to 3 autos, but be expensive") | +1 Auto channel, 4 t; **one level only**, 240 salvage (the dearest upgrade there is). On top of the fire control's own channels, so 3 on a stock Class II |
| **Breaker** | The ram plow (user's request, Nov 25, 2026: "an upgrade to the plow that allows the behemoth to crush rocks instead of being redirected left or right") | Rock at the nose is broken and driven over instead of turning the hull aside (§4.2), while the blade holds, and a building plowed costs a fifth less, all of it on the blade (Dec 22, 2026; §4.2); 6 t; **one level only**, 110 salvage (a little under the plow's own 120) |

Mods on **hull fixtures** (mounts, rings, armor zones) stay when the weapon in the slot is swapped; removing a mount add-on (a sponson, the dorsal ring, a twin turret), an add-on tread set, or the ram plow takes its mods with it, and they add to its resale. Mods on a **core component** go with it when it's replaced by a higher grade. Plate goes with the armor the same way when the armor's grade is replaced (§8.2a; the user, Dec 27, 2026). A coax, or a twin turret's second gun, has no traverse of its own (it turns with its ring), and a traverse mod is refused on a mount whose weapon is fixed. Trailer modules and the other add-ons' own parts (panels, the trailer frame) take no mods yet. The armor's own grade and the weapons' generations are §8.2a (a draft of Dec 27, 2026, being built in sections). *Numbers are provisional; see §16 Q15.*
