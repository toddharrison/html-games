import { PURSUIT } from '../../content/tuning';

/**
 * The Monolith's prow (SPEC §4.4, §11.1): its geometry, which its view and its lit pictures
 * (render/lit/monolith.ts) are drawn to. One enormous tank seen from above, front up (it's only
 * ever at the frame's foot, so it's drawn in screen terms and never turned): two great treads, one down each edge of the field, and between them its hull:
 * a bow of ram teeth, a bumper, and a glacis with gun ports, two bay mouths, and running lamps; behind that a crest,
 * then a deck of heavy plates with closed bay doors and gun cupolas, all in the enemy's rust gone
 * dark. The hull is one texture, centered on the field; a tread is its own (`mono_tread`, the left
 * one; the right is it flipped), because the field's width changes with the resolution and the
 * treads stand at its edges. The treads' moving links and the lamps are `MonolithView`'s.
 */

/** The prow's geometry (texture pixels; y 0 is the tips of its teeth, and grows toward its rear). */
export const MONO = {
  /** The hull: wider than the widest field (640: 384 px) with room for a shake either side; centered on the field. */
  w: 448,
  /** From its teeth back: past the foot of the tallest frame wherever the prow stands in it. */
  h: 400,
  /** The ram teeth (and the treads' fronts) stand this far ahead of the sim's prow line: over a caught hull they bite into its rear. */
  teeth: 5,
  /**
   * A tread, at an edge of the field: `w` of it shows (the `outer` guard at the field's edge, the
   * links' run, the `inner` guard against the hull), and its texture carries `margin` more outside
   * the field for a shake. `link` is a link's pitch: the moving links' texture repeats every that
   * many pixels. `front` is where the links' run starts, behind the rounded front they wrap over.
   */
  tread: { w: 48, margin: 24, outer: 2, inner: 4, link: 8, front: 4 },
};

/** The width of a tread's run of links, between its guards. */
export const TREAD_RUN = MONO.tread.w - MONO.tread.outer - MONO.tread.inner;

/** The prow line's texture y: the teeth stand ahead of it. */
const LINE = MONO.teeth;
/** The hull's middle across its texture: what stands on it is placed from here, to stay between the treads. */
const MID = MONO.w / 2;

/** Half the hull that shows between the treads on a field `fieldW` wide. */
export const hullHalf = (fieldW: number): number => fieldW / 2 - MONO.tread.w;

/** The running lamps across the glacis, as offsets from the hull's middle (the outer ones are under the treads on a narrow field). */
const LAMP_AT = [0, 48, -48, 96, -96, 136, -136];

/**
 * The two bay mouths in the bow, where the sim rolls its units out (`PURSUIT.bays.offset` either
 * side of the hull's middle): each `w` wide, from the bumper's lip back to `h`. Their shut doors
 * are in the hull's texture; `mono_bay` is a mouth standing open, laid over one by the view.
 */
export const MONO_BAY = { w: 26, h: 31, at: [-PURSUIT.bays.offset, PURSUIT.bays.offset] as const };

/** The running lamps on the glacis (texture pixels, the top-left of each 2×2 lamp), for the view to light. */
export const MONO_LAMPS: readonly { x: number; y: number }[] = LAMP_AT.map((dx) => ({ x: MID + dx - 1, y: LINE + 12 }));

/** The lamps that show between the treads on a field `fieldW` wide (a lamp under a tread isn't lit). */
export function lampsShown(fieldW: number): readonly { x: number; y: number }[] {
  const half = hullHalf(fieldW);
  return MONO_LAMPS.filter((l) => Math.abs(l.x + 1 - MID) <= half - 4);
}
