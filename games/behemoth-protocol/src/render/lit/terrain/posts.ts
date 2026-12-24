import { PAL } from '../../palette';
import type { LitFamily } from '../family';
import { HEIGHTS } from '../heights';
import { rgbaOf, type LitPicture } from '../picture';

/**
 * Street lamps as lit pictures (SPEC §11.5 "The lights" *Streetlights*; where they stand and how
 * they fall: render/light/streetLamps.ts), seen from straight above: a thin pole at the roadside, an arm
 * from its top out over the road, and the lamp head at the arm's end, with open air under the arm
 * and the head (`LitPicture.under`), so by day a low sun throws the pole's and the arm's long thin
 * shadow and lights the road under the head. No old picture stands behind them: they are a sheet of
 * their own, `LIT_POSTS`, which the light pilot makes as it makes the rocks'.
 *
 * Every frame is `SIZE` square with the post's foot at its middle pixel (`FOOT`), so the view puts
 * any of them at the foot alone. A picture lit once is never turned or flipped, so each way a post
 * faces (its arm reaching up, right, down, or left on screen) and each way a felled one lies is a
 * picture of its own. Upright: working (`whole`, painted steel); the wasteland's worn and rusted
 * (`worn`, its lamp still on it: the dead ones and the few still alight; `bent`, its arm bent down
 * and twisted; `headless`, its lamp gone). Felled: lying flat from the foot one of four ways, its
 * arm out to one side, in its finish (`whole`, `worn`, `headless`). The head shows no light of its
 * own by night, as a vehicle's headlamps show none in theirs: the light is the light layer's.
 */

export const LIT_POSTS = 'lit_posts';

/** A way on screen: an upright post's arm, or the way a felled one lies and its arm then points. */
export type Face = 'n' | 'e' | 's' | 'w';
export const FACES: readonly Face[] = ['n', 'e', 's', 'w'];
/** How a post looks standing: working, or the wasteland's worn ones. */
export type PostLook = 'whole' | 'worn' | 'bent' | 'headless';
export const POST_LOOKS: readonly PostLook[] = ['whole', 'worn', 'bent', 'headless'];

/** Game pixels from the post's foot to the middle of its lamp head, along the arm. */
export const POST_REACH = 6;
/** Every frame's side, and its foot's pixel (column and row) in it. */
export const SIZE = 19;
export const FOOT = 9;

const H = HEIGHTS.post;
/** A way on screen as a step (x right, y down), and the way a quarter turn clockwise from it. */
export const VEC: Readonly<Record<Face, readonly [number, number]>> = { n: [0, -1], e: [1, 0], s: [0, 1], w: [-1, 0] };
export const CW: Readonly<Record<Face, Face>> = { n: 'e', e: 's', s: 'w', w: 'n' };

/** A felled post's finish: as it stood, but a bent one lies as any worn one. */
const finishOf = (look: PostLook): 'whole' | 'worn' | 'headless' => (look === 'bent' ? 'worn' : look);

/** An upright post's frame on `LIT_POSTS`. */
export const uprightFrame = (look: PostLook, face: Face): string => `${look}.${face}`;
/** A felled post's frame: lying `fell` from its foot, its arm pointing `arm` (across the way it lies). */
export const fallenFrame = (look: PostLook, fell: Face, arm: Face): string => `${finishOf(look)}.down.${fell}${arm}`;

/** The colours of a finish: the pole and arm, a fleck on the arm, the head, a fleck on the head. */
const TONES = {
  whole: { pole: PAL.girder, fleck: PAL.girder, head: PAL.girderHi, mark: PAL.girderHi },
  worn: { pole: PAL.rust, fleck: PAL.rustHi, head: PAL.wreck, mark: PAL.wreckDark },
} as const;

/**
 * A picture drawn in the post's own frame: `u` pixels along `along` from the foot, `v` along
 * `side`. `put` paints a pixel at its height, with open air under it up to `under` (0: none).
 */
