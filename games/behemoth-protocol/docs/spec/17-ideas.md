# 17. Ideas to discuss

Part of the design spec; the index is [SPEC.md](../SPEC.md).

Tank ideas, real and fantasy, raised in a review of the spec (Nov 2026). They aren't planned yet; talk them through before any of them moves into the spec proper.

1. **Boarders.** *(Built in part, Dec 15, 2026, as the sappers: §7.5. What is left of this idea is the counters below, none of which is built: hunter drones are the only one.)* Infantry climb onto the hull to plant charges on components or sabotage them, building on the sappers. The anti-personnel guns can't aim down onto their own hull, so the counters are an electrified-hull ability, shaking boarders off by ramming or turning hard, and anti-boarding mounts. A strong fit for "feel enormous", but it needs new AI and art (M4+).
2. **Glancing hits on the Behemoth.** A round that strikes a plate at a shallow angle ricochets, so steering to angle the hull becomes a defense (the hull already tilts up to ~41°). It needs a clear ricochet spark, or it reads as random luck.
3. **Engineering add-ons.** A **mine plow or flail** that sets off mines ahead of the treads, and a **deep-wading snorkel** that cuts the deep-water slowdown (§15 "Rivers") and helps on thin ice. Cheap data entries that make minefields and rivers matter more.
4. **Reactive tiles and rocket cages.** Reactive tiles are visible blocks on an armor zone that each stop one big hit and then pop off (pillar 5). Cages cut infantry rocket damage. This extends the reactive tread skirts (§5.1) to the hull.
5. **Internal fires and fire suppression.** Incendiary rounds, flamethrowers, and cook-offs set a component burning (damage over time) until it burns out or is put out. An automatic extinguisher is an add-on. The flames already drawn on critical components can be reused.
6. **A fixed-forward spine gun.** A huge gun bolted along the hull with no turret, aimed by steering the whole machine. A staple of fantasy land battleships, and it turns forward momentum into part of the aiming.
7. **A voice for the onboard AI.** The Behemoth is autonomous, so it can have some personality: short warnings and barks ("Tread integrity critical", "Magazine breached"). Cheap flavor (text first, audio in M5).

8. **Smaller content ideas noted while building M1–M3** (moved here from TODO.md, Nov 2026):
   - Engineers who blow a bridge on purpose.
   - Supply trucks that slow the reinforcement clock when destroyed (§7), hooking into the alert clock; posts that hold fixed units (like Breach's guns).
   - Field artillery: batteries that relocate, a spotter (mobile radar), rocket artillery; a long-guns fortress that digs in more batteries.
   - Chase: a smoke screen when the convoy scatters; a bigger convoy for a Chase objective, or an Intercept with a train (M4).
   - Doctrines that shape terrain (entrenched brings minefields and fortified lines).
   - Night: searchlights and flares (§4.6), enemies that close in under the dark. The next conditions: fog/rain, ion storm, clear (v1 target 5).
   - Events: biome-specific ones, an ambush that starts a fight, events that offer a weapon or add-on or touch the trailer (§16 Q28).
   - Bomb trucks that come out of compounds and rail yards (§7.4).
   - Decapitation: a garrison at the command post, or a reaction when the guns fall.
   - Desert: enemies hull-down behind a dune crest. Wasteland: a "dead Behemoth" hulk set piece (a big multi-tile wreck, a salvage jackpot).

9. **More L weapons** (user request, Nov 23, 2026: only the heavy cannon, siege howitzer, and heavy laser so far). L weapons go on the turret and dorsal rings, so each is a main gun on a trigger. Each should bring a new verb, not a bigger number:
   - **Railgun** (energy; already in the §6 table): hold to charge (~1 s, the barrel glowing), release for a hypervelocity slug that **pierces every unit and wall in a line** to the edge of the screen. Huge power per shot. The verb: line up a column (a convoy, a gun line). Needs a new piercing round.
   - **Rocket artillery** (munitions): a ripple of 12 unguided rockets scattered over a zone at the cursor, the player's own field battery. The verb: carpet an area, flush out a position. Reuses the barrage zone and lobbed shells.
   - **Arc projector** (energy): a bolt that **chains** from the unit under the cursor to up to 4 more nearby, weaker each jump. The verb: punish clusters. Builds the "chaining" targeting type §13.1 plans (and the Auto tesla coil in §6).
   - **Harpoon tether** (ballistic; in the §6 table for Chase): spear a vehicle and **drag it under the treads**. The verb: grab and crush; it turns forward momentum into a weapon. New physics, so the most work.
   - **Thermobaric launcher** (munitions): lobbed canisters that burst into a fireball, set everything in the radius burning, and light the ground. The verb: burn out a position. Cheap now the fire system exists (or make it a fourth shell for the howitzer instead).
   - **Rotary cannon** (ballistic): a big gatling that spins up and then hoses medium shells, hot barrels slowing it if held too long. The verb: sustained fire on light vehicles, trading the cannon's burst for staying power.
   - **Shockwave projector** (energy): a cone blast that does little damage but **throws units back**, flips light vehicles, and flattens trees and walls in a wedge. The verb: clear the road (pairs with ramming).
   - **Cruise missile cell** (munitions): one big missile you **fly with the cursor**; a huge blast, but point defense can catch it. The verb: pilot a strike over cover.
   - My recommendation: **railgun, rocket artillery, and arc projector** first (three new verbs, two of them mostly reusing pieces we have), then the **harpoon** as the signature fantasy weapon. The thermobaric launcher is the cheapest if we want a fourth quickly.
   - *Built (Nov 23, 2026; §15 "Heavy weapons (M3)"):* the railgun, rocket artillery (as M), arc projector, and thermobaric launcher (as M), plus the user's **ballistic missile launcher** (L and a trailer module) and the coilgun and tesla coil. Still ideas: the harpoon tether, rotary cannon, shockwave projector, and cruise missile.

Considered and set aside: **fuel** (overlaps with power), **crew** (the Behemoth is autonomous), **digging in or hull-down** (breaks forward momentum), **stealth** (it's enormous), and **allied escort vehicles** (they water down the lone-machine fantasy).

10. **More hulls** (held back from the hulls brainstorm, Dec 7, 2026; §5.5 has the six that are in):
   - **Auger:** twin screw drums in place of treads. It crabs sideways as fast as it drives forward but turns poorly; at home in marsh, snow, and shallows; wears fast on rock and road.
   - **Juggernaut:** a giant roller drum across the whole front. The hull is the weapon: heavy obstacles count as medium, mines go off harmlessly under the drum, ram damage grows with speed; short-range guns only.
   - **An articulated hull:** two hull sections joined by a pivot, each with its own treads and small turret. Long and snaking, no single big gun; a wrecked section can be cut loose and the front fights on.
