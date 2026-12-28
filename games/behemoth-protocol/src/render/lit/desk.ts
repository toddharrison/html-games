import type { DeskContent, DeskEntry, DeskFamily, DeskLamp, OldPicture } from '@html-games/light/desk';
import type { BiomeId } from '../../content/biomes';
import { CHASSIS, type ChassisId } from '../../content/chassis';
import { ARMOR_KINDS, type ArmorKind } from '../../content/upgrades';
import { LIGHT } from '../../content/tuning';
import { hashSeed } from '../../sim/rng';
import { sunOf } from '../light/lights';
import { lookPalette, type Look } from '../looks';
import { BH, ENEMY_ART, LASER_TOWER, TURRET_BARREL } from '../oldPictures/placeholder';
import { CLUMP, sheetFrameNames, TILE } from '../views/tileFrames';
import { armorKeys, armorSet, hullPlates } from './armor';
import { FAMILIES } from './families';
import { BASE_FRAME, matches, type LitFamily } from './family';
import { litPicture, litSheet, rockChoice, rocksFor, rockSheet } from './index';
import { oldArt, oldPicture, oldSheets } from './old';
import { rgbaOf, type LitPicture } from './picture';

/**
 * What Behemoth hands the light package's picture desk (`@html-games/light/desk`; pictures.html,
 * src/pictureDesk.ts; FEATURES §1 "The picture desk"): the registry's families in its order, each
 * picture with the old one it replaces, and the light's numbers read from `LIGHT`, so the desk
 * lights a picture as a battle does. Pure: the page opens the desk on it.
 *
 * A picture is named as the proof's patterns name it: a boot key (`bh_hull`), a key and its frame
 * (`bh_tread#2`), or a terrain sheet's frame (`tiles#s.house.0.0.0`, `clumps#t.birch.1`); one on a
 * family's own sheet by that sheet's key and its frame (`lit_cutting_temperate_spring#cut.floor.track.0`).
 */

/** The lamp the user drags: one of the hull's spotlights, or a vehicle's headlight. */
export type DeskLampKind = 'spotlight' | 'headlight';

/** A family with more pictures than this is split, by what its pictures are, into parts the desk lists one under another. */
const SPLIT_OVER = 60;

/** How dark the old tall tower's painted shadow lies (render/views/unitViews.ts `TALL_SHADOW_ALPHA`, which is not exported). */
const OLD_TOWER_SHADOW = 0.5;

/**
 * What a picture is, for splitting a large family: its key or frame name up to its first number,
 * without a trailing number (`s.house.0.1.0.d` is `s.house`, `forest_flattened2` is
 * `forest_flattened`, `inf_3` is `inf_`); on a family's own sheet (`lit_…#frame`) its frame's, to
 * its second part at most (`cut.wall.shoulder.lo.w.0.1` is `cut.wall`, `dry_slab0` is `dry_slab`).
 */
