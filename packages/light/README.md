# @html-games/light

Light for the games in this repository. For a tile game: how much light lies on each tile from torches, lanterns, and candles, with shadows and a glow that shows round corners, worked out the same way on every machine so a game's rules can depend on it; who can see whom; and a WebGL2 layer that draws a game's scene lit by those same lights, so what looks lit is lit. Made for [Half a Share](../../games/half-a-share/), its first user.

- `@html-games/light`: the field and sight. Pure, safe in a game's simulation.
- `@html-games/light/webgl`: the light layer, for the page; and the open layer, which lights an open scene seen from above with no tiles (a picture of what stands how high, under a sun or a moon, with blasts, beams, and spotlights), softly a pixel at a time (or in a few steps of light with hard shadows, or finer than the art), with lights that can lay their own colour over what they light and open air under things that stand on legs. Made for [Behemoth Protocol](../../games/behemoth-protocol/).
- `@html-games/light/desk`: the picture desk, a page for judging a game's pictures under the open layer's light: one picture large beside its colours, its heights, and the old picture it replaces, or a whole family at the game's own scale, by a sun you swing round and raise and lower and a lamp you drag across them. A game fills it with its own pictures; the demo's `/desk.html` has the open page's things on it.

Rules are in [CLAUDE.md](CLAUDE.md); what the games had before it is in [docs/REVIEW.md](docs/REVIEW.md).
