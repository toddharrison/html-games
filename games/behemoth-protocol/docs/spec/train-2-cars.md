# T6. Cars

Part of the armored train spec (§T); the index is [SPEC.md](../SPEC.md).

*(user: guns, troops, mine flingers, missile launchers, etc.)*

Cars are a content table (`content/trainCars.ts`). All eight are built, all heavy-class vehicles (sizes per §T4); the laser car is the ninth (Dec 29, 2026).

| Vehicle | HP | What it does | Counter | Cost | Salvage |
|---|---|---|---|---|---|
| **Engine** | 260 | Pulls its section. No weapon. Thick all round (×0.8 from every side). Too big to crush (§T10). | Sustained heavy fire; it's the objective. | — | 30 |
| **Gun car** | 150 | One turret with the Breach gun emplacement's heavy gun (18 a shot, range 270), 360° traverse. | Kill it first; its shots are the train's hardest. | 2 | 20 |
| **Twin gun car** *(rework)* | 190 | Two of the gun car's turrets, fore and aft, each laid on its own. | The train's heaviest broadside: a first target. | 3.5 | 28 |
| **Autocannon car** *(rework)* | 130 | A quick-firing mount: bursts of 4 light shells (2.5 each) every 2.6 s, range 220. | Stand off beyond 220, or kill it: it's thin for what it does. | 1.5 | 16 |
| **Howitzer car** *(rework)* | 130 | The field battery's area fire from a car in view: it marks a zone (radius 26) where the hull will be and drops two rounds (14 each) on it 2.6 s later, every 8 s. Can't lay its gun inside 90. | Steer out of the ring; or hug the train. | 2.5 | 20 |
| **Rocket car** *(rework)* | 120 | A ripple of 6 unguided rockets (4 each, a small blast) every 6 s, range 250, wild. | Distance: they spread. | 2 | 18 |
| **Missile car** | 130 | A rack firing the missile launcher unit's homing missiles in pairs. | Point defense; destroy it before it reloads. | 2 | 20 |
| **Laser car** *(Dec 29, 2026)* | 130 | A beam turret, all round: the heavy laser tower's weapon (§7.11) at a car's scale. It lays a harmless targeting laser along a lane through where the hull will be, and 2 s later the beam strikes the ground and rakes outward along it (a run of 150 in 0.5 s), 22 heat to the hull, the trailer, and drones it crosses; it burns the ground as the tower's does. Range 300, from inside the frame only; reload 7 s. | Steer or change speed out of the lane; ablative armor (§5.7) halves it; it's thin. | 2.5 | 20 |
| **Troop car** | 140 | Riflemen with AT rockets fire from slits on both sides at the **treads**, short range (110). When the car is destroyed or abandoned, 2 infantry squads jump out beside it. | The service road runs just outside its reach. Punishes hugging the train. | 1.5 | 15 |
| **Mine flinger** | 120 | Every 6 s lobs a mine onto the Behemoth's line about 3 s ahead of it. The mine lands in plain sight, armed after 0.5 s, on open ground or the service road. At most 5 of its mines live at once. | Steer round them, shoot them, or destroy the car. | 1.5 | 15 |
| **Ammo car** | 70 | Unarmed. Destroyed, it explodes (radius 60, damage 90) on the cars next to it and on the Behemoth if it's close; the blast often wrecks a neighbor too. | It's the counter to its neighbors. Don't be beside it. | — | 8 |
| **Boxcar** | 90 | Unarmed cargo. Fills the slots the budget doesn't arm. | Worth shooting for its salvage, or to break the train there. | 0 | 12 |
| **Railway gun** | 320 | §T7. Lead section only, one per train. Too big to crush. | Get close: it can't shell what it can see. | — | 45 |

**Building a train** *(rework: a budget of its own, so the train carries more guns; user: "more guns on it and other offensive cars")*. The seed fills the car slots from a **budget** of `base + 1.15 × the node's threat` (base 8 / 12 / 16 by strength; threat is 7–13 over a run), spent on the costs above:

