/**
 * What has no lit picture on purpose and belongs to no family (SPEC §11.5 "What light must never
 * do", "The lights"): what is drawn over the light, what is itself a light, what is outside the
 * battle, and flat marks with no light painted in them. A family's own exemptions are in its
 * `exempt` (render/lit/family.ts). The proof (tests/render/litProof.test.ts) reads both, and fails
 * on a reason left empty and on a pattern that names nothing.
 */

const OVER = 'drawn over the light, never lit by it';
const ROUND = `a round in flight: ${OVER}`;
const MARK = `a warning or a mark for the player: ${OVER}`;

/** Pictures with no lit one (patterns as `matches` reads them, render/lit/family.ts), each with why it is left as it is. */
export const EXEMPT: Readonly<Record<string, string>> = {
  // Outside the battle.
  'mapicons_*': 'the sector map’s icons: outside the battle',
  padCursor: 'the pad’s cursor on the depot’s screens: outside the battle',
  // Effects.
  px: `a white mote the effects tint (sparks, debris, trails): ${OVER}`,
  px2: `a mote: ${OVER}`,
  px3: `a mote: ${OVER}`,
  puff: `smoke and dust: ${OVER}`,
  flash: 'a muzzle flash: a glow, and under the light a light of its own',
  glint: `the glint at a muzzle that is taking aim: ${MARK}`,
  'plasma_pool*': 'burning plasma on the ground: it glows of itself',
  // Rounds.
  shell: ROUND,
  eshell: ROUND,
  plasma: ROUND,
  bullet: ROUND,
  rifleRound: ROUND,
  missile: ROUND,
  rocket: ROUND,
  ballistic: ROUND,
  heavyRocket: ROUND,
  bfr: ROUND,
  canister: ROUND,
  swarmMissile: ROUND,
  emissile: ROUND,
  // Marks.
  lock: MARK,
  threat: MARK,
  reticle: MARK,
  // Flat stains on the ground: one dark tone laid thin, no lit side, no rim. They lie flat under the light, as they should.
  char: 'a burn mark on the ground: a flat stain with no light painted in it',
  scorch: 'a blast’s mark on the ground: a flat stain with no light painted in it',
  trackmark: 'a tread’s mark on the ground: a flat stain with no light painted in it',
  'oil_spill*': 'an oil slick: flat and black, its sheen flecks scattered with no lit side',
  // The terrain sheets.
  'tiles#clear': 'see-through: the painted ground shows',
};

/**
 * What makes a texture other than the boot's painters (render/painter.ts, render/oldPictures/
 * placeholder.ts, a hull's `textures`) and the terrain sheets (render/oldPictures/tileArt.ts
 * `lookSheets`), named by hand: each file under src/ that does, what it makes, and who handles it
 * under the light or why nothing need. The proof fails when a file that makes a texture is not here
 * (or is here and makes none).
 */
export const MADE_ELSEWHERE: Readonly<Record<string, { readonly makes: string; readonly why: string }>> = {
  'render/views/terrainView.ts': {
    makes: '`ground_<chunk>`: the open ground, painted a chunk at a time while a battle runs',
    why: 'the ground painter’s own (render/views/ground.ts): its colours and its heights under the light are made there, not as a lit picture',
  },
  'render/effects/flameLayer.ts': {
    makes: '`flame_field`, `hot_flame_field`, `smoke_field`, `flame_glow`, `smoke_shade`: fire, smoke, and the shade under smoke',
    why: 'effects, over the light or lit as flat (render/light/order.ts): fire is a light of its own (render/light/fires.ts), the smoke is lit as flat, and its shade is black laid under it',
  },
  'render/views/railView.ts': {
    makes: '`rail_wake`, `rail_flash0`, `rail_flash1`: a rail slug’s wake and its muzzle flash',
    why: 'effects',
  },
  'render/effects/weatherView.ts': {
    makes: 'the night’s veil and the round light that cuts a hole in it',
    why: 'the weather, drawn over the light',
  },
  'render/oldPictures/mapArt.ts': {
    makes: 'the sector map’s ground (its icons are made at boot and are in `EXEMPT`)',
    why: 'outside the battle',
  },
  'render/text/pixelFont.ts': {
    makes: '`font_pixel`: the font',
    why: 'letters, over the light and outside the battle',
  },
  'render/light/lightSwitch.ts': {
    makes: '`<key>~outside`: a copy of each boot texture the lit pictures take, its size and frames, for the screens outside the battle',
    why: 'outside the battle (the service record draws them)',
  },
  'render/light/pilot.ts': {
    makes: '`light_picture` (the light itself), `lit_rocks` and `lit_posts` (the rock family’s and the lamp posts’ own sheets), a look’s own sheets, and every boot texture a lit picture is named for (made blank in `unmade`, at the boot, before it copies them for the screens outside the battle: the proof lists them with the boot’s)',
    why: 'the light’s own: it fills each with its lit picture, or the same lit once',
  },
  'startup/warm.ts': {
    makes: '`~warm0`…`~warm15`: blank one-pixel textures, one for each texture unit, for linking the shader programs under the start-up screen',
    why: 'removed before the boot draws its pictures; never drawn in a battle',
  },
};
