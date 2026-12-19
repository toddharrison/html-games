// The strips' pictures painted (SPEC 12.7; the `Pictures` seam of ui/screen.ts): the bearer as `bearerOf` has them,
// not lit (the hireling knows their own body and hands in the dark, by feel); and each of the party's faces as
// `createFaces` has it, lit by the light library's `lightSprite` with the very lights the view handed the layer this
// frame (their colour, flicker, and side), the sim's field on the member's tile, and the face's own shape
// (`faceRelief`), looking out at the hireling. A face is as that person is now, in the hireling's sight or out of it:
// lit every frame by the light falling on them that moment, round a corner or never yet seen alike; in the dark only
// the eyes' glint shows. Each open eye carries a catchlight, faked: one pixel on the side of the strongest light
// falling straight on them (by the light's reach as the field has it: in range, in its beam, and in sight of their
// tile), in its colour, as bright as its light on them. Worked out per turn (`changed`): what each shows and its
// shape; per frame: its pixels and their light.

import { canSee, falloff, inBeam } from '@html-games/light';
import { type LayerLight, lightSprite, type ShareCache, type SpriteLighting } from '@html-games/light/webgl';
import { EXPOSURE, FACE_LIGHT, SEE } from '../content/light.ts';
import { type Bearer, drawBearer, show } from '../render/bearer.ts';
import { catchlights, type Face, FACE_ART, facePixels, faceRelief } from '../render/faces.ts';
import type { View } from '../render/view.ts';
import type { GameState } from '../sim/state.ts';
import type { Pictures } from './screen.ts';
import { bearerOf, createFaces } from './strips.ts';

/** A face's catchlight: the side of the eye it is on, and its colour on the screen. */
type Catchlight = { side: -1 | 0 | 1; rgb: [number, number, number] } | null;

/**
 * The catchlight from the strongest light falling straight on someone at tile (`x`, `y`) facing (`fx`, `fy`) (a unit
 * way): a light that reaches the tile as the field's direct light does (within its radius, its beam, and in sight),
 * not behind them, the tile lit; its side in the picture (1 its right, the thing's left) and its colour on the screen
 * at that light's strength. Null when none does.
 */
function catchlightOf(lit: SpriteLighting, x: number, y: number, fx: number, fy: number): Catchlight {
  const { grid, field, lights } = lit;
  if (x < 0 || y < 0 || x >= grid.w || y >= grid.h || field.total[y * grid.w + x]! < SEE) return null;
  let best: { l: LayerLight; on: number } | null = null;
  for (const l of lights) {
    if (l.soft || l.power <= 0 || l.radius <= 0) continue;
    const src = { x: Math.floor(l.x), y: Math.floor(l.y), power: l.power, radius: l.radius, ...(l.beam ? { beam: l.beam } : {}) };
    const on = falloff(src, (x - src.x) ** 2 + (y - src.y) ** 2) * (l.flicker ?? 1);
    if (on <= 0 || (best && on <= best.on) || !inBeam(src, x, y) || (l.x - x - 0.5) * fx + (l.y - y - 0.5) * fy < 0) continue;
    if (canSee(grid, src.x, src.y, x, y)) best = { l, on };
  }
  if (!best) return null;
  const [vx, vy] = [best.l.x - x - 0.5, best.l.y - y - 0.5];
  const flat = Math.hypot(vx, vy);
  const across = flat < 1e-3 ? 0 : (vx * fy - vy * fx) / flat;
  // As bright as its light on them, up to the screen's white in its strongest channel: its hue kept, never washed out.
  const top = Math.max(...best.l.color);
  const v = Math.min(1, (best.on * FACE_LIGHT.catchlight.strength * top) / EXPOSURE);
  return {
    side: across > FACE_LIGHT.catchlight.side ? 1 : across < -FACE_LIGHT.catchlight.side ? -1 : 0,
    rgb: best.l.color.map((c) => Math.round(255 * ((c / top) * v) ** (1 / 2.2))) as [number, number, number],
  };
}

/**
 * One face's pixels at `now` (the frame's time, ms), lit as the page lights them (RGBA, `FACE_ART` in size): the light
 * library's `lightSprite` with `world` (what the page hands it this frame) and the face's own shape (`relief`), standing
 * at the middle of tile (`at.x`, `at.y`) facing (`at.dx`, `at.dy`) (any length), then the catchlight over each open
 * eye. In the dark the library draws it black but the eyes' glint. For a face in no game state, as for the page's own.
 */
export function lightFace(f: Face, relief: ReturnType<typeof faceRelief>, now: number, calm: boolean, at: { x: number; y: number; dx: number; dy: number }, world: SpriteLighting): Uint8ClampedArray {
  const sprite = { ...FACE_ART, rgba: facePixels(f, now, calm), ...relief };
  const out = lightSprite(sprite, { x: at.x + 0.5, y: at.y + 0.5, z: f.down ? FACE_LIGHT.down : FACE_LIGHT.z, facing: { dx: at.dx, dy: at.dy } }, world);
  // The catchlight over the lit eye, never darker than it was.
  const m = Math.hypot(at.dx, at.dy) || 1;
  const glint = catchlightOf(world, at.x, at.y, at.dx / m, at.dy / m);
  if (glint) for (const p of catchlights(f, now, calm, glint.side)) for (let c = 0; c < 3; c++) out[p * 4 + c] = Math.max(out[p * 4 + c]!, glint.rgb[c]!);
  return out;
}

/**
 * The pictures for `s`, lit by what `view` last worked out and drew. `litFace` is a face's pixels at `now` (the frame's
 * time, ms), lit, as painted (RGBA, `FACE_ART` in size).
 */
export function createPictures(s: GameState, view: Pick<View, 'lightNow' | 'frameLights'>): Pictures & { litFace(member: number, now: number, calm: boolean): Uint8ClampedArray } {
  const strip = createFaces(s);
  const cache: ShareCache = new Map();
  let bearer: Bearer = bearerOf(s);
  let faces: Face[] = [];
  let relief: ReturnType<typeof faceRelief>[] = [];

  const changed = () => {
    strip.turned(view.lightNow().field);
    bearer = bearerOf(s);
    faces = strip.faces();
    relief = faces.map(faceRelief);
  };
  changed();

  /**
   * Member `i`'s face at `now`, lit as they stand this frame, facing the hireling (their own way if on one tile): the
   * library draws it black but the eyes' glint where the sim's field calls their tile dark.
   */
  const litFace = (i: number, now: number, calm: boolean) => {
    const f = faces[i]!;
    const b = s.bodies[f.id]!;
    const me = s.bodies[s.hireling.body]!;
    const [dx, dy] = me.x !== b.x || me.y !== b.y ? [me.x - b.x, me.y - b.y] : [b.fx, b.fy];
    const { grid, lights } = view.frameLights();
    return lightFace(f, relief[i]!, now, calm, { x: b.x, y: b.y, dx, dy }, { grid, field: view.lightNow().field, lights, see: SEE, exposure: EXPOSURE, glint: FACE_LIGHT.glint, cache });
  };

  return {
    changed,
    bearer(g, now, calm) {
      drawBearer(g, bearer, now, calm);
    },
    face(g, member, now, calm) {
      show(g, { ...FACE_ART, rgba: litFace(member, now, calm) });
    },
    litFace,
  };
}
