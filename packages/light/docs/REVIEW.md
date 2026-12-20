# Review: what the games have for light, sight, and paths

Written 2026-12-17 for Half a Share's M0 item 1 (its SPEC 13.7, 13.8), before this package was made. The games were read, not changed.

## Light

| Game | What it has | Blocks light? | Take |
|---|---|---|---|
| Snowline (`render/renderer.ts` `light`, `render/grade.ts`, `sim/sight.ts`) | Canvas 2D: a time-of-day grade multiplied over the scene; a darkness mask with radial holes cut round each light; each fire a warm radial pool over a full-colour copy of the scene, with a hashed flicker (`rh(k, floor(t / 90))`, ±3%). Sight is a radius from daylight and moonlight; no line of sight | No | The flicker as a hashed value per light per ~90 ms; the warm multiply-then-keep idea for colour in a pool; "the picture never shows more than the sim lets you see" as a rule |
| Deadhead (`render/atmosphere.ts`) | Canvas 2D lamp pools by room kind, one in a dozen dim by the ship's seed; bulkheads shade the floor at their feet; brown-out and dark with red door lamps | No | Light sources as data (colour, strength, reach); nothing of the drawing |
| Results May Vary (`render/bodies/pen.ts` `lightAt`) | A colour per cell: a lit room's flickering lamp, open sky by daylight, or dim rock | No | Nothing |
| Behemoth Protocol | Phaser; no lighting of this kind | — | Nothing |

**No game blocks light, and none uses WebGL.** The light this package holds is new; what is taken is small: hashed flicker, lights as data, and Snowline's rule that the picture agrees with the sim.

## Sight
Snowline's sight is a radius; Deadhead and Results May Vary have none to speak of. The field of view here is new: **symmetric shadowcasting** (the roguelike method in which A sees B exactly when B sees A), on rational slopes in whole numbers, so it passes the determinism guard.

## Paths
Deadhead's `sim/path.ts` and Results May Vary's `sim/path.ts` (which says it is Deadhead's made side-on) are the same method: Dijkstra with integer costs, ties to the lower index, a neighbour function that knows the game's own floor rules. That is "a job two games do the same way", core's own test. **Recommendation:** a general `dijkstra(start, goal, neighbours)` over integer node ids, with a deterministic heap, goes in `@html-games/core`'s root entry when Half a Share first needs paths (M0 item 7); the games keep their neighbour rules. Moving Deadhead and Results May Vary onto it is not part of this work (core's REVIEW "By game").

## The frame loop
`@html-games/core/platform` `startLoop` and `frameSteps` take a rate per frame, 0 paused, with the fraction carried. **The turn clock (M0 item 4) sits beside them, not in place of them:** in running time the loop's rate is the turns a second, and a frame with no command pending issues *wait*; in turns the rate is 0 and a command runs one turn. The renderer still draws every frame (the flame flickers while the world waits).

## The package's shape (made in item 2)

| Entry | Holds | Runs |
|---|---|---|
| `@html-games/light` (`src/`) | A grid (width, height, opaque and reflectance per tile); light sources (tile, power, radius, an optional beam); **the field**: direct light by symmetric shadowcasting with a quadratic falloff to the radius, plus **one bounce**, light thrown back off lit reflective tiles and carried a few tiles through open ones with a decay per step (the glow round corners); light at a tile; field of view and line of sight. Integer units; typed arrays inside, plain numbers out | Anywhere: a game's sim included; under core's determinism guard |
| `@html-games/light/webgl` (`src/webgl/`) | The light layer (WebGL2): a scene canvas in, lit out. Per light a pass that marches through an occlusion texture for soft shadows, coloured and flickering, added up; the bounce from the root field per light, tinted by its colour; glows (emissive tiles); a sheen on water. Multiplied by the root field's lit mask, so **nothing the sim calls dark is drawn lit, and nothing it calls lit is drawn dark** (checked at tile centres) | A game's page |
| `demo/` | A dev page with a sample room (a gallery, a chamber, a pool, a bend), a torch to carry, a lantern to hood, and screenshots through `openBrowser` | Dev only |

**What stays in a game:** its tiles' opacity and reflectance, its sources' numbers (a torch's power and radius), the thresholds for seeing and fighting, its colours, and what reads the field.

*(The layer has since been remade: [FEATURES.md](FEATURES.md) 2 says what it does now.)*

## Open
- The bounce as max-propagation (cheap, no double counting) rather than a sum: to be judged in the demo.
- How many marching steps a shadow needs to look soft without banding at Half a Share's tile size: the demo decides.
