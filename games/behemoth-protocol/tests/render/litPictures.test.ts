import { describe, expect, it, vi } from 'vitest';
import { BIOME_IDS } from '../../src/content/biomes';
import { LIGHT } from '../../src/content/tuning';
import { lampLights } from '../../src/render/light/lights';
import { BASE_FRAME, hullLampsOf, LIT_POSTS, LIT_ROCKS, litKeys, litOverlays, litOwnSheets, litPicture, litSheet, makeLitSet, makeLitSheet, type LitFamily, type LitPicture } from '../../src/render/lit';
import { FAMILIES } from '../../src/render/lit/families';
import { matches } from '../../src/render/lit/family';
import { HEIGHTS } from '../../src/render/lit/heights';
import { oldArt, oldPicture, oldSheets, type OldPicture } from '../../src/render/lit/old';
import { LOOKS, lookPalette } from '../../src/render/looks';
import { newRun } from '../../src/sim/run';
import { createWorld } from '../../src/sim/world';

/**
 * What holds for every lit picture (render/lit/), whichever family drew it: it stands in the old
 * picture's place at the old picture's size, it is a colour and a height for every pixel, and it is
 * the same bytes every time; and the registry that puts the families together. What is particular
 * to a family is in tests/render/lit/<its module's file name>.test.ts.
 */

// The old art (for its sizes, read through render/lit/old.ts) is Phaser code; nothing here draws.
// `Textures.CanvasTexture` is for the old art's own `instanceof`: old.ts makes its stand-in canvases of it.
vi.mock('phaser', () => ({ default: { Textures: { CanvasTexture: class {} }, BlendModes: { ADD: 1 }, TintModes: { FILL: 1, MULTIPLY: 0 }, Scene: class {} } }));

/** Every lit picture a battle can be handed, each with its name and the old picture whose place it takes. */
interface Held {
  name: string;
  pic: LitPicture;
  /** Undefined where the old art has that texture but no such frame. */
  old: OldPicture | undefined;
  /** Whether the old art has a texture of its key at all. */
  known: boolean;
}

const set = makeLitSet();
const LOOKED = BIOME_IDS.flatMap((biome) => LOOKS[biome].map((look) => ({ biome, look })));

const boot: Held[] = [...set].flatMap(([key, frames]) =>
  [...frames].map(([frame, pic]) => {
    const tex = oldArt().get(key);
    // A texture that is one picture has no frames; a sheet is held by its frames alone.
    const old = !tex ? undefined : frame === BASE_FRAME ? (tex.frames.size ? undefined : tex) : oldPicture(tex, frame);
    return { name: frame === BASE_FRAME ? key : `${key}#${frame}`, pic, old, known: !!tex };
  }),
);

const sheets: Held[] = LOOKED.flatMap(({ biome, look }) => {
  const lit = litSheet(biome, look);
  if (lit.tiles.size + lit.clumps.size === 0) return [];
  const old = oldSheets(biome, look);
  return (['tiles', 'clumps'] as const).flatMap((part) => [...lit[part]].map(([frame, pic]) => ({ name: `${part}_${biome}_${look.id}#${frame}`, pic, old: oldPicture(old[part], frame), known: true })));
});

/** A family's own sheets (`LitFamily.own`: the wrecks on dry ground, a cutting's pieces, an overpass's), which no old picture stands behind. */
const owned: Held[] = LOOKED.flatMap(({ biome, look }) => litOwnSheets(biome, look).flatMap(({ key, frames }) => [...frames].map(([frame, pic]) => ({ name: `${key}#${frame}`, pic, old: undefined, known: false }))));

const all = [...boot, ...sheets, ...owned];