function kindOf(name: string): string {
  // A frame named by numbers alone (the boulders' `<height>.<n>`) goes by its sheet's key, as a boot key's frame does.
  const own = /^lit_[^#]*#(?=\D)/.exec(name);
  const bare = own ? name.slice(own[0].length) : name.replace(/^(tiles|clumps)#/, '').replace(/#.*$/, '');
  const parts = bare.split('.');
  const first = parts.findIndex((s) => /^\d+$/.test(s));
  return (first < 0 ? parts : parts.slice(0, Math.max(1, first))).slice(0, own ? 2 : undefined).join('.').replace(/(.)\d+$/, '$1');
}

/** A family's pictures under boot keys and on the biome and look's two sheets, each with its old picture. */
function entriesOf(family: LitFamily, biome: BiomeId, look: Look): DeskEntry[] {
  const entries: DeskEntry[] = [];
  for (const [key, pictures] of family.pictures?.() ?? []) {
    const frames: [string, LitPicture][] = pictures instanceof Map ? [...pictures] : Array.isArray(pictures) ? pictures.map((p, i) => [String(i), p]) : [[BASE_FRAME, pictures as LitPicture]];
    for (const [frame, picture] of frames) {
      const lone = frame === BASE_FRAME;
      const o = old(key, lone ? undefined : frame);
      entries.push({ name: lone ? key : `${key}#${frame}`, picture, ...(o ? { old: o } : {}) });
    }
  }
  if (family.sheets) {
    const frames = family.sheets(biome, look, lookPalette(biome, look));
    const old = oldSheets(biome, look);
    for (const part of ['tiles', 'clumps'] as const) {
      for (const [name, picture] of frames[part] ?? []) {
        const o = oldPicture(old[part], name);
        entries.push({ name: `${part}#${name}`, picture, ...(o ? { old: o } : {}) });
      }
    }
  }
  // Its own sheets' pictures for the biome and look, which no old picture stands behind (the dry wrecks, a cutting's pieces).
  for (const { key, frames } of family.own?.(biome, look) ?? []) for (const [name, picture] of frames) entries.push({ name: `${key}#${name}`, picture });
  return entries;
}

/** How many old pictures a family's `pending` names: every boot picture, and the biome's sheet frames. */
function pendingOf(family: LitFamily, biome: BiomeId): number {
  if (!family.pending.length) return 0;
  const named = (key: string, frame?: string) => family.pending.some((p) => matches(p, key, frame));
  let n = 0;
  for (const [key, tex] of oldArt()) for (const frame of tex.frames.size ? tex.frames.keys() : [undefined]) if (named(key, frame)) n++;
  const sheets = sheetFrameNames(biome);
  for (const part of ['tiles', 'clumps'] as const) for (const name of sheets[part]) if (named(part, name)) n++;
  return n;
}

/**
 * The families as the desk lists them, in the registry's order under their titles. A family with
 * nothing lit (here, for a terrain family) is listed with no pictures and says how many are pending;
 * one with more than `SPLIT_OVER` pictures is listed in parts by what they are (`kindOf`), each
 * "<title>: <kind>"; the composed entries lead their family's list.
 */
export function deskFamilies(families: readonly LitFamily[], biome: BiomeId, look: Look): DeskFamily[] {
  return families.flatMap((family): DeskFamily[] => {
    const entries = [...(COMPOSED[family.id]?.(biome, look) ?? []), ...entriesOf(family, biome, look)];
    if (!entries.length) {
      const where = family.sheets || family.own ? ` in ${biome} ${look.id}` : '';
      return [{ name: `${family.title}: nothing lit${where} yet (${pendingOf(family, biome)} pending)`, pictures: [] }];
    }
    if (entries.length <= SPLIT_OVER) return [{ name: family.title, pictures: entries }];
    const kinds = new Map<string, DeskEntry[]>();
    for (const e of entries) {
      const k = kindOf(e.name);
      kinds.set(k, [...(kinds.get(k) ?? []), e]);
    }
    return [...kinds].map(([k, pictures]) => ({ name: `${family.title}: ${k}`, pictures }));
  });
}

// ── Composed: things whose pictures only read together ─────────────────────────────────────────

/** A picture laid at (x, y), its top-left corner, in a frame shared by its fellows (any sign); turned over top to bottom if `flipY`, left to right if `flipX`. */
interface Part<P> {
  readonly pic: P;
  readonly x: number;
  readonly y: number;
  readonly flipY?: boolean;
  readonly flipX?: boolean;
  readonly alpha?: number;
}

/** The rectangle that holds every part: its corner in the parts' frame, and its size. */
function boundsOf(parts: readonly Part<OldPicture>[]): { x0: number; y0: number; w: number; h: number } {
  const x0 = Math.min(...parts.map((p) => Math.round(p.x)));
  const y0 = Math.min(...parts.map((p) => Math.round(p.y)));
  return { x0, y0, w: Math.max(...parts.map((p) => Math.round(p.x) + p.pic.w)) - x0, h: Math.max(...parts.map((p) => Math.round(p.y) + p.pic.h)) - y0 };
}

/** Each part's pixels that show, handed over in turn, the first part first: where in the part, and where in `bounds`. */
function lay<P extends OldPicture>(parts: readonly Part<P>[], { x0, y0, w }: ReturnType<typeof boundsOf>, each: (pic: P, src: number, dst: number, alpha: number) => void): void {
  for (const p of parts) {
    for (let j = 0; j < p.pic.h; j++) {
      for (let i = 0; i < p.pic.w; i++) {
        const src = (p.flipY ? p.pic.h - 1 - j : j) * p.pic.w + (p.flipX ? p.pic.w - 1 - i : i);
        if (p.pic.rgba[src * 4 + 3] !== 0) each(p.pic, src, (Math.round(p.y) - y0 + j) * w + Math.round(p.x) - x0 + i, p.alpha ?? 1);
      }
    }
  }
}

/**
 * Lit parts laid as a battle lays them: the colour of what is drawn last; the height of the
 * tallest. Open air under a part's top is kept where what stands beneath is lower than its
 * underside (the tower's head over its pad) and filled where it is not (the head on its legs).
 * The desk's picture carries no height for what stands under open air, so it is taken as the
 * ground: a little more light passes under the head over the pad than in a battle.
 */
function composeLit(parts: readonly Part<LitPicture>[]): LitPicture {
  const b = boundsOf(parts);
  const n = b.w * b.h;
  const [rgba, height, under] = [new Uint8ClampedArray(n * 4), new Float32Array(n), new Float32Array(n)];
  lay(parts, b, (pic, src, dst) => {
    rgba.set(pic.rgba.subarray(src * 4, src * 4 + 4), dst * 4);
    const [h, u] = [pic.height[src]!, pic.under?.[src] ?? 0];
    if (h >= height[dst]!) {
      under[dst] = u > height[dst]! ? u : 0;
      height[dst] = h;
    } else if (h >= under[dst]!) under[dst] = 0;
  });
  return { w: b.w, h: b.h, rgba, height, ...(under.some((u) => u > 0) ? { under } : {}) };
}

/** Old parts laid as Phaser draws them, each over the last by its alpha. */
function composeOld(parts: readonly Part<OldPicture>[]): OldPicture {
  const b = boundsOf(parts);
  const out = new Uint8ClampedArray(b.w * b.h * 4);
  lay(parts, b, (pic, src, dst, alpha) => {
    const a = (pic.rgba[src * 4 + 3]! / 255) * alpha;
    const da = out[dst * 4 + 3]! / 255;
    const oa = a + da * (1 - a);
    for (let c = 0; c < 3; c++) out[dst * 4 + c] = (pic.rgba[src * 4 + c]! * a + out[dst * 4 + c]! * da * (1 - a)) / oa;
    out[dst * 4 + 3] = oa * 255;
  });
  return { w: b.w, h: b.h, rgba: out };
}

/** The old picture of a key (and frame); undefined where the old art has none. */
const old = (key: string, frame?: string) => {
  const tex = oldArt().get(key);
  return tex && oldPicture(tex, frame);
};

/** A picture laid with its pivot (`ox`, `oy`: shares of its width and height, as Phaser's origin) at (x, y); nothing if there is no such picture. */
function at<P extends OldPicture>(pic: P | undefined, x: number, y: number, ox = 0.5, oy = 0.5, more: Partial<Part<P>> = {}): Part<P>[] {
  return pic ? [{ pic, x: x - ox * pic.w, y: y - oy * pic.h, ...more }] : [];
}

/**
 * The stock Class II as its view lays it (render/hulls/class2.ts, render/hulls/gunRig.ts): the two
 * tread pods (the right one turned over), the hull, the main turret on its pivot, and the stock
 * main gun's barrel out of it, the turret facing ahead. The plates are cut from the hull and lie
 * on it pixel for pixel, so they are left out; the other mounts are not laid.
 */
function stockHull(): DeskEntry[] {
  const composed = stockParts(litPicture);
  return composed ? [{ name: 'the stock Class II (composed)', picture: composeLit(composed), old: composeOld(stockParts(old)!) }] : [];
}

/** The stock Class II's parts, each as `get` gives it (null where one is missing); `plates`, laid on the hull, are a kind of armor's. */
function stockParts<P extends OldPicture>(get: (key: string, frame?: string) => P | undefined, plates: readonly P[] = []): Part<P>[] | null {
  const c = CHASSIS.class2;
  const ring = c.turrets[0]!;
  const slot = c.hardpoints.find((h) => h.id === ring.slot)!;
  const barrel = TURRET_BARREL[c.loadout[slot.id as keyof typeof c.loadout] ?? '']?.key ?? 'bh_barrel';
  const parts: Part<P>[] = [
    ...at(get('bh_tread', '0'), 0, -BH.treadOffset),
    ...at(get('bh_tread', '0'), 0, BH.treadOffset, 0.5, 0.5, { flipY: true }),
    ...at(get('bh_hull'), 0, 0),
    ...plates.flatMap((pic) => at(pic, 0, 0)),
    ...at(get(barrel), BH.barrelRoot + slot.mount.x, slot.mount.y, 0, 0.5),
    ...at(get('bh_turret'), ring.pivot.x, ring.pivot.y),
  ];
  return parts.length < 5 + plates.length ? null : parts;
}

/**
 * The heavy laser tower: lit, its head on its pad as the light pilot draws it (no lift); old, as its
 * view stands it up the screen (render/views/unitViews.ts): the painted shadow, the pad, the column, and
 * the head lifted up it. The head faces ahead.
 */
function laserTower(): DeskEntry[] {
  const art = ENEMY_ART.laserTower;
  const tall = art.tall!;
  const head = art.turret!;
  const [body, top] = [litPicture(art.body), litPicture(head.key)];
  if (!body || !top) return [];
  const picture = composeLit([...at(body, 0, 0), ...at(top, 0, 0, head.pivotX / head.w)]);
  const shadow = old(tall.shadow);
  const oldParts = [
    ...(shadow ? at(shadow, 0, 0, tall.foot / shadow.w, tall.foot / shadow.h, { alpha: OLD_TOWER_SHADOW }) : []),
    ...at(old(art.body), 0, 0),
    ...at(old(tall.column), 0, 0, 0.5, 1),
    ...at(old(head.key), 0, -LASER_TOWER.lift, head.pivotX / head.w),
  ];
  return [{ name: 'the laser tower (composed)', picture, old: composeOld(oldParts) }];
}

/**
 * Rock at its heights (render/views/rockHeights.ts), a stretch of a field laid by hand with the
 * heights the rule gives such masses, each digit a tile's level (`HEIGHTS.rock.levels`, 0 the
 * lowest): each mass at a stature of its own and broken up and down round it from tile to tile,
 * a middling one (mostly 3.4 to 6.2), a tall one (mostly 6.2 to 11), and a low one (2.3 to 4.6);
 * a small outcrop; and a wall along the field's edge on the left, tall and broken. Laid as the terrain view lays them: the gravel
 * tile, and over it the boulder its place and height are given (`rockChoice`), jittered and turned
 * as a battle does; old, the old sheet's two boulders. Then the look's boulders at every height but
 * the middle one, which are made for a battle in the look and listed nowhere else (the middle ones
 * are `lit_rocks`').
 */
const MASSES = [
  '53.....132..',
  '45....3142..',
  '535...2413..',
  '34.....21...',
  '54..........',
  '43....534...',
  '55...35345..',
  '34...45535..',
  '53....345...',
  '45..........',
  '35..021...2.',
  '54..102.....',
];

function rockMasses(biome: BiomeId, look: Look): DeskEntry[] {
  const sheet = `${biome}_${look.id}`;
  const lit = litSheet(biome, look);
  const others = rocksFor(biome, look);
  const old = oldSheets(biome, look);
  const [base, oldBase] = [lit.tiles.get('rock_base'), oldPicture(old.tiles, 'rock_base')];
  if (!base || !oldBase) return [];
  const litParts: Part<LitPicture>[] = [];
  const oldParts: Part<OldPicture>[] = [];
  MASSES.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c === '.') return;
      litParts.push({ pic: base, x: x * TILE, y: y * TILE });
      oldParts.push({ pic: oldBase, x: x * TILE, y: y * TILE });
    }),
  );
  MASSES.forEach((line, y) =>
    [...line].forEach((c, x) => {
      if (c === '.') return;
      // As the terrain view's overlay: its tile (col, row) is (−y − 1, x), jittered and flipped by a hash of it.
      const h = hashSeed(-y - 1, x, 0xc1);
      const [px, py] = [Math.round((x + 0.5) * TILE) - CLUMP / 2 + (h & 3) - 2, Math.round((y + 0.5) * TILE) - CLUMP / 2 + ((h >> 2) & 3) - 2];
      const chosen = rockChoice(sheet, x, y, Number(c));
      const pic = chosen.key === rockSheet(sheet) ? others.get(chosen.frame) : litPicture(chosen.key, chosen.frame);
      const oldBoulder = oldPicture(old.clumps, (x + y) & 1 ? 'boulder1' : 'boulder0');
      const flipX = ((h >> 4) & 1) === 1;
      if (pic) litParts.push({ pic, x: px, y: py, flipX, flipY: chosen.flipY });
      if (oldBoulder) oldParts.push({ pic: oldBoulder, x: px, y: py, flipX });
    }),
  );
  const boulders = [...others].map(([frame, picture]): DeskEntry => {
    const o = oldPicture(old.clumps, Number(frame.split('.')[1]) & 1 ? 'boulder1' : 'boulder0');
    return { name: `${rockSheet(sheet)}#${frame}`, picture, ...(o ? { old: o } : {}) };
  });
  return [{ name: 'rock at its heights (composed)', picture: composeLit(litParts), old: composeOld(oldParts) }, ...boulders];
}

