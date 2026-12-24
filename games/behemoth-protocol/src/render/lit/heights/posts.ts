/**
 * Street lamps (render/lit/terrain/posts.ts): how tall each part stands, in game pixels. A post is
 * about a two-storey house's eaves or a little over (a house's eaves are 8, render/lit/heights/
 * buildings.ts): its pole up to `top`, the arm out from its top over the road, `arm` at its top
 * and a pixel thick, with open air under it; the lamp head at the arm's end, its housing at `head`
 * and its underside at `headUnder`, open air under that too. The lamp's light hangs at `light`,
 * just under the head's underside (render/light/streetLamps.ts `StreetLamp.z`). A bent arm droops to
 * `bent` at its end. Felled, a post lies on the ground: its pole `lying`, its head `lyingHead`, the
 * stump of its foot `stump`. Each group here joins the one `HEIGHTS` (render/lit/heights.ts).
 */
export const post = {
  top: 10,
  arm: 10,
  head: 10.4,
  headUnder: 9,
  light: 8.7,
  bent: 7,
  lying: 1,
  lyingHead: 1.4,
  stump: 1.5,
} as const;
