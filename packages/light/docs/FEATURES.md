# Features

What is built in the light package. Each entry: tag line (made for · commit · SPEC of its first game), what it does, then files, names, and **Gotcha:** lines.

## 1. The field and sight
Half a Share M0 items 1–2 · f15d619 · its SPEC 9.1, 13.7
`lightField(grid, sources, bounce?)` gives `direct`, `bounce`, and `total` per tile (Int32Array). Direct light: each source's field of view (`fieldOfView`, symmetric shadowcasting on whole-number slopes, quadrants N, E, S, W), `falloff` = `power × (r² − d²) / r²` at tile-centre distances, `inBeam` keeping a beam's spread (tan² as `num / den`). Bounce (`bounceOf`): each tile throws back `reflect`% of its direct light to its four neighbours, carried on through open tiles `steps` times keeping `keep`% a step, the maximum way a tile is reached; `BOUNCE` = 60%, 4 steps. `visibleFrom`, `canSee` for sight. Files: `src/grid.ts`, `src/fov.ts`, `src/field.ts`.
- **Gotcha:** outside the grid counts as opaque; the origin is always seen; walls are seen when the scan reaches them (so a lit wall face has light), floors only by the symmetric rule.
- **Gotcha:** the bounce's walls throw light but pass none on; a tile's own thrown light can come back to it through a neighbour at `keep²`.

## 2. The light layer
Half a Share M0 item 3, remade 2026-12-17 · f15d619 · its SPEC 12.1, 13.7
`createLightLayer(canvas)` (WebGL2, null without it) and `render(scene, frame)`. All light is summed in linear colour and turned to the screen's once, at the end (a filmic curve). `picture` says what part of the world the scene, `emissive`, and `air` show; each may be any resolution, so a game draws pixel art small and the light over it fine.
- **Each light** is one additive pass over its own circle into two half-float targets (8-bit and scaled without `EXT_color_buffer_float`): what falls on the ground, and what doesn't take its colour (shine, cloud, dust, the flame's glow). Its fall is hotter near the flame than the sim's dome and ends where the sim's does; the far light is redder. `z` (height over the floor) sets how it rakes and how long shadows are, `size` how soft they are, `halo` its own glow, `soft` a faint glow spread from the field alone (no pass, so there may be hundreds).
- **Shadows:** the rock's, traced through the distance field of its outline (sharp at its foot, softer further off); what stands on the floor, marched through the relief's heights; bodies, round and partial, no longer than the flame's height allows. Rock itself is lit by its nearest face, fading into the stone.
- **Relief:** slopes shade and shine by the direction of the light; gloss runs from dry to wet to standing water.
- **Water** (gloss over 0.9, its depth in the relief's height): the bed is bent by the ripples (refraction), loses its red with depth, and is crossed by moving threads of gathered light (caustics), which also play on the rock and floor near it; glints, the flame's reflection, and glows seen in it.
- **Air:** `air` is a picture of clouds, colour what they scatter and alpha how thick. Each light lights them with its own colour, beam, and shadows (so a lantern's beam shows in fog), is dimmed by what it passes through, and they hide the ground behind; the shader tears them into drifting wisps. `dust` is motes, lit the same way.
- **Crystals:** each `Prism` throws each light that reaches it back as a fan of rays, split into colours at the edges, that swing twice as fast as the flame moves.
- **The composite** also takes the bounce and soft glows, the least light of a lit tile (tinted `shade`), `sight` (nothing out of sight is drawn, lit or not, its own glow included) with `eye` for a fine edge to it, and a blurred glow round the emissive picture. `ease` carries the tiles' light smoothly from turn to turn.
- **A beam's edge:** `LayerLight.sharp` cuts a beam hard at its edge (a shutter's slit) instead of the lens's soft rim; left out, every beam is drawn as before (the demo's shots are pixel for pixel the same).
- **Wakes** (`LayerFrame.wakes`, at most 8, `Wake { x, y, since }`): rings spreading over standing water round a body standing in it, within about a tile: one as it steps in (`since` 0), then a faint one now and then while it stands; a `since` held still draws them still (for reduced motion, or a picture). They tilt the water's surface, so they show only on water, only where a light falls, in that light's glints. Drawn only. Made for Half a Share's shallow pools (2026-12-17, 4bb85c8).
- **Overhead** (`LayerFrame.overhead`, `Overhead { picture, z }`): what hangs from a roof over everything on the floor (a mine's timbers, straws of stone), a picture the game draws over the picture's area on nothing, its alpha how solid it is (a game may thin it over someone beneath) and its shape wherever alpha is above zero, at height `z`. Drawn over the scene, the air, and what glows, only where the sim says lit, with its own light: each light adds into a third target the light on its lower edges, those turned to the light (an edge is a pixel of it with an empty neighbour), and on its top only from a light above `z`; then half the light with no one direction, and never less than the tile's least light. So a flame beneath shows it as a dark shape rimmed with light; no floor or body shadow reaches it and it throws none. Without it the third target isn't drawn to, and the demo's shots are pixel for pixel the same. Made for Half a Share's timber caps and soda straws (2026-12-17, uncommitted). **Gotcha:** the overhead's edges are found a texel of its picture apart, so they are as crisp as its pixels.
- `checkAgreement(layer, canvas, frame)`: draws the frame over white with no glows (the air stays) and what hangs overhead white in its own shape, and compares every tile centre with the sim's lit and seen tiles.
- **Cost** (2026-12-17, M5 Pro, 1152 × 720): 0.8 ms a frame with no light, 1.1 with a torch, 1.4 with eight candles more, in fog. Each light's tiles are cached until it changes tile.
- Files: `src/webgl/layer.ts`, `shaders.ts`, `prep.ts` (`tileLight`, `nearWater`).
- **Gotcha:** a light's (x, y) are in tiles with centres at +0.5; the sim's source is `tileOf` it. Keep the drawn flame near its tile's centre, or its shadows and the sim's part.
- **Gotcha:** give the layer the same `power`, `radius`, and tile as the sim's sources; what the field has and the lights don't is drawn in `shade` only.
- **Gotcha:** the static inputs (`grid`, `rock`, `relief`) are uploaded when the object changes, not its contents.
- **Gotcha:** a light in the rock would be all shadow; the layer moves it clear of the outline.

## 3. The rock's outline, the relief, and flicker
Half a Share, 2026-12-17 · f15d619
- `rockField(w, h, inside, per, rough)`: the signed distance (tiles, above 0 in the open) to a rounded, roughened outline of the marked tiles, at `per` samples a tile. Half a tile's own four neighbours, half a wider cubic blur: stairs of tiles become slopes, and every tile's centre stays on its own side whatever `rough` does (tested). A game paints its walls from the same field, so shadows start at the painted edge; it serves for any region (a pool's shore). `distanceAt`, `wayOut`, `keepClear`.
- `makeRelief(ppt, w, h, shape, stand, gloss)`: slopes from `shape`, shadow-casting height (or water's depth) from `stand`, wetness from `gloss`, a pixel of the ground art each.
- `flickerOf(seed, t, wild)`: a flame's brightness and where its heart is, wandering smoothly, with a gutter now and then.

## 4. The demo and the shots
Half a Share M0 item 3 · f15d619
`demo/` (`npm run demo`): a hand-laid placeholder Deep with everything above in it; `window.lightDemo` (`hold`, `set`, `check`, `time`). `scripts/shots.mjs` (`npm run shots`): fourteen shots in `renders/shots/`, each with the agreement check.