/**
 * By family id, the entries that lead it: things composed, and pictures made for a battle that no
 * family lists. Wanted and not made yet: a hull with all its stock mounts, the enemy's other
 * turreted kinds on their bodies, a building of several tiles.
 */
const COMPOSED: Readonly<Record<string, (biome: BiomeId, look: Look) => DeskEntry[]>> = { behemoth: stockHull, enemies: laserTower, rock: rockMasses };

// ── The kinds of armor ───────────────────────────────────────────────────────────────────────────

const KIND_NAMES: Record<ArmorKind, string> = { faceHardened: 'face-hardened', reactive: 'reactive', ablative: 'ablative' };

/**
 * Each hull's plates in each kind of armor (render/lit/armor.ts; docs/features/14-hull-art.md "Kinds of
 * armor on the plates"), a group a hull after the families: the hull in the four armors composed
 * (its plates laid on its body, its flank rows dressed; the Class II's stock hull as `stockHull` lays
 * it, on the kind's pods), then each kind's plates and wear frames and its side pieces' (pods, legs,
 * skirts, flank rows) and their wear, named `<kind>: <key>#<frame>`, made when the group is first opened.
 * Composite's own are in the hull's family.
 */
export function armorFamilies(): DeskFamily[] {
  return (Object.keys(CHASSIS) as ChassisId[]).map((chassis): DeskFamily => ({
    name: `Kinds of armor: ${CHASSIS[chassis].name}`,
    pictures: () => {
      const h = hullPlates(chassis);
      const platesIn = (kind?: ArmorKind) =>
        [...armorKeys(chassis)].filter((key) => key.includes('_plate_')).map((key) => (kind ? armorSet(chassis, kind).lit.get(key)!.get(BASE_FRAME)! : litPicture(key)!));
      const composed = [undefined, ...ARMOR_KINDS].map((kind): DeskEntry => {
        const plates = platesIn(kind);
        // The kind's side pieces where it has them (the pods, the body's flank rows), composite's for the rest.
        const get = (key: string, frame?: string) => (kind && armorSet(chassis, kind).lit.get(key)?.get(frame ?? BASE_FRAME)) || litPicture(key, frame);
        const body = h.sides.find((s) => s.pictures === h.body);
        const stock = chassis === 'class2' ? stockParts(get, plates) : null;
        const picture = composeLit(stock ?? [body ? get(body.key)! : h.body, ...plates].map((pic) => ({ pic, x: 0, y: 0 })));
        return { name: `${CHASSIS[chassis].name} in ${kind ? KIND_NAMES[kind] : 'composite'} armor (composed)`, picture };
      });
      const pictures = ARMOR_KINDS.flatMap((kind) =>
        [...armorSet(chassis, kind).lit].flatMap(([key, frames]) => [...frames].map(([frame, picture]): DeskEntry => ({ name: `${KIND_NAMES[kind]}: ${frame === BASE_FRAME ? key : `${key}#${frame}`}`, picture }))),
      );
      return [...composed, ...pictures];
    },
  }));
}

// ── The desk ─────────────────────────────────────────────────────────────────────────────────────

/** The lamp's numbers, from `LIGHT`: the hull's prow spotlight's, or the first headlit vehicle's. It lights all round (the desk's lamp is not a beam). */
function lampOf(kind: DeskLampKind): DeskLamp {
  const rgb = (c: readonly number[]) => [c[0]!, c[1]!, c[2]!] as const;
  if (kind === 'spotlight') {
    const l = LIGHT.lamps;
    return { z: l.prow.z, color: rgb(l.color), strength: l.strength, add: l.add, reach: l.prow.reach, shadows: true };
  }
  const l = LIGHT.headlights;
  return { z: Object.values(l.kinds)[0]!.z, color: rgb(l.color), strength: l.strength, add: l.add, reach: l.reach, shadows: true };
}

/**
 * Everything the desk is handed for a biome and look (the terrain's frames and the ground's tone
 * are that look's), a lamp, and `scale`, the whole screen pixels a game pixel is on this screen.
 */
export function pictureDesk(biome: BiomeId, look: Look, lamp: DeskLampKind, scale: number): DeskContent {
  const ground = rgbaOf(look.tones[0][0]);
  return {
    title: 'Behemoth Protocol',
    families: [...deskFamilies(FAMILIES, biome, look), ...armorFamilies()],
    top: LIGHT.top,
    times: Object.fromEntries((Object.keys(LIGHT.sun) as (keyof typeof LIGHT.sun)[]).map((t) => [t, sunOf(t)])),
    least: LIGHT.least,
    shadow: LIGHT.shadow,
    steps: LIGHT.steps,
    // The game's look.
    look: 'soft',
    lamp: lampOf(lamp),
    ground: [ground[0], ground[1], ground[2]],
    scale,
  };
}
