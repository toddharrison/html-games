import { behemothPictures } from './behemoth';
import { enemyPictures } from './enemies';
import type { LitPicture } from './picture';
import { terrainPictures } from './terrain';

/**
 * The lit pictures (SPEC §11.5): the second set of pictures, each a colour and a height with no
 * light drawn into it, for a sample of the game (the stock Class II, four enemy kinds, the temperate
 * ground's woods, rock, and two buildings). Each is held under the texture key, and on a sheet the
 * frame name, of the old picture it replaces, at the same size and pivot, so a view asks for it by
 * the name it already uses (all but `LIT_ROCKS`, the outcrop's stones, which the old sheet has too
 * few frames for). The light pilot (render/light/pilot.ts, behind `?light`) puts them in
 * place of the old pictures and lights them. docs/features/12-rendering.md "Lit pictures" says how to add one.
 */

export type { LitPicture } from './picture';
export { LIT_ROCKS, LIT_SHEETS, LIT_TERRAIN } from './terrain';

/**
 * The keys that are wear laid over the part they belong to. A dent in one stands lower than the part
 * under it, so where it lies on its part its height is the one kept, not the taller (render/light/heights.ts `place`).
 */
export const LIT_OVERLAYS: ReadonlySet<string> = new Set(['bh_wear_frontLeft', 'bh_wear_frontRight', 'bh_wear_rear', 'bh_wear_side']);

/** The frame name a texture's own picture is held under, as Phaser names a texture's whole image. */
export const BASE_FRAME = '__BASE';

/** A key and what it holds: one picture, a sheet of numbered frames (`0`, `1`, …), or named frames. */
export type Entry = readonly [key: string, pictures: LitPicture | readonly LitPicture[] | ReadonlyMap<string, LitPicture>];

/** Every lit picture: by texture key, then by frame name (`BASE_FRAME` for a texture that is one picture). */
export type LitSet = ReadonlyMap<string, ReadonlyMap<string, LitPicture>>;

/** Makes the whole set afresh (the same bytes every time). */
export function makeLitSet(): LitSet {
  const set = new Map<string, ReadonlyMap<string, LitPicture>>();
  for (const [key, pictures] of [...behemothPictures(), ...enemyPictures(), ...terrainPictures()]) {
    if (set.has(key)) throw new Error(`two lit entries for ${key}`);
    set.set(key, pictures instanceof Map ? pictures : Array.isArray(pictures) ? new Map(pictures.map((pic, i) => [String(i), pic])) : new Map([[BASE_FRAME, pictures as LitPicture]]));
  }
  return set;
}

let made: LitSet | null = null;
const set = () => (made ??= makeLitSet());

/** The lit picture for a texture key (and frame, on a sheet), or undefined if that picture hasn't been redrawn. */
export function litPicture(key: string, frame: string | number = BASE_FRAME): LitPicture | undefined {
  return set().get(key)?.get(String(frame));
}

/** Every texture key the set holds a picture for. */
export function litKeys(): readonly string[] {
  return [...set().keys()];
}