function drawn(along: Face, side: Face, draw: (put: (u: number, v: number, color: string, z: number, under?: number) => void) => void): LitPicture {
  const rgba = new Uint8ClampedArray(SIZE * SIZE * 4);
  const height = new Float32Array(SIZE * SIZE);
  const under = new Float32Array(SIZE * SIZE);
  const [ax, ay] = VEC[along];
  const [sx, sy] = VEC[side];
  draw((u, v, color, z, air = 0) => {
    const i = (FOOT + u * ay + v * sy) * SIZE + FOOT + u * ax + v * sx;
    rgba.set(rgbaOf(color), i * 4);
    height[i] = z;
    under[i] = air;
  });
  return { w: SIZE, h: SIZE, rgba, height, under };
}

/** Standing, its arm reaching `face`: the pole, the arm from its top, the head at its end (or the bent or broken end). */
function upright(look: PostLook, face: Face): LitPicture {
  const t = look === 'whole' ? TONES.whole : TONES.worn;
  return drawn(face, CW[face], (put) => {
    put(0, 0, t.pole, H.top);
    if (look === 'bent') {
      // Bent down partway out and twisted aside: the arm sags to its end, the head hangs low and askew.
      for (let u = 1; u <= 3; u++) put(u, 0, u === 2 ? t.fleck : t.pole, H.arm - (u - 1) * 0.5, H.arm - (u - 1) * 0.5 - 1);
      put(4, 1, t.pole, (H.arm + H.bent) / 2, (H.arm + H.bent) / 2 - 1);
      for (const [u, v] of [[5, 1], [6, 1], [5, 2], [6, 2]] as const) put(u, v, u === 6 && v === 2 ? t.mark : t.head, H.bent, H.bent - 1.2);
      return;
    }
    for (let u = 1; u <= 4; u++) put(u, 0, u === 2 ? t.fleck : t.pole, H.arm, H.arm - 1);
    if (look === 'headless') {
      // Its lamp gone: the arm's torn end.
      put(4, 0, PAL.wreckDark, H.arm - 0.3, H.arm - 1.3);
      return;
    }
    for (let u = 5; u <= 7; u++) for (let v = -1; v <= 1; v++) put(u, v, u === 7 && v === 1 ? t.mark : t.head, H.head, H.headUnder);
  });
}

/** Felled: lying `fell` from the stump of its foot, the arm at its end pointing `arm`, the head (if it has one) at the arm's end. */
function fallen(finish: 'whole' | 'worn' | 'headless', fell: Face, arm: Face): LitPicture {
  const t = finish === 'whole' ? TONES.whole : TONES.worn;
  return drawn(fell, arm, (put) => {
    put(0, 0, t.pole, H.stump);
    for (let u = 1; u <= 8; u++) put(u, 0, u === 3 ? t.fleck : t.pole, H.lying);
    for (let v = 1; v <= 4; v++) put(8, v, t.pole, H.lying);
    if (finish === 'headless') {
      put(8, 4, PAL.wreckDark, H.lying);
      return;
    }
    for (let u = 7; u <= 9; u++) for (let v = 5; v <= 7; v++) put(u, v, u === 9 && v === 7 ? t.mark : t.head, H.lyingHead);
  });
}

/** Every frame on `LIT_POSTS`, by name. */
function frames(): Map<string, LitPicture> {
  const out = new Map<string, LitPicture>();
  for (const look of POST_LOOKS) for (const face of FACES) out.set(uprightFrame(look, face), upright(look, face));
  for (const finish of ['whole', 'worn', 'headless'] as const) {
    for (const fell of FACES) for (const arm of [CW[fell], CW[CW[CW[fell]]]]) out.set(fallenFrame(finish, fell, arm), fallen(finish, fell, arm));
  }
  return out;
}

export const FAMILY: LitFamily = {
  id: 'posts',
  title: 'Street lamps',
  pictures: () => [[LIT_POSTS, frames()]],
  pending: [],
  exempt: {},
};
