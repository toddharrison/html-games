# 6. Weapons

Part of the design spec; the index is [SPEC.md](../SPEC.md).

| Weapon | Category | Role | Best against | Notes |
|---|---|---|---|---|
| Heavy cannon | Ballistic | Main | Tanks, structures | The baseline main gun, slow reload |
| Titan cannon | Ballistic | Main (L) | Tanks, structures, anything the heavy cannon is for | *Implemented (user's request, Nov 24, 2026: "a weapon upgrade to the heavy cannon, that's the same type but bigger (still an L)"):* the same gun and the same four shells (§6.2), about half again as big: HE 60 damage over a 24 blast (the heavy cannon: 40 over 18), AP 85 with armor-piercing 0.6, canister 14 pellets of 7, incendiary 30 over 26; reach 360 (320). Reload 2 s (1.5), 150 t (110), 250 salvage (160). A Gen 2 find (§8.2) *Weapon balance (Dec 6, 2026, §15):* canister tightened with the heavy cannon's: 14 × 8 out to 170, spread ±0.16, ×0.8 vs light. |
| Railgun | Energy | Main (L) | Heavy armor; pierces through lines | *Implemented (Nov 2026):* a hypervelocity slug resolved at once along the barrel (reach 440): it goes **through every unit in its line**, 70 to the first and 80% of that past each, **straight through front armor** (armor-piercing 1, ×1.3 vs heavy, ×0.5 vs infantry), and **punches through cover**, keeping 55% past each wall or building (which it damages), until rock stops it or it's spent. 24 power, 2.6 s reload. No charge-up for now *Weapon balance (Dec 6, 2026, §15):* 90 a slug every 2.3 s (70 and 2.6 s before), so it out-hits the heavy cannon's AP on armor. *Its look (user's call, Dec 7, 2026: the shot "looks kind of like a laser" and "looks disjointed from the barrel (it stays still while the behemoth moves). instead it should be more like a wake cloud, which being left behind is fine"):* no drawn line. The slug is too fast to see; what shows is the flash at the muzzle, which stays on the barrel, and the **wake** it tears through the air: a pale cloud along its path that swells, drifts, and thins out over about a second, left behind where it was made as the Behemoth drives on. The coilgun's is the same, thinner and sooner gone. |
| Ballistic missile launcher | Munitions | Main (L); also a trailer module | Groups, positions, anything in the open | *Implemented (Nov 2026):* one big missile **launched straight up**, so it comes down on the cursor wherever the mount points (110–440 out), about two seconds later; a red ring marks where. 110 damage over a 48 blast that **craters all the open ground in it**, the biggest blast short of the reactor. 6 shots. The trailer's **missile erector** module carries two, fired on Space *Weapon balance (Dec 6, 2026, §15):* 9 a load on the L launcher (6 before); the erector keeps 2. |
| Autocannon | Ballistic | Secondary | Light/medium vehicles | |
| Pulse laser | Energy | Auto (S) | Infantry, light vehicles | Instant beam, short reach; a little power per pulse |
| Beam laser | Energy | Secondary (M) | Anything; precise | Pulses so fast it reads as one steady beam; drains power faster than the reactor refills it. Held on a unit among the trees, or on a house, it can set it alight (§6.3) |
| Heavy laser | Energy | Main (L) | Tanks, long range | Instant, pinpoint strikes; no splash; large power cost per shot *Weapon balance (Dec 6, 2026, §15):* 50 a shot (42 before); power unchanged at 16.5. |
| Missile rack | Munitions | Missile | Anything; big damage | Lock-on salvos; the README's "refill missile launchers". Ammo counts **shots**: a salvo of four is one (user's call, Nov 2026; the rack holds 24 shots, the number of missiles it held before) |
| Anti-personnel guns | Ballistic | Auto | Infantry | Many small mounts; short range *Weapon balance (Dec 6, 2026, §15):* reach 110 (75 before, inside the infantry's rockets). |
| Point-defense guns | Ballistic | Auto | Incoming missiles and shells | |
| Point-defense laser | Energy | Auto | Incoming missiles and shells | More reliable than PD guns; costs power per intercept |
| Mortar | Munitions | Auto | Units behind cover or in forests | Indirect fire over ridges *Weapon balance (Dec 6, 2026, §15):* 20 over a 20 blast every 2 s, 40 rounds (14 over 16, 2.2 s, 30 before). |
| Flamethrower | Munitions (fuel) | Auto (M) | Infantry, forests, buildings | Burns away cover. *Implemented (Nov 2026):* a stream of burning fuel (reach 90, ±11°), ten licks a second, 250 licks to a tank. It strikes every unit in the cone it has a clear line to (×1.6 vs infantry, ×0.3 vs heavy) and **sets it burning** (5/s for 3 s, renewed by fresh flame). It **sets alight** what burns along its path, **leaves the ground burning** where the stream lands (past 28 out, for 2.5 s), and stops at the first cover that blocks shots. How fire then burns, spreads, and smokes is §6.3. Auto group 1, with the AP guns *Weapon balance (Dec 6, 2026, §15):* reach 115, 1.8 a lick (90, 1.6 before). |
| Shield projector | Energy (module) | Passive | Absorbs hits on one armor arc | Constant power drain |
| Ram plating | Module | Passive | Anything you drive into | Turns crushing into a weapon |
| Siege howitzer | Munitions | Main | Fortifications, groups behind ridges | Indirect, lobbed shells aimed at the cursor; large area of effect *Weapon balance (Dec 6, 2026, §15):* 140 t (150), 22 shells (16), 3.4 s (3.8), shells at 240 (210), HE 62 (55). |
| Coilgun | Energy + ballistic | Secondary (M) | Everything in a line | Fast, flat, penetrating; moderate power cost. *Implemented (Nov 2026) as the railgun's M sibling:* 22 a slug, 60% past each unit (through a unit or two), 30% past a wall, armor-piercing 0.6; 12 power, 0.8 s reload; reach 289 (6 power and a reach of 340 before the user's cut, Nov 29, 2026) *Weapon balance (Dec 6, 2026, §15):* 20 a slug (22) and ×0.75 vs light vehicles: the M slot's armor-breaker, not the best at everything. |
| Arc projector | Energy | Main (L) | Infantry and light vehicles in clusters | *Implemented (Nov 2026):* a bolt along the barrel (reach 240) to the first unit or cover in its path, which then **leaps to the nearest unit not yet struck** within 70 (with a clear line), up to 4 times, keeping 75% each leap. 28 to the first (×1.3 vs infantry, ×0.7 vs heavy); 18 power, 1.5 s reload. Cover in the way takes the bolt *Weapon balance (Dec 6, 2026, §15):* 32 to the first (28 before). |
| Rocket artillery | Munitions | Missile (M) | Infantry and light vehicles in the open, positions | *Implemented (Nov 2026):* one pull ripples **12 unguided rockets** over a second, lobbed over cover, each landing somewhere within 32 of the cursor (80–360 out): 9 each, blast 12. A salvo is one shot of ammo; 10 salvos *Weapon balance (Dec 6, 2026, §15):* 10 rockets of 18 over a 15 blast within 22 of the cursor, ×0.7 vs heavy, every 6 s, 12 salvos (12 of 9 over 12 within 32, ×0.4 vs heavy, 8 s, 10 before): a weapon for dug-in positions. |
| Thermobaric launcher | Munitions | Secondary (M) | Troops in cover, woods, buildings | *Implemented (Nov 2026):* lobbed canisters (50–230 out) that burst into a **fireball**: 18 over a 22 blast (×1.6 vs infantry), and **everything in it is set burning** (6/s for 3 s), everything that burns is set alight, and the ground in it burns for 3.5 s (§6.3). 18 shots *Weapon balance (Dec 6, 2026, §15):* 22 shots (18 before). |
| Flak cannon | Ballistic | Secondary | Air, hovercraft, infantry groups | Airburst shells *Weapon balance (Dec 6, 2026, §15):* 9 over an 18 burst out to 240 (7 over 14 to 220 before). |
| Rotary gun | Ballistic | Secondary | Infantry, light vehicles | Spins up; barrels heat fast *Weapon balance (Dec 6, 2026, §15):* reach 190 (170) and ×0.3 vs heavy (×0.2). |
| Plasma thrower | Energy | Secondary (M) | Short-range everything; melts buildings | Very hungry for power. Globs splash at the cursor and leave a **plasma pool** burning for a few seconds that hurts everything in it, **the Behemoth included** (don't drive over it) *Weapon balance (Dec 6, 2026, §15):* a pool burns the Behemoth's treads at ×0.6 its rate (×1.5 before, `POOL.treads`). |
| Cluster missiles | Munitions | Missile | Groups, infantry in the open | Splits into submunitions |
| Bunker-buster missiles | Munitions | Missile | Buildings, bunkers | Slow; armor-piercing |
| Swarm missile pod | Munitions | Missile (M) | Many light targets | Locks on to several targets at once. *Implemented (Nov 2026):* a salvo of **eight small missiles** in half a second, **each to its own unit in view**, nearest the lock first (the unit under the cursor, or the auto target), shared out in turn when there are fewer units than missiles; with nothing in view they fly to the cursor. One whose target dies turns onto the nearest unit in view. 9 damage each, small blast, ×1.3 vs infantry, ×0.45 vs heavy; 12 salvos. **Ready again 0.4 s after its last missile is away** (user's call, Nov 24, 2026: "nearly no recharge time before they can be fired again"; it was 6 s), so its ammo is what holds it back: held down, the twelve salvos are gone in about 11 s. Brackets show on every unit it would go for *Weapon balance (Dec 6, 2026, §15):* 18 salvos (12 before). |
| EMP emitter | Energy | Auto (M) | Vehicles, incoming missiles, mines | *Implemented (Nov 2026):* a pulse out from the emitter (reach 130; it was 110 until the user asked for "a bit bigger", Nov 24) that **stops every vehicle in reach dead for 3.5 s** (heavy ×0.6): no driving, no aiming, no firing, and any shot it was lining up or volley it was firing is lost. It fries enemy missiles in flight in reach, and **kills every mine in reach** (user's call, Nov 24, 2026), swept or not, without setting it off, and every sapper charge in reach, laid on the ground or set aboard (§7.5; the user, Dec 19, 2026): the dead lid is left lying and the treads roll over it (a train flinger's mines in the air too; the Behemoth's own jettisoned trailer isn't touched). Troops on foot aren't affected, and it does no damage. 30 power (half a stock capacitor), 9 s reload. On Auto (group 4) it waits for **2 working vehicles in reach, a bomb truck, a missile, or a swept mine in the hull's own path within 60 of its nose**; bound to a trigger it fires when pulled *Weapon balance (Dec 6, 2026, §15):* a pulse every 7 s (9 before); the stun is unchanged. |
| Tesla coil | Energy | Auto (S) | Infantry and light vehicles in clusters | Lightning that chains between targets. *Implemented (Nov 2026) as the arc projector's S sibling:* reach 90, 6 a bolt, leaps twice within 45; 3 power, 0.7 s; auto group 1 *Weapon balance (Dec 6, 2026, §15):* reach 115 (90 before). |
| Mine layer | Munitions | Auto (rear) | Pursuers | Drops mines behind you. Built for Pursuit. |
| Hunter bay (the drone launcher) | Munitions | Auto; a trailer module | Infantry, light vehicles | *Designed Dec 7, 2026 as a trailer module, not a hardpoint weapon:* attack drones that fly out, circle the nearest enemy, and come home when there is nothing left to hunt (§5.5 "Drone bays"; they came home to rearm until Dec 29, 2026) |
| BFR | Munitions | Space; a trailer module | A whole position: a fort's guns, a post, a column, a train | *Designed Dec 7, 2026 (user's request: "the BFR (Big Fat Rocket) single ballistic missile"):* the ballistic missile's big brother, and **there is only one**. It stands up off its cradle on the trailer, climbs on a column of smoke, and comes down on the cursor about three seconds later; a red ring marks the whole blast from the moment it leaves. About three times the ballistic missile's damage over nearly twice its blast: the biggest thing in the game short of the reactor. It craters all the open ground in it and levels what stands there. **The Behemoth is not spared:** the hull drives toward where it aimed, so a rocket put down too close ahead catches it: at cruise, straight ahead, only a shot near the top of the screen is clear. Point defense can't stop it. One rocket a battle; a depot sells the next. Wrecked with the rocket still aboard, the cradle goes up with most of that blast, on the trailer |
| Harpoon tether | Ballistic | Secondary (alt) | Heavy tanks | Harpoons a target and reels it in or drags it. Built for Chase. |
| ECM suite (the ECM jammer) | Energy (add-on) | Passive | Guided missiles | *Designed Dec 7, 2026 as a hull add-on (§5.5):* scatters missiles homing on the Behemoth, as the convoy's haulers scatter the Behemoth's |
| Decoy launcher | Munitions | Auto | Incoming missiles | Flares and chaff |

There is no ability key (the F key was cut by the user, Dec 15, 2026: §15 "Tab and F cut"). What was first planned as abilities: **smoke** (munitions), **EMP pulse** (power; stuns vehicles and missiles; built as a hardpoint weapon, the EMP emitter, user request Nov 2026), **ram boost** (power), **shockwave stomp** (power; knocks back and stuns nearby infantry), **overcharge** (sacrifice reactor integrity for a burst of power). Any of the unbuilt ones that is wanted later comes as the EMP did: a weapon on a trigger, or an add-on.

Weapons come in generations, found in a depot's stock: §8.2a (a draft of Dec 27, 2026, being built in sections). It is what was first written here as "weapons upgrade in tiers at depots".

## 6.1 Weapon modifiers (affixes)
Every weapon found at a depot or salvaged can roll **0–2 modifiers**. This turns ~30 base weapons into hundreds of combinations.

| Modifier | Effect |
|---|---|
| Incendiary | Sets targets and terrain on fire |
| Armor-piercing | Ignores part of the armor; better against bunkers and Behemoths |
| Twin-linked | Two barrels: more damage, more heat, more mass |
| Long-barrel | More range, slower traverse |
| Overcharged | Energy only: more damage, more power cost |
| Efficient | Less power or ammo per shot |
| Concussive | Stuns or slows on hit |
| Seeking | Projectiles curve slightly toward targets |
| Salvaged | Cheap, but its integrity starts low |
| Lightweight | Less mass |
| Autoloader | Faster reload; ammo runs out faster |

Modifiers are data (stat changes plus optional on-hit hooks), so new ones are cheap to add.

## 6.2 Main-gun shells
Choosing the right round for the target is the defining real-tank decision. Main guns that fire shells take a choice of **shell type**:

| Shell | Flight | Best against | Weak against |
|---|---|---|---|
| **High-explosive** | Bursts at the aim point with splash; clears forest and knocks down buildings | Infantry, light vehicles, structures | Heavy armor |
| **Armor-piercing** | Fast and flat; flies until it hits something, no splash; ignores part of the armor | Heavy tanks, bunkers | Infantry, terrain clearing |
| **Canister** | A short-range cone of pellets straight out of the muzzle | Infantry swarms, sappers, and boarders up close | Anything past short range or armored *Weapon balance (Dec 6, 2026, §15):* heavy cannon: 10 × 7 out to 150, spread ±0.14, ×0.8 vs light (10 × 6 to 120, ±0.2, ×0.6 before). |
| **Incendiary** | Flies like high-explosive, with half its punch, and bursts into a **fireball** (§6.3): every unit in it is set burning, whatever burns in it is set alight and left standing to burn, and the ground burns for a few seconds | Troops in woods and towns; denying ground; making smoke | Armor (fire barely hurts a heavy tank); it clears no cover at once |

- It builds on the per-class damage multipliers every round already carries (§15 "Target classes"), plus the arc multipliers on enemies (§7). Each shell is a projectile kind plus a multiplier table, so it's data.
- Each gun lists the shells it can take (the heavy cannon all four; the siege howitzer high-explosive or incendiary, and later cluster). Energy main guns (railgun, coilgun) don't use shells.
- **Chosen at the depot**, per gun, for free like a binding (§5.2). The heavy cannon's current round is the high-explosive shell, and it stays the default. No key to swap shells in battle for now (user's call, Nov 2026; §16 Q11).
- *Provisional numbers (heavy cannon):* high-explosive as before (40 damage, 18 blast). Armor-piercing: speed 720, 55 damage, range 420, ×1.5 vs heavy and ×0.4 vs infantry, and it ignores half of a vehicle's front armor (×0.75 becomes ×0.875). Canister: 10 pellets of 6 damage in a ±11° cone out to 120, ×2 vs infantry, ×0.6 vs light, ×0.15 vs heavy. Same reload for all three.
- Shells for ballistic guns cost nothing to fire, so the choice is about the targets ahead, not about ammo.
- **Incendiary** (user request, Nov 2026; numbers are my calls): the heavy cannon's is 20 damage over a 20 blast, burning 6/s for 3 s (×1.4 vs infantry, ×0.4 vs heavy); the siege howitzer's is lobbed, 24 over a 36 blast, burning 6/s for 4 s: a firestorm dropped over cover. Both do little to terrain themselves (12–15 tile damage), so a wood or a block is left standing and burns.

## 6.3 Fire
*Implemented (Nov 2026), user requests: things can be set on fire and fire spreads; other weapons start fires too; incendiary rounds; smoke that hides what's in it. The rules and numbers are my calls (§15 "Fire (M3)"), provisional, in `FIRE` (tuning.ts).*

**What burns.**
- **Units.** A unit set alight takes damage every quarter second until it burns out; fresh flame renews it. A burning unit **sets alight whatever burns under it** (a burning squad that runs into a wood lights it) and can **light a unit that touches it** (50% a second within 3 units of hull to hull). Fire from terrain and from other units goes hard on troops (×1.6), easier on light vehicles (×0.8), and barely hurts heavy armor (×0.3). A trapdoor team's shut lid keeps fire out.
- **Tiles that burn themselves** (§4.5): forest, hedgerows, buildings, parked cars, fuel tanks, derricks. A burning tile eats its own hit points until it's down (a wood in ~6 s, a house in ~20 s; a fuel tank burns a few seconds, then goes up), scorches and sets alight every unit standing in it (4/s), and each second has its material's odds of catching each neighbor that burns (forest 35%, hedgerow 40%, building 8%, car 12%), so **a fire runs through a wood** and creeps through a town.
- **Burning fuel on the ground.** Ground that doesn't burn itself (open ground, roads, rubble, a burnt clearing; never water, standing walls, or rock) can have burning fuel on it: where a flamethrower's stream lands (2.5 s), under a fireball (3.5 s), round a wreck (7 s). It scorches units like any burning tile, catches a neighbor that burns (25% a second), and burns out.
- At most 160 tiles burn at once (`FIRE.maxTiles`); past that no new fire starts.

**What starts fires.**
| Source | What it lights |
|---|---|
| Flamethrower | Everything that burns along its stream; fuel on the ground where it lands |
| Fireballs: the thermobaric launcher, incendiary shells (§6.2) | Every unit and everything that burns in the blast; the ground in it |
| Fuel going up: a fuel tank or a derrick | The same, over 60% of its blast, so a tank farm sets the works round it alight |
| A vehicle destroyed (not one crushed, drowned, or on foot) | Its wreck burns 7 s where it died, and lights what burns under it |
| The Behemoth's last blast; a trailer going up | The same as a fireball, over 55% of the blast |
| Plasma pools | Whatever burns under them |
| Lightning (§4.6) | The tile it strikes (and the rain it came with soon damps it) |
| Explosive rounds, both sides': shells 6% and missiles 8% for each tile that burns in the blast and a tile beyond (a shell that levels the trees it lands in lights the ones left standing round the clearing); the ballistic missile 30% | By chance |
| Lasers, where the beam strikes a unit or cover: heavy laser 60% a shot, beam laser 4% a pulse (about a third a second held on one spot), pulse laser 2% | By chance |
| Railgun and coilgun 25% for each wall they punch through; arc projector and tesla coil 20% at each strike | By chance |
| Bullets and armor-piercing rounds | Never |

A weapon's odds are its kind's (`FIRE.ignites`) unless it sets its own (`ignites`), so new weapons start fires without being told to.

**Smoke.** A tile that burns itself **pours smoke** once it has burned three quarters of a second, over itself and every tile next to it; it hangs 4 s after the fire is out. A burning wreck gives off far less (user's call, Nov 2026): a thin wisp over its own tile that clears 1.5 s after. Burning fuel alone makes none worth the name. **A unit standing in smoke is concealed** like troops in a wood (§4.5: not drawn, not auto-targeted, no missile lock, until the sensors sweep it at close range or it gives itself away by lining up a shot, firing, or being hit), vehicles included, unless it's on fire itself; and **it shoots half blind** (its spread ×1.8). So a fire is also a smoke screen, for both sides: burning out a wood flushes the troops in it and hides whatever drives into the smoke after.

**Rain.** In a rainstorm (temperate and industrial storms and thunderstorms, §4.6) everything is wet: a little between squalls (a fifth as wet as a full squall) and more as a squall blows. At full wetness fire spreads at a tenth of its odds, each burning tile has about a 68% chance a second of going out (a 25% roll each quarter second), and a round's odds of starting a fire drop by four fifths; all scale with how wet it is. A flamethrower's fuel still lands and burns until the rain puts it out. Snow, sand, and ash don't. (Until the user's playtest of Dec 6, 2026, "rain does not decrease fire enough", only a squall did anything, at a fifth of the spread and 25% a second.)

**The Behemoth.** Fire on the ground never hurts the Behemoth or its trailer, and their treads put out the burning fuel they roll over (trees they crush flat, as before). The one fire that does hurt it is an enemy flamethrower's own stream where it lands on the hull (a train engine's flame projectors, [SPEC §T21](train-5-passes.md)): it scorches the armor it lands on. **That flame burns blue** (user's call, Nov 24, 2026: it's hotter, which is why it can hurt the Behemoth), so the fire to stay out of never looks like the fire that's safe to drive through. Enemies don't steer round fire or flee it. Both are open (§16 Q34).

**On screen** (§11.3): flames and smoke are simulated, not sprites: see "Fire and smoke" there.
