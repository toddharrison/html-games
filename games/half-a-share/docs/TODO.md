# Half a Share — TODO

The hand-off between sessions and the open checklist (SPEC 14.1). Update the hand-off notes after every task. When an item is done, tick it and write its FEATURES.md entry in the same session (FEATURES.md and MAP.md start with M0's first item).

## Hand-off notes
- **Spec draft 3 (2026-12-17), nothing built.** The user answered every question, Q1–Q30, one at a time (SPEC 15). The title is *Half a Share*; the folder is `games/half-a-share/`, storage keys `half-a-share/`.
- The folder is docs only until item 5 makes it a workspace; from then on the site lists it, so give it an in-development notice as Deadhead and Results May Vary have.
- **Next:** item 1.

## M0: Hold the light (SPEC 14)
Done when a ten-minute descent plays in the browser, the same seed and commands replay to the same hash, the light looks as SPEC 12.1 asks, the repo's `npm test`, `typecheck`, and `build` pass, and the user has played it.

**Shared packages first (SPEC 13.8)**
- [ ] 1. **The review.** Read what the other games already have for light, sight, and paths (Snowline's light and field of view, Deadhead's deck lighting and paths, Results May Vary's lit rooms), and core's frame loop; write `packages/light/docs/REVIEW.md`: what to take, what to leave, and the package's shape. No code. SPEC 13.7, 13.8
- [ ] 2. **`@html-games/light`, the field.** The package (own `CLAUDE.md`, `docs/`, tests, a line in the root CLAUDE.md). Root entry, pure, under core's determinism guard: an opacity and reflectance grid, sources (strength, height, hooded, beam), integer falloff, shadowcasting, one bounce off reflective tiles, light at a point, sight and field of view. Property tests (symmetry, walls stop light, more strength never less light). SPEC 9.1, 13.7
- [ ] 3. **`@html-games/light/webgl`, the layer.** A scene canvas in, lit out: soft shadows from the occluders, colour per source, flicker as an input, the bounce glow, reflections on tiles marked water, the Deep's faint glows. The agreement check against the field at tile centres. A dev-only demo page in the package with a sample room, and screenshots from it through `openBrowser`. SPEC 12.1, 13.7
- [ ] 4. **The turn clock in `core/platform`.** Turns, or running at a pace issuing *wait*, 1× and 2×, pause, switch at any moment, a hook to drop to turns; tests; core's docs. SPEC 5.2

**The game**
- [ ] 5. **The workspace.** `package.json` (`title`, `description`, `"license": "UNLICENSED"`, `build`, `test`, `typecheck`), Vite `base: './'`, layers and determinism guards through `core/guard`, the deny list and originality test, `GameState`, named streams, commands, the step, hash, replay; the page shell with the WebGL check; `npm install` at the root; root CLAUDE.md and README entries. SPEC 3, 13.1–13.5
- [ ] 6. **The placeholder level.** A timbered mine gallery from an adit, broken into one cave chamber with formations, a still pool, a glow-worm ceiling, and one touch of magical beauty (a crystal that holds the light), laid down by a small rule from its causes (marked placeholder; no artificial tells even so). Tile kinds carry opacity and reflectance. SPEC 8.1, 8.2, 8.7
- [ ] 7. **The hireling.** Five attributes (nerve among them), trade skills, wounds with places, breath, fear shown on the body; two hands, belt, pack, load; action costs in turns; walk, *follow*, click-to-walk with its stops. SPEC 5.1, 5.2, 6.2–6.5
- [ ] 8. **Flames.** Torch, lantern, candle as sources with lives; hold high or low, hood, light one from another, strike flint, set down and leave behind, draught; fuel in the pack; all of it feeding the field each turn. SPEC 9.1, 9.2
- [ ] 9. **The party of three.** A fixed blade, shield, and wick walking a route to a goal and back, following the light, fighting worse outside it; the orders *Light!*, *Follow*, *Wait*, *Closer with that light!*, shown and answered, moving a simple opinion. SPEC 7.1, 7.3, 7.4
- [ ] 10. **The draw.** The wick casts a bolt and a ward from the light falling on them; the flame shrinks and loses life; a hooded flame can't be drawn. SPEC 9.3
- [ ] 11. **Creatures and fights.** One shy and one drawn creature, placed where the placeholder's ecology would put them; the one rule; wounds with places (an arm wound in the light hand drops the light), down, death; the end of an expedition (up with the party, up alone, dead) on a plain placeholder screen. SPEC 4.3, 8.5, 10
- [ ] 12. **The screen.** The scene in Canvas 2D (tiles, formations, pool, bodies), lit by the layer; the hands strip with each flame's life and the fuel, the party strip, orders over the speaker, the clock and the switch; the controls of SPEC 12.6 that M0 has. SPEC 12.1, 12.2, 12.6
- [ ] 13. **The bot and the tour.** The bot plays the hireling (careful, loyal, cowardly) on many seeds and reports turns and minutes, deaths and causes, flame used, how often the party comes back. The tour screenshots the gallery, the chamber lit and dark, a fight, the draw, and each ending, failing on a page error. `pgrep -fl chrome-headless-shell` shows none afterwards. SPEC 13.4, 13.6
- [ ] 14. **The user's playtest.** Report the bot's numbers; nothing tuned until the user asks.
