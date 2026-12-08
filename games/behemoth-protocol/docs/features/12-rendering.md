# 12. Rendering, HUD, and effects

Part of FEATURES; the index, the tag line, and the rules are in [FEATURES.md](../FEATURES.md).

## Placeholder art and font
`M0` · `initial` · `playtest: n/a` · SPEC §11.1, §11.2
Pixel art generated in code (`render/placeholder.ts`); a modular Behemoth (treads, hull, reactor glow, turret, barrel); a 3×5 pixel font. `ENEMY_ART` maps unit → textures; infantry has one image per soldiers left (`inf_1..4`).


## Text that can't leave its box
`M4` · `7f619b7` (0.6.2) · `playtest: approved` · SPEC §10, §15 "Text fits its box"
User request (Nov 24, 2026): "review every area that text can be dynamically placed in the UI, fix it so that it wraps or is displayed differently so that it doesn't bleed off the edge of the GUI. Can this be wrapped up into a utility for layout?" Every screen string now goes through one helper that fits it to a box before it's drawn. The audit (§1 "Text audit") found 243 distinct problems at 576×324 before (all in the depot and the battle HUD) and none after, at all three resolutions.
- **`render/textLayout.ts`** (pure, no Phaser; `tests/render/textLayout.test.ts`): the font is monospaced (`CHAR_W` 4, `LINE_H` 7), so fitting is counting characters. `charsIn(width, scale)`, `textWidth`, `wrapText` (keeps line breaks, breaks a word longer than a line; moved here from `pixelFont.ts`), `wrapParts` (breaks only between figures: a stat line never splits "burns 8/s 3s"), `clipText` (ends in `..`; the font has no ellipsis), `fitText` (wrap, then clip the last line there's room for), `firstFit` (the longest of several wordings that fits), `fitRow` (a label and a right-aligned value on one line: the value is kept, the label clipped), `tableRows` (columns padded to their widest cell).
- **`render/uiText.ts`**: `uiText(scene, x, y, s, style)` makes the text. With a `width` it wraps; `lines` caps the height and clips the rest; with no width its box runs to the screen's edge and each line is clipped, so nothing made with it can leave the screen. `align` (left/center/right) and `valign` say what `x` and `y` are (so no `setOrigin` afterward), `pitch` sets the line spacing. `updateText(t, s)` refits a new string to the same box (cheap to call every frame with the same string); `below(t, gap)` is the y under a text however many lines it took; `uiRow`/`updateRow` are a label with a value at the right of the same line.
- **Each scene's `text()`** wraps `uiText`; dynamic paragraphs flow with `below` (the map's panels, the event, the summary, the depot's `para` and `figures`).
- **What changed on screen** (576×324):
  - *Depot:* blurbs, stat lines, and the mod line wrap in the panel (the EMP emitter's blurb and seven other blurbs or stat lines ran off the right edge). A button's label and its price or reason share the button: a long reason is said shorter (`SHORT_REASON`: "Salvage", "No actions"), then the label is clipped; lists of install targets always use the short reasons, so a list reads the same down its rows. The lists at the foot of the panel (`choices`: Install, Install on, Install in, Replace with) show what fits above the footer and then "+N more in the For sale list" (they ran over Undo and Roll out, and off the bottom). For sale names are clipped to their column. `CORE_INFO` and the intro text lost their hand-placed line breaks.
  - *Battle HUD:* each weapon row's name gives way to its status; the rows close up from 17 px to as little as 10 (`ROW_MIN`) when a big loadout would run them into the Directive and objective lines, and past that the key hints give up their room (`hintsShown`). The objective's count drops its noun before it would touch the mode's name (`firstFit`). The component readout's names give way to their values; the readout is cut short before it would push kills, salvage, and the exit off the bottom, and the stats block drops where-it's-fought a line at a time when short of room. The message over the field wraps inside the field. The debug readout moved from the right panel (where it ran off the screen and over the stats) to the foot of the battlefield. Salvage "+N" tags stay inside the field.
  - *Title:* the score list's columns size to their contents (a long callsign or a seven-figure score no longer pushes a row out of line, and the header lines up with its columns); the saved run's prompt wraps; the attract caption wraps in the margin left of the score list.
  - *Map, event, summary:* same look, but every line is fitted: the callsign's note, the last battle's lines, an event's title, its options' labels and hints (a row is as tall as its text), the summary's headline, verdict, and columns. The intel panel stops at the screen's foot.
- **Other resolutions:** 640×360 is clean. 480×270 is clean too, but cramped: the depot's panel shrinks to what the screen leaves it (`panel.w`), paragraphs stop at the panel's foot (`panelFoot`), and "Roll out" drops its key.
- **Gotcha:** `uiText` is for text fixed to the screen. Text out on the battlefield (the Extraction label, salvage tags, the train strip's glyphs) is still raw `bitmapText`; so is the terrain preview's readout (a dev tool).
- **Gotcha:** a text's alignment is part of its box. Pass `align`/`valign` to `uiText`; calling `setOrigin` afterward leaves the fit measuring from the wrong edge.
- **Gotcha:** text made with no `width` is clipped, not wrapped (the caller laid it out as that many lines). Anything that can run long needs a `width` and whatever follows it placed with `below`.

## Biome tile sheets
`M3` · `initial` · `playtest: approved` · SPEC §4.6, §11.1
Terrain art moved from placeholder.ts to `render/tileArt.ts`: a tile sheet and a raised-overlay sheet per biome (`tileSheet(biome)`, `clumpSheet(biome)`, keys `tiles_<biome>`, `clumps_<biome>`), drawn from the same recipes with `BIOME_PAL` overrides (snow and snowy pines, cinders and scrub, sand and sandstone, ash and dead trees). Frames for every new material (craters, teeth, wall, bunker, swept mine, girder/plank decks, crops, ice, thin ice with cracks, drift ridges, sawtooth factory roofs, tank pads, rails, dune ridges, wadi beds, derrick pads, wrecks, glass) and overlays `hedge0/1`, `tank0`, `tank_damaged`, `derrick0`, `derrick_damaged`. `TerrainView` picks the sheets by `terrain.recipe.biome` (and since Nov 23, 2026 by look too: §3 "Ground looks"). Scene effects key on `MATERIALS[ev.mat].debris`; `bridgeCollapse` is a collapse plus a big splash; sounds the same way in `audio/cues.ts` (`CueContext.tile` is gone).

## Juice
`M0` · `initial` · `playtest: approved` · SPEC §11.3
Muzzle flash, recoil, screen shake, explosions, scorch/wreck decals, tread marks, dust, damage smoke, hit flash. Infantry die with a puff, no fireball.
- **Gotcha:** Phaser's `cam.shake` intensity scales with camera size × zoom², so always shake via the scene's `shake(ms, gamePx)` helper.

## Salvage pickups
`M3` · `7dfa568` · `playtest: approved` · SPEC §8.1, §15 "Feedback batch (Nov 22, 2026)"
User request: salvage travels from what was destroyed to the Behemoth, to show when it's gathered.
- Sim: every payout goes through `paySalvage(w, x, y, amount, source)` (sim/salvage.ts), which banks it and pushes `salvage {x, y, amount, source: unit | tile | objective}`. `destroyEnemy` pays the unit's salvage; the world banks `Terrain.takeSalvageDrops()` (each razed tile at its center; `takeSalvage()` still sums them, for tests); `objectiveTaken` pays the objective share.
- Render: `SalvageMotes` (render/salvageView.ts, ADD-blended Graphics at depth 6.4): one mote per ~4 salvage (1–8), a short scatter, then homing on the hull's interpolated center at up to 420 units/s; a `+N` tag rises over pickups of 5 or more (objective shares in hot amber). `inFlight()` is held back from the HUD's Salvage line until it lands (`Hud.update(w, dt, pending)`); landing plays `pickup` (a small bright tink; `BattleAudio.pickup`). With the hull gone they drift and fade. The attract mode shows them too.
- **Limits:** objective shares are banked as targets fall, so the battle report's `salvage` includes them (`bonus` is only the node's reward).

## Off-screen threat indicators
`M0` · `initial` · `playtest: approved` · SPEC §7, §10
Arrows at the field edges for off-screen enemies (left/right edges too during the last stand); hidden for concealed units.

## Smooth rendering
`M1` · `initial` · `playtest: approved` · SPEC §11.1
A physical-pixel canvas, integer camera zoom, render interpolation (`render/interp.ts`), trees on whole pixels. Still needs the user's eyes on a real display.
- **Limits:** own-mount weapon angles and a siege tank's extra turret aren't interpolated (only the hull and turrets are); fine unless it shows.

## Schematic HUD
`M1` · `initial` · `playtest: approved` · SPEC §10
Components colored by integrity (`damageLevel`, shared with statusFx), hit flashes, component readout, power gauge, weapon strip.
- **Limits:** the schematic and the depot profile place add-ons by hand per chassis (`ADDON_BOX`, `SLOT_BOX`, `TRAILER_BOX`, the profile's `LAYOUTS` in render/depotProfile/layout.ts); Class I/III will need their own. The power readout shows output (`+10/S`), not net of the drones' drain. Add-ons, the trailer view, and the weapon strip are built at battle start (they only change at depots).
- **Gotcha:** the schematic's boxes, its part names, and the battle sprites are each hull's art now (FEATURES §14 [Hull art by chassis](14-hull-art.md)): the box tables named above are the Class II's `SCHEMATIC` in `render/hulls/class2.ts`, `BehemothView` is its `Class2View` (built on the shared `GunRig`, `Plate`, and `TreadPods`), and its plates and their wear are painted there. A part with no box in its hull's schematic isn't shown.

## Train strip
`M4` · `ee45bf9` · `playtest: approved` · SPEC §T13
**Hidden since Nov 24, 2026** (the user: "hide it for now, i may change my mind, don't remove it"): `TRAIN_STRIP_SHOWN` in render/trainStrip.ts is false, so `Hud` never makes it. Set it true to bring it back; it doesn't know about attack trains (their vehicles would show as more pips after the armored train's).
In an Intercept, a narrow column down the battlefield's edge on the line's narrow side: one pip per vehicle, the front at the top.
- `render/trainStrip.ts` (`TrainStrip`, made by `Hud.update` once `World.train` exists; fixed, depth 99): pips colored by the unit's integrity (green, amber, red; an empty frame for a wreck, blank for one gone), each with its car's `glyph` (`E R G D C H K M T F A B`), engines framed in the HUD's text color and the railway gun in amber; a bracket on the field side over the vehicles in the frame; a cyan notch where the Behemoth's x falls along the train; abandoned cars flash white at 6 Hz until they blow. The pitch fits the train in the field's height (7–12 px a pip, `PIP`; 9 for a normal train's 29, 7 for 36 and 41).
- **Limits:** a gone vehicle's pip is blank but keeps its place; the notch counts vehicles, not distance, so it jumps across a gap in the chain.

## Status visuals
`M1` · `initial` · `playtest: approved` · SPEC §11.3
Per component: sparks/smoke/fire by integrity, charred stubs, barrel heat glow (cosmetic), per-arc plate shake + flash, dents/scorch per armor arc, the reactor glow follows the capacitor.
- `render/statusFx.ts` is Phaser-free and tested: `damageLevel`, `armorStage`, `BarrelHeat`/`heatColor`, `ComponentFx` emitting through the `StatusEmitter` interface that `Effects` implements. Chassis `anchors` place core components in hull space; `componentDestroyed` explodes at the part.
- Placeholder art derives the status textures from the part textures (`makeStatusArt`): `<key>_stub`, `<key>_heat` (white mask tinted by heat, ADD blend), `bh_plate_front/rear`, `bh_wear_front/rear/side` (4-frame sheets). `BehemothView` keeps a `Plate` per arc (flanks = tread pods), `onHit(arc)` and `onFire(slot, weapon, main)`.

## Wrecked treads look broken
`M3` · `aa113ed` · `playtest: approved` · SPEC §11.3, §15 "Wrecked treads (Dec 6)"
The user (Dec 6, 2026): "when treads are wrecked, they should look that way, broken, treads splayed out from the behemoth, some trailing, looking like they broke". A tread set at 0 (the built-in treads, the last stand; or the outboard pods, while the hull drives on) has its pods stripped: the track gone from most of the outer edge, bare road wheels with ground between, a few links hanging at the break, the skirt torn and scorched, the links no longer running. Its thrown track lies beside each pod, under the hull: a run off the rear sprocket trailing back and splaying out from the hull, broken apart along its length, with loose links about it; and an end sprung out sideways off the front idler. Two shapes of each, alternated so the sides and neighbouring pods don't mirror. While the hull still drives (only the outboard set wrecked), the trailing run is dragged along, swinging a little. Then "tone down the wrecked treads a bit": the trailing run about two-thirds as long (to ~50 px behind) and splaying ~7 px out (was ~14), one loose link each (was 3–4), the front end half the size and no loose link, and a third of the pod's outer edge keeps its track (was a fifth). Then "cut length by about 50%": the trailing run ~20 px of track (`THROWN.trail` 28 wide), splaying ~4 px out. Then "don't show the outer tread marks on the ground if they are destroyed": a wrecked set's pods leave no track marks, dust, or wake (`treadRears` skips them; `podWrecked` is shared with the drawing). Then "the busted treads should trail behind the behemoth and spin off the wheels": a set wrecked while the hull drives (the outboard pods; or the built-in set, as the hull slows) **sheds** its track: its links keep running round the wheels while the track comes off the rear sprocket and is left lying on the ground behind, along the way the sprocket went, 1.5 × the pod's length of it with a break partway, and then the pods stand bare (`THROWN.shed {length 1.5, step 3, wander 1.5, breakAt 0.45}`; `BehemothView.shed`, `Pod.shed`, sections of `bh_track_laid` 4×5 at depth 1.5, in the world, so the hull drives away from them). If the hull stops first (immobilized) the rest drops beside the pod: the `trail`/`curl` pieces, shown only then (when less than half was laid) and no longer swinging. Repairing the set resets it.
- Art (render/placeholder.ts): `makeTreadWreck` → `bh_tread_wreck`, `bh_tread_outer_wreck` (one frame each); `makeThrownTrack` → `bh_track_trail_a/_b`, `bh_track_curl_a/_b`, painted by `paintChain` (outlined link bands along polylines, a bar every 4 px; the gaps between runs are the breaks); `THROWN` gives each piece's size and where it meets the pod.
- `BehemothView` (render/compositor.ts): `pods` (each pod's sprite, set, side, and thrown pieces, mirrored by `scaleY` about where they meet the pod for the bottom side); `update` swaps to `<key>_wreck` and shows the thrown track while the set's hp is 0, and only runs the link frames otherwise.
- Practice: `?wear=treads:0` (from the start), `?immobilize=3` (mid-battle, the camera centers it), `?addons=outerTreads&wear=outerTreads:0` (`outerTreads` is a new `?wear` part).

## Damage particles pass
`M2` · `initial` · `playtest: approved` · SPEC §11.3
Denser Behemoth damage particles (black smoke, embers, bigger hit bursts) and damage particles on enemy vehicles. `StatusEmitter` gained `heavySmoke` + `ember`; `EMISSIONS` denser; shared `EmissionTimers`; `UnitFx` + `UNIT_EMISSIONS` for vehicles (the scene skips hidden units and infantry); `Effects.hullHit(x, y, damage)` on `behemothHit`/`trailerHit`.

## Flames and smoke (the flame layer)
`M3` · `dfa7791` · `playtest: approved` · SPEC §11.3 "Fire and smoke", §16 Q39
User request (Nov 23, 2026): the fire effects were horrible (a few square particles); make it look like real fire, with obscuring smoke. All fire is now a simulated **heat field** drawn through a banded color ramp, and smoke is a second one.
- `render/flameField.ts` (no Phaser, tested in `tests/render/flameField.test.ts`): `HeatField` (a `Uint8Array` of heat per game pixel; `add(x, y, r, heat, soft?)` drops a round patch into a pending buffer; `step()` merges it, then in place, top row first, each cell takes a weighted mix of itself and the cells below it (one drawn from a pixel to the side by chance, or by a lean that changes every few steps) less a cooling map of tiling noise that rises a row a step; `scroll(rows)`; `paint(out, ramp)`; `glow(out, cell)`; it tracks the rows that hold heat, so a cold field costs nothing), `FLAME_RAMP` and `rampTable` (heat → a flat color per band). `HEAT_DEFAULTS`: `cool` 2, `coolNoise` 27, `jitter` 0.3.
- `render/flameLayer.ts`: `FlameLayer` owns two fields the width of the field column and the height of the screen (plus a margin), each with a canvas texture re-uploaded only on a step (flames 30 a second, depth 7; smoke 13 a second, its own grey ramp, depth 4.2: over the ground and enemy units, **under the Behemoth and trailer**), and a quarter-scale glow texture (linear filter, ADD, depth 1.95). The images sit in world space and the fields `scroll` by whole pixels as the camera moves, so fire stays on the ground. API in sim coordinates: `spot`, `smoke`, `burst(x, y, r, seconds)` (a fireball that swells, breaks up, and leaves smoke), `spray(x, y, angle, reach, cone, dt)` (the flamethrower's gobs; `STREAM` holds its knobs), `update(dt, cam)` once a frame.
- `render/fireView.ts`: `FireView` feeds it from sim state: each burning tile from fixed **seats** hashed from the tile (`BLAZE` by material, `FUEL`, `WRECK`: seats, licks a second, size, heat), burning units, smoke over every `w.smoke` tile, a 3.5 s smolder where a tile's own fire has just gone out, a `char` decal where fuel lands (a flat burn mark: the blast's `scorch` decal has a dark middle and read as a crater), embers; and the EMP crackle as before.
- `render/effects.ts`: `Effects` takes the layer. `flame` (burning components and vehicles, via `StatusEmitter`), `fireball`, `explosion`, `bigExplosion`, `detonation`, `vent`, `forestBurnt`, `plasmaBurn`, and the heavy laser's strike put their fire on the layer; the `fire` particle emitter is now only small burning fragments thrown out of blasts, and the old `flames` emitter and `flameJet` are gone. Embers rise up the screen.
- Night: `WeatherView` erases a light from the veil for each burning tile on screen (up to 70) and each burning unit, so fire lights the dark.
- Cost: with ~80 tiles burning and 150 smoky, the headless shell (software GL) held 55–60 fps; the fields are ~120k cells each.
- **Gotcha:** each image stays where it was last drawn (`Sheet.paintedAt`) until its next redraw. The fields scroll with the camera every frame but a texture only changes on a step, so moving the image with the camera made the picture jump ahead and snap back at every redraw (the smoke, at 13 steps a second, visibly shook as the hull drove; fixed Nov 23).
- **Gotcha:** heat only enters a field on a step (`add` writes to a pending buffer), so a patch is never drawn as a raw disc, and the texture only changes on a step.
- **Gotcha:** flames rise up the *screen* (the field knows nothing of the sim's axes); `FlameLayer.at` is the only place sim coordinates turn into field ones.
- **Gotcha:** `Effects` methods that take sim coordinates must call the layer before they convert `x, y` to view coordinates (`detonation`'s delayed blasts convert back).
- **Limits:** no wind (flames and smoke don't lean with a storm); the smoke the sim counts is per tile while the drawn smoke rolls up the screen about a tile past it; fire doesn't crackle; the title's attract mode shares all of it.

## EMP pulse on the ground
`M4` · `72d36fb` · `playtest: approved` · SPEC §6 "EMP emitter", §15 "Heavy refits"
User request (Nov 24, 2026): "emp ground effect visual should be more noticable" (it was one thin ring and a faint flash, gone in 0.4 s). Now: a cyan wash floods the whole reach on the ground, under the units, and fades over 0.8 s; a thick white wavefront rolls out with two echoes behind it; ten forks of lightning crawl out along the ground; sparks jump along the front as it passes; and the edge of its reach is left as a broken glowing ring for most of a second, so where it got to is plain. The camera shake is 160 ms at 2 px (was 120 at 1).
- `Effects.empRing` (render/effects.ts) and `EMP_FX` beside it (`sweep` 420 ms, `linger` 800 ms, `forks` 10, `groundDepth` 2.2: over decals and plasma pools, under units). Additive blending; the pulse itself (reach, stun, mines) is unchanged.
- Checked headless in a staged battle (the effect fired from the page at 150 ms and 520 ms).
- **Limits:** the wash is drawn over terrain as a flat disc (it doesn't stop at walls). Not looked at by night or in a storm.

## Mouse cursor outside battle
`M2` · `initial` · `playtest: n/a`
The cursor shows on the title and depot screens.

---
