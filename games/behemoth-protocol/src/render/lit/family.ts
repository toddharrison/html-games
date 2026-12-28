import type { BiomeId } from '../../content/biomes';
import type { ChassisId } from '../../content/chassis';
import type { Look, Pal } from '../looks';
import type { LitPicture } from './picture';

/**
 * A family of lit pictures (SPEC §11.5): one kind of thing a battle draws (a hull, the vehicles, the
 * woods), redrawn as colour and height by one module, which exports its `LitFamily` as `FAMILY`.
 * render/lit/families.ts lists them; the registry (render/lit/index.ts) puts their pictures
 * together, and nothing else needs to know a family is there. docs/features/12-lit-pictures.md
 * "Lit pictures" says how a family adds a picture.
 */

/** The frame name a texture's own picture is held under, as Phaser names a texture's whole image. */
export const BASE_FRAME = '__BASE';

/** A boot texture key and what it holds: one picture, a sheet of numbered frames (`0`, `1`, …), or named frames. */
export type Entry = readonly [key: string, pictures: LitPicture | readonly LitPicture[] | ReadonlyMap<string, LitPicture>];

/** A family's frames on the two terrain sheets of one biome and look, by the sheets' frame names (render/views/tileFrames.ts). */
export interface SheetFrames {
  readonly tiles?: ReadonlyMap<string, LitPicture>;
  readonly clumps?: ReadonlyMap<string, LitPicture>;
}

/**
 * A sheet of a family's own for one biome and look, on no boot texture or terrain sheet (a texture
 * the light pilot makes, `LightPilot.swap`): its texture's key (`lit_…`), its frames, and how a
 * frame is lit once (render/lit/once.ts): with its edge repeated, a tile that joins its neighbours,
 * or with nothing past it, a thing alone.
 */
export interface OwnSheet {
  readonly key: string;
  readonly frames: ReadonlyMap<string, LitPicture>;
  readonly edges: 'clear' | 'repeat';
}

/**
 * Where a hull's three spotlights sit, where `LIGHT.lamps`' own places do not suit it: the prow's
 * pair (`inset` px back from the hull's front, `side` either side of its centerline, `z` up) and
 * the main turret's (`forward` and `side` of its pivot, `z` up). What is left out is `LIGHT.lamps`'.
 */
export interface HullLamps {
  readonly prow?: { readonly inset: number; readonly side: number; readonly z: number };
  readonly turret?: { readonly forward: number; readonly side: number; readonly z: number };
}

export interface LitFamily {
  /** Its name in commands and file names (`npm run lit:pictures -- <id>`). */
  readonly id: string;
  /** Its name for a person. */
  readonly title: string;
  /** Its pictures under the boot's texture keys, made afresh (the same bytes every time). */
  pictures?(): readonly Entry[];
  /**
   * Its frames on the two terrain sheets of a biome in a look, coloured from `pal` (that look's
   * palette, `lookPalette(biome, look)`), made afresh. Nothing for a biome it has not drawn yet.
   */
  sheets?(biome: BiomeId, look: Look, pal: Pal): SheetFrames;
  /**
   * Its sheets of its own for a biome in a look (`OwnSheet`), made the first time they are asked
   * for and kept: pictures on no boot texture or terrain sheet, which the pilot puts on textures of their
   * own for a battle in that look, and the picture desk, the contact sheets, and the tests read here.
   */
  own?(biome: BiomeId, look: Look): readonly OwnSheet[];
  /**
   * Its keys that are wear laid over the part they belong to. A dent in one stands lower than the
   * part under it, so where it lies on its part its height is the one kept, not the taller
   * (render/light/heights.ts `place`).
   */
  readonly overlays?: readonly string[];
  /** By chassis, where that hull's spotlights sit (render/light/lights.ts `lampLights`). */
  readonly hullLamps?: Readonly<Partial<Record<ChassisId, HullLamps>>>;
  /** Patterns (`matches`) for pictures a battle draws that it is still to make. Empty when it is done. */
  readonly pending: readonly string[];
  /** Patterns for the textures of its own that it leaves without a lit picture on purpose, each with the reason. */
  readonly exempt: Readonly<Record<string, string>>;
}

const compiled = new Map<string, RegExp>();

/**
 * Whether a pattern names a picture. A pattern is a boot texture key (`ht_body`: the texture,
 * and every frame of it if it is a sheet), a key and one frame (`bh_tread#2`), or a frame of a
 * terrain sheet in any biome and look (`tiles#forest_floor*`, `clumps#t.palm.*`); `*` stands for any
 * run of characters. The whole name must match: `bh_tread` does not name `bh_tread_outer`.
 *
 * `key` is the boot texture's key, or `tiles` or `clumps` for a terrain sheet's frame.
 */
export function matches(pattern: string, key: string, frame?: string): boolean {
  let re = compiled.get(pattern);
  if (!re) {
    re = new RegExp(`^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*')}$`);
    compiled.set(pattern, re);
  }
  // A pattern with no `#` goes by the key alone.
  return re.test(pattern.includes('#') && frame !== undefined ? `${key}#${frame}` : key);
}
