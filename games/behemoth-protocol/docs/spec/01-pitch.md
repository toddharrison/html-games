# 1. Pitch

Part of the design spec; the index is [SPEC.md](../SPEC.md).

You are the boss. A colossal autonomous war machine — treads the size of buildings, bristling with guns — grinds across a scrolling battlefield to carry out a single directive. An entire battalion throws everything it has at you. You can't dodge like a fighter jet; you're too big. You survive by choosing what to shoot, what to sacrifice, what to repair, and what to bolt on before the next fight.

## Design pillars
1. **Feel enormous, then grow bigger.** Slow acceleration, relentless forward momentum (nothing stops you; stopping means death), crushing small units under the treads, plowing through forests and buildings. Over a run, the machine physically grows as you bolt on modules, extra treads, and a trailer.
2. **Damage is degradation, not a health bar.** Losing tread integrity makes you slower, and the whole battlefield scrolls slower with you. Losing a weapon removes it. You get worse gradually and can see why.
3. **Three triggers, many guns.** You fire the main gun, the secondaries, and the missiles yourself; everything else is automatic. Your skill is in positioning, aim, timing, and managing finite ammo and power.
4. **Every choice costs something.** Pick the route, the approach, the loadout, and what to repair. You can never have everything.
5. **The machine shows its state.** Armor plates shake when hit, barrels glow with heat, damaged parts smoke and spark. You should be able to read the Behemoth's condition by looking at it, not only at the HUD.
6. **Lots of variety.** Many terrain types, weapons, and enemies, which multiply with each other (biome × approach × enemy doctrine × mode × conditions × weapon modifiers). No two runs, and few battles, should play the same.

# 2. Platform & tech stack

**Browser game: TypeScript, Vite, Phaser.**

| Concern | Choice | Why |
|---|---|---|
| Language | TypeScript (strict) | The game is data-heavy (weapons, units, components, add-ons); types catch content and logic bugs early. Compiles to plain JS. |
| Build/dev | Vite | Instant hot reload, trivial static build for deployment. |
| Engine | Phaser (WebGL with Canvas fallback) | Provides scenes, input, asset loading, camera, tweens, particles, and audio. Has a built-in pixel-art mode (`pixelArt: true`, nearest-neighbor scaling). |
| Simulation | Engine-agnostic TS module | Game rules live in pure TS with no Phaser imports, so they can be unit-tested and stay deterministic. Phaser only renders and reads input. |
| Tests | Vitest | Unit tests for the simulation, damage model, power/mass rules, terrain, and procgen. |
| Persistence | `localStorage` (versioned JSON) | Two saves: the **run** (deleted on death) and the **profile** (unlocks and NG+ progress, kept permanently). No backend. |
| Deployment | GitHub Pages, from the html-games monorepo | No server needed. Every push to `main` deploys https://toddharrison.github.io/html-games/behemoth-protocol/. |

Engine-level rules:
- **Fixed timestep** simulation (60 Hz) separate from render frame rate.
- **Seeded RNG** for all procedural generation and combat randomness. Every run has a seed, which makes bugs reproducible and allows daily-seed runs later.
- **Data-driven content:** weapons, enemies, chassis, add-ons, terrain, and encounters are defined as typed data tables, not hard-coded classes.
