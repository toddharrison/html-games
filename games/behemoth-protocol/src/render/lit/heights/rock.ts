/**
 * Rock: how tall each part stands, in game pixels above the ground. Each group here joins the one
 * `HEIGHTS` (render/lit/heights.ts).
 */

export const rock = {
  /** A block's foot, where its sides come down to. */
  foot: 1.5,
  /** The top of the small block lying over the others where they meet, where a rock has one, the least and the most. */
  main: [4.2, 4.6],
  /** The tops of the blocks a rock is built of. */
  under: [3.2, 4.2],
  /** How steeply a block's sides rise from its foot, the gentlest and the steepest (rise per pixel). */
  slope: [0.5, 0.9],
  /** How steeply a block's top faces fall away (from their ridge, where a top has two). */
  tilt: 0.1,
  /** How deep a seam, a crack, or the swirl is cut. */
  seam: 0.3,
  /** A chunk of a blown rock's rubble: the least and the most its peak stands. */
  chunk: [0.8, 1.6],
  /** How far a chunk's sides fall a pixel out from its peak. */
  chunkSlope: 0.45,
  /**
   * The heights a boulder is drawn at, lowest first (render/lit/terrain/rock.ts `rockLevel`): each the
   * same boulder as the middle one, its every face raised from the ground `rise` times as steeply
   * and its foot (the step its outline stands up from the ground) at `foot`. Its top is
   * `foot + rise × (main[1] − foot)`: about 2.3, 3.4, 4.6 (the boulders as they were first drawn),
   * 6.2, 8.3, and 11.
   */
  levels: [
    { foot: 0.9, rise: 0.45 },
    { foot: 1.2, rise: 0.72 },
    { foot: 1.5, rise: 1 },
    { foot: 1.9, rise: 1.38 },
    { foot: 2.5, rise: 1.87 },
    { foot: 3.2, rise: 2.52 },
  ],
  /** The heights the stone's beds lie at: a ledge is drawn along a boulder's sides wherever they cross one, so a taller rock shows more of them. */
  ledges: [5.2, 7.2, 9.2],
  /**
   * How a mass of rock's height is worked out from its tiles (render/views/rockHeights.ts), in
   * levels of `levels` (0 the lowest, 5 the tallest), then drawn at the nearest. **A mass's
   * stature:** the country is cut into cells round seeded points `spread` tiles apart, each low
   * (`lowShare` of them, at `low`), tall (`tallShare`, at `tall`), or middling (at `stature`).
   * **Walls:** where the rock against the field's edge stands out from it more than `thin` rows on
   * average over the columns within `along` (fully at `thick`), it stands up to `wall` taller.
   * **To its middle:** `layer` higher for each tile in from its edge, up to `reach` tiles.
   * **Rough:** each tile its own seeded roughness over a span of `rough`, and a craggy field over
   * it of `crag` (`cragSpread` tiles between its points); a height past either end of the range is
   * folded back inside it. **A low mass and a small outcrop** (`outcrop` tiles or fewer of a mass
   * within `reach`) no taller than `lowMost`. Worked over 600 battlefields (`behemoth-rocks/table.mjs` in the
   * build's notes): inside masses of a dozen tiles or more 72% of the neighbours differ, 30% by two
   * heights or more; of the masses free of the field's edges with five tiles or more, by the mean
   * of their tiles, about one in five low, three in five middling, and one in seven tall; small
   * outcrops at 2.3 to 4.6; the middle tile of the rock off a pass at 4.6.
   */
  mass: { reach: 3, spread: 8, low: 0.7, stature: 1.9, tall: 4.2, lowShare: 0.2, tallShare: 0.2, layer: 0.3, rough: 3.9, crag: 1.2, cragSpread: 2, wall: 2.2, thin: 2, thick: 3.5, along: 6, outcrop: 4, lowMost: 2.4 },
  /**
   * A step between two tiles of rock (render/lit/terrain/rock.ts `rockSteps`): where one stands
   * `least` heights or more over the one beside it, the lower tile has a band along that side: a
   * face standing at the side, at the taller height's foot and `stand` of the way from there to its
   * top, falling `fall` a pixel in from the side to a cleft at its foot cut a seam below the lower
   * height's foot.
   */
  step: { least: 2, stand: 0.5, fall: 1 },
} as const;
