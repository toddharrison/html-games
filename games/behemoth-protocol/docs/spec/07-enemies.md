# 7. Enemies

Part of the design spec; the index is [SPEC.md](../SPEC.md).

All enemies are small next to the Behemoth. Variety comes from **role**, so the player has to prioritize targets.

| Unit | Role | Behavior | Threat to |
|---|---|---|---|
| Infantry squad | Swarm / anti-armor | Spreads out, hides in forests and buildings, fires short-range rockets at the treads | Treads |
| Infantry regiment | Massed small arms | Sixteen riflemen without powered armor (§7.12): a wide skirmish line that pours rifle fire at the hull. Any hit kills one | Armor, drones |
| Heavy weapons team | Long-range anti-armor | Two soldiers and a guided missile on a tripod (user request, Nov 2026). Digs into cover well off the path, out-ranges the squads, and **locks on** before firing: a designator on the hull for about 2 s. Breaking line of sight or hitting the team breaks the lock | Armor |
| Light tank | Skirmisher | Circles and harasses, fast | Flank/rear armor |
| Heavy tank | Line unit | Slow, frontal assault, high armor | Front armor |
| Missile launcher | Glass cannon | Long range, volleys | Hardpoints |
| Hovercraft | Raider | Very fast, crosses water, hit-and-run from the rear | Rear armor, trailer |
| Artillery | Area denial | Stays at the edge; telegraphs a target zone, then shells it | Everything in the zone |
| Engineers | Support | Lay mines, repair units, **blow bridges** | Treads |
| Command post | Force multiplier | Static; buffs nearby units. Destroying it makes them panic. | — |
| Command jeep | Force multiplier | A light, unarmed jeep (§7.13). Enemy units within its command radius fire faster (a shorter reload; never a shorter warning). Hangs back behind its units; kill it first | — (what it commands) |
| Mobile command post | Objective | Decapitation's command post on heavy treads (§7.9): it pulls out when the hull comes and drives up the field, slower than the hull's cruise, to be caught and killed before it gets away. Unarmed, huge, too big to crush | — |
| Gun emplacement / bunker | Fortification | Static, armored, sits in walls | Front armor |
| Heavy laser tower | Fortification | Static, at posts and in Breach walls (§7.11). A harmless targeting laser marks a straight fire lane through where the hull will be, then a heavy beam strikes there and rakes outward along it, burning a furrow. Reaches across several screens, like the railway gun, and fires over anything on the ground; the lane is the warning | Whatever stands in the lane |
| Weapon tower | Fortification | Static; tall, so its bursts plunge onto the deck | Hardpoints |
| Armored hauler | Convoy | Unarmed; flees up the field in a column (Chase targets) | — |
| Mine layer | Convoy | Unarmed; drops mines in plain sight behind the convoy, on the line the Behemoth is driving | Treads |
| Gun truck | Convoy | Small, quick wheeled truck at the convoy's tail; a twin gun laid back over the tailgate fires at the hull chasing it | Front armor |
| Sniper team | Precision | Hides at long range; targets sensors and weapon barrels | Sensors, hardpoints |
| Sappers | Boarders / demolition | A team on foot with one heavy charge (§7.5). If the hull is slow enough they climb aboard, set the charge against a component, and jump clear; if it is too fast they lay the charge in its path and fire it as it passes | A component of their choosing; otherwise the treads |
| Anti-tank gun (towed) | Ambush | Dug in, camouflaged; high-velocity shots at the flanks. Temperate's **hedge gun** (§7.4) | Flank armor |
| Ski troops | Fast infantry | Arctic biome unit (§7.4): sweep round the hull on skis, stop to fire rockets | Treads |
| Bomb truck | Suicide vehicle | Industrial biome unit (§7.4): drives at the hull and blows on contact | Whatever it hits |
| Trapdoor team | Ambush | Desert biome unit (§7.4): pops out of a lidded hole to fire, can't be shot while it's shut | Flank and rear armor |
| Rocket artillery | Saturation | Fires ripple salvos over a wide zone | Everything in the zone |
| Mobile radar | Spotter / jammer | An unarmed truck with a turning dish (§7.8). While it holds a track on the hull, the guns it serves shoot straighter; its jammer turns tracking missiles away from itself and its neighbours, as the convoy's hauler does; the units it helps carry a mark (§7.8, Dec 28, 2026); kill it first | — (what it serves) |
| EW / jammer truck | Disruption | Slows power regen nearby (its missile jamming is the mobile radar's since Dec 15, 2026, §7.8) | Power |
| Shield generator | Support | Projects a dome over nearby units | — |
| Tank destroyer | Heavy hitter | Low, heavily armored front, one big gun | Front armor, hardpoints |
| Mine-laying hovercraft | Area denial | Strews mines along your path | Treads |
| Supply truck | Logistics | Destroy them to slow the reinforcement clock | — |
| Gunboat | River / coast | Patrols water; you can't reach it with ram or crush | Flank armor |
| Armored train | Mini-boss | Runs on rail lines; a chain of destructible cars (see §7.3) | Everything |
| Spider walker | Assault | Climbs ridges and rubble that block other vehicles. Wasteland biome unit (§7.4) | Rear armor, trailer |
| Siege tank | Mini-boss | Superheavy; slow; **two turrets** (a huge cannon and a second gun, each tracking its own target; user's call, Nov 2026) | Front armor |
| Twin siege tank | Mini-boss | The siege tank's hull with **one turret carrying two siege cannons** and no second turret (user's call, Dec 18, 2026): the pair fires one barrel after the other at one target, then a long reload. Nothing guards its rear deck | Front armor |
| Barrage tank | Mini-boss | The siege tank's hull with **a multi-missile launch pod in place of the main turret** (user's call, Dec 18, 2026): a rippled salvo of guided missiles from long range; it keeps the siege tank's second turret. The pod can't engage up close | Hardpoints |
| Hedgehog | Area denial | Slow, tough, and **bristling with small guns in all directions** (user's call, Dec 25, 2026): no main gun, eight small mounts round a low hull, each picking its own target (a drone, the trailer, the hull) inside a short reach; the same armor on every face. It sits on the ground you are about to drive over. While anything of yours is in reach it **spins** (user's call, Dec 28, 2026: "should spin and fire when one weapon is cooling down"): its whole hull turns steadily, a turn every 4 s, so as a gun that has fired reloads the next comes round to bear. Built Dec 26 (numbers provisional, §15 "The Hedgehog and the Scorcher"); the spin Dec 28 (its reading and rate provisional, §15 "The Hedgehog spins (Dec 28)") | None by facing: outrange it, go round it, or pay to run it down |
| Scorcher | Raider | A small, fast, fragile car with **a short-ranged flamethrower whose flame is blue** (user's call, Dec 25, 2026; the name is provisional), the fire that burns the hull: it runs in alongside, burns for a burst, sheers off, and comes again. **It explodes when destroyed** (user's call, Dec 25), in blue, hurting whatever is beside it, the hull included. Built Dec 26 (numbers provisional, §15) | Everything, before it gets alongside |
| Jump troops | Fast armored infantry | A pair in powered armor with jump jets (§7.7). They keep pace with the hull in leaps and fire rockets from the ground between them; in the air only point defense and hunter drones can hit them | Flank and rear armor |
| APC | Troop carrier | An armored tracked carrier (§7.10) with troops inside and riders on its deck, a light autocannon, and point defense. It runs the troops up to the hull's line and drops them, then fights | Flank armor; what it carries |
| Attack helicopter | Air | Fast strafing runs; only PD, flak, and AP can hit it | Hardpoints |
| *Stretch:* Bomber | Air | High-altitude bombing runs along a telegraphed line | Everything in the line |
| *Stretch:* Drone swarm | Air | Many tiny units; tesla and flak are good against them | Sensors |

