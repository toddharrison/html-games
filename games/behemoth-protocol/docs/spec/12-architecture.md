# 12. Architecture sketch

Part of the design spec; the index is [SPEC.md](../SPEC.md).

```
src/
  sim/              # pure TS, no Phaser — deterministic, unit-tested
    world.ts          # entity store, fixed-step update
    rng.ts            # seeded PRNG (e.g. mulberry32 / sfc32)
    behemoth.ts       # components, damage routing, mass/capacity, speed calc
                      #   (shared by player and enemy Behemoths)
    power.ts          # reactor output, capacitor, draw priority
    weapons.ts        # roles, firing, targeting, projectiles, lock-on
    terrain.ts        # destructible tile grid, concealment, bridge weight limits; biome × approach generation
    hazards.ts        # explosive terrain, bridges and thin ice giving way, units lost with the ground
    frame.ts          # camera-follow frame + alert clock (spawns depend on it)
    ai/               # reusable behavior pieces combined per unit; enemy Behemoth AI
    projectiles.ts    # projectile/targeting types: direct, lobbed, beam, chain, homing, area, tether
    modifiers.ts      # weapon affixes + elite variants (stat changes + on-hit hooks)
    modes/            # assault, breach, chase (+ intercept), pursuit, duel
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