/** The first thing wrong with a picture's pixels, or null. */
function fault(pic: LitPicture): string | null {
  if (pic.rgba.length !== pic.w * pic.h * 4 || pic.height.length !== pic.w * pic.h) return 'its arrays are not its size';
  if (pic.under && pic.under.length !== pic.w * pic.h) return 'its undersides are not its size';
  let painted = 0;
  for (let i = 0; i < pic.w * pic.h; i++) {
    const z = pic.height[i]!;
    const u = pic.under?.[i] ?? 0;
    if (!Number.isFinite(z) || z < 0) return `pixel ${i} stands ${z}`;
    if (z > LIGHT.top) return `pixel ${i} stands ${z}, over LIGHT.top (${LIGHT.top})`;
    if (pic.rgba[i * 4 + 3] === 0) {
      if (z !== 0 || u !== 0) return `pixel ${i} is transparent and stands ${z} (underside ${u})`;
    } else painted++;
    if (!Number.isFinite(u) || u < 0 || (u > 0 && u >= z)) return `pixel ${i} has its underside at ${u} and its top at ${z}`;
  }
  return painted ? null : 'it is empty';
}

const same = (a: LitPicture, b: LitPicture | undefined): boolean =>
  !!b && a.w === b.w && a.h === b.h && bytes(a.rgba, b.rgba) && bytes(a.height, b.height) && (a.under === undefined) === (b.under === undefined) && (!a.under || bytes(a.under, b.under!));
function bytes(a: ArrayBufferView, b: ArrayBufferView): boolean {
  const [x, y] = [new Uint8Array(a.buffer, a.byteOffset, a.byteLength), new Uint8Array(b.buffer, b.byteOffset, b.byteLength)];
  return x.length === y.length && x.every((v, i) => v === y[i]);
}

describe('lit pictures', { timeout: 60_000 }, () => {
  it('each stand in an old picture’s place, at its size', () => {
    expect(all.length).toBeGreaterThan(60);
    const wrong: string[] = [];
    for (const { name, pic, old, known } of all) {
      // A key the old art has no texture for is a sheet of the lit set's own, and says so by its name, or
      // one of the scrambler's pictures, which no old picture stands behind (SPEC §7.15; the pilot makes their textures).
      if (!known) {
        if (!name.startsWith('lit_') && !['scrambler_body', 'scrambler_wreck', 'scrambler_mast'].includes(name)) wrong.push(`${name}: the old art has no such texture (a sheet of the lit set's own is named lit_…)`);
      } else if (!old) wrong.push(`${name}: the old texture has no such frame`);
      else if (old.w !== pic.w || old.h !== pic.h) wrong.push(`${name}: ${pic.w}×${pic.h}, the old one ${old.w}×${old.h}`);
    }
    expect(wrong).toEqual([]);
  });

  it('are a colour and a height for every pixel: 0 high wherever transparent, nowhere below the ground, nothing taller than LIGHT.top, and any open air under the top', () => {
    expect(all.flatMap(({ name, pic }) => (fault(pic) ? [`${name}: ${fault(pic)}`] : []))).toEqual([]);
  });

  it('are the same bytes made twice', () => {
    const again = makeLitSet();
    expect([...again.keys()]).toEqual([...set.keys()]);
    const moved: string[] = [];
    for (const [key, frames] of set) {
      expect([...again.get(key)!.keys()], key).toEqual([...frames.keys()]);
      for (const [frame, pic] of frames) if (!same(pic, again.get(key)!.get(frame))) moved.push(`${key}#${frame}`);
    }
    for (const { biome, look } of LOOKED) {
      const [first, second] = [litSheet(biome, look), makeLitSheet(biome, look)];
      for (const part of ['tiles', 'clumps'] as const) {
        expect([...second[part].keys()], `${part} ${biome} ${look.id}`).toEqual([...first[part].keys()]);
        for (const [frame, pic] of first[part]) if (!same(pic, second[part].get(frame))) moved.push(`${part}_${biome}_${look.id}#${frame}`);
      }
    }
    expect(moved).toEqual([]);
  });
});

