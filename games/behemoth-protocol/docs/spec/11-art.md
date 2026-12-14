# 11. Art & audio direction

Part of the design spec; the index is [SPEC.md](../SPEC.md).

## 11.1 Style
- **Chunky old-school pixel art.** Rendered at a low internal resolution, 576×324 (the user's pick, Dec 2026; 480×270 and 640×360 stay behind `?res=`) and integer-scaled in physical screen pixels with nearest-neighbor filtering (Phaser `pixelArt: true`, `roundPixels`).
- **Smooth motion over the chunky art.** The canvas is backed by physical pixels and the camera zooms by the integer scale, so art stays chunky but scrolling and movement step one *screen* pixel at a time (one game pixel per step made slow scrolling choppy). Rendering interpolates between the fixed 60 Hz sim steps. Static scenery sits on whole game pixels so it never shimmers against the scroll.
- **Placeholder art is generated in code** at boot (simple pixel shapes drawn into textures). No external assets are needed to play the game early on. Real pixel art replaces it later without code changes.
- **The Behemoth looks futuristic; the enemy looks conventional.** The Behemoth is sleek, angular, high-tech machinery: a wedge prow, faceted plating, armored tread pods, a visible reactor core, and thin glowing power conduits and sensor eyes (cyan on gunmetal). The defenders are conventional armor and infantry in rust red and drab tones. The era gap makes the player instantly readable and fits a "cybernetic war machine" against an ordinary army.
- Strong palette contrast between the player and enemies; big chunky explosion particles.

## 11.2 Modular sprites
The Behemoth is **composed of independent component sprites**: hull, each tread set, each armor plate, each turret and barrel, the add-ons, and the trailer. Each sprite reflects its own component's state. This supports growth (add-ons simply appear) and makes it visually clear which part was hit.

## 11.3 Status feedback: the machine shows its state
| Status | Visual |
|---|---|
| Armor hit | That plate shakes 1–2 px and flashes white. Dents and scorch marks build up as its integrity drops. |
| Firing | Muzzle flash, barrel recoil (slides back and returns), smoke puffs drifting off the barrel |
| Barrel heat | Barrels glow from dull red to bright orange under sustained fire, then cool. *[DECIDE]* cosmetic only, or overheating as a mechanic. |
| Damaged component | Amber: sparks and wisps of smoke. Red: pouring black smoke. Critical: fire with embers lifting off. Destroyed weapon: a charred, smoldering stub. Hits throw sparks and chips of plating, more the harder they hit. |
| Fire and smoke | *Implemented (Nov 2026; user request: the particle flames looked nothing like fire).* All fire in the game is one thing: a **field of heat** over the battlefield, a value per game pixel. Whatever burns drops heat into it; each step (30 a second) the heat rises a pixel, spreads a little, and cools by a map of noise that rises with it, so it breaks into tongues that lick, lean with a breath of wind, split, and gutter out. Heat is drawn through a short banded ramp (white-hot, pale yellow, amber, orange, red, a dark fringe), which gives chunky pixel flames with a hot core. A **flamethrower** is a stream of gobs of burning fuel from the drawn nozzle that fly their reach, swell, and keep the line they left on, so a swinging nozzle bends the stream. A burning tile burns from a few fixed **seats** (a wood in tall tongues, a house in a roar, fuel on the ground low and in patches, a wreck where it sits); burning units trail flame; fireballs are a ball of heat that swells and breaks up; a burnt-out tile smolders. The flame that can burn the Behemoth (an enemy's flame projector, §6.3) is a second field drawn through the same bands in **blue** (deep blue fringe, bright blue, pale cyan, a white core), with a blue pilot light at its nozzle. Fire throws a soft orange **glow** on the ground (blue under a blue flame) and **lights the night** (§4.6). **Smoke** is a second, slower field in greys, drawn over the ground and the enemy's units but under the Behemoth, thick enough to hide what the sim says it hides (§6.3). Embers lift off and drift up. |
| Damaged enemy vehicles | The same escalation on a smaller scale (sparks, smoke, black smoke, fire), so you can see which tank is nearly done. Troops thin out instead. |
| Treads | Animation speed matches ground speed. They leave track marks and kick up dust; damaged treads judder. |
| Reactor / power | A reactor glow that pulses with capacitor level and flickers when it's empty or damaged |
| Big events | Screen shake on main-gun fire and heavy hits; a brief hit-stop when a big unit is destroyed |
| Reactor critical / detonation | Hull cracks glowing white, venting plasma, alarms. Then slow motion, a white flash, a shockwave ring, a chunky fireball, debris, and chained cook-offs (§5.1). This should be the single most spectacular effect in the game. *(As built, Dec 13, 2026, the Monolith's self-destruct is bigger: §4.4 Pursuit, §16 Q58.)* |