1. Slot 1 of the lead section is the railway gun (on top of the section's car slots).
2. Sections are filled tail first. The budget is split so the train gets harder toward the front, by weights running from 1.5 at the lead section to 0.75 at the tail (33 / 28 / 22 / 17% over four sections). Each section draws armed cars by the doctrine's odds, among those its remaining budget can pay for, into random free slots; what it can't spend carries forward to the section ahead.
3. Ammo cars (2 on a normal train, 3 on a strong or objective one) each take a boxcar's place beside an armed car.
4. Remaining slots are boxcars.

A normal train carries about **7 armed cars of 24 on a run's first Intercept and 11–12 on its last** (it was 4–7 of 12). I tried a budget that armed half to nearly all of the cars; a stock Behemoth under the autopilot didn't survive it (§T18 Q17).

Doctrine weights (gun / twin gun / autocannon / howitzer / rocket / missile / troop / mine flinger): combined arms 1 / 0.6 / 1 / 1 / 1 / 1 / 1 / 1; armored fist 2 / 1.5 / 1 / 0.5 / 0.5 / 1 / 1 / 0.5; long guns 1 / 0.5 / 0.5 / 2 / 1.5 / 2 / 0.5 / 1; entrenched 1 / 0.5 / 1.5 / 1 / 0.5 / 0.5 / 2 / 2; mobile raiders 1 / 0.5 / 1.5 / 1 / 1.5 / 1 / 1 / 1.5 and one extra hovercraft escort. The laser car's: combined arms 1, armored fist 0.5, long guns 1.5, entrenched 1, mobile raiders 0.5.

**The laser car** (the user, Dec 29, 2026: "add a laser train car"; everything past those words is mine and provisional, §16 Q109). It keeps the tower's bargain: the danger is shown before it hurts and can be dodged. Reloaded, with the hull in reach and in its sight, it turns its emitter to where the hull will be, led by the hull's speed and heading, and lays the targeting laser; the lane is fixed in the world from then, though the car rolls on, and the beam is drawn from the car where it is as it fires. The middle of the rake's run is where a hull holding its course will be, as the tower's is, and the lane is narrower than the Class II. It fires over what stands on the ground, as the tower does, and spares its own train and whatever the tower's rake spares; a unit it kills is no kill of the player's. Unlike the tower it never fires from beyond the frame, and **a lane doesn't outlive the car**: destroyed, abandoned (§T8), or stunned by the EMP, its lane goes at once. It gives heat a steadier source than the tower (§5.7). **The warning is 2 s, the tower's** (Dec 29, 2026): it was built at 1.5 s and measured, and a stock Class II at cruise could clear the lane only from a car ahead and to its side. At 2 s, steering clears a lane from a car ahead, ahead and aside, or behind and aside; a car abeam still lands its hit whatever the hull does, so beside the train the answers are to kill it first or to wear ablative armor.

*As built* (`buildTrain` in `sim/trainCars.ts`, `TRAIN_LAYOUT` and `TRAIN_DOCTRINE` in `content/trainCars.ts`):

- **Gun car:** the fortress gun (`emplacementGun`: 18 a shot, range 270, reload 4.2) at 40°/s. **Twin gun car:** two of them as `EnemyDef.turrets`, 9 units fore and aft of its center, no main gun. **Autocannon car:** `trainAutocannon`. **Howitzer car:** `trainHowitzer` (`barrage`, so it marks its zone like the field battery; it fires only from inside the frame). **Rocket car:** `trainRockets`. **Missile car:** the missile launcher's missiles in pairs (`trainMissiles`, reload 6.5, range 300). **Troop car:** the infantry's tread rockets two at a time (`troopRockets`, reload 3.4); it opens fire at 110. Its 2 squads jump out (one each side) when it's destroyed by any means, a pileup included, or abandoned, once. **Mine flinger:** throws only while it's in the frame and not abandoned; the mine flies 1.2 s, lies in plain sight 0.5 s, then is a live (seen) mine tile, the kind the treads set off; it needs open ground or road within 260, or tries again 0.5 s later.
- An abandoned car's guns fall silent (§T8) and its flinger stops.
- On a train armed end to end (no boxcar left), an ammo car takes an armed car's place beside another.
- Practice: `?mode=intercept&train=engine,railgun,gun,twin,auto,howitzer,rockets,missile,laser,troop,mines,ammo,box` (short names); `&doctrine=` for a built train.

**Later cars** (not in the first build; §T19): flak car, hangar car, observation car, shield car, flatbed with a tank.

# T7. The railway gun

*(user: a very large gun that shoots from off screen and marks a target on the ground for the Behemoth to avoid.)*

It reuses the field battery's area fire (`WeaponDef.barrage`, SPEC §15 "Field artillery (M3)") with one very large shell.

- **Fires from anywhere on the train, on or off screen.** Every 11 s (9 before the rework: the hull is now at full speed the whole fight, with only its steering to get clear) it fixes a **target zone** (radius 40) where the Behemoth will be, on its present course and speed, when the shell lands, 3.5 s later. The zone is marked on the ground the moment the gun fires (the battery's dashed ring and closing disc, larger, with a deeper incoming whistle).
- **One shell:** 45 damage at the center falling to half at the edge, striking the armor that faces the gun, a quarter of it going to the deck mounts. It **craters** all open ground in the zone (craters slow tracked units, the Behemoth included). Point defense can't stop it.
- **It doesn't spare its own side.** Escorts and train cars in the zone take half damage. So hugging the train is a gamble that can turn the gun on its own cars. It never damages the track (§T9).
- **Silent once it's in view.** It can't lay its gun closer than 300 units, which is roughly when its car enters the frame. Reaching the lead section ends the shelling; the gun car is then a big, slow-to-kill target with the best salvage on the train.
- **Destroyed:** its magazine goes up (radius 70, damage 100), damaging the engine ahead and the car behind, and it wrecks and parts the train like any vehicle (§T8; before the rework the chain held).
- The first shell is fired 4 s into the battle, as the train's introduction.

*As built:* the gun is `EnemyDef.offscreen` (area fire only may skip the frame rule) firing `railwayGunShell` (one lobbed shell, `barrage` radius 40, flight 3.5, aimed at the zone's center, tile damage 200 so every open tile in the burst craters, `unstoppable` for point defense, range 300–1200). Its zone, the half damage to its own side (`BARRAGE.friendlyFire`), and the untouched track (`credit = false`) all come from the field battery's area fire. Two limits: at night or in a squall it can't lay its gun on a hull beyond the enemy's sight unless the hull's muzzle flash marks it (the rule every enemy gun follows); and its whistle is the battery's, longer rather than deeper (sounds are a later step). Its 200 tile damage also knocks down buildings and road bridges in the zone.

# T8. Wrecks, pileups, and scuttling

> **The pile is bigger since the third pass (§T20):** seven vehicles, not four; they ride up into each other, explode, burn, cook off, and leak. The numbers in step 3 below are the second pass's.

*(user, Nov 24: "when cars are destroyed they should split the train and cause a wreck." Earlier: a segment can be detached and detonated, and the crew does it.)* **Built.** This replaces the first build's rules (a destroyed vehicle stayed in the chain as a hulk; a dead section was cut loose, coasted, and was scuttled).

**The rule.** A vehicle destroyed on the rails, by any means, **wrecks where it is and parts the train there**:

1. **The wreck.** It leaves the rails: thrown 8–24 units off the line, on the far side from the Behemoth (so a kill from alongside doesn't land on the hull), slewed round up to 50°, burning. The tile it rests on becomes a `wreck` (§T9).
2. **The front runs on.** What was coupled ahead of it keeps the train's pace.
3. **The rear piles in.** What was coupled behind it runs into the wreck a moment later: its front vehicle leaves the rails (destroyed, thrown to one side or the other), and the next, each one taking 12 units/s off what's left, until the rest is slower than 10 units/s and pulls up short. From full pace that's four vehicles in about half a second; a slowed train loses three.
4. **Engines behind the wreck are out of the fight.** Each counts as destroyed the moment the train parts: its share of the bonus is banked (banner: *2 engines stranded*), though not its own salvage unless the pile or the Behemoth destroys it. The train slows for every engine lost this way, as for one destroyed.
5. **What's left on the rails is abandoned and scuttled.** Its guns stop, troop cars empty their squads, every car **strobes** (the bomb truck's warning flash), and after a **3 s fuse** the scuttling charges fire one car at a time from the tail forward, 0.25 s apart. Each is a blast of radius 40, damage 50 (an ammo car's own blast instead, if it's still intact), hitting the Behemoth, its trailer, and enemy units like any terrain blast.

**What it pays.** A vehicle the Behemoth destroys pays in full. One lost to a pileup pays **half**. A **scuttled car pays nothing**; one destroyed before its charge fires blows at once and pays in full.

**What it means in play.**

- **Where the shot lands is the choice.** A kill at the tail takes only the tail. A kill near the front takes most of the train with it, engines included, but the hull has to get there first, past every gun, at full throttle.
- **Destroying the lead engine stops the train at a stroke**: everything piles into it. It's the same prize as cutting the track ahead of it (§T9), earned the same way: by reaching the front.
- **Salvage against speed:** every car killed one at a time pays in full; a train broken near the front pays half for four cars and nothing for the rest.
- **Get clear of what's abandoned.** The pile is behind the wreck and the charges are behind the pile; a hull that keeps its speed leaves both behind before the fuse runs out. One that brakes among them takes the ripple.
- **A pile ahead of the hull is in its way:** a car shot from behind leaves its wreck, and four more, beside the track ahead. Car wrecks can be plowed; an engine's or the railway gun's is too big (§T10).
- **An ammo car** blast (radius 60, damage 90) reaches the cars either side, and can wreck one of them as well.

# T9. Track, derailment, and the pileup

*(user: if part of the track is destroyed, a pileup of detached cars happens. Shooting the train does not destroy the track.)*

**Decided (user, Nov 24):** the line is **hardened track**, so the treads never cut it, and a derailment taking the whole objective is fine for now: "we will have to test length of train and ability to outrun it to derail it."

**What breaks the track.** A `track` tile breaks (to a crater) when **a blast from the Behemoth** hits it hard enough to crater open ground (the existing cratering threshold in `content/terrain.ts`): heavy HE shells, the siege howitzer, ballistic missiles, rocket artillery, a jettisoned trailer going off, the Behemoth's own detonation. A `railBridge` span takes damage from any of the Behemoth's weapons, like the road bridges.

**What never breaks it:**

- Anything within one tile of a train vehicle. Track and bridge tiles under or beside the train take no damage at all, so fire aimed at the train can't break the line. *(user)*
- Enemy fire of any kind, including the railway gun, mines, scuttling charges, and exploding ammo cars.
- The Behemoth's treads (this replaces SPEC §7.3's "driving along rails damages them"). A bridge span the train is on is shielded as a whole, since a span falls whole.

*As built:* "enemy fire never" is the terrain's existing `credit` flag (false for enemy rounds). A scuttling charge or an exploding fuel tank is too weak to crater track (under 100), but those blasts can still wear down a rail bridge the train isn't on.

So the track can only be cut **ahead of the train** (or behind it, which does nothing), and only on purpose.

**Derailment.** The train does not brake for a break. When its front vehicle reaches a broken track tile or a fallen span, it piles up as it does behind a wreck (§T8):

1. That vehicle **derails**: it's destroyed, comes to rest as a wreck up to 24 units to either side of the line and turned up to 50° (seeded), burning.
2. The train loses 12 units/s of speed for each vehicle derailed, and the next vehicle derails the same way, until what's left is slower than 10 units/s. At full pace that's four vehicles.
3. The vehicles left on the rails behind the pile are **abandoned and scuttled** (§T8). *(Before the rework they were halted: a static fortress.)*
4. At a fallen bridge the derailed vehicles drop into the river and are simply lost (no wreck).

**The pileup is terrain.** Each wreck is thrown 8–24 units to one side of the line and slewed round up to 50°, and the tile it rests on becomes a `wreck` (the wasteland's material: a **medium** obstacle that stops shots, 150 HP), which can be in the Behemoth's lane: if the Behemoth is beside the middle of the train when the front derails, the pile happens just ahead of it.

**A derailed train is a stopped train:** the objective is taken in full (§T12). Derailed vehicles pay **half** salvage; vehicles lost in a river pay none; abandoned ones pay only if the Behemoth destroys them before their charges fire.

**Why it isn't free:** the track that matters is ahead of the lead engine, so the Behemoth has to get to the front of the train first, past every section, and then needs a weapon that craters (or a bridge within reach, or a trailer to drop on the rails).

# T10. Collisions

| Contact | Result |
|---|---|
| The Behemoth plows into a **car** (any vehicle except an engine or the railway gun) | Heavy obstacle, as SPEC §4.2 already lists train cars: the car is destroyed and the Behemoth pays a heavy ram (less with ram gear), at its own speed: at a full surge that's most of a stock hull's treads. The car wrecks under the treads and **the train parts there, the rear piling in** (§T8). A car's wreck is plowed the same way. |
| The Behemoth hits an **engine** or the **railway gun** | Too big to crush (the siege tank's rule): the ram damages it, but it's on rails and isn't shoved. The hull is deflected and slides along it, scraping that side's armor, as against rock. Rammed from behind at a surge, the hull closes on it at only a few units/s: a dent, and the hull is thrown back off it. |
| A running train **runs into the Behemoth** (the hull is on the track **ahead of its nose**) | The struck arc takes 60 and the treads 15; a trailer is hit first and wrecked. The hull is shoved clear to the wide side. The train's front vehicle takes 90 and the train loses 30% of its speed for a moment. The train isn't stopped. |
| The Behemoth crushes **mines, squads, hovercraft** | As anywhere else. |

*As built* (`meetTrain` in `sim/collision.ts`; numbers in `TRAIN.collide`):

- **Cars** and any car's wreck (shot, piled up, or scuttled) are plowed as heavy obstacles; a wreck plowed is swept away (gone).
- **Engines and the railway gun** are too big to crush *alive and as wrecks*. The hull is pushed out of the vehicle's box like rock: head-on into its end it's held there and slid off sideways (the way it's steering, else the side it's on), with one heavy ram on first contact at the speed it *closes* on the moving vehicle. Alongside it's held off and scrapes. Held at the face of a wreck for 2 s with nowhere to go, the hull grinds through it (nothing stops it for good).
- **The train runs into the hull:** its front vehicle, at least as fast as the hull, **its nose behind the hull's center** (rework: the train now outruns a cruise, so a hull it's merely passing scrapes along it and isn't struck), meeting the hull (or the trailer in tow). The struck arc takes 60; **with a trailer in tow the trailer takes the blow instead and is wrecked** (its cook-off reaches the rear as always), and the treads take 15 either way. The front vehicle takes 90, the train loses 30% of its speed and eases back up at 8 units/s², and the hull is pushed ahead of the nose and shoved toward the wide side at 80 units/s until it's 8 units clear of the train's path. No second strike for 2 s (1 before the rework: a braked hull swinging straight again could be struck twice).