describe('the registry of lit pictures', { timeout: 60_000 }, () => {
  it('gives a picture by its boot key and frame, and nothing for one not redrawn', () => {
    expect(litPicture('bh_hull')).toBeDefined();
    expect(litPicture('bh_hull', BASE_FRAME)).toBe(litPicture('bh_hull'));
    expect(litPicture('bh_tread', 2)).toBe(litPicture('bh_tread', '2'));
    expect(litPicture('bh_tread', 99)).toBeUndefined();
    expect(litPicture('no_such_texture')).toBeUndefined();
    expect([...litKeys()]).toEqual([...set.keys()]);
  });

  it('holds boot keys only: a terrain sheet’s frames are asked for by biome and look', () => {
    for (const key of litKeys()) expect(/^(tiles|clumps)_/.test(key), key).toBe(false);
    expect(litKeys()).toContain(LIT_ROCKS);
    expect(litKeys()).toContain(LIT_POSTS);
  });

  it('makes a biome and look’s sheet once and keeps it: every family’s frames together, and two empty maps where none has drawn any', () => {
    for (const { biome, look } of LOOKED) {
      const sheet = litSheet(biome, look);
      expect(litSheet(biome, look)).toBe(sheet);
      const given = { tiles: 0, clumps: 0 };
      for (const family of FAMILIES) {
        const frames = family.sheets?.(biome, look, lookPalette(biome, look));
        given.tiles += frames?.tiles?.size ?? 0;
        given.clumps += frames?.clumps?.size ?? 0;
      }
      expect({ tiles: sheet.tiles.size, clumps: sheet.clumps.size }, `${biome} ${look.id}`).toEqual(given);
    }
  });

  it("gives every family's own sheets in every biome and look, each by a key of its own that names the look, its frames a tile each", () => {
    for (const { biome, look } of LOOKED) {
      const own = litOwnSheets(biome, look);
      expect(own.map((s) => s.key).sort(), `${biome} ${look.id}`).toEqual([`lit_cutting_${biome}_${look.id}`, `lit_overpass_${biome}_${look.id}`, `lit_wrecks_${biome}_${look.id}`]);
      for (const { key, frames, edges } of own) {
        expect(['clear', 'repeat']).toContain(edges);
        expect(frames.size, key).toBeGreaterThan(0);
        for (const [frame, pic] of frames) expect([pic.w, pic.h], `${key}#${frame}`).toEqual([16, 16]);
      }
    }
    expect(owned.length).toBeGreaterThan(LOOKED.length * 100);
  });

  it('names the wear overlays by keys it holds', () => {
    expect(litOverlays().size).toBeGreaterThan(0);
    for (const key of litOverlays()) expect(set.has(key), key).toBe(true);
  });

  it('gives a hull its own spotlight places where a family says them, and the lamps stand there', () => {
    const hull = () => {
      const b = createWorld({ frameWidth: 324, fieldRows: 21, seed: 1, behemoth: newRun(1, 'skimmer').behemoth }).behemoth;
      Object.assign(b, { x: 100, y: 50, heading: 0 });
      return b;
    };
    const plain = lampLights(hull(), null);
    // A family that says where the Skimmer's prow lamps sit, and leaves its turret's alone. (The Skimmer: a hull whose
    // own family says no lamp places, so the made-up family is the only one that speaks for it.)
    const fake: LitFamily = { id: 'fake', title: 'fake', hullLamps: { skimmer: { prow: { inset: LIGHT.lamps.prow.inset + 5, side: LIGHT.lamps.prow.side + 2, z: 3 } } }, pending: [], exempt: {} };
    const families = FAMILIES as LitFamily[];
    families.push(fake);
    try {
      expect(hullLampsOf('skimmer')).toBe(fake.hullLamps!.skimmer);
      const own = lampLights(hull(), null);
      expect(own.length).toBe(plain.length);
      // Up the screen is the hull's forward: five pixels further back, two further out, and at its own height.
      expect(own[0]!.y - plain[0]!.y).toBeCloseTo(5);
      expect(Math.abs(own[0]!.x - own[1]!.x) - Math.abs(plain[0]!.x - plain[1]!.x)).toBeCloseTo(4);
      expect(own[0]!.z).toBe(3);
      // What it does not say is `LIGHT.lamps`': the beam's width, and the turret's lamp.
      expect(own[0]!.spot).toEqual(plain[0]!.spot);
      expect(own.slice(2)).toEqual(plain.slice(2));
    } finally {
      families.pop();
    }
    expect(lampLights(hull(), null)).toEqual(plain);
  });
});