*Implemented by M3:* the four M1 units; the **hovercraft** (hover mobility: skims deep water and ice that stop tracked vehicles, never needs a ford, otherwise goes where tracks go; fast and fragile; since Dec 6, 2026 it **dodges** the hull's fire (§4.4 Chase has the numbers); since the AI review's phase 4 (Nov 2026) a **raider**: it waits wide on a flank, on deep water when there's some near, makes a pass across the rear quarter firing at a drone, the trailer, or the rear armor, breaks out on the far side, and goes again); and the battle modes' units (§4.4): **gun emplacement**, **weapon tower**, **rocket bunker**, and since Dec 15, 2026 the **howitzer pit** (Breach fortress guns; the pit lobs onto a marked zone, §4.4) and the **armored hauler**, **mine layer**, and **gun truck** (the Chase convoy; the gun truck since Dec 6, 2026). Also the **field battery** (placed artillery, user request, Nov 2026; see §15 "Field artillery (M3)"): a fixed position dug in near a side of the field that lays a four-round volley on a **target zone** where the Behemoth will be if it holds its course; the zone is marked on the ground the moment the shells go up, about 2.4 s before the first lands, so a change of speed or course gets clear, and driving straight at the battery gets under its minimum range. And the **siege tank** (the superheavy dual-turret tank, user request, Nov 2026; see §15 "Siege tank (M3)"): a slow mini-boss that holds the line ahead with a huge main gun and a rear-deck autocannon that picks its own target, too big to crush (a ram hurts it and shoves it aside). And the **heavy weapons team** (user request, Nov 2026; see §15 "Feedback batch (Nov 22, 2026)"): troops in cover with twice a squad's range and a long, visible lock-on. And the first three **biome units** (§7.4): temperate's **hedge gun**, a hidden AT gun in the hedgerows that fires into the flank as the hull goes by; industrial's **bomb truck**, which strobes as it charges and blows up on the hull or wherever it's shot; arctic's **ski troops**, weaving skiers the automatic weapons can't track; the desert's **trapdoor team**, which pops out of a lidded hole to fire and can't be touched with the lid down; and the wasteland's **spider walker**, which strides over the rubble and works round behind to hunt the rear armor and the trailer.

**Fairness rules** (every enemy, every view):
- **No fire from off-screen.** A unit must be inside the visible frame to open fire. Leaving the frame mid-aim cancels the shot. Off-screen units show as edge arrows (§10).
- **Telegraphed shots.** Before each shot a unit visibly lines up (a muzzle glint for direct fire, for M0 about 0.45 s). Big attacks get longer, louder telegraphs (artillery zones, missile locks).
- **Rear attackers stay in view.** Units attacking from behind hold position well inside the frame, not at its edge.

**Facing armor.** Enemy vehicles are tougher from the front than from behind, as in nearly every tank game, so steering and turret aim pay off on the attack too. Each vehicle has a damage multiplier per arc (front / flank / rear), worked out from the direction the round arrives from relative to the hull's heading (front and rear within 45° of the hull's axis). A vehicle falling back from the Behemoth backs up with its front toward it, up to its own reverse speed; a faster retreat turns tail and shows its rear. Line units (heavy tanks) back up at full speed; light tanks circle too fast to reverse, so they show their tails while orbiting ahead. *Provisional:* front ×0.75, flank ×1, rear ×1.5 for most vehicles. The tank destroyer's front is much harder (around ×0.4) and its rear soft, and fixed emplacements are armored on the front only. Infantry have no facing. Splash damage counts as a flank hit, and top hits (lobbed shells, bombs) as a rear hit. A rear or flank hit gets a distinct spark and sound so players learn it. Enemy Behemoths and train cars use their full component model instead (§7.1, §7.3).

