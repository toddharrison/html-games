# TODO

Open work on the light package and the hand-off between sessions. Rules: [../CLAUDE.md](../CLAUDE.md). Only open items here; what is built is in [FEATURES.md](FEATURES.md).

## Hand-off notes
- **Made 2026-12-17 for Half a Share's M0 items 1–3** (f15d619): the review, the field and sight, the WebGL2 layer, the demo, and the shots.
- **The layer remade the same day** after the user asked for the light and the game's beauty to be improved, and for dust, smoke, fog, mist, poison clouds, and refraction through water and crystals: the rock's outline, relief, water, air, crystals, sight, linear colour (FEATURES 2, 3). The field and sight in the root entry are unchanged.
- **`lightSprite` added 2026-12-17** (FEATURES 5) for Half a Share's party faces, which the game wires in. Its look (the 1.5× for a surface square to a light, the bounce's 0.6–1 from all round, the glint's 0.25) is unjudged until the faces are seen in the game.
- The user hasn't judged the new look yet: `npm run demo`, `renders/shots/`, and the game itself.

## Open
- [ ] The bounce is a maximum over the ways a tile is reached, not a sum (REVIEW "Open"); judge it in the game.
- [ ] The air is the drawing's only: fog or smoke doesn't dim the sim's light. When a game's rules need it (Half a Share's damps and fires, its M2), the field takes a per-tile thickness and the layer draws the same one.
- [ ] Bodies past the sixteenth cast no shadow.
- [ ] Measured on one fast GPU only; try it on an integrated one before a release.