describe('the families of lit pictures', () => {
  /** Every module under render/lit/ that exports a `FAMILY`, by its path. */
  const modules = Object.entries(import.meta.glob<{ FAMILY?: LitFamily }>('../../src/render/lit/**/*.ts', { eager: true })).flatMap(([path, m]) => (m.FAMILY ? [{ path, family: m.FAMILY }] : []));
  const file = (path: string) => path.slice(path.lastIndexOf('/') + 1, -'.ts'.length);

  it('are each one module, every one of them listed, under an id of its own', () => {
    expect(new Set(FAMILIES.map((f) => f.id)).size).toBe(FAMILIES.length);
    expect(modules.map((m) => m.family.id).sort()).toEqual(FAMILIES.map((f) => f.id).sort());
    for (const { path, family } of modules) {
      expect(FAMILIES, path).toContain(family);
      expect(family.title, path).not.toBe('');
      // A hull's family is named for its chassis; any other for its module.
      expect(family.id, path).toBe(path.includes('/hulls/') ? `hull-${file(path)}` : file(path));
    }
  });

  it('keep their heights in one file each, named as the module is, every group under a name of its own in the one HEIGHTS', () => {
    const files = Object.entries(import.meta.glob<Record<string, unknown>>('../../src/render/lit/heights/*.ts', { eager: true }));
    expect(files.map(([path]) => file(path)).sort()).toEqual(modules.map((m) => file(m.path)).sort());
    const groups = files.flatMap(([path, groups]) => Object.keys(groups).map((name) => ({ name, path, group: groups[name] })));
    expect(new Set(groups.map((g) => g.name)).size, 'two files export a group of the same name').toBe(groups.length);
    expect(Object.keys(HEIGHTS).sort()).toEqual(groups.map((g) => g.name).sort());
    for (const { name, group } of groups) expect((HEIGHTS as Record<string, unknown>)[name], name).toBe(group);
  });

  it('name the old pictures by patterns: a key, a key and frame, a sheet’s frame in any biome and look, with * for any run', () => {
    // A boot key names its texture, and every frame of it if it is a sheet; never a longer key.
    expect(matches('ht_body', 'ht_body')).toBe(true);
    expect(matches('bh_tread', 'bh_tread', '2')).toBe(true);
    expect(matches('bh_tread', 'bh_tread_outer')).toBe(false);
    expect(matches('bh_tread#2', 'bh_tread', '2')).toBe(true);
    expect(matches('bh_tread#2', 'bh_tread', '3')).toBe(false);
    expect(matches('bh_tread#2', 'bh_tread')).toBe(false);
    expect(matches('wpn_mortar*', 'wpn_mortar_stub')).toBe(true);
    expect(matches('wpn_mortar*', 'wpn_mortar')).toBe(true);
    expect(matches('train_howitzer', 'train_howitzer_gun')).toBe(false);
    // A terrain sheet's frames, the dots in their names read as dots.
    expect(matches('tiles#forest_floor*', 'tiles', 'forest_floor.r7')).toBe(true);
    expect(matches('clumps#t.palm.*', 'clumps', 't.palm.1')).toBe(true);
    expect(matches('clumps#t.palm.*', 'tiles', 't.palm.1')).toBe(false);
    expect(matches('tiles#b.*', 'tiles', 'ballast')).toBe(false);
    expect(matches('tiles#b.*', 'tiles', 'b.g.2.d')).toBe(true);
    expect(matches('tiles#track', 'tiles', 'track')).toBe(true);
    expect(matches('tiles#track', 'clumps', 'bend.track.1.0')).toBe(false);
  });
});