Encounters use a **threat budget**, shaped by the node's approach, biome, and the defenders' **doctrine** (§7.2). Defender makeup on the map comes from the same data, so the intel is accurate. *M3 (implemented, `sim/encounter.ts`):* each battle node has a **threat** (its strength on the map). **Defenders** are placed by distance: posts along the strip (every 550–850 units, ~7 a battle), each a group worth about half to two-thirds of the threat, met as the camera reaches it (troops already dug into cover, vehicles just beyond the top of the screen). **Reinforcements** come by time on the **alert clock**: the first wave at 30 s, then every 28 s, 1.5 s sooner each wave down to 15 s, each worth 0.3 × threat plus 0.4 more per wave. A wave's units roll in one at a time (troops dropped into cover ahead, vehicles from ahead, behind, or across a field edge; heavy tanks and launchers never from behind), held back while the field already holds 1.75 × threat. Each unit costs its own threat (light tank 1, infantry 1, missile launcher 1.5, heavy tank 2). The mix is the doctrine's, shaded by the ground: troops are commoner in forests, towns, and factory districts and rarer on open plains, snow, and sand; launchers favor plains and passes. Numbers are provisional.

## 7.2 Doctrines and elite variants
- **Doctrines** weight which units a defending force fields, so the same roster produces very different fights:

| Doctrine | Favors |
|---|---|
| Armored fist | Heavy tanks, tank destroyers, siege tanks |
| Entrenched | Infantry, AT guns, bunkers, minefields, trenches |
| Mobile raiders | Hovercraft, light tanks, helicopters |
| Long guns | Artillery, rocket artillery, radar, snipers |
| Electronic warfare | Jammers, shield generators, drones |
| Combined arms | A balanced mix; usually defends objectives |

