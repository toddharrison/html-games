import type { BiomeId } from '../../content/biomes';
import type { ChassisId } from '../../content/chassis';
import { lookPalette, type Look } from '../looks';
import { FAMILIES } from './families';
import { BASE_FRAME, type HullLamps, type OwnSheet } from './family';
import type { LitPicture } from './picture';

/**
 * The lit pictures (SPEC §11.5): the second set of pictures, each a colour and a height with no
 * light drawn into it, made by families (render/lit/families.ts), each one kind of thing a battle
 * draws. Each picture is held under a texture key, and on a sheet a frame name, at the size and
 * pivot the view that draws it asks for (all but `LIT_ROCKS`, the outcrop's boulders in every biome
 * and look, which the terrain sheet has too few frames for, and `LIT_POSTS`, the street lamps, which
 * are sheets of their own). The light pilot (render/light/pilot.ts, at every quality,
 * `?quality=full|low|off`) makes their textures and lights them (at off, the same lit once).
 *
 * **"The old art"** (the old picture, sheet, frame) in this folder's comments is the set of pictures
 * painted in code that these were drawn from, shape, size, pivot, and seed; it was deleted with the
 * switch between the two (light stage 3, section 12) and is in git at 534193b.
 * docs/features/12-lit-pictures.md "Lit pictures" says how to add one.
 *
 * Two kinds of key. A **boot key** is a texture the game makes once at boot (`bh_hull`, `lt_body`):
 * `litPicture`, `makeLitSet`. A **terrain sheet** is made for a biome in a look when a battle first
 * needs it (`tiles_<biome>_<look>`, `clumps_<biome>_<look>`): `litSheet`.
 */

export { BASE_FRAME, type Entry, type LitFamily, type OwnSheet } from './family';
export type { LitPicture } from './picture';
export { LIT_ROCKS, MIDDLE, OUTCROP, rockChoice, rockFrame, rocksFor, rockSheet, stepSheet, stepsFor } from './terrain/rock';
export { LIT_POSTS } from './terrain/posts';

/** Every lit picture under a boot key: by texture key, then by frame name (`BASE_FRAME` for a texture that is one picture). */
export type LitSet = ReadonlyMap<string, ReadonlyMap<string, LitPicture>>;

/** The lit frames of one biome and look's two terrain sheets, by the sheets' frame names (render/views/tileFrames.ts). */
export interface LitSheet {
  readonly tiles: ReadonlyMap<string, LitPicture>;
  readonly clumps: ReadonlyMap<string, LitPicture>;
}

/** Makes every picture under a boot key afresh (the same bytes every time). */
export function makeLitSet(): LitSet {
  const set = new Map<string, ReadonlyMap<string, LitPicture>>();
  for (const family of FAMILIES) {
    for (const [key, pictures] of family.pictures?.() ?? []) {
      if (set.has(key)) throw new Error(`two lit entries for ${key} (the second is ${family.id}'s)`);
      set.set(key, pictures instanceof Map ? pictures : Array.isArray(pictures) ? new Map(pictures.map((pic, i) => [String(i), pic])) : new Map([[BASE_FRAME, pictures as LitPicture]]));
    }
  }
  return set;
}

let made: LitSet | null = null;
const set = () => (made ??= makeLitSet());

/** The lit picture for a boot texture key (and frame, on a sheet), or undefined if that picture hasn't been redrawn. */
export function litPicture(key: string, frame: string | number = BASE_FRAME): LitPicture | undefined {
  return set().get(key)?.get(String(frame));
}

/** Every boot texture key the set holds a picture for. */
export function litKeys(): readonly string[] {
  return [...set().keys()];
}

/** Makes the lit frames of a biome and look's two terrain sheets afresh, every family's together (the same bytes every time). */
export function makeLitSheet(biome: BiomeId, look: Look): LitSheet {
  const pal = lookPalette(biome, look);
  const sheet = { tiles: new Map<string, LitPicture>(), clumps: new Map<string, LitPicture>() };
  for (const family of FAMILIES) {
    const frames = family.sheets?.(biome, look, pal);
    for (const part of ['tiles', 'clumps'] as const) {
      for (const [name, pic] of frames?.[part] ?? []) {
        if (sheet[part].has(name)) throw new Error(`two lit frames for ${part} ${name} (the second is ${family.id}'s)`);
        sheet[part].set(name, pic);
      }
    }
  }
  return sheet;
}

const sheets = new Map<string, LitSheet>();

/**
 * The lit frames of a biome and look's two terrain sheets: all of them made the first time they
 * are asked for, and kept. Both maps are empty for a biome and look no family has drawn yet.
 */
export function litSheet(biome: BiomeId, look: Look): LitSheet {
  const id = `${biome}_${look.id}`;
  let sheet = sheets.get(id);
  if (!sheet) sheets.set(id, (sheet = makeLitSheet(biome, look)));
  return sheet;
}

/** Every family's sheets of its own for a biome and look (`LitFamily.own`), in the families' order. */
export function litOwnSheets(biome: BiomeId, look: Look): OwnSheet[] {
  return FAMILIES.flatMap((family) => [...(family.own?.(biome, look) ?? [])]);
}

let overlays: ReadonlySet<string> | null = null;

/** The boot keys that are wear laid over the part they belong to (`LitFamily.overlays`). */
export function litOverlays(): ReadonlySet<string> {
  return (overlays ??= new Set(FAMILIES.flatMap((family) => family.overlays ?? [])));
}

/** Where a hull's spotlights sit, where its family says they differ from `LIGHT.lamps`' places; undefined for a hull that says nothing. */
export function hullLampsOf(chassis: ChassisId): HullLamps | undefined {
  for (const family of FAMILIES) if (family.hullLamps?.[chassis]) return family.hullLamps[chassis];
  return undefined;
}
