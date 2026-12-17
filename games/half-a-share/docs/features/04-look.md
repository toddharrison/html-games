# The look

## The view, the ground, the glows, the air
2026-12-17, ahead of M0 item 12 · uncommitted · playtest: pending · SPEC 8.7, 12.1, 12.2, 13.7

The Deep fills the window and follows the hireling, as pixel art (16 pixels a tile, drawn 2 to 6 times over) under light drawn fine, by [`@html-games/light/webgl`](../../../../packages/light/docs/FEATURES.md) (its FEATURES 2 and 3 say what the light does).
- **The view** (`src/render/view.ts` `createView`): the camera eases after the hireling, moving with their own whole art pixels so they stay still on the screen, and settling by the canvas's finer ones; each frame it draws the scene, the glows, and the air over what is in view and renders them with the field, the lights, and **what the hireling has in sight** (`sim/light.ts` `sightOf`), so nothing shows through rock. `MOST` (30 × 17 tiles at most), `FOLLOW`, `EASE`, `PIXELS` (past it, a big window is lit at half or a third the size). Flames burn steady for someone who asks for reduced motion.
- **The ground** (`src/render/ground.ts` `bakeGround`, about 160 ms once): one surface for the whole level, not tiles: colours, slopes, standing heights, gloss, and the rock's outline, each mark from the level's history. Floors: worn beds, clay, calcite, cracks, stone fallen at the walls' feet and spoil where they dug, damp round the water. Rock: a craggy face, its beds, flowstone in folds, picks' marks and ore where it was mined. Rimstone terraces follow the pool's shore. The pool's bed and depth; the light layer lays the water on it. Stalagmites and their small company, drip pits, rails on their ties bending with the gallery, timber sets, the cart, the crystal's blades (`blades`, `onBlade`).
- **The glows** (`src/render/glow.ts`): flames as licking pixels, a torch's sparks, glow-worms on their threads (dimmed and drowned by a near flame, sliding a little against the floor), the day at the mouth, the crystal, brightening as a flame comes near.
- **The air** (`src/render/air.ts`): mist over the pool where the draught doesn't reach, a torch's smoke left hanging where it was carried, dust kicked up off a dug floor. **Drawn only**: no rule reads it. `content/light.ts` `AIR`, `MOTES`.
- **Bodies** (`src/render/bodies.ts`): a figure in whole pixels turned any way, striding, its hands out to what they hold, a dark line round it; trembling when shaking, lying when down.
- **The crystal throws the flame's light back** in split rays (`CRYSTAL_RAYS`).
- **Pictures:** `npm run shots -w half-a-share [-- <folder>]` walks to five places on three seeds, each with the agreement check (`window.halfShare.check()`); the start of item 13's tour.
- **Gotcha:** a flame's drawn light comes from halfway between the hand and the body's tile centre: from the hand itself, its shadows and the sim's part company.
- **Gotcha:** the crystal's brightening is the drawing's. Holding light and giving it back in the sim is item 8's.