- *M3 first pass (implemented, `content/doctrines.ts`):* combined arms, armored fist, entrenched, mobile raiders, and long guns, each a weighted mix of the four M1 units (heavy tanks; infantry; light tanks; missile launchers) plus hovercraft for the raiders (a river crossing doubles their odds again), field batteries for the long guns (a few for entrenched and combined arms), and siege tanks for the armored fist (rarely, combined arms), and the map's defender intel names it. Objectives and the opening battle are combined arms. A doctrine also **splits its force** between posts and alert waves (§7): entrenched holds bigger posts but reinforces at half strength; raiders hold smaller posts and send bigger waves. Later units join the mixes as they arrive; doctrines don't shape terrain yet (entrenched could bring more minefields and fortified lines).
- **Generations** (Gen 2 and Gen 3 units, bought from threat at a higher price, from sector 2 on) are §8.2a, a draft of Dec 27, 2026, being built in sections. They are not the elite variants below.
- **Elite variants** roll on units more often in later sectors and at higher Protocol levels: *veteran* (accurate), *armored*, *shielded*, *camouflaged*, *volatile* (explodes on death), *commander* (buffs nearby units). They get a visual marker such as a colored outline or pennant.

## 7.1 The Monolith (in place of enemy Behemoths)
**Enemy Behemoths are cut** (the user, Dec 13, 2026: "there's no duel opportunity. Also, the behemoth is the behemoth for a reason"; §15 "The Monolith, and no enemy Behemoths (Dec 13)"). Two machines that only drive forward, on a screen this size, can only run side by side or pass once; and the Behemoth is the only one of its kind. Nothing here was built: no second Behemoth in the sim, no archetypes, no salvaging a wreck's hardpoints.

The enemy's own giant is the **Monolith**: a land fortress wider than the field that comes on from behind, with batteries that mark the ground ahead and bays that release raiders, run from a command post whose destruction makes it destroy itself. It is the Pursuit mode, and its design is §4.4 "Pursuit: the Monolith" ([04-pursuit.md](04-pursuit.md)); what is built of it is at the foot of that page.

## 7.3 Armored trains
A boss of its own kind. Where the Behemoth is one big machine, a train is **long and segmented**, and it moves on a fixed, predictable path.

**Composition.** A locomotive plus 3–8 cars assembled from content data, so trains vary as much as Behemoths do:

| Car | Role |
|---|---|
| **Locomotive** | Drives the train. Destroy it and the train coasts to a stop and becomes a static fortress. Heavily armored front. |
| **Gun car** | One heavy turret; the main threat |
| **Flak / AA car** | Point defense against your missiles and drones |
| **Rocket car** | Artillery salvos while the train moves |
| **Troop car** | Releases infantry squads and sappers when you get close or when it's damaged |
| **Command car** | Buffs the whole train; destroying it disables the turrets' coordinated fire for a while |
| **Ammo / fuel car** | Explodes violently when destroyed, damaging the neighboring cars (and you, if you're close) |
| **Armored flatbed** | Carries a tank or AT guns that dismount |
| **Shield car** | Projects a shield over nearby cars |

**Behavior and counterplay:**
- Trains follow **rail lines** placed by the terrain generator. They cross the battlefield (often diagonally or alongside your route), may stop, and can reverse.
- **Each car is its own entity** with armor and integrity. The train is a chain of linked cars, structurally similar to the Behemoth's trailer, so the code can be shared.
- **Destroying track** ahead of the train derails it: cars pile up and take heavy damage, and the wreck becomes cover and rubble terrain. Track tiles are destructible terrain (§4.5).
- **Ramming** a car from the side can push it off the rails if your chassis is heavy enough.
- **Pick your targets:** blow up the ammo car next to the gun cars for a chain reaction, or take out the locomotive first to pin it in place.
- **Salvage:** destroyed gun cars can yield turret weapons.

**Where trains appear:**
- As a **mini-boss** in Industrial, Desert, and Arctic biomes (anywhere with rail lines).
- **Intercept** (a Chase variant): stop a supply or troop train before it leaves the map. Derail it or kill the locomotive.
- **Escort** (a Directive variant): the enemy is moving a Behemoth or a superweapon on a heavy rail transport. Destroy it before it reaches the depot.
- As **moving cover for defenders** in Assault and Breach, with a train parked or running along a defended line.

Rail lines also affect your Behemoth: crossing a track is fine, but driving *along* rails damages them (and therefore disables train routes). That's a deliberate way to shut down the trains in an area.

The later units (§7.5–7.13: sappers, gun trucks on guard, jump troops, the mobile radar, the mobile command post, the APC, the heavy laser tower, the infantry regiment, the command jeep) are in [07-enemies-later.md](07-enemies-later.md).
