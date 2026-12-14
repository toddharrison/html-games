# 12. Architecture sketch

Part of the design spec; the index is [SPEC.md](../SPEC.md).

```
src/
  sim/              # pure TS, no Phaser — deterministic, unit-tested
    world.ts          # entity store, fixed-step update
    rng.ts            # seeded PRNG (e.g. mulberry32 / sfc32)
    behemoth.ts       # components, damage routing, mass/capacity, speed calc
                      #   (the player's Behemoth)
    power.ts          # reactor output, capacitor, draw priority
    weapons.ts        # roles, firing, targeting, projectiles, lock-on
    terrain.ts        # destructible tile grid, concealment, bridge weight limits; biome × approach generation
    hazards.ts        # explosive terrain, bridges and thin ice giving way, units lost with the ground
    frame.ts          # camera-follow frame + alert clock (spawns depend on it)
    ai/               # reusable behavior pieces combined per unit
    projectiles.ts    # projectile/targeting types: direct, lobbed, beam, chain, homing, area, tether
    modifiers.ts      # weapon affixes + elite variants (stat changes + on-hit hooks)
    modes/            # assault, breach, chase (+ intercept), pursuit
    collision.ts      # obstacle classes, plow-through damage, speed dip, deflection
    encounter.ts      # threat-budget wave generation from node intel
    run.ts            # run state: node progress, salvage, ammo
    sectorMap.ts      # sector map generation, routes, node intel and fog
    progression.ts    # milestones, unlocks, Protocol (NG+) levels
  content/          # typed data tables
    tuning.ts         # every game-wide tuning knob (movement, damage falloff, encounters, camera, depot prices, …)
    weapons.ts  weaponMods.ts  enemies.ts  elites.ts  doctrines.ts
    behemothArchetypes.ts  trainCars.ts  chassis.ts  addons.ts  terrain.ts  biomes.ts
    conditions.ts  approaches.ts  directives.ts  events.ts  protocolLevels.ts  callsigns.ts
  scenes/           # Phaser: Boot, Title, Profile, RunSetup, Map,
                    #   TopDownBattle, (SideBattle), Depot, Event, Summary
  audio/            # procedural Web Audio: cues.ts (pure: events → placed cues), synth.ts (recipes, loops), music/ (scores, director, synth orchestra)
  render/
    compositor.ts     # assembles modular Behemoth sprites from components
    statusFx.ts       # shake, heat glow, smoke, sparks, recoil
    placeholder.ts    # procedural pixel-art texture generation
    mapArt.ts         # sector map icons and the field-map background
    hud/
  input/            # bindings (rebindable), context-menu suppression, Ctrl+click → RMB
  save/             # run save + profile save, versioned JSON
tests/
```

- Entities are plain data plus systems (a lightweight ECS-style split); a full ECS library isn't needed.
- Phaser scenes read sim state each frame and render it. Input becomes commands that the sim consumes on the next tick.
- Saves happen only at node boundaries (no mid-battle saves in v1).

## Playtest bots
*The user's request (Dec 9, 2026; §15 "Playtest bots (Dec 9)"): "train the bot to play each hull based on it's strength and avoid the back and forth weaving. I will need capable playtest bots now that we have different hull types for correctly balancing the game. I would also like to add support to the dev panel to view the game played by bots of different configurations."*

The autopilot that drives the title's preview is also the playtest tool, and balance is read from its numbers, so it has to play each hull well enough that a loss says something about the hull.
- **A bot is a configuration:** a hull, a loadout, and a **play style** (the user's call). The hull and loadout are whatever the run or battle is set up with.
- **Play styles** are data, one table (weights and thresholds, no code of their own): **cautious** (weighs ground and incoming fire more, brakes sooner, fights from reach, keeps its weak side away, drives for the extraction; at the depot repairs first and keeps a reserve), **standard** (the middle; the title's preview and the default), **aggressive** (the straight line, surges, closes with and rams what its hull can crush, goes for objectives and salvage; at the depot buys guns and upgrades first and repairs to a floor). The three must differ measurably. *The styles were my call; approved by the user after watching them (Dec 13, 2026).*
- **Each hull is played as what it is,** read from the hull's data (its drive, what it can and can't crush, its arcs, its turrets and their bindings, its bays, its armor by side), never from its id: a new hull is played by what its data says. The Lance turns onto what is worth its casemate gun and lets its side guns take what is already in their arcs; the Strider walks over what it can and keeps its legs out of what hurts them; the Skimmer never drives into what it can't crush, uses water, ice, and minefields as roads, and plans for its slide; the Dreadnought drives through what it flattens and leaves its stern to an Auto turret; the Carrier fights at its drones' reach.
- **It holds a line.** Steering reversals a minute at or under 4 on the turreted hulls and 6 on the Lance, with no hull the worse for it. *The targets were mine; approved with the styles.* As built: 0.6 to 2.6 on the turreted hulls and 3.3 on the Lance (it was 4.8 to 15). Only the cautious style weighs incoming fire when it picks its line: the same weight on the standard style measured worse and brought the weaving back, so standard turns its front to the guns that matter instead of moving off its line.
- **It plays the whole run:** the map, depots (repair, rearm, buy, fit, bind, by its style's policy, through the game's own actions, prices, and limits), and events. A run by a bot is deterministic for its seed, hull, style, and settings (the user's call: the bots spend at depots).
- **It reads only what a player could see,** as the autopilot always has, and plays by the sim's rules: no rule of its own.
- **It plays like someone at the controls** (the user's playtest of the bots, Dec 12, 2026; §15 "Playtest bots: three notes (Dec 12)"). **It fires a trigger when the turret guns on it are on the target:** a turret's guns fire along the turret wherever the cursor is, so it holds the trigger until the turret has come round. **A tracked hull keeps out of deep water:** it goes for a ford or a bridge it can reach, and fords only where there is no crossing in sight. **It spends what it earns:** its upgrade lists run through the whole hull, and when a hull at its rated load is too heavy for an upgrade it buys Load on the drive first, to make room. *The numbers and the lists' order are mine, provisional.*
- **In a Pursuit** (§4.4; Dec 13, 2026, mine, provisional) it keeps its lead, read as the HUD shows it, in seconds of the hull's own cruise: each style has a margin under which it surges (holding cruise only into what it would pay for) and a narrower one under which it surges into anything (cautious 6 and 2 s, standard 4 and 1, aggressive 2.5 and 0.5). The command post is its first target, and a hull with nothing that could shoot it steers onto it and plows it.
- **Watching one** (dev mode): the mission builder's Bot control and `?bot=<style>` put a bot at the controls of whatever is launched, on the real page; the dev console hands the controls over and takes them back mid-battle; the screen says a bot is driving.
- **Measuring:** the bench plays battles and whole runs, headless, every hull under any style, and reports them side by side. Results are reported, never targeted, and no content or tuning number is moved to make a bot look better: what a bot can't play round is the balance work the tool exists to show.

